/* Pitchmind simulation. No DOM in here: it runs in the browser and in Node (see test.js).
 *
 * The tar is a mass field on a grid. Every cell has one owner (a "mind") and a depth.
 * Each mind has one nucleus. Any tar that cannot be traced back to its nucleus drifts,
 * and when its loyalty runs out it wakes as a new mind with everything its parent knew.
 */
(function (root) {
'use strict';

const W = 112, H = 72, N = W * H, DT = 0.1, INF = 1e9;
const POOL = 0.7; // cells this close to a pull's middle are its pool
const GROUND = 0, ROCK = 1, BRINE = 2, VENT = 3, LODE = 4;

// Tuning. Masses are per cell, rates are per second.
const T = {
  MIN: 0.25,        // a cell thinner than this dries out
  KEEP: 1,        // pulls never drain a cell below this
  CAP: 10,
  // The three depths the player is taught. Everything that depends on depth turns on one of these two numbers.
  FIRM: 2,          // below this tar is thin and shears tear it; from here it holds, and can smother or cover things
  DEEP: 5,          // from here tar creeps outward unprompted, and a fissure cannot break it
  QUAKE: 4.7,       // what a fissure burns off: anything short of deep
  SCRATCH: 0.4,     // share of a shear's bite that firm tar takes
  FLOW: 4.2,        // share of spare mass a pull moves each second
  DIFFUSE: 0.8,
  DRY: 0.011,       // loss per exposed edge
  BURN: 0.0014,     // metabolism of firm and deep tar, growing with the square of the excess
  BRINE_DRY: 6,     // multiplier on brine
  EAT_ORG: 0.45, EAT_ORE: 0.13, EAT_VENT: 0.13,
  ORE: 92,          // mineral in one ore cell: how long a deposit lasts. EAT_ORE is how fast it pays
  EAT_LODE: 0.07,   // lodes are slower than ore but never run out
  BLOOM: 0.008,     // regrowth per flora cell, with the Bloom adaptation
  NUCLEUS_GROW: 2.4, HEART_GROW: 1.6,
  BITE: 0.2,        // combat damage per unit of depth
  RECALL: 1.6,      // you do this much more to pieces that used to be you
  MAX_MINDS: 8,
  WISP: 4,          // severed pieces smaller than this dry up instead of waking
  GOAL: 0.4,
  STRAIN: 2,        // mineral to turn one cell of tar into a strain
  TURN: 4,          // cells a pull turns each second
  SPARE: 60,        // strains never spend your last mineral, so that there is some for an organ
  GNAW: 2.5,        // seconds for one acid cell to eat one cell of rock
  RAID: 40,         // seconds a severed piece of Quick still answers to you
  EVOLVE: 1500,     // mineral for your one evolution
  CRUMBLE: 120,     // seconds a Crust cell stands, on average, with no Crust pull to tend it
  EVOLVE_AT: 300, STRAIN_AT: 240, SENT: 90,   // seconds into a game before anyone can
  RIPE: 300,        // cells you must have turned into a strain before you can evolve it
  BANE: 45,         // seconds blighted ground stays poisonous
  FEED: 0.08,       // tar a young piece of yours sends you for each cell it holds
};

// rival = how fast rivals eat and grow. stoke = what they burn heat on: 0 nothing, 1 defence, 2 everything.
const DIFF = {
  calm:      { label: 'Calm',      grace: 20, quake: 85, spawn: 48, rival: 0.7, truce: 210, stoke: 0 },
  standard:  { label: 'Standard',  grace: 14, quake: 60, spawn: 34, rival: 0.85, truce: 140, stoke: 1 },
  fractious: { label: 'Fractious', grace: 9,  quake: 46, spawn: 28, rival: 0.92, truce: 120, stoke: 2 },
};

const FACILITIES = {
  digester: { name: 'Digester', min: 25, heat: 0,  time: 6,  r: 5, does: 'Tar within 5 cells eats deposits 2.5 times faster.' },
  heart:    { name: 'Heart',    min: 30, heat: 10, time: 8,  r: 6, does: 'Grows new tar, and pumps it 60% faster within 6 cells.' },
  spire:    { name: 'Spire',    min: 40, heat: 15, time: 9,  r: 7, does: 'Spits acid at shears within 7 cells. Must be stoked to hit rivals.' },
  carapace: { name: 'Carapace', min: 40, heat: 15, time: 9,  r: 5, does: 'Tar within 5 cells takes half damage from everything.' },
  ganglion: { name: 'Ganglion', min: 50, heat: 25, time: 12, r: 3, does: 'Adds a pull and allows adaptations. A severed piece holding one stays loyal 20 s longer.' },
};

// Any grown organ can be stoked: it burns heat (per second, only while it has work) and does more.
const STOKE = {
  nucleus:  { burn: 1.0, does: 'All your tar flows 40% faster toward pulls.' },
  digester: { burn: 0.5, does: 'Eats 4 times faster instead of 2.5.' },
  heart:    { burn: 0.6, does: 'Grows tar two and a half times as fast.' },
  spire:    { burn: 0.9, does: 'Also spits at rival tar, reaching 8 cells.' },
  carapace: { burn: 0.5, does: 'Tar nearby takes a quarter of the damage instead of half.' },
  ganglion: { burn: 0.8, does: 'Your severed pieces lose their loyalty half as fast, wherever they are.' },
};

const TECH = {
  peristalsis: { name: 'Peristalsis',   min: 45, heat: 25, time: 18, does: 'Tar flows 50% faster toward your pulls.' },
  film:        { name: 'Surface film',  min: 45, heat: 25, time: 18, does: 'Exposed edges dry 60% slower, and brine no longer hurts.' },
  caustic:     { name: 'Caustic front', min: 55, heat: 40, time: 20, does: 'Your tar does 45% more damage to rivals and shears.' },
  basalt:      { name: 'Basalt blood',  min: 55, heat: 40, time: 20, does: 'You take 25% less damage, and fissures burn off a third as much.' },
  bloom:       { name: 'Bloom',         min: 50, heat: 30, time: 20, does: 'Coral you have eaten keeps regrowing under your tar.' },
  lithic:      { name: 'Lithic gut',    min: 50, heat: 30, time: 20, does: 'Ore and lodes give 60% more mineral.' },
  choir:       { name: 'Choir',         min: 80, heat: 60, time: 28, does: 'Severed pieces stay loyal 10 s longer. Adds a pull.' },
  roots:       { name: 'Deep roots',    min: 80, heat: 60, time: 28, does: 'Pieces up to 4 cells apart still count as joined.' },
};
// Growing one of a pair turns the other down. Only a rival that knows it can teach it to you.
const PAIRS = [['peristalsis', 'film'], ['caustic', 'basalt'], ['bloom', 'lithic'], ['choir', 'roots']];
const OTHER = {}; for (const [a, b] of PAIRS) { OTHER[a] = b; OTHER[b] = a; }
const CONTRARY = 75; // seconds a woken piece needs to grow something you turned down

const HUSK = {
  strip:  { name: 'Strip it',     gives: '90 mineral' },
  burn:   { name: 'Burn it',      gives: '70 heat' },
  listen: { name: 'Listen to it', gives: 'One more pull, for good' },
};

// A mind cannot change itself. Only what has lived apart from it can, so these are earned by woken pieces
// from what they actually do, and become yours when you take the piece back. Up to three of each.
const MEMORY = {
  feast: { name: 'Appetite',  need: 130, deed: 'eats 130 worth of coral and ore', does: 'You eat 30% faster.' },
  far:   { name: 'Wandering', need: 180, deed: 'spreads over 180 more cells',     does: 'Your tar flows 20% faster.' },
  blood: { name: 'Cruelty',   need: 110, deed: 'burns away 110 of others’ tar',   does: 'You do 20% more damage.' },
  hunt:  { name: 'Stalking',  need: 2,   deed: 'eats 2 shears',                   does: 'Shears bite you 30% less.' },
  scar:  { name: 'Grief',     need: 15,  deed: 'loses over half of itself and lives 15 s', does: 'Your severed pieces stay loyal 6 s longer.' },
  ember: { name: 'Ember',     need: 60,  deed: 'loses 60 tar to fire and lives',  does: 'Fire burns you 30% less.', town: true },
  crown: { name: 'Dominion',  need: 1,   deed: 'takes another mind',              does: 'You have one more pull.' },
};
// A throw carries tar over whatever is in the way and drops it round another mind's nucleus. It lands cut off from you.
const THROW = { from: 480, min: 1000, more: 500, air: 7, rest: 60, need: 400, share: 0.25, most: 250, r: 3.6, leave: 0.6 };
const HOME = { min: 40, heat: 30 }; // paid for each memory brought home
// What tar can be turned into, for mineral. S.s holds one per cell: 0 is plain. Each does something no other tar can, and gives something up.
// reach = how far from the pull it turns tar
const STRAINS = [
  { id: 'plain', name: 'Plain', does: 'Tar as it is.' },
  { id: 'crust', name: 'Crust', does: 'Sets into a wall that rivals must chew through and that never dries, but it barely flows or bites. Acid eats it, and it crumbles in about two minutes once its pull is gone.', bite: 0.3, flow: 0.01, def: 0.12, reach: 5 },
  { id: 'acid',  name: 'Acid',  does: 'Eats rock and Crust: a pull across a ridge dissolves a passage. Feeds on tar it burns, but slowly dries up.', bite: 1.25, flow: 1, def: 1, feeds: 0.5, edge: 3, dry: 0.004, reach: 9 },
  { id: 'quick', name: 'Quick', does: 'Flows faster, and a piece you cut loose still follows your pulls for 40 s. Then it wakes as a rival.', bite: 0.85, flow: 1.6, def: 1, reach: 9 },
];
STRAINS[0].bite = STRAINS[0].flow = STRAINS[0].def = 1;
const CRUST = 1, ACID = 2, QUICK = 3;
// Once in a game a mind can evolve one strain it has grown enough of. The other five forms are then closed to it.
const FORMS = {
  reef:    { strain: CRUST, name: 'Reef',    does: 'Your walls grow coral, on themselves and on the ground beside them.', foe: 'Its walls grow coral, so starving it will not work.' },
  bastion: { strain: CRUST, name: 'Bastion', does: 'A piece that is mostly Crust stays yours when it is cut off, and never wakes.', foe: 'Cutting its walls off will not wake them.' },
  sapper:  { strain: ACID,  name: 'Sapper',  does: 'Your Acid digests rival organs it takes, for three times their price in mineral, and 25 heat each.', foe: 'Its Acid digests organs, so guard yours.' },
  blight:  { strain: ACID,  name: 'Blight',  does: 'Ground your Acid dies on poisons every other mind’s tar for 45 s.', foe: 'Do not stand where its Acid died.' },
  pack:    { strain: QUICK, name: 'Pack',    does: 'Raiders last two and a half times as long, and feed on the tar they burn.', foe: 'Its raiders last longer and feed on you. Keep deep tar at home.' },
  mimic:   { strain: QUICK, name: 'Mimic',   does: 'Raiders slip through rival tar unharmed, until they are 4 cells from a nucleus.', foe: 'Its raiders slip through your lines, so guard the nucleus itself.' },
};
const ALONE = 2; // adaptations a mind can think of by itself; each memory allows one more
const YOUNG = 120; // seconds a woken piece leaves its kin alone and goes for their enemies, unless it woke vengeful

const TEMPERS = {
  hungry:   { name: 'Hungry',   does: 'races you to every deposit', aggr: 1.35 },
  vengeful: { name: 'Vengeful', does: 'drives at your nucleus', aggr: 0.75 },
  cunning:  { name: 'Cunning',  does: 'cuts your thinnest links', aggr: 0.9 },
  patient:  { name: 'Patient',  does: 'builds first, strikes late', aggr: 1.7 },
};

const DX4 = [1, -1, 0, 0], DY4 = [0, 0, 1, -1];
const DX8 = [1, -1, 0, 0, 1, 1, -1, -1], DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
const X = i => i % W, Y = i => (i / W) | 0;
const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

// Neighbour tables (-1 = off the map)
const NB4 = new Int32Array(N * 4), NB8 = new Int32Array(N * 8);
for (let i = 0; i < N; i++) for (let k = 0; k < 8; k++) {
  const x = X(i) + DX8[k], y = Y(i) + DY8[k], j = inside(x, y) ? y * W + x : -1;
  NB8[i * 8 + k] = j; if (k < 4) NB4[i * 4 + k] = j;
}

/* ---------- random ---------- */
function rnd(S) {
  S.r = (S.r + 0x6D2B79F5) | 0;
  let t = Math.imul(S.r ^ (S.r >>> 15), 1 | S.r);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (S, n) => Math.floor(rnd(S) * n);
const pick = (S, a) => a[rint(S, a.length)];

function noiseField(S, scale, oct) {
  const out = new Float32Array(N);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const gw = Math.ceil(W / scale) + 2, gh = Math.ceil(H / scale) + 2;
    const g = new Float32Array(gw * gh).map(() => rnd(S));
    for (let i = 0; i < N; i++) {
      const fx = X(i) / scale, fy = Y(i) / scale, x = fx | 0, y = fy | 0;
      let u = fx - x, v = fy - y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      out[i] += amp * ((g[y * gw + x] * (1 - u) + g[y * gw + x + 1] * u) * (1 - v) +
                       (g[(y + 1) * gw + x] * (1 - u) + g[(y + 1) * gw + x + 1] * u) * v);
    }
    tot += amp; amp *= 0.5; scale /= 2;
  }
  for (let i = 0; i < N; i++) out[i] /= tot;
  return out;
}

/* ---------- distance fields ---------- */
const heapI = new Int32Array(N * 9), heapC = new Float32Array(N * 9);
let hn = 0;
function push(i, c) {
  let k = hn++;
  while (k > 0) { const p = (k - 1) >> 1; if (heapC[p] <= c) break; heapC[k] = heapC[p]; heapI[k] = heapI[p]; k = p; }
  heapC[k] = c; heapI[k] = i;
}
function pop() {
  const top = heapI[0], c = heapC[--hn], i = heapI[hn];
  let k = 0;
  for (;;) {
    let a = 2 * k + 1; if (a >= hn) break;
    if (a + 1 < hn && heapC[a + 1] < heapC[a]) a++;
    if (heapC[a] >= c) break;
    heapC[k] = heapC[a]; heapI[k] = heapI[a]; k = a;
  }
  heapC[k] = c; heapI[k] = i;
  return top;
}
const soft = i => X(i) > 1 && Y(i) > 1 && X(i) < W - 2 && Y(i) < H - 2; // the rim of the map is never eaten
// sources: [[cell, startCost], ...]
// solid(i) = extra cells that cannot be crossed. Without it a wall can be, at a price: tar eats its way through.
function distField(S, sources, brineCost, limit, solid) {
  const wall = !solid && S.wall, melt = S.melt; // melt = this pull is Acid, and rock only slows it
  const f = new Float32Array(N).fill(INF), done = new Uint8Array(N);
  hn = 0;
  for (const [i, c] of sources) if ((S.ter[i] !== ROCK || melt) && c < f[i]) { f[i] = c; push(i, c); }
  while (hn) {
    const i = pop(); if (done[i]) continue; done[i] = 1;
    if (limit && f[i] > limit) break;
    for (let k = 0; k < 8; k++) {
      const j = NB8[i * 8 + k]; if (j < 0 || done[j] || (S.ter[j] === ROCK && !(melt && soft(j))) || (solid && solid(j))) continue;
      if (k > 3) { // no squeezing diagonally between rocks
        if (S.ter[Y(i) * W + X(j)] === ROCK || S.ter[Y(j) * W + X(i)] === ROCK) continue;
      }
      const c = f[i] + (k < 4 ? 1 : 1.414) * (S.ter[j] === BRINE ? brineCost : 1) + (melt && S.ter[j] === ROCK ? 5 : 0) + (wall && wall[j] > 0 ? 6 : 0);
      if (c < f[j]) { f[j] = c; push(j, c); }
    }
  }
  return f;
}

/* ---------- world ---------- */
function newGame(seed, diff) {
  for (let tries = 0; tries < 60; tries++) {
    const S = tryGame((seed + tries * 7919) | 0, diff || 'standard');
    if (S) { S.seed = seed; scent = null; return S; }
  }
  throw new Error('No playable map for seed ' + seed);
}

function tryGame(seed, diff) {
  const S = {
    seed, r: seed | 0, diff, t: 0, tick: 0,
    ter: new Uint8Array(N), org: new Float32Array(N), org0: null, ore: new Float32Array(N), hot: new Float32Array(N),
    m: new Float32Array(N), o: new Uint8Array(N), d: new Float32Array(N), b: new Int32Array(N).fill(-1), s: new Uint8Array(N), raid: new Uint8Array(N), bane: new Float32Array(N), baneBy: new Uint8Array(N), gnawed: {},
    buildings: [], nextB: 1, minds: [null], fauna: [], nests: [], quakes: [], shots: [], pieces: [], roots: [], husks: [], offers: [],
    ev: [], over: null, land: 0, quakeIn: DIFF[diff].quake * 1.25, woken: 0,
  };
  for (let k = 1; k <= T.MAX_MINDS; k++) S.minds.push(null);
  const a = { x: 17, y: 20 + rint(S, 32) }, b = { x: W - 18, y: 20 + rint(S, 32) };
  const near = (i, p) => Math.hypot(X(i) - p.x, Y(i) - p.y);

  const ridge = noiseField(S, 17, 3), wet = noiseField(S, 15, 2), grove = noiseField(S, 9, 2);
  for (let i = 0; i < N; i++) {
    const edge = Math.min(X(i), Y(i), W - 1 - X(i), H - 1 - Y(i));
    const home = Math.min(near(i, a), near(i, b));
    const v = Math.abs(ridge[i] - 0.5) * 2;
    if (edge < 1 + ridge[i] * 3) S.ter[i] = ROCK;
    else if (home > 9 && (v < 0.075 || ridge[i] > 0.7)) S.ter[i] = ROCK;
    else if (home > 11 && wet[i] < 0.34) S.ter[i] = BRINE;
  }
  // gates through the ridges, so the map stays connected but keeps its chokepoints
  for (let g = 0; g < 26; g++) {
    const cx = 8 + rint(S, W - 16), cy = 8 + rint(S, H - 16), r = 2 + rnd(S) * 1.6;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++)
      if (x * x + y * y < r * r && S.ter[(cy + y) * W + cx + x] === ROCK) S.ter[(cy + y) * W + cx + x] = GROUND;
  }
  // everything must be reachable from the player's landing site
  const reach = distField(S, [[a.y * W + a.x, 0]], 1);
  if (reach[b.y * W + b.x] >= INF) return null;
  for (let i = 0; i < N; i++) if (S.ter[i] !== ROCK) { if (reach[i] >= INF) S.ter[i] = ROCK; else S.land++; }
  if (S.land < N * 0.55) return null;

  for (let i = 0; i < N; i++)
    if (S.ter[i] === GROUND && grove[i] > 0.53) S.org[i] = 2.5 + (grove[i] - 0.53) * 18;

  const blob = (cx, cy, r, fn) => {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) <= r + rnd(S) * 0.6 - 0.3) {
      const px = Math.round(cx) + x, py = Math.round(cy) + y;
      if (inside(px, py) && S.ter[py * W + px] === GROUND) fn(py * W + px);
    }
  };
  const oreAt = (x, y, r) => blob(x, y, r, i => { S.ore[i] = T.ORE; S.org[i] = 0; });
  const ventAt = (x, y) => blob(x, y, 1, i => { if (!S.ore[i]) { S.ter[i] = VENT; S.org[i] = 0; } });
  for (const p of [a, b]) {           // each landing site gets the same nearby deposits
    const s = p === a ? 1 : -1, u = rnd(S) < 0.5 ? 1 : -1;
    oreAt(p.x + s * 5, p.y - u * 7, 1.9); ventAt(p.x + s * 9, p.y + u * 6);
    blob(p.x + s * 8, p.y - u, 2.6, i => { if (!S.ore[i]) S.org[i] = 9; });
  }
  // lodes and husks go first, in the open middle, spaced out so that no one starts with one
  const rare = [];
  for (let g = 0; g < 1500 && rare.length < 7; g++) {
    const x = 26 + rint(S, W - 52), y = 7 + rint(S, H - 14), i = y * W + x;
    if (S.ter[i] !== GROUND || near(i, a) < 20 || near(i, b) < 20 || rare.some(q => near(q, { x, y }) < 13)) continue;
    rare.push(i);
    if (rare.length % 2) { S.ter[i] = LODE; S.org[i] = 0; blob(x, y, 1.4, j => { S.ter[j] = LODE; S.org[j] = 0; }); }
    else { S.husks.push({ i, x, y, by: 0 }); S.org[i] = 0; }
  }
  for (let n = 0, g = 0; n < 20 && g < 900; g++) {
    const x = 5 + rint(S, W - 10), y = 5 + rint(S, H - 10), i = y * W + x;
    if (S.ter[i] !== GROUND || near(i, a) < 14 || near(i, b) < 14 || S.husks.some(h => near(h.i, { x, y }) < 4)) continue;
    if (n % 3 < 2) oreAt(x, y, 1.4 + rnd(S)); else ventAt(x, y);
    n++;
  }
  for (let g = 0; g < 800 && S.nests.length < 5; g++) {
    const x = 8 + rint(S, W - 16), y = 6 + rint(S, H - 12), i = y * W + x;
    if (S.ter[i] !== GROUND || S.ore[i] || S.husks.some(h => near(h.i, { x, y }) < 5) || near(i, a) < 24 || near(i, b) < 24) continue;
    if (S.nests.some(n => near(n.i, { x, y }) < 18)) continue;
    S.nests.push({ i, x, y, cd: DIFF[diff].spawn * (0.9 + rnd(S) * 0.6) });
    S.org[i] = 0;
  }
  addMind(S, 1, 'You', null); addMind(S, 2, nameFor(S), pick(S, ['hungry', 'patient']));
  S.minds[2].first = true;
  for (const [k, p] of [[1, a], [2, b]]) {
    for (let i = 0; i < N; i++) if (near(i, p) < 4.3 && S.ter[i] !== ROCK) { S.o[i] = k; S.m[i] = 3.4; S.org[i] = 0; }
    placeNucleus(S, k, p.y * W + p.x);
  }
  S.minds[2].ai = true; S.org0 = S.org.slice();
  aura(S); connect(S);
  return S;
}

// The tutorial's planet: one chamber, a narrow gap, and a coral grove beyond it. Nobody else is here.
const LESSON = { nuc: [37, 36], coral: [47, 31], ore: [46, 42], vent: [37, 44], gap: [59, 36], far: [68, 36], grove: [81, 36] };
function newLesson() {
  const S = tryGame(5, 'calm') || newGame(5, 'calm'); S.seed = 5; S.lesson = true; scent = null;
  for (const f of ['ter', 'org', 'ore', 'hot', 'm', 'o', 'd', 's', 'raid', 'bane']) S[f].fill(0);
  S.b.fill(-1); S.ter.fill(ROCK); S.land = 0; S.quakeIn = 1e9; S.grace = 25;
  for (const f of ['buildings', 'nests', 'husks', 'fauna']) S[f] = [];
  S.minds[2] = null;
  const L = LESSON, oval = ([cx, cy], rx, ry, fn) => { for (let i = 0; i < N; i++) if (((X(i) - cx) / rx) ** 2 + ((Y(i) - cy) / ry) ** 2 <= 1) fn(i); };
  oval([44, 36], 13.5, 11, i => { S.ter[i] = GROUND; }); oval(L.far, 6.5, 6, i => { S.ter[i] = GROUND; }); oval(L.grove, 8.5, 8, i => { S.ter[i] = GROUND; });
  for (let y = 35; y <= 37; y++) for (let x = 55; x <= 63; x++) if (y === 36 || x < 58 || x > 60) S.ter[y * W + x] = GROUND; // one cell wide at its narrowest, so that it beads
  oval(L.coral, 3.2, 3.2, i => { S.org[i] = 9; }); oval(L.ore, 2.4, 2.4, i => { S.ore[i] = T.ORE; }); oval(L.vent, 1.6, 1.6, i => { S.ter[i] = VENT; });
  oval(L.nuc, 4.3, 4.3, i => { S.o[i] = 1; S.m[i] = 3.4; });
  placeNucleus(S, 1, L.nuc[1] * W + L.nuc[0]); regrow(S);
  for (let i = 0; i < N; i++) if (S.ter[i] !== ROCK) S.land++;
  aura(S); connect(S); return S;
}
function regrow(S) { // coral in the grove
  const [cx, cy] = LESSON.grove; for (let i = 0; i < N; i++) if (S.ter[i] === GROUND && Math.hypot(X(i) - cx, Y(i) - cy) < 6.5) S.org[i] = Math.max(S.org[i], 9);
  S.org0 = S.org.slice();
}

function addMind(S, k, name, temper) {
  return S.minds[k] = { id: k, name, temper, alive: true, ai: false, min: 40, heat: 10, tech: {}, research: null,
    pulls: [], nuc: -1, think: rnd(S) * 2, cells: 0, mass: 0, loose: 0, listen: 0, cold: false, line: k, mem: {}, own: {}, deeds: {}, peak: 0, start: 0, rate: { mass: 0, min: 0, heat: 0 }, gain: { mass: 0, min: 0, heat: 0 }, fed: 0, close: false, parent: 0 };
}
function nameFor(S) {
  const a = ['Ve', 'Osh', 'Mor', 'Ith', 'Kur', 'Ras', 'Eln', 'Dro', 'Umb', 'Qua', 'Sil', 'Yth', 'Gol', 'Nae'];
  const b = ['sh', 'mir', 'ul', 'ex', 'oon', 'ath', 'ik', 'orra', 'em', 'une', 'ag', 'iss'];
  for (;;) { const n = pick(S, a) + pick(S, b); if (!S.minds.some(m => m && m.name === n)) return n; }
}
function placeNucleus(S, k, i) {
  const old = S.b[i]; if (old >= 0) removeBuilding(S, old);
  const b = { id: S.nextB++, type: 'nucleus', i, x: X(i), y: Y(i), owner: k, prog: 1, hp: 60, cd: 0 };
  S.buildings.push(b); S.b[i] = b.id; S.minds[k].nuc = b.id; S.m[i] = Math.max(S.m[i], 5); if (S.s) S.s[i] = 0;
}
const getB = (S, id) => S.buildings.find(b => b.id === id);
function removeBuilding(S, id) {
  const n = S.buildings.findIndex(b => b.id === id); if (n < 0) return;
  S.b[S.buildings[n].i] = -1; S.buildings.splice(n, 1);
}

/* ---------- commands (used by the player and by rival minds) ---------- */
const count = (S, k, type) => S.buildings.reduce((n, b) => n + (b.owner === k && b.type === type && b.prog >= 1 && !(S.d[b.i] > 0)), 0);
const maxPulls = (S, k) => Math.min(8, 2 + (S.minds[k].mem.crown || 0) + count(S, k, 'ganglion') + (S.minds[k].tech.choir ? 1 : 0) + (S.minds[k].listen || 0));

function makePull(S, k, x, y, strain) {
  const M = S.minds[k]; x |= 0; y |= 0;
  if (!inside(x, y) || (S.ter[y * W + x] === ROCK && !(strain === ACID && soft(y * W + x)))) return { err: strain === ACID ? 'Not even Acid eats the rim of the map.' : 'Tar cannot climb rock. Acid can eat through it.' };
  const src = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
    if (dx * dx + dy * dy <= 5 && inside(x + dx, y + dy)) src.push([(y + dy) * W + x + dx, Math.hypot(dx, dy) * 0.3]); // the pool slopes gently to its middle
  S.melt = strain === ACID; const p = { x, y, t: S.t, fill: 0, strain: strain || 0, f: distField(S, src, M.tech.film ? 1 : 2.2) }; delete S.melt;
  const nuc = getB(S, M.nuc); p.ref = Math.min(200, Math.max(6, nuc ? p.f[nuc.i] : 6)); // how far the nucleus is from it
  return p;
}
// Which pull a new one would move: none while there is one to spare, else a full one, else the oldest.
function nextMove(S, k) {
  const P = S.minds[k].pulls; if (P.length < maxPulls(S, k)) return -1;
  return Math.max(0, P.findIndex(p => p.fill > 0.85));
}
// strain = what the tar around the pull turns into: nothing, unless it is asked for
function setPull(S, k, x, y, strain) {
  const p = makePull(S, k, x, y, strain); if (p.err) return p;
  const P = S.minds[k].pulls, n = nextMove(S, k);
  if (n >= 0) p.n = P.splice(n, 1)[0].n; else { p.n = 1; while (P.some(q => q.n === p.n)) p.n++; }
  P.push(p);
  while (P.length > maxPulls(S, k)) P.shift();
  return { ok: true, moved: n >= 0 ? p.n : 0 };
}
function movePull(S, k, n, x, y) {
  const P = S.minds[k].pulls, p = makePull(S, k, x, y, P[n] && P[n].strain); if (p.err || !P[n]) return p;
  p.n = P[n].n; P[n] = p; return { ok: true };
}
function setStrain(S, k, n, strain) {
  const P = S.minds[k].pulls, was = P[n]; if (!was || !STRAINS[strain]) return { err: 'No such pull.' };
  const p = makePull(S, k, was.x, was.y, strain); if (p.err) return p; P[n] = Object.assign(p, { n: was.n, t: was.t, fill: was.fill, urgent: was.urgent }); return { ok: true };
}
function clearPull(S, k, n) { S.minds[k].pulls.splice(n, 1); }
// The way tar takes from the nucleus to a pull, for drawing.
function route(S, k, p) {
  const nuc = getB(S, S.minds[k].nuc), out = []; if (!nuc) return out;
  for (let i = nuc.i, g = 0; g < 400; g++) {
    out.push(i); if (p.f[i] <= 0 || p.f[i] >= INF) break;
    let b = -1; for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j >= 0 && p.f[j] < p.f[b < 0 ? i : b]) b = j; }
    if (b < 0) break; i = b;
  }
  return out;
}

// each further facility of a kind costs 30% more
function cost(S, k, type) {
  const F = FACILITIES[type], n = S.buildings.reduce((c, b) => c + (b.owner === k && b.type === type), 0);
  return { min: Math.round(F.min * (1 + 0.3 * n)), heat: Math.round(F.heat * (1 + 0.3 * n)) };
}
function canPlace(S, k, type, i) {
  const F = cost(S, k, type), M = S.minds[k];
  if (i < 0 || S.o[i] !== k) return 'Facilities grow only in your own tar.';
  if (S.d[i] > 0) return 'This piece is severed and cannot hear you.';
  for (const b of S.buildings) if (Math.hypot(b.x - X(i), b.y - Y(i)) < 2) return 'Too close to another facility.';
  if (M.min < F.min) return `Needs ${F.min} mineral. You have ${Math.floor(M.min)}.`;
  if (M.heat < F.heat) return `Needs ${F.heat} heat. You have ${Math.floor(M.heat)}.`;
  return null;
}
function build(S, k, type, i) {
  const err = canPlace(S, k, type, i); if (err) return { err };
  const F = cost(S, k, type), M = S.minds[k];
  M.min -= F.min; M.heat -= F.heat;
  const b = { id: S.nextB++, type, i, x: X(i), y: Y(i), owner: k, prog: 0, cd: 0, paid: F.min };
  S.buildings.push(b); S.b[i] = b.id; S.m[i] = Math.max(S.m[i], 2);
  return { ok: true };
}
function stoke(S, k, id, on) {
  const b = getB(S, id); if (!b || b.owner !== k || b.prog < 1) return { err: 'It has to finish growing first.' };
  if (S.d[b.i] > 0) return { err: 'This piece is severed and cannot hear you.' };
  b.stoke = on == null ? !b.stoke : on; return { ok: true, on: b.stoke };
}
const refund = b => Math.round((b.paid || FACILITIES[b.type].min) * 0.5);
function dissolve(S, k, id) {
  const b = getB(S, id); if (!b || b.owner !== k || b.type === 'nucleus' || S.d[b.i] > 0) return { err: 'You cannot dissolve that.' };
  const got = refund(b); S.minds[k].min += got; removeBuilding(S, id); aura(S); return { ok: true, got };
}
function useHusk(S, k, what) { // the first husk waiting on this mind's answer
  const n = S.offers.findIndex(q => q.k === k); if (n < 0) return { err: 'Nothing to decide.' };
  const M = S.minds[k]; S.offers.splice(n, 1);
  if (what === 'strip') M.min += 90; else if (what === 'burn') M.heat += 70; else M.listen = (M.listen || 0) + 1;
  return { ok: true };
}
const thoughts = M => ALONE + Object.values(M.mem).reduce((a, b) => a + b, 0);
function canResearch(S, k, id) {
  const M = S.minds[k], A = TECH[id];
  if (M.tech[id]) return 'Known';
  if (M.tech[OTHER[id]] || (M.research && M.research.id === OTHER[id])) return 'Turned down';
  if (M.research) return M.research.id === id ? 'Growing' : 'Already adapting';
  if (!count(S, k, 'ganglion')) return 'Needs a ganglion';
  if ((M.grown || 0) >= thoughts(M)) return 'Needs a memory';
  if (M.min < A.min || M.heat < A.heat) return 'Too costly';
  return null;
}
function research(S, k, id) {
  const err = canResearch(S, k, id); if (err) return { err };
  const M = S.minds[k]; M.min -= TECH[id].min; M.heat -= TECH[id].heat;
  M.research = { id, t: 0 }; M.grown = (M.grown || 0) + 1; return { ok: true };
}
// 4-connected line, so nothing slips through diagonally
function line(x0, y0, x1, y1) {
  const out = [[x0, y0]], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
  let ix = 0, iy = 0;
  while (ix < dx || iy < dy) {
    if ((1 + 2 * ix) * dy < (1 + 2 * iy) * dx) { x0 += sx; ix++; } else { y0 += sy; iy++; }
    out.push([x0, y0]);
  }
  return out;
}
function cut(S, k, x0, y0, x1, y1) {
  let n = 0;
  for (const [x, y] of line(x0 | 0, y0 | 0, x1 | 0, y1 | 0)) {
    if (!inside(x, y)) continue;
    const i = y * W + x, b = S.b[i] >= 0 && getB(S, S.b[i]);
    if (S.o[i] !== k || S.d[i] > 0 || (b && b.type === 'nucleus')) continue;
    kill(S, i); S.hot[i] = Math.max(S.hot[i], 1.5); n++;
  }
  return n;
}
// A pull into a piece you have just cut off would drag you straight back into it, so those let go.
function letGo(S, k) {
  connect(S); const M = S.minds[k], was = M.pulls.length;
  M.pulls = M.pulls.filter(p => S.raid[p.y * W + p.x] || !reaches(S, k, p));
  if (M.loose) { S.apart = S.apart || new Uint8Array(N); for (let i = 0; i < N; i++) if (S.o[i] === k && S.d[i] > 0) S.apart[i] = 1; }
  return was - M.pulls.length;
}
const reaches = (S, k, p) => route(S, k, p).some(i => S.o[i] === k && S.d[i] > 0 && !S.raid[i]);
// Is this pull on a severed piece? One that only lands beside it, or passes it, does not count.
const fetches = (S, k, p) => { const i = p.y * W + p.x; return S.o[i] === k && S.d[i] > 0 && !S.raid[i]; };
// Where a hand means to pull: a click right beside a severed piece, or on the count over it, is a pull onto the piece.
function grip(S, k, x, y) {
  let best = null, d = 1.5; const over = S.pieces.some(p => p.owner === k && Math.hypot(p.x - x, p.y - y) < 2.5) ? 9 : d;
  for (let v = (y | 0) - 9; v <= (y | 0) + 9; v++) for (let u = (x | 0) - 9; u <= (x | 0) + 9; u++) if (inside(u, v)) {
    const i = v * W + u; if (S.o[i] !== k || !(S.d[i] > 0)) continue; const e = Math.hypot(u + 0.5 - x, v + 0.5 - y); if (e < (best ? d : over)) { d = e; best = { x: u, y: v }; }
  }
  return best || { x, y };
}
// A cut you made stays open until you pull onto the piece: these are the cells your tar will not creep into meanwhile.
const shut = new Uint8Array(N); // the mind it is shut to, plus 100 beside raiders, who may cross it themselves
const home = (S, j, k) => { for (let e = 0; e < 8; e++) { const q = NB8[j * 8 + e]; if (q >= 0 && S.o[q] === k && !(S.d[q] > 0)) return true; } return false; }; // raiders just let go do not drift straight back
function keepOpen(S) {
  shut.fill(0); if (!S.apart) return;
  for (const M of S.minds) if (M && M.loose && M.pulls.some(p => fetches(S, M.id, p))) for (let i = 0; i < N; i++) if (S.o[i] === M.id) S.apart[i] = 0;
  let any = false;
  for (let i = 0; i < N; i++) if (S.apart[i]) {
    if (!S.o[i] || !(S.d[i] > 0)) { S.apart[i] = 0; continue; }
    any = true; for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j >= 0 && !(S.raid[i] && shut[j])) shut[j] = S.o[i] + (S.raid[i] ? 100 : 0); }
  }
  if (!any) S.apart = null;
}
const blight = (S, i, k) => { S.bane[i] = T.BANE; S.baneBy[i] = k; S.baned = true; };
function kill(S, i) {
  if (S.s[i] === ACID && S.o[i] && S.minds[S.o[i]].form === 'blight') blight(S, i, S.o[i]);
  S.o[i] = 0; S.m[i] = 0; S.d[i] = 0; S.s[i] = 0; S.raid[i] = 0;
  if (S.b[i] >= 0) removeBuilding(S, S.b[i]);
}

/* ---------- throwing ---------- */
const throwCost = (S, k) => THROW.min + THROW.more * (S.minds[k].threw || 0);
const byNuc = (S, id) => S.minds.find(M => M && M.alive && M.nuc === id); // a lost player goes on under another number, so throws follow nuclei
function canThrow(S, k, to) { // without `to`: could it throw at anybody?
  const M = S.minds[k], E = to && S.minds[to], c = throwCost(S, k), wait = Math.ceil((M.rested || 0) - S.t);
  if (S.town || S.lesson) return 'There is nobody to throw at here.';
  if (S.t < THROW.from) return `You can throw from minute ${THROW.from / 60}.`;
  if ((S.throws || []).some(q => q.from === M.nuc)) return 'A throw is already in the air.';
  if (wait > 0) return `You can throw again in ${wait} s.`;
  if (M.min < c) return `Needs ${c.toLocaleString('en-US')} mineral. You have ${Math.floor(M.min).toLocaleString('en-US')}.`;
  if (M.mass < THROW.need) return `Needs ${THROW.need} tar. You have ${Math.floor(M.mass)}.`;
  if (to == null) return null;
  if (!E || !E.alive || to === k) return 'Pick the nucleus of another mind.';
  if ((k === 1 && E.close) || (to === 1 && M.close)) return `${E.name} is still on your side. Wait until it turns.`;
  return null;
}
function throwTar(S, k, to) {
  const err = canThrow(S, k, to); if (err) return { err };
  const M = S.minds[k], b = getB(S, S.minds[to].nuc), cost = throwCost(S, k); M.min -= cost; M.threw = (M.threw || 0) + 1; M.rested = S.t + THROW.air + THROW.rest;
  (S.throws = S.throws || []).push({ from: M.nuc, at: b.id, x: b.x, y: b.y, in: THROW.air, cost });
  S.ev.push({ k: 'thrown', by: k, name: M.name, to, x: b.x, y: b.y }); return { ok: true };
}
function throwsStep(S) {
  if (S.town || S.lesson || S.t < THROW.from) return;
  for (let n = (S.throws || []).length - 1; n >= 0; n--) {
    const q = S.throws[n], M = byNuc(S, q.from), E = byNuc(S, q.at); q.in -= DT;
    if (M && !E) { M.min += q.cost; M.threw--; } // whoever it was meant for is gone, so it costs nothing
    if (!M || !E) { S.throws.splice(n, 1); continue; }
    if (S.tick % 10 === 0 && E.ai) { E.pulls = []; setPull(S, E.id, q.x, q.y); E.think = Math.max(E.think, 1.1); } // it pulls home
    if (q.in <= 0) { S.throws.splice(n, 1); land(S, M, E, q); }
  }
  if (S.tick % 10 === 0) for (const M of S.minds) if (M && M.alive && M.ai && M.cells > 60 && !canThrow(S, M.id) && M.min - throwCost(S, M.id) >= (M.saving || 0)) {
    let to = null; for (const E of S.minds) if (E && E.alive && E !== M && !canThrow(S, M.id, E.id) && !atPeace(S, M, E) && (!to || E.mass > to.mass)) to = E;
    if (to) throwTar(S, M.id, to.id); // at the largest mind it is not at peace with
  }
}
function land(S, M, E, q) {
  const from = []; let spare = 0, got = 0; for (let i = 0; i < N; i++) if (S.o[i] === M.id && !(S.d[i] > 0) && S.m[i] > THROW.leave) { from.push(i); spare += S.m[i] - THROW.leave; }
  const f = Math.min(1, Math.min(THROW.most, M.mass * THROW.share) / (spare || 1)); for (const i of from) { const a = (S.m[i] - THROW.leave) * f; S.m[i] -= a; got += a; }
  const on = []; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const i = (q.y + y) * W + q.x + x; if (Math.hypot(x, y) < THROW.r && inside(q.x + x, q.y + y) && S.ter[i] !== ROCK && S.b[i] < 0 && shut[i] % 100 !== M.id) on.push(i); } // not where it would bridge a cut
  const each = got / (on.length || 1);
  for (const i of on) { // it takes the ground where it is deeper than what is there
    if (S.o[i] === M.id) S.m[i] = Math.min(14, S.m[i] + each);
    else if (S.o[i] && S.m[i] >= each + T.MIN) S.m[i] -= each;
    else { S.m[i] = Math.max(T.MIN * 1.5, S.o[i] ? each - S.m[i] : each); S.o[i] = M.id; S.d[i] = S.s[i] = S.raid[i] = 0; } // it lands as plain tar
  }
  S.ev.push({ k: 'landed', by: M.id, to: E.id, name: M.name, x: q.x, y: q.y });
}

/* ---------- facility auras ---------- */
const eatMul = new Float32Array(N), flowMul = new Float32Array(N), defMul = new Float32Array(N);
function aura(S) {
  eatMul.fill(1); flowMul.fill(1); defMul.fill(1);
  for (const b of S.buildings) {
    if (b.prog < 1) continue;
    const [arr, v] = b.type === 'digester' ? [eatMul, b.lit ? 4 : 2.5] : b.type === 'heart' ? [flowMul, 1.6] :
      b.type === 'carapace' ? [defMul, b.lit ? 0.25 : 0.5] : [null, 0];
    if (!arr) continue;
    const r = FACILITIES[b.type].r; let food = false;
    for (let y = Math.max(0, b.y - r); y <= Math.min(H - 1, b.y + r); y++)
      for (let x = Math.max(0, b.x - r); x <= Math.min(W - 1, b.x + r); x++)
        if (Math.hypot(x - b.x, y - b.y) <= r && S.o[y * W + x] === b.owner) {
          const i = y * W + x; arr[i] = arr === defMul ? Math.min(arr[i], v) : Math.max(arr[i], v);
          if (S.org[i] > 0 || S.ore[i] > 0 || S.ter[i] >= VENT) food = true;
        }
    b.food = food;
  }
  // Crust and Quick work through the same numbers as organs do, so whatever asks how hard tar is to hurt gets one answer
  for (let i = 0; i < N; i++) if (S.s[i] && S.o[i]) { const q = STRAINS[S.s[i]]; flowMul[i] *= q.flow; if (q.def < 1) defMul[i] = Math.max(0.08, defMul[i] * q.def); }
}

/* ---------- strains ---------- */
const floorOf = M => Math.max(T.SPARE, M.hold || 0); // rivals keep some back for dearer things
function pay(M) { if (M.min - T.STRAIN < floorOf(M)) return false; M.min -= T.STRAIN; M.gain.min -= T.STRAIN; M.strained = (M.strained || 0) + 1; return true; }
// Each pull with a strain turns the tar around it, nearest first, for as long as there is mineral to spare.
function turnCell(S, M, i, strain) { if (S.b[i] === M.nuc || !pay(M)) return false; S.s[i] = strain; const t = M.turned2 = M.turned2 || [0, 0, 0, 0]; t[strain]++; return true; }
function turn(S) {
  if (S.tick % 5) return;
  for (const M of S.minds) if (M && M.alive) for (const p of M.pulls) {
    if (!p.strain) continue;
    const near = [], r = STRAINS[p.strain].reach, nuc = getB(S, M.nuc);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (inside(p.x + x, p.y + y)) {
      const i = (p.y + y) * W + p.x + x; if (S.o[i] !== M.id || S.d[i] > 0 || S.s[i] === p.strain || p.f[i] > r || i === nuc.i) continue; // a nucleus is always plain, or an Acid one could feed on a siege for ever
      if (p.strain === CRUST && Math.hypot(X(i) - nuc.x, Y(i) - nuc.y) < 3.5) continue; // a nucleus walled in would choke
      if (M.pulls.some(q => q !== p && q.strain && q.strain !== p.strain && q.f[i] <= p.f[i])) continue; // that one is another pull's to turn
      near.push(i);
    }
    near.sort((a, b) => p.f[a] - p.f[b] || a - b);
    for (const i of near.slice(0, T.TURN * DT * 5)) if (!turnCell(S, M, i, p.strain)) break;
    if (p.strain === ACID) gnaw(S, M, p);
  }
  // a wall nobody tends goes back to plain tar, so that no front is closed for ever. A piece cut off keeps its own.
  for (let i = 0; i < N; i++) if (S.s[i] === CRUST && S.o[i] && !(S.d[i] > 0) && rnd(S) < 5 * DT / T.CRUMBLE && !S.minds[S.o[i]].pulls.some(p => p.strain === CRUST && p.f[i] <= STRAINS[CRUST].reach + 1)) S.s[i] = 0;
  forms(S);
}
// Acid beside rock, where its pull leads on into the rock, eats it away. Twice a second.
function gnaw(S, M, p) {
  const { o, d, s, ter } = S; let fell = false;
  for (let i = 0; i < N; i++) {
    if (o[i] !== M.id || d[i] > 0) continue;
    let j = -1; for (let e = 0; e < 4; e++) { const q = NB4[i * 4 + e]; if (q >= 0 && p.f[q] < p.f[j < 0 ? i : j]) j = q; }
    if (j < 0 || ter[j] !== ROCK || !soft(j) || S.m[i] < T.KEEP) continue;
    if (s[i] !== ACID && !turnCell(S, M, i, ACID)) continue;
    if ((S.gnawed[j] = (S.gnawed[j] || 0) + 5 * DT) < T.GNAW) continue;
    delete S.gnawed[j]; ter[j] = GROUND; S.org[j] = S.ore[j] = 0; S.land++; fell = true;
    if (!M.bored) { M.bored = true; if (M.id === 1) S.ev.push({ k: 'bored', x: X(j), y: Y(j) }); }
  }
  if (fell) S.opened = true;
  if (S.opened && S.tick % 20 === 0) { S.opened = false; for (const q of S.minds) if (q && q.alive) repath(S, q.id); } // the others can use the way too
}
function forms(S) { // twice a second
  const { s, o, m, org, ter, bane } = S, any = S.minds.some(M => M && M.alive && M.form);
  if (!any && !S.baned) return; S.baned = false;
  for (let i = 0; i < N; i++) {
    if (bane[i] > 0) {
      S.baned = true; bane[i] -= 5 * DT; const k = o[i];
      if (k && k !== S.baneBy[i] && !(S.minds[k].line === S.minds[S.baneBy[i]]?.line && (S.minds[k].close || S.minds[S.baneBy[i]].close))) { const nuc = S.b[i] >= 0 && S.b[i] === S.minds[k].nuc; m[i] -= 0.15 * defMul[i]; if (m[i] < T.MIN) { if (nuc) m[i] = T.MIN; else kill(S, i); } }
    }
    if (s[i] === CRUST && o[i] && S.minds[o[i]].form === 'reef') {
      if (org[i] < 6) org[i] += 0.01; const j = NB4[i * 4 + rint(S, 4)]; if (j >= 0 && !o[j] && ter[j] === GROUND && !S.ore[j] && org[j] < 8) org[j] += 0.06;
    }
  }
}
const ripe = (M, strain) => ((M.turned2 || [])[strain] || 0) >= T.RIPE;
function canEvolve(S, k, id) {
  const M = S.minds[k], F = FORMS[id]; if (!F) return 'No such form';
  if (M.form) return M.form === id ? 'Yours' : 'Closed to you';
  if (!ripe(M, F.strain)) return `Turn ${T.RIPE} cells into ${STRAINS[F.strain].name} first`;
  if (S.t < T.EVOLVE_AT) return 'Too early';
  if (M.min < T.EVOLVE) return 'Too costly';
  return null;
}
function evolve(S, k, id) {
  const err = canEvolve(S, k, id); if (err) return { err };
  const M = S.minds[k]; M.min -= T.EVOLVE; M.form = id; const n = getB(S, M.nuc); S.ev.push({ k: 'evolved', who: k, name: M.name, id, x: n.x, y: n.y }); return { ok: true };
}
// Raiders of a Mimic trade places with the tar in their way until a nucleus is near
const hidden = (S, i) => { if (!S.raid[i] || S.minds[S.o[i]].form !== 'mimic') return false; for (const M of S.minds) if (M && M.alive && M.id !== S.o[i]) { const n = getB(S, M.nuc); if (n && Math.hypot(n.x - X(i), n.y - Y(i)) <= 4) return false; } return true; };
function slip(S) {
  if (S.tick % 2 || !S.minds.some(M => M && M.alive && M.form === 'mimic')) return;
  const { o, m, d, s, raid } = S, go = [];
  for (let i = 0; i < N; i++) if (raid[i] && S.b[i] < 0 && hidden(S, i)) {
    const P = S.minds[o[i]].pulls; let j = -1, p = null; for (const q of P) if (!p || q.f[i] < p.f[i]) p = q; if (!p) continue;
    for (let e = 0; e < 4; e++) { const q = NB4[i * 4 + e]; if (q >= 0 && o[q] && o[q] !== o[i] && S.b[q] < 0 && p.f[q] < p.f[j < 0 ? i : j]) j = q; }
    if (j >= 0) go.push([p.f[i], i, j, o[i]]);
  }
  go.sort((a, b) => a[0] - b[0]);
  for (const [, i, j, k] of go) if (o[i] === k && o[j] && o[j] !== k) for (const a of [o, m, d, s, raid]) { const q = a[i]; a[i] = a[j]; a[j] = q; }
}

/* ---------- one step ---------- */
const delta = new Float32Array(N), claim = new Uint8Array(N), kind = new Uint8Array(N), fed = new Float32Array(N), hurt = new Float32Array(N), foe = new Uint8Array(N), foeP = new Float32Array(N);

let town = null; // the campaign's rules, handed over by town.js
function step(S) {
  if (S.over) return;
  S.t += DT; S.tick++;
  if (S.tick % 5 === 0) aura(S);
  for (const M of S.minds) if (M) M.gain = { mass: 0, min: 0, heat: 0 };
  feed(S); eat(S); turn(S); slip(S); flow(S); dry(S); fight(S); fauna(S); if (S.town) town.step(S); if (S.over) return; quakes(S); throwsStep(S); facilities(S); connect(S);
  for (const M of S.minds) if (M && M.alive) {
    for (const r of ['mass', 'min', 'heat']) M.rate[r] += (M.gain[r] / DT - M.rate[r]) * 0.04;
    if (M.ai) { M.think -= DT; if (M.think <= 0) { M.think = 2.5 + rnd(S); think(S, M.id); } }
  }
  if (S.tick % 10 === 0) for (const M of S.minds) if (M && M.alive && M.parent) live(S, M);
  judge(S);
}

// What a woken piece has made of its life so far
function live(S, M) {
  M.peak = Math.max(M.peak, M.cells); M.deeds.far = Math.max(M.deeds.far || 0, M.cells - M.start);
  if (M.peak >= 40 && M.cells < M.peak * 0.45) M.hurtAt = M.hurtAt || S.t;
  if (M.hurtAt) M.deeds.scar = S.t - M.hurtAt;
  const age = S.t - M.born; if (M.parent === 1 && M.line === S.minds[1].line && M.temper !== 'vengeful' && !M.turned && age >= YOUNG) {
    M.turned = true; const n = getB(S, M.nuc); if (age < YOUNG + 2) S.ev.push({ k: 'turned', who: M.id, name: M.name, sent: Math.round(M.fed || 0), n: M.cells, x: n.x, y: n.y });
  }
  for (const id in MEMORY) if (!M.own[id] && (M.deeds[id] || 0) >= MEMORY[id].need) {
    M.own[id] = true; M.mem[id] = Math.min(3, (M.mem[id] || 0) + 1); // it is stronger for it too
    if (M.line === 1) { const n = getB(S, M.nuc); S.ev.push({ k: 'lived', who: M.id, id, x: n.x, y: n.y }); }
  }
}

// The memory a woken piece is closest to earning, and how far along it is
function learning(M) {
  let best = null; for (const id in MEMORY) { const p = Math.min(0.99, (M.deeds[id] || 0) / MEMORY[id].need); if (!M.own[id] && p > 0.02 && (!best || p > best.p)) best = { id, p }; }
  return best;
}
const level = m => (m < T.FIRM ? 0 : m < T.DEEP ? 1 : 2); // thin, firm, deep
// The memories you would gain by taking this mind back
const sends = (S, M) => (M.close ? M.cells * T.FEED : 0); // tar a second
const lessons = (S, M) => (M.line === S.minds[1].line && M.id !== 1 ? Object.keys(M.own).filter(id => (S.minds[1].mem[id] || 0) < 3) : []);

// While a piece you lost is young and you leave each other be, you are still close: it does not burn you where you touch,
// and it sends you tar. Both end when it turns, or when either of you pulls onto the other.
const onto = (S, A, B) => A.pulls.some(p => S.o[p.y * W + p.x] === B.id);
const close = (S, M) => M.id !== 1 && M.alive && M.parent === 1 && M.line === S.minds[1].line && atPeace(S, M, S.minds[1]) && !onto(S, M, S.minds[1]) && !onto(S, S.minds[1], M);

const did = (M, deed, n) => { M.deeds[deed] = (M.deeds[deed] || 0) + n; };
function eat(S) {
  const { m, o, org, org0, ore, ter, minds, d } = S, hard = DIFF[S.diff].rival;
  for (let i = 0; i < N; i++) {
    const k = o[i]; if (!k || d[i] > 0) continue;
    const M = minds[k], f = eatMul[i] * (M.temper ? hard : 1) * (1 + 0.3 * (M.mem.feast || 0)) * DT;
    if (org[i] > 0) { const a = Math.min(org[i], T.EAT_ORG * f); org[i] -= a; m[i] += a; M.gain.mass += a; did(M, 'feast', a); }
    if (ore[i] > 0) { const a = Math.min(ore[i], T.EAT_ORE * f); ore[i] -= a; did(M, 'feast', a); const g = a * (M.tech.lithic ? 1.6 : 1); M.min += g; M.gain.min += g; }
    if (ter[i] === VENT) { const a = T.EAT_VENT * f; M.heat += a; M.gain.heat += a; }
    else if (ter[i] === LODE) { const a = T.EAT_LODE * f * (M.tech.lithic ? 1.6 : 1); M.min += a; M.gain.min += a; }
    if (M.tech.bloom && org0[i] > 0) { const a = T.BLOOM * DT; m[i] += a; M.gain.mass += a; }
  }
}

// The bigger the piece, the more it sends you, and the more there is to fear when it turns.
function feed(S) {
  const you = S.minds[1], seat = getB(S, you.nuc); let all = 0;
  for (const M of S.minds) if (M) { M.close = close(S, M); if (M.close) { const q = M.cells * T.FEED * DT; M.fed = (M.fed || 0) + q; all += q; } }
  if (!all) return;
  const to = [seat.i]; for (let e = 0; e < 8; e++) { const j = NB8[seat.i * 8 + e]; if (j >= 0 && S.o[j] === 1) to.push(j); } // it wells up around your nucleus
  for (const i of to) S.m[i] += all / to.length;
  you.gain.mass += all;
}

function flow(S) {
  const { m, o, ter, hot, minds, d, wall, raid } = S;
  delta.fill(0); claim.fill(0); keepOpen(S);
  const drop = [0, 0, 0, 0], share = [0, 0, 0, 0, 0, 0, 0, 0];
  // a pull whose pool is already deep lets spare tar move on to the others
  for (const M of minds) if (M) for (const p of M.pulls) {
    let sum = 0, n = 0;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (inside(p.x + x, p.y + y)) {
      const i = (p.y + y) * W + p.x + x; if (p.f[i] > POOL) continue;
      n++; if (o[i] === M.id) sum += m[i];
    }
    p.fill = Math.min(1, sum / (n || 1) / 4.5); p.hunger = Math.max(0.04, 1 - p.fill);
  }
  // this loop is most of the cost of a step, so what it reads per mind is laid out flat first
  const lanes = minds.map(M => M && { nuc: M.nuc, n: M.pulls.length, f: M.pulls.map(p => p.f), ref: M.pulls.map(p => p.ref), hunger: M.pulls.map(p => p.hunger),
    a: M.tech.peristalsis ? 1.5 : 1, b: M.surge ? 1.4 : 1, c: 1 + 0.2 * (M.mem.far || 0) });
  const bld = S.b;
  for (let i = 0; i < N; i++) {
    const k = o[i]; if (!k) continue;
    // settle toward level with own neighbours
    for (let e = 0; e < 4; e += 2) {
      const j = NB4[i * 4 + e];
      if (j >= 0 && o[j] === k && S.s[i] !== CRUST && S.s[j] !== CRUST) { const q = (m[i] - m[j]) * T.DIFFUSE * DT; delta[i] -= q; delta[j] += q; }
    }
    if (d[i] > 0 && !raid[i]) continue; // a piece cut loose cannot hear you, unless it is Quick
    const L = lanes[k], np = L.n;
    let spare = m[i] - (raid[i] ? 0.1 : T.KEEP); // raiders leave nothing behind
    if (bld[i] >= 0 && bld[i] === L.nuc) spare -= 3;
    if (np && spare > 0) {
      const rate = Math.min(0.8, T.FLOW * DT * flowMul[i] * L.a * L.b * L.c);
      // Tar at the nucleus splits evenly between pulls. Tar already on its way to one commits to it;
      // an even split everywhere would let two pulls cancel out halfway along a limb.
      let all = 0;
      for (let p = 0; p < np; p++) { const q = Math.max(0.5, L.f[p][i] / L.ref[p]); all += share[p] = L.hunger[p] / (q * q * q * q); }
      for (let p = 0; p < np; p++) {
        const f = L.f[p], fi = f[i]; if (fi <= 0 || fi >= INF) continue;
        let sum = 0;
        for (let e = 0; e < 4; e++) {
          const j = NB4[i * 4 + e]; drop[e] = 0;
          if (j < 0 || ter[j] === ROCK || (wall && wall[j] > 0) || hot[j] > 0 || (o[j] && o[j] !== k) || (shut[j] % 100 === k && (!raid[i] || shut[j] === k || (d[i] < 8 && home(S, j, k))))) continue;
          if (f[j] < fi && (o[j] || !claim[j] || claim[j] === k)) { drop[e] = fi - f[j]; sum += drop[e]; }
        }
        if (!sum) continue;
        for (let e = 0; e < 4; e++) if (drop[e]) {
          const j = NB4[i * 4 + e];
          let q = spare * rate * share[p] / all * drop[e] / sum;
          if (o[j] === k) q *= Math.max(0, 1 - m[j] / T.CAP);
          else { // creeping onto bare ground takes a real push
            if (spare < 0.8 || rnd(S) > 0.55) continue;
            q = Math.max(q, 0.6); spare -= q; claim[j] = k; kind[j] = raid[i] ? 8 : S.s[i];
          }
          delta[i] -= q; delta[j] += q;
        }
      }
    }
    if (m[i] > T.DEEP && rnd(S) < 0.25) {
      const j = NB4[i * 4 + rint(S, 4)];
      if (j >= 0 && !o[j] && ter[j] !== ROCK && ter[j] !== BRINE && !(wall && wall[j] > 0) && hot[j] <= 0 && shut[j] % 100 !== k && (!claim[j] || claim[j] === k)) {
        claim[j] = k; kind[j] = S.s[i]; delta[i] -= 1.2; delta[j] += 1.2;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (!o[i] && claim[i] && delta[i] >= T.MIN) { o[i] = claim[i]; d[i] = 0; S.s[i] = kind[i] === 8 ? QUICK : kind[i] > CRUST && pay(minds[claim[i]]) ? kind[i] : 0; raid[i] = kind[i] === 8 ? 1 : 0; } // Acid and Quick spread as themselves while you can pay for it
    if (o[i]) m[i] = Math.min(14, m[i] + delta[i]);
  }
}

function dry(S) {
  const { m, o, ter, minds, s } = S;
  for (let i = 0; i < N; i++) {
    const k = o[i]; if (!k) continue;
    let e = 0;
    for (let n = 0; n < 4; n++) { const j = NB4[i * 4 + n]; if (j >= 0 && o[j] !== k && ter[j] !== ROCK) e++; }
    const M = minds[k], film = M.tech.film;
    let q = e * T.DRY * (film ? 0.4 : 1);
    if (ter[i] === BRINE && !film) q = (e + 0.5) * T.DRY * T.BRINE_DRY;
    if (s[i] === CRUST) continue; // set hard, it neither dries nor burns itself up
    if (s[i] === ACID) q = q * STRAINS[ACID].edge + STRAINS[ACID].dry * m[i];
    q = (q + T.BURN * Math.max(0, m[i] - T.FIRM) ** 2) * DT; m[i] -= q; M.gain.mass -= q;
    if (m[i] < T.MIN) { if (S.b[i] >= 0 && S.b[i] === M.nuc) m[i] = T.MIN; else kill(S, i); }
  }
}

function fight(S) {
  const { m, o, minds, d, s, raid } = S, sly = minds.some(M => M && M.alive && M.form === 'mimic');
  hurt.fill(0); fed.fill(0); foe.fill(0); foeP.fill(0);
  let any = false;
  for (let i = 0; i < N; i++) {
    const k = o[i]; if (!k) continue;
    for (let e = 0; e < 4; e++) {
      const j = NB4[i * 4 + e]; if (j < 0 || !o[j] || o[j] === k) continue;
      const M = minds[k]; if ((k === 1 && minds[o[j]].close) || (o[j] === 1 && M.close)) continue;
      if (sly && ((raid[i] && hidden(S, i)) || (raid[j] && hidden(S, j)))) continue;
      any = true;
      let p = m[i] * T.BITE * DT * (k === 1 && minds[o[j]].line === 1 ? T.RECALL : 1) * (M.tech.caustic ? 1.45 : 1) * (1 + 0.2 * (M.mem.blood || 0)) * (d[i] > 0 && !raid[i] ? 0.5 : 1) * STRAINS[s[i]].bite;
      // tar that is being pulled forward hits harder
      for (const pl of M.pulls) if (pl.f[j] < pl.f[i] || pl.f[i] <= POOL) { p *= 1.7; break; }
      did(M, 'blood', p); const q = p * (s[i] === ACID && s[j] === CRUST ? 1 : defMul[j]) * (minds[o[j]].tech.basalt ? 0.75 : 1); hurt[j] += q;
      if (s[i] === ACID || (raid[i] && M.form === 'pack')) fed[i] += q * STRAINS[ACID].feeds;
      if (p > foeP[j]) { foeP[j] = p; foe[j] = k; }
    }
  }
  if (!any) return;
  for (let i = 0; i < N; i++) if (fed[i]) { m[i] = Math.min(14, m[i] + fed[i]); minds[o[i]].gain.mass += fed[i]; }
  for (let j = 0; j < N; j++) {
    if (!hurt[j]) continue;
    const by = foe[j], was = o[j]; if (!was) continue;
    m[j] -= hurt[j];
    if (m[j] >= T.MIN) continue;
    const b = S.b[j] >= 0 && getB(S, S.b[j]);
    if (b && b.type === 'nucleus') {
      m[j] = T.MIN; b.hp -= hurt[j] * 4; b.hitT = S.t;
      if (b.hp <= 0) absorb(S, was, by);
      continue;
    }
    let from = -1; // the deepest attacker flows in
    for (let e = 0; e < 4; e++) { const i = NB4[j * 4 + e]; if (i >= 0 && o[i] === by && (from < 0 || m[i] > m[from])) from = i; }
    if (from < 0 || (shut[j] % 100 === by && !raid[from])) { kill(S, j); continue; } // tar won in a fight does not bridge a cut you are keeping open
    const q = m[from] * 0.4; m[from] -= q; m[j] = Math.max(T.MIN * 1.5, q); o[j] = by; d[j] = 0; if (s[j] === ACID && minds[was].form === 'blight') blight(S, j, was);
    s[j] = raid[from] ? QUICK : s[from] > CRUST && pay(minds[by]) ? s[from] : 0; raid[j] = raid[from]; if (raid[from]) d[j] = d[from];
    if (b && s[from] === ACID && minds[by].form === 'sapper') {
      const M = minds[by], got = FACILITIES[b.type].min * 3; removeBuilding(S, b.id); M.min += got; M.heat += 25; if (by === 1 || was === 1) S.ev.push({ k: 'digested', type: b.type, by, was, got, x: b.x, y: b.y });
    } else if (b) { b.owner = by; if (by === 1 || was === 1) S.ev.push({ k: 'taken', type: b.type, by, was, x: b.x, y: b.y }); }
  }
  if (S.fell) succeed(S);
}

function repath(S, k) { const P = S.minds[k].pulls; P.forEach((p, n) => { P[n] = Object.assign(p, { f: makePull(S, k, p.x, p.y, p.strain).f || p.f }); }); }

// A mind whose nucleus falls is folded into whoever took it.
function absorb(S, was, by) {
  const A = S.minds[was], B = S.minds[by], nuc = getB(S, A.nuc);
  const x = nuc.x, y = nuc.y;
  removeBuilding(S, A.nuc);
  let cells = 0;
  for (let i = 0; i < N; i++) if (S.o[i] === was) { S.o[i] = by; S.d[i] = 0; S.raid[i] = 0; cells++; }
  for (const b of S.buildings) if (b.owner === was) b.owner = by;
  B.min += A.min * 0.7; B.heat += A.heat * 0.7;
  const taught = Object.keys(A.tech).filter(id => !B.tech[id]); // you become what it learned
  for (const id of taught) B.tech[id] = true;
  if (B.research && B.tech[B.research.id]) { B.min += TECH[B.research.id].min; B.heat += TECH[B.research.id].heat; B.research = null; B.grown = Math.max(0, (B.grown || 0) - 1); }
  if (taught.includes('film')) repath(S, by);
  // only kin can be read: what your own lost piece lived through becomes yours
  const lived = A.line === B.line && was !== B.line ? Object.keys(A.own).filter(id => (B.mem[id] || 0) < 3) : [];
  for (const id of lived) { B.mem[id] = (B.mem[id] || 0) + 1; B.min += HOME.min; B.heat += HOME.heat; if (B.parent) B.own[id] = true; }
  for (let i = 0; i < N; i++) if (S.raid[i] && S.o[i] === by) S.d[i] = 0; // raiders who take a nucleus start afresh with what they took
  did(B, 'crown', 1);
  A.alive = false; A.pulls = []; A.research = null; A.cells = A.mass = 0;
  S.ev.push({ k: 'absorbed', who: was, name: A.name, by, byName: B.name, cells, taught, lived, x, y });
  if (was === 1) S.fell = by;
}

function clearMind(S, k) {
  for (const b of S.buildings.filter(b => b.owner === k)) removeBuilding(S, b.id);
  for (let i = 0; i < N; i++) if (S.o[i] === k) { S.o[i] = 0; S.m[i] = S.d[i] = S.s[i] = 0; }
}
// A mind that ends without anyone taking it in
function perish(S, k, to) {
  const A = S.minds[k], n = getB(S, A.nuc); S.ev.push({ k: 'perished', who: k, name: A.name, x: n.x, y: n.y });
  clearMind(S, k); A.alive = false; A.pulls = []; A.research = null; A.cells = A.mass = 0;
  if (k === 1) { S.fell = -1; S.fellTo = to; succeed(S); }
}

// The kin you would wake in if your nucleus fell: the largest one alive.
function heir(S, not) {
  let best = null; for (const M of S.minds) if (M && M.alive && M.id !== 1 && M.id !== not && M.line === 1 && (!best || M.mass > best.mass)) best = M;
  return best;
}
// Your nucleus has fallen. You go on in a piece you lost, if one is out there; mind 1 is always the player.
function succeed(S) {
  const by = S.fell, H = heir(S, by), B = by > 0 ? S.minds[by] : { name: S.fellTo, line: 0 }, old = S.minds[1]; S.fell = 0;
  if (!H) { S.over = { won: false, by: B.name, child: B.line === 1, town: !!S.town }; return; }
  const id = H.id, name = H.name;
  for (let i = 0; i < N; i++) if (S.o[i] === id) S.o[i] = 1;
  for (const b of S.buildings) if (b.owner === id) b.owner = 1;
  S.minds[id] = Object.assign(old, { id, name, alive: false });
  S.minds[1] = Object.assign(H, { id: 1, name: 'You', ai: false, temper: null, parent: 0, pulls: [], own: {}, first: false });
  S.lives = (S.lives || 0) + 1;
  const n = getB(S, H.nuc); S.ev.push({ k: 'heir', name, by: B.name, x: n.x, y: n.y });
}

/* ---------- shears: native grazers that chew through thin tar ---------- */
let scent = null;
function fauna(S) {
  const { m, o } = S, D = DIFF[S.diff];
  for (let n = S.nests.length - 1; n >= 0; n--) {
    const q = S.nests[n];
    if (o[q.i] && m[q.i] >= T.FIRM) {
      const M = S.minds[o[q.i]]; M.min += 25; m[q.i] += 5;
      for (let e = 0; e < 8; e++) { const j = NB8[q.i * 8 + e]; if (j >= 0 && o[j] === o[q.i]) m[j] += 3; }
      S.ev.push({ k: 'nest', by: o[q.i], x: q.x, y: q.y }); S.nests.splice(n, 1); continue;
    }
    q.cd -= DT;
    if (q.cd <= 0) {
      q.cd = D.spawn * (0.8 + rnd(S) * 0.4);
      if (S.fauna.length < 3 + S.t / 150 && S.fauna.length < 9)
        S.fauna.push({ x: q.x + 0.5, y: q.y + 0.5, hp: 14, a: rnd(S) * 6.28, bite: 0, fed: 0 });
    }
  }
  if (!S.fauna.length) return;
  if (S.tick % 15 === 0 || !scent) {
    const src = [];
    for (let i = 0; i < N; i++) if (o[i]) src.push([i, Math.min(9, m[i] * 1.6)]);
    scent = distField(S, src, 1.2, 70);
  }
  for (let n = S.fauna.length - 1; n >= 0; n--) {
    const c = S.fauna[n], i = (c.y | 0) * W + (c.x | 0);
    let press = 0, prey = -1, owner = 0;
    for (let e = -1; e < 8; e++) {
      const j = e < 0 ? i : NB8[i * 8 + e]; if (j < 0 || !o[j]) continue;
      if (S.b[j] >= 0) press += 12; // organs fight back
      press += m[j] * (S.minds[o[j]].tech.caustic ? 1.45 : 1); owner = o[j];
      if (S.b[j] >= 0 && S.b[j] === S.minds[o[j]].nuc) continue;
      if (prey < 0 || m[j] < m[prey]) prey = j;
    }
    c.hp -= press * 0.11 * DT;
    c.bite = 0;
    if (c.hp <= 0) {
      if (owner || c.by) did(S.minds[owner || c.by], 'hunt', 1);
      if (owner && o[i] === 0) S.org[i] = Math.min(12, S.org[i] + 8); else if (o[i]) m[i] += 6;
      S.ev.push({ k: 'eaten', x: c.x, y: c.y, by: owner }); S.fauna.splice(n, 1); continue;
    }
    if (prey >= 0) {
      m[prey] -= 2.1 * (m[prey] >= T.FIRM ? T.SCRATCH : 1) * defMul[prey] * (1 - 0.3 * (S.minds[o[prey]].mem.hunt || 0)) * DT; c.bite = 1; c.fed += DT;
      if (c.fed > 11) { S.fauna.splice(n, 1); continue; } // sated, it burrows away
      c.a = Math.atan2(Y(prey) + 0.5 - c.y, X(prey) + 0.5 - c.x);
      if (m[prey] < T.MIN) kill(S, prey);
      continue;
    }
    let best = -1, bf = scent[i];
    for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j >= 0 && scent[j] < bf && S.ter[j] !== ROCK) { bf = scent[j]; best = j; } }
    if (best >= 0 && scent[i] < 70) c.a = Math.atan2(Y(best) + 0.5 - c.y, X(best) + 0.5 - c.x);
    else c.a += (rnd(S) - 0.5) * 0.6;
    const nx = c.x + Math.cos(c.a) * 2 * DT, ny = c.y + Math.sin(c.a) * 2 * DT;
    const j = (ny | 0) * W + (nx | 0);
    if (inside(nx | 0, ny | 0) && S.ter[j] !== ROCK) { c.x = nx; c.y = ny; }
    else if (best >= 0) { c.x += (X(best) + 0.5 - c.x) * 0.2; c.y += (Y(best) + 0.5 - c.y) * 0.2; }
    else c.a += 2;
  }
}

/* ---------- fissures ---------- */
function addQuake(S, x, y, ang, len) {
  const h = len / 2, c = v => Math.round(v);
  const cells = line(c(x - Math.cos(ang) * h), c(y - Math.sin(ang) * h), c(x + Math.cos(ang) * h), c(y + Math.sin(ang) * h))
    .filter(([a, b]) => inside(a, b)).map(([a, b]) => b * W + a);
  S.quakes.push({ cells, in: 7, x, y });
  S.ev.push({ k: 'quake', x, y });
}
function quakes(S) {
  const { m, o, hot, ter } = S;
  for (let i = 0; i < N; i++) if (hot[i] > 0) hot[i] -= DT;
  S.quakeIn -= DT;
  if (S.quakeIn <= 0) {
    S.quakeIn = DIFF[S.diff].quake * (0.8 + rnd(S) * 0.4);
    const alive = S.minds.filter(M => M && M.alive);
    const k = rnd(S) < 0.65 ? 1 : pick(S, alive).id, nuc = getB(S, S.minds[k].nuc);
    const pool = []; for (let i = 0; i < N; i++) if (o[i] === k && Math.hypot(X(i) - nuc.x, Y(i) - nuc.y) > 7) pool.push(i);
    const weak = weakLinks(S, k, 14).filter(w => Math.hypot(X(w.i) - nuc.x, Y(w.i) - nuc.y) > 6);
    if (pool.length) { const i = weak.length && rnd(S) < 0.55 ? pick(S, weak).i : pick(S, pool); addQuake(S, X(i), Y(i), rnd(S) * Math.PI, 13 + rnd(S) * 10); }
  }
  for (let n = S.quakes.length - 1; n >= 0; n--) {
    const q = S.quakes[n]; q.in -= DT; if (q.in > 0) continue;
    for (const i of q.cells) {
      if (ter[i] === ROCK) continue;
      const k = o[i];
      if (k) {
        if (S.b[i] >= 0 && S.b[i] === S.minds[k].nuc) continue;
        m[i] -= T.QUAKE * (S.minds[k].tech.basalt ? 0.34 : 1) * defMul[i];
        if (m[i] >= T.MIN) continue;
        kill(S, i);
      }
      hot[i] = 5;
    }
    S.ev.push({ k: 'split', x: q.x, y: q.y }); S.quakes.splice(n, 1);
  }
}

/* ---------- facilities ---------- */
function burn(S, M, q) {
  M.heat -= q; M.gain.heat -= q;
  if (M.heat > 0) return;
  M.heat = 0; if (!M.cold) { M.cold = true; if (M.id === 1) S.ev.push({ k: 'cold' }); }
}
function facilities(S) {
  for (let n = S.shots.length - 1; n >= 0; n--) if ((S.shots[n].t -= DT) <= 0) S.shots.splice(n, 1);
  for (const M of S.minds) if (M) {
    M.surge = M.calm = false; if (M.cold && M.heat >= 8) M.cold = false;
    if (S.tick % 10 === 0) while (M.pulls.length > maxPulls(S, M.id)) M.pulls.shift();
  }
  for (const h of S.husks) if (!h.by && S.o[h.i] && S.m[h.i] >= T.FIRM && !(S.d[h.i] > 0)) {
    const k = h.by = S.o[h.i]; S.offers.push({ k });
    if (S.minds[k].ai) useHusk(S, k, pick(S, Object.keys(HUSK))); else S.ev.push({ k: 'husk', x: h.x, y: h.y });
  }
  for (const b of S.buildings) {
    const M = S.minds[b.owner], loose = S.d[b.i] > 0;
    if (b.prog < 1) {
      if (loose) continue;
      b.prog = Math.min(1, b.prog + DT / FACILITIES[b.type].time);
      if (b.prog === 1 && b.owner === 1) S.ev.push({ k: 'built', type: b.type, x: b.x, y: b.y });
      continue;
    }
    b.lit = !!b.stoke && !loose && !M.cold;
    if (b.lit && b.type !== 'spire') { // a spire pays per shot instead
      const work = b.type === 'nucleus' ? M.pulls.length > 0 : b.type === 'digester' ? b.food : b.type === 'ganglion' ? S.pieces.some(p => p.owner === M.id) : true;
      if (work) burn(S, M, STOKE[b.type].burn * DT);
      if (b.type === 'nucleus') M.surge = true; if (b.type === 'ganglion') M.calm = true;
    }
    if (b.type === 'nucleus' || b.type === 'heart') {
      if (loose) continue;
      const q = (b.type === 'heart' ? T.HEART_GROW * (b.lit ? 2.5 : 1) : T.NUCLEUS_GROW) * (M.temper ? DIFF[S.diff].rival : 1) * DT;
      S.m[b.i] += q; M.gain.mass += q;
      if (b.type === 'nucleus') b.hp = Math.min(60, b.hp + DT);
    } else if (b.type === 'spire') {
      b.cd -= DT; if (b.cd > 0) continue;
      let hit = null, bd = b.lit ? 8 : 7;
      for (const c of S.town ? S.fauna.concat(town.fighters(S)) : S.fauna) { const q = Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5); if (q < bd) { bd = q; hit = c; } }
      if (hit) { hit.hp -= 4; hit.by = b.owner; S.shots.push({ x0: b.x + 0.5, y0: b.y + 0.5, x1: hit.x, y1: hit.y, t: 0.3, k: b.owner }); b.cd = 0.9; continue; }
      if (!b.lit) { b.cd = 0.3; continue; }
      let cell = -1; bd = 8.01;
      for (let y = Math.max(0, b.y - 8); y <= Math.min(H - 1, b.y + 8); y++) for (let x = Math.max(0, b.x - 8); x <= Math.min(W - 1, b.x + 8); x++) {
        const j = y * W + x; if (!S.o[j] || S.o[j] === b.owner) continue;
        const q = Math.hypot(x - b.x, y - b.y); if (q < bd) { bd = q; cell = j; }
      }
      if (cell >= 0) {
        S.m[cell] -= 1.2 * defMul[cell]; b.cd = 0.8; burn(S, M, STOKE.spire.burn * 0.8);
        const nuc = S.b[cell] >= 0 && S.b[cell] === S.minds[S.o[cell]].nuc;
        if (S.m[cell] < T.MIN) { if (nuc) S.m[cell] = T.MIN; else kill(S, cell); }
        S.shots.push({ x0: b.x + 0.5, y0: b.y + 0.5, x1: X(cell) + 0.5, y1: Y(cell) + 0.5, t: 0.3, k: b.owner });
      } else b.cd = 0.3;
    }
  }
  for (const M of S.minds) if (M && M.alive && M.research) {
    M.research.t += DT;
    if (M.research.t >= (M.research.time || TECH[M.research.id].time)) {
      const id = M.research.id; M.tech[id] = true; M.research = null;
      if (id === 'film') repath(S, M.id);
      if (M.id === 1) S.ev.push({ k: 'learned', id });
    }
  }
}

/* ---------- the rule of the game: what is cut off stops being you ---------- */
const mark = new Uint8Array(N), queue = new Int32Array(N);
function connect(S) {
  const { o, d, m } = S;
  mark.fill(0); S.roots = [];
  for (const M of S.minds) if (M) { M.cells = 0; M.mass = 0; M.loose = 0; }
  for (const M of S.minds) {
    if (!M || !M.alive) continue;
    const nuc = getB(S, M.nuc); if (!nuc) continue;
    let head = 0, tail = 0;
    queue[tail++] = nuc.i; mark[nuc.i] = 1;
    const flood = () => {
      while (head < tail) {
        const i = queue[head++]; d[i] = 0; S.raid[i] = 0; M.cells++; M.mass += m[i];
        for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j >= 0 && !mark[j] && o[j] === M.id) { mark[j] = 1; queue[tail++] = j; } }
      }
    };
    flood();
    if (M.tech.roots) for (let again = true; again;) {
      again = false;
      for (let i = 0; i < N && !again; i++) {
        if (o[i] !== M.id || mark[i] || S.raid[i]) continue; // raiders are loose until they touch you
        for (let y = -4; y <= 4 && !again; y++) for (let x = -4; x <= 4; x++) {
          if (x * x + y * y > 25 || !inside(X(i) + x, Y(i) + y)) continue;
          const j = (Y(i) + y) * W + X(i) + x;
          if (o[j] === M.id && mark[j]) { S.roots.push([i, j, M.id]); mark[i] = 1; queue[tail++] = i; flood(); again = true; break; }
        }
      }
    }
  }
  // whatever was not reached is severed: gather it into pieces
  const old = S.pieces; S.pieces = [];
  for (let s = 0; s < N; s++) {
    const k = o[s]; if (!k || mark[s]) continue;
    const cells = [s]; mark[s] = 1; let mass = 0, age = 0, sx = 0, sy = 0, gang = false; const kinds = [0, 0, 0, 0]; const organs = [];
    for (let h = 0; h < cells.length; h++) {
      const i = cells[h]; mass += m[i]; kinds[S.s[i]]++; sx += X(i); sy += Y(i); if (d[i] > age) age = d[i];
      if (S.b[i] >= 0) { const b = getB(S, S.b[i]); organs.push(b.type); if (b.type === 'ganglion' && b.prog >= 1) gang = true; }
      for (let e = 0; e < 8; e++) { const j = NB8[i * 8 + e]; if (j >= 0 && !mark[j] && o[j] === k) { mark[j] = 1; cells.push(j); } }
    }
    const M = S.minds[k], fresh = age === 0;
    const pace = M.calm ? 0.5 : 1; age += DT * pace;
    const raid = kinds[QUICK] >= cells.length * 0.6, held = M.form === 'bastion' && kinds[CRUST] >= cells.length * 0.5; if (held) age = DT;
    for (const i of cells) { d[i] = age; S.raid[i] = raid ? 1 : 0; }
    M.loose += cells.length;
    const grace = (raid ? T.RAID * (M.form === 'pack' ? 2.5 : 1) : S.grace || DIFF[S.diff].grace) + (gang ? 20 : 0) + (M.tech.choir ? 10 : 0) + 6 * (M.mem.scar || 0);
    const p = { owner: k, n: cells.length, mass, left: (grace - age) / pace, grace: grace / pace, x: sx / cells.length + 0.5, y: sy / cells.length + 0.5, cell: cells[0], temper: temperOf(organs), raid, held };
    if (cells.length < T.WISP) { if (age > 4) for (const i of cells) kill(S, i); continue; }
    if (fresh && k === 1 && !held) S.ev.push({ k: raid ? 'raiders' : 'severed', n: p.n, x: p.x, y: p.y });
    if (age >= grace && wake(S, k, cells, mass)) continue;
    S.pieces.push(p);
  }
  if (old.some(p => p.owner === 1) && !S.pieces.some(p => p.owner === 1) && !S.minds[1].loose && !S.ev.some(e => e.k === 'woke')) S.ev.push({ k: 'rejoined' });
}

// A piece's temper comes from the organs it wakes with. Without any, it is anyone's guess.
const temperOf = t => t.includes('spire') ? 'vengeful' : t.includes('ganglion') ? 'cunning' : t.includes('digester') ? 'hungry' :
  t.includes('heart') || t.includes('carapace') ? 'patient' : null;
function wake(S, k, cells, mass) {
  const P = S.minds[k];
  let id = 0;
  for (let n = 2; n <= T.MAX_MINDS && !id; n++) if (!S.minds[n] || !S.minds[n].alive) id = n;
  if (!id) return false;
  let has = {}, seat = cells[0];
  for (const i of cells) {
    if (S.m[i] > S.m[seat]) seat = i;
    if (S.b[i] >= 0) { const b = getB(S, S.b[i]); has[b.type] = b; }
  }
  const temper = temperOf(Object.keys(has)) || (S.lesson ? 'hungry' : pick(S, S.apart && S.apart[cells[0]] ? ['cunning', 'hungry'] : ['vengeful', 'cunning', 'hungry'])); // let go on purpose, it bears no grudge
  const M = addMind(S, id, nameFor(S), temper);
  M.ai = true; M.parent = k; M.think = 0.5; M.born = S.t; M.line = P.line; M.start = M.peak = cells.length;
  const share = Math.min(0.25, mass / (P.mass + mass + 1));
  M.min = 40 + P.min * share; M.heat = 10 + P.heat * share; P.min *= 1 - share; P.heat *= 1 - share;
  M.tech = Object.assign({}, P.tech);
  // it knows what you knew, and sets about growing one thing you turned down
  const spurned = Object.keys(P.tech).map(t => OTHER[t]).filter(t => !P.tech[t]);
  if (spurned.length) M.research = { id: pick(S, spurned), t: 0, time: CONTRARY };
  for (const i of cells) { S.o[i] = id; S.d[i] = S.raid[i] = 0; S.m[i] += Math.min(1.5, 45 / cells.length); }
  for (const b of S.buildings) if (S.o[b.i] === id) { b.owner = id; b.stoke = false; }
  if (S.b[seat] >= 0) seat = cells.find(i => S.b[i] < 0) ?? seat;
  placeNucleus(S, id, seat);
  if (k === 1) S.woken++;
  S.ev.push({ k: 'woke', id, name: M.name, temper, from: k, n: cells.length, tech: Object.keys(M.tech), wants: M.research && M.research.id, x: X(seat), y: Y(seat) });
  return true;
}

// Cells whose loss would sever a sizeable piece (articulation points, rooted at the nucleus).
function weakLinks(S, k, least) {
  const M = S.minds[k], out = []; if (!M || !M.alive) return out;
  const nuc = getB(S, M.nuc), o = S.o;
  const num = new Int32Array(N), low = new Int32Array(N), size = new Int32Array(N), cutN = new Int32Array(N);
  const it = new Uint8Array(N), par = new Int32Array(N).fill(-1), st = [nuc.i];
  let c = 1; num[nuc.i] = low[nuc.i] = c++; size[nuc.i] = 1;
  while (st.length) {
    const i = st[st.length - 1];
    if (it[i] < 8) {
      const j = NB8[i * 8 + it[i]++]; if (j < 0 || o[j] !== k) continue;
      if (!num[j]) { par[j] = i; num[j] = low[j] = c++; size[j] = 1; st.push(j); }
      else if (j !== par[i] && num[j] < low[i]) low[i] = num[j];
    } else {
      st.pop(); const p = par[i]; if (p < 0) continue;
      size[p] += size[i]; if (low[i] < low[p]) low[p] = low[i];
      if (low[i] >= num[p] && p !== nuc.i) cutN[p] += size[i];
    }
  }
  for (let i = 0; i < N; i++) if (cutN[i] >= least) out.push({ i, n: cutN[i] });
  return out;
}

/* ---------- rival minds ---------- */
// What a rival makes of its mineral. Its temper leans to one strain, and it evolves that one when it can.
const LEAN = { hungry: [ACID, ACID, QUICK, CRUST], vengeful: [ACID, QUICK, QUICK, CRUST], cunning: [QUICK, QUICK, ACID, CRUST], patient: [CRUST, CRUST, ACID, QUICK] };
const WAYS = { [CRUST]: ['reef', 'bastion'], [ACID]: ['sapper', 'blight'], [QUICK]: ['pack', 'mimic'] };
const lean = (S, M) => M.lean || (M.lean = pick(S, LEAN[M.temper || 'hungry']));
const canStrain = S => !S.lesson && !S.town && S.t >= T.STRAIN_AT;
function taste(S, k, what) {
  const M = S.minds[k]; if (!canStrain(S) || M.min < floorOf(M) + 190) return 0; const q = lean(S, M);
  return what === 'wall' ? CRUST : what === 'strike' ? (q === CRUST ? 0 : q) : what === 'feed' && !ripe(M, q) && q !== CRUST ? q : 0;
}
function plan(S, k, F) {
  const M = S.minds[k]; if (S.lesson || S.town) return;
  const best = [CRUST, ACID, QUICK].filter(q => ripe(M, q)).sort((a, b) => M.turned2[b] - M.turned2[a])[0];
  M.saving = !M.form && best && S.t > T.EVOLVE_AT - 60 ? T.EVOLVE : 0; M.hold = Math.max(M.saving && M.saving + 50, S.t > THROW.from - 60 ? throwCost(S, k) : 0); // saves up to evolve, and later to throw
  if (!M.form && best) evolve(S, k, pick(S, WAYS[best]));
  // send raiders: a full pool of Quick within reach of somebody's nucleus is let go, and pulled onto it
  const foes = S.minds.filter(E => E && E.alive && E.id !== k && !atPeace(S, M, E) && (S.t > DIFF[S.diff].truce || M.parent || E.parent));
  if (!foes.length || M.cells < 250 || S.pieces.some(p => p.owner === k && p.raid) || S.t - (M.sent || 0) < T.SENT) return;
  for (const p of M.pulls) { if (p.fill < 0.8 || S.s[p.y * W + p.x] !== QUICK) continue;
    const e = foes.map(E => getB(S, E.nuc)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (Math.hypot(e.x - p.x, e.y - p.y) > 32) continue;
    if (release(S, k, p.x, p.y).ok) { M.sent = S.t; M.pulls = M.pulls.filter(q => q !== p); setPull(S, k, e.x, e.y); const q = M.pulls[M.pulls.length - 1]; q.urgent = true; q.raid = true; return; }
  }
}
// Cuts loose the Quick around a spot, so that it can travel on its own
function release(S, k, x, y) {
  const nuc = getB(S, S.minds[k].nuc), body = [], ring = [];
  for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) { const r = Math.hypot(a, b); if (r > 6.3 || !inside(x + a, y + b)) continue; const i = (y + b) * W + x + a; if (S.o[i] !== k || S.d[i] > 0) continue; (r > 4.6 ? ring : body).push(i); }
  if (body.length < 20 || body.filter(i => S.s[i] === QUICK).length < body.length * 0.7) return { err: 'There is not enough Quick here. Pull Quick here until the pool is full.' };
  if (Math.hypot(nuc.x - x, nuc.y - y) < 8) return { err: 'Too close to your nucleus.' };
  for (const i of ring) if (S.b[i] < 0) { S.m[S.o[i] === k ? body[i % body.length] : i] += S.m[i] * 0.5; kill(S, i); S.hot[i] = Math.max(S.hot[i], 1.5); }
  for (const i of body) S.raid[i] = 1;
  const M = S.minds[k]; M.pulls = M.pulls.filter(p => Math.hypot(p.x - x, p.y - y) > 7); letGo(S, k); return { ok: true, n: body.length }; // the pull that made the pool has done its work
}
const atPeace = (S, A, B) => A.line === B.line && [A, B].some(M => M.parent && M.temper !== 'vengeful' && S.t - M.born < YOUNG);
function think(S, k) {
  const M = S.minds[k], { o, m, ter, org, ore } = S, nuc = getB(S, M.nuc); if (!nuc) return;
  const src = []; for (let i = 0; i < N; i++) if (o[i] === k && !(S.d[i] > 0)) src.push([i, 0]);
  const F = distField(S, src, 2, 60), temper = TEMPERS[M.temper] || TEMPERS.hungry;
  M.pulls = M.pulls.filter(p => S.t - p.t < (p.raid ? 30 : 11) && !(o[p.y * W + p.x] === k && m[p.y * W + p.x] > 3));
  const max = maxPulls(S, k), aims = [];

  const near = q => (q === 1 ? M.close : k === 1 && S.minds[q].close); // your own young pieces, and you to them

  // rescue its own severed pieces first: rivals know the rule too
  for (const p of S.pieces) if (p.owner === k && p.n > 8 && !p.raid && !p.held && F[p.cell] < 14) aims.push({ s: 9, i: p.cell });
  // defend the nucleus
  for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (inside(nuc.x + x, nuc.y + y)) {
    const j = (nuc.y + y) * W + nuc.x + x;
    if (o[j] && o[j] !== k && !near(o[j])) { aims.push({ s: 8, i: j }); y = 9; break; }
  }
  // strike
  for (const E of S.minds) {
    if (S.lesson || !E || !E.alive || E.id === k || atPeace(S, M, E)) continue;
    // a young piece still hates what its parent hated, whatever the odds
    const loyal = M.parent && M.temper !== 'vengeful' && S.t - M.born < YOUNG && M.line !== E.line;
    const odds = M.mass / (E.mass + 1) * (loyal ? 4 : 1);
    if (M.mass < (loyal ? 50 : 90) || odds < temper.aggr) continue;
    if (S.t < DIFF[S.diff].truce && !M.parent && !E.parent) continue;
    let aim = -1, bd = 34;
    if (M.temper === 'vengeful' || E.cells < 150) { const e = getB(S, E.nuc); if (e && F[e.i] < 60) aim = e.i; }
    if (M.temper === 'cunning') { let bn = 0; for (const w of weakLinks(S, E.id, 10)) if (F[w.i] < 34 && w.n / (F[w.i] + 5) > bn) { bn = w.n / (F[w.i] + 5); aim = w.i; } }
    if (aim < 0) for (let i = 0; i < N; i++) if (o[i] === E.id && F[i] + m[i] < bd) { bd = F[i] + m[i]; aim = i; }
    if (aim >= 0) aims.push({ s: 3 + (E.id === M.parent ? 1 : 0) + Math.min(2, odds / 8), i: aim });
  }
  // outweighed, a patient mind walls off the nearest front
  const over = S.minds.find(E => E && E.alive && E.id !== k && !atPeace(S, M, E) && E.mass > M.mass * 1.15);
  if (over && lean(S, M) === CRUST && inner.taste(S, k, 'wall')) { let at = -1, bd = 1e9; for (let n = 0; n < 400; n++) { const i = src[rint(S, src.length)][0]; if (S.s[i] === CRUST || Math.hypot(X(i) - nuc.x, Y(i) - nuc.y) < 8) continue; const e = getB(S, over.nuc), q = Math.hypot(X(i) - e.x, Y(i) - e.y); if (q < bd) { bd = q; at = i; } } if (at >= 0) aims.push({ s: 5, i: at, wall: true }); }
  if (S.town && M.mass > 110) { const i = town.target(S, F); if (i >= 0) aims.push({ s: 3.2, i }); } // it hates what you hated
  // a beaten mind in reach gets everything, so that games end
  const prey = !S.lesson && S.minds.find(E => E && E.alive && E.id !== k && !atPeace(S, M, E) && E.cells < 200 && M.mass > E.mass * 6 && F[getB(S, E.nuc).i] < 40 && (S.t > DIFF[S.diff].truce || M.parent || E.parent));
  if (prey) { const e = getB(S, prey.nuc); if (!M.pulls.some(p => p.x === e.x && p.y === e.y)) { M.pulls = []; setPull(S, k, e.x, e.y, inner.taste(S, k, 'strike')); } M.pulls.length = 1; }
  // feed
  let best = null;
  for (let n = 0; n < 500 && !prey; n++) {
    const i = rint(S, N); if (F[i] > 45 || o[i] === k || ter[i] === ROCK || (o[i] && near(o[i]))) continue;
    let v = 0.7;
    if (org[i] > 1) v = org[i] * 0.55;
    if (ore[i] > 1) v = M.min < 70 ? 11 : 4;
    if (ter[i] === VENT) v = M.heat < 50 ? 10 : 3;
    if (ter[i] === LODE) v = 12;
    if (ter[i] === BRINE) v = 0.2;
    if (o[i]) v *= 0.35;
    const s = v / (F[i] + 4);
    if (s > 0.02) (best = best || []).push({ s, i });
  }
  for (const h of S.husks) if (!prey && !h.by && F[h.i] < 40) (best = best || []).push({ s: 14 / (F[h.i] + 4), i: h.i });
  if (best) { best.sort((a, b) => b.s - a.s); aims.push(...best.slice(0, 12)); }
  aims.sort((a, b) => b.s - a.s);
  for (const a of prey ? [] : aims) {
    const urgent = a.s >= 3;
    if (M.pulls.some(p => Math.hypot(p.x - X(a.i), p.y - Y(a.i)) < 6)) continue;
    if (M.pulls.length >= max) { if (!urgent) break; if (M.pulls.some(p => p.urgent)) break; M.pulls.shift(); }
    if (setPull(S, k, X(a.i), Y(a.i), a.s === 9 ? 0 : inner.taste(S, k, a.wall ? 'wall' : a.s === 8 ? 'guard' : urgent ? 'strike' : 'feed')).ok) M.pulls[M.pulls.length - 1].urgent = urgent;
    if (M.pulls.length >= max && !urgent) break;
  }
  plan(S, k, F);
  // grow organs
  const have = t => S.buildings.reduce((n, b) => n + (b.owner === k && b.type === t), 0);
  const size = M.cells;
  const wish = [['digester', 1 + size / 260], ['ganglion', size > 90 ? 1 + size / 700 : 0], ['heart', size > 110 ? size / 260 : 0],
    ['spire', size > 130 ? (M.temper === 'vengeful' ? size / 160 : size / 320) : 0], ['carapace', size > 220 ? size / 500 : 0]];
  for (const [type, want] of wish) {
    if (have(type) >= Math.floor(want) || have(type) > 6) continue;
    const C = cost(S, k, type); if (M.min < C.min || M.heat < C.heat) break;
    let at = -1, bv = -1;
    for (let n = 0; n < 40; n++) {
      const i = src[rint(S, src.length)][0]; if (m[i] < 1.5 || canPlace(S, k, type, i)) continue;
      let v = rnd(S);
      if (type === 'digester') for (let e = 0; e < 40; e++) { const x = X(i) + rint(S, 9) - 4, y = Y(i) + rint(S, 9) - 4; if (inside(x, y)) { const j = y * W + x; v += (org[j] > 1 ? 0.6 : 0) + (ore[j] > 1 ? 1.4 : 0) + (ter[j] === VENT ? 1 : ter[j] === LODE ? 1.8 : 0); } }
      if (type === 'spire') v += Math.hypot(X(i) - nuc.x, Y(i) - nuc.y) * 0.1;
      if (v > bv) { bv = v; at = i; }
    }
    if (at >= 0) build(S, k, type, at);
    break;
  }
  // stoke what is useful now, and keep some heat back for growing
  const foeNear = b => { for (let n = 0; n < 60; n++) { const x = b.x + rint(S, 17) - 8, y = b.y + rint(S, 17) - 8; if (inside(x, y) && o[y * W + x] && o[y * W + x] !== k) return true; } return false; };
  const lost = S.pieces.some(p => p.owner === k);
  const will = DIFF[S.diff].stoke;
  for (const b of S.buildings) if (b.owner === k && b.prog >= 1)
    b.stoke = will > (b.type === 'digester' || b.type === 'heart' || b.type === 'nucleus' ? 1 : 0) && (b.type === 'spire' || b.type === 'carapace' ? M.heat > 12 && foeNear(b) : b.type === 'ganglion' ? lost && M.heat > 12 : M.heat > (b.type === 'nucleus' ? 130 : 85));
  if (!M.research) { const can = Object.keys(TECH).filter(id => !canResearch(S, k, id)); if (can.length && M.min > 80) research(S, k, pick(S, can)); }
}

/* ---------- ending ---------- */
function judge(S) {
  if (S.over || S.lesson || S.town || S.tick % 10) return;
  const you = S.minds[1], rivals = S.minds.some(M => M && M.alive && M.id !== 1);
  if (!rivals && !S.pieces.length && you.cells >= S.land * T.GOAL) S.over = { won: true };
}

/* ---------- save and load ---------- */
function save(S) {
  const o = {};
  for (const k in S) o[k] = ArrayBuffer.isView(S[k]) ? { ta: S[k].constructor.name, v: Array.from(S[k], v => Math.round(v * 100) / 100) } : S[k];
  o.ev = []; o.minds = S.minds.map(M => M && Object.assign({}, M, { pulls: M.pulls.map(p => ({ x: p.x, y: p.y, t: p.t, n: p.n, strain: p.strain, raid: p.raid, urgent: p.urgent })) }));
  if (S.town) o.town = Object.assign({}, S.town, { home: null, away: null, scent: null, dirty: true }); // worked out again on loading
  return JSON.parse(JSON.stringify(o));
}
function load(o) {
  const S = Object.assign({}, o), types = { Uint8Array, Int16Array, Float32Array, Int32Array };
  for (const k in S) if (S[k] && S[k].ta) S[k] = types[S[k].ta].from(S[k].v);
  S.s = S.s || new Uint8Array(N); S.raid = S.raid || new Uint8Array(N); S.bane = S.bane || new Float32Array(N); S.baneBy = S.baneBy || new Uint8Array(N); S.gnawed = S.gnawed || {}; S.husks = S.husks || []; S.offers = S.offers || []; S.org0 = S.org0 || S.org.slice();
  for (const M of S.minds) if (M) { for (const f of ['mem', 'own', 'deeds']) M[f] = M[f] || {}; M.line = M.line || (M.parent ? 1 : M.id); }
  scent = null; aura(S);
  for (const M of S.minds) if (M) for (const p of M.pulls.splice(0)) { setPull(S, M.id, p.x, p.y, p.strain); const q = M.pulls[M.pulls.length - 1]; q.t = p.t; q.n = p.n || q.n; }
  return S;
}

// What a step keeps outside the state: the smell shears follow, and the reach of organs. A player's save does without them and
// works them out again a moment later. Playtests need them to go back to a moment exactly (eval/world.js).
const residue = {
  take: () => ({ scent: scent && scent.slice(), eat: eatMul.slice(), flow: flowMul.slice(), def: defMul.slice() }),
  put(r) { scent = r.scent && r.scent.slice(); eatMul.set(r.eat); flowMul.set(r.flow); defMul.set(r.def); },
};
const inner = { residue, taste, rnd, pick, distField, kill, did, defMul, NB4, NB8, perish, repath, clearMind, setTown(t) { town = t; } }; // for town.js
Object.assign(root, { inner, W, H, N, DT, INF, GROUND, ROCK, BRINE, VENT, LODE, T, STRAINS, FORMS, CRUST, ACID, QUICK, DIFF, FACILITIES, STOKE, TECH, PAIRS, OTHER, HUSK, MEMORY, LESSON, YOUNG, HOME, TEMPERS, THROW, X, Y, inside, line,
  newGame, newLesson, regrow, letGo, grip, learning, sends, lessons, level, step, setPull, setStrain, movePull, clearPull, nextMove, route, maxPulls, stoke, dissolve, refund, useHusk, heir, thoughts, temperOf, atPeace, cost, canPlace, build, canResearch, research, cut, throwCost, canThrow, throwTar, release, canStrain, canEvolve, evolve, ripe, addQuake, weakLinks, count, getB, save, load });
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.Sim = {}));
