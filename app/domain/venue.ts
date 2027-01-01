import type { Heading } from "./flow";
import { type Cell, cellAt, type Grid, sizeOf } from "./grid";
import { flat, type Terrain } from "./terrain";

/** 通行規制をかけられる通路 */
export interface Passage {
  readonly id: string;
  readonly name: string;
  readonly cells: ReadonlySet<Cell>;
  /** 会場へ向かう行きの向き */
  readonly inbound: Heading;
}

export interface Venue {
  readonly grid: Grid;
  readonly walls: ReadonlySet<Cell>;
  readonly exits: ReadonlyArray<Cell>;
  readonly viewing: ReadonlyArray<Cell>;
  readonly entries: ReadonlyArray<Cell>;
  readonly passages: ReadonlyArray<Passage>;
  /** 坂と階段。平らなマスは載せない */
  readonly terrain: Terrain;
  /** 催しがよく見える通り道。立ち止まって見る人が出る */
  readonly lookouts: ReadonlySet<Cell>;
}

/** 文字の地図。'#' 建物、'S' 出口、'v' 観覧場所、'E' 入口、その他は道 */
export const parseMap = (
  rows: ReadonlyArray<string>,
  passages: ReadonlyArray<Passage> = [],
  terrain: Terrain = flat,
): Venue => {
  const grid = { width: rows[0]?.length ?? 0, height: rows.length };
  const chars = rows.join("");
  const cellsOf = (char: string): ReadonlyArray<Cell> =>
    Array.from({ length: sizeOf(grid) }, (_, cell) => cell).filter((cell) => chars[cell] === char);
  return {
    grid,
    walls: new Set(cellsOf("#")),
    exits: cellsOf("S"),
    viewing: cellsOf("v"),
    entries: cellsOf("E"),
    passages,
    terrain,
    lookouts: new Set(),
  };
};

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const cellsIn = (grid: Grid, rect: Rect): ReadonlyArray<Cell> =>
  Array.from({ length: rect.height }, (_, dy) =>
    Array.from({ length: rect.width }, (_, dx) => cellAt(grid, rect.x + dx, rect.y + dy)),
  ).flat();
