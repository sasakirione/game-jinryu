/* 柵はマスとマスの境目に立つ線。1 マスが持てるのは下の辺と右の辺 */
import { type Cell, type Grid, sizeOf, xOf } from "./grid";

export type Side = "south" | "east";
/** corner は下と右の両方 (L 字) */
export type FenceShape = "horizontal" | "vertical" | "corner";
export type Fences = ReadonlyMap<Cell, FenceShape>;

const sides: Readonly<Record<FenceShape, ReadonlyArray<Side>>> = {
  horizontal: ["south"],
  vertical: ["east"],
  corner: ["south", "east"],
};

/** 押すたびに切り替わる順 */
const order: ReadonlyArray<FenceShape> = ["horizontal", "vertical", "corner"];

export const sidesOf = (shape: FenceShape): ReadonlyArray<Side> => sides[shape];

/** 辺の向こうのマス。会場の外なら null */
export const across = (grid: Grid, cell: Cell, side: Side): Cell | null => {
  if (side === "east") return xOf(grid, cell) < grid.width - 1 ? cell + 1 : null;
  return cell + grid.width < sizeOf(grid) ? cell + grid.width : null;
};

const has = (fences: Fences, cell: Cell, side: Side): boolean => {
  const shape = fences.get(cell);
  return shape !== undefined && sidesOf(shape).includes(side);
};

/** 隣り合う 2 マスの境目に柵があるか */
export const isFenced = (grid: Grid, fences: Fences, a: Cell, b: Cell): boolean => {
  const first = Math.min(a, b);
  // 幅 1 の会場では差が 1 でも上下なので、先に上下を調べる
  return has(fences, first, Math.abs(a - b) === grid.width ? "south" : "east");
};

/** 使っている柵の枚数。L 字は 2 枚 */
export const fenceCount = (fences: Fences): number =>
  [...fences.values()].reduce((count, shape) => count + sidesOf(shape).length, 0);

/** current の次に立てる形。null は柵なし */
export const nextShape = (current: FenceShape | null, feasible: (shape: FenceShape) => boolean): FenceShape | null =>
  order.slice(order.findIndex((shape) => shape === current) + 1).find(feasible) ?? null;
