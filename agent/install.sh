#!/usr/bin/env bash
# Verified per-user desktop bootstrap. No server, client configuration or elevation.
set -euo pipefail
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
mode=${1:---check}
case "$mode" in --install|--check) ;; *) fail 'Usa --check o --install.' ;; esac
[ "$#" -le 1 ] || fail 'Se admite una sola opción.'
case "${BABYLON_HOME:-}" in ''|/*) ;; *) fail 'Usa la ruta absoluta de tu BABYLON_HOME actual.' ;; esac
target="$HOME/BABYLON-60-full.3"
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
trap 'rm -rf -- "$stage"' EXIT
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
mkdir "$target"
if [ "$system" = Darwin ]; then
    ditto -x -k "$stage/package.zip" "$target"
else
    unzip -q "$stage/package.zip" -d "$target"
fi
cd "$target"
if [ "$mode" = --check ]; then
    "${shell[@]}" install.sh --profile full --dry-run
    echo 'CHECK_OK · Solo comprobación. No se ha instalado BABYLON 60.'
    exit 0
fi
"${shell[@]}" install.sh --profile full
printf 'INSTALL_OK · %s\n' "$target"
if [ "$system" = Darwin ]; then
    echo 'ERIDU · .venv/bin/python -I -X utf8 scripts/install_full.py serve --port 1234'
else
    echo 'ERIDU · bash eridu.sh --port 1234'
fi
