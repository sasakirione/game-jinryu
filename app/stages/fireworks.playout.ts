// 通しプレイのテストが共有する道具。クリア率はファイルを分けて並列に回す
import { Result } from "effect";
import { advanceUntil } from "../domain/fixtures";
import { cellAt } from "../domain/grid";
import { apply, Command, Session, start } from "../domain/session";
import { fireworks, grid } from "./fireworks";

export const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));
export const playOut = (session: Session): Session =>
  advanceUntil(
    ok(session, Command.Open()),
    (s) => s._tag !== "Running",
    (s) => ok(s, Command.Tick()),
  );

const posts = [
  [12, 16],
  [23, 22],
  [39, 18],
  [39, 27],
  [12, 30],
  [32, 30],
] as const;
export const guarded = posts.reduce<Session>(
  (session, [x, y]) => ok(session, Command.Toggle({ piece: "guard", cell: cellAt(grid, x, y) })),
  start(fireworks),
);

/** 抽選の種を変えて遊び、クリアした回数を数える */
export const clears = (session: Session, games: number): number => {
  if (session._tag !== "Planning") throw new Error("計画中ではない");
  return Array.from({ length: games }, (_, seed) =>
    playOut(Session.Planning({ stage: { ...session.stage, seed }, layout: session.layout })),
  ).filter((s) => s._tag === "Finished" && s.outcome._tag === "Clear").length;
};
