// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { bestOf, type Campaign, newCampaign, recordClear } from "../domain/campaign";
import { restore, save } from "./progress";

const order = ["a", "b", "c"];
const empty = newCampaign(order);

const Clears = Schema.Array(
  Schema.Struct({ id: Schema.String, score: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })) }),
);
const campaignOf = (clears: typeof Clears.Type): Campaign =>
  clears.reduce((c, { id, score }) => recordClear(c, id, score), empty);

describe("progress", () => {
  it.prop("stage-select-saved: 保存した記録を読むと元に戻る", { clears: Clears }, ({ clears }) => {
    const campaign = campaignOf(clears);
    const restored = restore(empty, Option.getOrNull(save(null, campaign)));
    expect(restored.best).toEqual(campaign.best);
    expect(restored.order).toBe(order);
  });

  it("stage-select-saved: 記録がなければ何も書かない", () => {
    expect(save(null, empty)).toEqual(Option.none());
    expect(save("壊れた", empty)).toEqual(Option.none());
  });

  it.prop(
    "stage-select-best-score: 前の保存と合わせても、どの舞台の最高点も下がらない",
    { before: Clears, after: Clears },
    ({ before, after }) => {
      const saved = Option.getOrNull(save(null, campaignOf(before)));
      const merged = restore(empty, Option.getOrNull(save(saved, campaignOf(after))) ?? saved);
      expect(merged.best).toEqual(campaignOf([...before, ...after]).best);
    },
  );

  it.prop("stage-select-broken-save: どんな文字列を読んでも落ちない", { text: Schema.String }, ({ text }) => {
    expect(() => restore(empty, text)).not.toThrow();
  });

  it.each([
    null,
    "",
    "{",
    "null",
    "[]",
    '{"a":10}',
    '{"version":2,"best":[["a",10]]}',
    '{"version":1,"best":[["a","10"]]}',
    '{"version":1,"best":[["a",null]]}',
    '{"version":1,"best":[["a",10.5]]}',
    '{"version":1,"best":[["a",101]]}',
    '{"version":1,"best":[["a",-1]]}',
  ])("stage-select-broken-save: 形の違う記録 %s は無いものとする", (text) => {
    expect(restore(empty, text)).toEqual(empty);
  });

  it("stage-select-saved: 保存の形は版つきで、読むと最高点が戻る", () => {
    expect(bestOf(restore(empty, '{"version":1,"best":[["a",0],["b",100]]}'), "b")).toEqual(Option.some(100));
    expect(Option.getOrNull(save(null, recordClear(empty, "a", 55)))).toBe('{"version":1,"best":[["a",55]]}');
  });
});
