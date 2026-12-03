# Riftline Arena

**Play it now:** [riftline-arena.jumpy-church.workers.dev](https://riftline-arena.jumpy-church.workers.dev) — works on a phone or in any desktop browser, no install or account. Use **Play a friend** to send a duel invite.

Riftline Arena is an original real-time card tactics game for phone and desktop browsers, in the lane-battler genre popularized by Clash Royale. Two players spend regenerating charge to deploy fighters across two bridges, defend their sentries and try to break the rival command core within three minutes. Every screen uses one phone-style portrait column, so the game looks the same on a phone and in a desktop browser window and fits the window height without zooming.

The genre conventions are familiar: an eight-card deck, a four-card hand with a visible next card, charge, two lanes and overtime. Everything else is original, including the 16 fighters and their abilities, the three arenas, the bots, the art and the audio. All art is drawn in code and all audio is synthesized at runtime, so the game ships no image sprites or sound files. The only bundled assets are two open-source fonts (Fredoka and Nunito, SIL OFL).

## Try it in five minutes

1. Open the [public build](https://riftline-arena.jumpy-church.workers.dev), or run it locally: start Docker Desktop, run `docker compose up --build` in this folder and open [http://localhost:8080](http://localhost:8080).
2. On the **Arena** tab, choose **Normal** and press **Battle**. Pick a card with the mouse or keys **1–4**, then click a highlighted tile on your side.
3. Open **Deck**, drag a fighter from the collection onto a slot, press **Save & equip**, and start another battle with the new deck.
4. Play yourself: in one tab choose **Play a friend → Create invite**, open the invite link in a second browser window and press **Join duel**. Each window plays from the bottom of the screen.
5. Open **Challenges → Split Defense** for a fixed defensive puzzle, or **How to play** for the short manual.

## What is in the build

- **Duels** against three bots (Easy, Normal and Hard), each with its own timing, priorities and arena: Meadowwatch Ford, Sunspire Crossing and Emberfall Citadel.
- **Online duels by invite link**, with no accounts. The server runs the match, validates every move and keeps each hand private. Refreshing the guest's tab rejoins the same match.
- **Deck building**: three saved decks, a searchable collection, and fighter profiles with animated range and ability previews.
- **Learning tools**: a guided drill, untimed practice against a bot, and three tactical challenges that keep your last two attempts.
- **Match feedback**: a phase timeline, sentry health meters, overtime lighting, and a results screen comparing cards played, charge spent, abilities used and structure damage.
- **Audio**: synthesized music and effects with separate volume sliders.

## How it works

```
                 src/match.ts  ── one deterministic combat engine (fixed-step ticks)
                      │
   ┌──────────────────┼──────────────────────────┬─────────────────────────┐
 Browser             Node (Docker)              Cloudflare Worker          tests/
 bot matches,        server/duel-rooms.mjs      + Durable Object           same engine,
 training,           behind Nginx at :8080      public HTTPS rooms         seeded games
 challenges          (20 Hz, owns the match)    (20 Hz, owns the match)
      │
 Canvas 2D renderer reads simulation state ── src/arena.ts, src/fighter-art.ts, effects
```

The simulation never reads the renderer. The renderer, the bots, the servers and the tests all drive the same `Match` object. That is why an online match cannot be desynchronized by a client and why a test can replay a whole duel from a seed.

## Why this stack

| Choice | Reason | Trade-off |
| --- | --- | --- |
| **TypeScript** for the client, the server and the tests | A single combat engine runs in the browser, in Node and on Cloudflare. The server is authoritative, and the tests exercise the same code that players run. | Rules must stay deterministic: no wall-clock time or unseeded randomness inside the simulation. |
| **Canvas 2D**, no game engine | The game has dozens of units on one 2.5D board. Direct drawing gives full control over the look and motion with zero runtime dependencies. | No GPU batching, which is not needed at this scale. |
| **Fighters drawn and animated in code** (`fighter-art`, `fighter-rigs`, `fighter-motion`) | Part-based rigs give wind-ups, heavy swings, recoil and flight that can be tuned per fighter without an asset pipeline. | More drawing code to maintain. |
| **Web Audio synthesis** | There are no audio files to license or download. | The sound is simpler than recorded audio. |
| **Vite** and the built-in **`node --test`** | Fast reloads and a plain production bundle. The project has two dev dependencies, TypeScript and Vite, and no runtime dependencies. | — |
| **Invite links instead of accounts** | Anyone with the link can play without signing up. The server issues each seat its own bearer key. | No profiles or ranking yet. |
| **Docker Compose** and **Cloudflare Workers** | Compose starts the full stack locally with one command. Workers host it publicly over HTTPS, with rooms in a Durable Object. | Live rooms end if the Worker restarts. |

## Quality checks

| Check | Command | Covers |
| --- | --- | --- |
| Rules tests | `pnpm test` | 121 tests: charge, card rotation, overtime and timeout results, targeting, flying units, abilities, projectiles, bots, deck editing, challenge budgets, and online room validation, limits and rejected moves. |
| Types and bundle | `pnpm build` | Strict TypeScript check followed by the Vite production build. |
| Balance benchmark | `pnpm balance` | 1,200 seeded duels between five deck archetypes, plus 360 games against the bots. In the latest run, each archetype won between 41% and 55% of its games. A duel lasted 139 seconds on average, and 77% ended with a destroyed core. The bots won 42, 104 and 106 of 120 games on Easy, Normal and Hard. |

## How it was built

The owner designed and directed the project and built it with AI coding agents. Claude Code acted as the lead developer, responsible for the plan, the implementation, the visual design and the verification. OpenAI Codex handled investigation and independent review. The owner reviewed every change, which was then checked with the tests, the build and browser playtests.

## Run and deploy

**Docker (full stack, including online duels):** `docker compose up --build`, then open `http://localhost:8080`. Set `RIFTLINE_PORT` if port 8080 is busy. Stop with `docker compose down`.

**Frontend development:** use Node.js 24+ and pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Bot matches, decks, training and challenges work under plain Vite. Online duels need Docker or Cloudflare, because Vite has no duel API.

**Public build on Cloudflare:** the live game runs at [riftline-arena.jumpy-church.workers.dev](https://riftline-arena.jumpy-church.workers.dev). Publishing a new version replaces it at the same address:

```sh
pnpm build
pnpm dlx wrangler@4.170.0 login   # once per machine
pnpm dlx wrangler@4.170.0 deploy
```

Without a Cloudflare login, `pnpm dlx wrangler@4.170.0 deploy --temporary` publishes a throwaway preview on a new address that lasts about an hour. See the [Cloudflare guide](https://developers.cloudflare.com/workers/platform/claim-deployments/).

**Local network with Docker:** Compose binds to `127.0.0.1` by default. For a trusted LAN, set `RIFTLINE_BIND=0.0.0.0` and `RIFTLINE_INVITE_ORIGIN=http://<host-lan-ip>:8080` in `.env`, then run `docker compose up --build`.

## Online duels

Before creating or joining a room, each player picks one of their three saved decks. Invite links contain a random room ID for one guest, and each seat gets its own session key. Unused invites expire after ten minutes, and the host's invite is cancelled when they go back to the Arena. Each network can hold at most three open invites. A room stays open for ten minutes after its match starts. If the guest refreshes, the invite URL rejoins the match. If the host refreshes, they need to open **Play a friend** again. Online duels always take place at Sunspire Crossing. The game does not record replays.

## Controls

- **Mouse:** pick a card, then click one of the 56 highlighted tiles on your side, or drag the card onto a tile. Hovering a tile previews the formation.
- **Touch (phones and tablets):** tap a card, then tap a tile, or drag the card onto the field. While dragging, the game aims slightly above your finger and snaps to the nearest open tile, so the tile stays visible.
- **Keyboard:** **1–4** select a card, the **arrow keys** move between tiles and **Enter** deploys. **A/D** deploy near a bridge, **Q/E** deploy in front of a sentry and **Esc** clears the selection. In local matches, **Space** pauses or resumes while the arena has focus.
- **Deck editor:** drag a fighter onto a slot to replace it, or drag between slots to reorder. If the fighter is already in the deck, the two cards swap. On a touch screen, press and hold a fighter for a moment to pick it up, then drag it onto a slot; a quick swipe still scrolls. Without dragging, select a slot, choose a fighter and use the action above the collection. **Save & equip** applies the draft.

## Match rules

1. **Deck.** Equip eight cards from 16 fighters and two spells.
2. **Structures.** Each side has two sentries with 900 HP each and a command core with 1,200 HP. A sentry fires once an enemy enters the first row of tiles on its bank. Long-range shots deal 21 damage. Close shots and return fire deal 38. After a lane's sentry falls, the core defends that lane with a 44-damage fireball.
3. **Charge.** Both sides start with 5 charge, can store up to 10 and gain 1 every 1.6 seconds in regulation. A failed deployment costs nothing.
4. **Deployment.** Fighters wait half a second before acting. Ground fighters avoid overlapping and cross only on bridges. Melee fighters close in on their target. Ranged fighters stay behind the front line, and their shots deal damage when they land. Siege fighters target structures.
5. **Hand.** Each match deals four random cards. The other four wait in a queue, and the card marked **Next** replaces the one you play.
6. **Win.** Destroying the rival core ends the match immediately.
7. **Overtime.** After 2 minutes of regulation, the match continues for 30 seconds at double charge, then for 30 seconds at triple charge.
8. **Timeout.** If both cores survive, the side whose two sentries have more total HP wins. Equal totals are a draw.

**Storm Drake** flies over the river. Ranged shots, sentry fire and Ember Comet can hit it, while ground melee and Frost Ring cannot. **Ember Comet** (4 charge) deals 100 damage to fighters and up to 36 to each sentry in its radius. **Frost Ring** (3 charge) deals 32 damage and slows enemy ground fighters by 45% for 2 seconds. Spells never harm friendly units.

## Fighters

Each fighter's ability triggers automatically, at most once per deployment. Click a fighter in the deck to see its profile, its range and an animated preview.

| Fighter | Charge | Role |
| --- | ---: | --- |
| Bolt Scout | 2 | Fast, fragile melee fighter for testing a lane. |
| Tin Mites | 2 | Three clockwork beetles that surround a lone enemy. |
| Dock Guard | 3 | Durable melee fighter that holds a lane. |
| Arc Slinger | 3 | Ranged support. Arc Bolt adds 24 damage to its first shot at an enemy fighter. |
| Spark Twins | 3 | Two quick melee fighters that hit hard but break easily. |
| Tug Runner | 3 | Fast siege fighter that rushes a sentry. |
| Patch Crew | 3 | Two alchemists that heal nearby wounded fighters. |
| Cinder Sprayer | 4 | Short-range attacker that damages groups. |
| Rail Sniper | 4 | Long-range fighter. Rail Shot adds 46 damage to its first shot at an enemy fighter. |
| Rivet Hound | 4 | Fast melee fighter that can lead a small push. |
| Storm Drake | 4 | Flying ranged fighter that crosses the river anywhere. |
| Coil Striker | 5 | Heavy melee fighter with high single-target damage. |
| Drill Crawler | 5 | Slow, armored siege fighter that hits structures hard. |
| Bulk Hauler | 6 | High-health front liner whose Hauler Shove pushes enemies back. |
| Breaker Rig | 6 | Heavy melee fighter that strikes several enemies at once. |
| Tide Engine | 7 | Slow siege cannon that can also shoot flyers. |

The default deck is Bolt Scout, Dock Guard, Arc Slinger, Cinder Sprayer, Tin Mites, Rail Sniper, Drill Crawler and Bulk Hauler.

## Training and challenges

**Training → Guided drill** teaches deployment with a fixed hand. Yellow diamonds mark the tiles for each step, and the bot sits out. **Practice vs. bot** is untimed and uses your equipped deck and the selected difficulty.

Each tactical challenge limits your total charge to what you start with plus a small amount that refills at the usual rate.

| Challenge | Incoming attack | Goal |
| --- | --- | --- |
| Split Defense | Storm Drake on the left, Dock Guard and Tug Runner on the right | Clear within 25 s with at least 600 HP on each sentry |
| Frost Ambush | Tin Mites and Spark Twins on the left, Rivet Hound on the right | Clear within 27 s with at least 660 HP on each sentry |
| Break the Siege | Drill Crawler and Bolt Scout on the left, Tug Runner on the right | Clear within 30 s with at least 630 HP on each sentry |

## Project layout

| Area | Files |
| --- | --- |
| Rules, timing, board and movement | `src/match.ts`, `src/match-timing.ts`, `src/board.ts`, `src/crowd.ts` |
| Fighters, cards, abilities and projectiles | `src/fighters.ts`, `src/cards.ts`, `src/fighter-profiles.ts`, `src/abilities.ts`, `src/battle-abilities.ts`, `src/projectiles.ts` |
| Rendering and animation | `src/arena.ts`, `src/arena-themes.ts`, `src/fighter-art.ts`, `src/fighter-rigs.ts`, `src/fighter-motion.ts`, `src/structures.ts`, `src/battle-effects.ts`, `src/ability-effects.ts`, `src/spell-effects.ts` |
| Menus, decks and match interface | `index.html`, `styles.css`, `src/interface.ts`, `src/lobby.ts`, `src/decks.ts`, `src/deck-drag.ts` |
| Bots, training and challenges | `src/opponent.ts`, `src/hard-opponent.ts`, `src/spell-opponent.ts`, `src/training.ts`, `src/challenges.ts` |
| Audio | `src/battle-music.ts`, `src/battle-audio.ts`, `src/audio-synthesis.ts` |
| Online client and servers | `src/online-lobby.ts`, `src/duel-frame.ts`, `server/` |
| Tests and benchmark | `tests/match.test.mjs`, `tests/balance.mjs` |

See [PRODUCT.md](PRODUCT.md) for the design intent and roadmap.
