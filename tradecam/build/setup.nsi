; Установщик TradeCam. Собирается через build.sh
Unicode true
SetCompressor /SOLID lzma
!include MUI2.nsh
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\TradeCam"
Name "TradeCam ${V}"
BrandingText "mamkupiscreener · TradeCam ${V}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\TradeCam"
RequestExecutionLevel user
!define MUI_ICON "${STAGE}/app/ui/icon.ico"
!define MUI_UNICON "${STAGE}/app/ui/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\TradeCam.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить TradeCam"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

; Закрыть открытую программу. Без /T: при обновлении установщик — её дочерний процесс и закрыл бы сам себя.
; Её ffmpeg закрывается сам (job), а оставшиеся от версий до 1.1.0 новая версия закроет при запуске
!macro KILL
  ClearErrors
  FileOpen $0 "$APPDATA\TradeCam\app.pid" r
  IfErrors +5
  FileRead $0 $1
  FileClose $0
  nsExec::Exec 'taskkill /F /PID $1 /FI "IMAGENAME eq pythonw.exe"'
  Sleep 900
!macroend

Section "TradeCam"
  !insertmacro KILL
  RMDir /r "$INSTDIR\app"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*"
  WriteUninstaller "$INSTDIR\Удалить TradeCam.exe"
  CreateShortCut "$DESKTOP\TradeCam.lnk" "$INSTDIR\TradeCam.exe" "" "$INSTDIR\app\ui\icon.ico"
  CreateDirectory "$SMPROGRAMS\TradeCam"
  CreateShortCut "$SMPROGRAMS\TradeCam\TradeCam.lnk" "$INSTDIR\TradeCam.exe" "" "$INSTDIR\app\ui\icon.ico"
  CreateShortCut "$SMPROGRAMS\TradeCam\Удалить TradeCam.lnk" "$INSTDIR\Удалить TradeCam.exe"
  WriteRegStr HKCU "${UN}" "DisplayName" "TradeCam"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${V}"
  WriteRegStr HKCU "${UN}" "Publisher" "mamkupiscreener"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\app\ui\icon.ico"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Удалить TradeCam.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  IfSilent 0 +2
  Exec '"$INSTDIR\TradeCam.exe"'
SectionEnd

Section "Uninstall"
  !insertmacro KILL
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\TradeCam.exe"
  Delete "$INSTDIR\Удалить TradeCam.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\TradeCam.lnk"
  RMDir /r "$SMPROGRAMS\TradeCam"
  DeleteRegKey HKCU "${UN}"
SectionEnd
