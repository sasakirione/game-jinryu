/* 連れ (MOUSSAID10) と、はぐれた連れを出口の近くで待つ行動 (HSE 44) */
import { occupiedBy, type Person } from "./crowd";
import type { Cell } from "./grid";
import type { Field } from "./navigation";

/** これより多く後ろにいる連れを、遅れているとみなす歩数 */
export const SLACK = 2;
/** はぐれた連れを待ち始める、出口までの歩数 */
export const NEAR_EXIT = 4;
/** 待てる刻数の合計。1 分 (仮定) */
export const PATIENCE = 240;

/** 同じ組の人をまとめる。一人で来た人は含めない */
export const partiesOf = (people: ReadonlyArray<Person>): ReadonlyMap<number, ReadonlyArray<Person>> =>
  people
    .filter((p) => p.profile.partySize > 1)
    .reduce((parties, p) => {
      parties.set(p.profile.party, [...(parties.get(p.profile.party) ?? []), p]);
      return parties;
    }, new Map<number, ReadonlyArray<Person>>());

export interface Outlook {
  /** 目的地までの歩数 */
  readonly field: Field;
  readonly sees: (cell: Cell) => boolean;
  readonly goingHome: boolean;
}

/** 見える連れが遅れていれば待つ。見えない連れは、帰り道の出口の近くで待つ */
export const waitsForParty = (
  { field, sees, goingHome }: Outlook,
  me: Person,
  mates: ReadonlyArray<Person>,
): boolean => {
  if (me.condition.waited >= PATIENCE) return false;
  const here = field[occupiedBy(me)] as number;
  const byExit = goingHome && here <= NEAR_EXIT;
  return mates.some((mate) => {
    const cell = occupiedBy(mate);
    return (field[cell] as number) - here > SLACK && (byExit || sees(cell));
  });
};
