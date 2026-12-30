// node test.js          checks the rules, then plays whole games with scripted players. For balance runs see play.js.
// node test.js 2/3      only the second third of it, so that three can run at once. Together the parts are everything.
const assert = require('assert');
const G = require('./sim.js');
const run = (S, sec) => { for (let i = 0; i < sec * 10 && !S.over; i++) G.step(S); };
const quiet = S => { S.nests = []; S.fauna = []; S.quakeIn = 1e9; S.minds[2].ai = false; S.minds[2].pulls = []; return S; };
const at = (x, y) => y * G.W + x;
const nucOf = (S, k) => G.getB(S, S.minds[k].nuc);
let passed = 0;
const [part, parts] = (process.argv[2] || '1/1').split('/').map(Number); let turn = 0; const mine = () => turn++ % parts === part - 1;
const check = (name, fn) => { if (!mine()) return; fn(); passed++; console.log('ok   ' + name); };

// Two blobs joined by a one-cell bridge, on open ground
function bridged() {
  const S = quiet(G.newGame(5, 'standard')), n = nucOf(S, 1);
  for (let y = n.y - 8; y <= n.y + 8; y++) for (let x = n.x - 8; x <= n.x + 24; x++) if (G.inside(x, y)) { const i = at(x, y); S.ter[i] = 0; S.org[i] = S.ore[i] = 0; }
  for (let x = n.x; x <= n.x + 20; x++) { S.o[at(x, n.y)] = 1; S.m[at(x, n.y)] = 3; }
  for (let y = -3; y <= 3; y++) for (let x = 14; x <= 20; x++) { S.o[at(n.x + x, n.y + y)] = 1; S.m[at(n.x + x, n.y + y)] = 3; }
  G.step(S); return { S, n };
}

check('tar flows to a pull and stays in one piece', () => {
  const S = quiet(G.newGame(5, 'standard')), n = nucOf(S, 1), before = S.minds[1].cells;
  G.setPull(S, 1, n.x + 8, n.y); run(S, 25);
  assert.equal(S.o[at(n.x + 8, n.y)], 1); assert(S.minds[1].cells > before); assert.equal(S.pieces.length, 0);
});
check('two pulls in different directions both arrive', () => {
  const S = quiet(G.newGame(5, 'standard')), n = nucOf(S, 1);
  for (let y = n.y - 9; y <= n.y + 9; y++) for (let x = n.x - 8; x <= n.x + 24; x++) { const i = at(x, y); S.ter[i] = 0; S.org[i] = S.ore[i] = 0; }
  G.setPull(S, 1, n.x + 20, n.y); G.setPull(S, 1, n.x + 4, n.y - 7); run(S, 45);
  assert.equal(S.o[at(n.x + 20, n.y)], 1); assert.equal(S.o[at(n.x + 4, n.y - 7)], 1);
});
check('a weak link is reported on the bridge', () => {
  const { S, n } = bridged(); const w = G.weakLinks(S, 1, 20);
  assert(w.some(c => c.i === at(n.x + 9, n.y)));
});
check('a severed piece drifts, then wakes as a rival with your adaptations', () => {
  const { S, n } = bridged(); S.minds[1].tech.caustic = true;
  assert.equal(S.pieces.length, 0);
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.step(S);
  assert.equal(S.pieces.length, 1); assert(S.pieces[0].left > 13);
  run(S, 12); assert.equal(S.minds.filter(m => m && m.alive).length, 2, 'still yours before the time runs out');
  run(S, 4);
  const R = S.minds.find(m => m && m.parent === 1); assert(R && R.alive && R.tech.caustic && nucOf(S, R.id));
  assert.equal(S.o[at(n.x + 17, n.y)], R.id);
});
check('rejoining in time keeps it yours', () => {
  const { S, n } = bridged(); G.setPull(S, 1, n.x + 12, n.y);
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 20);
  assert.equal(S.pieces.length, 0); assert.equal(S.woken, 0); assert.equal(S.o[at(n.x + 17, n.y)], 1);
});
check('a ganglion in the piece buys 20 more seconds', () => {
  const { S, n } = bridged(); S.minds[1].min = S.minds[1].heat = 200;
  assert(G.build(S, 1, 'ganglion', at(n.x + 17, n.y)).ok); run(S, 13);
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.step(S); assert(S.pieces[0].left > 33);
});
check('deep roots bridge a small gap', () => {
  const { S, n } = bridged(); S.minds[1].tech.roots = true;
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 20);
  assert.equal(S.woken, 0); assert.equal(S.o[at(n.x + 17, n.y)], 1);
});
check('a fissure can sever you', () => {
  const { S, n } = bridged(); G.addQuake(S, n.x + 9, n.y, Math.PI / 2, 8); run(S, 7.3); assert.equal(S.pieces.length, 1);
});
check('taking a nucleus folds that mind into yours', () => {
  const { S, n } = bridged(); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 16);
  const R = S.minds.find(m => m && m.parent === 1); R.ai = false; R.pulls = [];
  for (let i = 0; i < G.N; i++) if (S.o[i] === 1) S.m[i] = 10;
  nucOf(S, R.id); const r = nucOf(S, R.id); G.setPull(S, 1, r.x, r.y);
  for (let t = 0; t < 1200 && R.alive; t++) { S.m[n.i] = 10; for (const i of [n.i + 1, n.i + 2]) S.m[i] = 10; G.step(S); }
  assert(!R.alive); assert.equal(S.o[r.i], 1);
});
// Two minds facing each other late in the game, with mineral to spend
function late() {
  const S = quiet(G.newGame(5, 'standard')), n = nucOf(S, 1), r = nucOf(S, 2); S.t = G.THROW.from + 1; S.minds[1].min = 5000;
  for (let i = 0; i < G.N; i++) if (S.o[i] === 1 || (S.ter[i] !== G.ROCK && Math.hypot(G.X(i) - n.x, G.Y(i) - n.y) < 7)) { S.o[i] = 1; S.m[i] = 10; } G.step(S); return { S, n, r };
}
check('a throw waits for its minute, its price and its target', () => {
  const { S } = late(), M = S.minds[1]; assert.equal(G.canThrow(S, 1, 2), null);
  S.t = G.THROW.from - 5; assert(/minute 8/.test(G.canThrow(S, 1, 2))); S.t = G.THROW.from + 1;
  M.min = 999; assert(/mineral/.test(G.canThrow(S, 1, 2))); M.min = 5000; assert(G.throwTar(S, 1, 1).err); assert(G.throwTar(S, 1, 5).err);
  S.minds[2].close = true; assert(/on your side/.test(G.canThrow(S, 1, 2))); S.minds[2].close = false;
  assert(G.throwTar(S, 1, 2).ok); assert.equal(M.min, 4000); assert.equal(G.throwCost(S, 1), 1500); assert(/in the air/.test(G.canThrow(S, 1, 2)));
});
check('thrown tar gives its warning, then lands round the nucleus, cut off, and takes no more than it carries', () => {
  const { S, r } = late(); S.minds[2].think = 1e9; G.throwTar(S, 1, 2); run(S, 6.5); assert.equal(S.o[r.i + 2], 2); for (let i = 0; i < G.N; i++) if (S.o[i] === 1) S.s[i] = 2; const before = S.minds[1].mass, theirs = S.minds[2].mass; run(S, 0.8);
  assert.equal(S.o[r.i + 2], 1); assert.equal(S.s[r.i + 2], 0, 'it lands plain'); assert(S.pieces.some(p => p.owner === 1)); assert(before - S.minds[1].mass < G.THROW.most + 5); assert(S.minds[1].mass + S.minds[1].loose * 14 > 0 && S.minds[2].mass < theirs);
  assert(S.ev.some(e => e.k === 'thrown' && e.by === 1 && e.to === 2) && S.ev.some(e => e.k === 'landed')); assert.equal(S.throws.length, 0);
});
check('deep tar round a nucleus swallows a full throw, and thin tar does not, sooner with a pull on it', () => {
  const fall = (depth, pull) => { const { S, r } = late(); if (pull) G.setPull(S, 1, r.x, r.y); G.throwTar(S, 1, 2); run(S, 6.9); for (let i = 0; i < G.N; i++) if (S.o[i] === 2) S.m[i] = depth; for (let t = 1; t <= 20; t++) { run(S, 1); if (!S.minds[2].alive) return t; } return 99; };
  assert.equal(fall(8, true), 99); assert.equal(fall(8, false), 99); const alone = fall(1, false), pulled = fall(1, true); assert(pulled < alone && alone <= 20, `${pulled} ${alone}`);
});
check('a rival that is thrown at pulls home, and rivals throw too', () => {
  const { S, r } = late(); S.minds[2].ai = true; G.throwTar(S, 1, 2); run(S, 1.2); assert(S.minds[2].pulls.length === 1 && S.minds[2].pulls[0].x === r.x && S.minds[2].pulls[0].y === r.y);
  const B = late().S; B.minds[1].min = 0; B.minds[2].ai = true; B.minds[2].min = 1000; for (let i = 0; i < G.N; i++) if (B.o[i] === 2) B.m[i] = 12; run(B, 2); assert(B.ev.some(e => e.k === 'thrown' && e.by === 2 && e.to === 1));
});
check('a throw survives saving, costs nothing if its target is gone, and stays out of the campaign', () => {
  const { S } = late(); G.throwTar(S, 1, 2); run(S, 2); const L = G.load(JSON.parse(JSON.stringify(G.save(S)))); assert.equal(L.throws.length, 1); assert(Math.abs(L.throws[0].in - S.throws[0].in) < 0.01);
  S.minds[2].alive = false; run(S, 0.2); assert.equal(S.throws.length, 0); assert(S.minds[1].min >= 5000); assert.equal(S.minds[1].threw, 0);
  const C = require('./town.js').newChapter(0, 'standard'); C.t = 999; C.minds[1].min = 9999; assert(G.canThrow(C, 1));
});
const grown = (S, k, type, i) => { S.minds[k].min = S.minds[k].heat = 500; const r = G.build(S, k, type, i); assert(r.ok, r.err); const b = G.getB(S, S.b[i]); b.prog = 1; return b; };
// A wall of rival tar five cells from your spire
function facing() {
  const { S, n } = bridged(); const spire = grown(S, 1, 'spire', at(n.x + 9, n.y));
  for (let i = 0; i < G.N; i++) if (S.o[i] === 1 && i % G.W > n.x + 9) { S.o[i] = 0; S.m[i] = 0; }
  const foe = at(n.x + 14, n.y); S.o[foe] = 2; S.m[foe] = 9; S.d[foe] = 0;
  return { S, n, spire, foe };
}
check('a spire leaves rivals alone until it is stoked, and pays heat to hit them', () => {
  let { S, spire, foe } = facing(); S.minds[1].heat = 50; run(S, 3); assert.equal(S.shots.length, 0); assert.equal(S.minds[1].heat, 50);
  assert(G.stoke(S, 1, spire.id).on); S.o[foe] = 2; S.m[foe] = 9; S.d[foe] = 0; run(S, 1); assert(S.m[foe] < 8 && S.minds[1].heat < 50);
});
check('stoked organs go cold when the heat runs out, and relight', () => {
  const { S, n } = bridged(), h = grown(S, 1, 'heart', at(n.x + 4, n.y)); S.minds[1].heat = 1; G.stoke(S, 1, h.id); run(S, 1); assert(h.lit);
  run(S, 2); assert(!h.lit && h.stoke && S.minds[1].heat === 0); S.minds[1].heat = 20; run(S, 0.5); assert(h.lit);
});
check('a stoked ganglion halves the pace of drifting', () => {
  const { S, n } = bridged(), g = grown(S, 1, 'ganglion', at(n.x + 4, n.y)); G.stoke(S, 1, g.id); run(S, 0.3);
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 20); assert.equal(S.woken, 0); run(S, 10); assert.equal(S.woken, 1);
});
check('choosing one adaptation of a pair turns the other down', () => {
  const { S, n } = bridged(); grown(S, 1, 'ganglion', at(n.x + 4, n.y)); assert(G.research(S, 1, 'caustic').ok);
  assert.equal(G.canResearch(S, 1, 'basalt'), 'Turned down'); run(S, 21); assert(S.minds[1].tech.caustic); assert.equal(G.canResearch(S, 1, 'basalt'), 'Turned down');
});
check('a woken piece grows what you turned down, and taking it teaches you', () => {
  const { S, n } = bridged(); S.minds[1].tech.caustic = true; G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 15);
  const R = S.minds.find(m => m && m.parent === 1); assert.equal(R.research.id, 'basalt'); R.ai = false; R.pulls = [];
  R.research.t = 74.5; run(S, 1); assert(R.tech.basalt);
  const r = nucOf(S, R.id); r.hp = 0.01; G.setPull(S, 1, r.x, r.y); // a young piece is only burned if you pull onto it
  for (let t = 0; t < 50 && R.alive; t++) { S.m[r.i] = 0.25; for (const j of [r.i + 1, r.i - 1, r.i + G.W, r.i - G.W]) { S.o[j] = 1; S.m[j] = 10; S.d[j] = 0; } G.step(S); }
  assert(!R.alive && S.minds[1].tech.basalt && S.minds[1].tech.caustic);
});
check('ore runs out, a lode does not', () => {
  const { S, n } = bridged(), a = at(n.x + 17, n.y), b = at(n.x + 17, n.y + 2); S.ore[a] = 1; S.ter[b] = G.LODE; run(S, 20); assert.equal(S.ore[a], 0);
  const was = S.minds[1].min; run(S, 10); assert(S.minds[1].min > was + 0.6);
});
check('a husk asks once, and listening adds a pull', () => {
  const { S, n } = bridged(); S.husks = [{ i: at(n.x + 17, n.y), x: n.x + 17, y: n.y, by: 0 }]; run(S, 1); assert.equal(S.offers.length, 1);
  G.useHusk(S, 1, 'listen'); run(S, 1); assert.equal(S.offers.length, 0); assert.equal(G.maxPulls(S, 1), 3);
});
check('with every pull in use, a new one moves a full one first', () => {
  const S = quiet(G.newGame(5, 'standard')), n = nucOf(S, 1); G.setPull(S, 1, n.x + 6, n.y); G.setPull(S, 1, n.x, n.y); run(S, 0.2);
  S.minds[1].pulls[1].fill = 1; const keep = S.minds[1].pulls[0]; const r = G.setPull(S, 1, n.x, n.y + 5); assert.equal(r.moved, 2); assert(S.minds[1].pulls.includes(keep));
});
/* ---------- strains ---------- */
const { CRUST, ACID, QUICK } = G;
const paint = (S, k, strain, test) => { let n = 0; for (let i = 0; i < G.N; i++) if (S.o[i] === k && test(G.X(i), G.Y(i))) { S.s[i] = strain; n++; } return n; };
check('tar stays plain and mineral is not spent unless you ask for a strain', () => {
  const { S, n } = bridged(); S.minds[1].min = 500; G.setPull(S, 1, n.x + 17, n.y); run(S, 10); assert.equal(S.s.reduce((a, b) => a + b, 0), 0); assert(S.minds[1].min >= 500);
});
check('a pull with a strain turns the tar around it for 2 mineral a cell, and never takes your last 60', () => {
  const { S, n } = bridged(), M = S.minds[1]; M.min = 100; G.setPull(S, 1, n.x + 17, n.y, QUICK); run(S, 12);
  const c = S.s.filter(q => q === QUICK).length; assert.equal(c, 20); assert.equal(Math.round(M.min), 60); assert.equal(S.s[at(n.x + 17, n.y)], QUICK);
});
check('Crust sets: it does not flow away, and holds far longer than plain tar', () => {
  const { S, n } = bridged(); paint(S, 1, CRUST, x => x >= n.x + 14); G.setPull(S, 1, n.x - 5, n.y); const sum = () => { let q = 0; for (let y = -3; y <= 3; y++) for (let x = 14; x <= 20; x++) q += S.m[at(n.x + x, n.y + y)]; return q; }, was = sum(); run(S, 10); assert(sum() > was * 0.8, `${sum()} of ${was}`);
  const last = strain => { const { S, n } = bridged(); S.minds[2].alive && (S.minds[2].pulls = []); for (let y = -3; y <= 3; y++) for (let x = 21; x <= 23; x++) { S.o[at(n.x + x, n.y + y)] = 2; S.m[at(n.x + x, n.y + y)] = 8; } S.d.fill(0); paint(S, 1, strain, x => x >= n.x + 14); let t = 0; while (S.o[at(n.x + 17, n.y)] === 1 && t < 120) { for (let y = -3; y <= 3; y++) for (let x = 21; x <= 23; x++) if (S.o[at(n.x + x, n.y + y)] === 2) S.m[at(n.x + x, n.y + y)] = 8; run(S, 0.5); t += 0.5; } return t; };
  const plain = last(0), crust = last(CRUST); assert(crust > plain * 1.8, `crust ${crust} s, plain ${plain} s`);
});
check('an Acid pull eats a way through rock that other pulls cannot take, but never the rim', () => {
  const ridge = () => { const { S, n } = bridged(); for (let y = 0; y < G.H; y++) for (let x = 22; x <= 23; x++) S.ter[at(n.x + x, y)] = G.ROCK; for (let y = -3; y <= 3; y++) for (let x = 24; x <= 30; x++) { const i = at(n.x + x, n.y + y); S.ter[i] = 0; S.org[i] = S.ore[i] = 0; } S.minds[1].min = 900; return { S, n }; };
  const a = ridge(), land = a.S.land; assert(G.setPull(a.S, 1, a.n.x + 27, a.n.y, ACID).ok); run(a.S, 60); assert.equal(a.S.o[at(a.n.x + 27, a.n.y)], 1); assert(a.S.land > land);
  const b = ridge(); G.setPull(b.S, 1, b.n.x + 27, b.n.y); run(b.S, 60); assert.notEqual(b.S.o[at(b.n.x + 27, b.n.y)], 1);
  assert(G.setPull(a.S, 1, 0, 0, ACID).err);
});
check('a severed piece of Quick follows your pulls, a plain one does not, and it wakes after 40 s', () => {
  const go = strain => { const { S, n } = bridged(); paint(S, 1, strain, x => x >= n.x + 13); for (let y = -3; y <= 3; y++) for (let x = 21; x <= 32; x++) { const i = at(n.x + x, n.y + y); S.ter[i] = 0; S.org[i] = S.ore[i] = 0; S.o[i] = S.m[i] = 0; } G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); S.minds[1].pulls = []; G.setPull(S, 1, n.x + 30, n.y); return { S, n }; };
  const q = go(QUICK); let there = 0; for (let t = 1; t <= 8 && !there; t++) { run(q.S, 1); if (q.S.o[at(q.n.x + 29, q.n.y)] === 1) there = t; } assert(there, 'raiders arrive'); assert(q.S.pieces.some(p => p.raid));
  const w = go(QUICK); w.S.minds[1].pulls = []; run(w.S, 38); assert.equal(w.S.woken, 0); run(w.S, 4); assert.equal(w.S.woken, 1);
  const p = go(0); run(p.S, 8); assert.notEqual(p.S.o[at(p.n.x + 29, p.n.y)], 1);
});
const evolved = form => { const b = bridged(), M = b.S.minds[1]; M.form = form; return b; };
check('you evolve once: after 5 minutes, with 300 cells turned and 1,500 mineral', () => {
  const { S } = bridged(), M = S.minds[1]; M.min = 1600; assert(/300/.test(G.canEvolve(S, 1, 'reef'))); M.turned2 = [0, 300, 0, 0]; assert.equal(G.canEvolve(S, 1, 'reef'), 'Too early'); S.t = 301; assert(/300/.test(G.canEvolve(S, 1, 'pack')));
  assert(G.evolve(S, 1, 'reef').ok); assert.equal(M.min, 100); assert.equal(G.canEvolve(S, 1, 'bastion'), 'Closed to you'); assert.equal(G.canEvolve(S, 1, 'reef'), 'Yours');
});
check('Reef walls grow coral', () => { const { S, n } = evolved('reef'); paint(S, 1, CRUST, x => x >= n.x + 14); S.minds[1].pulls = []; const was = S.org.reduce((a, b) => a + b, 0); run(S, 30); let near = 0; for (let y = -4; y <= 4; y++) near += S.org[at(n.x + 21, n.y + y)]; assert(near > 1, String(near)); });
check('a Bastion piece never wakes', () => { const { S, n } = evolved('bastion'); paint(S, 1, CRUST, x => x >= n.x + 13); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); run(S, 60); assert.equal(S.woken, 0); assert.equal(S.o[at(n.x + 17, n.y)], 1); assert(S.pieces[0].held); });
check('Pack raiders last 100 s', () => { const { S, n } = evolved('pack'); paint(S, 1, QUICK, x => x >= n.x + 13); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); G.step(S); assert(S.pieces[0].left > 98); });
const front = (S, n, m) => { for (let y = -3; y <= 3; y++) for (let x = 21; x <= 26; x++) { const i = at(n.x + x, n.y + y); S.o[i] = 2; S.m[i] = m; S.ter[i] = 0; S.d[i] = 0; } };
check('Sapper digests a rival organ for its mineral', () => {
  const { S, n } = evolved('sapper'); front(S, n, 0.4); paint(S, 1, ACID, x => x >= n.x + 14); for (let y = -3; y <= 3; y++) S.m[at(n.x + 20, n.y + y)] = 9; const i = at(n.x + 21, n.y); S.buildings.push({ id: 900, type: 'heart', i, x: n.x + 21, y: n.y, owner: 2, prog: 1, cd: 0 }); S.b[i] = 900; S.minds[1].hold = 1e6;
  const was = S.minds[1].min; run(S, 3); assert(!G.getB(S, 900)); assert(S.minds[1].min >= was + 90, `${S.minds[1].min} from ${was}`);
});
check('Blight poisons the ground Acid dies on, for others only', () => {
  const { S, n } = evolved('blight'), i = at(n.x + 19, n.y); S.s[i] = ACID; G.inner.kill(S, i); assert(S.bane[i] > 40); S.o[i] = 2; S.m[i] = 3; const j = at(n.x + 19, n.y + 2); S.bane[j] = 45; S.baneBy[j] = 1; const mine = S.m[j]; run(S, 3); assert(S.o[i] !== 2 || S.m[i] < 2.6); assert(S.m[j] > mine - 0.6);
});
check('Mimic raiders pass through rival tar unharmed', () => {
  const go = form => { const { S, n } = evolved(form); front(S, n, 9); for (let y = -3; y <= 3; y++) for (let x = 27; x <= 33; x++) { const i = at(n.x + x, n.y + y); S.ter[i] = 0; S.o[i] = S.m[i] = S.org[i] = S.ore[i] = 0; } paint(S, 1, QUICK, x => x >= n.x + 13); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); S.minds[1].pulls = []; G.setPull(S, 1, n.x + 31, n.y); let past = false; for (let t = 0; t < 10 && !past; t++) { run(S, 1); for (let y = -4; y <= 4; y++) for (let x = 27; x <= 34; x++) if (S.o[at(n.x + x, n.y + y)] === 1) past = true; } return past; };
  assert(go('mimic'), 'through'); assert(!go(null), 'and nobody else is');
});
check('raiders you let go stay loose beside you, even with Deep roots, and reach a rival', () => {
  const { S, n } = bridged(), M = S.minds[1]; M.tech.roots = true; S.minds[2].alive && (S.minds[2].pulls = []);
  for (let y = -8; y <= 8; y++) for (let x = 8; x <= 26; x++) { const i = at(n.x + x, n.y + y); if (S.b[i] < 0 && S.o[i] !== 2) { S.ter[i] = G.GROUND; S.o[i] = 1; S.m[i] = 5; S.d[i] = 0; S.s[i] = QUICK; } }
  G.setPull(S, 1, n.x + 17, n.y); const r = G.release(S, 1, n.x + 17, n.y); assert(r.ok, r.err); assert.equal(M.pulls.length, 0);
  run(S, 6); const p = S.pieces.find(p => p.owner === 1 && p.raid); assert(p && p.n > 40, `${p && p.n} cells loose after 6 s`);
});
check('Crust stands while its pull tends it, crumbles once the pull is gone, and Acid eats through it', () => {
  const left = tend => { const { S, n } = bridged(); for (let y = -3; y <= 3; y++) for (let x = 21; x <= 32; x++) { const i = at(n.x + x, n.y + y); if (S.o[i] === 2 && S.b[i] < 0) { S.o[i] = 0; S.m[i] = 0; } } S.minds[1].min = 0; if (tend) G.setPull(S, 1, n.x + 17, n.y, CRUST); const was = paint(S, 1, CRUST, (x, y) => Math.abs(x - n.x - 17) < 3 && Math.abs(y - n.y) < 3); run(S, 150); return S.s.filter(q => q === CRUST).length / was; };
  const bitten = strain => { const { S, n } = bridged(); S.minds[1].pulls = []; S.minds[2].pulls = []; paint(S, 1, CRUST, x => x >= n.x + 14); for (let y = -3; y <= 3; y++) for (let x = 21; x <= 23; x++) { const i = at(n.x + x, n.y + y); S.o[i] = 2; S.m[i] = 8; S.s[i] = strain; } const sum = () => { let q = 0; for (let i = 0; i < G.N; i++) if (S.o[i] === 1 && G.X(i) >= n.x + 14) q += S.m[i]; return q; }, was = sum(); run(S, 3); return was - sum(); };
  const acid = bitten(ACID), plain = bitten(0); assert(acid > plain * 2, `Acid took ${acid}, plain ${plain}`);
  const kept = left(true), gone = left(false); assert(kept > 0.8, `${kept} kept`); assert(gone < 0.6, `${gone} left untended`);
});
check('a nucleus is never strained, so a siege of Acid can end', () => {
  const { S, n } = bridged(); S.minds[1].min = 9000; S.t = 300; paint(S, 1, ACID, () => false); G.setPull(S, 1, n.x + 2, n.y, ACID); run(S, 20);
  assert(S.s.some((q, i) => q === ACID && S.o[i] === 1), 'nothing turned'); assert.strictEqual(S.s[n.i], 0);
});
check('strains and forms survive a save', () => { const { S, n } = evolved('reef'); paint(S, 1, ACID, x => x >= n.x + 14); G.setPull(S, 1, n.x + 17, n.y, ACID); const L = G.load(JSON.parse(JSON.stringify(G.save(S)))); assert.deepEqual([...L.s], [...S.s]); assert.equal(L.minds[1].pulls[0].strain, ACID); assert.equal(L.minds[1].form, 'reef'); run(L, 1); });
check('fresh ore feeds a digester for more than four minutes, then runs out', () => {
  const { S, n } = bridged(), a = at(n.x + 4, n.y); grown(S, 1, 'digester', at(n.x + 3, n.y)); S.ore[a] = G.T.ORE; const eat = G.T.EAT_ORE * 2.5;
  run(S, 1); assert(S.ore[a] < G.T.ORE && S.ore[a] >= G.T.ORE - eat * 1.2, 'eaten at the digester’s pace'); assert(G.T.ORE / eat > 240);
});
check('every map has lodes and husks out of reach of both starts', () => {
  for (let s = 1; s <= 20; s++) { const S = G.newGame(s * 31, 'standard'); assert(S.husks.length >= 2 && S.ter.filter(t => t === G.LODE).length >= 6, 'seed ' + s * 31); }
});
check('dissolving an organ returns half its mineral', () => {
  const { S, n } = bridged(), h = grown(S, 1, 'heart', at(n.x + 4, n.y)); const was = S.minds[1].min; assert.equal(G.dissolve(S, 1, h.id).got, 15); assert.equal(S.minds[1].min, was + 15);
});
// Cut the far blob loose and let it wake
function lost(organ) {
  const { S, n } = bridged(); if (organ) grown(S, 1, organ, at(n.x + 17, n.y));
  G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); run(S, 40); const R = S.minds.find(m => m && m.parent === 1); R.ai = false; R.pulls = []; return { S, n, R };
}
const fell = (S, k, by) => { const r = nucOf(S, k); r.hp = 0.01; if (by === 1) G.setPull(S, 1, r.x, r.y); for (let t = 0; t < 50 && nucOf(S, k) === r; t++) { S.m[r.i] = 0.25; for (const j of [r.i + 1, r.i - 1, r.i + G.W, r.i - G.W]) { S.o[j] = by; S.m[j] = 10; S.d[j] = 0; } G.step(S); } };
check('a piece earns memories from what it does, and taking it back makes them yours', () => {
  const { S, R } = lost(); assert.deepEqual(R.own, {}); R.deeds.feast = 1000; run(S, 1.5); assert(R.own.feast && R.mem.feast === 1); assert(!S.minds[1].mem.feast);
  fell(S, R.id, 1); assert(!R.alive); assert.equal(S.minds[1].mem.feast, 1);
});
check('a mind grows two adaptations alone, and one more for each memory', () => {
  const { S, n } = bridged(), M = S.minds[1]; grown(S, 1, 'ganglion', at(n.x + 4, n.y));
  for (const id of ['film', 'caustic']) { M.min = M.heat = 500; assert(G.research(S, 1, id).ok); run(S, 21); assert(M.tech[id]); }
  M.min = M.heat = 500; assert.equal(G.canResearch(S, 1, 'bloom'), 'Needs a memory'); M.mem.far = 1; assert(G.research(S, 1, 'bloom').ok); run(S, 21); assert.equal(G.canResearch(S, 1, 'choir'), 'Needs a memory');
});
check('a piece taken before it has lived brings nothing', () => { const { S, R } = lost(); fell(S, R.id, 1); assert(!R.alive); assert.deepEqual(S.minds[1].mem, {}); });
check('minds that were never you cannot be read', () => {
  const { S } = bridged(), R = S.minds[2]; R.own.feast = true; fell(S, 2, 1); assert(!R.alive); assert(!S.minds[1].mem.feast);
});
check('Dominion adds a pull', () => { const { S } = bridged(); S.minds[1].mem.crown = 2; assert.equal(G.maxPulls(S, 1), 4); });
check('if your nucleus falls you wake in your lost piece, with its memories', () => {
  const { S, R } = lost(); R.mem.blood = 1; const seat = nucOf(S, R.id).i, id = R.id; assert.equal(G.heir(S), R);
  fell(S, 1, 2); assert.equal(S.over, null); assert.equal(nucOf(S, 1).i, seat); assert.equal(S.o[seat], 1); assert(!S.minds[1].ai && S.minds[1].mem.blood === 1); assert(!S.minds[id].alive);
  run(S, 5); assert(S.minds[1].cells > 0); G.setPull(S, 1, 40, 40);
});
check('without kin, losing your nucleus ends it', () => { const { S } = bridged(); fell(S, 1, 2); assert(S.over && !S.over.won); });
check('a young piece leaves you alone unless it woke vengeful', () => {
  const a = lost('digester'), b = lost('spire'); assert.equal(a.R.temper, 'hungry'); assert.equal(b.R.temper, 'vengeful');
  assert(G.atPeace(a.S, a.R, a.S.minds[1])); assert(!G.atPeace(b.S, b.R, b.S.minds[1])); a.S.t += G.YOUNG; assert(!G.atPeace(a.S, a.R, a.S.minds[1]));
});
// Let go of the far blob on purpose, with an organ in it so that its temper is known, and leave it to wake
function letLoose(organ = 'digester') {
  const { S, n } = bridged(); grown(S, 1, organ, at(n.x + 17, n.y)); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); return { S, n };
}
check('a cut you made stays open however much tar presses on it, until you pull onto the piece', () => {
  const press = (S, n) => { for (let i = 0; i < G.N; i++) if (S.o[i] === 1 && !(S.d[i] > 0) && G.X(i) > n.x + 2) S.m[i] = 9; };
  const a = letLoose(); for (let t = 0; t < 120; t++) { press(a.S, a.n); G.step(a.S); assert.equal(a.S.pieces.length, 1, 'closed after ' + t / 10 + ' s'); }
  const c = letLoose(); G.setPull(c.S, 1, c.n.x + 24, c.n.y); run(c.S, 12); assert.equal(c.S.pieces.length, 1, 'a pull past the piece closed the cut');
  const e = letLoose(); let edge = 0; for (let i = 0; i < G.N; i++) if (e.S.o[i] === 1 && e.S.d[i] > 0 && G.Y(i) === e.n.y) edge = Math.max(edge, G.X(i)); G.setPull(e.S, 1, edge + 1, e.n.y); run(e.S, 12); assert.equal(e.S.pieces.length, 1, 'a pull right beside the piece closed the cut');
  const b = letLoose(); G.setPull(b.S, 1, b.n.x + 17, b.n.y); run(b.S, 13); assert.equal(b.S.pieces.length, 0); assert.equal(b.S.woken, 0); assert.equal(b.S.apart, null);
});
check('a click right beside a piece adrift, or on the count over it, pulls onto it, and one further off does not', () => {
  const { S, n } = letLoose(); run(S, 1); const on = g => { const i = at(g.x | 0, g.y | 0); return S.o[i] === 1 && S.d[i] > 0; }, p = S.pieces[0]; let edge = 0; for (let i = 0; i < G.N; i++) if (S.o[i] === 1 && S.d[i] > 0 && G.Y(i) === n.y) edge = Math.max(edge, G.X(i));
  assert(on(G.grip(S, 1, edge + 1.5, n.y + 0.5))); assert(on(G.grip(S, 1, p.x, p.y))); assert.deepEqual(G.grip(S, 1, edge + 4.5, n.y + 0.5), { x: edge + 4.5, y: n.y + 0.5 });
});
check('tar you win in a fight does not bridge a cut you are keeping open', () => {
  const { S, n } = letLoose(); run(S, 2); for (let y = n.y - 1; y <= n.y + 1; y++) { const i = at(n.x + 9, y); S.o[i] = 2; S.m[i] = 0.3; S.d[i] = 0; } for (let i = 0; i < G.N; i++) if (S.o[i] === 1) S.m[i] = 9;
  for (let t = 0; t < 80; t++) { G.step(S); assert.equal(S.pieces.length, 1, 'bridged after ' + t / 10 + ' s'); }
});
check('a young piece sends you tar by its size, without losing any, and stops when it turns', () => {
  const { S } = letLoose(); run(S, 16); const R = S.minds.find(m => m && m.parent === 1); R.ai = false; R.pulls = []; run(S, 0.1); assert(R.close);
  const own = R.mass, was = R.fed, n = R.cells; run(S, 10); assert(Math.abs((R.fed - was) / 10 - n * G.T.FEED) < n * G.T.FEED * 0.35, R.fed - was + ' from ' + n); assert(R.mass > own);
  S.ev = []; S.t = R.born + G.YOUNG - 0.5; run(S, 3); assert(!R.close && S.ev.filter(e => e.k === 'turned').length === 1); const end = R.fed; run(S, 5); assert.equal(R.fed, end);
});
check('pulling onto a young piece ends the feeding, and a vengeful one never feeds you', () => {
  const { S } = letLoose(); run(S, 16); const R = S.minds.find(m => m && m.parent === 1), r = nucOf(S, R.id); R.ai = false; R.pulls = []; run(S, 0.1); assert(R.close); G.setPull(S, 1, r.x, r.y); run(S, 0.1); assert(!R.close);
  G.clearPull(S, 1, 0); run(S, 0.1); assert(R.close); const v = letLoose('spire'); run(v.S, 20); const V = v.S.minds.find(m => m && m.parent === 1); assert.equal(V.temper, 'vengeful'); assert.equal(V.fed, 0);
});
check('you and a young piece do not burn each other where you touch', () => {
  const touch = pull => { const { S, n } = letLoose(); run(S, 16); const R = S.minds.find(m => m && m.parent === 1); R.ai = false; R.pulls = []; const r = nucOf(S, R.id); for (let x = n.x + 1; x < n.x + 14; x++) { const i = at(x, n.y); S.o[i] = 1; S.m[i] = 4; S.d[i] = 0; } if (pull) G.setPull(S, 1, r.x, r.y); run(S, 0.1); const c = R.cells; run(S, 10); return c - R.cells; };
  assert(touch(false) <= 0); assert(touch(true) > 5);
});
check('a piece let go on purpose without an organ never wakes vengeful', () => {
  for (let s = 0; s < 24; s++) { const { S, n } = bridged(); S.r = s * 977; G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); run(S, 14.5); const R = S.minds.find(m => m && m.parent === 1); assert(R && R.temper !== 'vengeful'); }
});
check('the same map plays out the same way, whatever was played before it', () => {
  const end = () => { const S = G.newGame(3, 'standard'); S.minds[1].ai = true; run(S, 90); return [S.minds[1].cells, S.minds[1].mass, S.fauna.length].join(); };
  const a = end(); run(G.newGame(8, 'fractious'), 40); assert.equal(end(), a);
});
check('a loaded game carries on', () => {
  const S = G.newGame(9, 'standard'); run(S, 30); const L = G.load(G.save(S)); run(L, 30);
  assert(L.minds[1].cells > 0 && Math.abs(L.t - 60) < 0.2);
});

check('a fissure breaks firm tar but not deep tar', () => {
  for (const [m, n] of [[4.5, 1], [5.2, 0]]) { const { S, n: u } = bridged(); G.addQuake(S, u.x + 9, u.y, Math.PI / 2, 8); run(S, 6.8); for (let x = 7; x < 12; x++) S.m[at(u.x + x, u.y)] = m; run(S, 0.5); assert.equal(S.pieces.length, n, 'depth ' + m); }
});
check('cutting off a piece lets go of the pulls that would drag you back into it', () => {
  const { S, n } = bridged(); G.setPull(S, 1, n.x + 17, n.y); G.setPull(S, 1, n.x - 5, n.y); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); assert.equal(G.letGo(S, 1), 1); assert.equal(S.minds[1].pulls.length, 1); run(S, 16); assert.equal(S.woken, 1);
});
// Does what each card of the tutorial says, a couple of seconds after it appears
function lesson(slip) {
  const { STEPS } = require('./guide.js'), S = G.newLesson(), L = G.LESSON, c = { tool: 'pull', weak: [] }, seen = [];
  const cut = () => { G.cut(S, 1, L.gap[0], L.gap[1] - 3, L.gap[0], L.gap[1] + 3); G.letGo(S, 1); }, loose = () => S.pieces.some(p => p.owner === 1), kid = () => S.minds.find(m => m && m.alive && m.id !== 1);
  const DO = { pull: () => G.setPull(S, 1, ...L.coral), share: () => G.setPull(S, 1, ...L.ore), move: () => G.movePull(S, 1, 0, ...L.vent),
    organ: () => assert(G.build(S, 1, 'digester', at(L.ore[0] + 1, L.ore[1])).ok), stoke: () => G.stoke(S, 1, S.buildings.find(b => b.type === 'digester').id, true), reach: () => G.setPull(S, 1, ...L.far), cut,
    rejoin: () => slip || G.setPull(S, 1, ...L.far), let: cut, take: () => { for (let k = 0; k < 2; k++) { const b = nucOf(S, kid().id); G.setPull(S, 1, b.x, b.y); } } };
  for (let n = 0; n < STEPS.length;) {
    const s = STEPS[n], t0 = S.t; seen.push(s.id); if (s.enter) s.enter(S, c); let to = false;
    for (const f of ['title', 'text', 'todo']) { const v = typeof s[f] === 'function' ? s[f](S, c) : s[f]; if (f !== 'todo' || !s.next) assert(v && !/undefined|NaN/.test(v), s.id + ' ' + f + ': ' + v); }
    if (s.id === 'cut') assert(G.weakLinks(S, 1, 14).length, 'the card points at beads that are not there');
    if (s.next) { n++; continue; }
    while (!to) { if (Math.abs(S.t - t0 - 2) < 0.05 && DO[s.id]) DO[s.id](); G.step(S); if (s.mark) s.mark(S, c); s.todo(S, c); for (const e of S.ev) if (s.on) s.on(e, c); S.ev = []; to = s.done(S, c); assert(S.t - t0 < 100 && !S.over, 'stuck on ' + s.id); }
    if (process.env.V) console.log('       ' + s.id, (S.t - t0).toFixed(1) + ' s', S.minds.filter(m => m && m.alive).map(m => m.name + ' ' + m.cells + '/' + m.mass.toFixed(0)).join(', '));
    n = to === true ? n + 1 : STEPS.findIndex(q => q.id === to);
  }
  return { S, seen };
}
check('the tutorial can be played through by doing what it says', () => { const { S, seen } = lesson(); assert.equal(S.minds[1].mem.feast, 1); assert.equal(seen.length, require('./guide.js').STEPS.length); console.log('       ' + S.t.toFixed(0) + ' s of play'); });
check('missing the deadline in the tutorial moves on instead of getting stuck', () => { const { S, seen } = lesson(true); assert(!seen.includes('let')); assert.equal(S.minds[1].mem.feast, 1); });

/* ---------- campaign ---------- */
const C = require('./town.js');
// The bridged blobs, in a state with an empty town, so that walls and fire can be placed by hand
function besieged() {
  const { S, n } = bridged(); Object.assign(S, { wall: new Float32Array(G.N), wid: new Int16Array(G.N), fire: new Float32Array(G.N) });
  S.town = { n: 0, x: 100, y: 36, r: 6, all: [], units: [], bombs: [], flames: [], seen: false, said: {}, recruit: 1e9, raid: 1e9, lost: 0, fled: 0, fallen: 0, count: 1, out: at(n.x + 23, n.y), home: null, away: null }; return { S, n };
}
check('tar cannot enter a wall, and deep tar eats through it sooner', () => {
  const time = depth => { const { S, n } = besieged(), w = at(n.x + 21, n.y); S.wall[w] = 16; S.wid[w] = 1; let t = 0; while (S.wall[w] > 0 && t < 900) { S.m[at(n.x + 20, n.y)] = depth; assert.equal(S.o[w], 0); G.step(S); t++; } return t; };
  const thin = time(1.5), deep = time(8); assert(deep * 3 < thin && deep < 300, deep + ' ' + thin);
});
check('a pull past a wall gathers against it and then goes through', () => {
  const { S, n } = besieged(); for (let y = 0; y < G.H; y++) for (let x = n.x + 22; x < n.x + 24; x++) { const i = at(x, y); if (S.ter[i] !== 1) { S.wall[i] = 8; S.wid[i] = 1; } }
  for (let x = 20; x < 30; x++) S.ter[at(n.x + x, n.y)] = 0; assert(G.setPull(S, 1, n.x + 27, n.y).ok); run(S, 90); assert.equal(S.o[at(n.x + 27, n.y)], 1);
});
check('fire burns firm tar and creeps, deep tar smothers it, and the owner gets heat', () => {
  const burn = depth => { const { S, n } = besieged(), M = S.minds[1]; for (let i = 0; i < G.N; i++) if (S.o[i] === 1) S.m[i] = depth; const c = at(n.x + 17, n.y), h = M.heat; let lit = 0; C.ignite(S, c, 4); for (let t = 0; t < 50; t++) { G.step(S); lit = Math.max(lit, S.fire.reduce((a, f) => a + (f > 0), 0)); } return [lit, M.heat - h]; };
  const [a, ha] = burn(3), [b] = burn(8); assert(a > 2 && b === 1, a + ' ' + b); assert(ha > 0);
});
check('a piece that burns and lives learns Ember, and with it fire burns you 30% less', () => {
  const { S, n } = besieged(); G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); run(S, 16); const R = S.minds.find(m => m && m.parent === 1); R.ai = false; R.pulls = [];
  for (let t = 0; t < 900 && !R.own.ember; t++) { for (let i = 0; i < G.N; i++) if (S.o[i] === R.id) { S.m[i] = Math.max(S.m[i], 3); if (t % 40 === 0) C.ignite(S, i, 4); } G.step(S); }
  assert(R.own.ember && R.mem.ember === 1); fell(S, R.id, 1); assert.equal(S.minds[1].mem.ember, 1);
  const loss = e => { const { S, n } = besieged(), c = at(n.x + 17, n.y); S.minds[1].mem.ember = e; S.minds[1].rate = { mass: 0, min: 0, heat: 0 }; const h = S.minds[1].heat; C.ignite(S, c, 1); G.step(S); return S.minds[1].heat - h; }; assert(Math.abs(loss(1) / loss(0) - 0.7) < 0.01);
});
check('burning out ends the game, unless a lost piece is alive', () => {
  const end = kin => { const { S, n } = besieged(); if (kin) { G.cut(S, 1, n.x + 9, n.y - 3, n.x + 9, n.y + 3); G.letGo(S, 1); run(S, 16); S.minds.find(m => m && m.parent === 1).ai = false; }
    const seat = nucOf(S, 1); seat.hp = 0.01; for (let t = 0; t < 60 && !S.over && nucOf(S, 1) === seat; t++) { S.m[seat.i] = 0.25; C.ignite(S, seat.i, 4); G.step(S); } return S; };
  const a = end(false), b = end(true); assert(a.over && !a.over.won && a.over.by === 'The settlers'); assert.equal(b.over, null); assert(b.minds[1].cells > 5 && nucOf(b, 1));
});
check('every chapter can be founded at every difficulty, with its goal and its soldiers', () => {
  for (let n = 0; n < C.CHAPTERS.length; n++) for (const d of ['calm', 'standard', 'fractious']) { const S = C.newChapter(n, d), want = C.CHAPTERS[n]; assert.equal(S.town.all.filter(q => q.goal).length, 1); assert.equal(S.town.all.length, want.build.length, want.name); assert.equal(C.fighters(S).length, want.guards + want.lobbers); assert.equal(S.minds.filter(m => m && m.alive).length, 1); }
});
check('a saved chapter carries on, and the settlers leave rather than die', () => {
  const S = C.newChapter(0, 'standard'); S.minds[1].ai = true; run(S, 60); const L = G.load(JSON.parse(JSON.stringify(G.save(S)))); for (const f of ['wall', 'wid', 'fire']) assert(ArrayBuffer.isView(L[f])); L.minds[1].ai = true; const h = L.town.all.find(q => q.goal);
  for (let t = 0; t < 900 && !L.over; t++) { if (t % 10 === 0) { L.minds[1].think = 9; L.minds[1].pulls = []; G.setPull(L, 1, h.x, h.y); } run(L, 1); } assert(L.over && L.over.won && L.over.town);
});

function play(seed, diff, mins, temper) {
  const S = G.newGame(seed, diff); S.minds[1].ai = true; S.minds[1].temper = temper || null;
  const t0 = Date.now(), log = []; let cuts = 0;
  for (let k = 1; k <= mins && !S.over; k++) {
    run(S, 60); cuts += S.ev.filter(e => e.k === 'severed').length; S.ev = [];
    if (k % 3 === 0 || k === 1) log.push(`${k}m ` + S.minds.filter(m => m && m.alive).map(m => `${m.id === 1 ? 'YOU' : m.name}:${(m.cells / S.land * 100).toFixed(0)}%/${m.mass.toFixed(0)}/m${m.min.toFixed(0)}h${m.heat.toFixed(0)}t${Object.keys(m.tech).length}`).join(' '));
    for (let i = 0; i < G.N; i++) assert(Number.isFinite(S.m[i]) && (S.o[i] === 0) === (S.m[i] === 0), 'bad cell ' + i + ' ' + S.m[i] + ' ' + S.o[i]);
    for (const b of S.buildings) assert(S.b[b.i] === b.id && S.o[b.i] === b.owner, 'building out of step');
  }
  console.log(`seed ${seed} ${diff} ${temper || ''}: ${S.over ? (S.over.won ? 'WON' : 'LOST to ' + S.over.by) : 'undecided'} at ${(S.t / 60).toFixed(1)} min, ${cuts} cuts, ${S.woken} woken from you, ${((Date.now() - t0) / S.tick).toFixed(2)} ms/step`);
  console.log('   ' + log.join('\n   '));
  return S;
}
check('every checkpoint opens at the moment it is named for, and plays on', () => {
  const { STAGES, open } = require('./stages.js');
  for (const g of STAGES) {
    const S = open(g.id); assert(g.when(S), g.id + ' is not at its moment; run node stages.js ' + g.id); assert(!S.minds[1].ai && S.minds[1].cells > 0 && !S.over, g.id);
    const t = S.t; run(S, 20); assert(S.over || Math.abs(S.t - t - 20) < 0.2, g.id);
    for (let i = 0; i < G.N; i++) assert(Number.isFinite(S.m[i]) && (S.o[i] === 0) === (S.m[i] === 0), g.id + ' has a bad cell');
  }
});
check('committed play can win on calm', () => { // a scripted player on four maps; play.js has the longer runs
  const P = require('./play.js'); let won = 0;
  for (let s = 1; s <= 4; s++) { const r = P.run({ kind: 'game', style: 'steady', diff: 'calm', seed: s }); won += r.result === 'won'; console.log(`       seed ${s}: ${r.result} at ${r.min.toFixed(1)} min`); }
  assert(won >= 2);
});
if (mine()) play(3, 'standard', 12);
console.log(passed + ' checks passed');
