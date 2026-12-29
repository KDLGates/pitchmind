// node eval/run.js            lists what it can do
'use strict';
const fs = require('fs'), path = require('path'), kit = require('./kit/cli.js'), store = require('./kit/store.js');
const [cmd, name] = process.argv.slice(2), opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, list = (k, d) => (opt(k) ? opt(k).split(',') : d);
const file = b => path.join(__dirname, 'runs', b, 'crossroads.jsonl');
async function cross() {
  const C = require('./crossroads.js'), fw = require('./framework.js'), t = Date.now(), jobs = []; if (/[^\w.-]/.test(name || '/')) throw new Error('Give the batch a name: letters, digits, dots and dashes');
  for (const seed of Array.from({ length: +opt('seeds', 6) }, (_, i) => i + 1 + +opt('from', 0))) for (const warp of list('warps', ['start', 'calm', 'fractious'])) for (const bot of list('bots', ['steady@regular'])) jobs.push({ bot, warp, seed, kinds: list('kinds', Object.keys(C.KINDS)), futures: +opt('futures', 4), seconds: +opt('seconds', 240) });
  const { rows, bad } = await C.many(jobs, +opt('workers') || undefined); bad.slice(0, 3).forEach(b => console.log('FAILED ' + b)); fs.mkdirSync(path.dirname(file(name)), { recursive: true });
  fs.writeFileSync(file(name), rows.map(r => JSON.stringify({ build: store.build(fw), ruler: store.ruler(fw), ...r })).join('\n') + '\n'); console.log(`${rows.length} moments from ${jobs.length} games in ${((Date.now() - t) / 1000).toFixed(0)} s, ${bad.length} failed\n\n${C.tell(rows)}`); if (bad.length) process.exitCode = 1;
}
function lives() {
  const P = require('./pieces.js'), all = store.read(require('./framework.js'), name).filter(r => !r.recipe.spoiled).flatMap(P.lives), by = {}; for (const p of all) { const k = `${p.bot.split('@')[0]}, ${p.by}`; (by[k] = by[k] || []).push(p); }
  console.log(`${all.length} pieces of ${P.SMALL} cells or more came off\n`); for (const [k, L] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) { const f = {}; for (const p of L) f[p.fate] = (f[p.fate] || 0) + 1; console.log(`${k.padEnd(20)} ${String(L.length).padStart(5)}   ${Object.entries(f).sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a} ${Math.round(n / L.length * 100)}%`).join(', ')}`); }
  const w = all.filter(p => p.woke), m = a => (a.length ? Math.round(a.sort((x, y) => x - y)[a.length >> 1]) : '-'); console.log(`\n${w.length} woke. The first lesson took ${m(w.filter(p => p.learned).map(p => p.learned - p.woke))} s, and those that ended had lived ${m(w.filter(p => p.end).map(p => p.end - p.woke))} s (the middle one of each).`);
}
if (cmd === 'lives') lives();
else if (cmd === 'cross') cross().catch(e => { console.error(e.message); process.exitCode = 1; });
else if (cmd === 'crossed') console.log(require('./crossroads.js').tell(fs.readFileSync(file(name), 'utf8').trim().split('\n').map(l => JSON.parse(l))));
else { if (!cmd) console.log('Pitchmind’s own\n  cross   <name> [--kinds a,b] [--bots] [--warps] [--seeds 6] [--futures 4] [--seconds 240]   play real decisions out both ways\n  crossed <name>                                                                           the answer again\n  lives   <batch>                                                                          what became of every piece that came off\n'); kit.main(require.resolve('./framework.js')); }
