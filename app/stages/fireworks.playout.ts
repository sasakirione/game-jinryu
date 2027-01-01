import { cellAt } from "../domain/grid";
import { Command, type Session, start } from "../domain/session";
import { fireworks, grid } from "./fireworks";
import { ok } from "./playout";

/** 警備員は要所に、照明は暗い脇の通りに、目隠しは入口の先の見晴らしに置く */
const posts = {
  guard: [
    [12, 16],
    [23, 22],
    [39, 18],
    [39, 27],
    [12, 30],
    [32, 30],
  ],
  lamp: [
    [10, 24],
    [39, 24],
    [24, 18],
    [12, 18],
    [37, 18],
    [25, 31],
  ],
  screen: [
    [4, 17],
    [45, 17],
  ],
} as const;
export const guarded = (["guard", "lamp", "screen"] as const).reduce<Session>(
  (planning, piece) =>
    posts[piece].reduce(
      (session, [x, y]) => ok(session, Command.Toggle({ piece, cell: cellAt(grid, x, y) })),
      planning,
    ),
  start(fireworks),
);
