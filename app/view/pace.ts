/* 実行フェーズの時間の速さ。速さが変えるのは刻を進める間隔だけで、1 刻の中身は変わらない */
import { Option } from "effect";

/** 遅い順 */
export const PACES = ["paused", "normal", "double", "quadruple"] as const;
export type Pace = (typeof PACES)[number];

/** 等速で 1 刻にかける時間 (ミリ秒) */
export const TICK_MS = 100;

const paces: Readonly<Record<Pace, { readonly label: string; readonly factor: number }>> = {
  paused: { label: "一時停止", factor: 0 },
  normal: { label: "等速", factor: 1 },
  double: { label: "2倍速", factor: 2 },
  quadruple: { label: "4倍速", factor: 4 },
};

export const paceLabel = (pace: Pace): string => paces[pace].label;

/** 刻を進める間隔 (ミリ秒)。時間が止まっていれば none */
export const intervalOf = (pace: Pace): Option.Option<number> =>
  Option.liftPredicate(paces[pace].factor, (factor) => factor > 0).pipe(Option.map((factor) => TICK_MS / factor));
