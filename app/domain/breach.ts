/* 通行規制を越える行動 (HSE 54, AKASHI)。整理の届く所に警備員がいれば誰も越えない */
import type { Person } from "./crowd";
import { type Cell, distanceBetween, type Grid } from "./grid";

/** 越えた人が目に入り、後に続く距離 (歩数) */
export const IMITATION_REACH = 3;

export interface Temptation {
  /** 規制のせいで遠回りになる、通路の近くにいる */
  readonly heldUp: boolean;
  readonly guarded: boolean;
  /** 今いる場所が、快適な人数を超えて混んでいる */
  readonly crowded: boolean;
  /** すでに規制を越えている人がいる場所 */
  readonly breachers: ReadonlyArray<Cell>;
}

/** 混んで待たされると自分から越える人と、越えた人を見て続く人がいる */
export const startsBreaching = (
  grid: Grid,
  { heldUp, guarded, crowded, breachers }: Temptation,
  { profile }: Person,
  at: Cell,
): boolean =>
  heldUp &&
  !guarded &&
  ((profile.defiant && crowded) ||
    (profile.follower && breachers.some((cell) => distanceBetween(grid, at, cell) <= IMITATION_REACH)));

/** 混みきってから規制された人は、押し通ろうとする */
export const pushesThrough = (
  { heldUp, guarded, crowded }: Omit<Temptation, "breachers">,
  { profile }: Person,
): boolean => heldUp && !guarded && crowded && profile.pushy;
