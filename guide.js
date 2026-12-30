/* What Pitchmind says to someone learning it: the playable tutorial, and the cards shown the first time
 * something happens in a real game. No DOM in here, so test.js can play the tutorial through.
 *
 * A step shows its title, text and a `todo` line, and points at `mark` on the map or `want` in the dock.
 * It ends when done() returns true, or the id of the step to jump to. `c` is scratch space for the lesson.
 */
(function (root) {
'use strict';
const Sim = typeof module !== 'undefined' && module.exports ? require('./sim.js') : window.Sim;
const { W, N, T, LESSON: L, MEMORY, TEMPERS, FACILITIES, HOME, YOUNG, THROW } = Sim;

const held = (S, [cx, cy], r) => { let n = 0; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r && S.o[(cy + y) * W + cx + x] === 1) n++; return n; };
const spot = ([x, y], r, label) => ({ x: x + 0.5, y: y + 0.5, r, label });
const has = (S, type) => S.buildings.find(b => b.owner === 1 && b.type === type);
const child = S => S.minds.find(m => m && m.alive && m.id !== 1);
const loose = S => S.pieces.find(p => p.owner === 1);
const across = S => { let n = 0; for (let i = 0; i < N; i++) if (S.o[i] === 1 && i % W > 63) n++; return n; };
const secs = n => `${Math.max(0, Math.ceil(n))} s`;
const heart = S => { const k = child(S), b = k && Sim.getB(S, k.nuc); return b && { x: b.x + 0.5, y: b.y + 0.5, r: 2.4 }; };
const CUT = { x0: L.gap[0] + 0.5, y0: L.gap[1] - 3, x1: L.gap[0] + 0.5, y1: L.gap[1] + 4 };

const STEPS = [
  { id: 'pull', title: 'Pull', tools: ['pull'], look: [43, 36],
    text: 'This pool of tar is you. The bright organ in it is your nucleus, which slowly makes more tar. You move by pulling: mark a place, and tar flows there.',
    todo: S => S.minds[1].pulls.length ? 'Your tar is on its way' : 'Click the coral',
    mark: () => spot(L.coral, 3.4, 'Coral feeds you'), done: S => held(S, L.coral, 2) >= 8 },
  { id: 'depth', title: 'Thin, firm and deep', tools: ['pull'], depth: true,
    text: 'You are one body, so tar that flows to a pull leaves the rest of you thin. Thin tar tears easily. Firm tar holds. Deep tar spreads outward by itself. When a pull’s ring closes, its pool is deep.',
    todo: S => { const p = S.minds[1].pulls[0]; return p ? `Wait for the ring to close: ${Math.min(100, Math.round(p.fill / 0.85 * 100))}%` : 'Click the coral to pull there again'; },
    mark: S => S.minds[1].pulls.length ? null : spot(L.coral, 3.4), done: (S, c) => { if (S.minds[1].pulls.some(p => p.fill > 0.85)) c.full = c.full || S.t; return c.full && S.t - c.full > 1.5; } },
  { id: 'depth2', title: 'That pool is deep', tools: ['pull'], depth: true, next: 'Next',
    text: 'It is spilling over its edges now, and the skin behind it is thin. A full pull gains you little more, so the usual rhythm is: pull, let it fill, move on. Show depth (V), at the top left, gives you this view in any game.' },
  { id: 'share', title: 'Two pulls share you', tools: ['pull'],
    text: 'You can hold two pulls at once, and your spare tar is shared between them. The strip above the tools shows what each one is doing.',
    todo: () => 'Click the blue ore. It gives mineral, which builds organs', mark: () => spot(L.ore, 2.8, 'Ore'), done: S => held(S, L.ore, 2) >= 8 },
  { id: 'move', title: 'Move a pull', tools: ['pull'],
    text: 'Both pulls are taken. Drag one to send it somewhere else. If you click new ground instead, a full pull moves there for you. Clicking a pull drops it.',
    todo: () => 'Drag either pull onto the yellow vent. Vents give heat', mark: () => spot(L.vent, 2.2, 'Vent'), done: S => held(S, L.vent, 1) >= 4 },
  { id: 'organ', title: 'Grow an organ', tools: ['pull', 'digester'], want: 'digester',
    enter: S => { const M = S.minds[1]; M.min = Math.max(M.min, 60); },
    text: 'Organs grow inside your own tar and are paid for in mineral. A digester makes the tar around it eat much faster.',
    todo: (S, c) => has(S, 'digester') ? 'It is growing' : c.tool === 'digester' ? 'Click your tar next to the ore' : 'Pick Digester below, then click your tar next to the ore',
    mark: S => has(S, 'digester') ? null : spot(L.ore, 2.8), done: S => { const b = has(S, 'digester'); return b && b.prog >= 1; } },
  { id: 'stoke', title: 'Stoke it', tools: ['pull', 'digester'],
    enter: S => { const M = S.minds[1]; M.heat = Math.max(M.heat, 25); },
    text: 'Any organ can burn heat to do more. It keeps burning until you let it cool or run out.',
    todo: () => 'Click the digester, then Stoke', mark: S => { const b = has(S, 'digester'); return b && spot([b.x, b.y], 1.8); },
    done: S => S.buildings.some(b => b.owner === 1 && b.stoke) || !has(S, 'digester') },
  { id: 'reach', title: 'Through the gap', tools: ['pull', 'digester'], look: [57, 36],
    text: 'Now stretch. There is another chamber past that narrow gap, and everything you hold must stay joined to your nucleus.',
    todo: S => across(S) ? 'Keep pulling until you fill some of it' : 'Pull into the far chamber', mark: () => spot(L.far, 3), done: S => across(S) >= 24 },
  { id: 'cut', title: 'What if you were cut in two?', tools: ['pull', 'digester', 'cut'], want: 'cut', look: [59, 36],
    enter: S => { S.grace = 30; },
    text: 'The beads in the gap mark a weak link: lose the tar there and everything past it is cut off. Fissures, shears and rivals will all do that to you. Do it to yourself once, to see.',
    todo: (S, c) => c.tool === 'cut' ? 'Drag across the gap' : 'Pick Sever below, then drag across the gap', mark: () => ({ line: CUT, x: CUT.x0, y: L.gap[1] }), done: S => S.pieces.some(p => p.owner === 1 && p.n >= 12) },
  { id: 'rejoin', title: 'It is drifting', tools: ['pull', 'digester'],
    text: 'The far piece cannot hear you, and the number on it is the time left until it stops being you. If your tar touches it before then, it is yours again.',
    todo: S => { const p = loose(S); return `Pull onto the severed piece${p ? `: ${secs(p.left)} left` : ''}`; }, mark: S => { const p = loose(S); return p && { x: p.x, y: p.y, r: 3.4 }; },
    done: S => S.woken ? 'learn' : !loose(S) },
  { id: 'let', title: 'Now let one go', tools: ['pull', 'digester', 'cut'], want: 'cut', look: [62, 36],
    enter: S => { S.grace = 9; },
    text: 'You got it back. But you can never change yourself; only something that has lived apart from you can. That is what splitting is for. Cut the piece loose again, and this time leave it alone.',
    todo: S => { const p = loose(S); return p ? `Leave it. It wakes in ${secs(p.left)}` : across(S) < 12 ? 'Pull into the far chamber again, then sever it at the gap' : 'Pick Sever, then drag across the gap'; },
    mark: S => loose(S) ? null : { line: CUT, x: CUT.x0, y: L.gap[1] }, done: S => S.woken > 0 },
  { id: 'learn', title: S => `${child(S) ? child(S).name : 'It'} has woken`, tools: ['pull', 'digester', 'kin'], look: [72, 36],
    enter: S => { Sim.regrow(S); },
    text: `It is a mind of its own now, with its own nucleus. Minds learn from what they do. This one is hungry, and a piece that eats enough learns Appetite. The tags over it show how far along it is, and the tar it sends you while it is young. That lasts ${YOUNG} s, and then it turns on you. Leave it be for now.`,
    todo: S => { const k = child(S), l = k && Sim.learning(k); return l ? `Let it live: ${MEMORY[l.id].name} ${Math.floor(l.p * 100)}%` : 'Let it live'; },
    on: (e, c) => { if (e.k === 'absorbed' && !e.lived.length) c.early = true; },
    done: (S, c) => { const k = child(S); if (!k) { S.woken = 0; c.note = 'You took it back before it had learned anything, so it brought you nothing. Try again.'; return 'let'; } return Object.keys(k.own).length > 0; } },
  { id: 'take', title: S => `${child(S) ? child(S).name : 'It'} has learned something`, tools: ['pull', 'digester', 'kin'],
    enter: S => { const k = child(S); if (!k) return; k.ai = false; k.pulls = []; const M = S.minds[1]; M.heat = Math.max(M.heat, 30); },
    text: 'It remembers how to eat faster, and you cannot learn that yourself. Take its nucleus and all of it becomes you again, memory included. Your tar takes back its own faster than it beats strangers. Drop your other pull if you want more of you behind this one.',
    todo: () => 'Pull onto its nucleus', mark: heart, done: S => !child(S) },
  { id: 'end', title: 'You remember', tools: ['pull', 'digester', 'cut', 'kin'], next: 'Land on a planet', finish: true,
    text: S => `${Object.keys(S.minds[1].mem).map(id => `${MEMORY[id].name} is yours for good: ${lower(MEMORY[id].does)}`).join(' ')} Each memory also brings ${HOME.min} mineral and ${HOME.heat} heat, and lets you grow one more adaptation. That is the game: spread, lose parts of yourself, and take them back changed. To win, hold ${T.GOAL * 100}% of the ground and be the only mind left.` },
];

/* First-time cards. when() looks for the moment in a running game; the ones without it are shown by an event.
 * `hold` pauses the game while the card is read, for things that will not wait. */
const TIPS = {
  severed: { hold: true, title: 'Part of you was cut off', text: (S, e) => `It can no longer hear you. Pull tar onto it within ${secs(e.left)} and it is yours again. Or let it go: it will wake as another mind, learn things you cannot, and you can take it back later.` },
  woke: { hold: true, title: (S, e) => `${e.name} has woken from your tar`, text: (S, e) => `${TEMPERS[e.temper].name}: it ${TEMPERS[e.temper].does}. ${e.temper === 'vengeful' ? 'It is already your enemy.' : `For ${YOUNG} s it is on your side: it sends you tar, more the bigger it grows. Then it turns on you, at whatever size it has reached.`} Take its nucleus to make it you again, with any memory it has earned. Pull onto it early and it stops sending.` },
  turned: { hold: true, title: (S, e) => `${e.name} has grown up`, text: (S, e) => `It sent you ${e.sent} tar. That has stopped, and now it is your enemy, ${e.n} cells strong. Pull onto its nucleus to take all of it back, or be ready for it.` },
  lived: { title: (S, e) => `${e.name} has learned ${MEMORY[e.id].name}`, text: (S, e) => `Take it back and this is yours for good: ${lower(MEMORY[e.id].does)} Pull your tar onto its nucleus to do that. The longer it lives, the more it learns and the stronger it gets.` },
  quake: { hold: true, title: 'A fissure is opening', text: 'In 7 seconds the ground splits along the orange line and burns away thin and firm tar. Deep tar survives. Pull onto the line to deepen it, or be ready to rejoin what it cuts off.' },
  throw: { title: 'You can throw tar now', text: `Most of the coral is gone, so deep fronts stop moving. Pick Throw (R) and click another mind’s nucleus: tar lands around it, over any front, and hits harder with a pull on that nucleus. It is cut off from you, so it takes the nucleus or wakes there as a mind of its own. It costs ${THROW.min.toLocaleString('en-US')} mineral, and ${THROW.more} more each time. Others can throw at you too, so keep deep tar around your nucleus.`, when: S => S.t > THROW.from && !S.town },
  strains: { title: 'Your tar can change', text: `You can now spend mineral on what your tar is. Above the tools, pick what new pulls are made of. Crust sets into a wall that holds a front while its pull stays. Acid beats Crust. It also eats a passage through rock. Quick is for raids: cut it loose and it still follows you. Turning tar costs ${T.STRAIN} mineral a cell, and ${T.RIPE} cells of one strain let you evolve it, once a game, under Adapt (T).`, when: S => Sim.canStrain(S) && S.minds[1].min > 300 },
  quick: { title: 'Your Quick can raid', text: 'This pool is ready. Pick Raid (G) and click it to cut it loose, then pull onto a rival nucleus. The raiders go there on their own, even past gaps. They have to take it or come back to you before their ring runs out.', when: S => { const M = S.minds[1], p = Sim.canStrain(S) && M.pulls.find(p => p.strain === Sim.QUICK && p.fill > 0.6 && S.s[p.y * W + p.x] === Sim.QUICK); return p && { x: p.x, y: p.y }; } },
  raiders: { hold: true, title: 'Your raiders are loose', text: S => `They are cut off from you but still hear your pulls. Pull onto a rival nucleus and they go for it. If the ring over them runs out first, they wake as a rival.` },
  evolve: { title: 'You can evolve', text: `You have turned enough tar, and you have the ${T.EVOLVE.toLocaleString('en-US')} mineral. Open Adapt (T) and pick one of the forms. You choose once a game, and the other five close.`, when: S => !S.town && Object.keys(Sim.FORMS).some(id => !Sim.canEvolve(S, 1, id)) },
  thrown: { hold: true, title: (S, e) => `${e.name} has thrown tar at you`, text: `It lands around your nucleus in ${THROW.air} s, over any front you hold. Pull onto your own nucleus now: where your tar is deep, what lands is swallowed.` },
  weak: { title: 'You have a weak link', text: 'The beads mark tar so narrow that losing it would cut off everything past it. Pull a second path around it, or let the pool there get deep.', when: (S, c) => c.weak.length && S.t > 25 && at(c.weak[0].i) },
  full: { title: 'A pull is full', text: 'Its pool is deep, so it gains you little more. Click new ground and a full pull moves there. If you drop it, that tar levels out through your body.', when: S => { const M = S.minds[1], p = M.pulls.find(p => p.fill > 0.85); return p && M.pulls.length >= Sim.maxPulls(S, 1) && { x: p.x, y: p.y }; } },
  thin: { title: 'You are stretched thin', text: 'Pulls draw tar away from everywhere else. Thin tar is easy to tear and dries out at its edges. Drop a pull, eat more coral, or grow a heart to make more tar.', when: S => { if (S.t < 45) return false; let n = 0; for (let i = 0; i < N; i++) if (S.o[i] === 1 && S.m[i] < T.FIRM) n++; return n > 200 && n > S.minds[1].cells * 0.8; } },
  shear: { title: 'Shears', text: 'These grazers tear through thin tar but barely scratch firm tar. Deep tar around one digests it, and a spire shoots them. Cover their burrow with firm tar and no more come.', when: S => { const f = S.fauna.find(f => f.bite && S.o[(f.y | 0) * W + (f.x | 0)] <= 1 && near(S, f)); return f && { x: f.x, y: f.y }; } },
  stoke: { title: (S, e) => `${FACILITIES[e.type].name} grown`, text: 'Click any organ to stoke it. A stoked organ burns heat and does much more. Heat comes from the yellow vents.' },
  adapt: { title: 'You can adapt', text: 'A ganglion gives you one more pull and lets you grow adaptations. They come in pairs, and growing one turns the other down. Choose one under Adapt (T).' },
  rival: { title: 'Another mind is close', text: (S, e) => `${e.name} is your enemy. Where two minds touch, the deeper tar wins, and tar being pulled forward hits harder. Take its nucleus and everything it holds becomes you.`, when: S => meet(S) },
  lit: { hold: true, title: 'Fire', text: 'It eats your tar and creeps through thin and firm tar. Deep tar smothers it, so come at people with a full pool, not a thin finger. What burns also gives you heat.' },
  wall: { title: 'A wall', text: 'Tar cannot climb it, but it can eat through, and deeper tar eats faster. A pull past the wall gathers against the outside. The gates are weaker.', when: S => S.town && S.town.seen && S.town.r > 6 && { x: S.town.x - S.town.r, y: S.town.y } },
  ember: { title: 'Fire can be learned', text: 'Not by you. But a piece cut loose near the soldiers draws their fire, and if it burns and lives it learns Ember. Take it back and fire hurts you less, in this chapter and the ones after.', when: S => S.town && S.town.lit && S.t > 90 && !S.minds[1].mem.ember && !S.over },
  brine: { title: 'Brine', text: 'Tar dries out six times faster on brine, so a crossing breaks easily. Go around, or keep it short and well fed.', when: S => { for (let i = 0; i < N; i++) if (S.o[i] === 1 && S.ter[i] === Sim.BRINE) return at(i); return false; } },
  split: { title: 'Consider letting a piece go', text: `Sever a piece and it sends you tar for ${YOUNG} s, more the bigger it is. It also learns memories you cannot. Then it turns on you, so cut off only what you can take back. An organ in it sets its temper: with a spire it wakes vengeful and sends nothing.`, when: S => !S.town && S.t > 200 && !S.woken && S.minds[1].cells > 420 },
  goal: { title: 'How this ends', text: `Hold ${T.GOAL * 100}% of the ground and be the only mind left. The panel on the right shows how close you are and who is in the way.`, when: S => S.t > 110 && !S.town },
};
const TAUGHT = ['severed', 'lived', 'full', 'stoke', 'thin']; // the tutorial covers these
const lower = s => s[0].toLowerCase() + s.slice(1), at = i => ({ x: i % W, y: i / W | 0 });
function near(S, f) { for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) if (S.o[((f.y | 0) + y) * W + (f.x | 0) + x] === 1) return true; return false; }
function meet(S) {
  for (let i = 0; i < N; i++) { const k = S.o[i]; if (k < 2 || S.minds[k].line === 1) continue; const x = i % W, y = i / W | 0;
    for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4], [1, 0], [-1, 0]]) if (Sim.inside(x + dx, y + dy) && S.o[(y + dy) * W + x + dx] === 1) return { x, y, name: S.minds[k].name }; }
  return false;
}
Object.assign(root, { STEPS, TIPS, TAUGHT });
})(typeof module !== 'undefined' && module.exports ? module.exports : (window.Guide = {}));
