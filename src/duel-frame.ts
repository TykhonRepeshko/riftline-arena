import { CAST_ROW_COUNT } from "./board.ts";
import type { DeploymentCell } from "./board.ts";
import { byId } from "./fighters.ts";
import type { Effect, Entity, Match, Structure, Team, Unit } from "./match.ts";

type Side = Match["sides"][number];
type Ref = number;
type Target = { target: Ref; depth: number; lateral: number };
type FrameUnit = Omit<Unit, "target" | "card" | "lastStrike"> & { target: Ref | null; card: string };
type FrameEntity = Structure | FrameUnit;
type FrameEffect = Omit<Effect, "source" | "target" | "secondary"> & {
  source: Ref; target: Ref; secondary: Target[];
  damage?: number;
};
type FrameSide = Omit<Side, "towers" | "core"> & { towers: [Ref, Ref]; core: Ref };

export interface DuelFrame {
  tick: number;
  rules: Match["rules"];
  result: Match["result"];
  sides: [FrameSide, FrameSide];
  entities: FrameEntity[];
  units: Ref[];
  effects: FrameEffect[];
  spellCasts: Match["spellCasts"];
  impacts: Array<Omit<Match["impacts"][number], "target"> & { target: Ref }>;
  wrecks: { entity: Ref; tick: number }[];
}

export const opposite = (team: Team): Team => team === 0 ? 1 : 0;

export function duelCell(cell: DeploymentCell, viewer: Team, spell: boolean): DeploymentCell {
  return viewer === 1 && spell ? { row: CAST_ROW_COUNT - 1 - cell.row, column: cell.column } : cell;
}

export function encodeDuelFrame(match: Match, viewer: Team): DuelFrame {
  const team = (value: Team) => viewer === 0 ? value : opposite(value);
  const depth = (value: number) => viewer === 0 ? value : 1 - value;
  const references = new Map<Entity, Ref>();
  const sources: Entity[] = [];
  function ref(entity: Entity): Ref {
    const saved = references.get(entity);
    if (saved !== undefined) return saved;
    const id = sources.length;
    sources.push(entity);
    references.set(entity, id);
    return id;
  }
  function side(original: Team): FrameSide {
    const { towers, core, charge, stats, hand, queue } = match.sides[original];
    return { towers: [ref(towers[0]), ref(towers[1])], core: ref(core), charge, stats,
      hand: original === viewer ? hand : [], queue: original === viewer ? queue : [] };
  }
  const point = ({ target, depth: position, lateral }: { target: Entity; depth: number; lateral: number }): Target =>
    ({ target: ref(target), depth: depth(position), lateral });
  const frame: DuelFrame = {
    tick: match.tick,
    rules: match.rules,
    result: match.result && { ...match.result, winner: match.result.winner === null ? null : team(match.result.winner) },
    sides: [side(viewer), side(opposite(viewer))], entities: [], units: match.units.map(ref),
    effects: match.effects.map(effect => ({
      ...effect, source: ref(effect.source), target: ref(effect.target),
      sourceDepth: depth(effect.sourceDepth), targetDepth: depth(effect.targetDepth),
      secondary: effect.secondary.map(point),
    })),
    spellCasts: match.spellCasts.map(cast => ({ ...cast, team: team(cast.team), pos: depth(cast.pos) })),
    impacts: match.impacts.map(impact => ({ ...impact, ...point(impact) })),
    wrecks: match.wrecks.map(wreck => ({ ...wreck, entity: ref(wreck.entity) })),
  };
  // The target of a live fighter can add another entity (including a recent wreck).
  for (const entity of sources) {
    if (entity.kind !== "unit") {
      frame.entities.push({ ...entity, team: team(entity.team), pos: depth(entity.pos) });
      continue;
    }
    const { lastStrike: _lastStrike, ...unit } = entity;
    frame.entities.push({ ...unit, team: team(unit.team), pos: depth(unit.pos),
      previousPos: depth(unit.previousPos), startPos: depth(unit.startPos), card: unit.card.id,
      target: unit.target === null ? null : ref(unit.target) });
  }
  return frame;
}

export function decodeDuelFrame(frame: DuelFrame): Match {
  const entities: Entity[] = frame.entities.map(entity => entity.kind === "unit"
    ? { ...entity, target: null, card: byId[entity.card] } : entity);
  for (const [index, entity] of frame.entities.entries()) {
    if (entity.kind === "unit" && entity.target !== null) (entities[index] as Unit).target = entities[entity.target];
  }
  const point = ({ target, ...spot }: Target) => ({ ...spot, target: entities[target] });
  const side = ({ towers, core, ...entry }: FrameSide): Side => ({
    ...entry, towers: [entities[towers[0]], entities[towers[1]]] as Side["towers"], core: entities[core] as Side["core"],
  });
  return {
    kind: "duel", rules: frame.rules ?? 1, tick: frame.tick, result: frame.result, sides: [side(frame.sides[0]), side(frame.sides[1])],
    units: frame.units.map(id => entities[id] as Unit), nextId: 0,
    effects: frame.effects.map(({ source, target, secondary, lands, damage, ...effect }): Effect => {
      const base = { ...effect, source: entities[source], target: entities[target], secondary: secondary.map(point) };
      return lands === undefined ? base : { ...base, lands, damage: damage! };
    }),
    spellCasts: frame.spellCasts, impacts: frame.impacts.map(impact => ({ ...impact, ...point(impact) })),
    wrecks: frame.wrecks.map(wreck => ({ ...wreck, entity: entities[wreck.entity] })),
  };
}
