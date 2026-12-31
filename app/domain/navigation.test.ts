// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { distanceBetween, neighbors } from "./grid";
import { type CanStep, distanceField, UNREACHABLE } from "./navigation";

const int = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const World = {
  width: int(1, 6),
  height: int(1, 6),
  walls: Schema.Array(int(0, 35)).check(Schema.isMaxLength(14)),
  goals: Schema.Array(int(0, 35)).check(Schema.isMaxLength(4)),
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
  it.prop(
    "隣は距離 1 のセルすべてで、番号の小さい順に並ぶ (同じ舞台は何度聞いても同じ)",
    { width: int(1, 6), height: int(1, 6), pick: int(0, 35) },
    ({ width, height, pick }) => {
      const grid = { width, height };
      const cell = pick % (width * height);
      const expected = Array.from({ length: width * height }, (_, c) => c).filter(
        (c) => distanceBetween(grid, cell, c) === 1,
      );
      expect(neighbors(grid, cell)).toEqual(expected);
      expect(neighbors(grid, cell)).toEqual(expected);
      expect(neighbors({ ...grid }, cell)).toEqual(expected);
    },
  );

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
});
