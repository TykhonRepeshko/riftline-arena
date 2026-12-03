# Riftline Arena

## Project and collaboration

- This is an original English-language, real-time card tactics game for desktop and mobile browsers. Every feature (deck editing, deployment, challenges, friend duels) must work by touch on a phone as well as with mouse and keyboard. It runs on TypeScript, Vite, Canvas 2D and Web Audio. Keep the existing desktop controls and original art direction. Use familiar card battler conventions and create original characters, assets and screens.
- Discuss work with the owner in Russian unless they ask otherwise. Keep all player-facing copy in English.
- For a large change, break the work into small tasks, implement them in order and verify each part. For a reported bug, reproduce it through the real game flow, fix its cause and run the relevant checks. Report what you changed and what you actually tested.
- Work in the existing checkout. Check `git status --short --branch` before making edits. At handoff, this repository has an unborn branch and much of the working project is untracked. Treat untracked files as project source and preserve the owner's edits.
- Read `README.md` for current commands, controls and playtest scenarios. Use `PRODUCT.md` for design intent. Some roadmap entries describe older plans, so check the current implementation before acting on them.

## Agent workflow (Claude lead, Codex helper)

- Claude is the lead agent. It owns the plan, assigns subtasks, makes the decisions and reports the final result to the owner.
- Claude personally owns visual design and animation: art direction, layout, motion, timing, easing and effects. Codex may locate code or apply a change Claude has fully specified, but it does not make design or animation decisions, and Claude reviews every visual change in the browser.
- This project is the owner's test assignment. Every choice should be explainable to a reviewer: what it does, why it exists and why this approach or stack was chosen.
- Claude brings in Codex for investigating a bug, checking a change, or editing files agreed in advance. Each handoff states the goal, the relevant files and the definition of done.
- Token saving (owner's request, 2026-12-02): Codex does the token-heavy work by default. Delegate reading more than a few files, code searches, bug investigation and any non-trivial edit through the `prompt-boost:codex-delegate` skill (`delegate.mjs`, `--read-only` for investigation). It returns only a short report and a snapshot-verified diff. Claude keeps the plan, decisions, owner communication, review of the diff and final verification, and does one-line edits and answers from context itself. For vague requests, first turn them into a spec with `prompt-boost:boost`.
- Only one agent edits a given file at a time. Before handing files to Codex, Claude stops editing them until Codex has finished.
- When Codex replies, Claude reviews the result, runs the relevant checks (`pnpm test`, `pnpm build`, a browser playtest where needed) and decides which changes to keep. Codex output is never accepted unverified.
- When reviewing Codex work, read the reported diff (only the needed hunks if it is long) and the tail of check output, not whole files.
- After finishing a task, Claude asks Codex for a first read-only review of the files it touched, then weighs the findings before reporting to the owner.
- If Codex is unavailable in the current session (the `codex` plugin or `prompt-boost` is not loaded, or a run fails), say so, finish the work directly and mark the Codex review as skipped in the report.

## Run and verify

Use Node.js 24 or later and pnpm 11.25.0. On this Windows laptop, Git and Docker are available. Node and pnpm in the Codex terminal come from its bundled runtime. See `CLAUDE-SETUP.md` for the standalone Windows setup.

| Task | Command or entry point |
| --- | --- |
| Install from the existing lockfile | `pnpm install --frozen-lockfile` |
| Fast frontend work | `pnpm dev` and open the URL Vite prints. Bot matches, deck editing and local features work here. |
| Test shared combat and guest room behavior | `pnpm test` |
| Type-check and build for deployment | `pnpm build` |
| Compare bot balance across seeded deck lineups | `pnpm balance` |
| Test the complete guest-duel path locally | Start Docker Desktop, run `docker compose up --detach --build` and open `http://127.0.0.1:8080/`. Nginx serves the client and proxies `/api/duels` to the Node service. Plain Vite has no duel API proxy. |

- For UI checks, open the game in a **visible browser tab**. Set **Sound → Music volume** and **Effects volume** to zero before a battle. Record actual behavior from the arena and report if visual verification was unavailable.
- For friend duels, use two visible tabs. On the first use **Play a friend → Create invite**. In the second open the invite and use **Join duel**. Check cards and tile placement from each seat, refresh recovery and matching results. For independent local storage, use two browser profiles or separate browser contexts.
- For deck changes, see the replacement in the deck, click **Save & equip**, then verify the equipped deck in a new match. Opening hands are random. Use card rotation to check a card that starts in the queue.

## Code map

| Area | Start here |
| --- | --- |
| Match rules, timing and board | `src/match.ts`, `src/match-timing.ts`, `src/board.ts`, `src/crowd.ts` |
| Cards, stats, abilities and projectile impacts | `src/fighters.ts`, `src/cards.ts`, `src/fighter-profiles.ts`, `src/abilities.ts`, `src/battle-abilities.ts`, `src/projectiles.ts` |
| Canvas rendering, fighter art and effects | `src/arena.ts`, `src/arena-themes.ts`, `src/fighter-art.ts` (all 16 fighters drawn in code), `src/robots.ts`, `src/structures.ts`, `src/station.ts`, `src/battle-effects.ts`, `src/ability-effects.ts`, `src/spell-effects.ts` |
| Menu, deck, manual and match controls | `index.html`, `styles.css`, `src/interface.ts`, `src/lobby.ts`, `src/decks.ts`, `src/deck-drag.ts` |
| AI, training and challenges | `src/opponent.ts`, `src/hard-opponent.ts`, `src/spell-opponent.ts`, `src/training.ts`, `src/challenges.ts` |
| Music and sound effects | `src/battle-music.ts`, `src/battle-audio.ts`, `src/audio-synthesis.ts` |
| Online client and server | `src/online-lobby.ts`, `src/duel-frame.ts`, `server/duel-rooms.mjs`, `server/duel-api.mjs`, `server/duels.mjs`, `server/cloudflare.mjs` |

## Behavior to preserve

- One deterministic combat engine powers local play, Node and Cloudflare. Wall-clock time drives the server's 20 Hz simulation. Keep combat rules in the shared modules and make visuals read the simulated state.
- The roster has 16 fighters and two spells. Players equip eight cards, start with four random cards in hand and can see the next queued card. Charge starts at 5, caps at 10 and regenerates by 1 every 1.6 seconds in regulation.
- Duels have 120 seconds of regulation, then 30 seconds at ×2 charge and 30 seconds at ×3. Core destruction ends the match immediately. At the final timeout, compare the total remaining HP of the two sentries on each side.
- Units have a half-second deployment delay. Ground units avoid overlapping and travel over bridges. Sentries start firing on the bank, beyond the bridge. Melee fighters close in, ranged fighters use cover, and launched shots deal damage on arrival. Storm Drake flies and can be hit by eligible projectiles, sentries and Ember Comet. The current short-retreat rules use `Match.rules = 2` and cap Hauler Shove at about 0.3 tile.
- Players join by invite with no game account. The server validates moves and keeps each hand private. A room exposes two seats with separate session keys. The client mirrors the guest view so both players play from the bottom.
- The game has no replays. The owner removed them on 2026-12-02.

## Hosting and access

- Docker Compose is the local full-stack environment. Keep its default `127.0.0.1` binding. The Node service stays inside the Compose network. See `README.md` for explicit LAN use.
- Public play runs on Cloudflare Workers with static assets from `dist/` and an in-memory room service in a Durable Object. Keep HTTPS and the same-origin API. Current abuse controls include per-IP request limits, expiring rooms, bounded room capacity and separate bearer keys.
- For requested public releases, build first. The pinned preview command is `pnpm dlx wrangler@4.170.0 deploy --temporary`. Preview URLs can expire about an hour after provisioning. Verify the current URL and the server version after deploying. A stable URL requires a Cloudflare account with project access. Live rooms can end on a server restart.
- Keep `.env`, `.wrangler/`, claim links, API tokens and player seat keys private. Store credentials in the tool's normal local authentication flow. Share the game URL or guest invite, and reserve the claim link for the project owner.
