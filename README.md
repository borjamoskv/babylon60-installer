# BABYLON-60 · Instalador para macOS

Instala **CORTEX PERSIST con su ledger SQLite**, **ERIDU** con inferencia local,
el verificador **NEMESIS**, el REPL de **AXIOM-0**, la edición MIT de
**Anvil-Lang** y el inventario de limpieza **SHARUR**. Requiere macOS 14 o
posterior en un Mac con Apple Silicon.
La primera instalación descarga unos 4 GB de modelos y dependencias.

## Instalar en un paso

Pega este bloque de una vez en Terminal, desde cualquier carpeta. Verifica
la descarga, instala en `~/BABYLON-60-full.2` y arranca ERIDU.


```bash
bash <<'BABYLON_INSTALL'
set -euo pipefail

release='https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.2'
asset='Babylon60-v5.1.0-full-macOS-arm64.zip'
destination="$HOME/BABYLON-60-full.2"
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
if ! [[ "$expected" =~ ^[a-f0-9]{64}$ ]] || [ "$actual" != "$expected" ]; then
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

También puedes descargar el [ZIP de la versión][release], descomprimirlo y
ejecutar `bash install.sh --profile full --serve` desde esa carpeta. El ZIP
incluye la guía de uso y la configuración opcional de clientes MCP.

## Herramientas incluidas

Desde la carpeta de instalación:

- `.venv/bin/micro-axiom-0` abre el REPL de AXIOM-0.
- `.venv/bin/anvil check archivo.anv` comprueba tipos estáticamente.
  `.venv/bin/anvil ast archivo.anv` imprime el AST en JSON. Esta edición MIT
  no usa el motor Z3.
- `.venv/bin/sharur-inventory /ruta/a/revisar` enumera candidatos de
  limpieza y sus tamaños aparentes. Opera en modo de solo lectura.
- `.venv/bin/nemesis-verify --pack /ruta/al/paquete` verifica evidencias.
- `.venv/bin/babylon60 setup --client codex` registra el servidor MCP de
  CORTEX PERSIST en Codex.

[release]: https://github.com/borjamoskv/babylon60-installer/releases/tag/v5.1.0-full.2
