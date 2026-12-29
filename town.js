/* The campaign: human settlers, their walls and their fire. Rules only, no DOM. Nothing in here runs in an
 * ordinary game: sim.js calls step() only when the state has a town.
 *
 * Tar cannot enter a wall or a building; it eats them away from outside, faster the deeper it is.
 * Fire burns mass off a cell and creeps to its neighbours. Deep tar smothers it, and what burns becomes heat.
 */
(function (root) {
'use strict';
const Sim = typeof module !== 'undefined' && module.exports ? require('./sim.js') : window.Sim;
const { W, H, N, DT, INF, T, GROUND, ROCK, BRINE, X, Y, inside } = Sim;
const { rnd, pick, distField, kill, did, defMul, NB4, NB8, perish, repath, clearMind } = Sim.inner;

const F = {
  EAT: 0.13,       // wall eaten per second, per unit of depth next to it
  GIVES: 0.5,      // mineral from each point of wall eaten
  BURN: 0.8,       // mass a burning cell loses per second
  SCALD: 5,        // harm to a burning nucleus per second, out of 60
  HEAT: 0.3,       // heat you get from each unit burnt
  LIFE: 4,         // seconds a cell set alight burns
  CREEP: 0.7,      // chance per second to light a neighbour, which burns a second less
  SEEN: 15,        // tar this close to the town is noticed
};
const KINDS = {
  house:   { name: 'House',        hp: 9,  w: 2, h: 2, gives: 15 },
  mast:    { name: 'Radio mast',   hp: 22, w: 2, h: 2, gives: 40 },
  tower:   { name: 'Watchtower',   hp: 16, w: 1, h: 1, gives: 25, range: 6.5, cd: 1.5 },
  foundry: { name: 'Fuel works',   hp: 14, w: 3, h: 2, gives: 40 },
  hall:    { name: 'Town hall',    hp: 24, w: 3, h: 3, gives: 80 },
};
const UNITS = {
  guard:   { name: 'Flame trooper', hp: 9, range: 3.2, cd: 0.55, speed: 1.5 },
  lobber:  { name: 'Fire mortar',  hp: 7, range: 8.5, cd: 4.5,  speed: 1.0 },
  settler: { name: 'Settler',      hp: 1, range: 0,   cd: 9,    speed: 2.2 },
};
const WALL = 16, GATE = 11;

/* x = where the town stands. ring = radius of the palisade, 0 for none. raid = seconds between sorties, 0 for never.
 * lines are what you overhear when something happens for the first time. */
const CHAPTERS = [
  { id: 'camp', name: 'Lights on the salt', x: 50, seed: 4, ring: 0, build: ['mast', 'house', 'house', 'house', 'tower'], guards: 3, lobbers: 0, cap: 4, recruit: 40, raid: 0,
    goal: 'Take down the radio mast',
    intro: 'You have been the only thought on this planet for as long as there has been thought here. Tonight there are lights on the salt, and they are warm, and they are not you.',
    end: 'The lights went out one by one. You kept the taste of them: iron, salt, paper. Before the mast fell it was talking to something further east.',
    lines: { seen: '“Is the ground moving out there?”', lit: '“It burns. Whatever it is, it burns.”', down: '“Leave the post. Leave it. Get to the road.”', half: '“Eastwatch, this is Survey Two. Do not come here.”' } },
  { id: 'wall', name: 'Eastwatch', x: 68, seed: 11, ring: 9, build: ['hall', 'house', 'house', 'house', 'house', 'foundry', 'tower', 'tower', 'tower'], guards: 6, lobbers: 0, cap: 9, recruit: 24, raid: 70,
    goal: 'Take down the town hall',
    intro: 'They were ready this time. They have cut down the coral, stood it on end and hidden behind it. Every one of them carries a little piece of the sun.',
    end: 'You went from room to room and nobody was in them. They left chairs, lamps, a drawing of the sky from somewhere else. All of them had taken the east road.',
    lines: { seen: '“Movement on the flats. Close the gates.”', lit: '“Keep it burning. Don’t let it pool!”', breach: '“It’s through the wall. It’s through the wall!”', down: '“We’ve lost the line at the gate.”', half: '“Get the children on the road. Now.”' } },
  { id: 'fort', name: 'The last lamp', x: 88, seed: 23, ring: 11, build: ['hall', 'foundry', 'foundry', 'house', 'house', 'house', 'house', 'house', 'tower', 'tower', 'tower', 'tower'], guards: 6, lobbers: 2, cap: 10, recruit: 26, raid: 65,
    goal: 'Take down the town hall',
    intro: 'This is the last of their places. Their fire reaches further now. You cannot learn to live with fire, but a piece of you that has burned, and lived, already has.',
    end: 'The last ship left a scorched ring on the salt. You filled it by morning. You are alone again, and for the first time you know what that word means.',
    lines: { seen: '“There it is. Light the mortars.”', lit: '“It’s still coming. Why is it still coming?”', breach: '“Fall back to the hall!”', down: '“It remembers. It’s learning from us.”', half: '“Last ship goes in ten. Anyone who can hear this, run.”' } },
];

const near = (i, x, y) => Math.hypot(X(i) - x, Y(i) - y);

/* ---------- founding ---------- */
function newChapter(n, diff, mem) {
  const C = CHAPTERS[n];
  for (let t = 0; t < 40; t++) { const S = tryChapter(C, n, diff || 'standard', mem || {}, C.seed + t * 101); if (S) return S; }
  throw new Error('No room for ' + C.name);
}
function tryChapter(C, n, diff, mem, seed) {
  const S = Sim.newGame(seed, diff), M = S.minds[1], nuc = Sim.getB(S, M.nuc);
  clearMind(S, 2); S.minds[2] = null; Object.assign(M.mem, mem);
  const R = C.ring || 6, cx = C.x, cy = Math.max(R + 5, Math.min(H - R - 6, nuc.y + Math.round((rnd(S) - 0.5) * 16)));
  for (let i = 0; i < N; i++) if (near(i, cx, cy) < R + 3) { S.ter[i] = GROUND; S.org[i] = S.ore[i] = 0; } // they cleared the ground
  S.org0 = S.org.slice(); const clear = q => near(q.i, cx, cy) > R + 5; S.nests = S.nests.filter(clear).slice(0, 2); S.husks = S.husks.filter(clear);
  Object.assign(S, { wall: new Float32Array(N), wid: new Int16Array(N), fire: new Float32Array(N) });
  const V = S.town = { n, x: cx, y: cy, r: R, all: [], units: [], bombs: [], flames: [], seen: false, said: {}, recruit: C.recruit, raid: C.raid, lost: 0, fled: 0, fallen: 0, dirty: false };
  // wid: 0 nothing, 1 palisade, 2 gate, 3 and up the building all[wid - 3]
  const put = (kind, x, y) => {
    const K = KINDS[kind]; for (let b = -1; b <= K.h; b++) for (let a = -1; a <= K.w; a++) if (S.wid[(y + b) * W + x + a]) return false;
    const q = { kind, x, y, w: K.w, h: K.h, left: K.w * K.h, goal: kind === 'mast' || kind === 'hall', cd: rnd(S) * 2, touched: false };
    V.all.push(q); for (let b = 0; b < K.h; b++) for (let a = 0; a < K.w; a++) { const i = (y + b) * W + x + a; S.wall[i] = K.hp; S.wid[i] = V.all.length + 2; } return true;
  };
  if (C.ring) for (let i = 0; i < N; i++) if (Math.abs(near(i, cx, cy) - R) < 0.72) { S.wall[i] = WALL; S.wid[i] = 1; }
  if (C.ring) for (const [gx, gy] of [[cx - R, cy], [cx + R, cy]]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const i = (gy + b) * W + gx + a; if (S.wid[i] === 1) { S.wid[i] = 2; S.wall[i] = GATE; } }
  let tw = 0; const towers = C.build.filter(k => k === 'tower').length;
  const order = ['hall', 'mast', 'tower']; // what has a set place goes first
  for (const kind of C.build.slice().sort((a, b) => (order.indexOf(a) + 9) % 9 - (order.indexOf(b) + 9) % 9)) {
    if (kind === 'mast' || kind === 'hall') { put(kind, cx - 1, cy - 1); continue; }
    if (kind === 'tower') { const a = Math.PI + (tw++ - (towers - 1) / 2) * (towers > 2 ? 1.25 : 1.5), d = C.ring ? R - 2.2 : 5; if (!put(kind, Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d))) put(kind, Math.round(cx + Math.cos(a) * (d - 1)), Math.round(cy + Math.sin(a) * (d - 1))); continue; }
    for (let g = 0; g < 200; g++) { const a = rnd(S) * 6.283, d = 3.5 + rnd(S) * Math.max(1.5, R - 7); if (put(kind, Math.round(cx + Math.cos(a) * d - 1), Math.round(cy + Math.sin(a) * d - 1))) break; }
  }
  // the road out: the reachable cell furthest east
  const f = distField(S, [[nuc.i, 0]], 1); if (f[cy * W + cx - R - 2] >= INF) return null;
  let out = -1; for (let i = 0; i < N; i++) if (f[i] < INF && (out < 0 || X(i) > X(out))) out = i; V.out = out;
  V.count = V.all.length; fields(S);
  for (let k = 0; k < C.guards; k++) recruit(S, 'guard'); for (let k = 0; k < C.lobbers; k++) recruit(S, 'lobber');
  S.ev.length = 0; return S;
}
function doors(S) { // somewhere people can stand, by the middle of town
  const V = S.town, out = []; for (let r = 2; r < 6 && out.length < 6; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const i = (V.y + y) * W + V.x + x; if (inside(V.x + x, V.y + y) && !S.wid[i] && S.ter[i] !== ROCK && !S.o[i]) out.push(i); }
  return out;
}
function recruit(S, kind) {
  const at = doors(S); if (!at.length) return null; const i = pick(S, at), u = { kind, x: X(i) + 0.5, y: Y(i) + 0.5, hp: UNITS[kind].hp, a: Math.PI, cd: rnd(S) * 2, post: 3 + rnd(S) * (S.town.r - 2), raid: false };
  S.town.units.push(u); return u;
}
// Where people can walk: not through walls or buildings, but through their own gates.
const solid = S => i => S.wall[i] > 0 && S.wid[i] !== 2;
function fields(S) {
  const V = S.town, at = doors(S).slice(0, 8).map(i => [i, 0]);
  if (at.length) V.home = distField(S, at, 1.5, 0, solid(S)); V.away = distField(S, [[V.out, 0]], 1.5, 0, solid(S));
}

/* ---------- fire ---------- */
function ignite(S, i, life) { if (S.o[i] && !(S.wall[i] > 0) && S.fire[i] < life) S.fire[i] = life; }
const resist = M => (M.tech.basalt ? 0.75 : 1) * (1 - 0.3 * (M.mem.ember || 0));
function burning(S) {
  const { m, o, fire } = S, went = [];
  for (let i = 0; i < N; i++) {
    if (!(fire[i] > 0)) continue; const k = o[i]; if (!k) { fire[i] = 0; continue; }
    const M = S.minds[k], deep = m[i] >= T.DEEP, q = F.BURN * (deep ? 0.4 : 1) * defMul[i] * resist(M) * DT;
    m[i] -= q; M.gain.mass -= q; did(M, 'ember', q); const h = q * F.HEAT; M.heat += h; M.gain.heat += h;
    if (!deep) for (let e = 0; e < 4; e++) { const j = NB4[i * 4 + e]; if (j >= 0 && o[j] && !(fire[j] > 0) && m[j] < T.DEEP && fire[i] > 1.2 && rnd(S) < F.CREEP * DT) ignite(S, j, fire[i] - 1); }
    fire[i] = Math.max(0, fire[i] - DT * (deep ? 4 : 1));
    // it makes tar faster than fire takes it, so a nucleus is hurt directly unless its pool is deep
    if (S.b[i] >= 0 && S.b[i] === M.nuc) { const b = Sim.getB(S, M.nuc); m[i] = Math.max(T.MIN, m[i]); if (!deep) { b.hp -= F.SCALD * defMul[i] * resist(M) * DT; b.hitT = S.t; if (b.hp <= 0) went.push(k); } continue; }
    if (m[i] < T.MIN) { kill(S, i); fire[i] = 0; }
  }
  for (const k of went) perish(S, k, 'The settlers');
}
function flame(S, x0, y0, i, kind) { S.town.flames.push({ x0, y0, x1: X(i) + 0.5, y1: Y(i) + 0.5, t: 0.35, kind }); }
function nearest(S, x, y, r) {
  let best = -1, bd = r; for (let b = Math.max(0, Math.floor(y - r)); b <= Math.min(H - 1, y + r); b++) for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(W - 1, x + r); a++) { const i = b * W + a; if (!S.o[i]) continue; const d = Math.hypot(a + 0.5 - x, b + 0.5 - y) + (S.fire[i] > 2 ? 1 : 0); if (d < bd) { bd = d; best = i; } }
  return best;
}
const say = (S, line, x, y) => { const V = S.town; if (V.said[line] || !CHAPTERS[V.n].lines[line]) return; V.said[line] = 1; S.ev.push({ k: 'radio', line, x, y }); };

/* ---------- one step ---------- */
function step(S) {
  const V = S.town, C = CHAPTERS[V.n], hard = { calm: 0.7, standard: 1, fractious: 1.35 }[S.diff];
  if (!V.away) fields(S);
  burning(S); if (S.over) return;
  walls(S); if (S.over) return;
  if (V.dirty && S.tick % 10 === 0) { V.dirty = false; fields(S); for (const M of S.minds) if (M && M.alive && M.pulls.length) repath(S, M.id); }
  if (S.tick % 10 === 0) {
    const src = []; for (let i = 0; i < N; i++) if (S.o[i]) src.push([i, 0]); V.scent = distField(S, src, 1.2, 90, solid(S));
    if (!V.seen) for (const [i] of src) if (near(i, V.x, V.y) < V.r + F.SEEN) { V.seen = true; say(S, 'seen', X(i), Y(i)); S.ev.push({ k: 'seen', x: V.x, y: V.y }); break; }
  }
  for (const l of ['flames', 'bombs']) for (let n = V[l].length - 1; n >= 0; n--) { const q = V[l][n]; if ((q.t -= DT) > 0) continue; V[l].splice(n, 1); if (l === 'bombs') { for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) if (inside(q.x1 + x | 0, q.y1 + y | 0)) ignite(S, (q.y1 + y | 0) * W + (q.x1 + x | 0), F.LIFE); S.ev.push({ k: 'bomb', x: q.x1, y: q.y1 }); } }
  const works = V.all.some(q => q.left && (q.kind === 'foundry' || q.goal)), men = V.units.filter(u => u.kind !== 'settler');
  if (V.seen && works && (V.recruit -= DT * hard) <= 0) { V.recruit = C.recruit; if (men.length < C.cap * hard) recruit(S, C.lobbers && men.filter(u => u.kind === 'lobber').length < C.lobbers ? 'lobber' : 'guard'); }
  if (V.seen && C.raid && (V.raid -= DT * hard) <= 0) { V.raid = C.raid; const out = men.filter(u => u.kind === 'guard' && !u.raid).slice(0, 2 + V.n); if (out.length > 1) { for (const u of out) u.raid = true; S.ev.push({ k: 'raid', x: V.x - V.r, y: V.y, n: out.length }); } }
  for (const q of V.all) if (q.left && q.kind === 'tower' && (q.cd -= DT) <= 0) {
    const K = KINDS.tower, i = nearest(S, q.x + 0.5, q.y + 0.5, K.range); q.cd = i < 0 ? 0.4 : K.cd / hard; if (i < 0) continue;
    S.m[i] = Math.max(S.b[i] >= 0 ? T.MIN : 0.01, S.m[i] - 0.5 * defMul[i]); ignite(S, i, F.LIFE); flame(S, q.x + 0.5, q.y - 0.4, i, 'bolt');
  }
  for (let n = V.units.length - 1; n >= 0; n--) if (move(S, V.units[n], hard)) V.units.splice(n, 1);
}

function walls(S) { // tar eats what it presses against
  const V = S.town, { wall, wid, o, m } = S; if (S.tick % 2) return;
  for (let i = 0; i < N; i++) {
    if (!(wall[i] > 0)) continue; let q = 0, by = 0, top = 0;
    for (let e = 0; e < 4; e++) { const j = NB4[i * 4 + e]; if (j < 0 || !o[j] || S.d[j] > 0) continue; const p = Math.min(8, m[j]) * (S.minds[o[j]].tech.caustic ? 1.45 : 1) * (1 + 0.2 * (S.minds[o[j]].mem.blood || 0)); q += p; if (p > top) { top = p; by = o[j]; } }
    if (!q) continue;
    q = Math.min(wall[i], q * F.EAT * DT * 2); wall[i] -= q; const M = S.minds[by]; M.min += q * F.GIVES; M.gain.min += q * F.GIVES;
    const b = wid[i] > 2 ? V.all[wid[i] - 3] : null;
    if (b && !b.touched) { b.touched = true; if (b.kind === 'house' || b.goal) for (let k = 0; k < 3; k++) recruit(S, 'settler'); }
    if (wall[i] > 0.01) continue;
    wall[i] = 0; wid[i] = 0; V.dirty = true;
    if (!b) { if (!V.breach) { V.breach = true; say(S, 'breach', X(i), Y(i)); S.ev.push({ k: 'breach', x: X(i), y: Y(i) }); } continue; }
    if (--b.left) continue;
    V.fallen++; M.min += KINDS[b.kind].gives; S.ev.push({ k: 'razed', kind: b.kind, by, gives: KINDS[b.kind].gives, x: X(i), y: Y(i) });
    if (V.fallen * 2 >= V.count) say(S, 'half', X(i), Y(i));
    if (b.goal) { S.over = { won: true, town: true, chapter: V.n }; return; }
  }
}

function move(S, u, hard) { // true when it is gone
  const V = S.town, K = UNITS[u.kind], i = (u.y | 0) * W + (u.x | 0); u.cd -= DT; u.fire = Math.max(0, (u.fire || 0) - DT);
  if (u.kind === 'settler') { if (V.away[i] < 2 || (u.t = (u.t || 0) + DT) > 90) { V.fled++; return true; } walk(S, u, V.away, K.speed, 1); return false; }
  let press = 0, by = 0; for (let e = -1; e < 8; e++) { const j = e < 0 ? i : NB8[i * 8 + e]; if (j >= 0 && S.o[j]) { press += S.m[j] * (S.minds[S.o[j]].tech.caustic ? 1.45 : 1); by = S.o[j]; } }
  u.hp -= press * 0.09 * DT;
  if (u.hp <= 0) { V.lost++; if (S.o[i]) S.m[i] += 3; S.ev.push({ k: 'soldier', by: by || u.by || 0, x: u.x, y: u.y }); say(S, 'down', u.x, u.y); return true; }
  const aim = nearest(S, u.x, u.y, K.range), sc = V.scent ? V.scent[i] : INF;
  if (aim >= 0) {
    const d = Math.hypot(X(aim) + 0.5 - u.x, Y(aim) + 0.5 - u.y); u.a = Math.atan2(Y(aim) + 0.5 - u.y, X(aim) + 0.5 - u.x);
    if (u.cd <= 0) {
      u.cd = K.cd / Math.sqrt(hard); u.fire = 0.4; say(S, 'lit', u.x, u.y); if (!V.lit) { V.lit = true; S.ev.push({ k: 'lit', x: X(aim), y: Y(aim) }); }
      if (u.kind === 'lobber') V.bombs.push({ x0: u.x, y0: u.y, x1: X(aim) + 0.5, y1: Y(aim) + 0.5, t: 1.1 });
      else { ignite(S, aim, F.LIFE); const j = NB4[aim * 4 + (rnd(S) * 4 | 0)]; if (j >= 0) ignite(S, j, F.LIFE - 1); flame(S, u.x, u.y, aim, 'flame'); }
    }
    if (d < K.range * 0.55) walk(S, u, V.scent, K.speed * 0.8, -1); // they give ground, but slower than a good pull
    return false;
  }
  const far = V.home ? V.home[i] : 0, hunt = V.seen && sc < (u.raid ? 90 : 13) && (u.raid || far < V.r + 7);
  if (hunt) walk(S, u, V.scent, K.speed, 1); else if (far > u.post) { walk(S, u, V.home, K.speed, 1); } else { u.raid = u.raid && V.seen && sc < 90; if (rnd(S) < 0.01) u.a += rnd(S) * 2 - 1; }
  return false;
}
function walk(S, u, f, v, dir) {
  if (!f) return; const i = (u.y | 0) * W + (u.x | 0), stop = solid(S); let best = -1, bf = f[i] * dir;
  for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j < 0 || S.ter[j] === ROCK || stop(j) || f[j] >= INF) continue; if (f[j] * dir < bf) { bf = f[j] * dir; best = j; } }
  if (best < 0) return; const a = Math.atan2(Y(best) + 0.5 - u.y, X(best) + 0.5 - u.x); if (dir > 0) u.a = a;
  const x = u.x + Math.cos(a) * v * DT, y = u.y + Math.sin(a) * v * DT, j = (y | 0) * W + (x | 0);
  if (S.ter[j] !== ROCK && !stop(j)) { u.x = x; u.y = y; } else { u.x += (X(best) + 0.5 - u.x) * 0.2; u.y += (Y(best) + 0.5 - u.y) * 0.2; }
}
// Where a woken piece would strike the town: what stands nearest to it
function target(S, D) {
  let best = -1; for (const q of S.town.all) if (q.left) { const i = (q.y + (q.h >> 1)) * W + q.x + (q.w >> 1); if (D[i] < 45 && (best < 0 || D[i] < D[best])) best = i; }
  return best;
}
const fighters = S => S.town.units.filter(u => u.kind !== 'settler');

Sim.inner.setTown({ step, target, fighters });
Object.assign(root, { CHAPTERS, KINDS, UNITS, FIRE: F, newChapter, ignite, fighters });
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.Town = {}));
