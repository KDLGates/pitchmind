/* Pitchmind interface: input, panels, sound and the main loop. */
(function () {
'use strict';
const { W, H, N, FACILITIES, STOKE, TECH, PAIRS, OTHER, HUSK, MEMORY, YOUNG, HOME, TEMPERS, T } = Sim;
const $ = id => document.getElementById(id);
const view = new Draw.View($('base'), $('over'));
const ui = { weak: [], fx: [], ghost: null, cut: null, pulls: false, routes: new Map(), next: null, moving: null, hoverPull: -1, sel: 0, depth: false };
let hoverTool = null, S, mode = 'title', tool = 'pull', paused = false, speed = 1, acc = 0, last = 0, mouse = null, glide = null, msgs = [], flash = null, taken = 0, toldStoke = false, toldKin = false;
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
function say(text, at, cls) { msgs.push({ text, at, cls, t: performance.now() }); if (msgs.length > 3) msgs.shift(); }
function ring(x, y, c, r = 5, d = 1.2) { ui.fx.push({ x, y, c, r, d, t: performance.now() / 1000 }); if (ui.fx.length > 40) ui.fx.shift(); }
const cap = s => s[0].toUpperCase() + s.slice(1);
function events() {
  for (const e of S.ev) {
    if (mode !== 'play') continue;
    const at = e.x != null ? { x: e.x, y: e.y } : null;
    if (e.k === 'severed') { sfx.severed(); ring(e.x, e.y, '#ffc21f', 7); }
    else if (e.k === 'woke') {
      ring(e.x, e.y, Draw.COLORS[e.id], 10, 2);
      if (e.from === 1) { sfx.woke(); const wants = e.wants ? ` It is growing ${TECH[e.wants].name}, which you turned down.` : '', tip = toldKin ? '' : ' Let it live, then take it back for what it learns.'; toldKin = true;
      say(`${e.name} has woken from your tar. ${TEMPERS[e.temper].name}: it ${TEMPERS[e.temper].does}.${e.temper === 'vengeful' ? '' : ` For ${YOUNG} s it still hates what you hate.`}${wants}${tip}`, at, 'sev'); }
      else say(`${e.name} has split from ${S.minds[e.from].name}.`, at);
    } else if (e.k === 'rejoined') { sfx.good(); say('The severed piece is you again.'); }
    else if (e.k === 'absorbed') { ring(e.x, e.y, '#f3ead6', 12, 2); if (e.by === 1) { taken++; sfx.good(); const got = [...e.lived.map(t => MEMORY[t].name), ...e.taught.map(t => TECH[t].name)]; say(`${e.name} is you ${S.minds[e.who].line === 1 ? 'again' : 'now'}. ${e.cells} cells folded in.${got.length ? ` You gained ${got.join(', ')}${e.lived.length ? `, ${HOME.min * e.lived.length} mineral and ${HOME.heat * e.lived.length} heat` : ''}.` : ''}`, at); } else if (e.who !== 1) say(`${e.byName} absorbed ${e.name}.`, at); }
    else if (e.k === 'lived') { ring(e.x, e.y, Draw.COLORS[e.who], 8, 2); tone(330, 0.5, { to: 1.5, v: 0.06 }); say(`${S.minds[e.who].name} has earned ${MEMORY[e.id].name}. Take it back and it is yours.`, at); }
    else if (e.k === 'heir') { sfx.woke(); ring(e.x, e.y, Draw.COLORS[1], 14, 3); ui.sel = 0; say(`${e.by} took your nucleus. You wake in ${e.name}, the piece you lost.`, at, 'sev'); go(e.x, e.y); }
    else if (e.k === 'husk') { sfx.good(); ring(e.x, e.y, '#b98bff', 8, 2); }
    else if (e.k === 'cold') { sfx.no(); say('Out of heat. Stoked organs have gone cold until you gather more.', null, 'sev warn'); }
    else if (e.k === 'quake') { sfx.quake(); say('The ground is about to split. Pool tar there or be ready to rejoin.', at, 'sev warn'); }
    else if (e.k === 'split') ring(e.x, e.y, '#ff6a2b', 8);
    else if (e.k === 'learned') { sfx.good(); say(`Adapted: ${TECH[e.id].name}. ${TECH[e.id].does}`); }
    else if (e.k === 'built') { sfx.place(); ring(e.x, e.y, '#5fe3cf', 4); if (e.type === 'ganglion') say('Ganglion grown. You have one more pull, and can adapt.', at); else if (!toldStoke) { toldStoke = true; say(`${FACILITIES[e.type].name} grown. Click it to stoke it with heat.`, at); } }
    else if (e.k === 'taken') { if (e.by === 1) say(`You took a ${FACILITIES[e.type].name.toLowerCase()} from ${S.minds[e.was].name}.`, at); else say(`${S.minds[e.by].name} took your ${FACILITIES[e.type].name.toLowerCase()}.`, at, 'sev'); }
    else if (e.k === 'nest' && e.by === 1) { sfx.good(); say('Burrow smothered. No more shears from there.', at); }
    else if (e.k === 'eaten' && e.by === 1) ring(e.x, e.y, '#ff9d88', 2, 0.6);
  }
  S.ev.length = 0;
}

/* ---------- panels, built once and then only updated ---------- */
const TOOLS = [['pull', 'Pull', 'Q'], ['cut', 'Sever', 'X'], null, ...Object.keys(FACILITIES).map((k, i) => [k, FACILITIES[k].name, String(i + 1)]), null, ['adapt', 'Adapt', 'T'], ['kin', 'Kin', 'K']];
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
const memRow = {};
for (const id in MEMORY) {
  const li = document.createElement('li'); li.innerHTML = '<strong></strong><span class="pips"><u></u><u></u><u></u></span><span></span><small></small><div class="num"></div>';
  li.children[0].textContent = MEMORY[id].name; li.children[2].textContent = MEMORY[id].does; li.children[3].textContent = `Earned by a piece that ${MEMORY[id].deed}`; $('k-list').append(li); memRow[id] = li;
}
for (const id in HUSK) {
  const b = document.createElement('button'); b.innerHTML = '<strong></strong><span></span>'; b.children[0].textContent = HUSK[id].name; b.children[1].textContent = HUSK[id].gives;
  b.onclick = () => { if (Sim.useHusk(S, 1, id).ok) sfx.good(); hud(); }; $('o-list').append(b);
}
function choose(id) {
  if (id === 'adapt' || id === 'kin') { const open = $(id).hidden; $('adapt').hidden = $('kin').hidden = true; $(id).hidden = !open; ui.sel = 0; measure(); hud(); return; }
  tool = id; ui.cut = null; ui.sel = 0; hud(); hint(); aim();
}
function flashHint(text) { flash = { text, t: performance.now() }; hint(); }

const HINTS = {
  pull: () => { const n = Sim.maxPulls(S, 1), u = S.minds[1].pulls.length; return u < n ? `Click the map and tar flows there. ${n - u} of ${n} pulls to spare.` : `All ${n} pulls are in use, so clicking moves pull ${S.minds[1].pulls[Sim.nextMove(S, 1)].n}. Drag a pull to move that one, or click it to drop it.`; },
  cut: () => 'Drag across your own tar to cut it. The piece wakes as its own mind, with a temper set by the organs in it. Let it live, then take it back for what it learned.',
  kin: () => 'You cannot change yourself, but a piece that has lived apart from you can. See what your lost pieces have earned.',
  adapt: () => 'Each pair is a choice: growing one turns the other down. A rival that wakes from you may grow what you refused, and taking it teaches you.',
};
function hint() {
  if (!S || mode !== 'play') return;
  const el = $('hint'); let text = '', bad = false;
  if (flash && performance.now() - flash.t < 2600) { text = flash.text; bad = true; }
  else {
    const id = hoverTool || tool;
    if (HINTS[id]) text = HINTS[id](); else { const c = Sim.cost(S, 1, id); text = `${FACILITIES[id].does} Costs ${c.min} mineral${c.heat ? ` and ${c.heat} heat` : ''}. Stoked: ${STOKE[id].does[0].toLowerCase() + STOKE[id].does.slice(1)}`; }
    if (!hoverTool && mouse && tool === 'pull') text = ground(mouse) || text;
  }
  if (el.textContent !== text) el.textContent = text; el.classList.toggle('bad', bad);
}
function ground(p) {
  const x = p.x | 0, y = p.y | 0; if (!Sim.inside(x, y)) return ''; const i = y * W + x, k = S.o[i];
  const pl = S.minds[1].pulls[pullNear(p)]; if (pl) return `Pull ${pl.n}. ${pl.fill > 0.85 ? 'Its pool is full, so it can be moved on.' : pl.fill > 0.05 ? `Filling, ${Math.round(pl.fill / 0.85 * 100)}%.` : 'Tar is on its way.'} Drag to move it, click to drop it.`;
  const w = ui.weak.find(w => Math.abs(w.i % W - x) <= 1 && Math.abs((w.i / W | 0) - y) <= 1); if (w) return `Weak link. A cut here severs ${w.n} cells.`;
  if (S.b[i] >= 0) { const b = Sim.getB(S, S.b[i]), who = k === 1 ? 'Your' : S.minds[k].name + '’s'; return b.type === 'nucleus' ? (k === 1 ? 'Your nucleus. If it falls, you end. Click it to stoke it.' : `${who} nucleus. Take it and ${S.minds[k].name} becomes you.`) : `${who} ${FACILITIES[b.type].name.toLowerCase()}${b.lit ? ', stoked' : ''}. ${FACILITIES[b.type].does}${k === 1 && b.prog >= 1 ? ' Click it to stoke it.' : ''}`; }
  if (S.nests.some(n => Math.hypot(n.x - x, n.y - y) < 1.6)) return 'Shear burrow. Cover it with deep tar to smother it for 25 mineral.';
  const hk = S.husks.find(h => Math.hypot(h.x - x, h.y - y) < 1.8); if (hk) return hk.by ? 'An empty husk. Someone has already fed on it.' : 'The husk of a dead mind. Cover it with deep tar to choose what to take from it.';
  if (k === 1 && S.d[i] > 0) return 'Severed. It cannot hear you until your tar touches it.';
  const res = S.ore[i] > 0.5 ? `Ore, ${Math.ceil(S.ore[i])} mineral left. ` : S.org[i] > 0.5 ? `Flora, worth ${Math.ceil(S.org[i])} tar. ` : S.ter[i] === Sim.VENT ? 'Vent. Gives heat forever. ' : S.ter[i] === Sim.LODE ? 'Lode. Gives mineral slowly but never runs out. ' : '';
  if (k > 1) { const M = S.minds[k]; return `${res}${M.name}, depth ${S.m[i].toFixed(1)}. ${TEMPERS[M.temper].name}: it ${TEMPERS[M.temper].does}.`; }
  if (S.ter[i] === Sim.BRINE) return S.minds[1].tech.film ? 'Brine. Your surface film shrugs it off.' : 'Brine. Tar dries out six times faster here, so crossings break easily.';
  if (S.ter[i] === Sim.ROCK) return 'Rock. Tar cannot climb it.';
  if (k === 1) return `${res}Your tar, depth ${S.m[i].toFixed(1)}${S.m[i] < 1.2 ? ': thin, easily broken' : S.m[i] > T.OVERFLOW ? ': spilling outward' : ''}.`;
  return res ? res + 'Pull tar over it to eat.' : '';
}

const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
function hud() {
  if (mode !== 'play') return;
  const M = S.minds[1];
  for (const [k, v] of [['mass', M.mass], ['min', M.min], ['heat', M.heat]]) {
    set('s-' + k, Math.floor(v).toLocaleString('en-US')); const r = M.rate[k]; set('r-' + k, (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(1)); $('r-' + k).className = r < -0.05 ? 'down' : '';
  }
  const g = M.cells / S.land; set('g-num', `${(g * 100).toFixed(g < 0.1 ? 1 : 0)}% of ${T.GOAL * 100}%`); $('g-bar').style.width = Math.min(100, g / T.GOAL * 100) + '%';
  const foes = S.minds.filter(m => m && m.alive && m.id > 1);
  set('g-minds', foes.length ? `${foes.length} rival ${foes.length > 1 ? 'minds' : 'mind'}` : 'You are the only mind');
  const box = $('minds'); while (box.children.length < foes.length) { const b = document.createElement('button'); b.innerHTML = '<em></em><strong></strong><span class="num"></span><small></small><small class="learn"></small>'; box.append(b); }
  while (box.children.length > foes.length) box.lastChild.remove();
  foes.forEach((m, n) => { const b = box.children[n], e = b.children; e[0].style.background = Draw.COLORS[m.id];
    const line = (m.line === 1 ? 'Was you. ' : m.first ? 'Lost at planetfall. ' : '') + `${TEMPERS[m.temper].name}: ${TEMPERS[m.temper].does}`, learn = Object.keys(m.tech).filter(t => !M.tech[t]).map(t => TECH[t].name), grow = m.research && !M.tech[m.research.id] ? `Growing ${TECH[m.research.id].name}, ${Math.ceil((m.research.time || TECH[m.research.id].time) - m.research.t)} s` : '', kin = m.line === 1, gains = [...(kin ? Object.keys(m.own).filter(t => (M.mem[t] || 0) < 3).map(t => MEMORY[t].name) : []), ...learn];
    const extra = gains.length ? `Take it for ${gains.join(', ')}` : kin && Sim.atPeace(S, M, m) ? `On your side for ${Math.ceil(YOUNG - S.t + m.born)} s` : grow;
    if (e[1].textContent !== m.name) e[1].textContent = m.name; const p = (m.cells / S.land * 100).toFixed(1) + '%'; if (e[2].textContent !== p) e[2].textContent = p; if (e[3].textContent !== line) e[3].textContent = line; if (e[4].textContent !== extra) e[4].textContent = extra;
    b.onclick = () => { const q = Sim.getB(S, m.nuc); if (q) go(q.x, q.y); }; });
  for (const id in btn) {
    btn[id].b.setAttribute('aria-pressed', id === 'adapt' || id === 'kin' ? !$(id).hidden : id === tool);
    if (FACILITIES[id]) { const c = Sim.cost(S, 1, id), poor = M.min < c.min || M.heat < c.heat, h = `<b>${c.min}</b>${c.heat ? ` <i>${c.heat}</i>` : ''}`; if (btn[id].h !== h) btn[id].q.innerHTML = btn[id].h = h; btn[id].b.classList.toggle('poor', poor); }
  }
  if (!$('adapt').hidden) {
    const has = Sim.count(S, 1, 'ganglion');
    set('a-note', !has ? 'Grow a ganglion to start adapting.' : M.research ? `Growing ${TECH[M.research.id].name.toLowerCase()}, ${Math.ceil((M.research.time || TECH[M.research.id].time) - M.research.t)} s left.` : `Each row is a choice. You have grown ${M.grown || 0} of the ${Sim.thoughts(M)} you can think of. ${(M.grown || 0) >= Sim.thoughts(M) ? 'Bring home a memory from a lost piece to grow another.' : 'Each memory brought home allows one more.'}`);
    for (const id in TECH) { const e = Sim.canResearch(S, 1, id), b = techRow[id], on = M.research && M.research.id === id;
      b.className = e === 'Known' ? 'has' : e === 'Turned down' ? 'lost' : e && !on ? 'no' : ''; b.setAttribute('aria-disabled', !!e); b.style.setProperty('--p', on ? M.research.t / (M.research.time || TECH[id].time) * 100 + '%' : '0%');
      const tx = e === 'Known' || e === 'Turned down' || e === 'Needs a memory' ? e : on ? 'Growing' : `${TECH[id].min} mineral, ${TECH[id].heat} heat`; if (b.children[2].textContent !== tx) b.children[2].textContent = tx; }
  }
  if (!$('kin').hidden) {
    const kin = foes.filter(m => m.line === 1), next = Sim.heir(S);
    set('k-note', next ? `If your nucleus falls, you wake in ${next.name}, with only the memories it has earned.` : 'Nothing you lost is alive. If your nucleus falls, that is the end.');
    for (const id in MEMORY) { const li = memRow[id], n = M.mem[id] || 0; li.className = 'n' + n;
      const h = kin.map(m => [m, m.own[id] ? 'earned' : Math.floor(Math.min(0.99, (m.deeds[id] || 0) / MEMORY[id].need) * 100)]).filter(q => q[1] === 'earned' || q[1] >= 5).map(([m, v]) => `<b class="${v === 'earned' ? 'on' : ''}"><em style="background:${Draw.COLORS[m.id]}"></em>${m.name} ${v}${v === 'earned' ? '' : '%'}</b>`).join('');
      if (li.h !== h) li.children[4].innerHTML = li.h = h; }
  }
  // severed pieces stay on screen until they are resolved; other news fades
  const now = performance.now(); msgs = msgs.filter(m => now - m.t < (m.cls ? 9000 : 6000));
  const mine = S.pieces.filter(p => p.owner === 1).sort((a, b) => a.left - b.left).slice(0, 3);
  const rows = [...mine.map(p => ({ cls: 'sev' + (p.left < 5 ? '' : ' warn'), at: p, text: `${p.n} cells severed. Rejoin within ${Math.max(0, Math.ceil(p.left))} s, or let them wake${p.temper ? ' ' + TEMPERS[p.temper].name.toLowerCase() : ''}.`, go: 'Show' })), ...msgs];
  const news = $('news'); while (news.children.length < rows.length) news.append(document.createElement('button')); while (news.children.length > rows.length) news.lastChild.remove();
  rows.forEach((r, n) => { const b = news.children[n]; if (b.textContent !== r.text) b.textContent = r.text; const c = r.cls || ''; if (b.className !== c) b.className = c; b.onclick = () => { if (r.at) go(r.at.x, r.at.y); }; });
  const pn = `${M.pulls.length}/${Sim.maxPulls(S, 1)}`; if (btn.pull.q.textContent !== pn) btn.pull.q.textContent = pn;
  $('offer').hidden = !S.offers.some(q => q.k === 1);
  organ(); hint();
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
  view.pad = !on ? { l: 0, r: 0, t: 0, b: 0 } : { l: wide && !($('adapt').hidden && $('kin').hidden) ? Math.max(r('adapt').width, r('kin').width) + 12 : 24, r: wide ? r('side').width + 16 : 24, t: (wide ? r('stock').height : Math.max(r('side').height, r('stock').height)) + 16, b: r('dock').height + 16 };
}

/* ---------- commands ---------- */
function go(x, y, z) { glide = { x, y, z: z || Math.max(view.cam.z, 15) }; }
const pullNear = p => S.minds[1].pulls.findIndex(q => Math.hypot(q.x + 0.5 - p.x, q.y + 0.5 - p.y) < Math.max(0.9, 18 / view.cam.z));
const organNear = p => S.buildings.find(b => b.owner === 1 && !(S.d[b.i] > 0) && Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) < Math.max(b.type === 'nucleus' ? 1.4 : 1, 12 / view.cam.z));
function pullAt(p) {
  const n = pullNear(p);
  if (n >= 0) { Sim.clearPull(S, 1, n); tone(120, 0.12, { to: 1.5 }); }
  else { const r = Sim.setPull(S, 1, p.x, p.y); if (r.err) { sfx.no(); flashHint(r.err); } else sfx.pull(); }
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
  if (FACILITIES[tool]) {
    const i = Sim.inside(p.x | 0, p.y | 0) ? (p.y | 0) * W + (p.x | 0) : -1, r = Sim.build(S, 1, tool, i);
    if (r.err) { sfx.no(); flashHint(r.err); } else { sfx.place(); if (!keys.has('shift')) tool = 'pull'; }
    aim(); hud();
  }
}
function aim() {
  ui.ghost = null;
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
  if (d.cut) { const c = ui.cut; ui.cut = null; if (d.moved && Sim.cut(S, 1, c.x0, c.y0, p.x, p.y)) { tone(700, 0.12, { to: 0.3, type: 'square', v: 0.04 }); tool = 'pull'; } else if (d.moved) flashHint('That line crosses none of your tar.'); hud(); }
  else if (d.pull >= 0 && d.moved) { const r = Sim.movePull(S, 1, d.pull, p.x, p.y); if (r.err) { sfx.no(); flashHint(r.err); } else sfx.pull(); routes(); hud(); }
  else if (!d.moved && d.b !== 1) act(p, d.b === 2);
  preview();
};
over.addEventListener('pointerup', up); over.addEventListener('pointercancel', up);
over.addEventListener('pointerleave', () => { mouse = null; ui.ghost = ui.next = null; });
over.addEventListener('wheel', e => { e.preventDefault(); glide = null; view.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0014)); }, { passive: false });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); keys.add(k); if (mode !== 'play') return;
  if (k === ' ') { e.preventDefault(); if (!e.repeat) pause(); } else if (k === 'q') choose('pull'); else if (k === 'escape') { $('adapt').hidden = $('kin').hidden = true; choose('pull'); } else if (k === 'x') choose('cut'); else if (k === 't') choose('adapt'); else if (k === 'k') choose('kin'); else if (k === 'v') $('b-depth').click();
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

/* ---------- starting and ending ---------- */
function start(seed) {
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); } catch { AC = null; }
  begin(Sim.newGame(seed, document.querySelector('input[name=diff]:checked').value));
  const n = Sim.getB(S, S.minds[1].nuc); view.cam = { x: n.x + 5, y: n.y, z: Math.max(17, view.minZoom()) }; view.clamp();
  say('Pull your tar over the coral flora first. Blue ore and yellow vents are close by. Pale crystal lodes further out never run dry.'); hud();
}
function begin(state) {
  S = state; mode = 'play'; ui.pulls = true; tool = 'pull'; acc = 0; taken = 0; msgs = []; ui.fx = []; ui.weak = []; glide = null; view.rm.fill(0);
  $('start').hidden = $('end').hidden = true; $('hud').hidden = false; $('adapt').hidden = $('kin').hidden = true; pause(false); hud(); measure(); routes(); ui.sel = 0; ui.next = null;
}
function finish() {
  mode = 'end'; const o = S.over, M = S.minds[1], m = Math.floor(S.t / 60), s = Math.floor(S.t % 60);
  set('e-title', o.won ? 'One mind' : 'Someone else'); set('e-line', o.won ? 'There is no tar on this planet that is not you.' : o.child ? `${o.by} took your nucleus. It used to be you, and no other piece of you was left to wake in.` : `${o.by} took your nucleus, and no lost piece of you was left to wake in.`);
  $('e-stats').innerHTML = ''; for (const [a, b] of [['Time', `${m} min ${s} s`], ['Ground held', Math.round(M.cells / S.land * 100) + '%'], ['Rivals that were you', S.woken], ['Minds absorbed', taken], ['Memories brought home', Object.values(M.mem).reduce((a, b) => a + b, 0)], ['Bodies you have woken in', 1 + (S.lives || 0)]]) { const d = document.createElement('dt'), v = document.createElement('dd'); d.textContent = a; v.textContent = b; $('e-stats').append(d, v); }
  $('hud').hidden = true; $('end').hidden = false; $('news').textContent = ''; ui.ghost = ui.cut = null; ui.next = ui.moving = null; ui.sel = 0; ui.depth = false; $('b-depth').setAttribute('aria-pressed', false); ui.pulls = false; $('b-again').focus();
}
const fresh = () => Math.random() * 1e9 | 0;
$('b-start').onclick = () => start(fresh()); $('b-again').onclick = () => start(fresh()); $('b-same').onclick = () => start(S.seed);

/* ---------- loop ---------- */
let slowT = 0, weakT = 0;
function frame(now) {
  const ms = Math.min(250, now - last); last = now;
  const run = mode === 'title' ? 1.5 : mode === 'play' && !paused ? speed : 0;
  acc = Math.min(acc + ms / 1000 * run, 0.6);
  while (acc >= Sim.DT) { acc -= Sim.DT; Sim.step(S); events(); if (S.over) break; }
  if (S.over) { if (mode === 'play') finish(); else if (mode === 'title') title(); }
  if (mode === 'play') {
    const v = ms / 1000 * 620 / view.cam.z, k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0), dx = k('d', 'arrowright') - k('a', 'arrowleft'), dy = k('s', 'arrowdown') - k('w', 'arrowup');
    if (dx || dy) { glide = null; view.cam.x += dx * v; view.cam.y += dy * v; view.clamp(); }
    if (now - weakT > 700) { weakT = now; ui.weak = Sim.weakLinks(S, 1, 14); routes(); measure(); }
    if (now - slowT > 180) { slowT = now; hud(); if (ui.ghost) aim(); preview(); }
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
window.game = { get S() { return S; }, view, ui, hud }; // for poking at from the console

function boot(d) {
  if (d && d.S) { begin(Sim.load(d.S)); view.cam = d.cam; taken = d.taken || 0; pause(true); } else title();
  requestAnimationFrame(t => { last = t; frame(t); });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => (mode === 'play' ? { S: Sim.save(S), cam: view.cam, taken } : {}));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
})();
