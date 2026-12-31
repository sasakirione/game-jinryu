import { type Cell, type Grid, neighbors } from "./grid";
import { type CanStep, type Field, UNREACHABLE } from "./navigation";
import { delayOf } from "./pedestrian";

/** 一人の来場者が、次の一歩を決めるために知っていること */
export interface Surroundings {
  readonly grid: Grid;
  readonly canStep: CanStep;
  /** 目的地までの歩数。混雑は含まない (土地の知識) */
  readonly field: Field;
  readonly sees: (cell: Cell) => boolean;
  /** そのセルにいる、自分以外の人数 */
  readonly crowd: (cell: Cell) => number;
  readonly full: (cell: Cell) => boolean;
  /** 混雑を先読みする歩数 */
  readonly horizon: number;
  /** 同じくらい良い道を選び分ける番号 */
  readonly preference: number;
  /** 直前にいたセル */
  readonly came: Cell | null;
}

interface Choice {
  readonly cell: Cell;
  readonly cost: number;
}

/**
 * from に踏み出した場合の、見えている混雑を足した目的地までの歩数。
 * 先は目的地に近づく道だけを調べる。見えないセルは空いているとみなす。メモは外に漏れない
 */
const estimator = (around: Surroundings) => {
  const { grid, canStep, field, sees, crowd, horizon } = around;
  return (from: Cell): number => {
    const memo = new Map<Cell, number>();
    /** cell から先の、いちばんすいた道の遅れ */
    const restFrom = (cell: Cell, depth: number): number => {
      const nearer = (field[cell] as number) - 1;
      const least = neighbors(grid, cell).reduce(
        (best, n) => (field[n] === nearer && canStep(cell, n) ? Math.min(best, delayFrom(n, depth - 1)) : best),
        Number.POSITIVE_INFINITY,
      );
      // 先が無ければ遅れは足さない
      return least === Number.POSITIVE_INFINITY ? 0 : least;
    };
    const delayFrom = (cell: Cell, depth: number): number => {
      const known = memo.get(cell);
      // Stryker disable next-line ConditionalExpression: 等価。メモは速さのためだけ
      if (known !== undefined) return known;
      const own = sees(cell) ? delayOf(crowd(cell)) : 0;
      const total = own + (depth === 0 ? 0 : restFrom(cell, depth));
      // Stryker disable next-line CallExpression: 等価。メモは速さのためだけ
      memo.set(cell, total);
      return total;
    };
    return (field[from] as number) + delayFrom(from, horizon);
  };
};

/**
 * 見える範囲で、目的地へいちばん早く着けそうな隣を選ぶ (MOUSSAID11)。
 * 遠ざからない前進を基本にして、横や後ろは前進より得なときだけ選ぶ
 */
export const chooseStep = (around: Surroundings, at: Cell): Cell | null => {
  const { grid, canStep, field, crowd, full, preference, came } = around;
  const here = field[at] as number;
  if (here === UNREACHABLE) return null;
  const estimate = estimator(around);
  const options: ReadonlyArray<Choice> = neighbors(grid, at)
    .filter((n) => canStep(at, n) && (here !== 0 || field[n] === 0))
    .map((cell) => ({ cell, cost: estimate(cell) }));
  const isForward = (o: Choice) => (field[o.cell] as number) < here;
  // 目的地にいるときは、とどまることが基準になる
  const bar = here === 0 ? delayOf(crowd(at)) : Math.min(...options.filter(isForward).map((o) => o.cost));
  const open = options.filter((o) => (isForward(o) || (o.cell !== came && o.cost < bar)) && !full(o.cell));
  const least = Math.min(...open.map((o) => o.cost));
  const best = open.filter((o) => o.cost === least);
  return best[preference % best.length]?.cell ?? null;
};
