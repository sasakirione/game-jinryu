/* 詰まった群衆の中で、本人の意思どおりに動けなくなる仕組み */
import { drawAt } from "./hazard";
import type { Rules } from "./stage";

/** 今いる場所の人数が here の人が、踏み込める先の人数の上限。整理が届く所では押し込めない */
export const limitInto = ({ capacity, orderlyCapacity, surge }: Rules, here: number, guarded: boolean): number => {
  if (guarded) return orderlyCapacity;
  return here >= surge.pushDensity ? surge.crushCapacity : capacity;
};

export interface Shove {
  readonly seed: number;
  readonly tick: number;
  readonly id: number;
  /** 1 刻に押し流される確率 */
  readonly chance: number;
}

/** 事故の抽選と重ならないように、種をずらす */
export const CHANCE_SALT = 0x51ed270b;
const WAY_SALT = 0x2c9277b5;

/** 乱流の中の人が押し流される先。動かないときは null */
export const shoveOf = <A>({ seed, tick, id, chance }: Shove, options: ReadonlyArray<A>): A | null => {
  if (drawAt(seed ^ CHANCE_SALT, tick, id) >= chance) return null;
  return options[Math.floor(drawAt(seed ^ WAY_SALT, tick, id) * options.length)] ?? null;
};
