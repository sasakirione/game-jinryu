// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { endure, fresh, isUnwell, UNWELL } from "./condition";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const lasting = (ticks: number, frail: boolean, crowded: boolean, from = fresh) =>
  Array.from({ length: ticks }).reduce<typeof fresh>((c) => endure(c, frail, crowded), from);

describe("condition", () => {
  it("pedestrian-behavior-vulnerable: 混雑が続くと具合が悪くなり、子どもと高齢者は半分の時間でそうなる", () => {
    expect(isUnwell(lasting(UNWELL - 1, false, true))).toBe(false);
    expect(isUnwell(lasting(UNWELL, false, true))).toBe(true);
    expect(isUnwell(lasting(UNWELL / 2 - 1, true, true))).toBe(false);
    expect(isUnwell(lasting(UNWELL / 2, true, true))).toBe(true);
  });

  it("すいた場所にいれば回復する", () => {
    expect(lasting(1, false, false, lasting(UNWELL, false, true)).distress).toBe(UNWELL - 1);
    expect(lasting(UNWELL * 4, false, false, lasting(UNWELL, false, true)).distress).toBe(0);
  });

  it("具合の悪さは頭打ちになる", () => {
    expect(lasting(UNWELL * 5, true, true).distress).toBe(UNWELL * 2);
  });

  it.prop(
    "具合の悪さは 0 以上で頭打ち以下、混んでいれば減らない",
    { distress: int(0, UNWELL * 2), frail: Schema.Boolean, crowded: Schema.Boolean },
    ({ distress, frail, crowded }) => {
      const next = endure({ ...fresh, distress }, frail, crowded).distress;
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(UNWELL * 2);
      if (crowded) expect(next).toBeGreaterThanOrEqual(distress);
      else expect(next).toBeLessThanOrEqual(distress);
    },
  );

  it.prop("pedestrian-behavior-cooperate: 転んだ人は時間がたてば起き上がる", { down: int(0, 50) }, ({ down }) => {
    expect(endure({ ...fresh, down }, false, false).down).toBe(Math.max(0, down - 1));
  });
});

describe("condition: はじめの状態", () => {
  it("誰も具合が悪くなく、何も覚えていない", () => {
    expect(fresh).toEqual({
      distress: 0,
      down: 0,
      waited: 0,
      breaching: false,
      habit: null,
      guided: null,
      cleared: false,
    });
  });
});
