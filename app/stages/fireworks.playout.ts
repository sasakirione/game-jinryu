import { cellAt } from "../domain/grid";
import { Command, type Session, start } from "../domain/session";
import { fireworks, grid } from "./fireworks";
import { ok } from "./playout";

const posts = [
  [9, 17],
  [24, 17],
  [39, 18],
  [24, 29],
  [12, 30],
  [32, 30],
] as const;
export const guarded = posts.reduce<Session>(
  (session, [x, y]) => ok(session, Command.Toggle({ piece: "guard", cell: cellAt(grid, x, y) })),
  start(fireworks),
);
