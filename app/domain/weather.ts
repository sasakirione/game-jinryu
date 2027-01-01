/* 天気と暑さ。舞台ごとに固定で、刻から路面と傘が決まる。係数はどれも仮値 */
import { drawAt } from "./hazard";

export type Sky = "clear" | "rain";

export interface Weather {
  /** 開場時の空 */
  readonly sky: Sky;
  /** 暑さ指数 (WBGT) の予報 */
  readonly wbgt: number;
  readonly frozen: boolean;
  /** 急な強い雨が降り始める刻。降らなければ null */
  readonly cloudburst: number | null;
}

export const fairWeather: Weather = { sky: "clear", wbgt: 20, frozen: false, cloudburst: null };

/** 暑さ指数の区分。注意、警戒、厳重警戒、危険 */
export type Heat = "caution" | "warning" | "severe" | "danger";

export const heatOf = (wbgt: number): Heat => {
  if (wbgt >= 31) return "danger";
  if (wbgt >= 28) return "severe";
  return wbgt >= 25 ? "warning" : "caution";
};

/** 厳重警戒を 1 とした、具合の悪くなりやすさ */
const HEAT_LOAD: Readonly<Record<Heat, number>> = { caution: 0, warning: 0.3, severe: 1, danger: 3 };

export const heatLoadOf = (heat: Heat): number => HEAT_LOAD[heat];

export type Surface = "dry" | "wet" | "frozen";

export interface Conditions {
  readonly surface: Surface;
  readonly umbrellas: boolean;
}

const isRaining = ({ sky, cloudburst }: Weather, tick: number): boolean =>
  sky === "rain" || (cloudburst !== null && tick >= cloudburst);

const surfaceOf = (frozen: boolean, raining: boolean): Surface => {
  if (frozen) return "frozen";
  return raining ? "wet" : "dry";
};

export const conditionsAt = (weather: Weather, tick: number): Conditions => {
  const raining = isRaining(weather, tick);
  return { surface: surfaceOf(weather.frozen, raining), umbrellas: raining };
};

/** 乾いた路面を 1000 とした歩く速さ。凍結は MIAO の 13.4% 減、濡れは 5% 減 (仮定) */
const FOOTING: Readonly<Record<Surface, number>> = { dry: 1000, wet: 950, frozen: 866 };
/** 転びやすさとして事故の確率に掛ける倍率 */
const SLIP: Readonly<Record<Surface, number>> = { dry: 1, wet: 1.5, frozen: 2 };

export const footingOf = (surface: Surface): number => FOOTING[surface];

/**
 * この刻に足が前に出るか。footing / 1000 の割合の刻だけ進む。
 * 速さを削ると、マスを渡りきるときの端数の切り捨てに埋もれて遅くならない。番号で刻をずらして足並みを散らす
 */
export const grips = (footing: number, tick: number, id: number): boolean =>
  Math.floor(((tick + id + 1) * footing) / 1000) > Math.floor(((tick + id) * footing) / 1000);
export const slipOf = (surface: Surface): number => SLIP[surface];

/** 花火大会のクリア率で合わせた仮値。1.25 以上だと警備員を置いても事故ばかりになる */
const UMBRELLA_FOOTPRINT = 1.15;
const UMBRELLA_SIGHT = 0.6;

/** 一人が取る場所の大きさ */
export const footprintOf = ({ umbrellas }: Conditions): number => (umbrellas ? UMBRELLA_FOOTPRINT : 1);

/** count 人がいる場所の混み方。自分以外の人が footprint 倍の場所を取る */
export const crowdingOf = (count: number, footprint: number): number =>
  Math.min(count, 1) + Math.max(0, count - 1) * footprint;

/** 混み方が capacity を超えずに入れる人数 */
export const roomFor = (capacity: number, footprint: number): number => 1 + Math.floor((capacity - 1) / footprint);

export const sightRadiusIn = (radius: number, { umbrellas }: Conditions): number =>
  umbrellas ? Math.ceil(radius * UMBRELLA_SIGHT) : radius;

/** 急な雨で帰り始める観客の割合 */
const FLEE_SHARE = 0.3;
/** 事故や体調の抽選と重ならないように、種をずらす */
const FLEE_SALT = 0x52a1;

/** 急な雨を受けて、催しの終わりを待たずに帰るか。番号ごとに一度で決まる */
export const fleesRain = ({ cloudburst }: Weather, seed: number, tick: number, id: number): boolean => {
  if (cloudburst === null || tick < cloudburst) return false;
  // Stryker disable next-line EqualityOperator: 等価。抽選は 2^-32 刻みで、割合ちょうどにはならない
  return drawAt(seed ^ FLEE_SALT, 0, id) < FLEE_SHARE;
};
