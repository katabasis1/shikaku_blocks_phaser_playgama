Сборка для Playgama и других площадок (сессия 64, 29.12.2026) — через Playgama Bridge 2.5.3.

  bun tools/build.mjs --platform bridge            -> dist_bridge/  (архив для Playgama: index.html в корне)
  OUT_DIR=dist_bridge_dbg bun tools/build.mjs --platform bridge --debug   (отладочная: «Сбросить прогресс»)

Файлы здесь:
  playgama-bridge.js            — dist/playgama-bridge.js из npm-пакета @playgama/bridge 2.5.3 (без изменений, LGPL-3.0,
                                  LICENSE.playgama-bridge.txt). Кладётся в архив рядом с index.html: игра ничего не
                                  грузит с чужих сайтов (SDK самой площадки Bridge подгружает сам — так и задумано).
                                  Обновить: npm pack @playgama/bridge, взять package/dist/playgama-bridge.js.
  playgama-bridge-config.json   — настройки Bridge (кладётся рядом с index.html):
                                  loadingScreenType none — свой экран загрузки (index.html), без второго от Bridge;
                                  minimumDelayBetweenInterstitial 60 — пауза между межстраничными держит Bridge, своих
                                  таймеров у игры в этой сборке нет (требование Playgama).

Что сборщик меняет в public/index.html (tools/build.mjs, bridgeIndex): /sdk.js Яндекса -> playgama-bridge.js,
METRIKA_ID -> 0 (Метрика Яндекса выключена), lang/title — английские, game.js грузится после bridge.initialize()
(если Bridge не поднялся — игра всё равно стартует, без рекламы и облака).
Код связки — src/autoload/bridge_glue.js (те же события, что ysdk_glue.js), отличия сборки — src/core/platform.js.
