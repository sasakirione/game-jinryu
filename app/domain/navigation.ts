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
