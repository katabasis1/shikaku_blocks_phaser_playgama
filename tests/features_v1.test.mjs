// Сессия 63: версия 1.0 без альбома и награды за главу (src/core/features.js, решение пользователя; код не удалён,
// вернуть в 1.1 — флаги true). Ожидания: флаги выключены; в меню нет кнопки и окна альбома (4 кнопки-конфеты, ui_nodes
// без альбома, Enter — «Играть»); прохождение последнего уровня главы (60) — подсказок в запас не прибавилось, токена
// 'chapter:1' нет, окна главы нет, «ДАЛЕЕ» окна победы — сразу следующий уровень (межстраничная); пропуск последнего
// уровня главы (100) — сразу следующий уровень; загрузка сохранения с уровнем 300 и облако с уровнем выше — наград глав
// задним числом нет; цели chapter_done нет. Шаг 4 (сессия 63): корон нет — ни одного коронного уровня, на карте
// _draw_crown не вызывается, зазор главы 120, дорога без CROWN_GAP; победа на 10-м — без золотого залпа; «УРОВНИ» —
// одной строкой (подписи прогресса главы нет).
import '../src/res_index.js';
import '../src/scripts_index.js';
import { load } from '../src/gd/resources.js';
import { SceneTree } from '../src/gd/node.js';
import { Window } from '../src/gd/scene.js';
import { ThemeDB } from '../src/gd/control.js';
import { InputEventKey, KEY_ENTER } from '../src/gd/input.js';
import { Time } from '../src/core/env.js';
import { Features } from '../src/core/features.js';
import { GameState } from '../src/autoload/game_state.js';
import { Audio } from '../src/autoload/audio.js';
import { YSDK } from '../src/autoload/ysdk.js';
import { Analytics } from '../src/autoload/analytics.js';
import { Transition } from '../src/autoload/transition.js';
import { Chapters } from '../src/scripts/chapters.js';
import { CandyButton } from '../src/scripts/candy_button.js';
import { WinPanel } from '../src/scenes/ui/win_panel.js';
import { Game } from '../src/scenes/game/game.js';
import { Menu } from '../src/scenes/menu/menu.js';
import { MapPath } from '../src/scenes/map/map_path.js';

let ok = 0, bad = 0;
const check = (c, m) => { if (c) ok++; else { bad++; console.log('FAIL', m); } return !!c; };
const root = new Window(); SceneTree.root = root; root._inside = true;
ThemeDB.project = load('res://theme/main_theme.tres');
let clock = 1e6;
Time.get_ticks_usec = () => Math.floor(clock);
Time.get_ticks_msec = () => Math.floor(clock / 1000);
const DT = 1 / 60;
const tick = (dt = DT) => { clock += dt * 1e6; SceneTree.frame(dt); };
const run = (sec) => { const n = Math.ceil(sec / DT); for (let i = 0; i < n; i++) tick(); };
GameState.init();
GameState.reset_progress();
GameState.reduce_motion = false;
GameState.learn(0x7fffffff);
Audio.play = () => {};
Audio.play_pitched = () => {};
const scenes = [];
Transition.change_scene = (p) => { scenes.push(p); };
let inter = 0;
YSDK.show_interstitial = (cb) => { inter++; cb(); };
const chapter_tokens = () => [...GameState.shop_paid.keys()].filter((k) => k.startsWith(GameState.CHAPTER_TOKEN));
const goals = () => Analytics.journal.filter((e) => e.goal === 'chapter_done');

check(Features.ALBUM === false && Features.CHAPTER_REWARD === false && Features.CROWNS === false
  && Features.CHAPTER_PROGRESS === false, `флаги 1.0: ${JSON.stringify(Features)}`);

// --- 1. Меню без альбома.
{
  const menu = load('res://scenes/menu/menu.tscn').instantiate();
  root.add_child(menu);
  run(3 * DT);
  check(menu.album_button === null && menu.album_panel === null && menu.album_dot === null, 'в меню есть альбом');
  check(menu.find_child('AlbumButton', true, false) === null && menu.find_child('AlbumPanel', true, false) === null,
    'узлы альбома в меню');
  const bs = menu.find_children('*', 'Button', true, false).filter((b) => b instanceof CandyButton);
  check(bs.length === 4, `кнопок-конфет ${bs.length} (ждём 4: настройки, лидеры, музыка, звуки)`);
  check(menu.ui_nodes().length === 4 && menu.ui_nodes().every((c) => c), `ui_nodes: ${menu.ui_nodes().length}`);
  check(!menu._blocked(), 'меню заблокировано без окон');
  const e = new InputEventKey(); e.keycode = KEY_ENTER; e.pressed = true;
  scenes.length = 0;
  menu._unhandled_input(e);
  check(scenes.join() === Menu.GAME_SCENE, `Enter — «Играть»: ${scenes}`);
  menu._refresh(); // точка альбома — без кнопки не падает
  const lb = menu.levels_button;
  check(lb.subtitle === '' && !lb.sub_caption.visible && lb.caption.visible, `«УРОВНИ»: вторая строка «${lb.subtitle}»`);
  root.remove_child(menu);
}

// --- 1б. Карта без корон.
{
  let tens = 0;
  for (let n = 1; n <= 1000; n++) if (Chapters.has_crown(n)) tens++;
  check(tens === 0, `коронных уровней ${tens}`);
  check(MapPath.CHAPTER_GAP === 120, `зазор главы ${MapPath.CHAPTER_GAP}`);
  check(Math.abs(MapPath.rise(61) - (60 * MapPath.STEP + 120)) < 1e-6 && Math.abs(MapPath.rise(11) - 10 * MapPath.STEP) < 1e-6,
    `дорога: rise(11) ${MapPath.rise(11)}, rise(61) ${MapPath.rise(61)}`);
  let drawn = 0;
  const orig = MapPath.prototype._draw_crown;
  MapPath.prototype._draw_crown = function (...a) { drawn++; return orig.apply(this, a); };
  GameState.level = 45;
  const map = load('res://scenes/map/level_map.tscn').instantiate();
  root.add_child(map);
  run(10 * DT);
  const paths = map.find_children('*', 'Control', true, false).filter((c) => c instanceof MapPath);
  for (const p of paths) { p.queue_redraw(); }
  run(3 * DT);
  check(paths.length >= 1 && drawn === 0, `карта: путей ${paths.length}, корон нарисовано ${drawn}`);
  MapPath.prototype._draw_crown = orig;
  root.remove_child(map);
}

// --- 2. Уровень: последний уровень главы 1 — ни подсказок, ни окна главы.
const game = load('res://scenes/game/game.tscn').instantiate();
root.add_child(game);
run(3 * DT);
check(game.chapter_panel === null && game.find_child('ChapterPanel', true, false) === null, 'окно главы есть в игре');

function solve(lvl) {
  for (let i = 0; i < 150 && !game.finished; i++) {
    const before = game.moves.length;
    game.hints.give();
    if (!game.finished && game.moves.length === before) { run(0.5); if (game.moves.length === before) break; }
  }
  return check(game.finished && game.board.is_full(), `L${lvl}: подсказки не довели уровень до конца`);
}
{
  const last = Chapters.FIRST[1] - 1;
  GameState.level = last;
  game.start_level(last);
  run(3 * DT);
  const stock0 = GameState.stock_left('hints');
  if (solve(last)) {
    run(Game.WIN_SHOW_AT + WinPanel.BUTTONS_DELAY + 0.6);
    check(GameState.level === last + 1, `уровень игрока ${GameState.level}`);
    check(GameState.stock_left('hints') === stock0 && !GameState.chapter_rewarded(1) && chapter_tokens().length === 0,
      `награда за главу: запас ${GameState.stock_left('hints')} (было ${stock0}), токены ${chapter_tokens()}`);
    check(game._chapter_pending === null, `ждёт окно главы: ${JSON.stringify(game._chapter_pending)}`);
    check(game.win_panel.visible && !game.win_panel.next_button.disabled, 'окно победы без «ДАЛЕЕ»');
    inter = 0;
    game.win_panel.next_button.pressed.emit();
    run(1.0);
    check(game.level === last + 1 && inter === 1 && !game._next_pending, `«ДАЛЕЕ»: уровень ${game.level}, межстраничных ${inter}`);
  }
}

// --- 2б. Победа на 10-м — без золотого залпа.
{
  const seen = [];
  const orig = game.win_backdrop.play;
  game.win_backdrop.play = function (c, s, crown = false) { seen.push(crown); return orig.call(this, c, s, crown); };
  GameState.level = 10;
  game.start_level(10);
  run(3 * DT);
  if (solve(10)) run(Game.WIN_SHOW_AT + 0.3);
  game.win_backdrop.play = orig;
  check(seen.join(',') === 'false', `золотой залп на 10-м: ${seen.join(',')}`);
}

// --- 3. Пропуск последнего уровня главы 2 — сразу следующий уровень.
{
  const last = Chapters.FIRST[2] - 1;
  GameState.level = last;
  game.start_level(last);
  run(3 * DT);
  const stock0 = GameState.stock_left('hints');
  game._on_hearts_out();
  run(3 * DT);
  check(game.skip_level(), `L${last}: пропуск не прошёл`);
  run(3 * DT);
  check(game.level === last + 1 && GameState.level === last + 1 && !game.hearts_panel.visible && !game._next_pending,
    `пропуск: уровень ${game.level}/${GameState.level}`);
  check(GameState.stock_left('hints') === stock0 && chapter_tokens().length === 0, `пропуск: запас ${GameState.stock_left('hints')}`);
}

// --- 4. Сохранение и облако — наград задним числом нет.
{
  const data = GameState.get_save_data();
  if (check(data && typeof data === 'object', 'нет GameState.get_save_data')) {
    data.level = 300;
    GameState.apply_save_data(data);
    check(GameState.level === 300 && chapter_tokens().length === 0, `загрузка (уровень 300): токены ${chapter_tokens()}`);
    const cloud = GameState.get_save_data();
    cloud.level = 450;
    GameState.merge_save_data(cloud);
    check(GameState.level === 450 && chapter_tokens().length === 0, `облако (уровень 450): токены ${chapter_tokens()}`);
  }
}
check(goals().length === 0, `цель chapter_done: ${goals().length}`);

console.log(`features_v1: ok ${ok}, bad ${bad}`);
process.exit(bad ? 1 : 0);
