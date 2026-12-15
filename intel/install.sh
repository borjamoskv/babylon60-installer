#!/usr/bin/env bash
# BABYLON-60 for macOS. Use the architecture-specific release folder.
set -euo pipefail

DRY_RUN=0
START_MCP=0
RUN_DEMO=0
CLIENT=''
PROFILE='full'
SERVE=0
SERVE_PORT=""
while [ "$#" -gt 0 ]; do
    case "$1" in
        --dry-run) DRY_RUN=1; shift ;;
        --mcp) START_MCP=1; shift ;;
        --demo) RUN_DEMO=1; shift ;;
        --serve) SERVE=1; shift ;;
        --port)
            if [ "$#" -lt 2 ] || ! [[ "$2" =~ ^[0-9]{1,5}$ ]] || ((10#$2 < 1 || 10#$2 > 65535)); then
                echo 'Expected --port from 1 to 65535.' >&2; exit 2
            fi
            SERVE_PORT="$2"; shift 2 ;;
        --profile)
            if [ "$#" -lt 2 ]; then echo 'Expected --profile <terminal-mcp|full>.' >&2; exit 2; fi
            PROFILE="$2"; shift 2 ;;
        --profile=*) PROFILE="${1#--profile=}"; shift ;;
        --client)
            if [ "$#" -lt 2 ]; then
                echo 'Expected --client <codex|claude|cursor|gemini>.' >&2; exit 2
            fi
            case "$2" in
                codex|claude|cursor|gemini) CLIENT="$2"; shift 2 ;;
                *) echo 'Expected --client <codex|claude|cursor|gemini>.' >&2; exit 2 ;;
            esac ;;
        --help|-h)
            echo 'Usage: bash install.sh [--dry-run] [--profile terminal-mcp|full] [--client codex|claude|cursor|gemini] [--demo | --mcp | --serve [--port PORT]]'
            echo 'Full on macOS installs CORTEX PERSIST, ERIDU, NEMESIS, AXIOM-0, Anvil MIT and SHARUR.'
            echo 'Installs the CLI and initializes the local CORTEX ledger. --client activates Codex, Claude Code, Cursor, or Gemini CLI.'
            echo '--demo runs the first-block demo (Linux Landlock or macOS Seatbelt); --mcp starts the stdio memory server.'
            exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 2 ;;
    esac
done
case "$PROFILE" in
    terminal-mcp|full) ;;
    *) echo 'Expected --profile <terminal-mcp|full>.' >&2; exit 2 ;;
esac
if [ -n "$SERVE_PORT" ] && [ "$SERVE" = 0 ]; then
    echo '--port requires --serve.' >&2
    exit 2
fi
if [ "$SERVE" = 1 ] && { [ "$PROFILE" != full ] || [ "$START_MCP" = 1 ] || [ "$RUN_DEMO" = 1 ]; }; then
    echo '--serve requires --profile full and cannot be combined with --mcp or --demo.' >&2
    exit 2
fi
if [ -n "$CLIENT" ] && [ "$START_MCP" = 1 ]; then
    echo '--client cannot be combined with --mcp; activate Codex separately before starting the stdio server.' >&2
    exit 2
fi
if [ "$RUN_DEMO" = 1 ] && [ "$START_MCP" = 1 ]; then
    echo '--demo cannot be combined with --mcp; run the demo before starting the stdio server.' >&2
    exit 2
fi

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -L)"
case "$(uname -sm)" in
    "Darwin x86_64")
        if [ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
            echo 'Usa la edición nativa para Apple Silicon.' >&2
            exit 1
        fi
        cpu=x86_64
        target=uv-x86_64-apple-darwin
        expected=d41593beaefc54bab7d062af0ef6ca093bfb81d001d58ebbef39e44423f9c496 ;;
    "Darwin arm64")
        cpu=arm64
        target=uv-aarch64-apple-darwin
        expected=2b9e582af54f84fa50c115427451a6c13e80f43b52f8282b8af5791077317bbf ;;
    *) echo 'Se requiere macOS.' >&2; exit 1 ;;
esac
if [ ! -d "$REPO_DIR/distribution/macos-$cpu" ]; then
    echo "Usa el ZIP de macOS para $cpu." >&2
    exit 1
fi
for required in pyproject.toml uv.lock 01_KISH_ENGINE/babylon60/install_genesis.py 01_KISH_ENGINE/babylon60/cli/main_dispatcher.py 01_KISH_ENGINE/babylon60/mcp/cortex_mcp_server.py 01_KISH_ENGINE/babylon60/presentation.md; do
    if [ ! -f "$REPO_DIR/$required" ]; then echo "Missing distribution file: $required" >&2; exit 1; fi
done
CLI="$REPO_DIR/.venv/bin/babylon60"
SERVER="$REPO_DIR/.venv/bin/babylon60-mcp"
if [ "$PROFILE" = full ]; then
    for required in scripts/install_full.py "distribution/macos-$cpu/eridu-infer" "distribution/macos-$cpu/tools/SHA256SUMS.json"; do
        if [ ! -f "$REPO_DIR/$required" ]; then echo "Missing full distribution file: $required" >&2; exit 1; fi
    done
fi
if [ "$DRY_RUN" = 1 ]; then
    echo "BABYLON_TERMINAL_VERIFIED: $REPO_DIR"
    echo 'Install: verified uv 0.12.0, Python 3.12 and locked dependencies.'
    echo "CORTEX: verify ${BABYLON_HOME:-$HOME/.babylon60}/mcp_ledger.db and record genesis only if empty (not executed)."
    echo "CLI: $CLI"
    echo "MCP stdio: $SERVER"
    if [ "$PROFILE" = full ]; then
        echo 'Full: verify native ERIDU, download pinned Ollama and both local Qwen models, install the evidence verifier, and run checks.'
    fi
    printf 'Agent presentation: %q presentation\n' "$CLI"
    printf 'Post-inference transducer: %q transduce\n' "$CLI"
    if [ -n "$CLIENT" ]; then
        printf 'Setup preview after installation (not executed): %q setup --client %s --dry-run\n' "$CLI" "$CLIENT"
        echo 'Installation and activation are planned only; no executables or global settings are changed.'
    elif [ "$START_MCP" = 1 ]; then
        printf 'Start after installation: %q\n' "$SERVER"
    else
        echo 'Codex integration: not activated.'
        printf 'Activate after installation: %q setup --client codex\n' "$CLI"
    fi
    if [ "$RUN_DEMO" = 1 ]; then
        printf 'Demo after installation (not executed): %q demo\n' "$CLI"
    fi
    exit 0
fi
DISPLAY_CLI="$CLI"
if [ . -ef "$REPO_DIR" ]; then DISPLAY_CLI=.venv/bin/babylon60; fi
cd "$REPO_DIR"
if [ "$START_MCP" = 0 ] && [ -t 1 ]; then
    printf '\n  BABYLON-60  /  macOS        ·   Preparando el entorno local…\n'
fi
UV_VERSION=0.12.0
stage=$(mktemp -d "$REPO_DIR/.uv-stage.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 2 \
    "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/$target.tar.gz" -o "$stage/uv.tar.gz"
printf '%s  uv.tar.gz\n' "$expected" | (cd "$stage" && shasum -a 256 -c -) >&2
tar -xzf "$stage/uv.tar.gz" -C "$stage" "$target/uv"
UV="$stage/$target/uv"
case "$("$UV" --version)" in
    "uv $UV_VERSION"|"uv $UV_VERSION "*) ;;
    *) echo 'Unexpected uv version.' >&2; exit 1 ;;
esac
PYTHON="$REPO_DIR/.venv/bin/python"
export UV_PROJECT_ENVIRONMENT="$REPO_DIR/.venv"
if [ "$cpu" = x86_64 ]; then
    # The locked versions need the two local Intel wheels.
    "$UV" sync --locked --managed-python --python 3.12 --no-dev --no-editable --quiet \
        --no-install-package cryptography --no-install-package cbor2 >&2
    (
        cd "$REPO_DIR/distribution/macos-x86_64/wheels"
        "$UV" pip install --python "$PYTHON" --offline --no-index --no-deps --require-hashes --quiet -r requirements.txt >&2
    )
else
    "$UV" sync --locked --managed-python --python 3.12 --no-dev --no-editable --quiet >&2
fi
"$UV" pip check --python "$PYTHON" --offline --quiet >&2
rm -rf -- "$stage"
trap - EXIT
if [ ! -x "$CLI" ] || [ ! -x "$SERVER" ] || [ ! -x "$PYTHON" ]; then
    echo 'Installation did not create the CLI and MCP executables.' >&2
    exit 1
fi
# Genesis is the first package action, before ERIDU downloads or client setup.
if [ "$START_MCP" = 1 ]; then
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis --stdio >&2
elif [ -t 1 ] && [ -z "$CLIENT" ] && [ "$RUN_DEMO" = 0 ] && [ "$PROFILE" = terminal-mcp ]; then
    printf -v next_step '%q setup --client codex' "$DISPLAY_CLI"
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis --next-step "$next_step"
else
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis
fi
if [ "$PROFILE" = full ]; then
    "$PYTHON" -I -X utf8 "$REPO_DIR/scripts/install_full.py" install >&2
fi
if [ "$START_MCP" = 1 ]; then
    exec "$SERVER"
fi
if [ -n "$CLIENT" ]; then
    "$CLI" setup --client "$CLIENT"
elif [ "$RUN_DEMO" = 0 ] && [ "$PROFILE" != full ]; then
    "$CLI" --help >/dev/null
fi
DEMO_STATUS=0
if [ "$RUN_DEMO" = 1 ]; then
    if "$CLI" demo; then DEMO_STATUS=0; else DEMO_STATUS=$?; fi
fi
if [ -t 1 ] && [ "$PROFILE" = terminal-mcp ]; then exit "$DEMO_STATUS"; fi
echo "CLI installed: $CLI"
echo "MCP stdio: $SERVER"
if [ "$RUN_DEMO" = 0 ]; then
    printf 'First block: %q demo\n' "$CLI"
fi
if [ -z "$CLIENT" ]; then
    echo 'Codex integration: not activated.'
    printf 'Next step: %q setup --client codex\n' "$CLI"
elif [ "$CLIENT" = "codex" ]; then
    echo 'Next step: open a new Codex conversation to load Babylon; application of the preferences is not yet evaluated.'
else
    printf 'Next step: open a new %s session to load Babylon; application of the preferences is not yet evaluated.\n' "$CLIENT"
fi
if [ "$PROFILE" = full ]; then
    printf 'NEMESIS evidence verification: %q --pack <evidence-directory>\n' "$REPO_DIR/.venv/bin/nemesis-verify"
    if [ "$SERVE" = 1 ]; then
        exec "$PYTHON" -I -X utf8 "$REPO_DIR/scripts/install_full.py" serve --port "${SERVE_PORT:-1234}"
    fi
    printf 'Start ERIDU: %q %q serve\n' "$REPO_DIR/.venv/bin/python" "$REPO_DIR/scripts/install_full.py"
fi
exit "$DEMO_STATUS"
