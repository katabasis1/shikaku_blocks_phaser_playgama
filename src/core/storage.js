// Замена ConfigFile + user://: JSON в localStorage (в iframe Яндекса localStorage может быть закрыт — тогда память).
// Сессия 64: сборка Bridge (core/platform.js) — только bridge.storage (требование Playgama: localStorage игре трогать
// нельзя). Bridge отвечает асинхронно, поэтому до старта игры main.js ждёт Storage.preload(пути) — дальше load()
// читает из кэша. save() кладёт в кэш и пишет в Bridge не сразу, а не чаще раза в BRIDGE_GAP_MS (попытка уровня
// сохраняется на каждый ход — площадке столько записей не нужно); при скрытии вкладки — сразу. Bridge сам копит
// записи и сбрасывает их платформе. Если Bridge не поднялся — как в Яндекс-сборке (localStorage / память).
import { IS_BRIDGE } from './platform.js';

const PREFIX = 'shikaku_blocks/';
const mem = new Map();
function ls() { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } }

const Local = {
  load(path) {
    let s = null;
    const l = ls();
    try { s = l ? l.getItem(PREFIX + path) : null; } catch (e) { s = null; }
    if (s === null) s = mem.has(path) ? mem.get(path) : null;
    if (s === null) return null;
    try { return JSON.parse(s); } catch (e) { return null; }
  },
  save(path, obj) {
    const s = JSON.stringify(obj);
    mem.set(path, s);
    const l = ls();
    try { if (l) l.setItem(PREFIX + path, s); return true; } catch (e) { return false; }
  },
  remove(path) { mem.delete(path); const l = ls(); try { if (l) l.removeItem(PREFIX + path); } catch (e) { /* нет */ } },
};

const BRIDGE_GAP_MS = 3000;
function bridgeStorage() {
  const b = typeof window !== 'undefined' ? window.bridge : null;
  return b && b.isInitialized && b.storage ? b.storage : null;
}
const Bridged = {
  cache: new Map(), dirty: new Set(), timer: null, last_ms: -1e9, writes: 0,
  load(path) {
    const s = Bridged.cache.has(path) ? Bridged.cache.get(path) : null;
    if (s === null) return null;
    try { return JSON.parse(s); } catch (e) { return null; }
  },
  save(path, obj) {
    const s = JSON.stringify(obj);
    if (Bridged.cache.get(path) === s) return true;
    Bridged.cache.set(path, s);
    Bridged.dirty.add(path);
    Bridged.schedule();
    return true;
  },
  remove(path) {
    Bridged.cache.delete(path);
    Bridged.dirty.delete(path);
    const st = bridgeStorage();
    try { if (st) { const r = st.delete([PREFIX + path]); if (r && r.catch) r.catch(() => {}); } } catch (e) { /* нет */ }
  },
  schedule() {
    if (Bridged.timer !== null) return;
    const wait = Math.max(0, Bridged.last_ms + BRIDGE_GAP_MS - Date.now());
    Bridged.timer = setTimeout(Bridged.flush, wait);
  },
  flush() {
    if (Bridged.timer !== null) { clearTimeout(Bridged.timer); Bridged.timer = null; }
    if (Bridged.dirty.size === 0) return;
    const paths = [...Bridged.dirty];
    Bridged.dirty.clear();
    Bridged.last_ms = Date.now();
    const st = bridgeStorage();
    if (!st) return;
    Bridged.writes += 1;
    try {
      const r = st.set(paths.map((p) => PREFIX + p), paths.map((p) => Bridged.cache.get(p)));
      if (r && r.catch) r.catch((e) => console.warn('Storage: bridge.storage.set не удался', e));
    } catch (e) { console.warn('Storage: bridge.storage.set не удался', e); }
  },
  // Отправить накопленное Bridge площадке сразу (bridge.storage.flush; в его очереди — после нашей set).
  push() {
    const st = bridgeStorage();
    try { if (st && typeof st.flush === 'function') { const r = st.flush(); if (r && r.catch) r.catch(() => {}); } } catch (e) { /* нет */ }
  },
  async preload(paths) {
    const st = bridgeStorage();
    if (!st) return false;
    const keys = paths.map((p) => PREFIX + p);
    let values = [];
    try { values = await st.get(keys, false); } catch (e) { console.warn('Storage: bridge.storage.get не удался', e); values = []; }
    paths.forEach((p, i) => {
      const v = Array.isArray(values) ? values[i] : null;
      if (v === null || v === undefined || v === '') return;
      Bridged.cache.set(p, typeof v === 'string' ? v : JSON.stringify(v));
    });
    if (typeof document !== 'undefined') {
      // Сессия 65: Bridge 2.5.3 копит записи 5 с и сам сбрасывает их при скрытии — но его обработчики поставлены раньше
      // наших (initialize до игры), и запись, сделанная здесь, ждала бы следующих 5 с (закрытие вкладки — только
      // резервная копия Bridge). Поэтому после своей записи просим Bridge отправить всё сразу: storage.flush().
      const now = () => { Bridged.flush(); Bridged.push(); };
      document.addEventListener('visibilitychange', () => { if (document.hidden) now(); });
      window.addEventListener('pagehide', now);
    }
    return true;
  },
};

let backend = Local;
export const Storage = {
  // Раздел файла (ConfigFile.get_section) — объект или null, если файла нет.
  load(path) { return backend.load(path); },
  save(path, obj) { return backend.save(path, obj); },
  remove(path) { backend.remove(path); },
  // До GameState.init (main.js). Яндекс — ничего не ждёт. Bridge — читает пути из bridge.storage в кэш.
  async preload(paths) {
    if (!IS_BRIDGE) return;
    if (await Bridged.preload(paths)) backend = Bridged;
    else console.warn('Storage: Bridge недоступен — сохранения в localStorage');
  },
  flush() { if (backend === Bridged) Bridged.flush(); },
  _bridged: Bridged, // для тестов
  BRIDGE_GAP_MS,
};
