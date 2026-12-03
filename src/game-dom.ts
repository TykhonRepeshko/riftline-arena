import type { Card } from "./cards.ts";
import { fighterPortrait } from "./robots.ts";

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

export function button(className: string, parent: HTMLElement): HTMLButtonElement {
  const item = document.createElement("button");
  item.type = "button";
  item.className = className;
  parent.append(item);
  return item;
}

export function cardArtwork(card: Card): string {
  return card.type === "spell"
    ? `<span class="card-art spell-art" data-spell="${card.id}" aria-hidden="true"><span>${card.glyph}</span></span>`
    : `<img class="card-art" src="${fighterPortrait(card)}" alt="" draggable="false">`;
}

export type CardTier = "stone" | "brass" | "rift" | "arcane";

/** Frame tier: cheap cards in field stone, mid-cost in brass, heavy hitters in rift-touched teal, spells in arcane violet. */
export function cardTier(card: Card): CardTier {
  if (card.type === "spell") return "arcane";
  return card.cost <= 2 ? "stone" : card.cost <= 4 ? "brass" : "rift";
}

const SIGILS: Record<string, string> = {
  melee: "M5 15 L15 5 M12 4 L16 4 L16 8 M4 12 L8 16",
  ranged: "M4 16 L15 5 M10 5 L15 5 L15 10 M4 12 L4 16 L8 16",
  siege: "M4 9 H12 V15 H4 Z M12 11 H16",
  area: "M10 3 L11.6 8.4 L17 10 L11.6 11.6 L10 17 L8.4 11.6 L3 10 L8.4 8.4 Z",
  support: "M10 16 C4 12 4 6 10 4 C16 6 16 12 10 16 Z M10 6 V14",
  flying: "M3 12 C7 6 12 5 17 6 C13 8 11 11 10 15 C8 12 6 11 3 12 Z",
  spell: "M10 3 L12 8 L17 8 L13 11 L15 16 L10 13 L5 16 L7 11 L3 8 L8 8 Z",
};

/** A wax-seal stamp with the card's role, the Riftline signature on every card. */
export function cardSigil(card: Card): string {
  const role = card.type === "spell" ? "spell" : "airborne" in card && card.airborne ? "flying" : card.type;
  return `<span class="card-sigil" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="${SIGILS[role] ?? SIGILS.melee}"/></svg></span>`;
}

export function cardContents(card: Card): string {
  return `<span class="card-top" data-tier="${cardTier(card)}">${cardArtwork(card)}${cardSigil(card)}
    <span class="cost" aria-label="${card.cost} charge">${card.cost}</span></span>
    <strong class="card-name">${card.name}</strong><span class="card-note">${card.note}</span>`;
}
