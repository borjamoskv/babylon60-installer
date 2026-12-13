# Install the terminal CLI and stdio memory MCP server on Windows.
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Mcp,
    [string]$Ledger,
    [ValidateSet("terminal-mcp")]
    [string]$Profile = "terminal-mcp",
    [ValidateSet("codex", "claude", "cursor", "gemini")]
    [string]$Client
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
if ($Mcp -and $Client) {
    throw "-Client cannot be combined with -Mcp; activate the client separately before starting the stdio server."
}
if ($Client) { $Client = $Client.ToLowerInvariant() }
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
$repoRoot = $PSScriptRoot
$required = @(
    "pyproject.toml", "uv.lock",
    "01_KISH_ENGINE/babylon60/install_genesis.py",
    "01_KISH_ENGINE/babylon60/cli/main_dispatcher.py",
    "01_KISH_ENGINE/babylon60/mcp/cortex_mcp_server.py",
    "01_KISH_ENGINE/babylon60/presentation.md"
)
foreach ($relative in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot $relative) -PathType Leaf)) {
        throw "Missing distribution file: $relative"
    }
}
$cli = Join-Path $repoRoot ".venv/Scripts/babylon60.exe"
$server = Join-Path $repoRoot ".venv/Scripts/babylon60-mcp.exe"
$python = Join-Path $repoRoot ".venv/Scripts/python.exe"
$arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
# The locked cryptography wheels for Windows require x64, including on Windows 11 ARM.
$runtime = if ($arch -eq "ARM64") { "cpython-3.12-windows-x86_64-none" } else { "3.12" }
if ($DryRun) {
    Write-Output "BABYLON_TERMINAL_VERIFIED: $repoRoot"
    Write-Output "Install: uv sync --locked --no-dev --no-editable --quiet --python $runtime"
    Write-Output "CORTEX: verify the local ledger and record genesis only if empty (not executed)."
    Write-Output "CLI: $cli"
    Write-Output "MCP stdio: $server"
    $quotedCli = "'" + $cli.Replace("'", "''") + "'"
    if ($Client) {
        Write-Output "Setup preview after installation (not executed): & $quotedCli setup --client $Client --dry-run"
        Write-Output "Installation and activation are planned only; no executables or global settings are changed."
    } elseif ($Mcp) {
        $quotedServer = "'" + $server.Replace("'", "''") + "'"
        $ledgerArgument = if ($Ledger) { " --ledger '" + $Ledger.Replace("'", "''") + "'" } else { "" }
        Write-Output "Start after installation: & $quotedServer$ledgerArgument"
    } else {
        Write-Output "Codex integration: not activated."
        Write-Output "Activate after installation: & $quotedCli setup --client codex"
    }
    return
}
if (Test-Path -LiteralPath (Join-Path $repoRoot ".git")) {
    $changes = & git -C $repoRoot status --porcelain
    if ($LASTEXITCODE -ne 0) { throw "Cannot verify checkout state" }
    if ($changes) {
        throw "Install from a clean checkout/worktree or the source release bundle; local changes are preserved."
    }
}
$nextStep = if ($PWD.Path -eq $repoRoot) {
    ".\.venv\Scripts\babylon60.exe setup --client codex"
} else {
    "& '" + $cli.Replace("'", "''") + "' setup --client codex"
}
Push-Location -LiteralPath $repoRoot
$previousEnvironment = $env:UV_PROJECT_ENVIRONMENT
$stage = $null
try {
    if (-not $Mcp -and -not [Console]::IsOutputRedirected) {
        Write-Output "`n  BABYLON-60  /  CORTEX     *  Preparando el entorno local..."
    }
    $installed = Get-Command uv.exe -CommandType Application -ErrorAction SilentlyContinue
    if ($installed) {
        $uv = $installed.Source
    } else {
        switch ($arch) {
            "AMD64" {
                $target = "uv-x86_64-pc-windows-msvc"
                $expected = "68200e25de594df92387186bbfb9d9df606ec1d87efaa0ae0c7f690970e53db6"
            }
            "ARM64" {
                $target = "uv-aarch64-pc-windows-msvc"
                $expected = "60c12dc34a8ff0269d7744a3a94506fa8f140618a82194b7bf7834fa789a765b"
            }
            default { throw "Install uv first on this platform: https://docs.astral.sh/uv/" }
        }
        $stage = New-Item -ItemType Directory -Path (Join-Path $repoRoot (".uv-stage-" + [guid]::NewGuid()))
        $archive = Join-Path $stage.FullName "uv.zip"
        $ProgressPreference = "SilentlyContinue"
        Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/astral-sh/uv/releases/download/0.12.0/$target.zip" -OutFile $archive
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) {
            throw "uv SHA-256 mismatch."
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $stage.FullName
        $uv = (Get-ChildItem -LiteralPath $stage.FullName -Recurse -Filter uv.exe -File).FullName
    }
    $env:UV_PROJECT_ENVIRONMENT = Join-Path $repoRoot ".venv"
    & $uv sync --locked --no-dev --no-editable --quiet --python $runtime | ForEach-Object { [Console]::Error.WriteLine($_) }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if (-not (Test-Path -LiteralPath $python -PathType Leaf) -or
        -not (Test-Path -LiteralPath $cli -PathType Leaf) -or
        -not (Test-Path -LiteralPath $server -PathType Leaf)) {
        throw "Installation did not create the CLI and MCP executables"
    }
}
finally {
    $env:UV_PROJECT_ENVIRONMENT = $previousEnvironment
    if ($stage) { Remove-Item -LiteralPath $stage.FullName -Recurse -Force }
    Pop-Location
}
Push-Location -LiteralPath $repoRoot
try {
    if ($Mcp) {
        $genesisArgs = @("--stdio")
        if ($Ledger) { $genesisArgs += "--ledger=$Ledger" }
        & $python -I -X utf8 -m babylon60.install_genesis @genesisArgs
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        if ($Ledger) { & $server --ledger $Ledger } else { & $server }
        exit $LASTEXITCODE
    }
    $welcomeArgs = @()
    if (-not $Client -and -not [Console]::IsOutputRedirected) { $welcomeArgs += @("--next-step", $nextStep) }
    & $python -I -X utf8 -m babylon60.install_genesis @welcomeArgs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if ($Client) {
        & $cli setup --client $Client
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } else {
        & $cli --help | Out-Null
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    if (-not [Console]::IsOutputRedirected) { return }
    Write-Output "CLI installed: $cli"
    Write-Output "MCP stdio: $server"
    if ($Client -eq "codex") {
        Write-Output "Next step: open a new Codex conversation to load Babylon; application of the preferences is not yet evaluated."
    } elseif ($Client) {
        Write-Output "Next step: open a new $Client session to load Babylon; application of the preferences is not yet evaluated."
    } else {
        $quotedCli = "'" + $cli.Replace("'", "''") + "'"
        Write-Output "Codex integration: not activated."
        Write-Output "Next step: & $quotedCli setup --client codex"
    }
}
finally {
    Pop-Location
}
