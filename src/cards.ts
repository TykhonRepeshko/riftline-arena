import { roster } from "./fighters.ts";
import type { Fighter } from "./fighters.ts";

export interface Spell {
  id: "ember-comet" | "frost-ring";
  type: "spell";
  name: string;
  cost: number;
  radius: number;
  delay: number;
  damage: number;
  sentryDamage: number;
  slow: number;
  hitsAir?: true;
  color: string;
  glyph: string;
  note: string;
}

const spells: readonly Spell[] = [
  { id: "ember-comet", type: "spell", name: "Ember Comet", cost: 4, radius: .09, delay: .5,
    damage: 100, sentryDamage: 36, slow: 0, hitsAir: true, color: "#ffb675", glyph: "✷", note: "Blast ground and air targets, and chip sentries." },
  { id: "frost-ring", type: "spell", name: "Frost Ring", cost: 3, radius: .12, delay: .4,
    damage: 32, sentryDamage: 0, slow: 2, color: "#b0efff", glyph: "❄", note: "Slow enemy ground fighters caught in an icy burst." },
];

export type Card = Fighter | Spell;
export const cardCatalog: readonly Card[] = [...roster, ...spells];
export const cardById = Object.fromEntries(cardCatalog.map(card => [card.id, card]));
