// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Cell } from "./grid";
import { isCrowdedAhead } from "./metering";
import { distanceField } from "./navigation";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/* 0 1 2 3 4 5 の一本道。目的地は 5 */
const grid = { width: 6, height: 1 };
const canStep = () => true;
const field = distanceField(grid, canStep, [5]);
const ahead = (density: ReadonlyArray<readonly [Cell, number]>, reach: number, limit: number, from: Cell = 1) =>
  isCrowdedAhead({ grid, canStep, field }, new Map(density), from, { reach, density: limit });

describe("metering", () => {
  it("flow-control-metering: 目的地へ向かう先に、基準を超えて混んだマスがあれば混んでいる", () => {
    expect(ahead([[3, 3]], 2, 2)).toBe(true);
    expect(ahead([[3, 2]], 2, 2)).toBe(false);
    expect(ahead([[1, 3]], 0, 2)).toBe(true);
  });

  it("flow-control-metering: 見る範囲より先と、後ろの混雑は数えない", () => {
    expect(ahead([[4, 9]], 2, 2)).toBe(false);
    expect(ahead([[0, 9]], 4, 2)).toBe(false);
  });

  it("踏み出せない先は見ない", () => {
    const fenced = (from: Cell, to: Cell) => !(from === 2 && to === 3);
    expect(isCrowdedAhead({ grid, canStep: fenced, field }, new Map([[3, 9]]), 1, { reach: 4, density: 2 })).toBe(
      false,
    );
  });

  it.prop(
    "範囲を広げても、基準を下げても、人が増えても、混んでいる判定は消えない",
    { cell: int(0, 5), count: int(0, 9), more: int(0, 9), reach: int(0, 6), further: int(0, 6), limit: int(0, 9) },
    ({ cell, count, more, reach, further, limit }) => {
      if (!ahead([[cell, count]], reach, limit)) return;
      expect(ahead([[cell, count]], reach + further, limit)).toBe(true);
      expect(ahead([[cell, count]], reach, Math.max(0, limit - 1))).toBe(true);
      expect(ahead([[cell, count + more]], reach, limit)).toBe(true);
    },
  );
});
