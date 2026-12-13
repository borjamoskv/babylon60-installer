# BABYLON-60 · Tu historia empieza aquí

En un ledger nuevo, el primer evento de CORTEX es **Génesis #000001**. En cuanto el entorno está
listo, el instalador crea el ledger local, registra el evento y verifica la
cadena. Verás la fecha UTC y una huella calculada a partir de tu primer evento.

| Sistema | Descarga | Primer paso tras extraer el ZIP |
| --- | --- | --- |
| Windows x64 o Windows 11 ARM64 | [CORTEX · CLI y MCP][portable] | Doble clic en `Instalar-Windows.cmd` |
| Linux x86-64 o ARM64 con glibc | [CORTEX · CLI y MCP][portable] | Ejecuta `bash install.sh` en la carpeta |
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

[Descarga el ZIP para Windows y Linux][portable] y extrae **todo** su
contenido en una carpeta de tu usuario. Conserva la carpeta después de
instalar. Necesitarás conexión a Internet para preparar Python 3.12 y las
dependencias. Si falta `uv`, el instalador descarga una copia temporal,
comprueba su SHA-256 y la elimina al terminar de preparar el entorno.

### Windows

Haz doble clic en `Instalar-Windows.cmd`. El lanzador usa Windows PowerShell
con una política de ejecución temporal para ese proceso. En Windows 11 ARM64
usa Python x64 por compatibilidad con las dependencias. Cuando termine la
instalación podrás cerrar la ventana. Para consultar los comandos, abre
PowerShell en esa carpeta y ejecuta `.\.venv\Scripts\babylon60.exe --help`.

### Linux

Abre una terminal en la carpeta extraída. Necesitas Bash, curl, tar, gzip
y sha256sum. Ejecuta este comando para instalar.

```bash
bash install.sh
```

Después puedes consultar los comandos con `.venv/bin/babylon60 --help`.

En ambos sistemas, conectar Codex u otro cliente MCP es opcional. Para
conectar Codex, sustituye `--help` por `setup --client codex`. Esta edición
de terminal funciona sin descargar los modelos de ERIDU.

<details>
<summary>Verificar la descarga de Windows y Linux</summary>

En PowerShell usa `Get-FileHash .\Babylon60-v5.1.0-Genesis-Windows-Linux.zip`.
En Linux usa `sha256sum Babylon60-v5.1.0-Genesis-Windows-Linux.zip`.
Compara el resultado con la [suma publicada][sum] antes de extraer el archivo.

```text
57a2b6e6d3c0d5c4d6d375e4f5d0431c23b1def6e4598d66737e703816f2d09b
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
