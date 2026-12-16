# Windows PowerShell 5.1+ or PowerShell 7. Check only unless -Install is specified.
[CmdletBinding()]
param([switch]$Install, [switch]$Uninstall)
if ($Install -and $Uninstall) { throw 'Elige una sola operacion.' }
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Usa Windows para este lanzador.' }
$cpu = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($cpu -notin @('AMD64','ARM64')) { throw 'Se necesita Windows x64 o Windows 11 ARM64.' }
if ($env:BABYLON_HOME -and $env:BABYLON_HOME -notmatch '^(?:[a-zA-Z]:[\\/]|\\\\)') {
    throw 'Usa la ruta absoluta de tu BABYLON_HOME actual.'
}
$target = Join-Path $HOME 'BABYLON-60-full.4'
$receipt = 'babylon60-installer/v5.1.0-full.4/1'
$marker = Join-Path $target '.babylon60-agent'
if ($env:BABYLON_HOME) {
    $dataPath = [IO.Path]::GetFullPath($env:BABYLON_HOME) + '\'
    if ($dataPath.StartsWith($target + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Usa un BABYLON_HOME fuera de la aplicacion.'
    }
}

function Move-InstallationAside([string]$State, [string]$Reason) {
    $dir = Get-Item -LiteralPath $target -Force
    $file = Get-Item -LiteralPath $marker -Force
    if (-not $dir.PSIsContainer -or $file.PSIsContainer -or
        (($dir.Attributes -bor $file.Attributes) -band [IO.FileAttributes]::ReparsePoint) -or
        [IO.File]::ReadAllText($marker) -cne "${receipt}:$State") {
        throw 'No se puede retirar esta instalacion. Comprueba su origen.'
    }
    $backup = Join-Path $HOME ('.babylon60-' + $Reason + '-' + [guid]::NewGuid())
    [IO.Directory]::Move($target, $backup)
    Write-Output "$Reason - $backup"
}
if ($Uninstall) {
    Move-InstallationAside installed removed
    Write-Output 'UNINSTALL_OK - Copia conservada. Se mantiene el historial de CORTEX.'
    return
}

if ($Install -and (Test-Path -LiteralPath $target)) {
    throw "Ya existe $target. Comprueba su estado antes de reanudar."
}
$asset = 'Babylon60-v5.1.0-full-Windows-Linux.zip'
$pin = 'a732d26bd173d17b4ac7f3a9a8f2e3d68d9bb86b226b4a680b0b5854e3a21380'
$url = "https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.4/$asset"
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ('babylon60-agent-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $stage | Out-Null
$pending = $false
try {
    Write-Output "BABYLON 60 - Windows $cpu - $asset"
    $zip = Join-Path $stage 'package.zip'
    if ($env:BABYLON_INSTALLER_ARCHIVES) {
        Copy-Item -LiteralPath (Join-Path $env:BABYLON_INSTALLER_ARCHIVES $asset) -Destination $zip
    } else {
        & curl.exe -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 30 --max-time 900 --retry 2 $url -o $zip
        if ($LASTEXITCODE -ne 0) { throw 'Error de descarga.' }
    }
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $pin) { throw 'SHA-256 incorrecto.' }
    Write-Output "SHA-256 OK - $pin"
    if (-not $Install) { $target = Join-Path $stage 'preview' }
    New-Item -ItemType Directory -Path $target | Out-Null
    if ($Install) {
        [IO.File]::WriteAllText($marker, "${receipt}:pending")
        $pending = $true
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $target
    $verifier = Join-Path $target 'scripts/model_pins.py'
    if ((Get-FileHash -LiteralPath $verifier -Algorithm SHA256).Hash -ne '0405c1e5b14ef4e45d39c286424896db75cf0c65d82ea46765a2262923eebd33') {
        throw 'SHA-256 incorrecto para model_pins.py.'
    }
    Push-Location -LiteralPath $target
    try {
        $params = @{Profile='full'; DryRun=(-not $Install)}
        & (Join-Path $target 'install.ps1') @params
        # A local preview can complete without ever invoking a native command.
        if (-not $? -or ($Install -and $LASTEXITCODE -ne 0)) {
            throw "El instalador termino con codigo $LASTEXITCODE."
        }
    } finally { Pop-Location }
    if ($Install) {
        [IO.File]::WriteAllText($marker, "${receipt}:installed")
        $pending = $false
        Write-Output "INSTALL_OK - $target"
        Write-Output 'ERIDU - .\ERIDU-Windows.cmd --port 1234'
    } else {
        Write-Output 'CHECK_OK - Solo comprobacion. No se ha instalado BABYLON 60.'
    }
} finally {
    try {
        if ($pending) { Move-InstallationAside pending failed }
    } finally { Remove-Item -LiteralPath $stage -Recurse -Force }
}
