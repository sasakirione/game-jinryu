/* 場所を取った観客は、誘導してもすぐには動かない (HSE 44)。数値は仮定 */
import { type Cell, distanceBetween, type Grid, neighbors } from "./grid";
import type { CanStep, Field } from "./navigation";

/** 誘導されてから動くまでの刻数。催しの間は長く渋る */
export const yieldDelay = (reluctance: number, showing: boolean): number =>
  showing ? 40 + Math.round(reluctance * 80) : Math.round(reluctance * 20);

export interface Retreat {
  readonly grid: Grid;
  readonly canStep: CanStep;
  readonly guards: ReadonlyArray<Cell>;
  readonly full: (cell: Cell) => boolean;
  /** 同じだけ離れられるなら、出口に近いほうへ退く */
  readonly toExit: Field;
}

/** いちばん近い警備員から遠ざかる隣。無ければ null */
export const stepAway = ({ grid, canStep, guards, full, toExit }: Retreat, at: Cell): Cell | null => {
  const distance = (cell: Cell) => Math.min(...guards.map((guard) => distanceBetween(grid, guard, cell)));
  const here = distance(at);
  const farther = neighbors(grid, at).filter((n) => canStep(at, n) && !full(n) && distance(n) > here);
  return (
    [...farther].sort((a, b) => distance(b) - distance(a) || (toExit[a] as number) - (toExit[b] as number))[0] ?? null
  );
};
