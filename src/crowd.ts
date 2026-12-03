import { boardDistance, bridgeContains, BRIDGE_HALF_WIDTH, deploymentFormation, laneCenter, LATERAL_TO_DEPTH, RIVER_BANK, TILE_DEPTH } from "./board.ts";
import type { BoardPoint, DeploymentCell } from "./board.ts";
import type { Team, Unit } from "./match.ts";

export const FIGHTER_SPACING = .028;
const BRIDGE_MARGIN = .018;
const BRIDGE_APPROACH = .036;
const FAR_BANK = 1 - RIVER_BANK;
const TURN = Math.PI / 6;
const TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
const WALK_TURNS = [0, 1, -1, 2, -2, 3, -3, 4, -4];

function offset(point: BoardPoint, angle: number, distance: number): BoardPoint {
  return { pos: point.pos + Math.cos(angle) * distance,
    lateral: point.lateral + Math.sin(angle) * distance / LATERAL_TO_DEPTH };
}

function heading(from: BoardPoint, to: BoardPoint): number {
  return Math.atan2((to.lateral - from.lateral) * LATERAL_TO_DEPTH, to.pos - from.pos);
}

function onBoard(point: BoardPoint): boolean {
  return point.pos >= .022 && point.pos <= .978 && Math.abs(point.lateral) <= .976;
}

function onGround(point: BoardPoint): boolean {
  return onBoard(point) && (point.pos <= RIVER_BANK || point.pos >= FAR_BANK || bridgeContains(point.lateral, BRIDGE_MARGIN));
}

function canTravel(from: BoardPoint, to: BoardPoint, airborne = false): boolean {
  if (airborne) return onBoard(to);
  if (!onGround(to)) return false;
  const first = Math.max(RIVER_BANK, Math.min(from.pos, to.pos));
  const last = Math.min(FAR_BANK, Math.max(from.pos, to.pos));
  if (first >= last - 1e-9) return true;
  const lateralAt = (depth: number) => from.lateral + (to.lateral - from.lateral) * (depth - from.pos) / (to.pos - from.pos);
  const start = lateralAt(first);
  const end = lateralAt(last);
  return start * end > 0 && bridgeContains(start, BRIDGE_MARGIN) && bridgeContains(end, BRIDGE_MARGIN);
}

function roomAt(point: BoardPoint, blockers: readonly BoardPoint[]): boolean {
  return blockers.every(other => boardDistance(point, other) >= FIGHTER_SPACING - 1e-9);
}

export function deploymentPositions(
  units: readonly Unit[], cell: DeploymentCell, team: Team, count: number, airborne = false,
): BoardPoint[] {
  const positions: BoardPoint[] = [];
  const blockers = units.filter(unit => Boolean(unit.card.airborne) === airborne);
  for (const [lateral, depth] of deploymentFormation(cell, count)) {
    const origin = { pos: team === 0 ? depth : 1 - depth, lateral };
    let position: BoardPoint | undefined;
    const legal = (point: BoardPoint) => onBoard(point) &&
      (team === 0 ? point.pos <= RIVER_BANK : point.pos >= FAR_BANK) &&
      roomAt(point, blockers) && roomAt(point, positions);
    if (legal(origin)) position = origin;
    for (let ring = 1; !position && ring <= 4; ring++) {
      for (let angle = 0; angle < 12; angle++) {
        const bearing = team === 0 ? angle * TURN : Math.PI - angle * TURN;
        const point = offset(origin, bearing, ring * FIGHTER_SPACING * 1.04);
        if (legal(point) && point.lateral * lateral > 0) {
          position = point;
          break;
        }
      }
    }
    if (!position) return [];
    positions.push(position);
  }
  return positions;
}

export function bridgeWaypoint(unit: Unit, goal: BoardPoint): BoardPoint {
  if (unit.card.airborne) return goal;
  const forward = goal.pos > unit.pos;
  const entrance = forward ? RIVER_BANK : FAR_BANK;
  const exit = forward ? FAR_BANK : RIVER_BANK;
  const center = laneCenter(unit.lane);
  const acrossBridge = Math.abs(unit.pos - .5) <= .5 - RIVER_BANK + 1e-9;
  const onBridge = acrossBridge &&
    Math.abs(unit.lateral - center) <= BRIDGE_HALF_WIDTH - BRIDGE_MARGIN + 1e-9;
  // Opposite directions use different sides and stay apart until they clear the bridge exit.
  const lateral = center + (forward ? 1 : -1) * (.054 + unit.id % 2 * .058);
  if (forward ? unit.pos < entrance && goal.pos >= entrance : unit.pos > entrance && goal.pos <= entrance) {
    return { pos: entrance, lateral };
  }
  if (!onBridge && Math.abs(unit.pos - entrance) < 1e-9 && (forward ? goal.pos > entrance : goal.pos < entrance)) {
    return { pos: entrance, lateral };
  }
  if (forward ? unit.pos < exit && goal.pos >= exit : unit.pos > exit && goal.pos <= exit) {
    return { pos: exit, lateral };
  }
  const clearOfExit = exit + (forward ? BRIDGE_APPROACH : -BRIDGE_APPROACH);
  if (forward ? unit.pos >= exit && unit.pos < clearOfExit && goal.pos >= clearOfExit
    : unit.pos <= exit && unit.pos > clearOfExit && goal.pos <= clearOfExit) return { pos: clearOfExit, lateral };
  return goal;
}

export function approachPosition(
  unit: Unit, target: BoardPoint, blockers: readonly Unit[], reserved: readonly BoardPoint[], angle?: number,
): { point: BoardPoint; angle: number } | undefined {
  const reach = Math.min(unit.card.range * .97, Math.max(unit.card.range * .88, FIGHTER_SPACING * 1.08));
  const origin = heading(target, unit);
  const angles = TURNS.map(turn => origin + turn * TURN);
  if (angle !== undefined) angles.unshift(angle);
  for (const angle of angles) {
    const point = offset(target, angle, reach);
    const legal = unit.card.airborne ? onBoard(point) : onGround(point);
    if (legal && roomAt(point, reserved) && roomAt(point, blockers)) return { point, angle };
  }
}

function closestGap(along: number, across: number, endAlong: number, endAcross: number): number {
  const depth = endAlong - along;
  const lateral = endAcross - across;
  const length = depth * depth + lateral * lateral;
  const moment = length ? Math.max(0, Math.min(1, -(along * depth + across * lateral) / length)) : 0;
  return (along + depth * moment) ** 2 + (across + lateral * moment) ** 2;
}

// Test the closest point of the two simultaneous paths, including between simulation ticks.
function pathsClear(unit: Unit, to: BoardPoint, other: Unit): boolean {
  const along = unit.previousPos - other.previousPos;
  const across = (unit.previousLateral - other.previousLateral) * LATERAL_TO_DEPTH;
  const gap = closestGap(along, across, to.pos - other.pos, (to.lateral - other.lateral) * LATERAL_TO_DEPTH);
  return gap >= Math.min(along * along + across * across, FIGHTER_SPACING ** 2) - 1e-12;
}

function nearby(unit: Unit, units: readonly Unit[], travel: number): Unit[] {
  const reach = travel + FIGHTER_SPACING + TILE_DEPTH;
  return units.filter(other => other !== unit && other.card.airborne === unit.card.airborne &&
    Math.abs(unit.previousPos - other.previousPos) < reach &&
    Math.abs(unit.previousLateral - other.previousLateral) * LATERAL_TO_DEPTH < reach);
}

export function walk(unit: Unit, waypoint: BoardPoint, distance: number, units: readonly Unit[]): void {
  if (distance <= 1e-9) return;
  const blockers = nearby(unit, units, distance);
  const angle = heading(unit, waypoint);
  const advance = (point: BoardPoint) => {
    if (!canTravel(unit, point, unit.card.airborne) || !blockers.every(other => pathsClear(unit, point, other))) return false;
    unit.pos = point.pos;
    unit.lateral = point.lateral;
    return true;
  };

  const pathBlocked = (other: Unit) => closestGap(unit.pos - other.pos, (unit.lateral - other.lateral) * LATERAL_TO_DEPTH,
    waypoint.pos - other.pos, (waypoint.lateral - other.lateral) * LATERAL_TO_DEPTH) < (FIGHTER_SPACING * 1.035) ** 2;
  let obstacle = blockers.find(other => other.id === unit.avoiding?.id && pathBlocked(other));
  let turn = obstacle ? unit.avoiding?.turn : undefined;
  const direct = offset(unit, angle, distance);
  if (!obstacle) {
    unit.avoiding = undefined;
    if (advance(direct)) return;
    obstacle = blockers.filter(pathBlocked).sort((a, b) => boardDistance(unit, a) - boardDistance(unit, b))[0];
  }
  if (obstacle) {
    const bearing = heading(unit, obstacle);
    const tangent = Math.asin(Math.min(1, FIGHTER_SPACING * 1.06 / boardDistance(unit, obstacle))) + .06;
    const opposingTraffic = obstacle.team !== unit.team && Math.abs(unit.pos - .5) < .5 - RIVER_BANK + BRIDGE_APPROACH;
    turn ??= opposingTraffic ? 1 : Math.sign(Math.sin(angle - bearing)) || (unit.id % 2 ? 1 : -1);
    for (const side of [turn, -turn]) {
      for (const clearance of [0, TURN, 2 * TURN]) {
        if (advance(offset(unit, bearing + side * (tangent + clearance), distance))) {
          unit.avoiding = { id: obstacle.id, turn: side };
          return;
        }
      }
    }
  }
  for (const turn of WALK_TURNS) {
    if (advance(offset(unit, angle + turn * TURN, distance))) return;
  }
}

export function shove(unit: Unit, distance: number, units: readonly Unit[]): void {
  const blockers = nearby(unit, units, Math.abs(distance));
  const start = { pos: unit.previousPos, lateral: unit.previousLateral };
  let low = 0;
  let high = 1;
  for (let attempt = 0; attempt < 10; attempt++) {
    const fraction = attempt === 0 ? 1 : (low + high) / 2;
    const point = { pos: Math.min(.972, Math.max(.028, unit.pos + distance * fraction)), lateral: unit.lateral };
    if (canTravel(start, point, unit.card.airborne) && blockers.every(other => pathsClear(unit, point, other))) {
      low = fraction;
      if (fraction === 1) break;
    } else high = fraction;
  }
  unit.pos = Math.min(.972, Math.max(.028, unit.pos + distance * low));
}
