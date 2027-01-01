/* 一人ひとりの行き先。催しの後も丘へ向かう人がいるので、帰りの中に逆向きの流れが混じる */
import type { Person } from "./crowd";
import type { Stage } from "./stage";

export type Destination = "viewing" | "exit";

export const destinationOf = (
  { dismissalTick, inboundUntil }: Pick<Stage, "dismissalTick" | "inboundUntil">,
  tick: number,
  { bound }: Pick<Person, "bound">,
): Destination => (tick < dismissalTick || (bound && tick < inboundUntil) ? "viewing" : "exit");

/** 観覧場所に着いた人は、向かう途中ではなくなる。催しの後なら引き返せるように来た道を忘れる */
export const settle = (person: Person, atViewing: boolean, dismissed: boolean): Person =>
  person.bound && atViewing ? { ...person, bound: false, came: dismissed ? null : person.came } : person;
