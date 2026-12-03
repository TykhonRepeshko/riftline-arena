export type Lane = 0 | 1;

export interface DeploymentCell {
  row: number;
  column: number;
}

export const BOARD_WIDTH = 800;
export const BOARD_HEIGHT = 730;
export const COLUMN_COUNT = 10;
export const ROW_EDGES = [.03, .095, .16, .23, .30, .37, .44] as const;
export const ROW_COUNT = ROW_EDGES.length - 1;
export const CAST_ROW_EDGES = [...ROW_EDGES, ...ROW_EDGES.map(edge => 1 - edge).reverse()];
export const CAST_ROW_COUNT = CAST_ROW_EDGES.length - 1;
export const RIVER_BANK = ROW_EDGES[ROW_COUNT];
export const BRIDGE_DEPTH = .5;
export const BRIDGE_HALF_WIDTH = .157;
export const SENTRY_DEPTH = .122;
export const CORE_DEPTH = .045;
export const SENTRY_FRONT_ROW = 2;
export const TILE_DEPTH = .07;
export const LATERAL_TO_DEPTH = TILE_DEPTH * COLUMN_COUNT / 2;

export interface BoardPoint {
  pos: number;
  lateral: number;
}

export function boardDistance(first: BoardPoint, second: BoardPoint): number {
  return Math.hypot(first.pos - second.pos, (first.lateral - second.lateral) * LATERAL_TO_DEPTH);
}

export function withinBoardRange(first: BoardPoint, second: BoardPoint, range: number): boolean {
  return boardDistance(first, second) <= range + 1e-9;
}

export function rangeInTiles(depth: number): string {
  return (depth / TILE_DEPTH).toFixed(1);
}

export function withinRange(first: number, second: number, range: number): boolean {
  return Math.abs(first - second) <= range + 1e-9;
}

export function laneCenter(lane: Lane): number {
  return lane === 0 ? -.5 : .5;
}

export function bridgeContains(lateral: number, margin = 0): boolean {
  return Math.abs(Math.abs(lateral) - laneCenter(1)) <= BRIDGE_HALF_WIDTH - margin;
}

export function columnEdge(column: number): number {
  return 2 * column / COLUMN_COUNT - 1;
}

export function cellCenter({ row, column }: DeploymentCell): [number, number] {
  return [columnEdge(column + .5), (CAST_ROW_EDGES[row] + CAST_ROW_EDGES[row + 1]) / 2];
}

export function deploymentFormation(cell: DeploymentCell, count: number): [number, number][] {
  const [lateral, depth] = cellCenter(cell);
  return Array.from({ length: count }, (_, member) => {
    const offset = member - (count - 1) / 2;
    return [lateral + offset * .075, depth + offset * .011];
  });
}

export function laneCell(lane: Lane, row = SENTRY_FRONT_ROW): DeploymentCell {
  return { row, column: Math.floor((laneCenter(lane) + 1) * COLUMN_COUNT / 2) };
}

export function validCastCell(cell: DeploymentCell): boolean {
  return cell != null && Number.isInteger(cell.row) && cell.row >= 0 && cell.row < CAST_ROW_COUNT &&
    Number.isInteger(cell.column) && cell.column >= 0 && cell.column < COLUMN_COUNT;
}

export function validCell(cell: DeploymentCell): boolean {
  if (!validCastCell(cell) || cell.row >= ROW_COUNT) return false;
  if (cell.row === 0) return Math.abs(cell.column + .5 - COLUMN_COUNT / 2) > 1;
  if (cell.row === SENTRY_FRONT_ROW - 1) {
    return cell.column !== laneCell(0).column && cell.column !== laneCell(1).column;
  }
  return true;
}

/**
 * How much the far bank narrows relative to the near bank. A small taper reads as a gentle camera tilt:
 * the player looks at the field almost from above and still sees depth. Props and fighters shrink by the same amount.
 */
export const BOARD_TAPER = .16;

/** Visual size multiplier for something standing at `depth`, matching the board's narrowing. */
export function depthScale(depth: number): number {
  return 1 - BOARD_TAPER * depth;
}

export function project(lateral: number, depth: number): [number, number] {
  // The board fills more of the canvas; the near edge leaves room for the slab's front face.
  const width = 372 * depthScale(depth);
  const y = 678 - 616 * depth - 26 * depth * (1 - depth);
  return [BOARD_WIDTH / 2 + lateral * width, y];
}
