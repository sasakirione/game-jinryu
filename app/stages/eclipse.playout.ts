import { cellAt } from "../domain/grid";
import { Command, Intervention, type Session, start } from "../domain/session";
import { eclipse, grid } from "./eclipse";
import { ok } from "./playout";

const posts = [
  [30, 11],
  [30, 17],
  [31, 21],
  [18, 11],
  [38, 12],
  [24, 11],
] as const;
export const guarded = posts.reduce<Session>(
  (session, [x, y]) => ok(session, Command.Toggle({ piece: "guard", cell: cellAt(grid, x, y) })),
  start(eclipse),
);

/** 行きの流れを断つ指令 */
export const orders = [Intervention.PauseEntry()];
