import { drawAt } from "./hazard";

/** 1 刻を 0.25 秒とした希望速度。平均 1.3 m/s、標準偏差 0.2 の正規分布を 10 等分した代表値 */
const PACES = [24, 27, 29, 31, 32, 33, 34, 36, 38, 41] as const;

/** 種と番号で決まる希望速度。刻 0 の抽選は事故の判定 (刻 1 以降) と重ならない */
export const paceOf = (seed: number, id: number): number =>
  PACES[Math.floor(drawAt(seed, 0, id) * PACES.length)] as number;

/** Weidmann の基本図 (Kladek 型) の定数 */
const GAMMA = 1.913;
const MAX_DENSITY = 5.4;
/** 混みきっても流れは止まらない (HELBING07)。割合は仮定 */
const MIN_RATIO = 0.1;

/** 同じ約 1 ㎡ にいる他人の数に対して、自由に歩くときの何割で進めるか */
export const speedRatio = (others: number): number =>
  // Stryker disable next-line ConditionalExpression,EqualityOperator: 等価。0 人では式の値も 1
  others <= 0 ? 1 : Math.max(MIN_RATIO, 1 - Math.exp(-GAMMA * (1 / others - 1 / MAX_DENSITY)));

/** 1 刻に進む量。density は自分を含むそのセルの人数。歩みの量は整数で数える */
export const speedAt = (pace: number, density: number): number =>
  Math.max(Math.ceil(pace * MIN_RATIO), Math.floor(pace * speedRatio(density - 1)));

/** 混雑のせいで、1 セル渡るのに余計にかかる歩数 */
export const delayOf = (others: number): number => 1 / speedRatio(others) - 1;
