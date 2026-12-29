// Сборка для Playgama и других площадок (сессия 64): связка bridge_glue.js на поддельном Bridge (tools/fake_bridge.js),
// сохранения через bridge.storage (core/storage.js), отличия сборки (core/platform.js) и YSDK в этой сборке:
// межстраничная без своих таймеров, одно продолжение за рекламу, caps (лидеры/вход/оценка) от площадки.
// Настоящий Bridge 2.5.3 в браузере — tools/bridge_e2e.mjs.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

let ok = 0, bad = 0;
const check = (c, m) => { if (c) ok++; else { bad++; console.log('FAIL', m); } };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const flush = async () => { for (let i = 0; i < 8; i++) await null; };

// Окружение браузера, как в сборке --platform bridge: __PLATFORM__ до импорта модулей, window.bridge — до игры.
globalThis.__PLATFORM__ = 'bridge';
globalThis.window = globalThis;
const docL = {};
globalThis.document = { hidden: false, addEventListener: (t, f) => { (docL[t] = docL[t] || []).push(f); } };
const winL = {};
globalThis.addEventListener = (t, f) => { (winL[t] = winL[t] || []).push(f); };
const lsMem = new Map();
globalThis.localStorage = { getItem: (k) => (lsMem.has(k) ? lsMem.get(k) : null), setItem: (k, v) => lsMem.set(k, String(v)), removeItem: (k) => lsMem.delete(k) };
const FAKE = fs.readFileSync(path.join(ROOT, 'tools/fake_bridge.js'), 'utf8');
function fakeBridge(opts) { globalThis.__fakeBridgeOptions = opts; vm.runInThisContext(FAKE); return globalThis.__fakeBridge; }

const saved = { level: 7, hints: 3 };
let fb = fakeBridge({ language: 'de', device: 'mobile', store: { 'shikaku_blocks/user://save.cfg': JSON.stringify(saved) } });

const { Platform, IS_BRIDGE } = await import('../src/core/platform.js');
check(IS_BRIDGE && Platform.ID === 'bridge', 'платформа: bridge');
check(Platform.REVIVE_MAX === 1 && !Platform.AD_TIMERS && !Platform.ESC, 'отличия: одно продолжение, без таймеров рекламы, без Esc');

// --- Связка ---
const { installBridgeGlue } = await import('../src/autoload/bridge_glue.js');
installBridgeGlue();
const G = globalThis.GodotYSDK;
const take = () => { const s = G.poll(); return s ? JSON.parse(s) : []; };
const names = (q) => q.map((e) => e[0]);
G.init();
let q = take();
const init = q.find((e) => e[0] === 'init');
check(init && init[1].lang === 'de' && init[1].device === 'mobile', 'init: язык и устройство от Bridge');
check(G.caps && G.caps.leaderboards === false && G.caps.auth === false && G.caps.review === false && G.caps.platform === 'playgama',
  'caps: без лидеров, входа и оценки; площадка playgama ' + JSON.stringify(G.caps));
check(G.caps.rewarded === true, 'caps: награда за рекламу есть, раз Bridge её умеет');
check(names(q).includes('auth') && q.find((e) => e[0] === 'cloud') && JSON.stringify(q.find((e) => e[0] === 'cloud')[1]) === '{}', 'auth и пустое cloud сразу');

G.loadingReady();
await flush();
check(fb.log.some((x) => x[0] === 'progress' && x[1] === 100) && fb.log.some((x) => x[0] === 'message' && x[1] === 'game_ready'), 'loadingReady: прогресс 100 и game_ready');
G.gameplay(true); G.gameplay(false); await flush();
const msgs = fb.log.filter((x) => x[0] === 'message').map((x) => x[1]);
check(msgs.join() === 'game_ready,gameplay_started,gameplay_stopped', 'gameplay_started / gameplay_stopped: ' + msgs.join());

G.showInterstitial(); await flush();
q = take();
check(names(q).join() === 'inter_open,inter_close' && q[1][1] === true, 'межстраничная: открылась и закрылась ' + JSON.stringify(q));
fb.opt.interstitialResult = 'failed'; G.showInterstitial(); await flush(); q = take();
check(names(q).join() === 'inter_close' && q[0][1] === false, 'межстраничная failed -> не показалась');
fb.opt.interstitialResult = 'failed_silent'; G.showInterstitial(); await flush(); q = take();
check(names(q).join() === 'inter_close' && q[0][1] === false, 'межстраничная раньше паузы Bridge (без событий) -> не показалась сразу');
fb.opt.interstitial = false; G.showInterstitial(); q = take();
check(names(q).join() === 'inter_close', 'межстраничной нет на площадке -> не показалась');

G.showRewarded(); await flush(); q = take();
check(names(q).join() === 'rew_open,rew_reward,rew_close', 'награда: открылась, награда, закрылась ' + names(q).join());
fb.opt.rewardedResult = 'closed'; G.showRewarded(); await flush(); q = take();
check(names(q).join() === 'rew_open,rew_close', 'награда закрыта раньше -> без награды');
fb.opt.rewardedResult = 'failed'; G.showRewarded(); await flush(); q = take();
check(names(q).join() === 'rew_close', 'награда failed -> закрыта без награды');

fb.emit(fb.EVENT_NAME.PAUSE_STATE_CHANGED, true);
fb.emit(fb.EVENT_NAME.AUDIO_STATE_CHANGED, false);
q = take();
check(JSON.stringify(q) === JSON.stringify([['api_pause', true], ['audio', false]]), 'пауза и звук площадки ' + JSON.stringify(q));

G.initPayments(); G.purchase('no_ads'); G.checkReview(); G.showBanner(); G.lbEntries('score', 10, 2); G.setScore('score', 5);
await flush(); q = take();
check(names(q).join() === 'pay_failed,purchase,can_review,banner,lb', 'без магазина, оценки, баннера, лидеров ' + names(q).join());
check(q[1][1].ok === false && q[2][1].value === false && q[3][1].showing === false && q[4][1].error, 'ответы «недоступно»');
check(!fb.log.some((x) => x[0] === 'setScore' || x[0] === 'getEntries'), 'лидеры не трогаются, если площадка их не показывает');

// Площадка с лидербордами в игре и входом (например Яндекс через Bridge).
delete globalThis.GodotYSDK;
fb = fakeBridge({ lbType: 'in_game', auth: true, authorized: true, platform: 'yandex', language: 'ru' });
installBridgeGlue();
const G2 = globalThis.GodotYSDK;
G2.init(); G2.poll();
check(G2.caps.leaderboards && G2.caps.auth, 'in_game + вход: лидеры и вход есть');
G2.setScore('score', 42); G2.lbEntries('score', 10, 2); await flush();
q = JSON.parse(G2.poll() || '[]');
const lb = q.find((e) => e[0] === 'lb');
check(fb.log.some((x) => x[0] === 'setScore' && x[1] === 'score' && x[2] === 42) && q.some((e) => e[0] === 'score_set'), 'setScore уходит в Bridge');
check(lb && lb[1].userRank === 1 && lb[1].entries.length === 2 && lb[1].entries[0].id === 'me', 'getEntries: по месту, моё место ' + JSON.stringify(lb && lb[1]));

// Площадка без награды за рекламу (как mock Bridge на localhost) — caps.rewarded = false (сессия 65).
delete globalThis.GodotYSDK;
fb = fakeBridge({ rewarded: false });
installBridgeGlue();
globalThis.GodotYSDK.init(); globalThis.GodotYSDK.poll();
check(globalThis.GodotYSDK.caps.rewarded === false, 'без rewarded на площадке: caps.rewarded = false');

// --- Сохранения через bridge.storage ---
delete globalThis.GodotYSDK;
fb = fakeBridge({ store: { 'shikaku_blocks/user://save.cfg': JSON.stringify(saved) } });
const { Storage } = await import('../src/core/storage.js');
await Storage.preload(['user://save.cfg', 'user://settings.cfg']);
check(fb.log.some((x) => x[0] === 'storage.get' && x[1].length === 2), 'preload: один запрос к bridge.storage');
check(JSON.stringify(Storage.load('user://save.cfg')) === JSON.stringify(saved) && Storage.load('user://settings.cfg') === null, 'load: из Bridge');
Storage.save('user://save.cfg', { level: 8 });
Storage.save('user://save.cfg', { level: 9 });
check(!fb.log.some((x) => x[0] === 'storage.set'), 'save: не сразу (пачкой)');
Storage.flush();
const sets = fb.log.filter((x) => x[0] === 'storage.set');
check(sets.length === 1 && JSON.parse(fb.store['shikaku_blocks/user://save.cfg']).level === 9, 'flush: одна запись, последнее значение');
Storage.save('user://settings.cfg', { music: false });
document.hidden = true; (docL.visibilitychange || []).forEach((f) => f());
check(fb.log.filter((x) => x[0] === 'storage.set').length === 2 && fb.store['shikaku_blocks/user://settings.cfg'], 'скрытие вкладки: запись сразу');
const iSet = fb.log.map((x) => x[0]).lastIndexOf('storage.set'), iFlush = fb.log.map((x) => x[0]).lastIndexOf('storage.flush');
check(iFlush > iSet, 'скрытие вкладки: после записи — bridge.storage.flush() (Bridge не ждёт своих 5 с)');
Storage.remove('user://settings.cfg');
check(!('shikaku_blocks/user://settings.cfg' in fb.store) && Storage.load('user://settings.cfg') === null, 'remove: из Bridge и кэша');
check(lsMem.size === 0, 'localStorage не тронут');

// --- YSDK в сборке Bridge --- (модули движка ждут либо настоящий document, либо никакого — как в остальных тестах)
delete globalThis.document;
await import('../src/res_index.js');
await import('../src/scripts_index.js');
const { GameState } = await import('../src/autoload/game_state.js');
const { YSDK } = await import('../src/autoload/ysdk.js');
GameState.init();
GameState.level = 2;
check(YSDK.interstitial_wait_reason() === 'level', 'межстраничная: до своего уровня — нет');
GameState.level = 10;
check(YSDK.session_play_ms() === 0 && YSDK.interstitial_wait_reason() === '', 'межстраничная: без своих пауз (первая сразу, интервал — у Bridge)');
check(YSDK.revive_max() === 1, 'продолжение за рекламу — одно');
// Сессия 65: Bridge не поднялся (caps от связки не пришли) — лидеров, входа и оценки нет; про Яндекс Игры — ни слова.
check(!YSDK.caps.leaderboards && !YSDK.caps.auth && !YSDK.caps.review && !YSDK.leaderboards_shown(),
  'caps по умолчанию в сборке Bridge — всё выключено ' + JSON.stringify(YSDK.caps));
YSDK.is_available = true; YSDK.caps.rewarded = false;
check(!YSDK.is_rewarded_available(), 'нет награды на площадке -> is_rewarded_available() false (подсказки без рекламы)');
YSDK.caps.rewarded = true;
check(YSDK.is_rewarded_available(), 'награда есть -> is_rewarded_available() true');
YSDK.is_available = false; YSDK.caps.rewarded = false;
const { LeaderboardData } = await import('../src/scripts/leaderboard_data.js');
const noSdk = LeaderboardData.status_text({ error: LeaderboardData.ERROR_NO_SDK }, false, [], false);
check(noSdk !== '' && !/Яндекс/.test(noSdk), 'лидеры без SDK: без упоминания Яндекс Игр — ' + noSdk);

console.log(`bridge: ${ok} ok, ${bad} fail`);
process.exit(bad ? 1 : 0);
