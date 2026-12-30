/* Pitchmind interface: input, panels, sound and the main loop. */
(function () {
'use strict';
const { W, H, N, FACILITIES, STOKE, TECH, PAIRS, OTHER, HUSK, MEMORY, YOUNG, HOME, TEMPERS, THROW, STRAINS, FORMS, QUICK, T } = Sim;
const { STEPS, TIPS, TAUGHT } = Guide;
const { CHAPTERS, KINDS, UNITS } = Town;
const $ = id => document.getElementById(id);
const view = new Draw.View($('base'), $('over'));
const ui = { weak: [], fx: [], ghost: null, cut: null, pulls: false, routes: new Map(), next: null, moving: null, hoverPull: -1, sel: 0, depth: false, strain: 0 };
let hoverMix = -1, hoverTool = null, S, mode = 'title', tool = 'pull', paused = false, speed = 1, acc = 0, last = 0, mouse = null, glide = null, msgs = [], flash = null, taken = 0;
const keys = new Set();

/* ---------- sound: a few tones, no files ---------- */
let AC = null, sound = true;
function tone(f, d = 0.15, o = {}) {
  if (!AC || !sound || mode !== 'play') return;
  const t = AC.currentTime + (o.at || 0), a = AC.createOscillator(), g = AC.createGain();
  a.type = o.type || 'sine'; a.frequency.setValueAtTime(f, t); a.frequency.exponentialRampToValueAtTime(Math.max(20, f * (o.to || 1)), t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.v || 0.08, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  a.connect(g).connect(AC.destination); a.start(t); a.stop(t + d + 0.05);
}
const sfx = {
  pull: () => tone(150, 0.2, { to: 0.55, v: 0.12 }), place: () => { tone(110, 0.25, { to: 1.8, v: 0.12 }); }, no: () => tone(95, 0.12, { type: 'square', v: 0.03 }),
  severed: () => { tone(520, 0.5, { to: 0.4, type: 'sawtooth', v: 0.05 }); tone(390, 0.6, { to: 0.4, at: 0.12, type: 'sawtooth', v: 0.05 }); },
  woke: () => [98, 104, 147].forEach((f, i) => tone(f, 1.6, { at: i * 0.12, type: 'sawtooth', v: 0.05, to: 1.04 })),
  stoke: () => tone(70, 0.5, { to: 2.6, type: 'triangle', v: 0.12 }), good: () => [220, 330, 440].forEach((f, i) => tone(f, 0.35, { at: i * 0.08, v: 0.07 })), quake: () => tone(48, 1.4, { to: 0.7, type: 'triangle', v: 0.25 }),
};

/* ---------- messages ---------- */
function say(text, at, cls) { if (lesson) return; msgs.push({ text, at, cls, t: performance.now() }); if (msgs.length > 3) msgs.shift(); }
function ring(x, y, c, r = 5, d = 1.2) { ui.fx.push({ x, y, c, r, d, t: performance.now() / 1000 }); if (ui.fx.length > 40) ui.fx.shift(); }
const low = s => s[0].toLowerCase() + s.slice(1);

/* ---------- the card at the top: tutorial steps, and tips the first time something happens ---------- */
let lesson = null, card = null, queue = [], quietAt = 0;
const known = { tips: {}, off: false, done: false };
try { Object.assign(known, JSON.parse(localStorage.getItem('pitchmind') || '{}')); } catch { /* storage may be blocked: tips then start over next time */ }
const keep = () => { try { localStorage.setItem('pitchmind', JSON.stringify(known)); } catch { /* same */ } };
const val = (v, ...a) => (typeof v === 'function' ? v(...a) : v);
// Queue a first-time card. False means it was seen before, or tips are off, and a plain message should do.
function tip(id, e = {}, at) {
  if (lesson || known.off || known.tips[id]) return false;
  known.tips[id] = 1; keep(); const t = TIPS[id], c = { id, title: val(t.title, S, e), text: val(t.text, S, e), at, hold: !!t.hold };
  if (t.hold) { queue.unshift(c); if (card && !card.hold) closeCard(); } else queue.push(c);
  return true;
}
function closeCard() { card = null; quietAt = performance.now() + 9000; coach(); }
function lookForTips(now) {
  if (lesson || known.off || card || mode !== 'play' || paused) return;
  if (!queue.length && now > quietAt) for (const id in TIPS) if (TIPS[id].when && !known.tips[id]) { const w = TIPS[id].when(S, { weak: ui.weak }); if (w) { tip(id, w, w.x != null ? w : null); break; } }
  if (queue.length && (queue[0].hold || now > quietAt)) { card = queue.shift(); if (card.hold) tone(300, 0.3, { to: 0.7 }); coach(); }
}
const place = m => m && { x: m.x, y: m.y };
function coach() {
  const s = lesson && STEPS[lesson.n], c = lesson ? { title: val(s.title, S, lesson.c), text: val(s.text, S, lesson.c) } : card, box = $('coach');
  const show = !!c && mode === 'play'; if (box.hidden === show) { box.hidden = !show; measure(); } document.body.classList.toggle('lesson', !!lesson); document.body.classList.toggle('held', !!(show && card && card.hold));
  ui.mark = !show ? null : lesson ? s.mark && s.mark(S, lesson.c) : c.at ? { x: c.at.x + 0.5, y: c.at.y + 0.5, r: c.id === 'quake' ? 6 : 2.8 } : null; if (!show) return;
  set('c-step', lesson ? `Tutorial, ${lesson.n + 1} of ${STEPS.length}` : c.hold ? 'The game is waiting for you' : ''); set('c-title', c.title);
  set('c-text', (lesson && lesson.c.note ? lesson.c.note + ' ' : '') + c.text); set('c-todo', lesson && s.todo ? val(s.todo, S, lesson.c) : c.todo || '');
  $('c-next').hidden = !!lesson && !s.next; set('c-next', lesson ? s.next || '' : c.hold ? 'Carry on' : 'Got it');
  $('c-show').hidden = !place(ui.mark); set('c-skip', lesson ? 'Leave the tutorial' : 'No more tips'); $('c-skip').hidden = !!lesson && !!s.finish;
}
function next() { // the card's main button
  if (!lesson) return closeCard();
  const s = STEPS[lesson.n]; if (s.finish) { known.done = true; for (const id of TAUGHT) known.tips[id] = 1; keep(); lesson = null; return start(fresh()); }
  step(lesson.n + 1);
}
$('c-next').onclick = () => { next(); $('c-next').blur(); };
$('c-show').onclick = () => { if (ui.mark) go(ui.mark.x, ui.mark.y); $('c-show').blur(); };
$('c-skip').onclick = () => { if (lesson) { lesson = null; coach(); toTitle(); } else { known.off = true; keep(); queue = []; closeCard(); tipsButton(); say('Tips are off. You can turn them back on under Help.'); } };

function learn(note) {
  wakeSound(); begin(Sim.newLesson()); lesson = { n: 0, c: { note } }; view.cam = { x: 38, y: 36, z: zoomFor() }; view.clamp(); step(0, note);
}
const zoomFor = () => Math.max(view.minZoom(), Math.min(21, (view.w - (view.w > 860 ? 366 : 0)) / 29));
function step(n, note) {
  lesson.n = n; const s = STEPS[n], c = lesson.c; c.note = note || ''; ui.sel = 0; ui.depth = !!s.depth; $('b-depth').setAttribute('aria-pressed', ui.depth);
  if (s.enter) s.enter(S, c); if (!s.tools.includes(tool)) tool = 'pull'; if (!s.tools.includes('kin')) $('kin').hidden = true; $('adapt').hidden = true;
  coach(); hud(); measure(); if (n === 0) go(43, 36, zoomFor()); const m = ui.mark && view.toPx(ui.mark.x, ui.mark.y);
  if (s.look) go(...s.look, zoomFor()); else if (m && (m.x < view.pad.l + 40 || m.x > view.w - 60 || m.y < view.pad.t + 40 || m.y > view.h - view.pad.b - 40)) go(ui.mark.x, ui.mark.y);
}
function teach() {
  const s = STEPS[lesson.n], c = lesson.c; c.tool = tool; c.weak = ui.weak; const to = s.done && s.done(S, c);
  if (to) { sfx.good(); const note = c.note; step(to === true ? lesson.n + 1 : STEPS.findIndex(q => q.id === to), to === true ? '' : note); } else coach();
}
function events() {
  for (const e of S.ev) {
    if (mode !== 'play') continue;
    const at = e.x != null ? { x: e.x, y: e.y } : null, plan = lesson && STEPS[lesson.n];
    if (plan && plan.on) plan.on(e, lesson.c);
    if (e.k === 'severed') { sfx.severed(); ring(e.x, e.y, '#ffc21f', 7); if (e.n >= T.WISP) tip('severed', { left: S.pieces.filter(p => p.owner === 1).reduce((a, p) => Math.min(a, p.left), 99) }, at); }
    else if (e.k === 'woke') {
      ring(e.x, e.y, Draw.COLORS[e.id], 10, 2); if (e.from !== 1) { say(`${e.name} has split from ${S.minds[e.from].name}.`, at); continue; }
      sfx.woke(); if (!tip('woke', e, at)) say(`${e.name} has woken from your tar. ${e.temper === 'vengeful' ? 'It is vengeful, and comes straight for your nucleus.' : `It sends you tar for ${YOUNG} s, then turns on you.`}${e.wants ? ` It is growing ${TECH[e.wants].name}, which you turned down.` : ''}`, at, 'sev');
    } else if (e.k === 'turned') { sfx.woke(); ring(e.x, e.y, Draw.COLORS[e.who], 10, 2); if (!tip('turned', e, at)) say(`${e.name} has grown up. It sent you ${e.sent} tar, and now it is your enemy.`, at, 'sev'); }
    else if (e.k === 'rejoined') { sfx.good(); say('The severed piece is you again.'); }
    else if (e.k === 'absorbed') {
      ring(e.x, e.y, '#f3ead6', 12, 2); if (e.by !== 1) { if (e.who !== 1) say(`${e.byName} absorbed ${e.name}.`, at); continue; }
      taken++; sfx.good(); const kin = S.minds[e.who].line === 1, n = e.lived.length;
      say(`${e.name} is you ${kin ? 'again' : 'now'}.${n ? ` You remember ${e.lived.map(t => `${MEMORY[t].name}: ${low(MEMORY[t].does)}`).join(' ')} It also brings ${HOME.min * n} mineral and ${HOME.heat * n} heat.` : kin ? ' It had learned nothing new.' : ''}${e.taught.length ? ` Its adaptations are yours: ${e.taught.map(t => TECH[t].name).join(', ')}.` : ''}`, at, n ? 'gain' : '');
    }
    else if (e.k === 'lived') { ring(e.x, e.y, Draw.COLORS[e.who], 8, 2); tone(330, 0.5, { to: 1.5, v: 0.06 }); if (!tip('lived', Object.assign({ name: S.minds[e.who].name }, e), at)) say(`${S.minds[e.who].name} has learned ${MEMORY[e.id].name}. Take its nucleus and ${low(MEMORY[e.id].does)}`, at, 'gain'); }
    else if (e.k === 'heir') { sfx.woke(); ring(e.x, e.y, Draw.COLORS[1], 14, 3); ui.sel = 0; say(`${e.by} took your nucleus. You go on as ${e.name}, the piece you lost.`, at, 'sev'); go(e.x, e.y); }
    else if (e.k === 'radio') { tone(880, 0.06, { type: 'square', v: 0.02 }); say(CHAPTERS[S.town.n].lines[e.line], at, 'radio'); }
    else if (e.k === 'lit') tip('lit', e, at);
    else if (e.k === 'raid') { sfx.no(); say(`${e.n} soldiers are coming out to burn you. Pool deep tar where they will meet you.`, at, 'sev warn'); }
    else if (e.k === 'breach') { sfx.good(); say('The wall is open.', at, 'gain'); }
    else if (e.k === 'razed') { sfx.pull(); ring(e.x, e.y, '#f3ead6', 7); if (e.by === 1) say(`${KINDS[e.kind].name} taken: ${e.gives} mineral.`, at); }
    else if (e.k === 'soldier') ring(e.x, e.y, '#ff8a3d', 3, 0.8);
    else if (e.k === 'bomb') { ring(e.x, e.y, '#ff6a2b', 3, 0.5); tone(80, 0.3, { to: 0.5, type: 'triangle', v: 0.1 }); }
    else if (e.k === 'perished' && e.who !== 1) say(`${e.name} burned away, and what it had learned went with it.`, at, 'sev');
    else if (e.k === 'husk') { sfx.good(); ring(e.x, e.y, '#b98bff', 8, 2); }
    else if (e.k === 'cold') { sfx.no(); say('You are out of heat, so stoked organs have gone cold. Cover a yellow vent for more.', null, 'sev warn'); }
    else if (e.k === 'quake') { if (S.o[(e.y | 0) * W + (e.x | 0)] !== 1) continue; sfx.quake(); if (!tip('quake', e, at)) say('A fissure is opening under you. Only deep tar will survive on the line.', at, 'sev warn'); }
    else if (e.k === 'thrown') {
      if (e.to === 1) { sfx.quake(); if (!tip('thrown', e, at)) say(`${e.name} has thrown tar at your nucleus. It lands in ${THROW.air} s: pull home now.`, at, 'sev warn'); }
      else { tone(e.by === 1 ? 160 : 110, 0.5, { to: 2.4, v: e.by === 1 ? 0.08 : 0.03 }); say(e.by === 1 ? `Your tar is in the air. It lands on ${S.minds[e.to].name} in ${THROW.air} s.` : `${e.name} has thrown tar at ${S.minds[e.to].name}.`, at); }
    }
    else if (e.k === 'raiders') { tone(220, 0.4, { to: 2, v: 0.07 }); ring(e.x, e.y, '#cfe9ff', 7); tip('raiders', e, at); }
    else if (e.k === 'bored') { sfx.pull(); ring(e.x, e.y, '#c6f24a', 6); say('Your Acid is eating through the rock. The way it opens stays open, for everyone.', at, 'gain'); }
    else if (e.k === 'evolved') {
      ring(e.x, e.y, Draw.COLORS[e.who], 16, 3); const F = FORMS[e.id];
      if (e.who === 1) { sfx.good(); say(`You are a ${F.name} now, for good. ${F.does}`, at, 'gain'); } else { sfx.woke(); say(`${e.name} has evolved into a ${F.name}. ${F.foe}`, at, 'sev warn'); }
    }
    else if (e.k === 'digested') { sfx.pull(); ring(e.x, e.y, '#c6f24a', 6); if (e.by === 1) say(`Your Acid digested a ${FACILITIES[e.type].name.toLowerCase()} for ${e.got} mineral.`, at, 'gain'); else say(`${S.minds[e.by].name} digested your ${FACILITIES[e.type].name.toLowerCase()}.`, at, 'sev'); }
    else if (e.k === 'landed') { ring(e.x, e.y, Draw.COLORS[e.by], 10, 1.5); tone(70, 0.4, { to: 0.5, type: 'triangle', v: 0.1 }); }
    else if (e.k === 'split') ring(e.x, e.y, '#ff6a2b', 8);
    else if (e.k === 'learned') { sfx.good(); say(`Adapted: ${TECH[e.id].name}. ${TECH[e.id].does}`, null, 'gain'); }
    else if (e.k === 'built') { sfx.place(); ring(e.x, e.y, '#5fe3cf', 4); if (!tip(e.type === 'ganglion' ? 'adapt' : 'stoke', e, at) && e.type === 'ganglion') say('Ganglion grown. You have one more pull.', at); }
    else if (e.k === 'taken') { if (e.by === 1) say(`You took a ${FACILITIES[e.type].name.toLowerCase()} from ${S.minds[e.was].name}.`, at); else say(`${S.minds[e.by].name} took your ${FACILITIES[e.type].name.toLowerCase()}.`, at, 'sev'); }
    else if (e.k === 'nest' && e.by === 1) { sfx.good(); say('Burrow smothered for 25 mineral. No more shears from there.', at); }
    else if (e.k === 'eaten' && e.by === 1) ring(e.x, e.y, '#ff9d88', 2, 0.6);
  }
  S.ev.length = 0;
}

/* ---------- panels, built once and then only updated ---------- */
const TOOLS = [['pull', 'Pull', 'Q'], ['cut', 'Sever', 'X'], ['throw', 'Throw', 'R'], ['release', 'Raid', 'G'], null, ...Object.keys(FACILITIES).map((k, i) => [k, FACILITIES[k].name, String(i + 1)]), null, ['adapt', 'Adapt', 'T'], ['kin', 'Memories', 'M']];
const btn = {};
for (const t of TOOLS) {
  if (!t) { $('tools').append(document.createElement('hr')); continue; }
  const [id, name, key] = t, b = document.createElement('button'), c = document.createElement('canvas');
  c.width = c.height = 80; const g = c.getContext('2d'); g.translate(40, 40); Draw.glyph(g, id, 25, 0.8, Draw.COLORS[1]);
  const n = document.createElement('span'); n.textContent = name; const k = document.createElement('kbd'); k.textContent = key; k.setAttribute('aria-hidden', 'true');
  const q = document.createElement('span'); q.className = 'cost num'; b.append(c, n, q, k); b.id = 't-' + id; b.onclick = () => choose(id);
  b.onmouseenter = b.onfocus = () => { hoverTool = id; hint(); }; b.onmouseleave = b.onblur = () => { hoverTool = null; hint(); };
  btn[id] = { b, q }; $('tools').append(b);
}
const techRow = {};
for (const pair of PAIRS) {
  const li = document.createElement('li'); $('a-list').append(li);
  for (const id of pair) {
    const b = document.createElement('button'); b.id = 'a-' + id;
    b.innerHTML = '<strong></strong><span></span><em class="num"></em>'; b.children[0].textContent = TECH[id].name; b.children[1].textContent = TECH[id].does;
    b.onclick = () => { const r = Sim.research(S, 1, id); if (r.err) { sfx.no(); flashHint(r.err + '.'); } else sfx.place(); hud(); };
    li.append(b); techRow[id] = b;
  }
}
// strains: what new pulls are made of, chosen just above the tools
const mixBtn = STRAINS.map((q, n) => { const b = document.createElement('button'); b.id = 'm-' + q.id; b.innerHTML = '<i></i>'; b.append(q.name); b.onclick = () => { mix(n); b.blur(); }; b.onmouseenter = b.onfocus = () => { hoverMix = n; hint(); }; b.onmouseleave = b.onblur = () => { hoverMix = -1; hint(); }; $('mix').append(b); return b; });
function mix(n) { ui.strain = n; if (tool !== 'pull') tool = 'pull'; tone(150 + n * 40, 0.1); hud(); hint(); }
const formRow = {};
for (const strain of [1, 2, 3]) {
  const li = document.createElement('li'); $('v-list').append(li);
  for (const id in FORMS) if (FORMS[id].strain === strain) {
    const b = document.createElement('button'); b.id = 'v-' + id; b.innerHTML = '<strong></strong><span></span><em class="num"></em>'; b.children[0].textContent = `${FORMS[id].name}, from ${STRAINS[strain].name}`; b.children[1].textContent = FORMS[id].does;
    b.onclick = () => { const r = Sim.evolve(S, 1, id); if (r.err) { sfx.no(); flashHint(r.err + '.'); } hud(); }; li.append(b); formRow[id] = b;
  }
}
const memRow = {};
for (const id in MEMORY) {
  const li = document.createElement('li'); li.innerHTML = '<strong></strong><span class="pips"><u></u><u></u><u></u></span><span></span><small></small><div class="num"></div>';
  li.children[0].textContent = MEMORY[id].name; li.children[2].textContent = MEMORY[id].does; li.children[3].textContent = `A piece learns this when it ${MEMORY[id].deed}`; $('k-list').append(li); memRow[id] = li;
}
for (const id in HUSK) {
  const b = document.createElement('button'); b.innerHTML = '<strong></strong><span></span>'; b.children[0].textContent = HUSK[id].name; b.children[1].textContent = HUSK[id].gives;
  b.onclick = () => { if (Sim.useHusk(S, 1, id).ok) sfx.good(); hud(); }; $('o-list').append(b);
}
function choose(id) {
  if (btn[id].b.hidden) return;
  if (id === 'adapt' || id === 'kin') { const open = $(id).hidden; $('adapt').hidden = $('kin').hidden = true; $(id).hidden = !open; ui.sel = 0; measure(); hud(); return; }
  tool = id; ui.cut = null; ui.sel = 0; hud(); hint(); aim();
}
function flashHint(text, calm) { flash = { text, calm, t: performance.now() }; hint(); }

const num = v => Math.floor(v).toLocaleString('en-US');
const HINTS = {
  pull: () => { const n = Sim.maxPulls(S, 1), P = S.minds[1].pulls, k = Sim.nextMove(S, 1); return k < 0 ? 'Click where you want your tar to flow. It is drawn from the rest of you, and stays until you move or drop the pull.' : `Click new ground to move pull ${P[k].n}${P[k].fill > 0.85 ? ', which is full' : ''}. To move a different one, drag it. To drop one, click it.`; },
  cut: () => `Drag across your own tar to cut a piece loose. While it is young it sends you tar, more the bigger it is. After ${YOUNG} s it turns on you, just as big.`,
  throw: () => { const err = Sim.canThrow(S, 1); return err || `Click another mind’s nucleus: up to ${THROW.most} tar lands around it in ${THROW.air} s, cut off from you. A pull there makes it hit harder. ${num(Sim.throwCost(S, 1))} mineral, and ${THROW.more} more each time.`; },
  kin: () => 'What your lost pieces are learning, and what you have already brought home.',
  release: () => 'Click a pool of your own Quick to cut it loose. It keeps following your pulls: put one on a rival nucleus. If time runs out first, it wakes as a rival.',
  adapt: () => 'Lasting changes, grown in pairs: taking one turns the other down.',
};
function hint() {
  if (!S || mode !== 'play') return;
  const el = $('hint'); let text = '', bad = false;
  if (flash && performance.now() - flash.t < 2600) { text = flash.text; bad = !flash.calm; }
  else {
    const id = hoverTool || tool, q = STRAINS[hoverMix >= 0 ? hoverMix : ui.strain];
    if (hoverMix > 0 || (hoverMix < 0 && ui.strain && id === 'pull')) text = `${q.name}: ${low(q.does)} ${T.STRAIN} mineral a cell.`;
    else if (!hoverMix) text = 'Plain pulls cost nothing, and leave strained tar as it is.';
    else if (HINTS[id]) text = HINTS[id](); else { const c = Sim.cost(S, 1, id); text = `${FACILITIES[id].does} Costs ${c.min} mineral${c.heat ? ` and ${c.heat} heat` : ''}. Stoked: ${STOKE[id].does[0].toLowerCase() + STOKE[id].does.slice(1)}`; }
    if (!hoverTool && hoverMix < 0 && mouse && tool === 'pull') text = ground(mouse) || text;
  }
  if (el.textContent !== text) el.textContent = text; el.classList.toggle('bad', bad);
}
const DEPTH = ['thin', 'firm', 'deep'];
function ground(p) {
  const x = p.x | 0, y = p.y | 0; if (!Sim.inside(x, y)) return ''; const i = y * W + x, k = S.o[i], V = S.town;
  if (V) {
    const u = V.units.find(u => Math.hypot(u.x - p.x, u.y - p.y) < 0.9); if (u) return u.kind === 'settler' ? 'A settler, running for the east road. They are no threat to you.' : u.kind === 'lobber' ? 'Fire mortar. It throws fire 8 cells, slowly. Get deep tar next to it.' : 'Flame trooper. Burns tar within 3 cells. Deep tar around it swallows it.';
    if (S.wall[i] > 0) { const q = S.wid[i] > 2 && V.all[S.wid[i] - 3]; return q ? `${KINDS[q.kind].name}. ${{ house: 'Eat it for mineral.', tower: 'Shoots fire 6 cells.', foundry: 'New soldiers keep coming while this or the hall stands.', hall: 'Take it down and the town is yours.', mast: 'Take it down and they cannot call for help.' }[q.kind]}` : S.wid[i] === 2 ? 'The gate. Weaker than the wall.' : 'Palisade. Tar cannot climb it, but deep tar pressed against it eats through.'; }
    if (S.fire[i] > 0 && k === 1) return 'Your tar is burning here. Deep tar smothers fire.';
  }
  const pl = S.minds[1].pulls[pullNear(p)]; if (pl) return `Pull ${pl.n}${pl.strain ? `, ${STRAINS[pl.strain].name}` : ''}. ${pl.fill > 0.85 ? 'Full: its pool is deep.' : pl.fill > 0.05 ? `Filling, ${Math.round(pl.fill / 0.85 * 100)}%.` : 'Tar is on its way.'} Drag to move it, click to drop it${Sim.canStrain(S) ? ', C to change its strain' : ''}.`;
  const w = ui.weak.find(w => Math.abs(w.i % W - x) <= 1 && Math.abs((w.i / W | 0) - y) <= 1); if (w) return `Weak link. If this breaks, ${w.n} cells are cut off from you.`;
  if (S.b[i] >= 0) { const b = Sim.getB(S, S.b[i]), who = k === 1 ? 'Your' : S.minds[k].name + '’s'; return b.type === 'nucleus' ? (k === 1 ? 'Your nucleus. If it falls, you end. Click it to stoke it.' : `${who} nucleus. Take it and ${S.minds[k].name} becomes you.`) : `${who} ${FACILITIES[b.type].name.toLowerCase()}${b.lit ? ', stoked' : ''}. ${FACILITIES[b.type].does}${k === 1 && b.prog >= 1 ? (b.stoke ? ' Click it to let it cool.' : ' Click it to stoke it.') : ''}`; }
  if (S.nests.some(n => Math.hypot(n.x - x, n.y - y) < 1.6)) return 'Shear burrow. Cover it with firm tar to smother it for 25 mineral.';
  const hk = S.husks.find(h => Math.hypot(h.x - x, h.y - y) < 1.8); if (hk) return hk.by ? 'An empty husk. Someone has already fed on it.' : 'The husk of a dead mind. Cover it with firm tar to choose what to take from it.';
  if (k === 1 && S.raid[i]) return 'Raiders. They still follow your pulls, for as long as the ring says.';
  if (k === 1 && S.d[i] > 0) return 'Severed. It cannot hear you until your tar touches it.';
  const res = S.ore[i] > 0.5 ? `Ore, ${Math.ceil(S.ore[i])} mineral left. ` : S.org[i] > 0.5 ? `Coral, worth ${Math.ceil(S.org[i])} tar. ` : S.ter[i] === Sim.VENT ? 'Vent. Gives heat forever. ' : S.ter[i] === Sim.LODE ? 'Lode. Gives mineral slowly but never runs out. ' : '';
  if (k > 1) { const M = S.minds[k]; return `${res}${S.s[i] ? `${STRAINS[S.s[i]].name}. ` : ''}${M.name}${M.form ? ` the ${FORMS[M.form].name}` : ''}, ${DEPTH[Sim.level(S.m[i])]} here (${S.m[i].toFixed(1)}). ${TEMPERS[M.temper].name}: it ${TEMPERS[M.temper].does}.`; }
  if (S.ter[i] === Sim.BRINE) return S.minds[1].tech.film ? 'Brine. Your surface film shrugs it off.' : 'Brine. Tar dries out six times faster here, so crossings break easily.';
  if (S.ter[i] === Sim.ROCK) return Sim.canStrain(S) ? 'Rock. Only an Acid pull can eat through it.' : 'Rock. Tar cannot climb it.';
  if (k === 1) return `${res}${S.s[i] ? `${STRAINS[S.s[i]].name}: ${['', 'a wall, it hardly moves', 'it eats rock and feeds on what it burns', 'cut it loose and it still follows you'][S.s[i]]}. ` : ''}Your tar is ${DEPTH[Sim.level(S.m[i])]} here (${S.m[i].toFixed(1)}): ${['easily torn', 'it holds against shears, but not fissures', 'it spreads by itself and survives fissures'][Sim.level(S.m[i])]}.`;
  return res ? res + 'Pull tar over it to eat.' : '';
}

const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
function hud() {
  if (mode !== 'play') return;
  const M = S.minds[1];
  for (const [k, v] of [['mass', M.mass], ['min', M.min], ['heat', M.heat]]) {
    set('s-' + k, Math.floor(v).toLocaleString('en-US')); const r = M.rate[k]; set('r-' + k, (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(1)); $('r-' + k).className = r < -0.05 ? 'down' : '';
  }
  const V = S.town, g = M.cells / S.land; if (V) { set('g-label', CHAPTERS[V.n].goal); set('g-num', ''); $('g-bar').style.width = V.fallen / V.count * 100 + '%'; } else { set('g-label', 'Ground held'); set('g-num', `${(g * 100).toFixed(g < 0.1 ? 1 : 0)}% of ${T.GOAL * 100}%`); $('g-bar').style.width = Math.min(100, g / T.GOAL * 100) + '%'; }
  const foes = S.minds.filter(m => m && m.alive && m.id > 1);
  const men = V ? Town.fighters(S).length : 0;
  set('g-minds', V ? `${V.fallen} of ${V.count} buildings taken. ${V.seen ? men ? `${men} soldier${men > 1 ? 's' : ''}` : 'No soldiers left' : 'They have not seen you'}` : foes.length ? `${foes.length} rival ${foes.length > 1 ? 'minds' : 'mind'}` : 'You are the only mind');
  const box = $('minds'); while (box.children.length < foes.length) { const b = document.createElement('button'); b.innerHTML = '<em></em><strong></strong><span class="num"></span><small></small><small class="learn"></small>'; box.append(b); }
  while (box.children.length > foes.length) box.lastChild.remove();
  foes.forEach((m, n) => { const b = box.children[n], e = b.children; e[0].style.background = Draw.COLORS[m.id];
    const line = (m.form ? `${FORMS[m.form].name}. ` : '') + (m.line === 1 ? 'Was you. ' : m.first ? 'Lost at planetfall. ' : '') + `${TEMPERS[m.temper].name}: ${TEMPERS[m.temper].does}`, learn = Object.keys(m.tech).filter(t => !M.tech[t]).map(t => TECH[t].name), near = Sim.learning(m), grow = m.research && !M.tech[m.research.id] ? `Growing ${TECH[m.research.id].name}, ${Math.ceil((m.research.time || TECH[m.research.id].time) - m.research.t)} s` : '', kin = m.line === 1, gains = [...Sim.lessons(S, m).map(t => MEMORY[t].name), ...learn];
    const extra = [gains.length ? `Take it for ${gains.join(', ')}` : kin && near ? `Learning ${MEMORY[near.id].name}, ${Math.floor(near.p * 100)}%` : grow, kin && Sim.atPeace(S, M, m) ? `${m.close ? `Sends you ${Sim.sends(S, m).toFixed(1)} tar a second` : 'You are at each other, so it sends nothing'}. Turns in ${Math.ceil(YOUNG - S.t + m.born)} s` : ''].filter(Boolean).join('. ');
    if (e[1].textContent !== m.name) e[1].textContent = m.name; const p = (m.cells / S.land * 100).toFixed(1) + '%'; if (e[2].textContent !== p) e[2].textContent = p; if (e[3].textContent !== line) e[3].textContent = line; if (e[4].textContent !== extra) e[4].textContent = extra;
    b.onclick = () => { const q = Sim.getB(S, m.nuc); if (q) go(q.x, q.y); }; });
  strip(); const allow = lesson && STEPS[lesson.n], may = Sim.canStrain(S);
  if ($('mix').hidden === may) { $('mix').hidden = !may; requestAnimationFrame(measure); } if (!may) ui.strain = 0;
  mixBtn.forEach((b, n) => b.setAttribute('aria-pressed', n === ui.strain));
  if (btn.release.b.hidden === !!(may && M.turned2 && M.turned2[QUICK])) requestAnimationFrame(measure);
  if (btn.throw.b.hidden === (!allow && !V && S.t >= THROW.from - 60)) requestAnimationFrame(measure);
  for (const id in btn) {
    btn[id].b.hidden = (!!allow && !allow.tools.includes(id)) || (id === 'throw' && (!!V || S.t < THROW.from - 60)) || (id === 'release' && !(may && M.turned2 && M.turned2[QUICK])); // it shows a minute before it can be used btn[id].b.classList.toggle('want', !!allow && allow.want === id && id !== tool);
    btn[id].b.setAttribute('aria-pressed', id === 'adapt' || id === 'kin' ? !$(id).hidden : id === tool);
    if (id === 'throw' && !btn[id].b.hidden) { const h = `<b>${num(Sim.throwCost(S, 1))}</b>`; if (btn[id].h !== h) btn[id].q.innerHTML = btn[id].h = h; btn[id].b.classList.toggle('poor', !!Sim.canThrow(S, 1)); }
    if (FACILITIES[id]) { const c = Sim.cost(S, 1, id), poor = M.min < c.min || M.heat < c.heat, h = `<b>${c.min}</b>${c.heat ? ` <i>${c.heat}</i>` : ''}`; if (btn[id].h !== h) btn[id].q.innerHTML = btn[id].h = h; btn[id].b.classList.toggle('poor', poor); }
  }
  if (!$('adapt').hidden) {
    const has = Sim.count(S, 1, 'ganglion');
    set('a-note', !has ? 'Grow a ganglion to start adapting.' : M.research ? `Growing ${TECH[M.research.id].name.toLowerCase()}, ${Math.ceil((M.research.time || TECH[M.research.id].time) - M.research.t)} s left.` : `Each row is a choice. You have grown ${M.grown || 0} of the ${Sim.thoughts(M)} you can think of. ${(M.grown || 0) >= Sim.thoughts(M) ? 'Bring home a memory from a lost piece to grow another.' : 'Each memory brought home allows one more.'}`);
    for (const id in TECH) { const e = Sim.canResearch(S, 1, id), b = techRow[id], on = M.research && M.research.id === id;
      b.className = e === 'Known' ? 'has' : e === 'Turned down' ? 'lost' : e && !on ? 'no' : ''; b.setAttribute('aria-disabled', !!e); b.style.setProperty('--p', on ? M.research.t / (M.research.time || TECH[id].time) * 100 + '%' : '0%');
      const tx = e === 'Known' || e === 'Turned down' || e === 'Needs a memory' ? e : on ? 'Growing' : `${TECH[id].min} mineral, ${TECH[id].heat} heat`; if (b.children[2].textContent !== tx) b.children[2].textContent = tx; }
  }
  $('evolve').hidden = !may;
  if (may && !$('adapt').hidden) {
    const got = M.turned2 || [];
    set('v-note', M.form ? `You are a ${FORMS[M.form].name}. That cannot be undone.` : `Once a game, for good. Turn ${T.RIPE} cells into a strain to open its two forms. ${num(T.EVOLVE)} mineral.`);
    for (const id in FORMS) { const e = Sim.canEvolve(S, 1, id), b = formRow[id], q = FORMS[id].strain, n = Math.min(T.RIPE, got[q] || 0), ripe = n >= T.RIPE;
      b.className = e === 'Yours' ? 'has' : M.form ? 'lost' : e ? 'no' : ''; b.setAttribute('aria-disabled', !!e); b.style.setProperty('--p', M.form || ripe ? '0%' : n / T.RIPE * 100 + '%');
      const tx = M.form ? e : ripe ? `${num(T.EVOLVE)} mineral` : `${n} of ${T.RIPE} cells of ${STRAINS[q].name}`; if (b.children[2].textContent !== tx) b.children[2].textContent = tx; }
  }
  if (!$('kin').hidden) {
    const kin = foes.filter(m => m.line === 1), heir = Sim.heir(S), ripe = kin.find(m => Sim.lessons(S, m).length), piece = S.pieces.find(p => p.owner === 1);
    const best = kin.map(m => [m, Sim.learning(m)]).filter(q => q[1]).sort((a, b) => b[1].p - a[1].p)[0];
    [...$('k-steps').children].forEach((li, n) => li.classList.toggle('on', n === (ripe ? 2 : kin.length || piece ? 1 : 0)));
    set('k-note', ripe ? `${ripe.name} has learned ${Sim.lessons(S, ripe).map(t => MEMORY[t].name).join(' and ')}. Pull onto its nucleus to take it back.` : best ? `${best[0].name} is closest to a memory: ${MEMORY[best[1].id].name}, ${Math.floor(best[1].p * 100)}%.` : kin.length ? `${kin[0].name} is alive but has learned nothing yet.` : piece ? `A piece is drifting. It wakes in ${Math.ceil(piece.left)} s if you leave it.` : 'No piece of you is out there. Sever one near food, with an organ in it if you want to choose its temper.');
    set('k-heir', heir ? `If your nucleus falls, you go on as ${heir.name}.` : 'If your nucleus falls now, the game ends. With a living piece out there, you would go on as that piece.');
    for (const id in MEMORY) { const li = memRow[id], n = M.mem[id] || 0; li.hidden = !!MEMORY[id].town && !V; li.className = 'n' + n;
      const h = kin.map(m => [m, m.own[id] ? 'earned' : Math.floor(Math.min(0.99, (m.deeds[id] || 0) / MEMORY[id].need) * 100)]).filter(q => q[1] === 'earned' || q[1] >= 5).map(([m, v]) => `<b class="${v === 'earned' ? 'on' : ''}"><em style="background:${Draw.COLORS[m.id]}"></em>${m.name} ${v}${v === 'earned' ? '' : '%'}</b>`).join('');
      if (li.h !== h) li.children[4].innerHTML = li.h = h; }
  }
  // severed pieces stay on screen until they are resolved; other news fades
  const now = performance.now(); msgs = msgs.filter(m => now - m.t < (m.cls ? 10000 : 6500));
  const mine = S.pieces.filter(p => p.owner === 1 && !p.held).sort((a, b) => a.left - b.left).slice(0, 3);
  const rows = [...mine.map(p => ({ cls: p.raid && p.left >= 10 ? 'gain' : 'sev' + (p.left < 5 ? '' : ' warn'), at: p, text: p.raid ? `Raiders: ${p.n} cells following your pulls. They must take a nucleus or rejoin you within ${Math.max(0, Math.ceil(p.left))} s, or they wake as a rival.` : `${p.n} cells cut off. Pull onto them within ${Math.max(0, Math.ceil(p.left))} s, or they wake as ${p.temper ? `a ${TEMPERS[p.temper].name.toLowerCase()} rival` : 'a rival'}.` })), ...msgs].slice(lesson ? 99 : 0);
  const news = $('news'); while (news.children.length < rows.length) news.append(document.createElement('button')); while (news.children.length > rows.length) news.lastChild.remove();
  rows.forEach((r, n) => { const b = news.children[n]; if (b.textContent !== r.text) b.textContent = r.text; const c = r.cls || ''; if (b.className !== c) b.className = c; b.onclick = () => { if (r.at) go(r.at.x, r.at.y); }; });
  $('offer').hidden = !S.offers.some(q => q.k === 1);
  organ(); hint();
}
// one chip per pull: what it is doing, or that you have it to spare
function strip() {
  const M = S.minds[1], max = Math.max(M.pulls.length, Sim.maxPulls(S, 1)), P = M.pulls.slice().sort((a, b) => a.n - b.n), box = $('pulls');
  while (box.children.length < max) box.append(document.createElement('button')); while (box.children.length > max) box.lastChild.remove();
  for (let n = 0; n < max; n++) { const b = box.children[n], p = P[n], full = p && p.fill > 0.85, foe = p && S.o[p.y * W + p.x] > 1;
    const t = !p ? 'Free pull' : `Pull ${p.n}${p.strain ? `, ${STRAINS[p.strain].name}` : ''}: ${foe ? 'fighting' : full ? 'full, ready to move' : p.fill > 0.05 ? `filling ${Math.round(p.fill / 0.85 * 100)}%` : 'on its way'}`;
    if (b.textContent !== t) b.textContent = t; b.className = !p ? 'free' : full ? 'full' : ''; b.style.setProperty('--p', p ? Math.min(100, p.fill / 0.85 * 100) + '%' : '0%'); b.disabled = !p; b.onclick = () => { if (p) go(p.x + 0.5, p.y + 0.5); b.blur(); }; }
}
// the panel for the organ you clicked
function organ() {
  const b = ui.sel && Sim.getB(S, ui.sel), box = $('organ'); if (!b || b.owner !== 1 || S.d[b.i] > 0) { ui.sel = 0; box.hidden = true; return; }
  const M = S.minds[1], F = FACILITIES[b.type], k = STOKE[b.type]; box.hidden = false;
  set('g-name', F ? F.name : 'Nucleus'); set('g-does', k.does);
  set('g-state', b.prog < 1 ? 'Still growing' : !b.stoke ? `Burns ${k.burn} heat a second${b.type === 'nucleus' || b.type === 'heart' || b.type === 'carapace' ? '' : ', only while it has work'}` : M.cold ? 'Cold: no heat to burn' : 'Burning');
  set('g-stoke', b.stoke ? 'Let it cool (E)' : 'Stoke (E)'); $('g-stoke').setAttribute('aria-pressed', !!b.stoke); $('g-stoke').disabled = b.prog < 1;
  $('g-drop').hidden = !F; if (F) set('g-drop', `Dissolve, +${Sim.refund(b)} mineral`);
}
function placeOrgan() { // beside the organ, kept on screen
  const b = ui.sel && Sim.getB(S, ui.sel); if (!b || $('organ').hidden) return; const box = $('organ'), p = view.toPx(b.x + 0.5, b.y + 0.5), w = box.offsetWidth, h = box.offsetHeight, off = view.cam.z * 1.6 + 14;
  box.style.visibility = p.x < 0 || p.y < 0 || p.x > view.w || p.y > view.h ? 'hidden' : '';
  const x = p.x + off + w < view.w - 8 ? p.x + off : p.x - off - w; box.style.transform = `translate(${Math.round(Math.min(view.w - w - 8, Math.max(8, x)))}px, ${Math.round(Math.min(view.h - view.pad.b - h - 4, Math.max(70, p.y - h / 2)))}px)`;
}
function stoke(id) { const r = Sim.stoke(S, 1, id); if (r.err) { sfx.no(); flashHint(r.err); } else if (r.on) sfx.stoke(); else tone(120, 0.3, { to: 0.4 }); hud(); }
$('g-stoke').onclick = () => { stoke(ui.sel); $('g-stoke').blur(); };
$('g-drop').onclick = () => { const r = Sim.dissolve(S, 1, ui.sel); if (r.ok) sfx.pull(); ui.sel = 0; hud(); };
$('b-depth').onclick = e => { ui.depth = !ui.depth; $('b-depth').setAttribute('aria-pressed', ui.depth); e.currentTarget.blur(); };
// how much of each side the panels cover, so the map can scroll clear of them
function measure() {
  const on = !$('hud').hidden, r = id => $(id).getBoundingClientRect(), wide = view.w > 860;
  view.pad = !on ? { l: 0, r: 0, t: 0, b: 0 } : { l: wide && !($('adapt').hidden && $('kin').hidden) ? Math.max(r('adapt').width, r('kin').width) + 12 : wide && !$('coach').hidden ? r('coach').width + 12 : 24, r: wide ? r('side').width + 16 : 24, t: (wide ? r('stock').height : Math.max(r('side').height, r('stock').height)) + 16, b: r('dock').height + 16 };
  document.documentElement.style.setProperty('--dock', Math.round(r('dock').height) + 'px');
}

/* ---------- commands ---------- */
function go(x, y, z) { // to the middle of what the panels leave free
  const d = view.pad, phone = view.w <= 860 && !$('coach').hidden ? $('coach').offsetHeight : 0; z = z || Math.max(view.cam.z, 15); glide = { x: x - (d.l - d.r) / 2 / z, y: y - (d.t - d.b - phone) / 2 / z, z };
}
const pullNear = p => S.minds[1].pulls.findIndex(q => Math.hypot(q.x + 0.5 - p.x, q.y + 0.5 - p.y) < Math.max(0.9, 18 / view.cam.z));
const organNear = p => S.buildings.find(b => b.owner === 1 && !(S.d[b.i] > 0) && Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) < Math.max(b.type === 'nucleus' ? 1.4 : 1, 12 / view.cam.z));
const coreNear = p => { let to = null, bd = Math.max(THROW.r, 26 / view.cam.z); for (const m of S.minds) if (m && m.alive && m.id !== 1) { const b = Sim.getB(S, m.nuc), d = Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y); if (d < bd) { bd = d; to = m; } } return to; };
function pullAt(p) {
  const n = pullNear(p);
  if (n >= 0) { Sim.clearPull(S, 1, n); tone(120, 0.12, { to: 1.5 }); }
  else { const g = Sim.grip(S, 1, p.x, p.y), r = Sim.setPull(S, 1, g.x, g.y, Sim.canStrain(S) ? ui.strain : 0); if (r.err) { sfx.no(); flashHint(r.err); } else sfx.pull(); }
  routes(); preview(); hud();
}
function routes() { ui.routes.clear(); for (const p of S.minds[1].pulls) ui.routes.set(p.n, Object.assign(Sim.route(S, 1, p), { x: p.x, y: p.y })); }
function preview() { // which pull the next click would move
  ui.next = null; ui.hoverPull = -1; if (mode !== 'play' || tool !== 'pull' || !mouse || drag) return;
  ui.hoverPull = pullNear(mouse); if (ui.hoverPull >= 0 || organNear(mouse) || !Sim.inside(mouse.x | 0, mouse.y | 0)) return;
  const n = Sim.nextMove(S, 1); if (n >= 0) ui.next = { n, x: mouse.x, y: mouse.y };
}
function act(p, right) {
  if (mode !== 'play' || S.over) return;
  if (!right && tool === 'pull' && pullNear(p) < 0) { const b = organNear(p); if (b) { ui.sel = ui.sel === b.id ? 0 : b.id; $('adapt').hidden = $('kin').hidden = true; measure(); tone(200, 0.08); return hud(); } if (ui.sel) { ui.sel = 0; return hud(); } }
  if (right || tool === 'pull') return pullAt(p);
  if (tool === 'throw') {
    const m = coreNear(p), r = m ? Sim.throwTar(S, 1, m.id) : { err: Sim.canThrow(S, 1) || 'Click the nucleus of another mind. They are ringed in red.' };
    if (r.err) { sfx.no(); flashHint(r.err); } else tool = 'pull'; aim(); return hud();
  }
  if (tool === 'release') {
    const r = Sim.release(S, 1, p.x | 0, p.y | 0); if (r.err) { sfx.no(); flashHint(r.err); } else { tool = 'pull'; ui.strain = 0; routes(); flashHint('They are loose. Now pull onto the nucleus you want them to take.', true); }
    return hud();
  }
  if (FACILITIES[tool]) {
    const i = Sim.inside(p.x | 0, p.y | 0) ? (p.y | 0) * W + (p.x | 0) : -1, r = Sim.build(S, 1, tool, i);
    if (r.err) { sfx.no(); flashHint(r.err); } else { sfx.place(); if (!keys.has('shift')) tool = 'pull'; }
    aim(); hud();
  }
}
function aim() {
  ui.ghost = null; const m = mode === 'play' && tool === 'throw' && mouse && coreNear(mouse); ui.aimAt = mode === 'play' && tool === 'throw' ? m ? m.id : -1 : 0;
  if (mode === 'play' && mouse && FACILITIES[tool]) { const x = mouse.x | 0, y = mouse.y | 0, i = Sim.inside(x, y) ? y * W + x : -1; ui.ghost = { type: tool, x, y, r: FACILITIES[tool].r, ok: !Sim.canPlace(S, 1, tool, i) }; }
}
function wouldSever(c) { // flood from the nucleus with the cut in place
  const block = new Set(Sim.line(c.x0 | 0, c.y0 | 0, c.x1 | 0, c.y1 | 0).map(([x, y]) => y * W + x)), nuc = Sim.getB(S, S.minds[1].nuc).i, seen = new Uint8Array(N), q = [nuc]; seen[nuc] = 1; let n = 1, gone = 0;
  while (q.length) { const i = q.pop(), x = i % W, y = i / W | 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const j = (y + dy) * W + x + dx; if (Sim.inside(x + dx, y + dy) && !seen[j] && S.o[j] === 1 && !block.has(j)) { seen[j] = 1; n++; q.push(j); } } }
  for (const i of block) if (S.o[i] === 1 && i !== nuc && !(S.d[i] > 0)) gone++;
  c.temper = Sim.temperOf(S.buildings.filter(b => b.owner === 1 && !seen[b.i] && !block.has(b.i) && !(S.d[b.i] > 0)).map(b => b.type));
  return Math.max(0, S.minds[1].cells - n - gone);
}

const ptr = new Map(); let drag = null, pinch = 0;
const over = $('over');
over.addEventListener('contextmenu', e => e.preventDefault());
over.addEventListener('pointerdown', e => {
  over.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); glide = null;
  if (ptr.size === 2) { drag = null; ui.cut = ui.moving = null; const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
  mouse = view.toMap(e.clientX, e.clientY);
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button, moved: false, cut: tool === 'cut' && e.button === 0 && mode === 'play', pull: mode === 'play' && tool === 'pull' && e.button === 0 ? pullNear(mouse) : -1 };
  if (drag.cut) ui.cut = { x0: mouse.x, y0: mouse.y, x1: mouse.x, y1: mouse.y, n: 0 };
});
over.addEventListener('pointermove', e => {
  mouse = view.toMap(e.clientX, e.clientY);
  if (ptr.has(e.pointerId)) ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); view.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / (pinch || d)); pinch = d; return; }
  if (drag) {
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
    if (drag.cut) { ui.cut.x1 = mouse.x; ui.cut.y1 = mouse.y; ui.cut.n = wouldSever(ui.cut); }
    else if (drag.pull >= 0) { if (drag.moved) ui.moving = { n: drag.pull, x: mouse.x, y: mouse.y }; }
    else if (drag.moved) { view.cam.x -= (e.clientX - drag.x) / view.cam.z; view.cam.y -= (e.clientY - drag.y) / view.cam.z; view.clamp(); drag.x = e.clientX; drag.y = e.clientY; }
  }
  aim(); preview();
});
const up = e => {
  const had = ptr.size; ptr.delete(e.pointerId); ui.moving = null; if (!drag) return; const d = drag; drag = null;
  if (had > 1 || e.type === 'pointercancel') { ui.cut = null; return; }
  const p = view.toMap(e.clientX, e.clientY);
  if (d.cut) { const c = ui.cut; ui.cut = null; if (d.moved && Sim.cut(S, 1, c.x0, c.y0, p.x, p.y)) { if (Sim.letGo(S, 1)) { routes(); flashHint('Your pull into that piece has let go, so that it stays cut.', true); } tone(700, 0.12, { to: 0.3, type: 'square', v: 0.04 }); tool = 'pull'; } else if (d.moved) flashHint('That line crosses none of your tar.'); hud(); }
  else if (d.pull >= 0 && d.moved) { const g = Sim.grip(S, 1, p.x, p.y), r = Sim.movePull(S, 1, d.pull, g.x, g.y); if (r.err) { sfx.no(); flashHint(r.err); } else sfx.pull(); routes(); hud(); }
  else if (!d.moved && d.b !== 1) act(p, d.b === 2);
  preview();
};
over.addEventListener('pointerup', up); over.addEventListener('pointercancel', up);
over.addEventListener('pointerleave', () => { mouse = null; ui.ghost = ui.next = null; });
over.addEventListener('wheel', e => { e.preventDefault(); glide = null; view.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0014)); }, { passive: false });
function cycle() { // the strain of the pull under the mouse, or of the pulls to come
  if (!Sim.canStrain(S)) return flashHint(S.town || lesson ? 'There are no strains here.' : `Strains open at minute ${T.STRAIN_AT / 60}.`);
  const n = mouse ? pullNear(mouse) : -1; if (n < 0) return mix((ui.strain + 1) % STRAINS.length);
  const p = S.minds[1].pulls[n], r = Sim.setStrain(S, 1, n, ((p.strain || 0) + 1) % STRAINS.length); if (r.err) { sfx.no(); flashHint(r.err); } else tone(200, 0.1); routes(); hud(); hint();
}
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); keys.add(k); if (mode !== 'play') return;
  if (k === ' ') { e.preventDefault(); if (!e.repeat) card && card.hold ? closeCard() : pause(); } else if (k === 'q') choose('pull'); else if (k === 'escape') { $('adapt').hidden = $('kin').hidden = true; choose('pull'); } else if (k === 'x') choose('cut'); else if (k === 'r') choose('throw'); else if (k === 'g') choose('release'); else if (k === 'c') cycle(); else if (k === 't') choose('adapt'); else if (k === 'm' || k === 'k') choose('kin'); else if (k === 'v') $('b-depth').click();
  else if (k === 'e') { const b = mouse && organNear(mouse); if (b) stoke(b.id); else if (ui.sel) stoke(ui.sel); else flashHint('Point at one of your organs, or click it, to stoke it.'); }
  else if (k === 'f') { const p = S.pieces.find(p => p.owner === 1), n = Sim.getB(S, S.minds[1].nuc); p ? go(p.x, p.y) : n && go(n.x, n.y); }
  else if (k >= '1' && k <= '5') choose(Object.keys(FACILITIES)[k - 1]);
  if (k.startsWith('arrow')) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
addEventListener('resize', () => { view.resize(); measure(); if (mode === 'title') titleCam(); else view.clamp(); });

function pause(v) { paused = v == null ? !paused : v; $('paused').hidden = !paused || !$('start').hidden; $('b-pause').setAttribute('aria-pressed', paused); set('b-pause', paused ? 'Resume' : 'Pause'); }
$('b-pause').onclick = e => { pause(); e.currentTarget.blur(); };
$('b-speed').onclick = e => { speed = speed === 1 ? 2 : 1; e.currentTarget.setAttribute('aria-pressed', speed === 2); e.currentTarget.blur(); };
$('b-sound').onclick = e => { sound = !sound; e.currentTarget.setAttribute('aria-pressed', sound); e.currentTarget.blur(); };
$('b-help').onclick = () => { $('start').hidden = false; $('b-resume').hidden = false; pause(true); };
$('b-resume').onclick = () => { $('start').hidden = true; pause(false); };

function tipsButton() { set('b-tips', known.off ? 'Tips are off' : 'Tips are on'); $('b-tips').setAttribute('aria-pressed', !known.off); }
$('b-tips').onclick = () => { known.off = !known.off; if (!known.off) known.tips = {}; keep(); tipsButton(); }; // turning them on shows them all again

/* ---------- the campaign ---------- */
function chapters() {
  const box = $('c-list'), open = known.camp || 0; box.textContent = '';
  CHAPTERS.forEach((c, n) => { const b = document.createElement('button'), a = document.createElement('strong'), d = document.createElement('span'); b.id = 'ch-' + c.id; a.textContent = `${n + 1}. ${c.name}`; d.textContent = n > open ? 'Finish the one before it first' : n < open ? 'Done. Play it again' : c.goal; b.disabled = n > open; b.className = n < open ? 'done' : ''; b.append(a, d); b.onclick = () => chapter(n); box.append(b); });
}
function chapter(n) {
  const C = CHAPTERS[n]; wakeSound(); const mem = n ? Object.assign({}, (known.mems || [])[n - 1]) : {};
  begin(Town.newChapter(n, document.querySelector('input[name=diff]:checked').value, mem)); land();
  card = { id: 'intro', title: C.name, text: C.intro, hold: true, todo: C.goal + '. It lies to the east.', at: { x: S.town.x, y: S.town.y } }; coach();
}
/* ---------- moments: checkpoints taken from real games, see stages.js ---------- */
let saves = null; // fetched only when someone opens the list
function getSaves() {
  return saves = saves || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'saves.js'; s.onload = ok; s.onerror = () => { saves = null; no(new Error('saves.js did not load')); }; document.head.append(s); });
}
$('moments').ontoggle = () => { if ($('moments').open) getSaves().then(moments, () => { $('m-list').textContent = 'The saved moments could not be loaded. Close this and open it again to retry.'; }); };
function moments() {
  const box = $('m-list'); box.textContent = '';
  for (const g of Stages.STAGES) { if (!window.Saves[g.id]) continue; const b = document.createElement('button'), a = document.createElement('strong'), d = document.createElement('span'); b.id = 'mo-' + g.id; a.textContent = g.name; d.textContent = g.note; b.append(a, d); b.onclick = () => moment(g.id); box.append(b); }
}
async function moment(id) {
  wakeSound(); await getSaves(); const g = Stages.STAGES.find(q => q.id === id), at = window.Saves[id].look, state = await Stages.unpack(id); // loaded first: begin() must not see half a game
  begin(state); view.cam = { x: at.x, y: at.y, z: Math.max(15, view.minZoom()) }; view.clamp(); ui.weak = Sim.weakLinks(S, 1, 14);
  card = { id: 'moment', title: g.name, text: g.note, hold: true, at }; coach();
}
/* ---------- starting and ending ---------- */
function land() { const n = Sim.getB(S, S.minds[1].nuc); view.cam = { x: n.x + 5, y: n.y, z: Math.max(17, view.minZoom()) }; view.clamp(); }
function wakeSound() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); } catch { AC = null; } }
function toTitle() { $('hud').hidden = true; $('start').hidden = false; $('b-resume').hidden = true; msgs = []; $('news').textContent = ''; ui.depth = false; title(); }
function start(seed) {
  wakeSound(); lesson = null;
  begin(Sim.newGame(seed, document.querySelector('input[name=diff]:checked').value));
  land();
  say('Pull onto the coral first: it feeds you. Blue ore and a yellow vent are close by.'); hud();
}
function begin(state) {
  S = state; mode = 'play'; ui.pulls = true; tool = 'pull'; acc = 0; taken = 0; msgs = []; lesson = card = null; queue = []; quietAt = performance.now() + 9000; ui.mark = null; ui.depth = false; $('b-depth').setAttribute('aria-pressed', false); ui.fx = []; ui.weak = []; ui.strain = 0; glide = null; view.rm.fill(0);
  $('start').hidden = $('end').hidden = true; $('hud').hidden = false; $('adapt').hidden = $('kin').hidden = true; pause(false); hud(); measure(); routes(); ui.sel = 0; ui.next = null; coach();
}
function finish() {
  mode = 'end'; const o = S.over, M = S.minds[1], m = Math.floor(S.t / 60), s = Math.floor(S.t % 60);
  if (o.town && o.won && !S.stage) { const mems = known.mems = known.mems || []; mems[o.chapter] = Object.assign({}, M.mem); known.camp = Math.max(known.camp || 0, o.chapter + 1); keep(); chapters(); }
  const V = S.town, more = V && o.won && !S.stage && CHAPTERS[V.n + 1]; set('b-again', !V ? 'Land somewhere new' : more ? `Next: ${more.name}` : o.won ? 'Land on a planet' : 'Try again'); set('b-same', V ? 'All chapters' : 'Same planet again');
  $('b-again').onclick = () => !V ? start(fresh()) : more ? chapter(V.n + 1) : o.won ? start(fresh()) : chapter(V.n); $('b-same').onclick = () => { if (!V) return start(S.seed); $('end').hidden = true; toTitle(); $('c-list').scrollIntoView({ block: 'center' }); };
  if (S.stage) { const id = S.stage; set('b-again', 'Play this moment again'); $('b-again').onclick = () => moment(id); set('b-same', 'Back to the start'); $('b-same').onclick = () => { $('end').hidden = true; toTitle(); }; }
  set('e-title', V ? o.won ? CHAPTERS[V.n].name : 'Burned out' : o.won ? 'One mind' : 'Someone else'); set('e-line', V && o.won ? CHAPTERS[V.n].end : V && o.by === 'The settlers' ? 'They burned your nucleus, and no lost piece of you was left to wake in.' : o.won ? 'There is no tar on this planet that is not you.' : o.child ? `${o.by} took your nucleus. It used to be you, and no other piece of you was left to wake in.` : `${o.by} took your nucleus, and no lost piece of you was left to wake in.`);
  $('e-stats').innerHTML = ''; for (const [a, b] of V ? [['Time', `${m} min ${s} s`], ['Buildings taken', `${V.fallen} of ${V.count}`], ['Soldiers swallowed', V.lost], ['Settlers who got away', V.fled + V.units.filter(u => u.kind === 'settler').length], ['Memories you carry', Object.values(M.mem).reduce((a, b) => a + b, 0)]] : [['Time', `${m} min ${s} s`], ['Ground held', Math.round(M.cells / S.land * 100) + '%'], ['Rivals that were you', S.woken], ['Minds absorbed', taken], ['Memories brought home', Object.values(M.mem).reduce((a, b) => a + b, 0)], ['Bodies you have woken in', 1 + (S.lives || 0)], ...(M.form ? [['Evolved into', FORMS[M.form].name]] : [])]) { const d = document.createElement('dt'), v = document.createElement('dd'); d.textContent = a; v.textContent = b; $('e-stats').append(d, v); }
  $('hud').hidden = true; $('end').hidden = false; $('news').textContent = ''; card = null; queue = []; coach(); ui.ghost = ui.cut = null; ui.next = ui.moving = null; ui.sel = 0; ui.depth = false; $('b-depth').setAttribute('aria-pressed', false); ui.pulls = false; $('b-again').focus();
}
const fresh = () => Math.random() * 1e9 | 0;
$('b-learn').onclick = () => learn(); $('b-start').onclick = () => start(fresh());

/* ---------- loop ---------- */
let slowT = 0, weakT = 0;
function frame(now) {
  const ms = Math.min(250, now - last); last = now;
  const run = mode === 'title' ? 1.5 : mode === 'play' && !paused && !(card && card.hold) ? speed : 0; ui.still = !run;
  acc = Math.min(acc + ms / 1000 * run, 0.6);
  while (acc >= Sim.DT) { acc -= Sim.DT; Sim.step(S); events(); if (S.over) break; }
  if (S.over) { if (lesson) learn('Your nucleus fell, so here is the start again.'); else if (mode === 'play') finish(); else if (mode === 'title') title(); }
  if (mode === 'play') {
    const v = ms / 1000 * 620 / view.cam.z, k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0), dx = k('d', 'arrowright') - k('a', 'arrowleft'), dy = k('s', 'arrowdown') - k('w', 'arrowup');
    if (dx || dy) { glide = null; view.cam.x += dx * v; view.cam.y += dy * v; view.clamp(); }
    if (now - weakT > 700) { weakT = now; ui.weak = Sim.weakLinks(S, 1, 14); routes(); measure(); }
    if (now - slowT > 180) { slowT = now; if (lesson) teach(); lookForTips(now); if (mode === 'play') { hud(); if (ui.ghost) aim(); preview(); } }
    placeOrgan();
  }
  if (glide) { const g = 1 - Math.pow(0.88, ms / 16), c = view.cam; c.x += (glide.x - c.x) * g; c.y += (glide.y - c.y) * g; c.z += (glide.z - c.z) * g; const was = { x: c.x, y: c.y }; view.clamp(); if (Math.hypot(glide.x - c.x, glide.y - c.y) < 0.1 || Math.hypot(was.x - c.x, was.y - c.y) > 0.01) glide = null; }
  view.draw(S, ui, now, ms);
  requestAnimationFrame(frame);
}
function titleCam() { // your nucleus sits clear of the panel
  const n = Sim.getB(S, S.minds[1].nuc), z = Math.max(17, view.minZoom()); if (!n) return;
  view.cam = { x: n.x + 4 - (view.w > 860 ? Math.min(500, view.w) / 2 / z : 0), y: n.y, z };
}
function title() { // two minds play each other behind the title
  S = Sim.newGame(3, 'standard'); S.minds[1].ai = true; mode = 'title'; for (let i = 0; i < 450; i++) Sim.step(S); S.ev.length = 0;
  titleCam();
}
// For pictures of playtests (eval/framework.js): any saved state, held still, with all of the map in view
function show(o) { begin(Sim.load(o)); view.cam = { x: Sim.W / 2, y: Sim.H / 2, z: view.minZoom() }; view.clamp(); ui.weak = Sim.weakLinks(S, 1, 14); pause(true); $('paused').hidden = true; }
window.game = { moment, show, get S() { return S; }, get lesson() { return lesson; }, get card() { return card; }, view, ui, hud, tip,
  skip(sec) { for (let i = 0; i < sec * 10 && mode === 'play' && !S.over; i++) { Sim.step(S); events(); if (lesson && i % 2) teach(); } ui.weak = Sim.weakLinks(S, 1, 14); routes(); lookForTips(performance.now()); hud(); } }; // for poking at from the console

function boot(d) {
  tipsButton(); chapters(); for (const [id, c] of [['b-learn', known.done ? 'quiet' : 'go'], ['b-start', known.done ? 'go' : 'quiet']]) $(id).className = c;
  if (d && d.S) { begin(Sim.load(d.S)); view.cam = d.cam; taken = d.taken || 0; pause(true); } else title();
  requestAnimationFrame(t => { last = t; frame(t); });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => (mode === 'play' && !lesson ? { S: Sim.save(S), cam: view.cam, taken } : {}));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
