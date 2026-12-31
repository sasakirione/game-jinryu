// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result } from "effect";
import { advanceUntil } from "../domain/fixtures";
import { isUnlocked, newCampaign } from "../domain/campaign";
import { cellAt } from "../domain/grid";
import { apply, Command, type Session, start } from "../domain/session";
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

const mouths = [10, 13, 23, 26, 36, 39].map((x) => cellAt(grid, x, 17));

describe("花火大会", () => {
  it("stage-campaign-first-is-fireworks: 最初から遊べるのは花火大会", () => {
    const campaign = newCampaign(stages.map((s) => s.id));
    expect(stages.filter((s) => isUnlocked(campaign, s.id)).map((s) => s.name)).toEqual(["花火大会"]);
  });

  it("stage-result-accident: 何も置かずに開場すると事故になる", () => {
    expect(playOut(start(fireworks))).toMatchObject({ outcome: { _tag: "Accident" } });
  });

  it("stage-result-clear: 通りの入口に警備員を置けばクリアできる", () => {
    const planned = mouths.reduce<Session>(
      (session, cell) => ok(session, Command.Toggle({ piece: "guard", cell })),
      start(fireworks),
    );
    expect(playOut(planned)).toMatchObject({ outcome: { _tag: "Clear" } });
  });
});
