// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { distanceBetween, neighbors } from "./grid";
import { type CanStep, distanceField, nextStep, UNREACHABLE } from "./navigation";

const int = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const World = {
  width: int(1, 6),
  height: int(1, 6),
  walls: Schema.Array(int(0, 35)).check(Schema.isMaxLength(14)),
  goals: Schema.Array(int(0, 35)).check(Schema.isMaxLength(4)),
  preference: int(0, 1000),
};

const build = (w: { width: number; height: number; walls: readonly number[]; goals: readonly number[] }) => {
  const grid = { width: w.width, height: w.height };
  const size = w.width * w.height;
  const walls = new Set(w.walls);
  const canStep: CanStep = (_, to) => !walls.has(to);
  const goals = w.goals.filter((c) => c < size && !walls.has(c));
  return { grid, size, canStep, goals, field: distanceField(grid, canStep, goals) };
};

describe("grid", () => {
  it("中央のセルは上下左右の 4 つに隣り合う", () => {
    expect([...neighbors({ width: 3, height: 3 }, 4)].sort()).toEqual([1, 3, 5, 7]);
  });
  it("端のセルは折り返して隣り合わない", () => {
    expect([...neighbors({ width: 3, height: 3 }, 2)].sort()).toEqual([1, 5]);
    expect([...neighbors({ width: 3, height: 3 }, 6)].sort()).toEqual([3, 7]);
  });
  it("2 点の距離は縦と横の差の和", () => {
    expect(distanceBetween({ width: 4, height: 4 }, 1, 14)).toBe(4);
    expect(distanceBetween({ width: 4, height: 4 }, 14, 1)).toBe(4);
  });
});

describe("navigation", () => {
  it.prop("目的地は距離 0、他の到達可能なセルは最短の隣 + 1", World, (w) => {
    const { grid, size, canStep, goals, field } = build(w);
    expect(field).toHaveLength(size);
    field.forEach((distance, cell) => {
      if (goals.includes(cell)) return expect(distance).toBe(0);
      const around = neighbors(grid, cell)
        .filter((n) => canStep(cell, n))
        .map((n) => field[n] ?? UNREACHABLE);
      expect(distance).toBe(Math.min(UNREACHABLE, ...around.map((d) => d + 1)));
    });
  });

  it.prop("次の一歩は通れる隣で、目的地へちょうど 1 近づく", World, (w) => {
    const { grid, canStep, field } = build(w);
    field.forEach((distance, cell) => {
      const next = nextStep(grid, canStep, field, cell, w.preference);
      if (distance === 0 || distance === UNREACHABLE) return expect(Option.isNone(next)).toBe(true);
      const to = Option.getOrThrow(next);
      expect(neighbors(grid, cell)).toContain(to);
      expect(canStep(cell, to)).toBe(true);
      expect(field[to]).toBe(distance - 1);
    });
  });

  it("同じ近さの道が複数あると preference で振り分ける", () => {
    const grid = { width: 2, height: 2 };
    const canStep: CanStep = () => true;
    const field = distanceField(grid, canStep, [3]);
    const picks = [0, 1].map((p) => Option.getOrThrow(nextStep(grid, canStep, field, 0, p)));
    expect(new Set(picks)).toEqual(new Set([1, 2]));
  });
});
