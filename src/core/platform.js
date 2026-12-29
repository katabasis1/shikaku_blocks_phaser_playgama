// Площадка сборки (сессия 64, 29.12.2026). tools/build.mjs --platform bridge подставляет __PLATFORM__ = 'bridge' —
// сборка для Playgama и других площадок через Playgama Bridge (src/autoload/bridge_glue.js, public/index.html меняет
// сборщик). Без флага — 'yandex': Яндекс Игры (ysdk_glue.js), как до сессии 64. В node-тестах — 'yandex', если тест не
// поставил globalThis.__PLATFORM__ до импорта.
// Отличия сборки Bridge (требования Playgama, wiki.playgama.com/playgama/sdk/game-requirements):
//   - сохранения только через bridge.storage (core/storage.js), язык — bridge.platform.language;
//   - межстраничную рекламу игра не ограничивает своими таймерами (YSDK.interstitial_wait_reason: только уровень и
//     «Без рекламы»), паузу между показами держит Bridge (playgama-bridge-config.json);
//   - продолжение за рекламу — не больше одного за попытку (REVIVE_MAX, п. 2.2.4);
//   - Esc ничего не делает (п. 1.5.2: Esc на площадках выходит из полноэкранного режима);
//   - магазина, оценки игры нет; лидеры и вход — только если площадка их умеет (YSDK.caps от связки).
/* global __PLATFORM__ */
const P = typeof __PLATFORM__ !== 'undefined' ? __PLATFORM__ : (typeof globalThis !== 'undefined' && globalThis.__PLATFORM__) || 'yandex';
export const PLATFORM = P === 'bridge' ? 'bridge' : 'yandex';
export const IS_BRIDGE = PLATFORM === 'bridge';
export const Platform = {
  ID: PLATFORM,
  IS_BRIDGE,
  REVIVE_MAX: IS_BRIDGE ? 1 : Infinity, // продолжений «+1 сердце» за попытку (Яндекс — без предела, сессия 58)
  AD_TIMERS: !IS_BRIDGE, // свои паузы межстраничной (первая через 4 мин игры, потом раз в 90 с, после награды)
  ESC: !IS_BRIDGE, // Esc — пауза / назад / закрыть окно
};
