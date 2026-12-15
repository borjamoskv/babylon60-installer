#!/usr/bin/env bash
# Verified per-user desktop bootstrap. No server, client configuration or elevation.
set -euo pipefail
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
mode=${1:---check}
case "$mode" in --install|--check|--uninstall) ;; *) fail 'Usa --check, --install o --uninstall.' ;; esac
[ "$#" -le 1 ] || fail 'Se admite una sola opción.'
case "${BABYLON_HOME:-}" in ''|/*) ;; *) fail 'Usa la ruta absoluta de tu BABYLON_HOME actual.' ;; esac
target="$HOME/BABYLON-60-full.4"
marker="$target/.babylon60-agent"
receipt="babylon60-installer/v5.1.0-full.4/1"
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

base=https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.4
system=$(uname -s)
cpu=$(uname -m)
case "$system" in
    Darwin)
        [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 14 ] || fail 'Se necesita macOS 14 o posterior.'
        if [ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then cpu=arm64; fi
        case "$cpu" in
            arm64) pin=0ce09024111cb848b51725df25e0c73214ba48de99654e97afbeaa4a090e9728 ;;
            x86_64) pin=1f6a38672ef61af76e2fb28f850a0e08cff5d470a499aa4fe116b97ce3197283 ;;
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
        pin=a732d26bd173d17b4ac7f3a9a8f2e3d68d9bb86b226b4a680b0b5854e3a21380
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
if [ -n "${BABYLON_INSTALLER_ARCHIVES:-}" ]; then
    cp -- "$BABYLON_INSTALLER_ARCHIVES/$asset" "$stage/package.zip"
else
    curl -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 30 --max-time 900 --retry 2 "$base/$asset" -o "$stage/package.zip"
fi
if [ "$system" = Darwin ]; then
    actual=$(shasum -a 256 "$stage/package.zip")
else
    actual=$(sha256sum "$stage/package.zip")
fi
[ "${actual%% *}" = "$pin" ] || fail 'SHA-256 incorrecto. Se detiene la instalación.'
printf 'SHA-256 OK · %s\n' "$pin"
if [ "$mode" = --check ]; then target="$stage/preview"; fi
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
if [ "$system" = Darwin ]; then
    verifier=$(shasum -a 256 scripts/model_pins.py)
else
    verifier=$(sha256sum scripts/model_pins.py)
fi
[ "${verifier%% *}" = 0405c1e5b14ef4e45d39c286424896db75cf0c65d82ea46765a2262923eebd33 ] ||
    fail 'SHA-256 incorrecto para model_pins.py.'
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
