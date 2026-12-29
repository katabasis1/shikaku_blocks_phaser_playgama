«БЛОКИ ПО ЧИСЛАМ» («Шикаку: Блоки») — ВЕРСИЯ НА PHASER 4. С ЧЕГО НАЧАТЬ
=====================================================================
Головоломка для Яндекс Игр: блоки из лотка ставятся на поле с числами (шикаку + блок-пазл), 500 уровней по главам,
сердца, подсказки, задача дня, лидеры, 8 языков. Перенесена с Godot «один в один» в декабре 2026 ради веса и скорости
загрузки. Godot-версия больше не поддерживается (docs/GODOT_LEGACY.txt).

Две сборки из одного кода (с сессии 64, 29.12): Яндекс Игры (как было) и Playgama и другие площадки через Playgama
Bridge (bun tools/build.mjs --platform bridge; platform/bridge/README.txt, раздел «СБОРКА ДЛЯ PLAYGAMA» ниже).
Репозитории: github.com/katabasis1/shikaku_blocks_phaser (Яндекс, ветка main) и github.com/katabasis1/
shikaku_blocks_phaser_playgama (с 29.12, сессия 65: тот же код + сборка Bridge; база патчей с сессии 65). Рабочая копия
и всё остальное — Pod «шикаку» (с 29.12, сессия 65 — id vlt_vomozKPWB13LVo; прежние vlt_iNDjfxK3f93iIT,
vlt_CvSgrwomuZegQR, vlt_se8GjQoXgC4Wc5 недоступны), каталог phaser_port/. GitHub
отстаёт от Pod, пока пользователь не применит патч (HANDOFF.txt). Pod бывает новым и пустым — тогда он поднимается
из GitHub за пару минут: HANDOFF.txt, «Новый пустой Pod».

ЧИТАТЬ ПО ПОРЯДКУ
1. HANDOFF.txt        — правила работы (всё сразу в Pod!), окружение за минуту, частые команды, текущее состояние.
2. PLAN.txt           — единый план: что не сделано (из Godot PLAN/PROGRESS с прежними номерами + задачи порта),
                        что сделать до выпуска, после выпуска, решения пользователя, риски.
3. CHANGELOG.txt      — что в каждой версии для игрока; версия — VERSION в src/autoload/analytics.js.
4. docs/log/PORT_JOURNAL.txt — журнал всех сессий (новые записи — в конец). Конец файла = где остановились.

ДОКУМЕНТАЦИЯ (docs/)
- docs/GODOT_LEGACY.txt — что из Godot-документации в силе, что устарело, чем заменено; что ещё берётся из Godot zip.
- docs/godot/*.txt      — архив нужных Godot-документов (README: поведение, флаги, цели Метрики; STYLE: вид; MODERATION;
                          DESKTOP; PROMO; PLAN; PROGRESS; HANDOFF_2026-10-12; checklists_15-19). Только чтение.
- docs/PORT_PLAN.txt    — карта «файл Godot -> файл порта» и соглашения кода (перенос закончен, архив).
- docs/RUNTIME.txt      — устройство мини-рантайма «как Godot» (src/gd/): читать перед правкой src/gd/ и сцен.
- docs/PERF_IOS.txt     — расследование 5 к/с на iPhone X (причина — powerPreference) и открытый замер.
- promo/README.txt      — промо-материалы: иконка, обложка, тексты страницы, скриншоты, видео, иконки товаров для
                          консоли (promo/shop_icons) — что выбрано и где.

КОД (phaser_port/)
- src/main.js           — запуск, масштабирование, оболочка Яндекса.   src/autoload/ — GameState, YSDK, Analytics, Audio,
                          Quality, Transition (как autoload Godot).      src/gd/ — мини-рантайм Godot (Node, Control, Tween…).
- src/scripts/, src/scenes_data/, src/shaders/ — игра (имена = имена .gd/.tscn/.gdshader Godot); src/i18n/ — переводы
                          (ключ = русский текст).  src/ — ИСТОЧНИК ПРАВДЫ, конвертеры из Godot не перезапускать.
- public/               — index.html (экран загрузки, Яндекс SDK, ошибки на 8 языках) и assets/ (атлас, шрифты, звук).
- tests/*.test.mjs      — 42 теста на node.  tools/ — сборка (build.mjs), smoke_boot, патч, окружение, промо, снимки,
                          оплата в браузере на поддельном SDK (pay_e2e.mjs + fake_ysdk.js), сборка Bridge с настоящим
                          Playgama Bridge в Chromium (bridge_e2e.mjs; поддельный Bridge — fake_bridge.js).
- platform/bridge/      — playgama-bridge.js 2.5.3 (без изменений, LGPL-3.0) и playgama-bridge-config.json — кладутся
                          в архив Playgama рядом с index.html; README.txt — что сборщик меняет в index.html.
- art/icons/            — значки порта, которых нет в Godot (no_ads, globe + globe.svg, chevron; исходник нейросети —
                          raw/): tools/make_port_icons.py -> атлас (tools/build_assets.py). Остальные иконки — из Godot.
- qa/                   — снимки для проверки глазами (в GitHub не идут).

POD ВНЕ phaser_port/
- release/   — архивы для консоли Яндекс Игр (shikaku_blocks_phaser_<дата>_<что>.zip) и для Playgama
               (shikaku_blocks_phaser_playgama_<дата>_<что>.zip); последний — с самой поздней датой, см. HANDOFF.
- patches/   — патчи «Pod -> GitHub» (git apply в клоне репозитория из имени патча; последний — накопительный).
- source/    — снимки GitHub: shikaku_blocks-main.zip (Godot, нужен тестам и промо), shikaku_blocks_phaser-main_*.zip
               (база для патча; с сессии 65 — ..._playgama.zip, снимок shikaku_blocks_phaser_playgama).
- vendor/    — Phaser 4.2.1, eventemitter3, headless Chromium (сети нет — только отсюда).
- godot_locale/ — de.po, it.po (переводы de/it в формате Godot, для истории; в игре — src/i18n/).

ЯЗЫКИ: ru, en, tr, es, pt, fr, de, it. Язык берётся из Яндекс SDK (в сборке Bridge — bridge.platform.language; языка
нет среди 8 — английский); игрок может выбрать вручную в настройках и паузе (запоминается на устройстве и важнее SDK).
Новые языки — tools/i18n_*.py как образец (PLAN.txt, 21.6).

СБОРКА ДЛЯ PLAYGAMA (сессии 64–65; отличия — шапка src/core/platform.js)
- Код один, площадку выбирает сборщик: __PLATFORM__ = 'bridge' -> src/autoload/bridge_glue.js вместо ysdk_glue.js
  (тот же интерфейс window.GodotYSDK), index.html без sdk.js Яндекса и Метрики (Bridge — первый скрипт, game.js — после
  bridge.initialize; Bridge не поднялся — игра всё равно стартует, сохранения в localStorage).
- Требования Playgama (wiki.playgama.com, game-requirements): сохранения только через bridge.storage (одно чтение при
  запуске, запись копится, при скрытии вкладки — storage.flush()); game_ready, gameplay_started/stopped; пауза и звук
  площадки; Esc ничего не делает; своих таймеров межстраничной нет (паузу держит Bridge, конфиг); «продолжить» за
  рекламу — раз за попытку; магазина и оценки нет; лидеры и вход — только если площадка их умеет; награда за рекламу
  — только если площадка её умеет (иначе подсказки без рекламы, как в Яндекс-сборке без SDK); про Яндекс — ни слова.
- Проверки: tests/bridge.test.mjs (поддельный Bridge, 38), smoke_boot на dist_bridge, tools/bridge_e2e.mjs (настоящий
  Bridge 2.5.3 в Chromium, 37). Команды — HANDOFF.txt, «Частые операции».
