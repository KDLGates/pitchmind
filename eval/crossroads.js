// Real decisions, played out both ways. A game is saved exactly at a moment that asks something of the player, and each answer is carried
// on into the same futures by the same player. It asks two things a win rate cannot: does the answer matter, and is one always right?
//   node eval/run.js cross <name> [--kinds adrift,split] [--bots steady@regular] [--warps start,calm] [--seeds 6] [--futures 4] [--seconds 240]
'use strict';
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), os = require('os'), G = require('../sim.js'), P = require('../play.js'), players = require('./players.js'), pieces = require('./pieces.js');
const { W } = G, HOLD = 120; // seconds an answer such as "go for it" is held to
const M1 = S => S.minds[1], nuc = (S, k) => G.getB(S, S.minds[k].nuc), foes = S => S.minds.filter(m => m && m.alive && m.id !== 1), far = (S, m) => { const a = nuc(S, 1), b = nuc(S, m.id); return Math.hypot(a.x - b.x, a.y - b.y); };
const mine = S => S.pieces.filter(p => p.owner === 1 && p.n >= 20).sort((a, b) => b.n - a.n)[0], learned = S => foes(S).filter(m => G.lessons(S, m).length).sort((a, b) => far(S, a) - far(S, b))[0], ripe = S => foes(S).filter(m => m.line !== 1 && !G.atPeace(S, M1(S), m)).sort((a, b) => a.cells + far(S, a) * 4 - b.cells - far(S, b) * 4)[0];
const aim = (S, m) => { const n = nuc(S, m.id); M1(S).pulls = []; for (let i = 0; i < Math.max(1, G.maxPulls(S, 1) - 1); i++) G.setPull(S, 1, n.x, n.y); M1(S).think = Math.max(M1(S).think, S.tick % 300 ? 6 : 0.1); };
const spare = (S, m) => { if (!m || !m.alive) return; const n = nuc(S, m.id); M1(S).pulls = M1(S).pulls.filter(p => S.o[p.y * W + p.x] !== m.id && Math.hypot(p.x - n.x, p.y - n.y) > 8); };

/* ask:     is this the moment? Returns what the moment looked like, as numbers, or null
 * answers: once(S) is done at once, and each(S, x, dt) before every step after it. x is what ask returned, dt the seconds since */
const KINDS = {
  adrift: { text: 'A piece of you is cut off. Fetch it, or let it go?', gap: 60,
    ask: S => { const p = mine(S); return p && p.left > p.grace - 1.5 ? { n: p.n, share: p.n / M1(S).cells, away: Math.hypot(p.x - nuc(S, 1).x, p.y - nuc(S, 1).y) } : null; },
    answers: {
      fetch: { each(S) { const p = mine(S); if (p && !M1(S).pulls.some(q => S.d[q.y * W + q.x] > 0)) G.setPull(S, 1, G.X(p.cell), G.Y(p.cell)); } },
      'let go': { each(S, x, dt) { if (dt < HOLD) P.keepOff(S); } },
    } },
  split: { text: 'You could cut a limb loose on purpose. Cut it, or stay whole?', gap: 90,
    ask(S, dry) { if (S.t < 150 || S.pieces.length || M1(S).cells < 220 || foes(S).some(m => m.line === 1)) return null; const res = G.inner.residue.take(), c = G.load(G.save(S)); c.ev = []; const p = P.splitOff(c) && mine(c); G.inner.residue.put(res); return p ? { n: p.n, share: p.n / M1(S).cells, away: Math.hypot(p.x - nuc(S, 1).x, p.y - nuc(S, 1).y) } : null; },
    answers: { cut: { once: S => P.splitOff(S), each(S, x, dt) { if (dt < 60) P.keepOff(S); } }, 'stay whole': {} } },
  kin: { text: 'A piece you lost has learned something. Go and take it back, or let it be?', gap: 120,
    ask: S => { const m = learned(S); return m ? { id: m.id, n: m.cells, share: m.mass / (M1(S).mass + 1), away: far(S, m) } : null; },
    answers: { 'take it back': { each(S, x, dt) { const m = S.minds[x.id]; if (dt < HOLD && m && m.alive && m.line === 1 && S.tick % 50 === 0) aim(S, m); } }, 'let it be': { each(S, x, dt) { if (dt < HOLD) spare(S, S.minds[x.id]); } } } },
  strike: { text: 'A rival is in reach. Go for its nucleus, or keep growing?', gap: 120,
    ask: S => { const m = S.t > 150 ? ripe(S) : null; return m && m.mass < M1(S).mass * 2 ? { id: m.id, n: m.cells, share: m.mass / (M1(S).mass + 1), away: far(S, m) } : null; },
    answers: { attack: { each(S, x, dt) { const m = S.minds[x.id]; if (dt < HOLD && m && m.alive && S.tick % 50 === 0) aim(S, m); } }, grow: { each(S, x, dt) { if (dt < HOLD) for (const m of foes(S)) spare(S, m); } } } },
  husk: { text: 'A husk asks: strip it, burn it or listen?', gap: 30,
    ask: S => (S.offers.some(o => o.k === 1) ? { min: M1(S).min, heat: M1(S).heat } : null),
    answers: Object.fromEntries(Object.keys(G.HUSK).map(k => [k, { once: S => G.useHusk(S, 1, k) }])) },
};

const standing = require('./world.js').standing, world = require('./world.js');
const snap = (S, m) => world.pack({ S, m, res: G.inner.residue.take() }), wake = z => { const o = world.unpack(z); G.inner.residue.put(o.res); return o; };
// A husk only waits for an answer when nobody is thinking for you at that moment
const claims = S => S.husks.some(h => !h.by && S.o[h.i] === 1 && S.m[h.i] >= G.T.FIRM * 0.8);
function beat(S, m, each) { players.before(S, m); if (each) each(S); const ai = M1(S).ai; if (claims(S) && M1(S).think > 2 * G.DT) M1(S).ai = false; G.step(S); if (M1(S)) M1(S).ai = ai; players.after(S, m); }

// One game: every crossroads in it, and each answer to each of them
function explore({ bot, warp, seed, kinds, futures, seconds, most = 2, until = 900 }) {
  let S = world.begin(warp, seed), m = players.memo(bot, seed), rows = []; const last = {}, had = {}; S.ev = [];
  const t0 = S.t; while (!S.over && S.t - t0 < until) {
    beat(S, m); S.ev = [];
    if (S.over) break;
    for (const k of kinds) {
      if ((had[k] || 0) >= most || S.t - (last[k] || -1e9) < KINDS[k].gap || (['split', 'strike', 'kin'].includes(k) && S.tick % 50)) continue;
      const x = KINDS[k].ask(S); if (!x) continue; last[k] = S.t; had[k] = (had[k] || 0) + 1;
      const at = { t: Math.round(S.t), standing: standing(S), cells: M1(S).cells, others: foes(S).length, ...x }, z = snap(S, m), answers = {};
      for (const [a, A] of Object.entries(KINDS[k].answers)) answers[a] = Array.from({ length: futures }, (_, f) => future(z, A, x, f, seconds));
      rows.push({ kind: k, bot, warp, seed, at, answers }); ({ S, m } = wake(z)); // back to the moment, and on with the game
      for (const o of S.offers.filter(o => o.k === 1)) G.useHusk(S, 1, Object.keys(G.HUSK)[(seed + S.tick) % 3]);
    }
  }
  return rows;
}
function future(z, A, x, f, seconds) {
  const { S, m } = wake(z), t0 = S.t, lives0 = S.lives || 0, mem0 = Object.values(M1(S).mem).reduce((a, b) => a + b, 0); S.r = (S.r + (f + 1) * 104729) | 0; m.r = (m.r + (f + 1) * 7919) | 0; if (A.once) A.once(S);
  while (!S.over && S.t - t0 < seconds) { beat(S, m, A.each && (s => A.each(s, x, s.t - t0))); for (const o of S.offers.filter(o => o.k === 1)) G.useHusk(S, 1, Object.keys(G.HUSK)[f % 3]); S.ev = []; }
  return { v: Math.round((S.over ? (S.over.won ? 1 : 0) : standing(S)) * 1000) / 1000, end: S.over ? (S.over.won ? 'won' : 'lost') : 'open', lives: (S.lives || 0) - lives0, mem: Object.values(M1(S).mem).reduce((a, b) => a + b, 0) - mem0 };
}

/* ---------- what the answers were worth ---------- */
const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1), sd = a => { const m = avg(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
// Of one kind: how much each answer is worth beside the average of the others, over all moments, and how often it was clearly the best
function weigh(rows) {
  const names = Object.keys(rows[0].answers), n = rows.length, val = r => names.map(a => avg(r.answers[a].map(f => f.v)));
  const edge = names.map((a, i) => { const d = rows.map(r => { const v = val(r); return v[i] - avg(v.filter((_, j) => j !== i)); }); return { answer: a, edge: avg(d), err: sd(d) / Math.sqrt(n), won: avg(rows.flatMap(r => r.answers[a].map(f => (f.end === 'won' ? 1 : 0)))), lost: avg(rows.flatMap(r => r.answers[a].map(f => (f.end === 'lost' ? 1 : 0)))) }; });
  // a moment is clear when the best answer beats the next by more than the futures scatter
  let clear = 0; const best = Object.fromEntries(names.map(a => [a, 0])); for (const r of rows) { const v = val(r), o = v.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]), [p, q] = [o[0][1], o[1][1]].map(i => r.answers[names[i]].map(f => f.v)), e = Math.hypot(sd(p) / Math.sqrt(p.length), sd(q) / Math.sqrt(q.length)); if (o[0][0] - o[1][0] > Math.max(0.05, 2 * e)) { clear++; best[names[o[0][1]]]++; } }
  return { kind: rows[0].kind, n, edge, clear, best };
}
// Where does the answer turn? The gap between the first two answers in the lower and the upper half of each thing the player can see
function turns(rows) {
  const [a, b] = Object.keys(rows[0].answers), d = r => avg(r.answers[a].map(f => f.v)) - avg(r.answers[b].map(f => f.v));
  return Object.keys(rows[0].at).filter(k => k !== 'id').map(k => { const s = [...rows].sort((p, q) => p.at[k] - q.at[k]), h = s.length >> 1, lo = s.slice(0, h).map(d), hi = s.slice(-h).map(d); return { by: k, half: s[h].at[k], low: avg(lo), high: avg(hi), z: (avg(hi) - avg(lo)) / (Math.hypot(sd(lo), sd(hi)) / Math.sqrt(h) || 1) }; }).sort((p, q) => Math.abs(q.z) - Math.abs(p.z));
}
const pt = v => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`, pc = v => `${Math.round(v * 100)}%`;
function tell(all) {
  const out = []; for (const k of Object.keys(KINDS)) { const rows = all.filter(r => r.kind === k); if (rows.length < 4) { if (rows.length) out.push(`${k}: only ${rows.length} moments`); continue; } const w = weigh(rows), t = turns(rows)[0];
    out.push(`${k}: ${KINDS[k].text}  ${w.n} moments, ${w.clear} with a clear best answer`); for (const e of w.edge) out.push(`   ${e.answer.padEnd(13)} ${pt(e.edge).padStart(6)} points, give or take ${(e.err * 200).toFixed(1)}   won ${pc(e.won)}  lost ${pc(e.lost)}   clearly best ${w.best[e.answer]} times`);
    if (Math.abs(t.z) > 2) out.push(`   turns most on ${t.by}: ${Object.keys(rows[0].answers)[0]} is worth ${pt(t.low)} below ${+t.half.toFixed(2)} and ${pt(t.high)} above it`); }
  return out.join('\n');
}

/* ---------- many games at once ---------- */
if (!isMainThread && workerData && workerData.cross) parentPort.on('message', j => { let r; try { r = { rows: explore(j) }; } catch (e) { r = { error: String(e.stack).split('\n').slice(0, 3).join(' | ') }; } parentPort.postMessage(r); });
function many(jobs, workers = Math.max(1, os.cpus().length - 1), told = () => {}) {
  const out = [], bad = []; let k = 0, done = 0; return Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, () => new Promise((res, rej) => { const w = new Worker(__filename, { workerData: { cross: true } }), next = () => { if (k >= jobs.length) { w.terminate(); return res(); } w.postMessage(jobs[k++]); }; w.on('message', r => { if (r.error) bad.push(r.error); else out.push(...r.rows); told(++done, jobs.length); next(); }); w.on('error', rej); next(); }))).then(() => ({ rows: out, bad }));
}
module.exports = { KINDS, avg, explore, weigh, turns, tell, many };
