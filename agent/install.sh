#!/usr/bin/env bash
# Verified per-user desktop bootstrap. No server, client configuration or elevation.
set -euo pipefail
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
mode=${1:---check}
case "$mode" in --install|--check|--uninstall) ;; *) fail 'Usa --check, --install o --uninstall.' ;; esac
[ "$#" -le 1 ] || fail 'Se admite una sola opción.'
case "${BABYLON_HOME:-}" in ''|/*) ;; *) fail 'Usa la ruta absoluta de tu BABYLON_HOME actual.' ;; esac
target="$HOME/BABYLON-60-full.3"
marker="$target/.babylon60-agent"
receipt="babylon60-installer/v5.1.0-full.3/1"
case "${BABYLON_HOME:-}/" in "$target/"*) fail 'Usa un BABYLON_HOME fuera de la aplicación.' ;; esac

# Move the complete tree on the same volume. Never recursively delete a user path.
retire() {
    local backup
    [ -d "$target" ] && [ ! -L "$target" ] || return 1
    [ -f "$marker" ] && [ ! -L "$marker" ] && [ "$(cat "$marker")" = "$receipt:$1" ] || return 1
    backup=$(mktemp -d "$HOME/.babylon60-$2.XXXXXXXX") || return 1
    mv "$target" "$backup/app" || return 1
    printf '%s · %s\n' "$2" "$backup/app"
}
if [ "$mode" = --uninstall ]; then
    retire installed removed || fail 'No se puede retirar esta instalación. Comprueba su origen y cierra ERIDU.'
    echo 'UNINSTALL_OK · Copia conservada. El historial de CORTEX permanece en su sitio.'
    exit 0
fi
if [ "$mode" = --install ] && { [ -e "$target" ] || [ -L "$target" ]; }; then
    fail "Ya existe $target. Conserva la instalación y comprueba su estado antes de reanudar."
fi

base=https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3
system=$(uname -s)
cpu=$(uname -m)
case "$system" in
    Darwin)
        [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] || fail 'Se necesita macOS 14 o posterior.'
        if [ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then cpu=arm64; fi
        case "$cpu" in
            arm64) pin=31012c21a12009a84eb4b479137b7bb35950fc4e2953fe37c155904f1b5a85ea ;;
            x86_64) pin=867eaa9267b0cdfe7f3648e339c46ed630545c639cc8173d1f2bbc4d7cdf500f ;;
            *) fail 'Procesador de Mac no compatible.' ;;
        esac
        asset="Babylon60-v5.1.0-full-macOS-$cpu.zip"
        shell=(/usr/bin/arch "-$cpu" /bin/bash)
        ;;
    Linux)
        case "$cpu" in x86_64|aarch64|arm64) ;; *) fail 'Se necesita Linux x64 o ARM64.' ;; esac
        getconf GNU_LIBC_VERSION >/dev/null 2>&1 || fail 'La edición Linux requiere glibc.'
        for cmd in curl unzip sha256sum tar gzip zstd; do
            command -v "$cmd" >/dev/null || fail "Falta $cmd."
        done
        asset=Babylon60-v5.1.0-full-Windows-Linux.zip
        pin=690ca89578637d1bc8b4750ba4426b6280396ab017d2ed9589017104fe7d39ee
        shell=(bash)
        ;;
    *) fail 'Este lanzador es para macOS y Linux.' ;;
esac
stage=$(mktemp -d "${TMPDIR:-/tmp}/babylon60-agent.XXXXXXXX")
stage=$(cd "$stage" && pwd -P)
pending=0
cleanup() {
    local status=$?
    trap - EXIT INT TERM HUP
    if [ "$pending" = 1 ]; then
        retire pending failed >&2 || echo "Revisa la instalación incompleta en $target." >&2
    fi
    rm -rf -- "$stage"
    exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
printf 'BABYLON 60 · %s %s · %s\n' "$system" "$cpu" "$asset"
curl -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 30 --max-time 900 --retry 2 "$base/$asset" -o "$stage/package.zip"
if [ "$system" = Darwin ]; then
    actual=$(shasum -a 256 "$stage/package.zip")
else
    actual=$(sha256sum "$stage/package.zip")
fi
[ "${actual%% *}" = "$pin" ] || fail 'SHA-256 incorrecto. Se detiene la instalación.'
printf 'SHA-256 OK · %s\n' "$pin"
if [ "$mode" = --check ]; then target="$stage/preview"; fi
# Keep the published ZIP intact. Apply only scripts pinned by commit AND content.
fetch_script() {
    local url="$1" expected="$2" dest="$3" sha
    curl -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 30 --max-time 120 --retry 2 \
        "https://raw.githubusercontent.com/borjamoskv/babylon60-installer/$url" -o "$stage/script"
    if [ "$system" = Darwin ]; then sha=$(shasum -a 256 "$stage/script")
    else sha=$(sha256sum "$stage/script"); fi
    [ "${sha%% *}" = "$expected" ] || fail "SHA-256 incorrecto: $url"
    mv "$stage/script" "$dest"
}
models=553a1d9add945667a2a73344f7f9d604a263e0db
bootstrap=a288e4bf1270cd3c9192c0b058ff7f603637f834
mkdir "$target"
if [ "$mode" = --install ]; then
    printf '%s:pending\n' "$receipt" > "$marker"
    pending=1
fi
if [ "$system" = Darwin ]; then
    ditto -x -k "$stage/package.zip" "$target"
else
    unzip -q "$stage/package.zip" -d "$target"
fi
cd "$target"
fetch_script "$models/full/model_pins.py" 0405c1e5b14ef4e45d39c286424896db75cf0c65d82ea46765a2262923eebd33 scripts/model_pins.py
if [ "$system" = Darwin ]; then
    fetch_script "$bootstrap/intel/install.sh" 7162640198a3518945e95250d43e210c75fe144b81e87764d75c069f5b004316 install.sh
    # The two pinned Mac archives contain different native paths. Keep each one.
    [ "$(grep -c '^        eridu_env = {$' scripts/install_full.py)" = 1 ] || fail 'Lanzador de Mac inesperado.'
    sed '/^        eridu_env = {$/i\
        import runpy\
        verifier = runpy.run_path(str(Path(__file__).with_name("model_pins.py")))\
        verifier["verify_models"](RUNTIME / "models", (CHAT_MODEL, EMBEDDING_MODEL))
' scripts/install_full.py > "$stage/mac.py"
    mv "$stage/mac.py" scripts/install_full.py
else
    fetch_script "$bootstrap/portable/install.sh" 11c13345029c2ffd6085c229d0c9bf4bee9378bc7ec9f01931cd8892172a658f install-cortex.sh
    fetch_script "$bootstrap/full/install.sh" b3b956df1b15a0021f3a7edbc4396d42f73778616159cd8c6138d93bd695570b install.sh
    fetch_script "$models/full/install_full.py" f54c9a13d795c1030d478a38a0f41bf3a7b62bba2b91ca35a6e4e4c4ebee2b9d scripts/install_full.py
fi
chmod 700 install.sh
if [ "$mode" = --check ]; then
    "${shell[@]}" install.sh --profile full --dry-run
    echo 'CHECK_OK · Solo comprobación. No se ha instalado BABYLON 60.'
    exit 0
fi
"${shell[@]}" install.sh --profile full
printf '%s:installed\n' "$receipt" > "$marker"
pending=0
printf 'INSTALL_OK · %s\n' "$target"
if [ "$system" = Darwin ]; then
    echo 'ERIDU · .venv/bin/python -I -X utf8 scripts/install_full.py serve --port 1234'
else
    echo 'ERIDU · bash eridu.sh --port 1234'
fi
