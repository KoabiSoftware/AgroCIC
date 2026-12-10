function Copy-WindowsReleasePayload {
    param(
        [Parameter(Mandatory = $true)][string]$ReleaseDirectory,
        [Parameter(Mandatory = $true)][string]$RuntimeDirectory,
        [Parameter(Mandatory = $true)][string]$Destination
    )

    $release = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
    $runtime = (Resolve-Path -LiteralPath $RuntimeDirectory).Path
    $app = Get-Item -LiteralPath (Join-Path $release 'AgroCIC.exe')
    New-Item -ItemType Directory -Path $Destination | Out-Null
    Copy-Item -LiteralPath $app.FullName -Destination $Destination
    Copy-Item -LiteralPath (Join-Path $release 'data') -Destination $Destination -Recurse
    foreach ($directory in @($release, $runtime)) {
        Get-ChildItem -LiteralPath $directory -File -Filter '*.dll' | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination $Destination
        }
    }
    foreach ($required in @('data/app.so', 'data/icudtl.dat', 'flutter_windows.dll', 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')) {
        if (!(Test-Path -LiteralPath (Join-Path $Destination $required) -PathType Leaf)) {
            throw "Falta un componente de Windows: $required"
        }
    }
}
