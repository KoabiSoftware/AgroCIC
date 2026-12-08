param(
    [Parameter(Mandatory = $true)][string]$CompilerPath,
    [Parameter(Mandatory = $true)][string]$ReleaseDirectory,
    [Parameter(Mandatory = $true)][string]$RuntimeDirectory,
    [Parameter(Mandatory = $true)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$release = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
$runtime = (Resolve-Path -LiteralPath $RuntimeDirectory).Path
$compiler = (Resolve-Path -LiteralPath $CompilerPath).Path
$app = Get-Item -LiteralPath (Join-Path $release 'AgroCIC.exe')
$fileVersion = $app.VersionInfo.ProductVersion
if ($fileVersion -notmatch '^(\d+\.\d+\.\d+)\+(\d+)$') {
    throw "Version de Flutter no reconocida: $fileVersion"
}
$appVersion = $Matches[1]
$productVersion = "$appVersion.$($Matches[2])"
$output = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$stage = Join-Path $output ('.build-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $stage 'payload'
New-Item -ItemType Directory -Path $payload | Out-Null

Copy-Item -LiteralPath $app.FullName -Destination $payload
Copy-Item -LiteralPath (Join-Path $release 'data') -Destination $payload -Recurse
foreach ($directory in @($release, $runtime)) {
    Get-ChildItem -LiteralPath $directory -File -Filter '*.dll' | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $payload
    }
}
foreach ($required in @('data/app.so', 'data/icudtl.dat', 'flutter_windows.dll', 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')) {
    if (!(Test-Path -LiteralPath (Join-Path $payload $required) -PathType Leaf)) {
        throw "Falta un componente del instalador: $required"
    }
}

function InstalledPath($entry) {
    $relative = $entry.FullName.Substring($payload.Length + 1)
    return '"$INSTDIR\' + $relative.Replace('$', '$$') + '"'
}

# Remove only the files shipped by the installer and their empty directories.
$uninstallCommands = @(
    Get-ChildItem -LiteralPath $payload -Recurse -File | ForEach-Object { 'Delete ' + (InstalledPath $_) }
    Get-ChildItem -LiteralPath $payload -Recurse -Directory | Sort-Object { $_.FullName.Length } -Descending |
        ForEach-Object { 'RMDir ' + (InstalledPath $_) }
)
$uninstallList = Join-Path $stage 'uninstall-files.nsh'
Set-Content -LiteralPath $uninstallList -Value $uninstallCommands -Encoding UTF8
$setup = Join-Path $output 'AgroCIC-Setup-x64.exe'
$script = Join-Path $PSScriptRoot '../apps/mobile/windows/installer/AgroCIC.nsi'
& $compiler "/DAPP_DIR=$payload" "/DUNINSTALL_LIST=$uninstallList" "/DOUTPUT_FILE=$setup" "/DAPP_VERSION=$appVersion" "/DFILE_VERSION=$productVersion" $script
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-Item -LiteralPath $setup | Select-Object FullName, Length
