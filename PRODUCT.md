# Riftline Arena — Product direction

Riftline Arena is a competitive fantasy card tactics game about controlling two bridges across three arenas. Its first audience is people who enjoy short real-time strategy matches and want to send a playable link to a friend. All game copy is in English.

## Why it exists

A good Riftline match should leave the player with one clear decision to rethink. Should they spend charge now or save for a stronger counterattack? Should they pressure the other lane before overtime? The two crossings concentrate combat and make each lane's commitments visible.

The repeatable loop is **learn a tactic → build a deck → play a short duel → see what happened → revise the deck**. Training, tactical challenges and the fighter profiles explain the mechanics a player meets during a duel.

## Why a browser

A browser build gives playtesters one link and no install. Every screen is one phone-style portrait column that fits the window height, so a phone and a desktop window show the same layout without zooming. Mouse, keyboard and touch all work: taps and drags deploy cards, and a long press drags cards in the deck editor. TypeScript lets one deterministic simulation run in the Canvas client, in the tests and on the match server. Vite produces the client bundle. Docker reproduces the full stack locally, and Cloudflare Workers host it publicly.

## Release path

| Milestone | Deliverable | Status |
| --- | --- | --- |
| First session | Default deck, field manual, guided drill, two crossings, fighter collection and local duels. | Done |
| Combat depth | 16 fighter abilities, a flying fighter, two spells, three arenas and bots, and post-match statistics. | Done. Human playtests are still needed. |
| Private online duels | Guest invite links, a server that owns the simulation, and rejoining after a refresh. | Done |
| Competitive beta | Matchmaking, player profiles, a ranked ladder, cosmetics and basic abuse reporting. | Not started |

## What playtesting changed

Each row records a problem found in review or a scripted benchmark, and the change it led to.

| Finding | Change |
| --- | --- |
| The lobby left unused space, and the dock floated above the page. | The lobby fits the viewport, the dock sits at the bottom, and the battle controls stay reachable on short screens. |
| The opponent had one fixed pace and never played a healer. | Three difficulty levels with distinct timing, placement and priorities. The choice is saved and kept for rematches. |
| Card placement was hard to preview, and moving fighters pulled projectile impacts away from the hit. | The selected fighter appears on the hovered, focused or dragged tile. Effects stay anchored to the positions recorded on the simulation tick. |
| Profiles listed range without showing it. The result screen showed the winner without explaining the match. | Profiles draw each fighter's range. The results compare deployments, abilities used and structure damage. |
| The drill revealed its goal only after the first card selection. | Objective tiles show a diamond in advance, and the briefing names each step. |
| Practicing a new deck required a timed duel. | Untimed practice runs the selected bot against the equipped deck. |
| Abilities were hard to find by fighter name. | The collection search also matches roles and ability details. |
| The Rush preset rarely won. | Deck 2 was rebuilt around Tug Runner, Dock Guard, Bolt Scout and Arc Slinger, with Breaker Rig added to the rotation. |
| Duels ended too quickly. | Recharge was slowed to one point every 1.4 seconds and the sentries were revised, so more duels reach overtime. A later pass slowed it again to 1.6 seconds so each card choice weighs more. |
| Arc Bolt and Rail Shot let a single shot damage a second enemy. | Their bonus now lands on the main target, so every single-target shot hits exactly one fighter. A regression test stacks two enemies on one spot. |

## Duel pacing

Players get two minutes at one charge every 1.6 seconds, then two 30-second overtime stages at double and triple recharge. Each sentry has 900 HP and covers its lane from the first row of tiles on its bank. Its shots deal 21 damage at long range and 38 up close or as return fire. Each command core has 1,200 HP. A phase timeline shows the current stage, and overtime changes the arena lighting and the motion of the river. A fallen core ends the duel immediately. If the full three minutes run out, the duel is decided by total sentry health.

The renderer shows a wind-up pose before a repeat attack and distinguishes heavy swings from recoil. Per-hit damage numbers are hidden, so the health bars carry that information.

In the latest benchmark of 600 seeded duels with abilities enabled, a duel lasted 139.0 seconds on average. 417 duels reached the double-charge overtime and 311 reached the triple-charge stage. 461 ended with a destroyed core.

## Bot tactics

All three bot decks include Storm Drake. Hard sends it down the lane with fewer visible enemy shooters. It keeps a ground shooter in hand when possible and saves enough charge once the player has shown a flying fighter. Normal starts saving a shooter after it sees the player use a flyer. Easy reacts to unguarded air threats as they approach a sentry.

On Hard, lane pressure accounts for how soon enemies can hit a structure, how much damage they can deal and whether a defender is already in range. Hard tracks uncovered air threats even when they follow ground troops. It favors splash damage against clustered squads, fast melee against ranged fighters and high damage against heavy units. It places healers behind allies they can reach. When it can, it prefers cards that leave enough charge to defend the other lane.

In the latest benchmark, every bot deployed Storm Drake in all 120 of its games. The first deployment came at 15.2 seconds on average on Easy, 11.5 on Normal and 10.6 on Hard. The bots won 42, 104 and 106 of those games. Against the scripted Air deck, Normal and Hard each won 23 of 24 games.

## Next steps

1. Run playtests against deliberate human strategies, starting with air-heavy decks.
2. Get a stable public address so the game can be shared without a temporary deployment.
3. Plan the competitive beta milestone.

## Art direction

All visuals are drawn in code: fighters with part-based rigs, structures, arena terrain, lobby miniatures and effects. All audio is synthesized with Web Audio. The ImageGen prompts that set the early art direction are archived in [design/art-prompts.md](design/art-prompts.md). The raster files they produced are archived in `design/archive/public-art/` and are not shipped with the game.
