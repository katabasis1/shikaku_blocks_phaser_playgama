// Сессия 65: сборка --platform bridge с НАСТОЯЩИМ Playgama Bridge 2.5.3 (platform/bridge/playgama-bridge.js) в headless
// Chromium. На 127.0.0.1 Bridge выбирает платформу mock: язык — из navigator.language, рекламы, лидеров и входа нет,
// storage — localStorage, который пишет сам Bridge. Все ветки связки на поддельном Bridge — tests/bridge.test.mjs.
// Проверяет: порядок загрузки (Bridge и его конфиг раньше game.js), запросы только к своему серверу (ни sdk.js, ни
// Метрики), game_ready и прогресс загрузки 100, caps от площадки (без лидеров, входа, оценки, награды), сохранения —
// одним storage.get при запуске, в localStorage пишет только Bridge, при скрытии вкладки — storage.flush(), Esc без
// паузы, gameplay_started/stopped, уровень проходится подсказками без рекламы, прогресс переживает перезагрузку,
// межстраничная и награда на площадке без рекламы не вешают игру, язык площадки (de; ja -> en), релизная сборка,
// игра без Bridge (файла нет) и с отклонённым initialize — стартует, лидеров нет, про Яндекс ни слова.
// Нужны обе сборки Bridge и Chromium (tools/setup_env.sh):
//   OUT_DIR=dist_bridge_dbg bun tools/build.mjs --platform bridge --debug && bun tools/build.mjs --platform bridge
//   node tools/bridge_e2e.mjs [--shots ПАПКА]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from './promo/cdp.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 720, H = 1280;
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else { bad++; console.log('FAIL', name, extra); } };

// real — настоящий Bridge; missing — playgama-bridge.js отдаёт 404; reject — Bridge, у которого initialize отклоняется.
let MODE = 'real';
let served = [];
const REJECT = "window.bridge = { isInitialized: false, initialize: function () { return Promise.reject(new Error('e2e: initialize rejected')); } };";
function serve(dir, port) {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    served.push(p);
    if (p === '/e2e_blank') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html></html>'); return; }
    if (p === '/playgama-bridge.js' && MODE === 'missing') { res.writeHead(404); res.end(); return; }
    if (p === '/playgama-bridge.js' && MODE === 'reject') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(REJECT); return; }
    const f = path.join(dir, path.normalize(p));
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    const ext = path.extname(f);
    res.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' }[ext] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// До скриптов страницы: журнал window.__e2e — сообщения платформе, прогресс загрузки, storage.get/set/flush (обёртки
// ставятся, когда bridge.initialize выполнился, до game.js), кто пишет в localStorage (по стеку: playgama-bridge.js
// или игра), старт игры (ShikakuBoot.started).
const PRELOAD = `(() => {
  const E = window.__e2e = { msgs: [], progress: [], gets: [], sets: [], flushes: [], ls: [], started: false, failed: '' };
  try {
    const P = Storage.prototype, si = P.setItem, ri = P.removeItem;
    const who = () => (/playgama-bridge\\.js/.test(new Error().stack || '') ? 'bridge' : 'game');
    P.setItem = function (k) { E.ls.push([String(k), who()]); return si.apply(this, arguments); };
    P.removeItem = function (k) { E.ls.push(['-' + String(k), who()]); return ri.apply(this, arguments); };
  } catch (e) { E.lsErr = String(e); }
  // Модули Bridge (b.platform, b.storage) — Proxy: при первом обращении к методу он запоминает обёртку над методом
  // цели, свои свойства поверх уже не видны. Поэтому подменяем метод на прототипе цели (getPrototypeOf у Proxy без
  // ловушки отдаёт прототип цели) — до первого обращения игры: wrap() идёт сразу после initialize, до game.js.
  const hook = (o, name, before) => { const f = o[name]; if (typeof f !== 'function') { E.wrapErr = 'нет ' + name; return; }
    Object.defineProperty(o, name, { configurable: true, writable: true, value: function () { before.apply(null, arguments); return f.apply(this, arguments); } }); };
  function wrap(b) {
    try {
      hook(Object.getPrototypeOf(b.platform), 'sendMessage', (m) => E.msgs.push(String(m)));
      const SP = Object.getPrototypeOf(b.storage);
      hook(SP, 'get', (k) => E.gets.push([].concat(k).map(String)));
      hook(SP, 'set', (k) => E.sets.push([].concat(k).map(String)));
      hook(SP, 'flush', () => E.flushes.push(E.sets.length));
      hook(b, 'setGameLoadingProgress', (x) => E.progress.push(x));
    } catch (e) { E.wrapErr = String(e); }
  }
  let real;
  Object.defineProperty(window, 'bridge', { configurable: true, get() { return real; }, set(v) {
    real = v;
    if (!v || typeof v.initialize !== 'function') return;
    const init = v.initialize;
    v.initialize = function () { return Promise.resolve(init.apply(this, arguments)).then((r) => { wrap(v); return r; }); };
  } });
  let sb;
  Object.defineProperty(window, 'ShikakuBoot', { configurable: true, get() { return sb; }, set(v) {
    sb = v;
    if (!v || typeof v !== 'object') return;
    let st = v.started, fl = v.failed;
    Object.defineProperty(v, 'started', { configurable: true, set(f) { st = f; },
      get() { return st && function () { E.started = true; return st.apply(this, arguments); }; } });
    Object.defineProperty(v, 'failed', { configurable: true, set(f) { fl = f; },
      get() { return fl && function (err) { E.failed = String(err && err.message || err); return fl.apply(this, arguments); }; } });
  } });
})()`;
// Прогресс после обучения — чтобы сразу открывалось меню (как в pay_e2e). На mock Bridge читает его из localStorage.
const SEED = JSON.stringify({ progress: { version: 10, level: 6, tutorial: 65535, level_stars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 } } });

const E = (cdp) => cdp.eval('window.__e2e');
const S = 'window.__shikaku';
const M = `${S}.SceneTree.current_scene`;
const KEYS = ['shikaku_blocks/save.cfg', 'shikaku_blocks/settings.cfg', 'shikaku_blocks/attempts.cfg'];
let requests = [];
const errors = (cdp) => cdp.console.filter((l) => /^\[(exception|error)\]/.test(l) && !/Failed to load resource/.test(l));
async function fresh(cdp, url, seed = null) {
  await cdp.navigate(url.replace('index.html', 'e2e_blank'));
  await cdp.eval(`(() => { localStorage.clear(); ${seed ? `localStorage.setItem('shikaku_blocks/save.cfg', ${JSON.stringify(seed)});` : ''} })()`);
  await open(cdp, url);
}
async function open(cdp, url) {
  served = []; requests = []; cdp.console.length = 0;
  await cdp.navigate(url);
  await cdp.waitFor('window.__e2e.started || window.__e2e.failed', 120000);
}
async function shot(cdp, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name + '.jpg'), await cdp.screenshot('jpeg', 80)); } }
async function key(cdp, k, code, vk) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(60);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}
const order_ok = () => {
  const i = (f) => served.indexOf(f);
  return i('/playgama-bridge.js') >= 0 && i('/playgama-bridge-config.json') > i('/playgama-bridge.js') && i('/game.js') > i('/playgama-bridge-config.json');
};
function foreign() { return requests.filter((u) => !/^(http:\/\/127\.0\.0\.1[:/]|data:|blob:|about:)/.test(u)); }
const caps_off = (c) => c && !c.leaderboards && !c.auth && !c.review && !c.rewarded;

const DBG = path.join(ROOT, process.env.DBG || 'dist_bridge_dbg'), REL = path.join(ROOT, process.env.REL || 'dist_bridge');
for (const d of [DBG, REL]) if (!fs.existsSync(path.join(d, 'playgama-bridge-config.json'))) { console.error('нет сборки Bridge: ' + d); process.exit(2); }
const srv_dbg = await serve(DBG, 8821), srv_rel = await serve(REL, 8822);
const URL_DBG = 'http://127.0.0.1:8821/index.html', URL_REL = 'http://127.0.0.1:8822/index.html';
const cdp = await launch({ port: 9251, width: W, height: H });
await cdp.init_page();
await cdp.viewport(W, H, 1);
await cdp.send('Network.enable');
cdp.on('Network.requestWillBeSent', (p) => requests.push(p.request.url));
await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PRELOAD });
try {
  // 1. Первый запуск (пусто): Bridge mock, порядок загрузки, game_ready, caps, одно чтение сохранений, язык en.
  await fresh(cdp, URL_DBG);
  await cdp.waitFor(`${S} && ${M} && window.__e2e.msgs.includes('game_ready')`, 30000);
  let e = await E(cdp);
  check('запуск: игра стартовала', e.started && !e.failed, e.failed);
  check('порядок: playgama-bridge.js -> playgama-bridge-config.json -> game.js', order_ok(), served.join(' '));
  check('нет sdk.js Яндекса и Метрики', !served.includes('/sdk.js') && !requests.some((u) => /yandex|\/sdk\.js/.test(u)), requests.join(' '));
  const bs = await cdp.eval(`(() => { const b = window.bridge; return { init: b.isInitialized, ver: b.version, id: b.platform.id, lang: b.platform.language }; })()`);
  check('Bridge 2.5.3 инициализирован, площадка mock', bs.init && bs.ver === '2.5.3' && bs.id === 'mock', JSON.stringify(bs));
  check('game_ready и прогресс загрузки 100', e.msgs.includes('game_ready') && e.progress.includes(100), JSON.stringify([e.msgs, e.progress]));
  const y = await cdp.eval(`(() => { const Y = ${S}.YSDK; return { avail: Y.is_available, caps: Y.caps, lb: Y.leaderboards_shown(), rew: Y.is_rewarded_available(), lang: ${S}.GameState.current_language() }; })()`);
  check('YSDK: Bridge доступен, caps mock — без лидеров, входа, оценки, награды', y.avail && caps_off(y.caps) && !y.lb && !y.rew && y.caps.platform === 'mock', JSON.stringify(y));
  check('сохранения: один storage.get (save, settings, attempts)', e.gets.length === 1 && [...e.gets[0]].sort().join() === [...KEYS].sort().join(), JSON.stringify(e.gets));
  check('язык площадки en', y.lang === 'en', y.lang);
  check('Storage на bridge.storage (без отката в localStorage)', !cdp.console.some((l) => /Bridge недоступен/.test(l)));
  // 2. Обучение (уровень 1): Esc без паузы, подсказки без рекламы до победы, gameplay_started/stopped.
  if (!(await cdp.eval(`/game\\.tscn/.test(${M}.scene_file_path || '') || ${M}.name === 'Game'`))) await cdp.eval(`${S}.SceneTree.change_scene_to_file('res://scenes/game/game.tscn')`);
  await sleep(2500);
  await key(cdp, 'Escape', 'Escape', 27);
  await sleep(700);
  check('Esc на уровне: паузы нет', await cdp.eval(`!${M}.paused && !${M}.pause_panel.visible`));
  const lvl0 = await cdp.eval(`${S}.GameState.level`);
  for (let i = 0; i < 60 && !(await cdp.eval(`${M}.finished`)); i++) { await cdp.eval(`${M}.hints.give()`); await sleep(600); }
  check('уровень пройден подсказками, реклама не нужна', await cdp.eval(`${M}.finished && !${M}.hints.needs_ad()`));
  await sleep(1500);
  e = await E(cdp);
  const gs = e.msgs.indexOf('gameplay_started');
  check('gameplay_started, затем gameplay_stopped', gs >= 0 && e.msgs.indexOf('gameplay_stopped', gs) > gs, e.msgs.join());
  await shot(cdp, '1_win');
  // 3. Запись: Storage.flush -> storage.set; в localStorage — только Bridge; скрытие вкладки -> set и storage.flush().
  await cdp.eval(`${S}.Storage.flush()`);
  await sleep(500);
  e = await E(cdp);
  check('победа: сохранение ушло в bridge.storage.set', e.sets.some((k) => k.includes('shikaku_blocks/save.cfg')), JSON.stringify(e.sets));
  const own = e.ls.filter(([k, w]) => w === 'game');
  check('localStorage пишет только Bridge, не игра', own.length === 0 && e.ls.some(([k]) => k === 'shikaku_blocks/save.cfg'), JSON.stringify(e.ls));
  await cdp.eval(`(() => { ${S}.Storage.save('e2e_probe.cfg', { t: Date.now() });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); })()`);
  await sleep(300);
  e = await E(cdp);
  const iProbe = e.sets.findIndex((k) => k.includes('shikaku_blocks/e2e_probe.cfg'));
  check('скрытие вкладки: запись сразу и bridge.storage.flush() после неё', iProbe >= 0 && e.flushes.some((n) => n > iProbe), JSON.stringify([e.sets, e.flushes]));
  check('скрытие вкладки: Bridge mock записал в localStorage', await cdp.eval(`localStorage.getItem('shikaku_blocks/e2e_probe.cfg') !== null`));
  await cdp.eval(`${S}.Storage.remove('e2e_probe.cfg')`);
  const lvl1 = await cdp.eval(`${S}.GameState.level`);
  check('победа: уровень вырос', lvl1 > lvl0, `${lvl0} -> ${lvl1}`);
  // 4. Перезагрузка: прогресс из bridge.storage; меню без магазина и лидеров; реклама на площадке без рекламы.
  await open(cdp, URL_DBG);
  await cdp.waitFor(`${S} && ${M} && !${S}.YSDK.sdk_pending`, 30000);
  check('перезагрузка: прогресс из bridge.storage', (await cdp.eval(`${S}.GameState.level`)) === lvl1);
  if (!(await cdp.eval(`${M}.name === 'Menu'`))) await cdp.eval(`${S}.SceneTree.change_scene_to_file('res://scenes/menu/menu.tscn')`);
  await sleep(2500);
  const menu = await cdp.eval(`(() => { const m = ${M}; return { name: m.name, leaders: !!(m.leaders_button && m.leaders_button.visible),
    shop: !!(m.shop_button && m.shop_button.visible), shown: ${S}.Shop.is_shown ? ${S}.Shop.is_shown() : null }; })()`);
  check('меню: без кнопок лидеров и магазина', menu.name === 'Menu' && !menu.leaders && !menu.shop && !menu.shown, JSON.stringify(menu));
  await shot(cdp, '2_menu');
  const ad = await cdp.eval(`(async () => { const Y = ${S}.YSDK, G = ${S}.GameState, lv = G.level;
    G.level = Math.max(lv, Y.interstitial_from_level);
    const t = (f) => new Promise((r) => { const t0 = performance.now(); f((v) => r([v === undefined ? null : v, Math.round(performance.now() - t0)])); setTimeout(() => r(['timeout', 9999]), 6000); });
    const inter = await t((cb) => Y.show_interstitial(() => cb()));
    const rew = await t((cb) => Y.show_rewarded((v) => cb(v)));
    G.level = lv;
    return { inter, rew, wait: Y.interstitial_wait_reason() }; })()`);
  check('межстраничная на площадке без рекламы: игра сразу идёт дальше', ad.inter[0] !== 'timeout' && ad.inter[1] < 2000, JSON.stringify(ad));
  check('награда на площадке без рекламы: сразу «без награды»', ad.rew[0] === false && ad.rew[1] < 2000, JSON.stringify(ad));
  check('отладочная: без ошибок в консоли', errors(cdp).length === 0, errors(cdp).slice(0, 5).join('\n'));
  check('отладочная: только свой сервер (ни Яндекса, ни CDN)', !foreign().some((u) => /yandex|sdk\.js|unpkg|jsdelivr/.test(u)), foreign().join(' '));
  if (foreign().length) console.log('  (внешние запросы Bridge: ' + [...new Set(foreign().map((u) => new URL(u).host))].join(', ') + ')');

  // 5. Язык площадки: de -> немецкий; ja (нет перевода) -> английский.
  for (const [loc, want] of [['de-DE', 'de'], ['ja-JP', 'en']]) {
    await cdp.send('Emulation.setLocaleOverride', { locale: loc });
    await cdp.send('Network.setUserAgentOverride', { userAgent: await cdp.eval('navigator.userAgent'), acceptLanguage: loc });
    await fresh(cdp, URL_DBG, SEED);
    await cdp.waitFor(`${S} && ${M} && !${S}.YSDK.sdk_pending`, 30000);
    const l = await cdp.eval(`[window.bridge.platform.language, ${S}.GameState.current_language(), navigator.language]`);
    check(`язык ${loc}: Bridge ${loc.slice(0, 2)} -> игра ${want}`, l[0] === loc.slice(0, 2) && l[1] === want, JSON.stringify(l));
    if (loc === 'de-DE') { await sleep(2000); await shot(cdp, '3_menu_de'); }
  }
  await cdp.send('Emulation.setLocaleOverride', {});
  await cdp.send('Network.setUserAgentOverride', { userAgent: await cdp.eval('navigator.userAgent'), acceptLanguage: 'en-US' });

  // 6. Релизная сборка: старт, порядок, game_ready, одно чтение, localStorage — только Bridge, без ошибок.
  await fresh(cdp, URL_REL, SEED);
  await cdp.waitFor(`window.__e2e.msgs.includes('game_ready')`, 30000);
  await sleep(2000);
  e = await E(cdp);
  check('релиз: игра стартовала, game_ready', e.started && !e.failed && e.msgs.includes('game_ready'), JSON.stringify([e.failed, e.msgs]));
  check('релиз: порядок загрузки и одно чтение сохранений', order_ok() && e.gets.length === 1, served.join(' ') + ' ' + JSON.stringify(e.gets));
  check('релиз: в localStorage игра не пишет', !e.ls.some(([, w]) => w === 'game'), JSON.stringify(e.ls));
  check('релиз: нет __shikaku, без ошибок', !(await cdp.eval('!!window.__shikaku')) && errors(cdp).length === 0, errors(cdp).slice(0, 5).join('\n'));
  await shot(cdp, '4_release');

  // 7. Без Bridge (файла нет) и с отклонённым initialize: игра стартует, сохранения — localStorage, лидеров нет.
  for (const mode of ['missing', 'reject']) {
    MODE = mode;
    await fresh(cdp, URL_DBG, SEED);
    await cdp.waitFor(`${S} && ${M} && !${S}.YSDK.sdk_pending`, 30000);
    await sleep(2500);
    e = await E(cdp);
    const st = await cdp.eval(`(() => { const Y = ${S}.YSDK, m = ${M}; return { avail: Y.is_available, caps: Y.caps, name: m.name, level: ${S}.GameState.level,
      leaders: !!(m.leaders_button && m.leaders_button.visible) }; })()`);
    check(`${mode}: игра стартовала, Bridge недоступен`, e.started && !e.failed && !st.avail, JSON.stringify([e.failed, st]));
    check(`${mode}: прогресс из localStorage (откат Storage)`, st.level === 6 && cdp.console.some((l) => /Bridge недоступен/.test(l)), JSON.stringify(st));
    check(`${mode}: caps выключены, кнопки лидеров нет`, caps_off(st.caps) && st.name === 'Menu' && !st.leaders, JSON.stringify(st));
    check(`${mode}: без исключений`, !cdp.console.some((l) => /^\[exception\]/.test(l)), cdp.console.filter((l) => /^\[exception\]/.test(l)).slice(0, 3).join('\n'));
    await shot(cdp, '5_' + mode);
  }
  MODE = 'real';
} catch (err) {
  bad++;
  console.log('FAIL сценарий:', err.message);
  console.log(cdp.console.slice(-15).join('\n'));
} finally {
  cdp.close(); srv_dbg.close(); srv_rel.close();
}
console.log(`bridge_e2e: ok ${ok}, bad ${bad}`);
process.exit(bad ? 1 : 0);
