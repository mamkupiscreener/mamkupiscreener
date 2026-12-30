# mamkupiscreener

Скринер для скальпинга криптофьючерсов: сайт на GitHub Pages и воркер Cloudflare (бот Telegram, алерты 24/7).

## Где что лежит

- `src/` — исходники сайта: `src/index.html` (разметка), `src/css/`, `src/js/` (части в порядке подключения), `src/vendor/`.
- `index.html` — **собирается** из `src/`. Руками не правьте: изменения затрёт следующая сборка.
- `worker/worker.js` — сервер бота. Попав в `main`, сам заливается в Cloudflare, если прошли проверки.
- `app.html` — лента алертов внутри Telegram, `game.html` — мини-игра.
- `tradecam/` — TradeCam для Windows: `src/` — исходники, `build/` — сборка установщика, `tests/` — проверки движка. `TradeCam-Setup.exe` и `version.json` — то, что программа скачивает как обновление: меняйте их только вместе.

## Как менять

```bash
node build.mjs                 # собрать index.html после правок в src/
node tests/worker/check.mjs    # сценарии воркера
python3 tests/smoke.py         # сайт (нужен playwright)
bash tests/deploy.sh           # всё проверить и выложить в main
python3 tradecam/tests/check.py       # движок TradeCam (нужны ffmpeg и pillow)
bash tradecam/build/build.sh файл.exe  # собрать установщик TradeCam (нужны nsis и p7zip-full)
```

Все части `src/js/` попадают в один общий скрипт, поэтому функции видят друг друга без импорта.
