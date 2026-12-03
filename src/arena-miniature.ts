import { attach } from "./arena.ts";
import type { ArenaTheme } from "./arena-themes.ts";
import { createMatch } from "./match.ts";

const miniatures = new Map<string, string>();

/** A still render of the arena with its towers, drawn by the same code as the battle. */
export function arenaMiniature(theme: ArenaTheme): string {
  let image = miniatures.get(theme.id);
  if (!image) {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 730;
    attach(canvas, theme.terrain)(createMatch());
    image = canvas.toDataURL("image/png");
    miniatures.set(theme.id, image);
  }
  return image;
}
