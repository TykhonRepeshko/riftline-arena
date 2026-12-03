import type { Difficulty } from "./opponent.ts";

type TileColors = readonly [light: string, shade: string];
type FloorColors = readonly [TileColors, TileColors];

export interface TerrainPalette {
  floor: readonly [FloorColors, FloorColors];
  seams: readonly [string, string];
  blocked: TileColors;
  walls: readonly [light: string, face: string, shade: string];
  trim: string;
  bridge: readonly [planks: TileColors, edges: TileColors];
  channel: readonly [near: string, center: string, far: string];
  ripples: TileColors;
  embers?: boolean;
}

export interface ArenaTheme {
  id: Difficulty;
  name: string;
  terrain: TerrainPalette;
}

export const arenaThemes = {
  easy: {
    id: "easy",
    name: "Meadowwatch Ford",
    terrain: {
      floor: [
        [["#c1df93", "#97bd69"], ["#a5cf85", "#7dac67"]],
        [["#f6deb1", "#d8b888"], ["#ebc69a", "#cba578"]],
      ],
      seams: ["#688a56", "#ab8666"],
      blocked: ["#b2ad8f", "#8c886f"],
      walls: ["#eee3b9", "#b4a684", "#766c59"],
      trim: "#ffedb8",
      bridge: [["#f4d9a1", "#dabe89"], ["#e0c58e", "#9c825c"]],
      channel: ["#256f6c", "#53c7a9", "#2c9184"],
      ripples: ["#e9ffdc9c", "#aceacc91"],
    },
  },
  normal: {
    id: "normal",
    name: "Sunspire Crossing",
    terrain: {
      floor: [
        [["#a8c883", "#83a760"], ["#86b27e", "#668e59"]],
        [["#ecd3a2", "#c9a979"], ["#d8b489", "#b78b66"]],
      ],
      seams: ["#537954", "#976e58"],
      blocked: ["#ad9f87", "#827471"],
      walls: ["#f1d290", "#b49573", "#705f5c"],
      trim: "#f7d69d",
      bridge: [["#daae75", "#c58c61"], ["#ffcf7d", "#835c50"]],
      channel: ["#215e8d", "#27b1cf", "#196b91"],
      ripples: ["#cefff49a", "#59d4db80"],
    },
  },
  hard: {
    id: "hard",
    name: "Emberfall Citadel",
    terrain: {
      floor: [
        [["#786e93", "#584f70"], ["#66617d", "#49445f"]],
        [["#986f7d", "#705260"], ["#825f70", "#5c4054"]],
      ],
      seams: ["#39354c", "#482d45"],
      blocked: ["#5c5770", "#373248"],
      walls: ["#9a8090", "#60526d", "#33283d"],
      trim: "#ffc485",
      bridge: [["#756581", "#51445f"], ["#e0a673", "#423347"]],
      channel: ["#692440", "#df6b31", "#922f34"],
      ripples: ["#ffe192bc", "#fe9c43bd"],
      embers: true,
    },
  },
} satisfies Record<Difficulty, ArenaTheme>;
