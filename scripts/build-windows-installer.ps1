param(
    [Parameter(Mandatory = $true)][string]$CompilerPath,
    [Parameter(Mandatory = $true)][string]$ReleaseDirectory,
    [Parameter(Mandatory = $true)][string]$RuntimeDirectory,
    [Parameter(Mandatory = $true)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-release-payload.ps1')
$release = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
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
Copy-WindowsReleasePayload -ReleaseDirectory $release -RuntimeDirectory $RuntimeDirectory -Destination $payload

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
