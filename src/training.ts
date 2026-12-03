import { COLUMN_COUNT, ROW_COUNT, SENTRY_FRONT_ROW, validCell } from "./board.ts";
import type { DeploymentCell } from "./board.ts";

export const drills = [
  {
    title: "Push the left lane",
    instruction: "Pick any card and deploy near the left bridge. On a keyboard, pick a card and press A.",
    target: (cell: DeploymentCell) => cell.column < COLUMN_COUNT / 2 && cell.row >= ROW_COUNT - 2,
  },
  {
    title: "Cover the right sentry",
    instruction: "Next just refilled your hand. Pick an affordable card and deploy in front of the right tower. On a keyboard, press E after picking.",
    target: (cell: DeploymentCell) => cell.column >= COLUMN_COUNT / 2 && cell.row === SENTRY_FRONT_ROW,
  },
] as const;

export function isDrillTile(step: number | null, cell: DeploymentCell): boolean {
  return step !== null && validCell(cell) && (drills[step]?.target(cell) ?? false);
}
