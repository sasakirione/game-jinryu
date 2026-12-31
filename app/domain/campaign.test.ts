// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { isUnlocked, newCampaign, recordClear } from "./campaign";

const order = ["fireworks", "second", "third"];

describe("campaign", () => {
  it("stage-campaign-first-is-fireworks: 何もクリアしていなければ最初の舞台だけ遊べる", () => {
    const campaign = newCampaign(order);
    expect(order.filter((id) => isUnlocked(campaign, id))).toEqual(["fireworks"]);
  });

  it("stage-campaign-unlock-next: クリアすると次の舞台が遊べる", () => {
    const campaign = recordClear(newCampaign(order), "fireworks");
    expect(order.filter((id) => isUnlocked(campaign, id))).toEqual(["fireworks", "second"]);
  });

  it("stage-campaign-failure-keeps-locked: クリアを記録しなければ次は閉じたまま", () => {
    const campaign = newCampaign(order);
    expect(isUnlocked(campaign, "fireworks")).toBe(true);
    expect(isUnlocked(campaign, "second")).toBe(false);
    expect(isUnlocked(campaign, "unknown")).toBe(false);
  });

  it.prop(
    "クリアを重ねても遊べる舞台は減らない",
    { cleared: Schema.Array(Schema.Literals(["fireworks", "second", "third"])) },
    ({ cleared }) => {
      cleared.reduce((before, id) => {
        const after = recordClear(before, id);
        for (const stage of order) if (isUnlocked(before, stage)) expect(isUnlocked(after, stage)).toBe(true);
        return after;
      }, newCampaign(order));
    },
  );
});
