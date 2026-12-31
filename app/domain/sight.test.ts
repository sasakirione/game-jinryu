// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { cellAt, xOf, yOf } from "./grid";
import { canSee } from "./sight";

const int = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const grid = { width: 10, height: 10 };
const cell = int(0, 99);
const none = new Set<number>();
const at = (x: number, y: number) => cellAt(grid, x, y);

describe("sight", () => {
  it.prop("見え方は双方向で同じ", { a: cell, b: cell, walls: Schema.Array(cell), radius: int(0, 14) }, ({ a, b, walls, radius }) => {
    const opaque = new Set(walls);
    expect(canSee(grid, opaque, a, b, radius)).toBe(canSee(grid, opaque, b, a, radius));
  });

  it.prop("さえぎる物が無ければ、見える範囲は直線距離で決まる", { a: cell, b: cell, radius: int(0, 14) }, ({ a, b, radius }) => {
    const distance = Math.hypot(xOf(grid, a) - xOf(grid, b), yOf(grid, a) - yOf(grid, b));
    expect(canSee(grid, none, a, b, radius)).toBe(distance <= radius);
  });

  it.prop("建物を増やしても、見えなかった所は見えるようにならない", { a: cell, b: cell, walls: Schema.Array(cell), more: cell }, ({ a, b, walls, more }) => {
    if (!canSee(grid, new Set(walls), a, b, 14)) {
      expect(canSee(grid, new Set([...walls, more]), a, b, 14)).toBe(false);
    }
  });

  it("pedestrian-behavior-blind-behind: 間に建物があれば見えない", () => {
    expect(canSee(grid, new Set([at(2, 0)]), at(0, 0), at(4, 0), 8)).toBe(false);
    expect(canSee(grid, new Set([at(2, 2)]), at(0, 0), at(4, 4), 8)).toBe(false);
    expect(canSee(grid, new Set([at(1, 1)]), at(0, 0), at(4, 4), 8)).toBe(false);
    expect(canSee(grid, new Set([at(3, 3)]), at(0, 0), at(4, 4), 8)).toBe(false);
    expect(canSee(grid, new Set([at(0, 2)]), at(0, 0), at(0, 4), 8)).toBe(false);
  });

  it("両端そのものは視線をさえぎらない", () => {
    expect(canSee(grid, new Set([at(0, 0), at(3, 0)]), at(0, 0), at(3, 0), 8)).toBe(true);
  });

  it("斜めの視線は、線の通るセルだけを調べる", () => {
    expect(canSee(grid, new Set([at(0, 1), at(4, 0)]), at(0, 0), at(4, 2), 8)).toBe(true);
    expect(canSee(grid, new Set([at(1, 1)]), at(0, 0), at(4, 2), 8)).toBe(false);
  });
});
