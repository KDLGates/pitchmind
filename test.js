// node test.js           checks the rules, then plays whole games with the rival AI in your seat
// node test.js balance   more games, for tuning
const assert = require('assert');
const G = require('./sim.js');
const run = (S, sec) => { for (let i = 0; i < sec * 10 && !S.over; i++) G.step(S); };
const quiet = S => { S.nests = []; S.fauna = []; S.quakeIn = 1e9; S.minds[2].ai = false; S.minds[2].pulls = []; return S; };
const at = (x, y) => y * G.W + x;
const nucOf = (S, k) => G.getB(S, S.minds[k].nuc);
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('ok   ' + name); };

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
check('save and load carry on identically', () => {
  const S = G.newGame(9, 'standard'); run(S, 30); const L = G.load(G.save(S)); run(L, 30);
  assert(L.minds[1].cells > 0 && Math.abs(L.t - 60) < 0.2);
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
// The rival AI in your seat expands but never commits. This stand-in does what a person would:
// grow for four minutes, then put most pulls on one rival nucleus at a time.
function focused(seed, diff) {
  const S = G.newGame(seed, diff), M = S.minds[1]; M.ai = true; S.cuts = 0;
  while (!S.over && S.t < 1500) {
    if (S.t > 240 && S.tick % 50 === 0 && nucOf(S, 1)) {
      const nuc = nucOf(S, 1), far = m => Math.hypot(nucOf(S, m.id).x - nuc.x, nucOf(S, m.id).y - nuc.y);
      const foe = S.minds.filter(m => m && m.alive && m.id !== 1).sort((a, b) => a.cells + far(a) * 4 - b.cells - far(b) * 4)[0];
      M.think = S.tick % 300 ? 6 : 0.1; // still builds and adapts now and then
      if (foe) { const b = nucOf(S, foe.id), n = G.maxPulls(S, 1); M.pulls = []; for (let i = 0; i < n - 1; i++) G.setPull(S, 1, b.x, b.y); }
    }
    G.step(S); for (const e of S.ev) if (e.k === 'severed') S.cuts++; S.ev = [];
  }
  return S;
}
const tell = (S, s, d) => `seed ${s} ${d}: ${S.over ? (S.over.won ? 'won' : 'lost') : 'undecided'} at ${(S.t / 60).toFixed(1)} min, ${S.cuts} cuts, ${S.woken} woken from you, ground ${(S.minds[1].cells / S.land * 100).toFixed(0)}%`;
if (process.argv[2] === 'balance') {
  for (const d of ['calm', 'standard', 'fractious']) for (let s = 1; s <= 8; s++) console.log(tell(focused(s, d), s, d));
  for (const [s, d] of [[1, 'calm'], [4, 'standard'], [6, 'fractious']]) play(s, d, 24);
} else {
  check('committed play usually wins on calm', () => {
    let won = 0; for (let s = 1; s <= 4; s++) { const S = focused(s, 'calm'); won += !!(S.over && S.over.won); console.log('       ' + tell(S, s, 'calm')); }
    assert(won >= 3);
  });
  play(3, 'standard', 12);
}
console.log(passed + ' checks passed');
