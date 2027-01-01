import type { Condition } from "./condition";
import type { Cell } from "./grid";
import type { Profile } from "./profile";

/** 1 セルを渡りきる歩みの量。整数で数えて再現性を保つ */
export const CELL_UNITS = 100;

export interface Person {
  readonly id: number;
  readonly at: Cell;
  /** 踏み出した先。踏み出した時点で、そのセルには入ったものとみなす */
  readonly toward: Cell | null;
  readonly progress: number;
  /** 空いた道で 1 刻に進む量 */
  readonly pace: number;
  /** 直前にいたセル */
  readonly came: Cell | null;
  /** 入口から来て、まだ観覧場所に着いていない */
  readonly bound: boolean;
  readonly profile: Profile;
  readonly condition: Condition;
}

/** その人が場所を占めているセル。踏み出した時点で移ったとみなす */
export const occupiedBy = (person: Person): Cell => person.toward ?? person.at;

export const densityOf = (people: ReadonlyArray<Person>): ReadonlyMap<Cell, number> =>
  people.reduce(
    (density, p) => density.set(occupiedBy(p), (density.get(occupiedBy(p)) ?? 0) + 1),
    new Map<Cell, number>(),
  );
