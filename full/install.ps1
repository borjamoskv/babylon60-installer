[CmdletBinding()]
param(
    [ValidateSet("full", "terminal-mcp")][string]$Profile = "full",
    [switch]$Serve,
    [ValidateRange(1, 65535)][int]$Port = 1234,
    [switch]$DryRun,
    [ValidateSet("codex", "claude", "cursor", "gemini")][string]$Client
)
$ErrorActionPreference = "Stop"
if ($Serve -and $Profile -ne "full") { throw "Use -Profile full with -Serve." }
$setup = @{DryRun = $DryRun}
if ($Client) { $setup.Client = $Client }
& (Join-Path $PSScriptRoot "install-cortex.ps1") @setup
if ($LASTEXITCODE) { exit $LASTEXITCODE }
if ($Profile -ne "full") { return }
if ($DryRun) {
    Write-Output "Plan: AXIOM-0, Anvil, SHARUR, NEMESIS, Ollama, Qwen3-VL, Qwen3 Embedding, ERIDU"
    return
}
$python = Join-Path $PSScriptRoot ".venv/Scripts/python.exe"
$launcher = Join-Path $PSScriptRoot "scripts/install_full.py"
& $python -I -X utf8 $launcher install
if ($LASTEXITCODE) { exit $LASTEXITCODE }
if ($Serve) {
    & $python -I -X utf8 $launcher serve --port $Port
    exit $LASTEXITCODE
}
Write-Output "Abrir ERIDU: ERIDU-Windows.cmd"
