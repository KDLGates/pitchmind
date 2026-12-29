# How Pitchmind is evaluated

This framework is Pitchmind's own. The game is about the parts of you that come off, so that is what it measures:

- **Pieces** (`pieces.js`). Every piece that is cut off is followed through its life: how it came off, whether it was fetched or woke, what it learned, and how it ended.
- **Crossroads** (`crossroads.js`). A game is saved exactly at a real decision, such as a piece adrift. Each answer is then carried on into the same futures by the same player. That shows whether the answer matters and whether one answer is always right, which a win rate cannot.
- **Whole games** (`framework.js`). Players who differ in intent and skill, for how games end and whether the levels suit their players.

Saving and replaying runs, playing many at once, and the pages that show them come from [Fun Lab](https://github.com/KDLGates/fun-lab)'s shared kit, copied into `kit/`. The kit is a recommendation ([its own words](kit/README.md)), and this framework is ours to change. Its general measure of boredom is shown but no rule here rests on it, because quiet with something to weigh is good in this game.

Nothing here has been played by a person. Every number is about scripted players, and says so when it is quoted.

## What a game should be like

**Agreed** means Kris said so. **Proposed** means it is a guess at what they want, waiting for them to agree, change it or throw it out. The ranges are deliberately wide. If a rule turns out to be wrong, change it here and say why. Never bend a check to fit a result.

| Rule | | What it says |
|---|---|---|
| S1 | agreed | Getting your own empire split is worth it. Cutting a piece loose leaves you at least as well off as staying whole, and a player who does it wins at least as often as one who does not. |
| S2 | proposed | Fetching a lost piece and letting it go are both right sometimes. Where one is clearly better, each is that one at least a fifth of the time. |
| S3 | proposed | A piece that wakes gets to live. At least half of them learn something, and a splitting player brings at least a quarter home wiser. |
| S4 | proposed | Going on as a lost piece is a second chance. At least a third of those who do are still there three minutes later. |
| L1 | proposed | Doing nothing never wins. |
| L2 | proposed | Growing and never reaching for another mind wins at most half as often as going for one. |
| E1 | proposed | Each level suits its player. Calm: 50 to 90% at ordinary skill, and at least 40% for a novice. Standard: 25 to 60% at ordinary skill. Fractious: 15 to 50% for an expert. |
| E2 | proposed | The same intent wins more often when it is played better. |
| D1 | proposed | The best way to play wins at most half again as often as the next best, at equal skill. |
| F1 | proposed | Losing for good is seen coming: at least 20 seconds of danger first, nine times in ten. |
| C1 | proposed | Being outgrown is not the end. From the checkpoint where another mind is half as big again, at least one player in five still wins. |
| D2 | proposed | Attacking or growing, and what to do with a husk, are open questions too. Where one answer is clearly better, each is that one at least a tenth of the time. |
| Q1 | proposed | Something happens to you in nearly every minute. At most one in five passes without news, after the first two. |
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

## How a crossroads is scored

Five decisions are replayed: a piece adrift, cutting a limb on purpose, taking a wiser piece back, attacking or growing, and a husk. After four minutes a future is worth 1 if the game was won and 0 if it was lost. If it is still going, it is worth your share of the tar between you and the largest other mind. One point is a hundredth of that.

An answer is clearly better when it beats the next by five points and by more than its futures scatter. The answers are as good as the scripted player who carries them out, so a small edge says little about a person.

## What a script can promise

`node eval/test.js` holds these. They are about the measuring, not about whether the game is good.

- **P1** A player that never slips plays exactly what `play.js` plays.
- **P2** Runs repeat, and go back exactly to any moment, whatever is played in between.
- **P3** Less skill decides less often.
- **P4** The peaceful player never pulls into somebody else.
- **P5** A game played by hand can be remade from its orders, and a refused order says why.
- **P6** Changing the game mid-run is counted as help, and a spoiled game really has nobody to fear.
- **P7** Every finding is complete.
- **P8** Every piece that comes off is followed to an end, and no waking is missed.
- **P9** A crossroads repeats exactly.

The player's own save is not good enough for P2. It rounds, and leaves out what the game works out again, so a minute later several hundred cells have a different owner. `world.js` therefore saves everything, including what `sim.js` keeps between steps.

## Commands

```
node eval/test.js                                    the promises, in under a minute
node eval/run.js                                     everything it can do
node eval/run.js check                               is the framework sound, from every starting point
node eval/run.js play NAME --bots a,b --warps c --seeds 10
node eval/run.js lives NAME                          what became of every piece in those games
node eval/run.js cross NAME --kinds adrift,split     replay decisions with each answer
node eval/run.js report NAME                         the rules, against those games and the decisions replayed on the same build
node eval/run.js compare BEFORE AFTER                what a change did
```

Runs go in `runs/`, which is not committed. What they taught us goes in `findings.jsonl`, one finding a line, and Fun Lab reads that file.

## Known weak spots

- `pressure` sits near .5 whenever a fissure is under you or ground changes hands, so the kit misses most quiet stretches. It counted a little over two minutes in a game where nothing much happened for ten. Q1 is Pitchmind's own measure, but it counts small pieces coming off as news and is probably too kind as well.
- A crossroads looks four minutes ahead. A memory that pays off later than that is not counted.
- Moments from one game resemble each other. Check a close result game by game before believing it.
- The scripted player chooses what to cut by a simple rule. A person may cut better pieces at better moments.

## What this cannot tell you

- **Whether it is fun.** The players do not get bored, confused or surprised.
- **Whether it is clear.** Kris was confused by spreading, depth, pulls and memories. No scripted player can be.
- **How a person's win rate compares.** Use these numbers to compare one version or one way of playing with another.
