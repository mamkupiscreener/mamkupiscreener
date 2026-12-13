#!/bin/sh
# Прогон проверок воркера (серверного бота) на заглушках: биржи, Telegram и D1 подменены.
# Запуск: sh tests/worker/run_all.sh   — печатает, какие алерты сервер отправил бы в каждом сценарии.
cd "$(dirname "$0")" && cp ../../worker/worker.js w.mjs || exit 1
for f in run*.mjs; do echo "== $f"; timeout 30 node "$f" 2>&1 | head -12; done
rm -f w.mjs
