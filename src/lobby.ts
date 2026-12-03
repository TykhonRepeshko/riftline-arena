import { defaultDeck, roster } from "./fighters.ts";
import type { Fighter } from "./fighters.ts";
import { cardCatalog, cardById } from "./cards.ts";
import type { Card } from "./cards.ts";
import { profiles } from "./fighter-profiles.ts";
import { button, cardArtwork, cardContents, cardSigil, cardTier, element } from "./game-dom.ts";
import { validDeck, TICK_RATE, HAND_SIZE } from "./match.ts";
import type { Match } from "./match.ts";
import { createFighterPreview } from "./showcase.ts";
import type { PreviewMode } from "./showcase.ts";
import { COLUMN_COUNT, rangeInTiles } from "./board.ts";
import { projectileWeapon } from "./projectiles.ts";
import { DECK_LIBRARY_KEY, LEGACY_DECK_KEY, deckPresets, placeInDeck, readDeckLibrary } from "./decks.ts";
import { connectDeckDrag } from "./deck-drag.ts";
import { DEFAULT_DIFFICULTY, readDifficulty } from "./opponent.ts";
import type { Difficulty } from "./opponent.ts";
import { arenaThemes } from "./arena-themes.ts";
import { arenaMiniature } from "./arena-miniature.ts";
import { challengeGoal, challenges } from "./challenges.ts";
import type { Challenge } from "./challenges.ts";
import { loadChallengeHistory, renderChallengeComparison } from "./challenge-results.ts";
import { connectOnlineLobby, requestedDuel } from "./online-lobby.ts";
import type { OnlineBattle, OnlineMove } from "./online-lobby.ts";

const DECK_SIZE = defaultDeck.length;
const DIFFICULTY_KEY = "riftline-arena.difficulty";
const difficultyNotes: Record<Difficulty, string> = {
  easy: "Plays at a slower pace, with more time to react.",
  normal: "Defends the lane under the most pressure.",
  hard: "Counters both lanes and leads moving groups with spells.",
};

function loadLibrary() {
  try {
    return readDeckLibrary(localStorage.getItem(DECK_LIBRARY_KEY), localStorage.getItem(LEGACY_DECK_KEY));
  } catch {
    return readDeckLibrary(null, null);
  }
}

interface MatchControls {
  start: (deck: readonly string[], kind: Exclude<Match["kind"], "challenge">, difficulty: Difficulty) => void;
  startChallenge: (challenge: Challenge) => void;
  startOnline: (state: OnlineBattle, move: OnlineMove) => void;
  updateOnline: (state: OnlineBattle) => void;
  onlineStatus: (message: string) => void;
  leave: () => void;
  pause: () => void;
}

export function connectLobby(match: MatchControls): void {
  const screens = {
    menu: element("main-menu"),
    workshop: element("deck-workshop"),
    challenges: element("challenges"),
    online: element("online-screen"),
    match: element("match-screen"),
  };
  const preview = createFighterPreview(element<HTMLCanvasElement>("fighter-preview"));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const previewModes = {
    move: element("preview-move"), attack: element("preview-attack"),
    ability: element("preview-ability"), range: element("preview-range"),
  };
  const save = element<HTMLButtonElement>("save-deck");
  const saveFromCollection = element<HTMLButtonElement>("save-from-collection");
  const apply = element<HTMLButtonElement>("apply-fighter");
  const inspectFighter = element("inspect-fighter");
  const search = element<HTMLInputElement>("deck-search");
  const role = element<HTMLSelectElement>("deck-role");
  const inspector = element("deck-inspector");
  const feedback = element("deck-feedback");
  const workshopRoster = element("deck-roster");
  const collectionCount = element("collection-count");
  const profileDialog = element<HTMLDialogElement>("card-profile");
  const profileApply = element<HTMLButtonElement>("profile-apply");
  const dock = element("lobby-dock");
  const manual = element<HTMLDialogElement>("field-manual");
  const trainingMenu = element<HTMLDialogElement>("training-menu");
  const slotToolbar = element("slot-toolbar");
  const moveEarlier = element<HTMLButtonElement>("move-slot-up");
  const moveLater = element<HTMLButtonElement>("move-slot-down");
  const tabs = {
    menu: element("open-arena"), workshop: element("open-workshop"),
    challenges: element("open-challenges"),
  };
  let screen: keyof typeof screens = "menu";
  let returnToChallenge: Challenge | undefined;
  let friendDuel = false;
  const library = loadLibrary();
  let duelDeck = library.active;
  const online = connectOnlineLobby({
    deck: () => library.decks[duelDeck],
    start: (state, move) => {
      friendDuel = true;
      switchScreen("match");
      match.startOnline(state, move);
    },
    update: match.updateOnline,
    connection: match.onlineStatus,
  });
  const drafts = library.decks.map(deck => [...deck]);
  let selectedDeck = library.active;
  let draft = drafts[selectedDeck];
  let selectedSlot: number | null = null;
  let inspected: Card = roster[0];
  let profileCard: Card = inspected;
  let profileAnchor: HTMLElement | null = null;
  let previewMode: PreviewMode = "move";
  let sessionOnly = false;
  let difficulty = DEFAULT_DIFFICULTY;
  try {
    difficulty = readDifficulty(localStorage.getItem(DIFFICULTY_KEY));
  } catch {
    // The selection still works for the current session.
  }
  const difficultyNote = element("difficulty-note");
  const arenaCard = element("arena-card");
  const lobbyArt = element<HTMLImageElement>("lobby-key-art");
  function renderDifficulty(): void {
    const arena = arenaThemes[difficulty];
    difficultyNote.textContent = difficultyNotes[difficulty];
    element("menu-title").textContent = arena.name;
    arenaCard.dataset.arena = arena.id;
    const [[[, meadow]]] = arena.terrain.floor;
    arenaCard.style.setProperty("--arena-landscape",
      `radial-gradient(ellipse at 70% 45%, ${meadow}55 0%, transparent 60%)`);
    const miniature = arenaMiniature(arena);
    if (lobbyArt.getAttribute("src") !== miniature) lobbyArt.src = miniature;
  }
  renderDifficulty();
  for (const radio of element("difficulty-picker").querySelectorAll<HTMLInputElement>("input")) {
    radio.checked = radio.value === difficulty;
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      difficulty = readDifficulty(radio.value);
      renderDifficulty();
      try {
        localStorage.setItem(DIFFICULTY_KEY, difficulty);
      } catch {
        // Keep the session selection if storage is unavailable.
      }
    });
  }

  function dirty(index: number): boolean {
    const saved = library.decks[index];
    const edit = drafts[index];
    return edit.length !== saved.length || edit.some((id, slot) => id !== saved[slot]);
  }

  const deckTabs = deckPresets.map((_, index) => {
    const tab = button("deck-tab", element("deck-tabs"));
    tab.setAttribute("aria-label", `Deck ${index + 1}`);
    tab.innerHTML = `<strong>Deck ${index + 1}</strong><span class="deck-tab-state"></span>`;
    tab.addEventListener("click", () => {
      if (index === selectedDeck) return;
      selectedDeck = index;
      draft = drafts[index];
      selectedSlot = null;
      feedback.hidden = true;
      renderDeck("deal");
    });
    return tab;
  });

  function switchScreen(next: keyof typeof screens): void {
    if (next !== "workshop" && profileDialog.open) profileDialog.close();
    if (screen === "match" && next !== "match") {
      online.stop();
      match.leave();
    }
    if (screen === "online" && next !== "online" && next !== "match") online.stop();
    screen = next;
    for (const [key, container] of Object.entries(screens)) container.hidden = key !== next;
    dock.hidden = next === "match";
    for (const [key, tab] of Object.entries(tabs)) {
      if (key === next) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    window.scrollTo(0, 0);
    screens[next].querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }

  function openMenu(): void {
    switchScreen("menu");
    const equipped = library.decks[library.active];
    const average = equipped.reduce((total, id) => total + cardById[id].cost, 0) / equipped.length;
    const unsaved = drafts.some((_, index) => dirty(index));
    element("equipped-deck").textContent =
      `Deck ${library.active + 1} equipped · ${average.toFixed(1)} average charge${sessionOnly ? " · This session only" : ""}${unsaved ? " · Unsaved deck edits" : ""}`;
    const hand = element("lobby-hand");
    hand.replaceChildren();
    // All eight equipped cards as compact tiles; the opening hand is random, so no subset is singled out.
    for (const id of equipped) {
      const fighter = cardById[id];
      const card = document.createElement("li");
      const cost = document.createElement("span");
      const name = document.createElement("span");
      card.dataset.tier = cardTier(fighter);
      card.title = `${fighter.name} · ${fighter.cost} charge`;
      card.innerHTML = cardArtwork(fighter);
      cost.className = "cost";
      cost.textContent = String(fighter.cost);
      cost.setAttribute("aria-hidden", "true");
      name.className = "visually-hidden";
      name.textContent = `${fighter.name}, ${fighter.cost} charge`;
      card.append(cost, name);
      hand.append(card);
    }
  }

  const workshopCards = cardCatalog.map(card => {
    const item = button("fighter workshop-card", workshopRoster);
    item.dataset.type = card.type;
    item.dataset.dragFighter = card.id;
    item.setAttribute("aria-haspopup", "dialog");
    item.innerHTML = cardContents(card) + '<span class="deck-order"></span>';
    item.addEventListener("click", () => {
      inspected = card;
      renderCollection();
      showCardProfile(card, item);
    });
    return item;
  });

  function renderSlots(container: HTMLElement, first: number, last: number): void {
    container.replaceChildren();
    for (let index = first; index < last; index++) {
      const slot = document.createElement("li");
      const id = draft[index];
      slot.dataset.slot = String(index);
      container.append(slot);
      const pick = button("slot-card", slot);
      pick.setAttribute("aria-pressed", String(selectedSlot === index));
      pick.disabled = index > draft.length;
      pick.addEventListener("click", () => {
        selectedSlot = id === undefined && selectedSlot === index ? null : index;
        if (id !== undefined) inspected = cardById[id];
        renderDeck();
        const anchor = focusSlot(index);
        if (id !== undefined) showCardProfile(cardById[id], anchor);
      });
      if (id === undefined) {
        slot.className = "empty-slot";
        pick.textContent = `Slot ${index + 1} · Empty`;
        pick.setAttribute("aria-label", `Select empty slot ${index + 1}`);
        continue;
      }
      slot.dataset.fighter = id;
      const card = cardById[id];
      pick.dataset.dragFighter = id;
      pick.setAttribute("aria-haspopup", "dialog");
      pick.dataset.tier = cardTier(card);
      pick.innerHTML = cardArtwork(card) + cardSigil(card);
      const name = document.createElement("strong");
      name.textContent = card.name;
      const indexLabel = document.createElement("span");
      indexLabel.className = "slot-number";
      indexLabel.textContent = String(index + 1);
      const costLabel = document.createElement("span");
      costLabel.className = "cost slot-cost";
      costLabel.textContent = String(card.cost);
      pick.append(indexLabel, costLabel, name);
      pick.setAttribute("aria-label", `Slot ${index + 1}, ${card.name}, ${card.cost} charge`);
    }
  }

  function focusSlot(index: number, scroll = false): HTMLButtonElement | null {
    const slot = screens.workshop.querySelector<HTMLButtonElement>(`[data-slot="${index}"] .slot-card`);
    if (scroll) slot?.scrollIntoView({ block: "nearest" });
    slot?.focus({ preventScroll: true });
    return slot;
  }

  function moveSelectedSlot(delta: number): void {
    if (selectedSlot === null || selectedSlot >= draft.length) return;
    const destination = selectedSlot + delta;
    if (destination < 0 || destination >= draft.length) return;
    [draft[selectedSlot], draft[destination]] = [draft[destination], draft[selectedSlot]];
    selectedSlot = destination;
    feedback.hidden = true;
    renderDeck("edit");
    focusSlot(destination);
  }

  function slotAction(card: Card): { label: string; available: boolean } {
    const occupied = draft.indexOf(card.id);
    if (selectedSlot === null) {
      if (occupied !== -1) return { label: `In slot ${occupied + 1}`, available: false };
      return draft.length < DECK_SIZE ? { label: "Add to deck", available: true }
        : { label: "Select a slot", available: false };
    }
    const number = selectedSlot + 1;
    if (occupied === selectedSlot) return { label: `In slot ${number}`, available: false };
    if (selectedSlot === draft.length) {
      return { label: occupied === -1 ? `Fill slot ${number}` : `Already in slot ${occupied + 1}`, available: occupied === -1 };
    }
    return { label: `${occupied === -1 ? "Replace" : "Swap into"} slot ${number}`, available: true };
  }

  function placeCard(fighter: string, slot: number, keepScroll = false): void {
    const next = placeInDeck(draft, fighter, slot);
    if (!next) return;
    const old = draft[slot];
    const from = draft.indexOf(fighter);
    const name = cardById[fighter].name;
    draft = drafts[selectedDeck] = next;
    selectedSlot = null;
    inspected = cardById[fighter];
    feedback.textContent = from !== -1 ? `Swapped slots ${from + 1} and ${slot + 1}.`
      : old ? `${name} replaced ${cardById[old].name} in slot ${slot + 1}.` : `${name} added to slot ${slot + 1}.`;
    feedback.hidden = false;
    renderDeck("edit");
    if (!keepScroll) focusSlot(slot, true);
  }

  connectDeckDrag(screens.workshop, (fighter, slot) => placeInDeck(draft, fighter, slot) !== null, placeCard);

  function renderCollection(): void {
    const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = cardCatalog.map(card => {
      if (role.value === "flying") {
        if (card.type === "spell" || !card.airborne) return false;
      } else if (role.value && role.value !== card.type) return false;
      const profile = card.type === "spell" ? undefined : profiles[card.id];
      const searchable = `${card.name} ${card.type} ${card.note} ${profile ? `${profile.role} ${profile.ability} ${profile.detail}` : ""}`.toLowerCase();
      return words.every(word => searchable.includes(word));
    });
    const first = matches.indexOf(true);
    const visible = matches.filter(Boolean).length;
    collectionCount.textContent = visible === cardCatalog.length ? `${visible} cards` : `${visible} of ${cardCatalog.length} cards`;
    inspector.hidden = first === -1;
    element("empty-roster").hidden = first !== -1;
    if (first !== -1 && !matches[cardCatalog.indexOf(inspected)]) inspected = cardCatalog[first];
    workshopCards.forEach((item, index) => {
      const card = cardCatalog[index];
      const slot = draft.indexOf(card.id);
      item.hidden = !matches[index];
      item.classList.toggle("equipped", slot !== -1);
      item.setAttribute("aria-pressed", String(card.id === inspected.id));
      const order = item.querySelector<HTMLSpanElement>(".deck-order");
      if (order) {
        order.textContent = slot === -1 ? "" : String(slot + 1);
        order.hidden = slot === -1;
        if (slot !== -1) order.setAttribute("aria-label", `In slot ${slot + 1}`);
      }
    });
    if (first === -1) return;
    const portrait = element("inspected-portrait");
    if (portrait.dataset.fighter !== inspected.id) {
      portrait.dataset.fighter = inspected.id;
      portrait.innerHTML = cardArtwork(inspected);
      if (screen === "workshop" && !reducedMotion.matches) {
        portrait.getAnimations().forEach(animation => animation.cancel());
        portrait.animate([
          { opacity: .48, transform: "translateX(-5px) scale(.9)" },
          { opacity: 1, transform: "none" },
        ], { duration: 240, easing: "cubic-bezier(.2,.75,.3,1)" });
      }
    }
    element("inspected-name").textContent = inspected.name;
    if (inspected.type === "spell") {
      element("inspected-stats").textContent = `${inspected.cost} charge · ${inspected.damage} fighter damage · ${rangeInTiles(inspected.radius)} tile radius`;
      element("inspected-move").textContent = inspected.slow ? `Slows for ${inspected.slow}s` : `${inspected.sentryDamage} damage to sentries`;
    } else {
      const power = inspected.type === "support" ? "healing" : "damage";
      const count = inspected.count ?? 1;
      element("inspected-stats").textContent =
        `${inspected.cost} charge · ${inspected.hp} HP · ${inspected.power} ${power}${count > 1 ? ` per fighter · Squad of ${count}` : ""} · ${rangeInTiles(inspected.range)} tiles`;
      element("inspected-move").textContent = profiles[inspected.id].ability;
    }
    const interaction = slotAction(inspected);
    apply.disabled = !interaction.available;
    apply.textContent = interaction.label;
  }

  function renderDeck(motion?: "deal" | "edit"): void {
    const animate = motion && screen === "workshop" && !reducedMotion.matches;
    const previous = new Map<string, DOMRect>();
    if (animate && motion === "edit") {
      for (const slot of screens.workshop.querySelectorAll<HTMLElement>(".deck-slots [data-fighter]")) {
        previous.set(slot.dataset.fighter!, slot.getBoundingClientRect());
      }
    }
    const count = draft.length;
    const average = count === 0 ? "—" : (draft.reduce((total, id) => total + cardById[id].cost, 0) / count).toFixed(1);
    element("deck-count").textContent = `${count}/${DECK_SIZE} cards`;
    element("deck-average").textContent = average;
    const selected = selectedSlot === null ? undefined : cardById[draft[selectedSlot]];
    // The hint only appears once a slot is selected, when it names the next step.
    const instructions = element("deck-instructions");
    instructions.hidden = selectedSlot === null;
    instructions.textContent = selectedSlot === null ? ""
      : selected ? `Move ${selected.name} or choose a replacement from the collection.`
        : `Choose a card from the collection for slot ${selectedSlot + 1}.`;
    slotToolbar.hidden = selected === undefined;
    moveEarlier.disabled = selectedSlot === 0;
    moveLater.disabled = selectedSlot === count - 1;
    save.disabled = !validDeck(draft);
    const preset = deckPresets[selectedDeck];
    element<HTMLButtonElement>("default-deck").disabled = draft.length === preset.length && draft.every((id, index) => id === preset[index]);
    saveFromCollection.disabled = save.disabled;
    saveFromCollection.hidden = !dirty(selectedDeck) && selectedDeck === library.active;
    element("collection-save").hidden = saveFromCollection.hidden && feedback.hidden;
    element("collection-save-note").textContent = feedback.hidden
      ? save.disabled ? "Fill all 8 slots to save." : "Ready to equip."
      : feedback.textContent;
    deckTabs.forEach((tab, index) => {
      tab.setAttribute("aria-pressed", String(index === selectedDeck));
      const state = tab.querySelector(".deck-tab-state");
      if (state) state.textContent = dirty(index) ? "Unsaved" : index === library.active ? "Equipped" : "";
      tab.classList.toggle("equipped", index === library.active);
    });
    renderSlots(element("opening-cards"), 0, HAND_SIZE);
    renderSlots(element("queued-cards"), HAND_SIZE, DECK_SIZE);
    renderCollection();
    if (animate) {
      const nextSlots = Array.from(screens.workshop.querySelectorAll<HTMLElement>(".deck-slots [data-fighter]"));
      const moves = nextSlots.map((slot, index) => {
        const before = previous.get(slot.dataset.fighter!);
        const after = slot.getBoundingClientRect();
        return { slot, before, index, dx: before ? before.left - after.left : 0, dy: before ? before.top - after.top : 0 };
      });
      for (const { slot, before, index, dx, dy } of moves) {
        if (before && Math.abs(dx) + Math.abs(dy) < 1) continue;
        slot.animate([
          before ? { transform: `translate(${dx}px, ${dy}px)` } : { opacity: .28, transform: "translateY(13px) scale(.94)" },
          { opacity: 1, transform: "none" },
        ], {
          duration: before ? 280 : 300,
          delay: motion === "deal" ? index * 28 : 0,
          fill: "backwards",
          easing: "cubic-bezier(.2,.75,.3,1)",
        });
      }
    }
  }


  const fighterName = element("fighter-name");

  function renderPreview(): void {
    if (profileCard.type === "spell") return;
    for (const [kind, control] of Object.entries(previewModes)) {
      control.setAttribute("aria-pressed", String(previewMode === kind));
    }
    preview.show(profileCard, previewMode);
  }

  function fighterStats(card: Fighter): string[][] {
    const interval = Math.round(card.interval * TICK_RATE) / TICK_RATE;
    const stats = [
      ["Charge cost", String(card.cost)],
      [card.count ? "Health per fighter" : "Health", String(card.hp)],
      [card.type === "support" ? "Healing per action" : "Damage per hit", String(card.power)],
      ["Fighters deployed", String(card.count ?? 1)],
      ["Action interval", `${interval} s`],
      [card.type === "support" ? "Repair range" : "Attack range", `${rangeInTiles(card.range)} tiles`],
      ["Movement speed", `${rangeInTiles(card.speed)} tiles/s`],
      ["Movement", card.airborne ? "Flying" : "Ground"],
    ];
    if (card.type !== "support") {
      const hitsAir = Boolean(projectileWeapon(card.id));
      const targets = card.type === "siege" ? hitsAir ? "Structures and air" : "Structures"
        : hitsAir ? "Ground and air" : "Ground";
      stats.push(["Attack targets", targets]);
    }
    if (card.splash) stats.push(["Splash radius", `${rangeInTiles(card.splash)} tiles`]);
    return stats;
  }

  function showCardProfile(card: Card, anchor: HTMLElement | null): void {
    profileCard = card;
    profileAnchor = anchor;
    previewMode = "move";
    const profile = card.type === "spell" ? undefined : profiles[card.id];
    const stats = card.type === "spell" ? [
      ["Charge cost", String(card.cost)], ["Fighter damage", String(card.damage)],
      ["Impact radius", `${rangeInTiles(card.radius)} tiles`], ["Time to impact", `${card.delay} s`],
      ["Affected targets", card.hitsAir ? "Ground and air" : "Ground"],
      ...(card.slow ? [["Slow duration", `${card.slow} s`]] : [["Damage to sentries", String(card.sentryDamage)]]),
    ] : fighterStats(card);
    const details = element("fighter-stats");
    details.replaceChildren();
    for (const [label, value] of stats) {
      const pair = document.createElement("div");
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value;
      pair.append(term, description);
      details.append(pair);
    }
    element("fighter-role").textContent = profile?.role ?? "Spell";
    fighterName.textContent = card.name;
    element("profile-portrait").innerHTML = cardArtwork(card);
    element("fighter-summary").textContent = profile?.summary ?? card.note;
    element("fighter-ability").hidden = !profile;
    element("profile-stage").hidden = !profile;
    if (profile) {
      element("fighter-ability-name").textContent = profile.ability;
      element("fighter-ability-detail").textContent = profile.detail;
      element("fighter-tip").textContent = profile.tip;
    }
    const action = slotAction(card);
    element("profile-actions").hidden = !action.available;
    profileApply.textContent = action.label;
    profileDialog.showModal();
    fighterName.focus({ preventScroll: true });
    renderPreview();
  }

  profileDialog.addEventListener("close", () => {
    preview.stop();
    if (profileAnchor?.isConnected && screen === "workshop") profileAnchor.focus({ preventScroll: true });
    profileAnchor = null;
  });
  profileApply.addEventListener("click", () => {
    profileAnchor = null;
    profileDialog.close();
    placeCard(profileCard.id, selectedSlot ?? draft.length);
  });

  function openMatch(kind: Exclude<Match["kind"], "challenge">): void {
    if (trainingMenu.open) trainingMenu.close();
    friendDuel = false;
    returnToChallenge = undefined;
    switchScreen("match");
    match.start(kind === "training" ? defaultDeck : library.decks[library.active], kind, difficulty);
  }

  element("play-match").addEventListener("click", () => openMatch("duel"));
  element("open-drill").addEventListener("click", () => trainingMenu.showModal());
  // First visit: point new players at the guided drill once; dismissing or opening it hides the tip for good.
  const FIRST_VISIT_KEY = "riftline-arena.first-visit-tip.v1";
  const firstVisit = element("first-visit");
  function seenTip(): boolean {
    try { return localStorage.getItem(FIRST_VISIT_KEY) === "seen"; } catch { return false; }
  }
  function hideTip(): void {
    firstVisit.hidden = true;
    try { localStorage.setItem(FIRST_VISIT_KEY, "seen"); } catch { /* the tip still hides for this session */ }
  }
  firstVisit.hidden = seenTip();
  element("first-visit-dismiss").addEventListener("click", hideTip);
  element("first-visit-drill").addEventListener("click", () => {
    hideTip();
    trainingMenu.showModal();
  });
  element("start-drill").addEventListener("click", () => openMatch("training"));
  for (const id of ["start-practice", "next-practice"]) {
    element(id).addEventListener("click", () => openMatch("practice"));
  }
  element("home-link").addEventListener("click", event => {
    event.preventDefault();
    openMenu();
  });
  /** Deck picker for friend duels: both players choose one of their saved decks before entering the room. */
  function renderDuelDecks(): void {
    const list = element("online-decks");
    list.replaceChildren(...library.decks.map((deck, index) => {
      const option = document.createElement("label");
      option.className = "online-deck";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "duel-deck";
      input.value = String(index);
      input.checked = index === duelDeck;
      input.addEventListener("change", () => { duelDeck = index; });
      const head = document.createElement("span");
      head.className = "online-deck-head";
      const name = document.createElement("strong");
      name.textContent = `Deck ${index + 1}`;
      const meta = document.createElement("small");
      const average = deck.reduce((total, id) => total + cardById[id].cost, 0) / deck.length;
      meta.textContent = `${average.toFixed(1)} avg charge`;
      head.append(name, meta);
      if (index === library.active) {
        const tag = document.createElement("em");
        tag.className = "online-deck-tag";
        tag.textContent = "Equipped";
        head.append(tag);
      }
      const cards = document.createElement("span");
      cards.className = "online-deck-cards";
      cards.setAttribute("aria-hidden", "true");
      cards.innerHTML = deck.map(id => cardArtwork(cardById[id])).join("");
      const names = document.createElement("span");
      names.className = "visually-hidden";
      names.textContent = deck.map(id => cardById[id].name).join(", ");
      option.append(input, head, cards, names);
      return option;
    }));
  }
  function openOnline(): void {
    duelDeck = library.active;
    renderDuelDecks();
    switchScreen("online");
    online.open();
  }
  function leaveOnline(): void {
    online.leave();
    friendDuel = false;
    openMenu();
  }
  element("open-online").addEventListener("click", openOnline);
  element("leave-online").addEventListener("click", leaveOnline);
  element("leave-online-battle").addEventListener("click", leaveOnline);
  element("match-menu").addEventListener("click", () => {
    if (friendDuel) leaveOnline();
    else if (returnToChallenge) openChallenges(returnToChallenge);
    else openMenu();
  });
  element("open-arena").addEventListener("click", openMenu);

  // A challenge opens on a short briefing first, so the player knows the goal before the clock starts.
  const briefing = element<HTMLDialogElement>("challenge-briefing");
  let briefed: { challenge: Challenge; opener: HTMLElement } | undefined;
  function openBriefing(challenge: Challenge, opener: HTMLElement): void {
    briefed = { challenge, opener };
    element("briefing-title").textContent = challenge.title;
    element("briefing-goal").textContent = challengeGoal(challenge);
    element("briefing-loadout").textContent = `You have ${challenge.chargeBudget} charge in total for this challenge: ${challenge.charge} to start, then ${challenge.chargeBudget - challenge.charge} more as it refills.`;
    element("briefing-tip").textContent = `Tip: ${challenge.tip}`;
    const wave = element("briefing-wave");
    wave.replaceChildren(...["Left lane", "Right lane"].map((label, lane) => {
      const group = document.createElement("div");
      group.className = "briefing-lane";
      const title = document.createElement("span");
      title.textContent = label;
      const cards = challenge.wave.filter(([, cell]) => Number(cell.column >= COLUMN_COUNT / 2) === lane).map(([id]) => cardById[id]);
      const portraits = document.createElement("div");
      portraits.className = "briefing-portraits";
      portraits.innerHTML = cards.map(cardArtwork).join("");
      const names = document.createElement("strong");
      names.textContent = cards.map(card => card.name).join(" & ");
      group.append(title, portraits, names);
      return group;
    }));
    briefing.returnValue = "";
    briefing.showModal();
  }
  briefing.addEventListener("close", () => {
    const chosen = briefed;
    briefed = undefined;
    if (!chosen) return;
    if (briefing.returnValue !== "start") {
      chosen.opener.focus();
      return;
    }
    friendDuel = false;
    returnToChallenge = chosen.challenge;
    switchScreen("match");
    match.startChallenge(chosen.challenge);
  });

  const challengeList = element("challenge-list");
  const challengeTemplate = element<HTMLTemplateElement>("challenge-card-template");
  const challengeCards = challenges.map(challenge => {
    const item = challengeTemplate.content.firstElementChild!.cloneNode(true) as HTMLLIElement;
    const card = item.querySelector("article")!;
    const name = card.querySelector("h2")!;
    name.id = `${challenge.id}-title`;
    name.textContent = challenge.title;
    card.setAttribute("aria-labelledby", name.id);
    card.querySelector(".challenge-goal")!.textContent = challengeGoal(challenge);
    card.querySelector(".challenge-tip")!.textContent = challenge.tip;
    card.querySelector(".challenge-loadout")!.textContent = `${challenge.chargeBudget} charge total · Fixed deck and opening hand`;
    const wave = card.querySelector<HTMLElement>(".challenge-scene")!;
    const { terrain } = arenaThemes[challenge.arena];
    wave.style.setProperty("--wave-scene",
      `linear-gradient(160deg, ${terrain.floor[0][0][1]}, ${terrain.channel[2]} 62%, ${terrain.walls[2]})`);
    for (const [lane, label] of ["Left lane", "Right lane"].entries()) {
      const group = document.createElement("div");
      group.className = "challenge-lane";
      const title = document.createElement("span");
      title.textContent = label;
      const portraits = document.createElement("div");
      const cards = challenge.wave.filter(([, cell]) => Number(cell.column >= COLUMN_COUNT / 2) === lane).map(([id]) => cardById[id]);
      portraits.innerHTML = cards.map(cardArtwork).join("");
      const names = document.createElement("strong");
      names.textContent = cards.map(card => card.name).join(" & ");
      group.append(title, portraits, names);
      wave.append(group);
    }
    const start = card.querySelector("button")!;
    start.setAttribute("aria-label", `Start ${challenge.title}`);
    start.setAttribute("aria-haspopup", "dialog");
    start.addEventListener("click", () => openBriefing(challenge, start));
    const attempts = card.querySelector(".challenge-attempts")!;
    const empty = attempts.querySelector("p")!;
    const table = attempts.querySelector("table")!;
    table.setAttribute("aria-label", `${challenge.title} recent attempts`);
    challengeList.append(item);
    return { challenge, card, start, empty, table };
  });

  function openChallenges(previous?: Challenge): void {
    for (const { challenge, empty, table } of challengeCards) {
      const history = loadChallengeHistory(challenge.id);
      empty.hidden = history.latest !== null;
      renderChallengeComparison(table, history, "Last attempt");
    }
    switchScreen("challenges");
    const resume = challengeCards.find(entry => entry.challenge === previous);
    if (resume) {
      resume.card.scrollIntoView({ block: "start" });
      resume.start.focus({ preventScroll: true });
    }
  }
  tabs.challenges.addEventListener("click", () => openChallenges());
  element("rules-button").addEventListener("click", event => {
    event.preventDefault();
    if (screen === "match") match.pause();
    manual.showModal();
  });
  function openWorkshop(): void {
    switchScreen("workshop");
    renderDeck("deal");
  }
  element("open-workshop").addEventListener("click", openWorkshop);
  element("result-edit-deck").addEventListener("click", () => {
    returnToChallenge = undefined;
    openWorkshop();
  });
  element("edit-loadout").addEventListener("click", openWorkshop);
  moveEarlier.addEventListener("click", () => moveSelectedSlot(-1));
  moveLater.addEventListener("click", () => moveSelectedSlot(1));
  element("remove-selected-card").addEventListener("click", () => {
    if (selectedSlot === null || selectedSlot >= draft.length) return;
    const index = selectedSlot;
    draft.splice(index, 1);
    selectedSlot = null;
    feedback.hidden = true;
    renderDeck("edit");
    focusSlot(index);
  });
  element("browse-fighters").addEventListener("click", () => {
    const heading = element("deck-roster-title");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  });
  element("return-to-deck").addEventListener("click", () => {
    if (selectedSlot !== null) focusSlot(selectedSlot, true);
    else element("deck-title").focus();
  });
  search.addEventListener("input", renderCollection);
  role.addEventListener("change", renderCollection);
  apply.addEventListener("click", () => placeCard(inspected.id, selectedSlot ?? draft.length));
  inspectFighter.addEventListener("click", () => showCardProfile(inspected, inspectFighter));
  element("default-deck").addEventListener("click", () => {
    draft = [...deckPresets[selectedDeck]];
    drafts[selectedDeck] = draft;
    selectedSlot = null;
    feedback.hidden = true;
    renderDeck("deal");
  });
  function saveDeck(): void {
    if (!validDeck(draft)) return;
    library.decks[selectedDeck] = [...draft];
    library.active = selectedDeck;
    try {
      localStorage.setItem(DECK_LIBRARY_KEY, JSON.stringify(library));
      sessionOnly = false;
    } catch {
      sessionOnly = true;
    }
    const name = `Deck ${selectedDeck + 1}`;
    feedback.textContent = sessionOnly ? `${name} equipped for this session.` : `${name} saved and equipped.`;
    feedback.hidden = false;
    renderDeck();
    if (!reducedMotion.matches) {
      feedback.getAnimations().forEach(animation => animation.cancel());
      feedback.animate([
        { opacity: .45, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ], { duration: 260, easing: "ease-out" });
    }
  }
  save.addEventListener("click", saveDeck);
  saveFromCollection.addEventListener("click", saveDeck);
  for (const kind of ["move", "attack", "ability", "range"] as const) {
    previewModes[kind].addEventListener("click", () => {
      previewMode = kind;
      renderPreview();
    });
  }

  if (requestedDuel() !== null) openOnline();
  else openMenu();
}
