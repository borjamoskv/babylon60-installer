# Publicar una versión

Las publicaciones `v5.1.0-full.1`, `v5.1.0-full.2` y `v5.1.0-full.3` se
subieron a mano. No tienen atestación de procedencia y el repositorio no
tiene activadas las publicaciones inmutables. Quien controla la cuenta o un
token puede sustituir un ZIP y, en el mismo cambio, la suma SHA-256 que lo
acompaña. Una suma que vive al lado del archivo no detecta ese cambio.

El flujo [`.github/workflows/release.yml`](.github/workflows/release.yml)
publica a partir de una etiqueta. Construye solo lo que este repositorio
puede construir, genera una atestación de procedencia de esos archivos y
crea la publicación. La suma SHA-256 sigue adjunta como referencia. La
comprobación que identifica el flujo y el commit es `gh attestation verify`.

## Qué hace falta antes de etiquetar

Quien administra el repositorio activa las publicaciones inmutables. El
flujo no puede cambiar ese ajuste: el token de GitHub Actions no tiene
permiso de administración.

1. Abre **Settings** del repositorio.
2. Baja hasta la sección **Releases**.
3. Activa **Enable release immutability**.

El efecto alcanza a las publicaciones que se creen después. Las tres
publicaciones ya existentes siguen pudiendo modificarse. La guía de GitHub
está en [Preventing changes to your releases](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity/prevent-release-changes).

Con el ajuste activo, los activos y la etiqueta quedan fijos al publicar.
`gh release create` crea primero un borrador, sube los archivos y publica
después, así que todos los archivos atestiguados entran antes del bloqueo.

## Cómo se publica

En el commit que corresponde, crea una etiqueta y súbela. El nombre empieza
por `v` y sigue con letras, números, `.`, `_`, `+` o `-`. `v5.1.0-full.3`
encaja. Una etiqueta con barras se rechaza.

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

Ese empuje ejecuta **Release with build provenance**. Si ya hay una
publicación o un borrador con esa etiqueta, el flujo se detiene y conserva
sus archivos. Revisa el borrador antes de decidir cómo continuar.

La comprobación exige los dos ZIP esperados y sus dos sumas. La firma de
cada archivo debe corresponder al flujo, al commit y a la referencia de la
etiqueta. La publicación usa `--latest=false` para que estos componentes
no sustituyan a la edición completa como descarga principal.

## Archivos con atestación

| Archivo | Origen |
| --- | --- |
| `Babylon60-<etiqueta>-mobile-site.zip` | `npm ci --ignore-scripts` y `npm run build` en `mobile/` |
| `Babylon60-<etiqueta>-macos-x86_64-wheels.zip` | `intel/wheels.sh` en un runner `macos-15-intel` |

Cada ZIP lleva un `.sha256` con la misma atestación. La atestación la firma
el flujo en el commit de la etiqueta, con las acciones fijadas por SHA en
ese archivo.

El sitio móvil incluye `mobile/public/tools/babylon-tools.wasm` tal como
está en el commit. El flujo no lo recompila. `mobile/rust/build.py` solo
puede reconstruir ese módulo descargando el ZIP de Apple Silicon.

Las ruedas son `cbor2` 6.3.0 y `cryptography` 50.0.2 para macOS 14 x86_64,
más la licencia de OpenSSL que copia `intel/wheels.sh`. El script comprueba
el SHA-256 de los dos tarballs y del binario de uv que descarga. El archivo
publicado es el resultado de esa ejecución. No sustituye al instalador
completo de Mac Intel, y no tiene por qué coincidir con los hashes fijados
en `intel/inputs.json` para la publicación `v5.1.0-full.3`.

## Archivos que este repositorio no puede construir

Estos instaladores no entran en la publicación. El flujo no los descarga
para volver a firmarlos: la mayor parte de sus bytes vendría de un archivo
que este repositorio no genera.

| Archivo | Motivo |
| --- | --- |
| `Babylon60-*-full-macOS-arm64.zip` | No hay fuentes ni script aquí que lo produzcan. Es la entrada de `portable/build.py`, `full/build.py`, `full/native.py`, `intel/build.py` y `mobile/rust/build.py`. |
| `Babylon60-*-full-macOS-x86_64.zip` | `intel/build.py` reescribe el ZIP de Apple Silicon con binarios y ruedas cuyos hashes están fijados en `intel/inputs.json`. |
| `Babylon60-*-full-Windows-Linux.zip` | `full/build.py` mezcla el ZIP de Génesis, archivos del ZIP de Apple Silicon y binarios cuyos hashes están fijados en `full/native.json`. Una recompilación puede no repetir esos hashes. |
| `Babylon60-*-Genesis-Windows-Linux.zip` | `portable/build.py` copia árboles del ZIP de Apple Silicon y añade los lanzadores del repositorio. |

Las publicaciones `v5.1.0-full.1`, `v5.1.0-full.2` y `v5.1.0-full.3`
siguen en ese estado: se subieron a mano y `gh attestation verify` no tiene
una atestación de este flujo que mostrar para sus ZIP.

## Comprobar un archivo

Hace falta la [GitHub CLI](https://cli.github.com/) con la sesión iniciada
(`gh auth login`). Sustituye `ARCHIVO` por el ZIP o por su `.sha256`:

```bash
gh attestation verify ARCHIVO \
  --repo borjamoskv/babylon60-installer \
  --signer-workflow borjamoskv/babylon60-installer/.github/workflows/release.yml
```

`--signer-workflow` exige que la firma proceda de este flujo y no de otro
archivo del repositorio. La salida identifica el commit. El archivo del
flujo en ese commit es el que construyó el ZIP.

La guía de GitHub está en [Using artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations). El manual del comando está en [gh attestation verify](https://cli.github.com/manual/gh_attestation_verify).

## Permisos del flujo

El valor inicial es ninguno. Cada trabajo pide solo lo que usa.

| Trabajo | Permisos |
| --- | --- |
| Construcción del sitio y de las ruedas | `contents: read`, `id-token: write`, `attestations: write` |
| Publicación | `contents: write`, `actions: read`, `attestations: read` |

`id-token: write` y `attestations: write` sirven para firmar la procedencia
en el trabajo que construye el archivo. `contents: write` queda en el
trabajo que crea la publicación. Ese trabajo descarga los archivos
(`actions: read`) y comprueba la atestación (`attestations: read`) antes de
crearla. No vuelve a firmar.

Las acciones `actions/checkout`, `actions/attest-build-provenance`,
`actions/upload-artifact` y `actions/download-artifact` están fijadas por
el SHA del commit. La publicación la crea el `gh` del runner: `gh release
create` recibe los archivos, prepara un borrador, los adjunta y publica.
