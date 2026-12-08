Unicode true
Name "AgroCIC"
OutFile "${OUTPUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\AgroCIC"
RequestExecutionLevel user
ManifestDPIAware true
CRCCheck force
SetCompressor zlib

!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!define UninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoabiSoftware.AgroCIC"

VIProductVersion "${FILE_VERSION}"
VIAddVersionKey /LANG=1034 "ProductName" "AgroCIC"
VIAddVersionKey /LANG=1034 "CompanyName" "KoabiSoftware"
VIAddVersionKey /LANG=1034 "LegalCopyright" "Copyright (C) KoabiSoftware"
VIAddVersionKey /LANG=1034 "FileDescription" "AgroCIC Windows Setup"
VIAddVersionKey /LANG=1034 "FileVersion" "${FILE_VERSION}"
VIAddVersionKey /LANG=1034 "ProductVersion" "${APP_VERSION}"

!define MUI_ICON "${__FILEDIR__}\..\runner\resources\app_icon.ico"
!define MUI_UNICON "${MUI_ICON}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\AgroCIC.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir AgroCIC"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "AgroCIC requiere Windows 10 o 11 compatible con x64." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Section "AgroCIC"
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${APP_DIR}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\AgroCIC.lnk" "$INSTDIR\AgroCIC.exe"
  WriteRegStr HKCU "${UninstallKey}" "DisplayName" "AgroCIC"
  WriteRegStr HKCU "${UninstallKey}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UninstallKey}" "Publisher" "KoabiSoftware"
  WriteRegStr HKCU "${UninstallKey}" "DisplayIcon" "$INSTDIR\AgroCIC.exe"
  WriteRegStr HKCU "${UninstallKey}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UninstallKey}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UninstallKey}" "NoModify" 1
  WriteRegDWORD HKCU "${UninstallKey}" "NoRepair" 1
SectionEnd

Function un.onInit
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Section "Uninstall"
  !include "${UNINSTALL_LIST}"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\AgroCIC.lnk"
  DeleteRegKey HKCU "${UninstallKey}"
  RMDir "$INSTDIR"
SectionEnd
