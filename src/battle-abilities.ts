import { combatAbilities } from "./abilities.ts";
import { withinBoardRange } from "./board.ts";
import type { Entity, Match, Unit } from "./match.ts";

interface Bonus {
  amount?: number;
  recovery?: number;
  shove?: number;
  changes?: { target: Unit; amount: number }[];
  apply?: () => void;
}

interface Attack {
  source: Unit;
  target: Entity;
  recipients: Entity[];
  allies: Unit[];
  enemies: Unit[];
  tick: number;
  tickRate: number;
  rules: Match["rules"];
}

export function useAbility({ source, target, recipients, allies, enemies, tick, tickRate, rules }: Attack): Bonus | undefined {
  const ability = combatAbilities[source.card.id];
  const duration = (seconds: number) => tick + Math.round(seconds * tickRate) + 1;
  switch (ability.id) {
    case "overdrive":
      if (target.kind === "unit") return { amount: ability.bonus };
      break;
    case "three-point-bite": {
      const partner = allies.find(ally => ally !== source && ally.squad === source.squad &&
        withinBoardRange(ally, target, ability.radius));
      if (target.kind === "unit" && partner) return { amount: ability.bonus };
      break;
    }
    case "twin-cuts": {
      const partner = allies.find(ally => ally !== source && ally.squad === source.squad &&
        ally.lastStrike?.target === target && tick - ally.lastStrike.tick <= ability.window * tickRate);
      if (target.kind === "unit" && partner) return { amount: ability.bonus };
      break;
    }
    case "harbor-ram":
      if (target.kind !== "unit" && Math.abs(source.pos - source.startPos) >= ability.runup) {
        return { amount: ability.bonus };
      }
      break;
    case "repair-pulse": {
      const changes = allies.filter(ally => ally !== source && ally !== target && ally.hp < ally.maxHp &&
        withinBoardRange(ally, source, source.card.range))
        .map(ally => ({ target: ally, amount: ability.splash }));
      if (changes.length) return { changes };
      break;
    }
    case "cinder-burst":
      if (target.kind === "unit") return {};
      break;
    case "rivet-bite":
      if (target.kind === "unit") {
        return { apply: () => { target.snaredUntil = Math.max(target.snaredUntil, duration(ability.duration)); } };
      }
      break;
    case "coil-punch":
      if (target.kind === "unit") {
        return { apply: () => { target.stunnedUntil = Math.max(target.stunnedUntil, duration(ability.duration)); } };
      }
      break;
    case "bore-through":
      if (target.kind !== "unit") return { recovery: ability.recovery };
      break;
    case "hauler-shove":
      if (target.kind === "unit") {
        const away = Math.sign(target.pos - source.pos) || (source.team === 0 ? 1 : -1);
        return { shove: away * (rules === 1 ? .047 : ability.distance) };
      }
      break;
    case "breaker-sweep": {
      if (target.kind !== "unit") break;
      const changes = enemies.filter(enemy => enemy !== target && withinBoardRange(enemy, target, ability.radius))
        .map(enemy => ({ target: enemy, amount: (recipients.includes(enemy) ? 0 : source.card.power) + ability.bonus }));
      if (changes.length) return { changes };
      break;
    }
    case "tidal-volley":
      if (target.kind !== "unit") {
        return {
          amount: ability.bonus,
          changes: enemies.filter(enemy => withinBoardRange(enemy, target, ability.radius))
            .map(enemy => ({ target: enemy, amount: ability.damage })),
        };
      }
      break;
    case "arc-bolt":
    case "rail-shot":
    case "storm-shock":
      if (target.kind === "unit") return { amount: ability.bonus };
      break;
    case "brace":
      break;
  }
}
