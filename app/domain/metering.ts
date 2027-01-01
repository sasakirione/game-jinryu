/* 入場の制限。入口から目的地へ向かう先を見て、混んでいる間は待たせる */
import { type Cell, type Grid, neighbors } from "./grid";
import type { CanStep, Field } from "./navigation";

export interface Meter {
  /** 入口から先を見る歩数 */
  readonly reach: number;
  /** 1 マスの人数がこれを超えたら混んでいる */
  readonly density: number;
}

export interface Way {
  readonly grid: Grid;
  readonly canStep: CanStep;
  readonly field: Field;
}

/** from から目的地に近づく道を reach 歩先まで調べる */
export const isCrowdedAhead = (
  { grid, canStep, field }: Way,
  density: ReadonlyMap<Cell, number>,
  from: Cell,
  meter: Meter,
): boolean => {
  const look = (front: ReadonlyArray<Cell>, depth: number): boolean => {
    if (front.some((cell) => (density.get(cell) ?? 0) > meter.density)) return true;
    // Stryker disable next-line ConditionalExpression: 等価。先が無くなれば、空のまま範囲を使い切る
    if (depth === 0 || front.length === 0) return false;
    const next = front.flatMap((cell) =>
      neighbors(grid, cell).filter((n) => field[n] === (field[cell] as number) - 1 && canStep(cell, n)),
    );
    return look([...new Set(next)], depth - 1);
  };
  return look([from], meter.reach);
};
