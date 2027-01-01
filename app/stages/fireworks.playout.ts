import { cellAt } from "../domain/grid";
import { Command, Intervention, type Session, start } from "../domain/session";
import { fireworks, grid } from "./fireworks";
import { ok } from "./playout";

/** 開場直後に入場を止める */
export const orders = [Intervention.PauseEntry()];

/** 警備員は要所と入口の内側に、照明は暗い脇の通りに、目隠しは入口の先の見晴らしに置く */
const posts = {
  guard: [
    [9, 17],
    [24, 17],
    [39, 18],
    [12, 30],
    [5, 19],
    [44, 19],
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
