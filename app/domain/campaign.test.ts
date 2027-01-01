// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { bestOf, isUnlocked, newCampaign, recordClear } from "./campaign";

const order = ["fireworks", "second", "third"];

describe("campaign", () => {
  it("stage-campaign-first-is-fireworks: 何もクリアしていなければ最初の舞台だけ遊べる", () => {
    const campaign = newCampaign(order);
    expect(order.filter((id) => isUnlocked(campaign, id))).toEqual(["fireworks"]);
  });

  it("stage-campaign-unlock-next: クリアすると次の舞台が遊べる", () => {
    const campaign = recordClear(newCampaign(order), "fireworks", 70);
    expect(order.filter((id) => isUnlocked(campaign, id))).toEqual(["fireworks", "second"]);
  });

  it("stage-campaign-failure-keeps-locked: クリアを記録しなければ次は閉じたまま", () => {
    const campaign = newCampaign(order);
    expect(isUnlocked(campaign, "fireworks")).toBe(true);
    expect(isUnlocked(campaign, "second")).toBe(false);
    expect(isUnlocked(campaign, "unknown")).toBe(false);
  });

  const Clears = Schema.Array(
    Schema.Struct({
      id: Schema.Literals(["fireworks", "second", "third"]),
      score: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
    }),
  );

  it("stage-select-cleared: クリアしていない舞台には最高点がない", () => {
    expect(bestOf(newCampaign(order), "fireworks")).toEqual(Option.none());
    expect(bestOf(recordClear(newCampaign(order), "fireworks", 0), "fireworks")).toEqual(Option.some(0));
  });

  it.prop("stage-select-best-score: 最高点はクリアした点の最大になる", { clears: Clears }, ({ clears }) => {
    const campaign = clears.reduce((c, { id, score }) => recordClear(c, id, score), newCampaign(order));
    for (const stage of order) {
      const scores = clears.filter((c) => c.id === stage).map((c) => c.score);
      expect(bestOf(campaign, stage)).toEqual(scores.length === 0 ? Option.none() : Option.some(Math.max(...scores)));
    }
  });

  it.prop("クリアを重ねても遊べる舞台は減らない", { clears: Clears }, ({ clears }) => {
    clears.reduce((before, { id, score }) => {
      const after = recordClear(before, id, score);
      for (const stage of order) if (isUnlocked(before, stage)) expect(isUnlocked(after, stage)).toBe(true);
      return after;
    }, newCampaign(order));
  });
});
