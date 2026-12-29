// Who plays: what a player wants, and separately how well they play. The habits themselves are in ../play.js.
'use strict';
const G = require('../sim.js'), P = require('../play.js');
const NEVER = 1e9;
// strike: when it stops only growing and goes for a nucleus, in seconds. every: seconds between its decisions in a fight
const INTENTS = {
  steady:   { strike: 240, every: 5, stokes: true, note: 'grows for four minutes, then puts most pulls on one rival nucleus at a time' },
  splitter: { strike: 240, every: 5, stokes: true, splits: true, note: 'as steady, and cuts pieces of itself loose on purpose, lets them learn, and takes them back' },
  rusher:   { strike: 100, every: 5, stokes: true, note: 'as steady, but goes for a nucleus after a minute and a half' },
  grower:   { strike: NEVER, every: 5, stokes: true, peaceful: true, note: 'grows, builds and adapts, and never pulls into anybody else' },
};
// slow: times as long between decisions, and before the first attack. dawdle: how much longer it takes to think about growing.
// lapse: share of five-second stretches spent looking elsewhere, when it decides nothing. These numbers are guesses about people.
const SKILLS = {
  novice:  { slow: 2.4, late: 1.75, dawdle: 0.45, lapse: 0.25, clumsy: true },
  regular: { slow: 1.5, late: 1.25, dawdle: 0.25, lapse: 0.1 },
  expert:  { slow: 1,   late: 1,    dawdle: 0,    lapse: 0.03 },
};
const IDLE = ['asleep', 'hand'];

function find(name) {
  if (IDLE.includes(name) || name === 'none') return null;
  const [i, s = 'exact'] = name.split('@'), I = INTENTS[i], K = s === 'exact' ? { slow: 1, late: 1, dawdle: 0, lapse: 0 } : SKILLS[s]; if (!I || !K) throw new Error(`no player called ${name}`);
  return { I, K, st: { ...I, strike: I.strike * K.late, every: I.every * K.slow, slow: !!K.clumsy, stokes: I.stokes && !K.clumsy } };
}
// What a player carries from one step to the next. Plain data, so that a run can go back to any moment.
const memo = (name, seed) => { const w = find(name); return w && { name, r: seed | 0, away: false, ...P.newMemo('steady'), style: name, st: w.st }; };
function chance(m) { m.r = (m.r + 0x6D2B79F5) | 0; let t = Math.imul(m.r ^ (m.r >>> 15), m.r | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// Before every step. Returns what the player set out to do, when it is worth writing down
function before(S, m) {
  const K = find(m.name).K, M = S.minds[1];
  if (S.tick % 50 === 0) m.away = chance(m) < K.lapse;
  if (m.away) { M.ai = true; M.think = Math.max(M.think, 0.2); return null; }
  const let0 = m.let, was = S.pieces.filter(p => p.owner === 1).length;
  P.drive(S, m);
  if (!K.clumsy && K.dawdle && S.tick % 10 === 0 && M.think < 2.4) M.think += K.dawdle;
  return m.let && !let0 && S.pieces.filter(p => p.owner === 1).length > was ? 'cuts a piece of itself loose on purpose' : null;
}
// After every step: a peaceful player lets go of any pull into somebody else, unless they are at its nucleus
function after(S, m) {
  if (!m.st.peaceful || S.over) return; const M = S.minds[1], n = G.getB(S, M.nuc); if (!n || !M.pulls.length) return;
  M.pulls = M.pulls.filter(p => { const i = p.y * G.W + p.x, theirs = (S.o[i] && S.o[i] !== 1) || (S.wid && S.wid[i] > 0); return !theirs || Math.hypot(p.x - n.x, p.y - n.y) < 9; });
}

const HELP = 'the rivals’ own thinking grows, builds, adapts and fetches cut-off pieces for it. It reads the whole map exactly and never overlooks a piece adrift';
const bots = {};
for (const [i, I] of Object.entries(INTENTS)) for (const s of Object.keys(SKILLS)) bots[`${i}@${s}`] = { intent: I.note[0].toUpperCase() + I.note.slice(1) + '.', skill: s, help: HELP };
bots.asleep = { intent: 'Does nothing at all.', skill: 'none', help: '' };
bots.hand = { intent: 'Somebody giving orders one at a time.', skill: 'a person or Claude', help: 'the clock waits between orders' };
module.exports = { INTENTS, SKILLS, bots, find, memo, before, after };
