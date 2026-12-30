// One game of Pitchmind that can be played, watched, saved exactly and gone back to. What the numbers mean is said in framework.js.
'use strict';
const zlib = require('zlib'), G = require('../sim.js'), C = require('../town.js'), players = require('./players.js'), pieces = require('./pieces.js'), { STAGES, open: stage } = require('../stages.js');
const { W, H, N, X, Y, T, TECH, MEMORY, FACILITIES } = G, clamp = v => Math.max(0, Math.min(1, v)), sum = o => Object.values(o).reduce((a, b) => a + b, 0);
const foes = S => S.minds.filter(m => m && m.alive && m.id !== 1), nuc = (S, k) => G.getB(S, S.minds[k].nuc), adrift = S => S.pieces.filter(p => p.owner === 1 && p.n >= T.WISP && !p.held);
const low = t => t[0].toLowerCase() + t.slice(1).replace(/\.$/, '');

/* ---------- saving exactly: the player's save rounds, and leaves out what is worked out again ---------- */
const TYPES = { Uint8Array, Int16Array, Int32Array, Float32Array };
const pack = x => zlib.deflateRawSync(JSON.stringify(x, (k, v) => (ArrayBuffer.isView(v) ? { ta: v.constructor.name, b: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') } : v)), { level: 1 }).toString('base64');
const unpack = s => JSON.parse(zlib.inflateRawSync(Buffer.from(s, 'base64')).toString(), (k, v) => (v && v.ta ? new TYPES[v.ta](Uint8Array.from(Buffer.from(v.b, 'base64')).buffer) : v));
// sim.js keeps some of its working in the module, so games in one process take turns with it
let holder = null;
const take = w => { if (holder === w) return; if (holder) holder.res = G.inner.residue.take(); if (w && w.res) G.inner.residue.put(w.res); holder = w; };

/* ---------- what the player could feel ---------- */
function ground(S) { // tar near your nucleus, yours and what is against it
  const n = nuc(S, 1); let mine = 0, theirs = 0; if (!n) return { mine, theirs, hp: 0 };
  for (let y = Math.max(0, n.y - 12); y <= Math.min(H - 1, n.y + 12); y++) for (let x = Math.max(0, n.x - 12); x <= Math.min(W - 1, n.x + 12); x++) { const i = y * W + x; if (Math.hypot(x - n.x, y - n.y) > 12 || !S.o[i]) continue; if (S.o[i] === 1) mine += S.m[i]; else theirs += S.m[i]; if (S.fire && S.fire[i] > 0) theirs += 4; }
  if (S.town) for (const u of C.fighters(S)) if (Math.hypot(u.x - n.x, u.y - n.y) < 13) theirs += 12;
  return { mine, theirs, hp: n.hp / 60 };
}
function safety(S) {
  if (S.over) return S.over.won ? 1 : 0;
  const g = ground(S), share = g.theirs ? g.mine / (g.mine + g.theirs) : 1, small = S.town ? 1 : standing(S) * 4, raw = clamp(Math.min(g.hp, share / 0.6, small)); // a body a tenth the size of its rival is in danger wherever it lies
  return G.heir(S) ? 0.4 + 0.6 * raw : raw;
}
function pressure(S, safe, churn) {
  if (S.over) return 0; const out = [1 - safe, 0.8 * churn / (churn + 15)];
  for (const p of adrift(S)) out.push(clamp(0.25 + 0.4 * (1 - p.left / p.grace) + p.n / S.minds[1].cells));
  if (S.quakes.some(q => q.cells.some(i => S.o[i] === 1))) out.push(0.5);
  if ((S.throws || []).some(q => q.at === S.minds[1].nuc)) out.push(0.9);
  if (S.fauna.some(c => c.bite && [...Array(9)].some((_, e) => S.o[((c.y | 0) + (e / 3 | 0) - 1) * W + (c.x | 0) + e % 3 - 1] === 1))) out.push(0.25);
  if (S.town && S.town.units.some(u => u.raid)) out.push(0.6); return Math.max(...out);
}
// The different things worth weighing now. Something that costs next to nothing beside what you hold is not a decision, and is left out
function choices(S) {
  if (S.over) return []; const M = S.minds[1], out = [], real = (min, heat) => M.min >= min && M.heat >= heat && (min > M.min * 0.15 || heat > M.heat * 0.15);
  if (Object.keys(FACILITIES).some(k => { const c = G.cost(S, 1, k); return real(c.min, c.heat); })) out.push('an organ to grow');
  if (Object.keys(TECH).some(id => !G.canResearch(S, 1, id))) out.push('an adaptation to choose');
  if (S.offers.some(o => o.k === 1)) out.push('a husk waiting for an answer');
  if (adrift(S).some(p => p.n >= 12)) out.push('a piece adrift: fetch it or let it go');
  if (M.pulls.length < G.maxPulls(S, 1) || M.pulls.some(p => p.fill > 0.85)) out.push('a pull to spare');
  if (foes(S).some(m => G.lessons(S, m).length)) out.push('a lost piece with a memory to bring home');
  if (foes(S).some(m => m.mass < M.mass * 1.2 && !G.lessons(S, m).length)) out.push('a rival weak enough to go for');
  if (S.husks.some(h => !h.by && S.pieces && Math.hypot(h.x - nuc(S, 1).x, h.y - nuc(S, 1).y) < 40)) out.push('a husk to reach');
  if (!G.canThrow(S, 1) && foes(S).some(m => !G.canThrow(S, 1, m.id))) out.push('a throw at another nucleus');
  if (Object.keys(G.FORMS).some(id => !G.canEvolve(S, 1, id))) out.push('an evolution to choose');
  else if (G.canStrain(S) && M.min > 400 && !M.form) out.push('a strain to grow');
  if (S.town && S.town.seen) out.push('soldiers to meet, or walls to eat'); return out;
}
function standing(S) {
  if (S.over) return S.over.won ? 1 : 0; if (S.town) return S.town.fallen / S.town.count;
  const top = Math.max(0, ...foes(S).map(m => m.mass)); return clamp(S.minds[1].mass / (S.minds[1].mass + top + 1));
}

/* ---------- news: as the screen words it, with how much it matters ---------- */
function tell(S, e) {
  const who = k => (k === 1 ? 'you' : (S.minds[k] || { name: 'somebody' }).name), mine = e.x != null && S.o[(e.y | 0) * W + (e.x | 0)] === 1;
  switch (e.k) {
    case 'severed': return e.n < T.WISP ? null : [e.n >= 30 ? 2 : 1, `a piece of ${e.n} cells is cut off from you`];
    case 'rejoined': return [1, 'the severed piece is you again'];
    case 'woke': return e.from === 1 ? [3, `${e.name} wakes from ${e.n} cells of your tar, ${e.temper}${e.wants ? `, growing ${TECH[e.wants].name}` : ''}`] : [1, `${e.name} splits from ${who(e.from)}`];
    case 'lived': return [2, `${who(e.who)} has learned ${MEMORY[e.id].name}: take it back and ${low(MEMORY[e.id].does)}`];
    case 'absorbed': return e.by === 1 ? [e.lived.length ? 3 : 2, `you take ${e.name}${e.lived.length ? ` and remember ${e.lived.map(l => MEMORY[l].name).join(', ')}` : ''}${e.taught.length ? ` and learn ${e.taught.map(t => TECH[t].name).join(', ')}` : ''}`] : e.who === 1 ? [3, `${e.byName} takes your nucleus`] : [1, `${e.byName} absorbs ${e.name}`];
    case 'heir': return [3, `you go on as ${e.name}, a piece you lost`];
    case 'perished': return e.who === 1 ? [3, 'your nucleus burns away'] : [1, `${e.name} burns away with what it knew`];
    case 'husk': return [1, 'a husk asks: strip it, burn it or listen']; case 'learned': return [1, `adapted: ${TECH[e.id].name}`]; case 'built': return [1, `${FACILITIES[e.type].name} grown`]; case 'cold': return [1, 'out of heat: stoked organs go cold'];
    case 'taken': return [1, e.by === 1 ? `you take a ${e.type} from ${who(e.was)}` : `${who(e.by)} takes your ${e.type}`]; case 'quake': return mine ? [1, 'a fissure is opening under you'] : null;
    case 'thrown': return e.to === 1 ? [3, `${e.name} throws tar at your nucleus`] : [e.by === 1 ? 2 : 1, `${who(e.by)} throw${e.by === 1 ? '' : 's'} tar at ${who(e.to)}`]; case 'landed': return e.to === 1 || e.by === 1 ? [2, `the tar lands on ${who(e.to)}`] : null;
    case 'raiders': return [2, `${e.n} cells of Quick are loose, and follow your pulls`]; case 'bored': return [1, 'your Acid eats into the rock']; case 'digested': return [1, `${who(e.by)} digest${e.by === 1 ? '' : 's'} a ${e.type} of ${who(e.was)}`];
    case 'evolved': return [e.who === 1 ? 3 : 2, `${e.who === 1 ? 'you evolve' : `${e.name} evolves`} into a ${G.FORMS[e.id].name}: ${low(G.FORMS[e.id].does)}`];
    case 'nest': return e.by === 1 ? [1, 'burrow smothered'] : null; case 'seen': return [2, 'the settlers have noticed you']; case 'lit': return [1, 'your tar is on fire']; case 'raid': return [2, `${e.n} soldiers come out to burn you`];
    case 'breach': return [2, 'the wall is open']; case 'razed': return [1, `${C.KINDS[e.kind].name} taken by ${who(e.by)}`]; default: return null;
  }
}

/* ---------- in words, for whoever is directing ---------- */
const LOOK = 3; // a letter of the map stands for this many cells each way
function map(S) {
  const out = [], n = nuc(S, 1); for (let y = 0; y < H; y += LOOK) { let row = ''; for (let x = 0; x < W; x += LOOK) { const c = {}; let deep = 0; for (let b = 0; b < LOOK; b++) for (let a = 0; a < LOOK; a++) { const i = Math.min(H - 1, y + b) * W + Math.min(W - 1, x + a), k = S.wall && S.wall[i] > 0 ? 'W' : S.o[i] === 1 ? (deep = Math.max(deep, S.m[i]), 'a') : S.o[i] ? String(S.o[i]) : S.ter[i] === G.ROCK ? '#' : S.ter[i] === G.BRINE ? '~' : S.ter[i] === G.VENT ? 'v' : S.ter[i] === G.LODE ? 'L' : S.ore[i] > 0 ? 'o' : S.org[i] > 2 ? '"' : '.'; c[k] = (c[k] || 0) + 1; }
    const top = Object.entries(c).sort((p, q) => q[1] - p[1])[0][0]; row += n && Math.abs(n.x - x - 1) < 2 && Math.abs(n.y - y - 1) < 2 ? '@' : top === 'a' ? (deep < T.FIRM ? 'a' : deep < T.DEEP ? 'b' : 'c') : top; } out.push(String(y).padStart(3) + ' ' + row); }
  return `Map, one letter for ${LOOK} by ${LOOK} cells, rows named by y, column 0 is x 0. @ your nucleus, a thin, b firm, c deep tar of yours, digits other minds, # rock, ~ brine, " coral, o ore, v vent, L lode, W wall\n${out.join('\n')}`;
}
function near(S, test, k = 3) { // the closest such places to your tar
  const f = G.inner.distField(S, [...Array(N).keys()].filter(i => S.o[i] === 1 && !(S.d[i] > 0)).map(i => [i, 0]), 1.5, 60), out = []; for (let i = 0; i < N; i++) if (f[i] < 60 && S.o[i] !== 1 && test(i)) out.push(i); out.sort((a, b) => f[a] - f[b]);
  const kept = []; for (const i of out) { if (kept.length >= k) break; if (!kept.some(j => Math.hypot(X(i) - X(j), Y(i) - Y(j)) < 6)) kept.push(i); } return kept.map(i => `(${X(i)},${Y(i)}) ${f[i].toFixed(0)} away`).join(', ') || 'none in reach';
}
function screen(S) {
  const M = S.minds[1], links = G.weakLinks(S, 1, 14).sort((a, b) => b.n - a.n).slice(0, 5);
  return [`Worth weighing: ${choices(S).join('; ') || 'nothing'}`, `Pulls ${M.pulls.length} of ${G.maxPulls(S, 1)}: ${M.pulls.map((p, i) => `${i} at (${p.x},${p.y}) ${p.strain ? G.STRAINS[p.strain].id + ' ' : ''}${Math.round(p.fill * 100)}% full`).join(', ')}`,
    `${G.canStrain(S) ? `Strains: ${G.STRAINS.slice(1).map((q, n) => `${q.id} ${(M.turned2 || [])[n + 1] || 0} of ${T.RIPE} cells turned`).join(', ')}. Forms open: ${Object.keys(G.FORMS).filter(id => !G.canEvolve(S, 1, id)).join(', ') || 'none'}` : 'No strains yet'}`, `Organs: ${S.buildings.filter(b => b.owner === 1).map(b => `${b.id} ${b.type} (${b.x},${b.y})${b.prog < 1 ? ' growing' : b.lit ? ' stoked' : ''}`).join(', ')}`, `Costs: ${Object.keys(FACILITIES).map(k => { const c = G.cost(S, 1, k); return `${k} ${c.min}/${c.heat}`; }).join(', ')}`,
    `Adaptations open to you: ${Object.keys(TECH).filter(id => !G.canResearch(S, 1, id)).join(', ') || 'none'}`, `Coral ${near(S, i => S.org[i] > 2)}. Ore ${near(S, i => S.ore[i] > 1)}. Vents ${near(S, i => S.ter[i] === G.VENT)}. Lodes ${near(S, i => S.ter[i] === G.LODE)}. Husks ${near(S, i => S.husks.some(h => h.i === i && !h.by))}`,
    links.length ? `Weak links: ${links.map(l => `(${X(l.i)},${Y(l.i)}) holds ${l.n} cells`).join(', ')}` : '', ...S.quakes.map(q => `A fissure opens in ${q.in.toFixed(0)} s from (${X(q.cells[0])},${Y(q.cells[0])}) to (${X(q.cells.at(-1))},${Y(q.cells.at(-1))})`), map(S)];
}
function text(S, bot) {
  const M = S.minds[1], pc = v => `${(v * 100).toFixed(0)}%`;
  return [`${Math.floor(S.t / 60)} min ${Math.floor(S.t % 60)} s, ${G.DIFF[S.diff].label}${S.town ? `, ${C.CHAPTERS[S.town.n].name}: ${S.town.fallen} of ${S.town.count} buildings down, ${C.fighters(S).length} soldiers` : ''}. Player: ${bot}.`,
    `You: ${pc(M.cells / S.land)} of the ground, ${M.mass.toFixed(0)} tar, mineral ${M.min.toFixed(0)}, heat ${M.heat.toFixed(0)}, nucleus ${(nuc(S, 1) || { hp: 0 }).hp.toFixed(0)} of 60. Knows ${Object.keys(M.tech).map(t => TECH[t].name).join(', ') || 'nothing yet'}. Remembers ${Object.entries(M.mem).filter(m => m[1]).map(([k, v]) => `${MEMORY[k].name}${v > 1 ? ` x${v}` : ''}`).join(', ') || 'nothing'}.${M.form ? ` Evolved: ${G.FORMS[M.form].name}.` : ''}`,
    ...foes(S).map(m => { const n = nuc(S, m.id); return `${m.id} ${m.name}, ${m.temper}${m.form ? `, a ${G.FORMS[m.form].name}` : ''}${m.line === 1 ? ', used to be you' : ''}: ${pc(m.cells / S.land)}, ${m.mass.toFixed(0)} tar, nucleus (${n.x},${n.y})${m.line === 1 ? `, has learned ${Object.keys(m.own).map(k => MEMORY[k].name).join(', ') || 'nothing yet'}${G.atPeace(S, S.minds[1], m) ? ', leaves you alone for now' : ''}` : ''}`; }),
    ...adrift(S).map(p => `Adrift: ${p.n} cells near (${p.x | 0},${p.y | 0}), wakes in ${p.left.toFixed(0)} s`), ...(bot === 'hand' ? screen(S) : [])].filter(Boolean).join('\n');
}

/* ---------- a player's own orders ---------- */
const KIND = (S, id) => (G.canStrain(S) ? Math.max(0, G.STRAINS.findIndex(q => q.id === id)) : 0);
const ORDERS = {
  pull: (S, x, y, strain) => G.setPull(S, 1, x, y, KIND(S, strain)), strain: (S, n, strain) => (G.canStrain(S) ? G.setStrain(S, 1, n, KIND(S, strain)) : { err: 'strains open at minute four' }), release: (S, x, y) => G.release(S, 1, x, y), evolve: (S, id) => G.evolve(S, 1, id), move: (S, n, x, y) => G.movePull(S, 1, n, x, y), clear: (S, n) => (S.minds[1].pulls[n] ? (G.clearPull(S, 1, n), {}) : { err: 'no such pull' }),
  build: (S, type, x, y) => (FACILITIES[type] ? G.build(S, 1, type, y * W + x) : { err: `no organ called ${type}` }), stoke: (S, id, on) => G.stoke(S, 1, id, on), dissolve: (S, id) => G.dissolve(S, 1, id), throw: (S, to) => G.throwTar(S, 1, to),
  cut: (S, x0, y0, x1, y1) => { if (!G.cut(S, 1, x0, y0, x1, y1)) return { err: 'that line crosses none of your tar' }; G.letGo(S, 1); return {}; }, adapt: (S, id) => (TECH[id] ? G.research(S, 1, id) : { err: `no adaptation called ${id}` }), husk: (S, what) => (G.HUSK[what] ? G.useHusk(S, 1, what) : { err: 'strip, burn or listen' }),
};

/* ---------- where a run can begin. The same games as play.js plays ---------- */
const DIFFS = { start: 'standard', calm: 'calm', fractious: 'fractious' }, CHAPTER = { ch1: [0], ch2: [1], ch3: [2, { ember: 1 }] };
function begin(warp, seed) {
  if (DIFFS[warp]) return G.newGame(seed, DIFFS[warp]); let S;
  if (CHAPTER[warp]) S = C.newChapter(CHAPTER[warp][0], 'standard', CHAPTER[warp][1] || {}); else if (STAGES.some(g => g.id === warp)) S = stage(warp); else throw new Error(`No starting point called ${warp}`);
  S.r = (S.r + seed * 7919) | 0; return S;
}

function open({ warp, seed, bot }) {
  players.find(bot); take(null); let S = begin(warp, seed), m = players.memo(bot, seed), churn = 0, helped = 0, lost = pieces.memo(), was; let cutting = false; const w = {}; holder = w; S.ev = []; was = S.o.slice();
  const over = () => { const o = S.over; return !o ? null : o.won ? { win: true, about: 'standing', why: o.town ? `${C.CHAPTERS[o.chapter].name} is taken` : 'there is no tar left that is not you' } : { win: false, about: 'safety', why: `${o.by} took your nucleus, and no lost piece was left to wake in${o.child ? '. It used to be you' : ''}` }; };
  return Object.assign(w, {
    now: () => Math.round(S.t * 1000) / 1000, over,
    step(sec) {
      take(w); const E = [];
      for (let n = Math.max(1, Math.round(sec / G.DT)); n > 0 && !S.over; n--) {
        const did = m && players.before(S, m); if (did) E.push({ t: S.t, kind: 'player', text: `the player ${did}`, weight: 2 });
        G.step(S); if (m) players.after(S, m);
        let hands = 0; for (let i = 0; i < N; i++) if (was[i] !== S.o[i]) { if (was[i] && S.o[i] && (was[i] === 1 || S.o[i] === 1)) hands++; was[i] = S.o[i]; } churn += (Math.min(hands, 20) / G.DT - churn) * G.DT / 5;
        E.push(...pieces.follow(S, lost, !!did || cutting)); cutting = false;
        for (const e of S.ev) { const x = tell(S, e); if (x) E.push({ t: S.t, kind: e.k, text: x[1], weight: x[0] }); } S.ev = [];
      }
      return E;
    },
    look() { const s = safety(S), M = S.minds[1]; return { safety: s, pressure: pressure(S, s, churn), choice: clamp(choices(S).length / 4), standing: standing(S), ground: Math.round(M.cells / S.land * 1000) / 10, others: foes(S).length, kin: foes(S).filter(f => f.line === 1).length, memories: sum(M.mem), mineral: Math.round(M.min), heat: Math.round(M.heat) }; },
    text: () => text(S, bot),
    save() { take(w); return { z: pack({ S, m, bot, churn, helped, lost, cutting, res: G.inner.residue.take() }) }; },
    load(x) { take(w); const o = unpack(x.z); ({ S, m, bot, churn, helped, lost, cutting } = o); G.inner.residue.put(o.res); was = S.o.slice(); },
    act(c) {
      take(w); if (c.set) { for (const [p, v] of Object.entries(c.set)) { const at = p.split('.'), last = at.pop(), o = at.reduce((x, y) => x && x[y], S); if (!o || !(last in o)) return `there is no ${p}`; o[last] = v; } helped++; return null; }
      if (!ORDERS[c.do]) return `no order called ${c.do}. There are: ${Object.keys(ORDERS).join(', ')}`; const r = ORDERS[c.do](S, ...(c.with || [])); if (c.do === 'cut' && !(r && r.err)) cutting = true; return (r && r.err) || null;
    },
    bot(b) { try { players.find(b); } catch (e) { return e.message; } bot = b; m = players.memo(b, S.tick); S.minds[1].ai = false; if (!m) S.minds[1].pulls = S.minds[1].pulls.filter(() => b === 'hand'); return null; },
    // The same game with nobody left to fear, for trials of the judge. It is not counted as help: the dossier must not say which batch is which
    spoil() { take(w); for (const f of foes(S)) for (let i = 0; i < N; i++) if (S.o[i] === f.id) S.m[i] = Math.min(S.m[i], S.b[i] >= 0 ? 1 : 0.3); if (S.town) S.town.units = []; },
    help: () => helped, close() { if (holder === w) holder = null; },
  });
}
// A saved run, as the page itself loads one
const forPage = x => { const { S } = unpack(x.z); return G.save(S); };
module.exports = { open, begin, standing, pack, unpack, forPage, choices, safety, DIFFS, CHAPTER, STAGES, ORDERS };
