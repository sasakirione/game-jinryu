/* 坂と階段。速さ、転びやすさ、上にいる人の重みが変わる。根拠は docs/research/crowd-management.md */
import { CELL_UNITS } from "./crowd";
import { type Heading, headingBetween, opposite } from "./flow";
import { type Cell, type Grid, xOf, yOf } from "./grid";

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
  factor === 1 ? speed : Math.max(1, Math.floor((factor * CELL_UNITS) / Math.ceil(CELL_UNITS / speed)));

export const footingOf = (terrain: Terrain, cell: Cell): number => {
  const incline = terrain.get(cell);
  return incline === undefined ? 1 : effects[incline.steepness].footing;
};

const beyond: Readonly<Record<Heading, (grid: Grid, cell: Cell) => Cell | null>> = {
  north: (grid, cell) => (yOf(grid, cell) > 0 ? cell - grid.width : null),
  south: (grid, cell) => (yOf(grid, cell) < grid.height - 1 ? cell + grid.width : null),
  east: (grid, cell) => (xOf(grid, cell) < grid.width - 1 ? cell + 1 : null),
  west: (grid, cell) => (xOf(grid, cell) > 0 ? cell - 1 : null),
};

const headings = Object.keys(beyond) as ReadonlyArray<Heading>;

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
  const along = (from: Cell, heading: Heading): number => {
    const next = beyond[heading](grid, from);
    if (next === null || !packed(next) || blocked(from, next)) return 0;
    const incline = terrain.get(next);
    // 高い側が同じ向きのマスだけをたどるので、必ず会場の端で止まる
    return incline?.up === heading ? effects[incline.steepness].weight + along(next, heading) : 0;
  };
  return Math.max(...headings.map((heading) => along(cell, heading)));
};
