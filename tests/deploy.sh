#!/bin/bash
# Выкладка только если всё зелёное: синтаксис JS + смоук-тесты, потом push
set -e
cd "$(dirname "$0")/.."
python3 -c "import re;h=open('index.html').read();open('/tmp/_chk.js','w').write(re.findall(r'<script>([\s\S]*?)</script>',h)[-1])"
node --check /tmp/_chk.js
python3 tests/smoke.py
git push origin HEAD:main
