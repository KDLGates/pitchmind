// The life of every piece you lose: how it came off, whether you fetched it or it woke, what it learned, and how it ended.
// This is what Pitchmind is about, so it is followed on its own and not guessed from who won.
'use strict';
const G = require('../sim.js'), { W, H, T } = G;
const SMALL = 12; // cells. Less than this is a crumb, and nobody decides anything about it

// Where a piece can end up. `yours` says whether the tar is with you in the end
const FATES = {
  fetched: 'you fetched it before it woke', dried: 'it was gone before it woke',
  'came home wiser': 'it woke, and you took it back with a memory', 'came home empty': 'it woke, and you took it back with nothing new',
  'taken by another': 'it woke, and somebody else took it', 'became you': 'your nucleus fell, and you went on as this piece', 'took you': 'it woke, and took your nucleus',
  'burned away': 'it woke, and died with what it knew', adrift: 'still adrift at the end of the recording', loose: 'awake at the end of the recording',
};
const memo = () => ({ next: 1, open: [], awake: {} }); // plain data, saved with the run

// Is somebody else's tar close to these cells?
function hostile(S, p) { for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) { const u = (p.x | 0) + x, v = (p.y | 0) + y; if (u >= 0 && v >= 0 && u < W && v < H) { const o = S.o[v * W + u]; if (o && o !== 1) return true; } } return false; }

// After every step, before the events are cleared. Returns what happened to which piece. `chosen` is true when the player just cut on purpose
function follow(S, L, chosen) {
  const out = [], say = (piece, what, more) => out.push({ t: S.t, kind: 'piece', weight: 0, text: `piece ${piece}: ${what}`, piece, what, ...more });
  const now = S.pieces.filter(p => p.owner === 1), free = new Set(now), woke = S.ev.filter(e => e.k === 'woke' && e.from === 1);
  const over = S.ev.find(e => e.k === 'absorbed' && e.who === 1), cracked = S.ev.some(e => e.k === 'split');
  // the same piece is the nearest one to where it was a tenth of a second ago
  L.open = L.open.filter(q => {
    let best = null, d = 6; for (const p of free) { const e = Math.hypot(p.x - q.x, p.y - q.y); if (e < d) { d = e; best = p; } }
    if (best) { free.delete(best); q.x = best.x; q.y = best.y; q.n = best.n; q.cell = best.cell; return true; }
    let w = null, far = 1e9; for (const e of woke) { const r = Math.hypot(e.x - q.x, e.y - q.y); if (r < far) { far = r; w = e; } }
    if (w && !(w.id in L.awake)) { L.awake[w.id] = { piece: q.id, own: [], n: w.n }; say(q.id, 'woke', { n: w.n, temper: w.temper }); return false; }
    say(q.id, S.o[q.cell] === 1 ? 'fetched' : 'dried', { n: q.n }); return false;
  });
  for (const p of free) if (p.n >= SMALL) {
    const id = L.next++; L.open.push({ id, x: p.x, y: p.y, n: p.n, cell: p.cell });
    say(id, 'cut', { n: p.n, of: S.minds[1].cells, by: chosen ? 'choice' : cracked ? 'fissure' : hostile(S, p) ? 'fight' : 'tear', temper: p.temper, grace: Math.round(p.left) });
  }
  for (const e of S.ev) {
    const who = k => L.awake[k];
    if (e.k === 'lived' && who(e.who)) { who(e.who).own.push(e.id); say(who(e.who).piece, 'learned', { memory: e.id }); }
    if (e.k === 'absorbed' && who(e.who)) { say(who(e.who).piece, e.by === 1 ? (e.lived.length ? 'came home wiser' : 'came home empty') : 'taken by another', { memories: e.by === 1 ? e.lived : [], adaptations: e.by === 1 ? e.taught : [], cells: e.cells }); delete L.awake[e.who]; }
    if (e.k === 'perished' && who(e.who)) { say(who(e.who).piece, 'burned away'); delete L.awake[e.who]; }
  }
  if (over && who1(L, over.by)) say(L.awake[over.by].piece, 'took you');
  if (S.ev.some(e => e.k === 'heir')) for (const id of Object.keys(L.awake)) if (!S.minds[id] || !S.minds[id].alive) { say(L.awake[id].piece, 'became you'); delete L.awake[id]; }
  return out;
}
const who1 = (L, k) => k in L.awake;

// From a finished recording: one entry for each piece, in the order they came off
function lives(run) {
  const all = new Map();
  for (const e of run.events) if (e.kind === 'piece') {
    if (e.what === 'cut') { all.set(e.piece, { run: run.id, bot: run.bot, piece: e.piece, cut: e.t, n: e.n, share: e.n / (e.of + e.n), by: e.by, grace: e.grace, memories: [], fate: 'adrift' }); continue; }
    const p = all.get(e.piece); if (!p) continue;
    if (e.what === 'woke') { p.woke = e.t; p.temper = e.temper; p.fate = 'loose'; } else if (e.what === 'learned') { p.learned = p.learned || e.t; p.memories.push(e.memory); }
    else if (p.fate !== 'took you') { p.fate = e.what; p.end = e.t; if (e.what === 'came home wiser') p.home = e.memories; }
  }
  return [...all.values()];
}
module.exports = { SMALL, FATES, memo, follow, lives, T };
