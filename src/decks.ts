import { defaultDeck } from "./fighters.ts";
import { cardById } from "./cards.ts";
import { validDeck } from "./match.ts";

export const DECK_LIBRARY_KEY = "riftline-arena.decks.v2";
export const LEGACY_DECK_KEY = "riftline-arena.deck.v1";

export const deckPresets: readonly (readonly string[])[] = [
  defaultDeck,
  ["tug-runner", "dock-guard", "bolt-scout", "arc-slinger", "spark-twins", "rivet-hound", "breaker-rig", "cinder-sprayer"],
  ["dock-guard", "patch-crew", "rail-sniper", "bolt-scout", "bulk-hauler", "breaker-rig", "arc-slinger", "tide-engine"],
];

export interface DeckLibrary {
  active: number;
  decks: string[][];
}

export function placeInDeck(deck: readonly string[], fighter: string, slot: number): string[] | null {
  if (!Object.hasOwn(cardById, fighter) || !Number.isInteger(slot) || slot < 0 || slot >= defaultDeck.length || slot > deck.length) return null;
  const previous = deck.indexOf(fighter);
  if (previous === slot || (previous !== -1 && slot === deck.length)) return null;
  const next = [...deck];
  if (previous !== -1) next[previous] = next[slot];
  next[slot] = fighter;
  return next;
}

function validSavedDeck(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === "string") && validDeck(value);
}

function decode(value: string | null): unknown {
  try {
    return JSON.parse(value ?? "null");
  } catch {
    return null;
  }
}

export function readDeckLibrary(saved: string | null, legacy: string | null): DeckLibrary {
  const value = decode(saved);
  const oldDeck = decode(legacy);
  const stored = value && typeof value === "object" ? value as { active?: unknown; decks?: unknown } : {};
  const savedDecks = Array.isArray(stored.decks) ? stored.decks : [];
  const active = typeof stored.active === "number" && Number.isInteger(stored.active)
    && stored.active >= 0 && stored.active < deckPresets.length ? stored.active : 0;
  const decks = deckPresets.map((preset, index) => {
    const candidate = savedDecks[index];
    if (validSavedDeck(candidate)) return [...candidate];
    return index === 0 && validSavedDeck(oldDeck) ? [...oldDeck] : [...preset];
  });
  return { active, decks };
}
