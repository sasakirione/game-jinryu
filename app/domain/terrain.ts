/* 坂と階段。速さ、転びやすさ、上にいる人の重みが変わる。根拠は docs/research/crowd-management.md */
import { CELL_UNITS } from "./crowd";
import { type Heading, headingBetween, opposite } from "./flow";
import { type Cell, type Grid, neighbors } from "./grid";

/** 傾斜の段階。平らなマスは地形に載せない */
export type Steepness = "gentle" | "steep" | "stairs";

export interface Incline {
  readonly steepness: Steepness;
  /** 高いほうの向き */
  readonly up: Heading;
}

export type Terrain = ReadonlyMap<Cell, Incline>;

export const flat: Terrain = new Map();

export const inclineOn = (cells: ReadonlyArray<Cell>, incline: Incline): Terrain =>
  new Map(cells.map((cell) => [cell, incline]));

interface Effect {
  /** 平地に対する速さの比。坂は TOBLER、階段は STAIRS */
  readonly up: number;
  readonly down: number;
  /** 事故の確率に掛ける倍率 [仮定] */
  readonly footing: number;
  /** 詰まった 1 マスが、下のマスに足す圧力の倍率 [仮定] */
  readonly weight: number;
}

const effects: Readonly<Record<Steepness, Effect>> = {
  gentle: { up: 0.84, down: 1.19, footing: 1.2, weight: 0.1 },
  steep: { up: 0.53, down: 0.75, footing: 1.5, weight: 0.25 },
  stairs: { up: 0.47, down: 0.54, footing: 2, weight: 0.3 },
};

/** from から隣の to へ踏み出すときの速さの比。踏み込む先の地形で決まり、横切るのは平らと同じ */
export const paceFactor = (grid: Grid, terrain: Terrain, from: Cell, to: Cell): number => {
  const incline = terrain.get(to);
  if (incline === undefined) return 1;
  const heading = headingBetween(grid, from, to);
  if (heading === incline.up) return effects[incline.steepness].up;
  return heading === opposite(incline.up) ? effects[incline.steepness].down : 1;
};

/**
 * 傾斜の上で 1 刻に進む量。平らで 1 セルに T 刻かかるなら、T / factor 刻になるようにする。
 * 速さそのものに掛けると、切り上げの刻数に丸まって差が消える。端数は呼び手が次のマスへ持ち越す
 */
export const strideOn = (speed: number, factor: number): number =>
  factor === 1 || speed === 0 ? speed : Math.max(1, Math.floor((factor * CELL_UNITS) / Math.ceil(CELL_UNITS / speed)));

export const footingOf = (terrain: Terrain, cell: Cell): number => {
  const incline = terrain.get(cell);
  return incline === undefined ? 1 : effects[incline.steepness].footing;
};

/**
 * cell より高い側に途切れず詰まっている坂や階段の重み。いちばん重い向きを取る。
 * 坂を下りきった平らなマスにもかかる。blocked は柵のように重みを受け止める境目
 */
export const weightAbove = (
  grid: Grid,
  terrain: Terrain,
  blocked: (a: Cell, b: Cell) => boolean,
  packed: (cell: Cell) => boolean,
  cell: Cell,
): number => {
  /** only は、たどり始めた後の向き。高い側が同じ向きのマスだけをたどるので、必ず会場の端で止まる */
  const above = (from: Cell, only: Heading | null): number =>
    Math.max(
      0,
      ...neighbors(grid, from).map((next) => {
        const heading = headingBetween(grid, from, next);
        const incline = terrain.get(next);
        if ((only !== null && heading !== only) || incline?.up !== heading) return 0;
        if (!packed(next) || blocked(from, next)) return 0;
        return effects[incline.steepness].weight + above(next, heading);
      }),
    );
  return above(cell, null);
};
