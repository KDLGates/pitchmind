# How Pitchmind is evaluated

This folder plays Pitchmind with scripted players, records what happened, and checks the recordings against the rules below. The rules belong to this game. The parts every game shares are in `kit/`, a copy from [Fun Lab](https://github.com/KDLGates/fun-lab). Don't edit the copy: change it there and copy it again.

Nothing here has been played by a person. Every number is about scripted players, and says so when it is quoted.

## What a game should be like

**Agreed** means Kris said so. **Proposed** means it is a guess at what they want, waiting for them to agree, change it or throw it out. The ranges are deliberately wide. If a rule turns out to be wrong, change it here and say why. Never bend a check to fit a result.

| Rule | | What it says |
|---|---|---|
| S1 | agreed | Getting your own empire split is worth it. A player who lets pieces go and takes them back wins at least as often as one who plays the same way without. |
| L1 | proposed | Doing nothing never wins. |
| L2 | proposed | Growing and never reaching for another mind wins at most half as often as going for one. |
| E1 | proposed | Each level suits its player. Calm: 50 to 90% at ordinary skill, and at least 40% for a novice. Standard: 25 to 60% at ordinary skill. Fractious: 15 to 50% for an expert. |
| E2 | proposed | The same intent wins more often when it is played better. |
| D1 | proposed | The best way to play wins at most half again as often as the next best, at equal skill. |
| F1 | proposed | Losing for good is seen coming: at least 20 seconds of danger first, nine times in ten. |
| C1 | proposed | Being outgrown is not the end. From the checkpoint where another mind is half as big again, at least one player in five still wins. |
| Q1 | proposed | A player who acts is idle for at most a tenth of a game. |
| G1 | proposed | The end does not drag. Once the result is plain, half of all games are over within three minutes. |
| G2 | proposed | A game comes to an end. At most one in ten is still undecided after 25 minutes. |

Each rule is a check in `framework.js`. A check answers held, broken, or not enough games to say.

## Who plays

An intent and a skill make a player, such as `splitter@regular`.

- **Intents:** `steady` grows for four minutes and then goes for one nucleus at a time. `splitter` does the same and also cuts pieces of itself loose on purpose. `rusher` attacks after a minute and a half. `grower` never touches anybody. The habits come from `../play.js`.
- **Skills:** `novice`, `regular` and `expert` differ in how long they take between decisions, how late they first attack and how often they look away. The sizes of those slips are guesses about people.
- `asleep` does nothing. `hand` is somebody giving orders one at a time.
- A bare name such as `steady` never slips, and plays exactly as `play.js` does.

**Help they get:** the rivals' own thinking does their growing, building, adapting and fetching. They read the whole map exactly and never overlook a piece adrift, which a person does.

## Where games begin

`start`, `calm` and `fractious` are whole games on the three levels. `ch1` to `ch3` are the campaign. The rest are the title screen's checkpoints, from `../stages.js`.

## What a script can promise

`node eval/test.js` holds these. They are about the measuring, not about whether the game is good.

- **P1** A player that never slips plays exactly what `play.js` plays.
- **P2** Runs repeat, and go back exactly to any moment, whatever is played in between.
- **P3** Less skill decides less often.
- **P4** The peaceful player never pulls into somebody else.
- **P5** A game played by hand can be remade from its orders, and a refused order says why.
- **P6** Changing the game mid-run is counted as help, and a spoiled game really has nobody to fear.
- **P7** Every finding is complete.

The player's own save is not good enough for P2. It rounds, and leaves out what the game works out again, so a minute later several hundred cells have a different owner. `world.js` therefore saves everything, including what `sim.js` keeps between steps.

## Commands

```
node eval/test.js                                    the promises, in under a minute
node eval/run.js                                     everything it can do
node eval/run.js check                               is the framework sound, from every starting point
node eval/run.js play NAME --bots a,b --warps c --seeds 10
node eval/run.js report NAME                         the rules, against those games
node eval/run.js compare BEFORE AFTER                what a change did
```

Runs go in `runs/`, which is not committed. What they taught us goes in `findings.jsonl`, one finding a line, and Fun Lab reads that file.

## What this cannot tell you

- **Whether it is fun.** The players do not get bored, confused or surprised.
- **Whether it is clear.** Kris was confused by spreading, depth, pulls and memories. No scripted player can be.
- **How a person's win rate compares.** Use these numbers to compare one version or one way of playing with another.
