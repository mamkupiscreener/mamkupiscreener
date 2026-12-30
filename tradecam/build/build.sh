#!/bin/bash
# Собирает установщик TradeCam на Linux: bash tradecam/build/build.sh [куда положить]
# Нужны nsis и p7zip-full. Питон с библиотеками (runtime/) берём из прошлого установщика — отдельно он в репозитории не лежит.
set -e
cd "$(dirname "$0")/.."
OUT=$(realpath -m "${1:-TradeCam-Setup.exe}"); V=$(sed -n "s/^VERSION = '\(.*\)'/\1/p" src/engine.py); W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
7z x -y -o"$W/old" TradeCam-Setup.exe runtime >/dev/null
mkdir -p "$W/stage/app/ui"; mv "$W/old/runtime" "$W/stage/runtime"
find "$W/stage/runtime" -name __pycache__ -type d -prune -exec rm -rf {} +
cp src/app.py src/engine.py src/pick.py "$W/stage/app/"; cp src/ui/* "$W/stage/app/ui/"
makensis -V2 -INPUTCHARSET UTF8 -DSRC="$PWD/src" -DOUT="$W/stage/TradeCam.exe" build/launcher.nsi
makensis -V2 -INPUTCHARSET UTF8 -DV="$V" -DSTAGE="$W/stage" -DOUT="$W/setup.exe" build/setup.nsi
mv "$W/setup.exe" "$OUT"; echo "TradeCam $V → $OUT, $(( $(stat -c %s "$OUT") / 1048576 )) МБ"
