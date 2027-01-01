/* 通路の一方通行。向きは地図の方角で持ち、指令は「行き」「帰り」で出す */
import { type Cell, type Grid, xOf, yOf } from "./grid";

export type Heading = "north" | "south" | "east" | "west";
/** inbound は会場へ向かう行き、outbound は帰り */
export type Direction = "inbound" | "outbound";
/** 通路の id ごとの指定 */
export type OneWays = ReadonlyMap<string, Direction>;

export interface OneWayPassage {
  readonly cells: ReadonlySet<Cell>;
  /** 行きの向き */
  readonly inbound: Heading;
  readonly direction: Direction;
}

const opposites: Readonly<Record<Heading, Heading>> = { north: "south", south: "north", east: "west", west: "east" };

export const opposite = (heading: Heading): Heading => opposites[heading];

/** 通してよい向き */
export const allowedHeading = (inbound: Heading, direction: Direction): Heading =>
  direction === "inbound" ? inbound : opposite(inbound);

/** 隣り合う from から to へ踏み出す向き */
export const headingBetween = (grid: Grid, from: Cell, to: Cell): Heading => {
  // Stryker disable next-line EqualityOperator: 等価。隣どうしは同じ行番号にならない
  if (xOf(grid, from) === xOf(grid, to)) return yOf(grid, to) < yOf(grid, from) ? "north" : "south";
  // Stryker disable next-line EqualityOperator: 等価。隣どうしは同じ列番号にならない
  return xOf(grid, to) < xOf(grid, from) ? "west" : "east";
};

/** 通路に掛かる一歩が、通してよい向きの逆か。横への移動は止めない */
export const againstFlow = (grid: Grid, passage: OneWayPassage, from: Cell, to: Cell): boolean =>
  (passage.cells.has(from) || passage.cells.has(to)) &&
  headingBetween(grid, from, to) === opposite(allowedHeading(passage.inbound, passage.direction));

const following: Readonly<Record<Direction, Direction | null>> = { inbound: "outbound", outbound: null };

/** 計画中に押すたびに切り替わる順。null は指定なし */
export const nextDirection = (current: Direction | null): Direction | null =>
  current === null ? "inbound" : following[current];
