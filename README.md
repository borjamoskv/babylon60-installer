# BABYLON-60 · Tu historia empieza aquí

En un ledger nuevo, el primer evento de CORTEX es **Génesis #000001**. En cuanto el entorno está
listo, el instalador crea el ledger local, registra el evento y verifica la
cadena. Verás la fecha UTC y una huella calculada a partir de tu primer evento.

| Sistema | Descarga | Primer paso tras extraer el ZIP |
| --- | --- | --- |
| Windows x64 o Windows 11 ARM64 | [Edición completa con ERIDU][full] | Doble clic en `Instalar-Windows.cmd` |
| Linux x86-64 o ARM64 con glibc | [Edición completa con ERIDU][full] | Ejecuta `bash install.sh --serve` |
| macOS 14+ · Apple Silicon | [Edición completa con ERIDU][mac] | [Instala desde Terminal](#macos-con-apple-silicon) |

## Tu primer evento

Génesis incluye un identificador local aleatorio y la versión de BABYLON-60.
Si ya tienes un ledger con eventos, la instalación conserva el historial,
comprueba la cadena y muestra la huella original. Una verificación fallida
detiene el proceso. Puedes elegir otro directorio con `BABYLON_HOME`.

| Sistema | Ledger predeterminado |
| --- | --- |
| Windows | `%USERPROFILE%\.babylon60\mcp_ledger.db` |
| Linux y macOS | `~/.babylon60/mcp_ledger.db` |

## Windows y Linux

[Descarga la edición completa para Windows y Linux][full] y extrae **todo**
el ZIP en una carpeta de tu usuario. Conserva la carpeta después de instalar.
Si ya tienes la edición de terminal, extrae esta edición en otra carpeta.
CORTEX reutiliza el ledger de tu usuario. Si elegiste un `BABYLON_HOME`
personalizado, mantenlo al instalar.

Reserva **15 GB libres** para la descarga, los modelos y los archivos temporales.
La primera instalación necesita Internet. Prepara Python 3.12 y las dependencias,
registra o verifica Génesis y prueba las herramientas locales. Después descarga
Ollama y unos 4 GB de modelos. El instalador comprueba el SHA-256 de los
ejecutables incluidos y del archivo de Ollama antes de utilizarlos.

### Windows

Haz doble clic en **`Instalar-Windows.cmd`**. El lanzador abre Windows PowerShell
con una política de ejecución temporal para ese proceso. En Windows 11 ARM64
usa Python x64 y ejecutables ARM64 para ERIDU, Ollama, AXIOM-0 y Anvil.

### Linux

Necesitas Bash, curl, tar, gzip, sha256sum y zstd. Abre una terminal en la
carpeta extraída y ejecuta el instalador.

```bash
bash install.sh --profile full --serve
```

### Primer arranque de ERIDU

El instalador prueba una respuesta de **Qwen3-VL 4B Instruct** y un vector
de **Qwen3 Embedding 0.6B**. Cuando aparezcan las direcciones siguientes,
mantén abierta la terminal. Puedes cerrar ERIDU con Ctrl+C.

- **Panel local** · [Abrir ERIDU](http://127.0.0.1:1234/hud)
- **API compatible con OpenAI** · `http://127.0.0.1:1234/v1`

Para abrirlo de nuevo con los modelos guardados en `.babylon-runtime`,
haz doble clic en `ERIDU-Windows.cmd` o usa `bash eridu.sh` en Linux.
Si el puerto está ocupado, usa `.\ERIDU-Windows.cmd --port 1235` en
PowerShell o `bash eridu.sh --port 1235` en Linux y abre el panel en el 1235.

### Herramientas incluidas

Desde la carpeta de instalación puedes abrir un REPL de AXIOM-0, comprobar
tipos y consultar el AST con Anvil-Lang MIT, verificar evidencias y obtener
un inventario de archivos generados sin borrarlos. Conectar Codex es opcional.

| Herramienta | Windows · PowerShell | Linux · Bash |
| --- | --- | --- |
| AXIOM-0 | `.\.venv\Scripts\micro-axiom-0.exe` | `.venv/bin/micro-axiom-0` |
| Anvil-Lang | `.\.venv\Scripts\anvil.exe check archivo.anv` | `.venv/bin/anvil check archivo.anv` |
| NEMESIS | `.\.venv\Scripts\nemesis-verify.exe --pack carpeta` | `.venv/bin/nemesis-verify --pack carpeta` |
| SHARUR | `.\.venv\Scripts\sharur-inventory.cmd carpeta` | `.venv/bin/sharur-inventory carpeta` |
| CORTEX MCP | `.\.venv\Scripts\babylon60.exe setup --client codex` | `.venv/bin/babylon60 setup --client codex` |

Si solo necesitas la CLI y MCP, también puedes descargar la
[edición de terminal][portable] y su [suma SHA-256][sum]. Incluye Génesis
y omite la descarga de los modelos.

<details>
<summary>Verificar la edición completa de Windows y Linux</summary>

En PowerShell usa `Get-FileHash .\Babylon60-v5.1.0-full-Windows-Linux.zip`.
En Linux usa `sha256sum Babylon60-v5.1.0-full-Windows-Linux.zip`.
Compara el resultado con la [suma publicada][fullsum] antes de extraer el archivo.

```text
690ca89578637d1bc8b4750ba4426b6280396ab017d2ed9589017104fe7d39ee
```

</details>

<a id="instalar-en-un-paso"></a>

## macOS con Apple Silicon

Instala **CORTEX PERSIST con su ledger SQLite**, **ERIDU** con inferencia local,
el verificador **NEMESIS**, el REPL de **AXIOM-0**, la edición MIT de
**Anvil-Lang** y el inventario de limpieza **SHARUR**. Requiere macOS 14 o
posterior en un Mac con Apple Silicon.
La primera instalación descarga unos 4 GB de modelos y dependencias.

Pega este bloque de una vez en Terminal, desde cualquier carpeta. Verifica
la descarga, instala en `~/BABYLON-60-full.3` y arranca ERIDU.

```bash
bash <<'BABYLON_INSTALL'
set -euo pipefail

release='https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3'
asset='Babylon60-v5.1.0-full-macOS-arm64.zip'
destination="$HOME/BABYLON-60-full.3"
if [ -e "$destination" ] || [ -L "$destination" ]; then
    printf 'La carpeta ya existe: %s\n' "$destination" >&2
    exit 1
fi

stage=$(mktemp -d "${TMPDIR:-/tmp}/babylon60-release.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
curl -q --proto '=https' --fail --location --silent --show-error \
    "$release/$asset" --output "$stage/$asset"
curl -q --proto '=https' --fail --location --silent --show-error \
    "$release/$asset.sha256" --output "$stage/checksum"
read -r expected < "$stage/checksum"
actual=$(shasum -a 256 "$stage/$asset")
actual=${actual%% *}
if [ "$expected" != '31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea' ] || [ "$actual" != "$expected" ]; then
    echo 'La suma SHA-256 del instalador no coincide.' >&2
    exit 1
fi

mkdir "$destination"
ditto -x -k "$stage/$asset" "$destination"
bash "$destination/install.sh" --profile full --serve --port "${BABYLON_ERIDU_PORT:-1234}"
BABYLON_INSTALL
```

Mientras la terminal siga abierta, ERIDU atiende en `http://127.0.0.1:1234/v1`.
Si ese puerto está ocupado, ejecuta `export BABYLON_ERIDU_PORT=1235` antes de pegar el bloque.

También puedes descargar el [ZIP para macOS][mac], descomprimirlo y
ejecutar `bash install.sh --profile full --serve` desde esa carpeta. El ZIP
incluye la guía de uso y la configuración opcional de clientes MCP.

### Reanudar una instalación

Si ya descomprimiste esta versión y se interrumpió la descarga de los modelos,
ejecuta el instalador desde su carpeta. Al reanudar, CORTEX comprueba la huella
sin duplicar el evento Génesis.

```bash
cd "$HOME/BABYLON-60-full.3" && bash install.sh --profile full --serve --port "${BABYLON_ERIDU_PORT:-1234}"
```

### Herramientas incluidas en macOS

Puedes ejecutar estos comandos desde la carpeta de instalación.

- `.venv/bin/micro-axiom-0` abre el REPL de AXIOM-0.
- `.venv/bin/anvil check archivo.anv` comprueba tipos estáticamente.
  `.venv/bin/anvil ast archivo.anv` imprime el AST en JSON. Esta edición MIT
  no usa el motor Z3.
- `.venv/bin/sharur-inventory /ruta/a/revisar` enumera candidatos de
  limpieza y sus tamaños aparentes. Opera en modo de solo lectura.
- `.venv/bin/nemesis-verify --pack /ruta/al/paquete` verifica evidencias.
- `.venv/bin/babylon60 setup --client codex` registra el servidor MCP de
  CORTEX PERSIST en Codex.

[portable]: https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-Genesis-Windows-Linux.zip
[sum]: https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-Genesis-Windows-Linux.zip.sha256
[mac]: https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-full-macOS-arm64.zip
[full]: https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-full-Windows-Linux.zip
[fullsum]: https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/Babylon60-v5.1.0-full-Windows-Linux.zip.sha256
