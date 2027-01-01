/* 一人ひとりの行き先。催しの後も丘へ向かう人がいるので、帰りの中に逆向きの流れが混じる */
import type { Person } from "./crowd";
import type { Stage } from "./stage";
import { fleesRain } from "./weather";

export type Destination = "viewing" | "exit";

export const destinationOf = (
  { dismissalTick, inboundUntil }: Pick<Stage, "dismissalTick" | "inboundUntil">,
  tick: number,
  { bound }: Pick<Person, "bound">,
): Destination => (tick < dismissalTick || (bound && tick < inboundUntil) ? "viewing" : "exit");

/** 急な雨も考えた行き先。観覧中の人の一部は、催しの終わりを待たない。向かう途中の人は着いてから決める */
export const headingOf = (
  stage: Pick<Stage, "dismissalTick" | "inboundUntil" | "seed" | "weather">,
  tick: number,
  person: Pick<Person, "id" | "bound">,
): Destination =>
  !person.bound && fleesRain(stage.weather, stage.seed, tick, person.id) ? "exit" : destinationOf(stage, tick, person);

/** 観覧場所に着いた人は、向かう途中ではなくなる。催しの後なら引き返せるように来た道を忘れる */
export const settle = (person: Person, atViewing: boolean, dismissed: boolean): Person =>
  person.bound && atViewing ? { ...person, bound: false, came: dismissed ? null : person.came } : person;
