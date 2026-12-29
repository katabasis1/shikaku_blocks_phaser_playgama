// Сборка game.js: Bun.build (минификация, iife) из src/main.js + Phaser 4.2.1 из исходников (только WebGL, без
// Canvas-рендера, звука Phaser, отладки, FB Instant, Camera3D). Затем копия public/ -> dist/.
// Запуск (из корня порта): bun tools/build.mjs [--debug] [--platform bridge]   Переменная PHASER_DIR — распакованный
// пакет phaser (по умолчанию /tmp/vendor/node_modules/phaser; распаковка — tools/setup_env.sh).
// Сессия 64: --platform bridge — сборка для Playgama и других площадок (Playgama Bridge, platform/bridge/README.txt):
// __PLATFORM__ = 'bridge', выход по умолчанию dist_bridge/, index.html — bridgeIndex() ниже, рядом playgama-bridge.js
// и playgama-bridge-config.json. Без флага — Яндекс Игры, как раньше.
import { $ } from 'bun';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(import.meta.dir, '..');
const PHASER = process.env.PHASER_DIR || '/tmp/vendor/node_modules/phaser';
const DEBUG = process.argv.includes('--debug');
const pi = process.argv.indexOf('--platform');
const PLATFORM = pi > 0 ? String(process.argv[pi + 1] || '') : 'yandex';
if (PLATFORM !== 'yandex' && PLATFORM !== 'bridge') { console.error('--platform: yandex или bridge, не ' + PLATFORM); process.exit(1); }
const BRIDGE = PLATFORM === 'bridge';
const OUT = path.join(ROOT, process.env.OUT_DIR || (BRIDGE ? 'dist_bridge' : 'dist'));

// index.html Яндекса -> площадки Bridge. Каждая замена должна найтись ровно один раз: поменяли index.html — сборка
// упадёт здесь, а не выйдет молча с SDK Яндекса.
function bridgeIndex(html) {
  const rep = (from, to) => {
    const n = html.split(from).length - 1;
    if (n !== 1) throw new Error(`bridgeIndex: «${from.slice(0, 60)}» найдено ${n} раз (нужно 1)`);
    html = html.replace(from, to);
  };
  rep('<html lang="ru">', '<html lang="en">');
  rep('<title>Шикаку: Блоки</title>', '<title>Blocks by Numbers</title>');
  rep('var METRIKA_ID = 113726044;', 'var METRIKA_ID = 0; // сборка Bridge: Метрики Яндекса нет');
  rep("<script src='/sdk.js'></script>", '<script src="playgama-bridge.js"></script>');
  rep('\tdocument.body.appendChild(s);\n}());',
    '\t// Сборка Bridge: game.js — после bridge.initialize(); Bridge не поднялся — игра стартует без него (реклама и облако\n' +
    '\t// выключены, сохранения — в localStorage).\n' +
    '\tconst go = function () { document.body.appendChild(s); };\n' +
    '\tlet init = null;\n' +
    "\ttry { init = window.bridge && typeof window.bridge.initialize === 'function' ? window.bridge.initialize() : null; } catch (e) { note(e && e.message); }\n" +
    "\tif (init && typeof init.then === 'function') { init.then(go, function (e) { note('bridge: ' + ((e && e.message) || e)); go(); }); } else { go(); }\n" +
    '}());');
  return html;
}

const flags = { WEBGL_RENDERER: 'true', CANVAS_RENDERER: 'false', FEATURE_SOUND: 'false', WEBGL_DEBUG: 'false', PLUGIN_FBINSTANT: 'false', PLUGIN_CAMERA3D: 'false' };
const re = /typeof (WEBGL_RENDERER|CANVAS_RENDERER|FEATURE_SOUND|WEBGL_DEBUG|PLUGIN_FBINSTANT|PLUGIN_CAMERA3D)\b/g;
const plugin = { name: 'shikaku', setup(b) {
  b.onResolve({ filter: /^phaser\/src\// }, (a) => ({ path: path.join(PHASER, a.path.slice('phaser/'.length)) }));
  b.onResolve({ filter: /^phaser3spectorjs$/ }, () => ({ path: 'stub', namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports={}', loader: 'js' }));
  b.onLoad({ filter: /phaser\/src\/.*\.js$/ }, async (a) => ({ contents: (await Bun.file(a.path).text()).replace(re, (m, k) => flags[k]), loader: 'js' }));
}};

if (!fs.existsSync(path.join(PHASER, 'src'))) { console.error('нет Phaser в ' + PHASER + ' (bash tools/setup_env.sh)'); process.exit(1); }
await $`python3 ${path.join(ROOT, 'tools/gen_res_index.py')}`.quiet();
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
if (BRIDGE) {
  const idx = path.join(OUT, 'index.html');
  fs.writeFileSync(idx, bridgeIndex(fs.readFileSync(idx, 'utf8')));
  for (const f of ['playgama-bridge.js', 'playgama-bridge-config.json']) fs.copyFileSync(path.join(ROOT, 'platform/bridge', f), path.join(OUT, f));
}
const r = await Bun.build({
  entrypoints: [process.env.ENTRY ? path.resolve(ROOT, process.env.ENTRY) : path.join(ROOT, 'src/main.js')], outdir: OUT, naming: 'game.js', target: 'browser', format: 'iife',
  minify: !DEBUG, sourcemap: DEBUG ? 'linked' : 'none', plugins: [plugin],
  define: { __DEBUG__: DEBUG ? 'true' : 'false', __PLATFORM__: JSON.stringify(PLATFORM), 'process.env.NODE_ENV': DEBUG ? '"development"' : '"production"' },
});
if (!r.success) { console.error(r.logs.map(String).join('\n')); process.exit(1); }
for (const l of r.logs) console.warn(String(l));
const js = fs.readFileSync(path.join(OUT, 'game.js'));
const gz = Bun.gzipSync(js).length;
let total = 0; const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else total += fs.statSync(p).size; } }; walk(OUT);
console.log(`[${PLATFORM}] game.js ${(js.length / 1024).toFixed(0)} КБ (gzip ${(gz / 1024).toFixed(0)} КБ); dist всего ${(total / 1024).toFixed(0)} КБ -> ${OUT}`);
