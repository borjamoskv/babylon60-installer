# Windows PowerShell 5.1+ or PowerShell 7. Check only unless -Install is specified.
[CmdletBinding()]
param([switch]$Install)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Usa Windows para este lanzador.' }
$cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($cpu -notin @('AMD64','ARM64')) { throw 'Se necesita Windows x64 o Windows 11 ARM64.' }
if ($env:BABYLON_HOME -and $env:BABYLON_HOME -notmatch '^(?:[a-zA-Z]:[\\/]|\\\\)') {
    throw 'Usa la ruta absoluta de tu BABYLON_HOME actual.'
}
$target = Join-Path $HOME 'BABYLON-60-full.3'
if ($Install -and (Test-Path -LiteralPath $target)) {
    throw "Ya existe $target. Comprueba su estado antes de reanudar."
}
$asset = 'Babylon60-v5.1.0-full-Windows-Linux.zip'
$pin = '690ca89578637d1bc8b4750ba4426b6280396ab017d2ed9589017104fe7d39ee'
$url = "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.3/$asset"
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ('babylon60-agent-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    Write-Output "BABYLON 60 - Windows $cpu - $asset"
    $zip = Join-Path $stage 'package.zip'
    & curl.exe -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 30 --max-time 900 --retry 2 $url -o $zip
    if ($LASTEXITCODE -ne 0) { throw 'Error de descarga.' }
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $pin) { throw 'SHA-256 incorrecto.' }
    Write-Output "SHA-256 OK - $pin"
    if (-not $Install) { $target = Join-Path $stage 'preview' }
    New-Item -ItemType Directory -Path $target | Out-Null
    Expand-Archive -LiteralPath $zip -DestinationPath $target
    Push-Location -LiteralPath $target
    try {
        $params = @{Profile='full'; DryRun=(-not $Install)}
        & (Join-Path $target 'install.ps1') @params
        if ($LASTEXITCODE -ne 0) { throw "El instalador termino con codigo $LASTEXITCODE." }
    } finally { Pop-Location }
    if ($Install) {
        Write-Output "INSTALL_OK - $target"
        Write-Output 'ERIDU - .\ERIDU-Windows.cmd --port 1234'
    } else {
        Write-Output 'CHECK_OK - Solo comprobacion. No se ha instalado BABYLON 60.'
    }
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
