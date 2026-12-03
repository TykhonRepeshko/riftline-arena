import { attach } from "./arena.ts";
import { defaultDeck } from "./fighters.ts";
import { cardById } from "./cards.ts";
import { createBattleAudio } from "./battle-audio.ts";
import { renderStandingStructures } from "./match-result.ts";
import { createMatch, deploy, step, clock, towerHealth, TICK_RATE, MAX_CHARGE, STARTING_CHARGE } from "./match.ts";
import type { Match } from "./match.ts";
import { BOARD_HEIGHT, BOARD_WIDTH, CAST_ROW_COUNT, CAST_ROW_EDGES, COLUMN_COUNT, ROW_COUNT, columnEdge, laneCell, project, validCell } from "./board.ts";
import type { DeploymentCell } from "./board.ts";
import { createOpponent, DEFAULT_DIFFICULTY, difficultyNames, opponentDeck } from "./opponent.ts";
import type { Difficulty } from "./opponent.ts";
import { element, button, cardContents } from "./game-dom.ts";
import { connectLobby } from "./lobby.ts";
import { combatAbilities } from "./abilities.ts";
import { chargeProgress, CHARGE_INTERVAL_SECONDS, CHALLENGE_SENTRY_MIN_HP, formatCountdown, OVERTIME_SECONDS, REGULATION_SECONDS } from "./match-timing.ts";
import { drills, isDrillTile } from "./training.ts";
import { challengeAttempt, challengeGoal, createChallenge } from "./challenges.ts";
import type { Challenge } from "./challenges.ts";
import { renderChallengeComparison, saveChallengeAttempt } from "./challenge-results.ts";
import { decodeDuelFrame } from "./duel-frame.ts";
import type { OnlineBattle, OnlineMove } from "./online-lobby.ts";
import { arenaThemes } from "./arena-themes.ts";
import type { ArenaTheme } from "./arena-themes.ts";

interface CardDrag {
  card: HTMLButtonElement;
  slot: number;
  id: number;
  x: number;
  y: number;
  active: boolean;
  target: HTMLButtonElement | null;
}

const canvas = element<HTMLCanvasElement>("arena");
let drawArena: ReturnType<typeof attach>;
let activeArena: ArenaTheme | undefined;
const matchScreen = element("match-screen");
const arenaField = element("arena-field");
const overlay = element("overlay");
const summary = element("match-summary");
const challengeResult = element<HTMLTableElement>("challenge-result");
const challengeTaskGoal = element("challenge-task-goal");
const matchMenu = element("match-menu");
// After a bot match the player can go straight to the deck editor to act on what they learned.
const resultEditDeck = element("result-edit-deck");
const onlineConnection = element("online-connection");
const resultStructures = element("result-structures");
const primary = element<HTMLButtonElement>("primary-action");
const practiceNext = element<HTMLButtonElement>("next-practice");
const pause = element<HTMLButtonElement>("pause");
const status = element("status");
const combatEvent = element("combat-event");
const chargeSpeed = element("charge-speed");
const chargeDisplay = element("charge-meter");
const timerDisplay = element("timer");
const phaseDisplay = element("phase");
const matchClock = element("match-clock");
const phaseTrack = element("phase-track");
const phaseBanner = element("phase-banner");
const phaseMessage = phaseBanner.querySelector("strong")!;
const phaseDetail = phaseBanner.querySelector("span")!;
const nextCard = element("next-card");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const trainingTask = element("training-task");
const deploymentGrid = element("deployment-grid");
const zones = buildDeploymentGrid(deploymentGrid);
const zonesByCell = new Map(zones.map(zone => [zone.dataset.coordinate!, zone]));
const firstZone = zonesByCell.get(cellName(laneCell(0, ROW_COUNT - 1)))!;
const firstSpellZone = zonesByCell.get(cellName(laneCell(0, ROW_COUNT)))!;
let activeZone = firstZone;
const aimKeys: Partial<Record<string, [number, number]>> = {
  ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};
const sentryMeters = (["player", "rival"] as const).map(side =>
  ["left", "right"].map(lane => element<HTMLMeterElement>(`${side}-sentry-${lane}`)));
const deploymentKeys: Partial<Record<string, DeploymentCell>> = {
  KeyA: laneCell(0, ROW_COUNT - 1), KeyD: laneCell(1, ROW_COUNT - 1),
  KeyQ: laneCell(0), KeyE: laneCell(1),
};
const number = new Intl.NumberFormat("en");
const stepTime = 1000 / TICK_RATE;
const PHASE_LABELS = { training: "No time limit", challenge: "Clear the wave", regulation: "Regulation", double: "Overtime I", triple: "Overtime II" };
const soundSettings = element<HTMLDialogElement>("sound-settings");
const battleAudio = createBattleAudio();
const soundPreviews = [
  { button: element<HTMLButtonElement>("preview-comet"), card: "ember-comet" },
  { button: element<HTMLButtonElement>("preview-frost"), card: "frost-ring" },
] as const;
for (const channel of ["effects", "music"] as const) {
  const key = `riftline-arena.${channel}-volume`;
  const id = channel === "effects" ? "sound-volume" : "music-volume";
  const slider = element<HTMLInputElement>(id);
  const output = element<HTMLOutputElement>(`${id}-value`);
  try {
    const saved = localStorage.getItem(key);
    if (saved?.trim() && Number.isFinite(Number(saved))) slider.value = saved;
  } catch {
    // The range's default still works if browser storage is restricted.
  }
  const updateVolume = () => {
    const volume = slider.valueAsNumber;
    battleAudio.setVolume(channel, volume);
    output.value = `${volume}%`;
    slider.setAttribute("aria-valuetext", volume === 0 ? "Muted" : output.value);
    if (channel === "effects") {
      for (const preview of soundPreviews) preview.button.disabled = volume === 0;
    }
  };
  updateVolume();
  slider.addEventListener("input", updateVolume);
  slider.addEventListener("change", () => {
    try {
      localStorage.setItem(key, slider.value);
    } catch {
      // The setting can still be changed for the current page.
    }
  });
}
for (const { button, card } of soundPreviews) {
  button.addEventListener("click", () => { void battleAudio.preview(card); });
}

element("lobby-timing").innerHTML =
  `${formatCountdown(REGULATION_SECONDS)} <span>+ ${OVERTIME_SECONDS}s ×2 · ${OVERTIME_SECONDS}s ×3</span>`;
element("manual-charge").innerHTML =
  `Start with ${STARTING_CHARGE} charge and four random cards from your deck. Gain 1 charge every ${CHARGE_INTERVAL_SECONDS} seconds, up to ${MAX_CHARGE}. The number on each card is its cost. <strong>Next</strong> replaces the card you play.`;
element("manual-overtime").innerHTML =
  `After <strong>${formatCountdown(REGULATION_SECONDS)}</strong>, surviving cores enter two overtime stages. Play <strong>${OVERTIME_SECONDS}s at ×2 charge</strong>, then <strong>${OVERTIME_SECONDS}s at ×3 charge</strong>. If both cores survive, total tower HP decides. Equal HP is a draw.`;

let deck = defaultDeck;
let match = createMatch(deck);
let updateOpponent = createOpponent();
let activeDifficulty: Difficulty = DEFAULT_DIFFICULTY;
let activeChallenge: Challenge | undefined;
let onlineMove: OnlineMove | undefined;
let onlineFrameAt = 0;
let onlinePending = false;
let mode: "ready" | "playing" | "paused" | "finished" = "ready";
let selection: number | null = null;
let drag: CardDrag | null = null;
let hoveredZone: HTMLButtonElement | null = null;
let focusedZone: HTMLButtonElement | null = null;
let suppressCardClick = false;
let frameRequest = 0;
let lastFrame: number | null = null;
let accumulator = 0;
let lastCombatTick = -1;
let trainingStep: number | null = null;
let renderedDrillStep: number | null = null;
let renderedGridMode: "off" | "fighter" | "spell" = "off";

function drawTrainingTask(): void {
  trainingTask.hidden = trainingStep === null;
  if (trainingStep === null) return;
  const drill = drills[trainingStep];
  element("training-title").textContent = drill.title;
  element("training-progress").textContent = `Step ${trainingStep + 1} of ${drills.length}`;
  element("training-copy").textContent = drill.instruction;
}

function cellName(cell: DeploymentCell): string {
  return String.fromCharCode(65 + cell.column) + (cell.row + 1);
}

function laneName(cell: DeploymentCell): string {
  return cell.column < COLUMN_COUNT / 2 ? "left" : "right";
}

function buildDeploymentGrid(parent: HTMLElement): HTMLButtonElement[] {
  const cells: HTMLButtonElement[] = [];
  for (let row = CAST_ROW_COUNT - 1; row >= 0; row--) {
    for (let column = 0; column < COLUMN_COUNT; column++) {
      const cell = { row, column };
      const left = columnEdge(column);
      const right = columnEdge(column + 1);
      const near = CAST_ROW_EDGES[row];
      const far = CAST_ROW_EDGES[row + 1];
      const points = [project(left, far), project(right, far), project(right, near), project(left, near)];
      const x = Math.min(...points.map(point => point[0]));
      const y = points[0][1];
      const width = Math.max(...points.map(point => point[0])) - x;
      const height = points[2][1] - y;
      const zone = button("drop-zone", parent);
      const name = cellName(cell);
      zone.dataset.coordinate = name;
      zone.dataset.row = String(row);
      zone.dataset.column = String(column);
      zone.dataset.fighterCell = String(validCell(cell));
      zone.setAttribute("aria-label", `Deploy at ${name}, ${laneName(cell)} lane`);
      zone.disabled = true;
      zone.hidden = zone.dataset.fighterCell !== "true";
      zone.tabIndex = -1;
      zone.style.left = `${x / BOARD_WIDTH * 100}%`;
      zone.style.top = `${y / BOARD_HEIGHT * 100}%`;
      zone.style.width = `${width / BOARD_WIDTH * 100}%`;
      zone.style.height = `${height / BOARD_HEIGHT * 100}%`;
      zone.style.clipPath = `polygon(${points.map(([px, py]) => `${(px - x) / width * 100}% ${(py - y) / height * 100}%`).join(", ")})`;
      cells.push(zone);
    }
  }
  return cells;
}

const hand = match.sides[0].hand.map((_, slot) => {
  const card = button("card", element("hand"));
  card.addEventListener("click", event => {
    if (suppressCardClick && event.detail > 0) {
      suppressCardClick = false;
    } else {
      pickCard(slot, event.detail === 0);
    }
  });
  card.addEventListener("pointerdown", event => {
    suppressCardClick = false;
    if (card.disabled || event.button !== 0 || !event.isPrimary) return;
    drag = { card, slot, id: event.pointerId, x: event.clientX, y: event.clientY, active: false, target: null };
  });
  return card;
});

const chargeMeter = Array.from({ length: MAX_CHARGE }, () => {
  const segment = document.createElement("i");
  chargeDisplay.append(segment);
  return segment;
});

function showOverlay(label: string, title: string, copy: string, action: string): void {
  const overlayLabel = element("overlay-label");
  const overlayCopy = element("overlay-copy");
  overlayLabel.textContent = label;
  overlayLabel.hidden = !label;
  element("overlay-title").textContent = title;
  overlayCopy.textContent = copy;
  overlayCopy.hidden = !copy;
  primary.textContent = action;
  practiceNext.hidden = true;
  resultEditDeck.hidden = true;
  overlay.hidden = false;
}

/** Whole seconds until the player can afford `missing` more charge at the current stage's rate. */
function chargeWait(missing: number): string {
  if (match.challenge && match.challenge.chargeLeftToGain < missing) return "No charge";
  const { multiplier } = clock(match);
  const seconds = (missing - chargeProgress(match)) * CHARGE_INTERVAL_SECONDS / multiplier;
  return `${Math.max(1, Math.ceil(seconds))}s`;
}

function placementPreview() {
  const keyboardZone = focusedZone?.matches(":focus-visible") ? focusedZone : null;
  const zone = drag?.active ? drag.target : keyboardZone ?? hoveredZone;
  if (!zone || zone.disabled || selection === null || mode !== "playing") return;
  return { card: cardById[match.sides[0].hand[selection]], cell: zoneCell(zone) };
}

function showMatchSummary(): void {
  const duration = formatCountdown(Math.floor(match.tick / TICK_RATE));
  element("match-summary-caption").textContent = `${duration} played · ${onlineMove ? "Friend duel" : difficultyNames[activeDifficulty]}`;
  const body = element("match-summary-body");
  const stats = [
    ["deployments", "Cards played"],
    ["chargeSpent", "Charge spent"],
    ["abilities", "Abilities used"],
    ["structureDamage", "Structure damage"],
  ] as const;
  body.replaceChildren();
  for (const [key, label] of stats) {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    row.append(heading);
    for (const side of match.sides) {
      const cell = document.createElement("td");
      cell.textContent = number.format(side.stats[key]);
      row.append(cell);
    }
    body.append(row);
  }
  summary.hidden = false;
}

function renderClock(): void {
  const time = clock(match);
  const training = time.phase === "training";
  const phase = PHASE_LABELS[time.phase];
  timerDisplay.textContent = training ? (match.kind === "practice" ? "Practice" : "Drill") : formatCountdown(time.remaining);
  phaseDisplay.textContent = phase;
  phaseTrack.hidden = training || time.phase === "challenge";
  matchClock.toggleAttribute("data-urgent", !training && time.remaining > 0 && time.remaining <= 5);
  const stageSeconds = time.phase === "regulation" ? REGULATION_SECONDS : OVERTIME_SECONDS;
  phaseTrack.style.setProperty("--stage-fill", `${100 * (stageSeconds - time.remaining) / stageSeconds}%`);
  chargeSpeed.hidden = time.multiplier === 1;
  phaseBanner.hidden = time.multiplier === 1 || time.elapsedTicks >= 2 * TICK_RATE || mode !== "playing";
  if (matchScreen.dataset.phase !== time.phase) {
    battleAudio.setStage(time.multiplier);
    matchScreen.dataset.phase = time.phase;
    chargeSpeed.textContent = `×${time.multiplier}`;
    phaseMessage.textContent = phase;
    phaseDetail.textContent = `×${time.multiplier} charge`;
  }
}

function renderDeploymentGrid(): void {
  const enabled = mode === "playing" && selection !== null && onlineConnection.hidden === true;
  const spell = enabled && cardById[match.sides[0].hand[selection!]].type === "spell";
  const gridMode = spell ? "spell" : enabled ? "fighter" : "off";
  const drill = mode === "playing" ? trainingStep : null;
  if (gridMode === renderedGridMode && drill === renderedDrillStep) return;
  if (spell && renderedGridMode !== "spell") activeZone = firstSpellZone;
  else if (!spell && activeZone.dataset.fighterCell !== "true") activeZone = firstZone;
  if (drill !== null && !spell && !isDrillTile(drill, zoneCell(activeZone))) {
    activeZone = zones.find(zone => isDrillTile(drill, zoneCell(zone))) ?? firstZone;
  }
  matchScreen.toggleAttribute("data-aiming", enabled);
  matchScreen.toggleAttribute("data-aiming-spell", spell);
  for (const zone of zones) {
    const cell = zoneCell(zone);
    const target = !spell && isDrillTile(drill, cell);
    zone.hidden = !spell && zone.dataset.fighterCell !== "true";
    zone.disabled = !enabled || zone.hidden;
    zone.tabIndex = !zone.disabled && zone === activeZone ? 0 : -1;
    zone.setAttribute("aria-label", spell ? `Cast at ${cellName(cell)}` : `Deploy at ${cellName(cell)}, ${laneName(cell)} lane`);
    zone.classList.toggle("drill-target", target);
    if (target) zone.setAttribute("aria-describedby", "training-title training-legend");
    else zone.removeAttribute("aria-describedby");
  }
  renderedGridMode = gridMode;
  renderedDrillStep = drill;
}

function paintChargeProgress(blend = 0): void {
  chargeDisplay.style.setProperty("--earned", String(chargeProgress(match, blend)));
}

function render(paintArena = true): void {
  const [player] = match.sides;
  renderClock();
  for (const [team, prefix] of (["player", "rival"] as const).entries()) {
    const side = match.sides[team];
    const health = towerHealth(side);
    // Total sentry HP decides a timeout, so it is the one number each side shows.
    element(`${prefix}-health`).textContent = number.format(Math.max(0, health));
    element(`${prefix}-core`).textContent = side.core.hp > 0 ? `Core ${number.format(side.core.hp)} HP` : "Core destroyed";
    side.towers.forEach((tower, lane) => {
      const meter = sentryMeters[team][lane];
      if (meter.value === tower.hp && meter.max === tower.maxHp && meter.title) return;
      meter.max = tower.maxHp;
      meter.value = tower.hp;
      const name = lane === 0 ? "Left sentry" : "Right sentry";
      meter.title = tower.hp > 0 ? `${name} · ${tower.hp}/${tower.maxHp} HP` : `${name} destroyed`;
      meter.setAttribute("aria-valuetext", tower.hp > 0 ? `${tower.hp} of ${tower.maxHp} HP` : "Destroyed");
    });
  }
  element("charge").textContent = String(player.charge);
  if (activeChallenge && match.challenge) {
    const goal = `${challengeGoal(activeChallenge)} Charge left to gain: ${match.challenge.chargeLeftToGain}`;
    if (challengeTaskGoal.textContent !== goal) challengeTaskGoal.textContent = goal;
  }
  const queued = player.queue[0];
  if (nextCard.dataset.id !== queued) {
    nextCard.dataset.id = queued;
    nextCard.innerHTML = cardContents(cardById[queued]);
  }
  pause.disabled = mode !== "playing" && mode !== "paused";
  pause.textContent = mode === "paused" ? "Resume" : "Pause";
  chargeMeter.forEach((segment, index) => {
    segment.classList.toggle("filled", index < player.charge);
    segment.classList.toggle("charging", index === player.charge && mode === "playing" && match.challenge?.chargeLeftToGain !== 0);
  });
  for (const [slot, cardButton] of hand.entries()) {
    const id = player.hand[slot];
    const card = cardById[id];
    if (cardButton.dataset.id !== id) {
      cardButton.dataset.id = id;
      cardButton.dataset.type = card.type;
      cardButton.innerHTML = cardContents(card) + `<kbd class="slot-key" aria-hidden="true">${slot + 1}</kbd>`;
      if (mode === "playing" && !motionPreference.matches) {
        cardButton.animate([
          { opacity: .35, transform: "translateY(7px)" },
          { opacity: 1, transform: "translateY(0)" },
        ], { duration: 240, easing: "ease-out" });
      }
    }
    const unaffordable = card.cost > player.charge;
    cardButton.disabled = mode !== "playing" || unaffordable || onlinePending || !onlineConnection.hidden;
    cardButton.classList.toggle("unaffordable", unaffordable);
    const wait = unaffordable && mode === "playing" ? chargeWait(card.cost - player.charge) : "";
    if ((cardButton.dataset.wait ?? "") !== wait) {
      if (wait) cardButton.dataset.wait = wait;
      else delete cardButton.dataset.wait;
    }
    cardButton.setAttribute("aria-pressed", String(selection === slot));
  }
  renderDeploymentGrid();
  const newAbilities = match.effects.filter(({ ability, lands, start }) =>
    ability && (lands ?? start) > lastCombatTick && (lands ?? start) <= match.tick);
  const landedSpells = match.spellCasts.filter(cast => cast.lands > lastCombatTick && cast.lands <= match.tick);
  if (newAbilities.length || landedSpells.length) {
    lastCombatTick = Math.max(...newAbilities.map(({ lands, start }) => lands ?? start), ...landedSpells.map(cast => cast.lands));
    const names = newAbilities.flatMap<string>(({ source }) => source.kind === "unit"
      ? [combatAbilities[source.card.id].name] : []);
    names.push(...landedSpells.map(cast => cast.card.name));
    combatEvent.textContent = [...new Set(names)].slice(-2).join(" · ");
    combatEvent.hidden = false;
  }
  if (!combatEvent.hidden && match.tick - lastCombatTick >= TICK_RATE * 2) combatEvent.hidden = true;
  if (paintArena) {
    paintChargeProgress();
    drawArena(match, 1, 0, placementPreview());
  }
}

function startMatch(newDeck: readonly string[], kind: Exclude<Match["kind"], "challenge">, difficulty: Difficulty): void {
  deck = newDeck;
  startBattle(createMatch(deck, kind, opponentDeck(difficulty), Math.random), difficulty);
}

function startChallenge(challenge: Challenge): void {
  startBattle(createChallenge(challenge), challenge.arena, challenge);
}

function startOnline(state: OnlineBattle, move: OnlineMove): void {
  startBattle(decodeDuelFrame(state.frame), DEFAULT_DIFFICULTY, undefined, move);
  if (match.result) finishMatch(match.result);
}

function updateOnline(state: OnlineBattle): void {
  if (!onlineMove || mode !== "playing") return;
  const previousTick = match.tick;
  match = decodeDuelFrame(state.frame);
  if (match.tick > previousTick) onlineFrameAt = performance.now();
  for (let tick = Math.max(previousTick + 1, match.tick - 3); tick <= match.tick; tick++) {
    battleAudio.playTick({ ...match, tick });
  }
  if (match.result) finishMatch(match.result);
  else render(false);
}

function onlineStatus(message: string): void {
  if (!onlineMove || onlineConnection.textContent === message) return;
  onlineConnection.textContent = message;
  onlineConnection.hidden = !message;
  render(false);
}

function startBattle(nextMatch: Match, difficulty: Difficulty, challenge?: Challenge, move?: OnlineMove): void {
  battleAudio.stopBattle(true);
  const { kind } = nextMatch;
  const arena = arenaThemes[kind === "training" ? DEFAULT_DIFFICULTY : difficulty];
  if (activeArena !== arena) {
    drawArena = attach(canvas, arena.terrain);
    activeArena = arena;
    matchScreen.dataset.arena = arena.id;
    // A calm surround in the arena's own colours keeps attention on the field.
    const [[[, meadow]]] = arena.terrain.floor;
    arenaField.style.setProperty("--arena-backdrop",
      `radial-gradient(ellipse at 50% 45%, ${meadow} 0%, ${arena.terrain.walls[2]} 115%)`);
    arenaField.style.setProperty("--arena-channel", arena.terrain.channel[2]);
    element("arena-name").textContent = arena.name;
    canvas.setAttribute("aria-label", `${arena.name} with two bridges and a grid across both sides`);
  }
  activeDifficulty = difficulty;
  activeChallenge = challenge;
  match = nextMatch;
  onlineMove = move;
  onlineFrameAt = performance.now();
  onlinePending = false;
  onlineConnection.hidden = true;
  onlineConnection.textContent = "";
  pause.hidden = Boolean(move);
  element("leave-online-battle").hidden = !move;
  primary.hidden = false;
  element("match-difficulty").textContent = move ? "Friend duel" : challenge?.title ?? (kind === "training" ? "Training" : difficultyNames[difficulty]);
  element("challenge-task").hidden = !challenge;
  if (challenge) {
    element("challenge-task-title").textContent = challenge.title;
  }
  matchMenu.textContent = move ? "Back to Arena" : challenge ? "Challenges" : "Main menu";
  summary.hidden = true;
  challengeResult.hidden = true;
  resultStructures.hidden = true;
  delete overlay.dataset.outcome;
  trainingStep = kind === "training" ? 0 : null;
  drawTrainingTask();
  updateOpponent = createOpponent(Math.random, difficulty);
  selection = null;
  hoveredZone = focusedZone = null;
  activeZone = firstZone;
  accumulator = 0;
  lastCombatTick = -1;
  combatEvent.hidden = true;
  status.textContent = kind === "training" ? "Pick a card to activate the deployment grid." : "Choose a card to play.";
  resumeMatch();
}

function leaveMatch(): void {
  cancelAnimationFrame(frameRequest);
  battleAudio.stopBattle(true);
  mode = "ready";
  onlineMove = undefined;
  selection = null;
  clearDrag();
}

function resumeMatch() {
  void battleAudio.resumeBattle(clock(match).multiplier);
  mode = "playing";
  lastFrame = null;
  overlay.hidden = true;
  render();
  canvas.focus({ preventScroll: true });
  frameRequest = requestAnimationFrame(animate);
}

function pauseMatch() {
  if (mode !== "playing" || onlineMove) return;
  cancelAnimationFrame(frameRequest);
  battleAudio.stopBattle();
  clearDrag();
  mode = "paused";
  showOverlay("", "Match paused", "", "Resume match");
  render();
}

function finishMatch({ winner, reason }: NonNullable<Match["result"]>): void {
  cancelAnimationFrame(frameRequest);
  mode = "finished";
  battleAudio.stopBattle(true);
  selection = null;
  clearDrag();
  const challenge = activeChallenge;
  const attempt = challenge ? challengeAttempt(match) : undefined;
  const title = attempt ? attempt.cleared ? "Challenge cleared" : "Defense failed"
    : winner === 0 ? "Victory" : winner === 1 ? "Defeat" : "Draw";
  const outcome = winner === 0 ? "victory" : winner === 1 ? "defeat" : "draw";
  const [player, rival] = match.sides;
  const copy = attempt ? challengeResultMessage(attempt.cleared, attempt.leftHp, attempt.rightHp)
    : reason === "health"
    ? `Tower health at the end of overtime: ${number.format(towerHealth(player))} to ${number.format(towerHealth(rival))}.`
    : winner === null ? "Both command cores fell at the same time."
      : winner === 0 ? "The rival command core fell." : "Your command core fell.";
  status.textContent = `${title}. ${copy}`;
  function reveal(): void {
    overlay.dataset.outcome = outcome;
    primary.hidden = Boolean(onlineMove);
    if (challenge && attempt) {
      renderChallengeComparison(challengeResult, saveChallengeAttempt(challenge.id, attempt), "This attempt");
      showOverlay(challenge.title, title, copy, "Retry");
    } else {
      renderStandingStructures(resultStructures, match.sides);
      resultStructures.hidden = false;
      showMatchSummary();
      showOverlay("Match complete", title, copy, "Play again");
      resultEditDeck.hidden = Boolean(onlineMove);
    }
    battleAudio.playResult(outcome);
    (onlineMove ? matchMenu : primary).focus({ preventScroll: true });
  }
  if (reason !== "core" || motionPreference.matches) {
    render();
    reveal();
    return;
  }
  render(false);
  const start = performance.now();
  function playCollapse(now: number): void {
    drawArena(match, 1, (now - start) / stepTime);
    if (now - start < 420) frameRequest = requestAnimationFrame(playCollapse);
    else reveal();
  }
  frameRequest = requestAnimationFrame(playCollapse);
}

function challengeResultMessage(cleared: boolean, leftHp: number, rightHp: number): string {
  if (cleared) return "Both sentries held. Retry to see if you can spend less charge or save more health.";
  if (leftHp === 0 || rightHp === 0) return `${leftHp === 0 ? "The left" : "The right"} sentry fell.`;
  if (match.units.some(unit => unit.team === 1)) return "Time ran out with enemies still on the field.";
  return `A sentry finished below ${match.challenge?.minSentryHp ?? CHALLENGE_SENTRY_MIN_HP} HP.`;
}

function finishTraining(): void {
  cancelAnimationFrame(frameRequest);
  battleAudio.stopBattle(true);
  mode = "finished";
  trainingStep = null;
  drawTrainingTask();
  clearDrag();
  showOverlay("Guided drill complete", "Both lanes covered.",
    "You pushed near a bridge, defended a sentry, and saw Next refill your hand. Try it against a bot with no time limit.", "Replay drill");
  practiceNext.hidden = false;
  status.textContent = "Guided drill complete. You can now practice against a bot.";
  render();
  practiceNext.focus({ preventScroll: true });
}

function animate(now: number): void {
  if (mode !== "playing") return;
  if (onlineMove) {
    const blend = Math.min(1, Math.max(0, (now - onlineFrameAt) / stepTime));
    paintChargeProgress(blend);
    drawArena(match, blend, 0, placementPreview());
    frameRequest = requestAnimationFrame(animate);
    return;
  }
  accumulator += lastFrame === null ? 0 : Math.min(now - lastFrame, 1000);
  lastFrame = now;
  let changed = false;
  for (let processed = 0; accumulator >= stepTime && processed < 8; processed++) {
    accumulator -= stepTime;
    step(match);
    battleAudio.playTick(match);
    if (match.result) {
      finishMatch(match.result);
      return;
    }
    updateOpponent(match);
    changed = true;
  }
  if (changed) render(false);
  const blend = Math.min(1, accumulator / stepTime);
  paintChargeProgress(blend);
  drawArena(match, blend, 0, placementPreview());
  frameRequest = requestAnimationFrame(animate);
}

function pickCard(slot: number, keyboard = false): void {
  if (mode !== "playing" || onlinePending || !onlineConnection.hidden) return;
  const player = match.sides[0];
  const card = cardById[player.hand[slot]];
  if (card.cost > player.charge) {
    status.textContent = `Need ${card.cost - player.charge} more charge for ${card.name}.`;
    return;
  }
  selectCard(selection === slot ? null : slot);
  if (keyboard && selection !== null) activeZone.focus({ preventScroll: true });
}

function selectCard(slot: number | null): void {
  selection = slot;
  const card = slot === null ? undefined : cardById[match.sides[0].hand[slot]];
  status.textContent = card ? `${card.name} selected. ${card.type === "spell" ? "Aim on either side of the arena." : "Choose a highlighted tile."}`
    : "Choose a card to play.";
  render();
}

function sendToCell(cell: DeploymentCell): void {
  if (mode !== "playing" || selection === null || onlinePending || !onlineConnection.hidden) return;
  const card = cardById[match.sides[0].hand[selection]];
  const message = card.type === "spell" ? `${card.name} cast at ${cellName(cell)}.`
    : `${card.name} deployed at ${cellName(cell)} (${laneName(cell)} lane).`;
  if (onlineMove) {
    const move = onlineMove;
    const slot = selection;
    // Tiles are disabled while the server answers; keep keyboard focus in the arena instead of dropping it.
    const keyboardOnTile = document.activeElement instanceof HTMLElement && document.activeElement.classList.contains("drop-zone");
    selection = null;
    onlinePending = true;
    render();
    void move(slot, card.id, cell).then(() => {
      if (onlineMove === move && mode === "playing") status.textContent = message;
    }).catch(error => {
      if (onlineMove === move && mode === "playing") status.textContent = error.message;
    }).finally(() => {
      if (onlineMove !== move) return;
      onlinePending = false;
      if (mode === "playing") render(false);
      if (keyboardOnTile && !(document.activeElement instanceof HTMLElement && document.activeElement.classList.contains("drop-zone"))) {
        element("arena").focus({ preventScroll: true });
      }
    });
    return;
  }
  if (!deploy(match, 0, selection, cell)) {
    status.textContent = card.type === "spell" ? "Choose a tile inside the arena." : "There’s no room at that tile. Choose another tile.";
    return;
  }
  selection = null;
  if (trainingStep !== null && card.type !== "spell" && isDrillTile(trainingStep, cell)) {
    trainingStep++;
    if (trainingStep === drills.length) {
      finishTraining();
      return;
    }
    drawTrainingTask();
    status.textContent = `${message} Step ${trainingStep + 1}: ${drills[trainingStep].title}.`;
  } else {
    status.textContent = trainingStep === null ? message : `${message} Use a yellow lesson tile to advance.`;
  }
  render();
  canvas.focus({ preventScroll: true });
}

function clearDrag() {
  drag?.target?.classList.remove("drag-target");
  drag = null;
}

/** On touch, aim this far above the finger so the fingertip does not hide the tile being chosen. */
const TOUCH_AIM_OFFSET = 36;
/** On touch, a point between tiles snaps to the nearest open tile within this radius. */
const TOUCH_SNAP_RADIUS = 24;

function zoneUnderPointer(event: PointerEvent): HTMLButtonElement | null {
  const touch = event.pointerType === "touch" || event.pointerType === "pen";
  const x = event.clientX;
  const y = touch ? event.clientY - TOUCH_AIM_OFFSET : event.clientY;
  const zone = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>(".drop-zone");
  if (zone && !zone.disabled) return zone;
  if (!touch) return null;
  let nearest: HTMLButtonElement | null = null;
  let best = TOUCH_SNAP_RADIUS;
  for (const candidate of document.querySelectorAll<HTMLButtonElement>(".drop-zone:enabled")) {
    const box = candidate.getBoundingClientRect();
    const distance = Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
    if (distance < best) { best = distance; nearest = candidate; }
  }
  return nearest;
}

function deployAtElement(zone: HTMLButtonElement): void {
  sendToCell(zoneCell(zone));
}

function zoneCell(zone: HTMLButtonElement): DeploymentCell {
  return { row: Number(zone.dataset.row), column: Number(zone.dataset.column) };
}

for (const zone of zones) {
  zone.addEventListener("click", () => deployAtElement(zone));
  zone.addEventListener("pointerenter", () => { hoveredZone = zone; });
  zone.addEventListener("pointerleave", () => { if (hoveredZone === zone) hoveredZone = null; });
  zone.addEventListener("focus", () => {
    if (zone.disabled) return;
    activeZone.tabIndex = -1;
    activeZone = focusedZone = zone;
    zone.tabIndex = 0;
  });
  zone.addEventListener("blur", () => { if (focusedZone === zone) focusedZone = null; });
}

deploymentGrid.addEventListener("keydown", event => {
  const delta = aimKeys[event.key];
  if (!delta || !focusedZone || focusedZone.disabled || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const [rows, columns] = delta;
  let { row, column } = zoneCell(focusedZone);
  while (true) {
    row += rows;
    column += columns;
    if (row < 0 || row >= CAST_ROW_COUNT || column < 0 || column >= COLUMN_COUNT) return;
    const next = zonesByCell.get(cellName({ row, column }));
    if (next && !next.disabled) {
      next.focus({ preventScroll: true });
      return;
    }
  }
});

document.addEventListener("pointermove", event => {
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
    drag.active = true;
    try { drag.card.setPointerCapture(event.pointerId); } catch { /* the pointer already ended */ }
    selectCard(drag.slot);
  }
  const target = zoneUnderPointer(event);
  if (target === drag.target) return;
  drag.target?.classList.remove("drag-target");
  target?.classList.add("drag-target");
  drag.target = target;
});

document.addEventListener("pointerup", event => {
  if (!drag || event.pointerId !== drag.id) return;
  const target = drag.active ? zoneUnderPointer(event) : null;
  suppressCardClick = drag.active;
  clearDrag();
  if (target) deployAtElement(target);
});
document.addEventListener("pointercancel", clearDrag);
window.addEventListener("blur", clearDrag);
primary.addEventListener("click", () => {
  if (onlineMove) return;
  if (mode === "paused") resumeMatch();
  else if (activeChallenge) startChallenge(activeChallenge);
  else if (match.kind !== "challenge") startMatch(deck, match.kind, activeDifficulty);
});
pause.addEventListener("click", () => mode === "paused" ? resumeMatch() : pauseMatch());
element("sound-button").addEventListener("click", () => {
  pauseMatch();
  soundSettings.showModal();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseMatch();
});
document.addEventListener("keydown", event => {
  if (mode === "ready" || event.repeat || event.altKey || event.ctrlKey || event.metaKey
      || document.querySelector("dialog[open]")) return;
  const key = event.key.toLowerCase();
  const placement = deploymentKeys[event.code];
  const buttonFocused = event.target instanceof Element && event.target.closest("button, a");
  if (key >= "1" && key <= "4" && key.length === 1) {
    pickCard(Number(key) - 1, true);
  } else if (placement) {
    sendToCell(placement);
  } else if (key === " " && !buttonFocused && (mode === "playing" || mode === "paused")) {
    event.preventDefault();
    if (mode === "playing") pauseMatch();
    else resumeMatch();
  } else if (key === "escape" && selection !== null) {
    selectCard(null);
  }
});

connectLobby({ start: startMatch, startChallenge, startOnline, updateOnline, onlineStatus,
  leave: leaveMatch, pause: pauseMatch });
