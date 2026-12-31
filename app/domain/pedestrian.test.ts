// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { delayOf, paceOf, speedAt, speedRatio } from "./pedestrian";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

describe("pedestrian", () => {
  it("pedestrian-behavior-own-pace: 希望速度は平均 1.3 m/s、標準偏差 0.2 で散らばる", () => {
    const paces = Array.from({ length: 10_000 }, (_, id) => paceOf(1, id));
    const mean = paces.reduce((a, b) => a + b, 0) / paces.length;
    const sd = Math.sqrt(paces.reduce((a, b) => a + (b - mean) ** 2, 0) / paces.length);
    // 1 刻 0.25 秒なので、1 m/s は 1 刻に 25
    expect(mean / 25).toBeCloseTo(1.3, 1);
    expect(sd / 25).toBeCloseTo(0.2, 1);
    expect([...new Set(paces)].sort((a, b) => a - b)).toEqual([24, 27, 29, 31, 32, 33, 34, 36, 38, 41]);
  });

  it.prop(
    "pedestrian-behavior-reproducible: 同じ種と番号なら同じ速さ",
    { seed: int(0, 1000), id: int(0, 1000) },
    ({ seed, id }) => {
      expect(paceOf(seed, id)).toBe(paceOf(seed, id));
    },
  );

  it("pedestrian-behavior-own-pace: 種が違えば割り当てが変わる", () => {
    const of = (seed: number) => Array.from({ length: 20 }, (_, id) => paceOf(seed, id));
    expect(of(1)).not.toEqual(of(2));
  });

  it("pedestrian-behavior-density-bands: Weidmann の基本図に沿う", () => {
    expect(speedRatio(0)).toBe(1);
    expect(speedRatio(1)).toBeCloseTo(0.79, 2);
    expect(speedRatio(2)).toBeCloseTo(0.452, 3);
    expect(speedRatio(3)).toBeCloseTo(0.247, 3);
    expect(speedRatio(4)).toBeCloseTo(0.117, 3);
    expect(speedRatio(5)).toBe(0.1);
    expect(speedRatio(100)).toBe(0.1);
  });

  it.prop(
    "pedestrian-behavior-density-bands: 混むほど速くはならず、止まりもしない",
    { pace: int(1, 100), a: int(0, 30), b: int(0, 30) },
    ({ pace, a, b }) => {
      const [low, high] = a <= b ? [a, b] : [b, a];
      expect(speedAt(pace, high)).toBeLessThanOrEqual(speedAt(pace, low));
      expect(speedAt(pace, high)).toBeGreaterThan(0);
      expect(speedAt(pace, low)).toBeLessThanOrEqual(pace);
      expect(Number.isInteger(speedAt(pace, high))).toBe(true);
    },
  );

  it("pedestrian-behavior-density-bands: 一人なら自分の速さ、身動きが取れなければ 1 割", () => {
    expect(speedAt(80, 0)).toBe(80);
    expect(speedAt(80, 1)).toBe(80);
    expect(speedAt(80, 3)).toBe(36);
    expect(speedAt(80, 100)).toBe(8);
    expect(speedAt(75, 100)).toBe(8);
  });

  it.prop("遅れは、速さが落ちた分だけ余計にかかる歩数", { others: int(0, 30) }, ({ others }) => {
    expect((1 + delayOf(others)) * speedRatio(others)).toBeCloseTo(1, 10);
  });
});
