import type { Cell } from "./grid";
import type { Venue } from "./venue";

/** 数値はどれも仮値。specs/ の open_questions が決まったら見直す */
export interface Rules {
  /** 1 セルにこの人数以上いると危険 */
  readonly dangerDensity: number;
  /** 危険な密度がこの刻数続くと事故 */
  readonly accidentTicks: number;
  /** 観覧中にこれより混んだら空いた隣へ移る */
  readonly comfortDensity: number;
  /** この人数で歩みが最も遅くなる */
  readonly jamDensity: number;
  /** 出口が 1 刻に通せる人数 */
  readonly exitPerTick: number;
  /** 警備員の整理が届く歩数 */
  readonly guardRadius: number;
  /** 1 セルに詰め込める人数。満員のセルには踏み出せない */
  readonly capacity: number;
  /** 警備員の近くで整理される人数の上限 */
  readonly orderlyCapacity: number;
  /** 速さの採点で満点になる刻数 */
  readonly parTicks: number;
}

export interface Stage {
  readonly id: string;
  readonly name: string;
  readonly venue: Venue;
  /** 開場時点で花火を見ている人数 */
  readonly audience: number;
  /** 入口ごとに everyTicks 刻おきに 1 人、合計 total 人が来る */
  readonly arrivals: { readonly everyTicks: number; readonly total: number };
  readonly fireworksEndTick: number;
  readonly interventions: number;
  readonly limits: { readonly fences: number; readonly guards: number };
  readonly rules: Rules;
}

export interface Layout {
  readonly fences: ReadonlySet<Cell>;
  readonly guards: ReadonlyArray<Cell>;
}

export const emptyLayout: Layout = { fences: new Set(), guards: [] };
