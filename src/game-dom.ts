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

export function cardContents(card: Card): string {
  return `<span class="card-top" data-tier="${cardTier(card)}">${cardArtwork(card)}
    <span class="cost" aria-label="${card.cost} charge">${card.cost}</span></span>
    <strong class="card-name">${card.name}</strong><span class="card-note">${card.note}</span>`;
}
