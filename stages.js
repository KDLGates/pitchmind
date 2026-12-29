/* Checkpoints: moments worth starting from, so that the middle and end of the game can be played and tested.
 *
 *   node stages.js            play until each moment comes up, and save them all to saves.js
 *   node stages.js kin last   only these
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
const kin = S => foes(S).filter(m => m.line === 1), mine = S => S.pieces.filter(p => p.owner === 1).sort((a, b) => b.n - a.n)[0], held = S => S.minds[1].cells / S.land;
function gap(S, k) { // how close your tar is to mind k, in cells, and where
  const a = [], b = []; for (let i = 0; i < N; i++) if (S.o[i] === 1) a.push(i); else if (S.o[i] === k) b.push(i);
  let d = 1e9, at = null; for (let p = 0; p < a.length; p += 2) for (let q = 0; q < b.length; q += 2) { const e = Math.hypot(X(a[p]) - X(b[q]), Y(a[p]) - Y(b[q])); if (e < d) { d = e; at = { x: X(a[p]), y: Y(a[p]) }; } } return { d, at };
}
const spot = b => ({ x: b.x, y: b.y });

/* when = true once the moment has come. look = where the camera goes. from = which game to play to get there;
 * several seeds are tried in turn, because not every game has every moment in it. */
const STAGES = [
  { id: 'contact', name: 'First contact', note: 'You have both grown up alone, and your edges are about to touch.', from: { style: 'steady' },
    when: S => S.t > 100 && S.minds[2].alive && !kin(S).length && gap(S, 2).d < 7, look: S => gap(S, 2).at },
  { id: 'adrift', name: 'A piece adrift', note: 'Part of you has just been cut off. Fetch it, or let it go and see what it learns.', from: { style: 'steady' },
    when: S => S.t > 120 && !kin(S).length && mine(S) && mine(S).n >= 30 && mine(S).left > 11, look: S => spot(mine(S)) },
  { id: 'kin', name: 'It has learned something', note: 'A piece you lost has earned a memory. Take its nucleus to bring the memory home.', from: { style: 'splitter' },
    when: S => kin(S).some(m => Sim.lessons(S, m).length && m.cells > 40), look: S => spot(nuc(S, kin(S).find(m => Sim.lessons(S, m).length).id)) },
  { id: 'behind', name: 'Outgrown', note: 'Another mind is half as big again as you. Is there a way back?', from: { style: 'steady' },
    when: S => S.t > 270 && top(S) && S.minds[1].cells > 350 && top(S).mass > S.minds[1].mass * 1.5 && top(S).mass < S.minds[1].mass * 2, look: S => spot(nuc(S, 1)) },
  { id: 'crowd', name: 'Too many minds', note: 'Three others share the planet with you, and at least one of them used to be you.', from: { style: 'splitter' },
    when: S => foes(S).filter(m => m.cells > 40).length >= 3 && kin(S).length && S.minds[1].cells > 300, look: S => spot(nuc(S, 1)) },
  { id: 'brink', name: 'On the brink', note: 'Your nucleus is failing. If it falls, you go on as a piece you lost.', from: { style: 'splitter' },
    when: S => nuc(S, 1) && nuc(S, 1).hp < 42 && Sim.heir(S), look: S => spot(nuc(S, 1)) },
  { id: 'last', name: 'One left', note: 'A single rival stands between you and an empty planet.', from: { style: 'steady' },
    when: S => S.t > 300 && foes(S).length === 1 && held(S) > 0.33 && foes(S)[0].cells > 120, look: S => spot(nuc(S, foes(S)[0].id)) },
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
const open = id => ready(JSON.parse(require('zlib').inflateRawSync(Buffer.from(need(id).data, 'base64')).toString())); // Node
async function unpack(id) { // browser
  const raw = Uint8Array.from(atob(need(id).data), c => c.charCodeAt(0));
  return ready(JSON.parse(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()));
}

Object.assign(root, { STAGES, open, unpack });

/* ---------- capture ---------- */
function capture(g) {
  const P = require('./play.js'), C = require('./town.js'), town = g.from.n != null;
  for (let seed = 1; seed <= (town ? 4 : 14); seed++) {
    const S = town ? C.newChapter(g.from.n, 'standard', g.from.mem) : Sim.newGame(seed, 'standard'); if (town) S.r = (S.r + seed * 7919) | 0;
    const memo = P.newMemo(g.from.style);
    while (!S.over && S.t < 1100) {
      P.drive(S, memo); Sim.step(S); S.ev = [];
      if (S.tick % 5 || S.over || !g.when(S)) continue;
      const look = g.look(S), o = Sim.save(S); o.stage = g.id;
      return { t: Math.round(S.t), seed, look, data: require('zlib').deflateRawSync(JSON.stringify(o), { level: 9 }).toString('base64') };
    }
  }
  return null;
}
if (node && require.main === module) {
  const fs = require('fs'), { execFile } = require('child_process'), file = require('path').join(__dirname, 'saves.js'), args = process.argv.slice(2);
  if (args[0] === 'capture') { const r = capture(STAGES.find(g => g.id === args[1])); console.log(JSON.stringify(r)); return; }
  const old = fs.existsSync(file) ? require(file) : {}, jobs = STAGES.filter(g => !args.length || args.includes(g.id)), got = Object.assign({}, old); let left = jobs.length;
  const next = () => { const g = jobs.shift(); if (!g) return; execFile(process.execPath, [__filename, 'capture', g.id], { maxBuffer: 1e7 }, (e, out) => {
    const r = e ? null : JSON.parse(out); console.log(g.id.padEnd(9), e ? 'FAILED ' + e.message : r ? `seed ${r.seed}, ${Math.floor(r.t / 60)} min ${r.t % 60} s, ${(r.data.length / 1024).toFixed(0)} KB` : 'never came up'); if (r) got[g.id] = r;
    if (!--left) fs.writeFileSync(file, '// Made by stages.js. Do not edit.\n(typeof module !== "undefined" ? module : {}).exports = (typeof window !== "undefined" ? window : {}).Saves = {\n' + STAGES.filter(s => got[s.id]).map(s => `${JSON.stringify(s.id)}: ${JSON.stringify(got[s.id])},\n`).join('') + '};\n'); next(); }); };
  for (let n = 0; n < 3; n++) next();
}
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.Stages = {}));
