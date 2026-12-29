/* Scripted players, and what is measured while they play. Node only; the game itself never loads this.
 *
 *   node play.js games [maps]        whole games: every player on every difficulty
 *   node play.js campaign [tries]    every chapter, plus the last one with Ember
 *   node play.js stages [tries]      carry on from each checkpoint, to see how open it still is
 *   node play.js one '{"kind":"game","style":"steady","diff":"calm","seed":3}'
 *
 * Add jobs=3 to set how many run at once, and out=file.jsonl to keep the raw numbers.
 * None of this measures fun. It measures things that fun tends to need: that the result stays open, that
 * something keeps happening, that there is more than one way to win, and that the end does not drag.
 */
'use strict';
const G = require('./sim.js'), C = require('./town.js');
const nucOf = (S, k) => G.getB(S, S.minds[k].nuc);

/* ---------- players ----------
 * strike = when it stops only growing and goes for a nucleus. every = seconds between decisions in a fight.
 * splits = cuts pieces loose on purpose, lets them learn, and takes them back. */
const STYLES = {
  steady:   { strike: 240, every: 5, stokes: true },
  splitter: { strike: 240, every: 5, stokes: true, splits: true },
  newcomer: { strike: 420, every: 12, stokes: false, slow: true },
};
const newMemo = style => ({ style, st: STYLES[style], cutAt: -1e9, let: false });

// What a cut through these cells would leave stranded
function stranded(S, gone) {
  const nuc = nucOf(S, 1).i, seen = new Uint8Array(G.N), q = [nuc]; seen[nuc] = 1; let n = 1;
  while (q.length) { const i = q.pop(); for (let k = 0; k < 8; k++) { const j = G.inner.NB8[i * 8 + k]; if (j >= 0 && !seen[j] && S.o[j] === 1 && !gone.has(j)) { seen[j] = 1; n++; q.push(j); } } }
  return S.minds[1].cells - n - gone.size;
}
// A short line across a limb that frees a piece worth having: big enough to live, too small to be missed
function splitOff(S) {
  const nuc = nucOf(S, 1), cells = S.minds[1].cells, mine = []; for (let i = 0; i < G.N; i++) if (S.o[i] === 1 && !(S.d[i] > 0) && Math.hypot(G.X(i) - nuc.x, G.Y(i) - nuc.y) > 12) mine.push(i);
  let best = null;
  for (let t = 0; t < 60 && mine.length; t++) {
    const c = mine[(t * 7919 + S.tick) % mine.length], x = G.X(c), y = G.Y(c), a = Math.atan2(y - nuc.y, x - nuc.x) + Math.PI / 2 + ((t % 3) - 1) * 0.6, end = s => { let r = 0; while (r < 9) { const u = Math.round(x + Math.cos(a) * s * (r + 1)), v = Math.round(y + Math.sin(a) * s * (r + 1)); if (!G.inside(u, v) || S.o[v * G.W + u] !== 1) break; r++; } return [Math.round(x + Math.cos(a) * s * (r + 1)), Math.round(y + Math.sin(a) * s * (r + 1)), r]; };
    const p = end(1), q = end(-1); if (p[2] + q[2] > 12) continue;
    const gone = new Set(G.line(p[0], p[1], q[0], q[1]).filter(([u, v]) => G.inside(u, v)).map(([u, v]) => v * G.W + u).filter(i => S.o[i] === 1)), n = stranded(S, gone);
    if (n < 35 || n > Math.min(160, cells * 0.25)) continue;
    const s = n - gone.size * 6; if (!best || s > best.s) best = { s, p, q };
  }
  if (!best) return false;
  G.cut(S, 1, best.p[0], best.p[1], best.q[0], best.q[1]); G.letGo(S, 1); return S.pieces.some(p => p.owner === 1);
}

// Lets go of any pull that would fetch a piece adrift
function keepOff(S) { const M = S.minds[1]; for (const p of S.pieces) if (p.owner === 1) M.pulls = M.pulls.filter(q => !(S.d[q.y * G.W + q.x] > 0) && Math.hypot(q.x - p.x, q.y - p.y) > 8); }

// Called before every step. The rival AI in your seat grows and builds; this adds the decisions a person would make.
function drive(S, memo) {
  const M = S.minds[1], st = memo.st; M.ai = true; if (st.slow && S.tick % 10 === 0 && M.think < 2.4) M.think += 0.45; // thinks about half as often
  const nuc = nucOf(S, 1); if (!nuc) return;
  const kin = S.minds.filter(m => m && m.alive && m.line === 1 && m.id !== 1);
  if (st.splits) {
    if (memo.let) { const p = S.pieces.find(p => p.owner === 1); if (p) keepOff(S); else memo.let = false; } // hands off the piece until it wakes, and everything else goes on
    else if (S.tick % 50 === 0 && S.t > 150 && !kin.length && !S.pieces.length && M.cells > 220 && S.t - memo.cutAt > 60 && Object.values(M.mem).reduce((a, b) => a + b, 0) < 4) { memo.cutAt = S.t; memo.let = splitOff(S); }
  }
  if (S.town) return siege(S, memo);
  if (S.t < st.strike || S.tick % (st.every * 10)) return;
  const far = m => Math.hypot(nucOf(S, m.id).x - nuc.x, nucOf(S, m.id).y - nuc.y), ripe = m => G.lessons(S, m).length || S.t - m.born > 180;
  let foes = S.minds.filter(m => m && m.alive && m.id !== 1); if (st.splits && foes.some(m => m.line !== 1)) foes = foes.filter(m => m.line !== 1 || ripe(m));
  foes = foes.filter(m => !m.close || S.t - m.born > G.YOUNG - 5); // a piece that is feeding you is left alone until it is about to turn
  foes.sort((a, b) => a.cells + far(a) * 4 - b.cells - far(b) * 4); const foe = foes[0];
  M.think = S.tick % 300 ? st.every + 1 : 0.1; // still builds and adapts now and then
  if (foe) { const b = nucOf(S, foe.id), n = G.maxPulls(S, 1); M.pulls = []; for (let i = 0; i < Math.max(1, n - (st.slow ? 2 : 1)); i++) G.setPull(S, 1, b.x, b.y, G.inner.taste(S, 1, 'strike')); }
  heat(S, st);
}
function heat(S, st) { const M = S.minds[1]; for (const b of S.buildings) if (b.owner === 1 && b.prog >= 1) b.stoke = st.stokes && (b.type === 'spire' || (M.heat > 50 && b.type !== 'ganglion')); }
function siege(S, memo) {
  const M = S.minds[1], st = memo.st; if (S.t < st.strike * 0.6 || S.tick % (st.every * 10)) return;
  const ripe = st.splits && S.minds.find(m => m && m.alive && m.line === 1 && m.id !== 1 && (G.lessons(S, m).length || S.t - m.born > 180)), goal = ripe ? nucOf(S, ripe.id) : S.town.all.find(q => q.goal); if (!goal) return;
  M.think = S.tick % 300 ? st.every + 1 : 0.1; M.pulls = M.pulls.filter(p => !p.urgent); G.setPull(S, 1, goal.x + (ripe ? 0 : 1), goal.y + (ripe ? 0 : 1));
  if (M.pulls.length > 1 && S.tick % 600 < 400) M.pulls = [M.pulls[M.pulls.length - 1]]; heat(S, st);
}

/* ---------- measuring ---------- */
// Things that change your situation or ask something of you
const BEATS = { severed: 1, woke: 1, lived: 1, absorbed: 1, heir: 1, husk: 1, learned: 1, taken: 1, quake: 1, raid: 1, breach: 1, razed: 1, nest: 1, seen: 1 };
function beat(S, e) {
  if (!BEATS[e.k]) return false;
  if (e.k === 'quake') return S.o[(e.y | 0) * G.W + (e.x | 0)] === 1;
  if (e.k === 'nest' || e.k === 'razed') return e.by === 1; if (e.k === 'taken') return e.by === 1 || e.was === 1; return true;
}
function measure(S, style, cap) {
  const memo = newMemo(style), t0 = S.t, line = [], beats = [t0], ev = {}, cpu = process.cpuUsage(); let by = null;
  while (!S.over && S.t - t0 < cap) {
    drive(S, memo); G.step(S);
    for (const e of S.ev) { if (e.k !== 'severed' || e.n >= G.T.WISP) ev[e.k] = (ev[e.k] || 0) + 1; if (e.k === 'absorbed') { if (e.by === 1) ev.took = (ev.took || 0) + 1; if (e.who === 1) by = e.byName; } if (beat(S, e)) beats.push(S.t); } S.ev = [];
    if (S.tick % 50 === 0) { let top = 0; for (const m of S.minds) if (m && m.alive && m.id !== 1) top = Math.max(top, m.mass); line.push([S.t, S.minds[1].mass, top]); }
  }
  beats.push(S.t); const len = S.t - t0, won = !!(S.over && S.over.won), M = S.minds[1]; let quiet = 0; for (let i = 1; i < beats.length; i++) quiet = Math.max(quiet, beats[i] - beats[i - 1]);
  let empty = 0, win = 0; for (let t = t0; t < S.t; t += 30) { win++; if (!beats.some(b => b > t && b <= t + 30)) empty++; }
  let lead = 0, turns = 0, close = 0, settled = t0, low = 9; // turns = how often the lead changed hands
  for (const [t, a, b] of line) { const r = a / (b + 1); if (r > 0.5 && r < 2) close++; const now = r > 1.1 ? 1 : r < 0.9 ? -1 : lead; if (lead && now !== lead) turns++; lead = now; if (S.over && (won ? r < 2 : r > 0.5)) settled = t; if (t - t0 > 120) low = Math.min(low, r); }
  const org = {}; for (const b of S.buildings) if (b.owner === 1) org[b.type] = (org[b.type] || 0) + 1;
  return { result: won ? 'won' : S.over ? 'lost' : 'open', child: !!(S.over && S.over.child), by, min: len / 60, quiet, empty: empty / (win || 1), turns, close: close / (line.length || 1), drag: S.over && !S.town ? (S.t - settled) / 60 : 0, comeback: won && low < 0.67,
    ground: M.cells / S.land, mem: Object.values(M.mem).reduce((a, b) => a + b, 0), mems: M.mem, tech: Object.keys(M.tech), org, lives: S.lives || 0, woken: S.woken, ev, spare: [M.min | 0, M.heat | 0], ms: process.cpuUsage(cpu).user / 1000 / (len * 10) };
}
function run(job) {
  let S, cap = 1500;
  if (job.kind === 'game') S = G.newGame(job.seed, job.diff);
  else if (job.kind === 'chapter') { S = C.newChapter(job.n, job.diff, job.mem || {}); S.r = (S.r + job.seed * 7919) | 0; cap = 900; }
  else { S = require('./stages.js').open(job.stage); S.r = (S.r + job.seed * 7919) | 0; cap = 600; }
  return Object.assign({}, job, measure(S, job.style, cap));
}

/* ---------- reporting ---------- */
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), mid = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
function table(rows, by) {
  const groups = new Map(); for (const r of rows) { const k = by(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  const out = [['', 'won', 'lost', 'open', 'min', 'turns', 'close%', 'drag', 'quiet s', 'empty%', 'comebk', 'woken', 'mem', 'lives']];
  for (const [k, g] of [...groups].sort()) { const c = s => g.filter(r => r.result === s).length; out.push([k, c('won'), c('lost'), c('open'), mid(g.map(r => r.min)).toFixed(1), mean(g.map(r => r.turns)).toFixed(1), (mean(g.map(r => r.close)) * 100).toFixed(0), mid(g.filter(r => r.result !== 'open').map(r => r.drag)).toFixed(1), mid(g.map(r => r.quiet)).toFixed(0), (mean(g.map(r => r.empty)) * 100).toFixed(0), g.filter(r => r.comeback).length, mean(g.map(r => r.woken)).toFixed(1), mean(g.map(r => r.mem)).toFixed(1), mean(g.map(r => r.lives)).toFixed(1)]); }
  const w = out[0].map((_, i) => Math.max(...out.map(r => String(r[i]).length))); return out.map(r => r.map((v, i) => (i ? String(v).padStart(w[i]) : String(v).padEnd(w[0]))).join('  ')).join('\n');
}
function all(jobs, opt, by) {
  const { execFile } = require('child_process'), fs = require('fs'), rows = [], total = jobs.length, t0 = Date.now(); if (opt.out) fs.writeFileSync(opt.out, '');
  const next = () => { const j = jobs.shift(); if (!j) return; execFile(process.execPath, [__filename, 'one', JSON.stringify(j)], { maxBuffer: 1e7 }, (e, o) => {
    if (e) console.log('FAILED ' + JSON.stringify(j) + ' ' + e.message); rows.push(e ? null : JSON.parse(o)); if (!e && opt.out) fs.appendFileSync(opt.out, o); if (rows.length % 10 === 0) console.log(`${rows.length} of ${total}, ${((Date.now() - t0) / 60000).toFixed(0)} min`);
    if (rows.length === total) console.log(table(rows.filter(Boolean), by)); next(); }); };
  for (let n = 0; n < opt.jobs; n++) next();
}
if (require.main === module) {
  const [what, ...rest] = process.argv.slice(2), num = +rest.find(a => /^\d+$/.test(a)) || 0, arg = k => (rest.find(a => a.startsWith(k + '=')) || '').slice(k.length + 1), opt = { jobs: +arg('jobs') || 3, out: arg('out') };
  const styles = arg('styles') ? arg('styles').split(',') : Object.keys(STYLES), diffs = arg('diffs') ? arg('diffs').split(',') : Object.keys(G.DIFF), jobs = [];
  if (what === 'one') console.log(JSON.stringify(run(JSON.parse(rest[0]))));
  else if (what === 'games') { for (let s = 1; s <= (num || 10); s++) for (const diff of diffs) for (const style of styles) jobs.push({ kind: 'game', style, diff, seed: s }); all(jobs, opt, r => r.style + ' ' + r.diff); }
  else if (what === 'campaign') { for (let s = 0; s < (num || 3); s++) for (const diff of diffs) for (const style of styles) for (const [n, mem] of [[0], [1], [2], [2, { ember: 1 }]]) jobs.push({ kind: 'chapter', style, diff, n, mem, seed: s }); all(jobs, opt, r => `ch${r.n + 1}${r.mem && r.mem.ember ? '+ember' : ''} ${r.style} ${r.diff}`); }
  else if (what === 'stages') { const { STAGES } = require('./stages.js'); for (let s = 0; s < (num || 6); s++) for (const g of STAGES) for (const style of styles) jobs.push({ kind: 'stage', style, stage: g.id, seed: s }); all(jobs, opt, r => r.stage + ' ' + r.style); }
  else if (what === 'read') console.log(table(require('fs').readFileSync(rest[0], 'utf8').trim().split('\n').map(l => JSON.parse(l)), r => [r.stage || (r.n != null ? 'ch' + (r.n + 1) : ''), arg('by') === 'style' ? '' : r.diff || '', arg('by') === 'diff' ? '' : r.style].filter(Boolean).join(' ')));
}
module.exports = { STYLES, newMemo, drive, keepOff, splitOff, measure, run };
