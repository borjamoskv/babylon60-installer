#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
serve=0
dry=0
port=1234
profile=full
args=()
while (($#)); do
    case "$1" in
        --profile) profile="${2:?Missing profile}"; shift 2 ;;
        --profile=*) profile="${1#--profile=}"; shift ;;
        --serve) serve=1; shift ;;
        --port) port="${2:?Missing port}"; shift 2 ;;
        --dry-run) dry=1; args+=("$1"); shift ;;
        --client) args+=("$1" "${2:?Missing client}"); shift 2 ;;
        -h|--help)
            echo "bash install.sh [--profile full|terminal-mcp] [--serve] [--port 1234] [--dry-run] [--client CLIENT]"
            exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 2 ;;
    esac
done
case "$profile" in
    full) ;;
    terminal-mcp) if ((serve)); then echo 'Use --profile full with --serve.' >&2; exit 2; fi ;;
    *) echo "Unknown profile: $profile" >&2; exit 2 ;;
esac
if ! [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] || ((port > 65535)); then echo "Invalid port" >&2; exit 2; fi
# Bash 3.2 and 4.3 treat an empty array as unset under set -u.
bash install-cortex.sh ${args[@]+"${args[@]}"}
if [[ "$profile" == terminal-mcp ]]; then exit 0; fi
if ((dry)); then
    echo "Plan: AXIOM-0, Anvil, SHARUR, NEMESIS, Ollama, Qwen3-VL, Qwen3 Embedding, ERIDU"
    exit 0
fi
.venv/bin/python -I -X utf8 scripts/install_full.py install
if ((serve)); then
    exec bash eridu.sh --port "$port"
fi
echo "Abrir ERIDU: bash eridu.sh"
