// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { isUnlocked, newCampaign } from "../domain/campaign";
import { start } from "../domain/session";
import { fireworks } from "./fireworks";
import { guarded, orders } from "./fireworks.playout";
import { catalog } from "./index";
import { playOut } from "./playout";

describe("花火大会", () => {
  it("stage-campaign-first-is-fireworks: 最初から遊べるのは花火大会", () => {
    const stages = catalog.map(({ stage }) => stage);
    const campaign = newCampaign(stages.map((s) => s.id));
    expect(stages.filter((s) => isUnlocked(campaign, s.id)).map((s) => s.name)).toEqual(["花火大会"]);
  });

  it("stage-result-accident: 何も置かずに開場すると事故になる", { timeout: 30_000 }, () => {
    expect(playOut(start(fireworks))).toMatchObject({ outcome: { _tag: "Accident" } });
  });

  it("stage-result-clear: 入場を止めて要所に警備員、照明、目隠しを置けばクリアできる", { timeout: 300_000 }, () => {
    expect(playOut(guarded, orders)).toMatchObject({ outcome: { _tag: "Clear" } });
  });
});
