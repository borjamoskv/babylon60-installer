#!/usr/bin/env bash
# Install BABYLON-60 from its source distribution.
set -euo pipefail

DRY_RUN=0
START_MCP=0
RUN_DEMO=0
CLIENT=''
PROFILE='terminal-mcp'
while [ "$#" -gt 0 ]; do
    case "$1" in
        --dry-run) DRY_RUN=1; shift ;;
        --mcp) START_MCP=1; shift ;;
        --demo) RUN_DEMO=1; shift ;;
        --profile)
            if [ "$#" -lt 2 ]; then echo 'Expected --profile <terminal-mcp>.' >&2; exit 2; fi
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
            echo 'Usage: bash install.sh [--dry-run] [--profile terminal-mcp] [--client codex|claude|cursor|gemini] [--demo | --mcp]'
            echo 'Installs the CLI and initializes the local CORTEX ledger. --client activates Codex, Claude Code, Cursor, or Gemini CLI.'
            echo '--demo runs the first-block demo (Linux Landlock or macOS Seatbelt); --mcp starts the stdio memory server.'
            exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 2 ;;
    esac
done
case "$PROFILE" in
    terminal-mcp) ;;
    *) echo 'Expected --profile <terminal-mcp>.' >&2; exit 2 ;;
esac
if [ -n "$CLIENT" ] && [ "$START_MCP" = 1 ]; then
    echo '--client cannot be combined with --mcp; activate Codex separately before starting the stdio server.' >&2
    exit 2
fi
if [ "$RUN_DEMO" = 1 ] && [ "$START_MCP" = 1 ]; then
    echo '--demo cannot be combined with --mcp; run the demo before starting the stdio server.' >&2
    exit 2
fi

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -L)"
for required in pyproject.toml uv.lock 01_KISH_ENGINE/babylon60/install_genesis.py 01_KISH_ENGINE/babylon60/cli/main_dispatcher.py 01_KISH_ENGINE/babylon60/mcp/cortex_mcp_server.py 01_KISH_ENGINE/babylon60/presentation.md; do
    if [ ! -f "$REPO_DIR/$required" ]; then echo "Missing distribution file: $required" >&2; exit 1; fi
done
CLI="$REPO_DIR/.venv/bin/babylon60"
SERVER="$REPO_DIR/.venv/bin/babylon60-mcp"
if [ "$DRY_RUN" = 1 ]; then
    echo "BABYLON_TERMINAL_VERIFIED: $REPO_DIR"
    echo 'Install: uv sync --locked --no-dev --no-editable --quiet --python 3.12'
    echo "CORTEX: verify ${BABYLON_HOME:-$HOME/.babylon60}/mcp_ledger.db and record genesis only if empty (not executed)."
    echo "CLI: $CLI"
    echo "MCP stdio: $SERVER"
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
if [ -e "$REPO_DIR/.git" ]; then
    if ! changes="$(git -C "$REPO_DIR" status --porcelain)"; then
        echo 'Cannot verify checkout state.' >&2; exit 1
    fi
    if [ -n "$changes" ]; then
        echo 'Install from a clean checkout/worktree or the source release bundle; local changes are preserved.' >&2
        exit 1
    fi
fi
DISPLAY_CLI="$CLI"
if [ . -ef "$REPO_DIR" ]; then DISPLAY_CLI=.venv/bin/babylon60; fi
cd "$REPO_DIR"
if [ "$START_MCP" = 0 ] && [ -t 1 ]; then
    printf '\n  BABYLON-60  /  CORTEX     ·  Preparando el entorno local…\n'
fi
UV_VERSION=0.12.0
case "$(uname -sm)" in
    "Linux x86_64") target=uv-x86_64-unknown-linux-gnu
        expected=eaf842262aa1c418d8ecc5605f02ee1ebfd369124fa48548e85f9481a47831a9 ;;
    "Linux aarch64"|"Linux arm64") target=uv-aarch64-unknown-linux-gnu
        expected=2c5d6e3092cc5223b10ff403880cc75121bf64e84644e7a0c69f643b0d89ac95 ;;
    *) echo "Unsupported platform for pinned uv." >&2; exit 1 ;;
esac
stage=$(mktemp -d "$REPO_DIR/.uv-stage.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 2 \
    "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/$target.tar.gz" -o "$stage/uv.tar.gz"
(cd "$stage" && printf '%s  uv.tar.gz\n' "$expected" | sha256sum --check --status) || {
    echo 'uv SHA-256 mismatch.' >&2; exit 1
}
tar -xzf "$stage/uv.tar.gz" -C "$stage" "$target/uv"
UV="$stage/$target/uv"
case "$("$UV" --version)" in
    "uv $UV_VERSION"|"uv $UV_VERSION "*) ;;
    *) echo 'Unexpected uv version.' >&2; exit 1 ;;
esac
UV_PROJECT_ENVIRONMENT="$REPO_DIR/.venv" "$UV" sync --locked --no-dev --no-editable --quiet --python 3.12 >&2
rm -rf -- "$stage"
trap - EXIT
PYTHON="$REPO_DIR/.venv/bin/python"
if [ ! -x "$CLI" ] || [ ! -x "$SERVER" ] || [ ! -x "$PYTHON" ]; then
    echo 'Installation did not create the CLI and MCP executables.' >&2
    exit 1
fi
# Genesis is the first package action, before client setup or server startup.
if [ "$START_MCP" = 1 ]; then
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis --stdio >&2
elif [ -t 1 ] && [ -z "$CLIENT" ] && [ "$RUN_DEMO" = 0 ]; then
    printf -v next_step '%q setup --client codex' "$DISPLAY_CLI"
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis --next-step "$next_step"
else
    "$PYTHON" -I -X utf8 -m babylon60.install_genesis
fi
if [ "$START_MCP" = 1 ]; then
    exec "$SERVER"
fi
if [ -n "$CLIENT" ]; then
    "$CLI" setup --client "$CLIENT"
elif [ "$RUN_DEMO" = 0 ]; then
    "$CLI" --help >/dev/null
fi
DEMO_STATUS=0
if [ "$RUN_DEMO" = 1 ]; then
    if "$CLI" demo; then DEMO_STATUS=0; else DEMO_STATUS=$?; fi
fi
if [ -t 1 ]; then exit "$DEMO_STATUS"; fi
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
exit "$DEMO_STATUS"
