// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import { advanceUntil } from "../domain/fixtures";
import { isUnlocked, newCampaign } from "../domain/campaign";
import { cellAt } from "../domain/grid";
import { apply, Command, Session, start } from "../domain/session";
import { fireworks, grid } from "./fireworks";
import { stages } from "./index";

const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));
const playOut = (session: Session): Session => {
  return advanceUntil(
    ok(session, Command.Open()),
    (s) => s._tag !== "Running",
    (s) => ok(s, Command.Tick()),
  );
};

const posts = [[12, 16], [23, 18], [39, 18], [39, 27], [12, 30], [32, 30]] as const;
const guarded = posts.reduce<Session>(
  (session, [x, y]) => ok(session, Command.Toggle({ piece: "guard", cell: cellAt(grid, x, y) })),
  start(fireworks),
);

/** 抽選の種を変えて遊び、クリアした回数を数える */
const clears = (session: Session, games: number): number => {
  if (session._tag !== "Planning") throw new Error("計画中ではない");
  return Array.from({ length: games }, (_, seed) =>
    playOut(Session.Planning({ stage: { ...session.stage, seed }, layout: session.layout })),
  ).filter((s) => s._tag === "Finished" && s.outcome._tag === "Clear").length;
};

describe("花火大会", () => {
  it("stage-campaign-first-is-fireworks: 最初から遊べるのは花火大会", () => {
    const campaign = newCampaign(stages.map((s) => s.id));
    expect(stages.filter((s) => isUnlocked(campaign, s.id)).map((s) => s.name)).toEqual(["花火大会"]);
  });

  it("stage-result-accident: 何も置かずに開場すると事故になる", () => {
    expect(playOut(start(fireworks))).toMatchObject({ outcome: { _tag: "Accident" } });
  });

  it("stage-result-clear: 要所に警備員を置けばクリアできる", () => {
    expect(playOut(guarded)).toMatchObject({ outcome: { _tag: "Clear" } });
  });

  it("stage-result-accident: 事故は確率なので、配置の良し悪しがクリア率の差になる", { timeout: 120_000 }, () => {
    expect(clears(start(fireworks), 20)).toBeLessThanOrEqual(4);
    expect(clears(guarded, 20)).toBeGreaterThanOrEqual(14);
  });
});
