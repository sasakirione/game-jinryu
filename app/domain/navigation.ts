import { Option } from "effect";
import { type Cell, type Grid, neighbors, sizeOf } from "./grid";

/** from から隣の to へ踏み出せるか。向きがあるので規制 (一方通行) も表せる */
export type CanStep = (from: Cell, to: Cell) => boolean;

/** 各セルから最寄りの目的地までの歩数 */
export type Field = ReadonlyArray<number>;

export const UNREACHABLE = Number.MAX_SAFE_INTEGER;

/** 目的地側から逆向きにたどる幅優先探索。局所的な可変状態は外に漏れない */
export const distanceField = (grid: Grid, canStep: CanStep, goals: ReadonlyArray<Cell>): Field => {
  const field = new Array<number>(sizeOf(grid)).fill(UNREACHABLE);
  const queue = [...new Set(goals)];
  for (const goal of queue) field[goal] = 0;
  for (const cell of queue) {
    const next = (field[cell] as number) + 1;
    for (const from of neighbors(grid, cell)) {
      if (field[from] === UNREACHABLE && canStep(from, cell)) {
        field[from] = next;
        queue.push(from);
      }
    }
  }
  return field;
};

export const nextStep = (
  grid: Grid,
  canStep: CanStep,
  field: Field,
  at: Cell,
  preference: number,
): Option.Option<Cell> => {
  const here = field[at] as number;
  // 到達不能なら here - 1 に一致する隣は無く、そのまま none になる
  const best = neighbors(grid, at).filter((n) => field[n] === here - 1 && canStep(at, n));
  return Option.fromUndefinedOr(best[preference % best.length]);
};
