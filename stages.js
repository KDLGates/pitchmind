/* Checkpoints: moments worth starting from, so that the middle and end of the game can be played and tested.
 *
 *   node stages.js            play until each moment comes up, and save them all to saves.js
 *   node stages.js kin last   only these. Add jobs=6 to run six games at once
 *
 * Every one is captured from a real game by a scripted player (play.js), never put together by hand.
 * After changing the rules, run this again: a save keeps the state, but not how it would have come about.
 * The browser loads this file for the list, and saves.js only when someone opens that list.
 */
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports, Sim = node ? require('./sim.js') : window.Sim;
const { W, N, X, Y, T } = Sim;

const nuc = (S, k) => Sim.getB(S, S.minds[k].nuc), foes = S => S.minds.filter(m => m && m.alive && m.id !== 1), top = S => foes(S).sort((a, b) => b.mass - a.mass)[0];
const close = S => { const r = S.minds[1].mass / (Math.max(0, ...foes(S).map(m => m.mass)) + 1); return r > 0.5 && r < 1.4; }, // in reach of each other. Which of these is really open is weighed below
  kin = S => foes(S).filter(m => m.line === 1), mine = S => S.pieces.filter(p => p.owner === 1).sort((a, b) => b.n - a.n)[0], held = S => S.minds[1].cells / S.land;
function gap(S, k) { // how close your tar is to mind k, in cells, and where
  const a = [], b = []; for (let i = 0; i < N; i++) if (S.o[i] === 1) a.push(i); else if (S.o[i] === k) b.push(i);
  let d = 1e9, at = null; for (let p = 0; p < a.length; p += 2) for (let q = 0; q < b.length; q += 2) { const e = Math.hypot(X(a[p]) - X(b[q]), Y(a[p]) - Y(b[q])); if (e < d) { d = e; at = { x: X(a[p]), y: Y(a[p]) }; } } return { d, at };
}
const spot = b => ({ x: b.x, y: b.y });

/* when = true once the moment has come. look = where the camera goes. from = which game to play to get there. */
const STAGES = [
  { id: 'contact', name: 'First contact', note: 'You have both grown up alone, and your edges are about to touch.', from: { style: 'steady' },
    when: S => S.t > 100 && close(S) && S.minds[2].alive && !kin(S).length && gap(S, 2).d < 7, look: S => gap(S, 2).at },
  { id: 'adrift', name: 'A piece adrift', note: 'Part of you has just been cut off. Fetch it, or let it go and see what it learns.', from: { style: 'steady' },
    when: S => S.t > 120 && close(S) && !kin(S).length && mine(S) && mine(S).n >= 30 && mine(S).left > 11, look: S => spot(mine(S)) },
  { id: 'kin', name: 'It has learned something', note: 'A piece you lost has earned a memory. Take its nucleus to bring the memory home.', from: { style: 'splitter' },
    when: S => close(S) && kin(S).some(m => Sim.lessons(S, m).length && m.cells > 40), look: S => spot(nuc(S, kin(S).find(m => Sim.lessons(S, m).length).id)) },
  { id: 'behind', name: 'Outgrown', note: 'Another mind is half as big again as you. Is there a way back?', from: { style: 'steady' },
    when: S => S.t > 270 && top(S) && S.minds[1].cells > 350 && top(S).mass > S.minds[1].mass * 1.5 && top(S).mass < S.minds[1].mass * 2, look: S => spot(nuc(S, 1)) },
  { id: 'crowd', name: 'Too many minds', note: 'Several others share the planet with you, and at least one of them used to be you.', from: { style: 'splitter' },
    when: S => close(S) && foes(S).filter(m => m.cells > 40).length >= 3 && kin(S).length && S.minds[1].cells > 300, look: S => spot(nuc(S, 1)) },
  { id: 'brink', name: 'On the brink', note: 'Your nucleus is failing. If it falls, you go on as a piece you lost.', from: { style: 'splitter' },
    when: S => nuc(S, 1) && nuc(S, 1).hp < 42 && Sim.heir(S), look: S => spot(nuc(S, 1)) },
  { id: 'last', name: 'One left', note: 'A single rival stands between you and an empty planet.', from: { style: 'steady' },
    when: S => S.t > 300 && close(S) && foes(S).length === 1 && held(S) > 0.33 && foes(S)[0].cells > 120, look: S => spot(nuc(S, foes(S)[0].id)) },
  { id: 'mast', name: 'Lights on the salt: seen', note: 'Chapter 1. They have noticed you, and nothing has burned yet.', from: { style: 'steady', n: 0 },
    when: S => S.town.seen, look: S => spot(S.town) },
  { id: 'breach', name: 'Eastwatch: through the wall', note: 'Chapter 2. The wall is open and the town is awake.', from: { style: 'steady', n: 1 },
    when: S => S.town.breach, look: S => spot(S.town) },
  { id: 'fort', name: 'The last lamp: the siege', note: 'Chapter 3, with one Ember. Two buildings are down and the mortars are working.', from: { style: 'steady', n: 2, mem: { ember: 1 } },
    when: S => S.town.fallen >= 2, look: S => spot(S.town) },
];

/* ---------- saves are deflated and written as base64 ---------- */
const need = id => { const s = (node ? require('./saves.js') : window.Saves)[id]; if (!s) throw new Error('No checkpoint called ' + id); return s; };
const ready = o => { const S = Sim.load(o); S.minds[1].ai = false; S.stage = o.stage; return S; };
const openIt = data => ready(JSON.parse(require('zlib').inflateRawSync(Buffer.from(data, 'base64')).toString())), open = id => openIt(need(id).data); // Node
async function unpack(id) { // browser
  const raw = Uint8Array.from(atob(need(id).data), c => c.charCodeAt(0));
  return ready(JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()));
}

Object.assign(root, { STAGES, open, unpack });

/* ---------- capture ----------
 * A checkpoint on a planet has to be open: something you can win and something you can lose. So the moment is looked for in many
 * games, each one found is played on by two scripted players, and the one whose results are nearest to even is kept. */
const TRIES = 24, WANT = 8, ON = 600, EVEN = 0.1; // games looked through, moments weighed at most, seconds each is played on, and how near to a half is near enough
function capture(g, seed) {
  const P = require('./play.js'), C = require('./town.js'), town = g.from.n != null;
  const S = town ? C.newChapter(g.from.n, 'standard', g.from.mem) : Sim.newGame(seed, 'standard'); if (town) S.r = (S.r + seed * 7919) | 0;
  const memo = P.newMemo(g.from.style);
  while (!S.over && S.t < 1100) {
    P.drive(S, memo); Sim.step(S); S.ev = [];
    if (S.tick % 5 || S.over || !g.when(S)) continue;
    const look = g.look(S), o = Sim.save(S); o.stage = g.id;
    return { t: Math.round(S.t), seed, look, data: require('zlib').deflateRawSync(JSON.stringify(o), { level: 9 }).toString('base64') };
  }
  return null;
}
// How it goes on from here: 1 for a game won, 0 for one lost, and your share of the tar when it is still going
function weigh(r, futures) {
  const P = require('./play.js'), out = [];
  for (let f = 0; f < futures; f++) { const S = openIt(r.data), style = f % 2 ? 'splitter' : 'steady'; S.r = (S.r + (f + 1) * 7919) | 0; const e = P.measure(S, style, ON), big = Math.max(0, ...foes(S).map(m => m.mass)); out.push(e.result === 'won' ? 1 : e.result === 'lost' ? 0 : S.minds[1].mass / (S.minds[1].mass + big + 1)); }
  return out.reduce((a, b) => a + b, 0) / futures;
}
if (node && require.main === module) {
  const fs = require('fs'), { execFile } = require('child_process'), file = require('path').join(__dirname, 'saves.js'), args = process.argv.slice(2);
  if (args[0] === 'capture') { const r = capture(STAGES.find(g => g.id === args[1]), +args[2]); if (r && args[3]) r.even = weigh(r, +args[3]); console.log(JSON.stringify(r)); return; }
  const old = fs.existsSync(file) ? require(file) : {}, ids = args.filter(a => !a.includes('=')), todo = STAGES.filter(g => !ids.length || ids.includes(g.id)), got = Object.assign({}, old), jobs = +((args.find(a => a.startsWith('jobs=')) || '').slice(5)) || 3;
  const play = (id, seed, futures) => new Promise(ok => execFile(process.execPath, [__filename, 'capture', id, seed, futures], { maxBuffer: 1e7 }, (e, out) => { if (e) console.log(`${id} ${seed} FAILED ${e.message}`); ok(e ? null : JSON.parse(out)); }));
  // each worker takes the next game of the first checkpoint that still wants one
  const at = new Map(todo.map(g => [g, { seed: 1, found: [] }])), town = g => g.from.n != null;
  const next = async () => { for (;;) {
    const g = todo.find(g => { const q = at.get(g); return q.found.length < (town(g) ? 1 : WANT) && !q.found.some(r => Math.abs(r.even - 0.5) <= EVEN) && q.seed <= (town(g) ? 4 : TRIES); }); if (!g) return;
    const q = at.get(g), r = await play(g.id, q.seed++, town(g) ? 0 : 6); if (r) { q.found.push(r); console.log(`${g.id.padEnd(9)} seed ${r.seed}, ${Math.floor(r.t / 60)} min ${r.t % 60} s${town(g) ? '' : `, comes out at ${r.even.toFixed(2)}`}`); }
  } };
  Promise.all(Array.from({ length: jobs }, next)).then(() => {
    for (const g of todo) { const f = at.get(g).found.sort((a, b) => Math.abs((a.even ?? 0.5) - 0.5) - Math.abs((b.even ?? 0.5) - 0.5) || a.seed - b.seed)[0]; console.log(`${g.id.padEnd(9)} ${f ? `takes seed ${f.seed}` : 'never came up, so the old one stays'}`); if (f) { delete f.even; got[g.id] = f; } }
    fs.writeFileSync(file, '// Made by stages.js. Do not edit.\n(typeof module !== "undefined" ? module : {}).exports = (typeof window !== "undefined" ? window : {}).Saves = {\n' + STAGES.filter(s => got[s.id]).map(s => `${JSON.stringify(s.id)}: ${JSON.stringify(got[s.id])},\n`).join('') + '};\n');
  });
}
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.Stages = {}));
