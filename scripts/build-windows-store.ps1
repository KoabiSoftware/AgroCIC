param(
    [Parameter(Mandatory = $true)][string]$MakeAppxPath,
    [Parameter(Mandatory = $true)][string]$ReleaseDirectory,
    [Parameter(Mandatory = $true)][string]$RuntimeDirectory,
    [Parameter(Mandatory = $true)][string]$OutputDirectory,
    [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9.-]{3,50}$')][string]$PackageName,
    [Parameter(Mandatory = $true)][string]$Publisher,
    [Parameter(Mandatory = $true)][string]$PublisherDisplayName
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows-release-payload.ps1')

$makeAppx = (Resolve-Path -LiteralPath $MakeAppxPath).Path
$app = Get-Item -LiteralPath (Join-Path $ReleaseDirectory 'AgroCIC.exe')
$fileVersion = $app.VersionInfo.ProductVersion
if ($fileVersion -notmatch '^(\d+\.\d+\.\d+)\+\d+$') {
    throw "Version de Flutter no reconocida: $fileVersion"
}
$version = $Matches[1]
$output = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$stage = New-Item -ItemType Directory -Path (Join-Path $output ('.build-' + [Guid]::NewGuid().ToString('N')))
$payload = Join-Path $stage.FullName 'payload'
Copy-WindowsReleasePayload -ReleaseDirectory $ReleaseDirectory -RuntimeDirectory $RuntimeDirectory -Destination $payload

$assets = New-Item -ItemType Directory -Path (Join-Path $payload 'Assets')
Add-Type -AssemblyName System.Drawing
$iconPath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../apps/mobile/web/icons/Icon-512.png')).Path
$icon = [System.Drawing.Image]::FromFile($iconPath)
try {
    foreach ($size in @(44, 50, 150)) {
        $logo = [System.Drawing.Bitmap]::new($icon, $size, $size)
        try {
            $logo.Save((Join-Path $assets.FullName "Logo$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $logo.Dispose()
        }
    }
} finally {
    $icon.Dispose()
}

$publisherXml = [System.Security.SecurityElement]::Escape($Publisher)
$publisherNameXml = [System.Security.SecurityElement]::Escape($PublisherDisplayName)
$manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="$PackageName" Publisher="$publisherXml" Version="$version.0" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>AgroCIC</DisplayName>
    <PublisherDisplayName>$publisherNameXml</PublisherDisplayName>
    <Logo>Assets\Logo50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="es" />
  </Resources>
  <Applications>
    <Application Id="AgroCIC" Executable="AgroCIC.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="AgroCIC" Description="Organiza tus parcelas y consulta tus planes de fertilizaci&#243;n."
                          BackgroundColor="#103326" Square150x150Logo="Assets\Logo150.png" Square44x44Logo="Assets\Logo44.png" />
      <Extensions>
        <uap:Extension Category="windows.protocol">
          <uap:Protocol Name="io.agrocic.app" />
        </uap:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
    <DeviceCapability Name="location" />
  </Capabilities>
</Package>
"@
Set-Content -LiteralPath (Join-Path $payload 'AppxManifest.xml') -Value $manifest -Encoding UTF8

$filename = "AgroCIC-$version-x64.msix"
$temporaryPackage = Join-Path $stage.FullName $filename
& $makeAppx pack /d $payload /p $temporaryPackage
if ($LASTEXITCODE -ne 0) {
    throw "MakeAppx rechazo el paquete con el codigo $LASTEXITCODE"
}
$package = Join-Path $output $filename
Move-Item -LiteralPath $temporaryPackage -Destination $package -Force
Get-Item -LiteralPath $package | Select-Object FullName, Length
