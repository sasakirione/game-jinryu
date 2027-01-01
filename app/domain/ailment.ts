/* 暑さで具合が悪くなる人。具合の悪い人は立ち止まり、周りがすくと回復する */
import { densityOf, occupiedBy, type Person } from "./crowd";
import { type Cell, neighbors } from "./grid";
import { drawAt } from "./hazard";
import type { Stage } from "./stage";
import { conditionsAt, crowdingOf, footprintOf, type Heat, heatLoadOf, heatOf } from "./weather";

export interface Illness {
  /** 厳重警戒の日に一人でいる人が、1 刻に具合が悪くなる確率 */
  readonly ratePerTick: number;
  /** 周りがすいた状態がこの刻数続くと回復する */
  readonly recoveryTicks: number;
}

/** 具合の悪い人の番号と、周りがすいた状態が続いている刻数 */
export type Ailing = ReadonlyMap<number, number>;

/** 事故の抽選と重ならないように、種をずらす */
const ILLNESS_SALT = 0x11e55;

export const strikes = ({ ratePerTick }: Illness, heat: Heat, crowding: number, draw: number): boolean =>
  draw < ratePerTick * heatLoadOf(heat) * crowding ** 2;

/** tick の刻の動きを終えた people のうち、具合の悪い人 */
export const ailingAfter = (stage: Stage, tick: number, people: ReadonlyArray<Person>, ailing: Ailing): Ailing => {
  const { seed, venue, rules, weather } = stage;
  const footprint = footprintOf(conditionsAt(weather, tick));
  const density = densityOf(people);
  // 座り込んだ人どうしで回復を妨げ合わないように、周りの混み方は歩ける人で数える
  const healthy = densityOf(people.filter((p) => !ailing.has(p.id)));
  const isCalm = (cell: Cell) =>
    [cell, ...neighbors(venue.grid, cell)].every(
      (c) => crowdingOf(healthy.get(c) ?? 0, footprint) <= rules.comfortDensity,
    );
  return new Map(
    people.flatMap((p): ReadonlyArray<readonly [number, number]> => {
      const cell = occupiedBy(p);
      const calm = ailing.get(p.id);
      if (calm !== undefined) {
        const next = isCalm(cell) ? calm + 1 : 0;
        return next >= rules.illness.recoveryTicks ? [] : [[p.id, next]];
      }
      const crowding = crowdingOf(density.get(cell) as number, footprint);
      return strikes(rules.illness, heatOf(weather.wbgt), crowding, drawAt(seed ^ ILLNESS_SALT, tick, p.id))
        ? [[p.id, 0]]
        : [];
    }),
  );
};
