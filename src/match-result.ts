import type { Match } from "./match.ts";
import { structureArtwork } from "./structures.ts";

const names = ["Left sentry", "Command core", "Right sentry"] as const;

export function renderStandingStructures(panel: HTMLElement, sides: Match["sides"]): void {
  panel.replaceChildren(...sides.map(({ towers, core }, team) => {
    const side = document.createElement("div");
    side.className = "result-side";
    side.dataset.team = String(team);
    const structures = [towers[0], core, towers[1]];
    const standing = structures.filter(structure => structure.hp > 0).length;
    side.dataset.standing = String(standing);
    const label = document.createElement("div");
    label.className = "result-side-label";
    const name = document.createElement("strong");
    name.textContent = team === 0 ? "You" : "Rival";
    const count = document.createElement("span");
    count.textContent = `${standing}/3 standing`;
    label.append(name, count);
    const lineup = document.createElement("ul");
    lineup.className = "result-structures";
    lineup.setAttribute("aria-label", team === 0 ? "Your structures" : "Rival structures");
    structures.forEach((structure, index) => {
      const tile = document.createElement("li");
      const intact = structure.hp > 0;
      tile.toggleAttribute("data-intact", intact);
      tile.title = `${names[index]} · ${intact ? `${structure.hp} HP` : "Destroyed"}`;
      const art = document.createElement("img");
      art.src = structureArtwork(structure);
      art.alt = `${names[index]}, ${intact ? "standing" : "destroyed"}`;
      art.width = 42;
      art.height = 42;
      tile.append(art);
      lineup.append(tile);
    });
    side.append(label, lineup);
    return side;
  }));
}
