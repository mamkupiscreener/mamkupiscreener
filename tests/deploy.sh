#!/bin/bash
# Выкладка только если всё зелёное: сборка, воркер, сайт на компьютере и телефоне, игра — потом push
cd "$(dirname "$0")/.." || exit 1
set -e
node build.mjs --check
node --check worker/worker.js
L=$(mktemp -d)
node tests/worker/check.mjs >"$L/worker" 2>&1 & P1=$!
python3 tests/smoke.py >"$L/smoke" 2>&1 & P2=$!
(python3 tests/sweep.py && SWEEP_W=390 python3 tests/sweep.py) >"$L/sweep" 2>&1 & P3=$!
python3 tests/game_touch.py >"$L/game" 2>&1 & P4=$!
bad=0
for x in "$P1 worker" "$P2 smoke" "$P3 sweep" "$P4 game"; do set -- $x; if wait "$1"; then echo "OK   $2"; else echo "FAIL $2"; tail -40 "$L/$2"; bad=1; fi; done
[ $bad = 0 ] || { echo "Есть ошибки — не выкладываю"; exit 1; }
git push origin HEAD:main
