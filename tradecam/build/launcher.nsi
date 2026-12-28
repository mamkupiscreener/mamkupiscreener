; TradeCam.exe — запускает app.py встроенным питоном без консоли
Unicode true
Name "TradeCam"
OutFile "${OUT}"
Icon "${SRC}/ui/icon.ico"
SilentInstall silent
RequestExecutionLevel user
Section
  SetOutPath $EXEDIR
  Exec '"$EXEDIR\runtime\pythonw.exe" "$EXEDIR\app\app.py"'
SectionEnd
