# Publicar el instalador

El flujo [Release with build provenance](.github/workflows/release.yml) usa
etiquetas `v5.1.0-full.N` para la edición completa de BABYLON 60 5.1.0.
La versión del motor figura en el nombre de cada ZIP de escritorio.
La revisión del instalador figura en la etiqueta y en la URL de descarga.

## Preparar y probar una edición completa

1. Ejecuta las pruebas y genera los cuatro ZIP desde la raíz del repositorio.

   ```bash
   python3 release/test_desktop.py -v
   python3 release/build_desktop.py --out dist/desktop
   (cd dist/desktop && sha256sum -c ../../release/desktop.sha256)
   ```

   En macOS usa `shasum -a 256 -c`. Puedes pasar `--inputs CARPETA` para
   reutilizar originales descargados. El empaquetador verifica los cuatro
   SHA-256 antes de leer el contenido. Si cambia un ZIP, revisa las diferencias
   antes de actualizar [el manifiesto](release/desktop.sha256).

2. Actualiza la versión y los hashes en los dos lanzadores, los flujos de
   instalación, las guías y las sumas de `full/` e `intel/`. Conserva las
   referencias a los archivos históricos usados como entrada.
3. Guarda los lanzadores en un commit. Fija ese commit y las huellas SHA-256
   en `mobile/public/agente/ordenador.txt`. Actualiza la página de ayuda y
   ejecuta `node mobile/scripts/chat-links.mjs README.md`.
4. Abre un PR. El flujo [de instalación](.github/workflows/agent-install.yml)
   compara los ZIP candidatos con el manifiesto y prueba los mismos archivos
   en Windows, Linux y macOS, en x64 y ARM64. Comprueba también la edición de
   terminal en Windows y Linux.
5. Con las pruebas superadas y la rama al día, etiqueta el commit probado.
   Por ejemplo, para la cuarta revisión se usaron estos comandos.

   ```bash
   git tag -s v5.1.0-full.4 -m "BABYLON 60 installer v5.1.0-full.4"
   git push origin refs/tags/v5.1.0-full.4
   ```

6. Comprueba las descargas y la procedencia antes de integrar los enlaces en
   `main`. Conserva el commit de los lanzadores al fusionar. Las pruebas de
   `main` descargan los ZIP públicos. Comprueba el despliegue de Pages y los
   enlaces de la guía de instalación.

## Qué se publica

| Archivos | Procedencia |
| --- | --- |
| Cuatro ZIP de escritorio | [Empaquetador](release/build_desktop.py) con los scripts de la etiqueta, el programa y los binarios verificados de `v5.1.0-full.3` |
| Lanzadores e instrucciones | `agent/install.sh`, `agent/install.ps1` y los dos textos de `mobile/public/agente/` |
| Licencia y avisos | `LICENSE` y `NOTICE` se incluyen como `INSTALLER-LICENSE.txt` e `INSTALLER-NOTICE.txt` para conservar la licencia del programa incluido |
| Sitio móvil | `npm ci --ignore-scripts` y `npm run build` con el módulo WASM del repositorio |
| Ruedas de Python para Intel | `intel/wheels.sh` compila cbor2 y cryptography e incluye la licencia de OpenSSL |

El flujo genera una suma SHA-256 por archivo. Comprueba el conjunto exacto
de archivos, cada suma y la procedencia de ambos antes de publicar. Las
ediciones completas pasan a ser la descarga principal. Las demás etiquetas
`v*` publican solo el sitio y las ruedas con `--latest=false`.

El flujo se detiene si encuentra una publicación o borrador con la misma
etiqueta. Con las [publicaciones inmutables](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases)
activadas, una corrección posterior requiere otra etiqueta. Los ZIP históricos
hasta `v5.1.0-full.3` se subieron a mano.

## Verificar un archivo descargado

Usa el commit completo de la etiqueta revisada. Repite el comando con la suma
`.sha256` para verificar también su procedencia.

```bash
tag=v5.1.0-full.4
gh attestation verify ARCHIVO \
  --repo borjamoskv/babylon60-installer \
  --signer-workflow borjamoskv/babylon60-installer/.github/workflows/release.yml \
  --source-ref "refs/tags/$tag" --source-digest "$(git rev-parse "$tag^{commit}")"
```

Para los ZIP de escritorio la atestación cubre el empaquetado. Los binarios
nativos y las ruedas incluidas en el instalador Intel se reutilizan con las
huellas de [full/native.json](full/native.json) e [intel/inputs.json](intel/inputs.json)
cuando corresponda. Las ruedas compiladas por separado pueden diferir en sus
bytes de las incluidas en el instalador.
