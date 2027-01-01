import type { Illness } from "./ailment";
import type { Fences } from "./fence";
import type { OneWays } from "./flow";
import type { Cell } from "./grid";
import type { Hazard } from "./hazard";
import type { Meter } from "./metering";
import type { Thresholds, Wave } from "./phase";
import type { Mix } from "./profile";
import type { Venue } from "./venue";
import type { Visibility } from "./visibility";
import type { Weather } from "./weather";

/** 数値はどれも仮値。specs/ の open_questions が決まったら見直す */
export interface Rules {
  readonly hazard: Hazard;
  /** 観覧中にこれより混んだら空いた隣へ移る */
  readonly comfortDensity: number;
  /** 来場者が混雑を見通せる距離 (セル) */
  readonly sightRadius: number;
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
  /** 入場を制限したときに、待たせる基準 */
  readonly meter: Meter;
  /** 暑さで具合が悪くなる起きやすさ */
  readonly illness: Illness;
  readonly surge: Surge;
}

/** 混み方の相を分ける値 */
export const thresholdsOf = ({ hazard, surge }: Rules): Thresholds => ({
  onsetDensity: hazard.onsetDensity,
  turbulence: surge.turbulence,
});

/** 高密度の前兆 (specs/crowd-danger.yaml) */
export interface Surge {
  /** 事故が起こりうる密度の場所を通る、止まっては進む波 */
  readonly wave: Wave;
  /** 密度 × 速度の分散がこの値に達すると乱流 */
  readonly turbulence: number;
  /** この人数の場所にいる人は、苦しくなって周りを押す */
  readonly pushDensity: number;
  /** 押し込まれた 1 セルに入れる人数の上限 */
  readonly crushCapacity: number;
  /** 乱流の中で、立っている人が 1 刻に押し流される確率 */
  readonly shoveChance: number;
}

export interface Stage {
  readonly id: string;
  readonly name: string;
  /** 事故の抽選の種。同じ舞台で同じ操作なら同じ結果になる */
  readonly seed: number;
  /** 来場者の混ざり方 */
  readonly mix: Mix;
  readonly venue: Venue;
  /** 開場時点で観覧場所にいる人数 */
  readonly audience: number;
  /** 入口ごとに everyTicks 刻おきに 1 人、合計 total 人が来る */
  readonly arrivals: { readonly everyTicks: number; readonly total: number };
  /** 催しが終わり、観客が一斉に帰り始める刻。それまで出口は使われない */
  readonly dismissalTick: number;
  /** 催しの後も、向かう途中の人が観覧場所を目指し続ける期限。dismissalTick 以下なら全員がすぐ帰る */
  readonly inboundUntil: number;
  readonly interventions: number;
  readonly limits: {
    readonly fences: number;
    readonly guards: number;
    readonly lamps: number;
    readonly screens: number;
  };
  readonly rules: Rules;
  /** 舞台ごとに固定の天気。開場前に予報として分かる */
  readonly weather: Weather;
  /** 明るさと見通し */
  readonly visibility: Visibility;
}

export interface Layout {
  readonly fences: Fences;
  readonly guards: ReadonlyArray<Cell>;
  readonly oneWays: OneWays;
  /** 入場を制限しているか */
  readonly metered: boolean;
  readonly lamps: ReadonlyArray<Cell>;
  readonly screens: ReadonlyArray<Cell>;
}

export const emptyLayout: Layout = {
  fences: new Map(),
  guards: [],
  oneWays: new Map(),
  metered: false,
  lamps: [],
  screens: [],
};
