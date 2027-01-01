// 通しプレイのテストが共有する道具。クリア率はファイルを分けて並列に回す
import { Result } from "effect";
import { advanceUntil } from "../domain/fixtures";
import { apply, Command, type Intervention, Session } from "../domain/session";

export const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));

/** 開場して、直後に指令を出し、決着まで進める */
export const playOut = (session: Session, orders: ReadonlyArray<Intervention> = []): Session =>
  advanceUntil(
    orders.reduce((s, intervention) => ok(s, Command.Intervene({ intervention })), ok(session, Command.Open())),
    (s) => s._tag !== "Running",
    (s) => ok(s, Command.Tick()),
    3000,
  );

/** 抽選の種を変えて遊び、クリアした回数を数える */
export const clears = (session: Session, games: number, orders: ReadonlyArray<Intervention> = []): number => {
  if (session._tag !== "Planning") throw new Error("計画中ではない");
  return Array.from({ length: games }, (_, seed) =>
    playOut(Session.Planning({ stage: { ...session.stage, seed }, layout: session.layout }), orders),
  ).filter((s) => s._tag === "Finished" && s.outcome._tag === "Clear").length;
};
