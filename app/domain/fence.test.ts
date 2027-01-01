// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { across, type FenceShape, fenceCount, isFenced, nextShape, sidesOf } from "./fence";
import { neighbors, sizeOf, xOf, yOf } from "./grid";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const shape = Schema.Literals(["horizontal", "vertical", "corner"]);
const shapes: ReadonlyArray<FenceShape> = ["horizontal", "vertical", "corner"];

const Layouts = {
  width: int(1, 5),
  height: int(1, 5),
  placed: Schema.Array(Schema.Tuple([int(0, 24), shape])),
};

describe("fence: 線の位置", () => {
  const grid = { width: 3, height: 2 };

  it("fence-placement-horizontal, fence-placement-vertical: 横は下の辺、縦は右の辺、L 字は両方", () => {
    expect(sidesOf("horizontal")).toEqual(["south"]);
    expect(sidesOf("vertical")).toEqual(["east"]);
    expect(sidesOf("corner")).toEqual(["south", "east"]);
  });

  it("辺の向こうのマス。会場の外なら無い", () => {
    expect(across(grid, 0, "south")).toBe(3);
    expect(across(grid, 0, "east")).toBe(1);
    expect(across(grid, 2, "east")).toBeNull();
    expect(across(grid, 3, "south")).toBeNull();
  });

  it("fence-placement-blocks-crossing, fence-placement-walk-along: またぐ行き来だけを止める", () => {
    const fences = new Map<number, FenceShape>([[1, "vertical"]]);
    expect(isFenced(grid, fences, 1, 2)).toBe(true);
    expect(isFenced(grid, fences, 2, 1)).toBe(true);
    expect(isFenced(grid, fences, 0, 1)).toBe(false);
    expect(isFenced(grid, fences, 1, 4)).toBe(false);
    expect(isFenced(grid, fences, 2, 5)).toBe(false);
  });

  it("幅 1 の会場でも、上下の行き来は横の柵が止める", () => {
    const narrow = { width: 1, height: 2 };
    expect(isFenced(narrow, new Map([[0, "horizontal"]]), 0, 1)).toBe(true);
    expect(isFenced(narrow, new Map([[0, "vertical"]]), 0, 1)).toBe(false);
  });

  it.prop(
    "fence-placement-blocks-crossing: 塞がる組は向きによらず、柵の線の数だけある (会場の外の線を除く)",
    Layouts,
    ({ width, height, placed }) => {
      const size = { width, height };
      const fences = new Map(placed.filter(([cell]) => cell < sizeOf(size)));
      const pairs = Array.from({ length: sizeOf(size) }, (_, a) =>
        neighbors(size, a)
          .filter((b) => b > a)
          .map((b) => [a, b] as const),
      ).flat();
      for (const [a, b] of pairs) expect(isFenced(size, fences, a, b)).toBe(isFenced(size, fences, b, a));
      const inside = [...fences].flatMap(([cell, s]) =>
        sidesOf(s).filter((side) => (side === "south" ? yOf(size, cell) < height - 1 : xOf(size, cell) < width - 1)),
      );
      expect(pairs.filter(([a, b]) => isFenced(size, fences, a, b))).toHaveLength(inside.length);
    },
  );

  it.prop("柵の数は線の数", { placed: Schema.Array(shape) }, ({ placed }) => {
    const fences = new Map(placed.map((s, cell) => [cell, s] as const));
    expect(fenceCount(fences)).toBe(placed.length + placed.filter((s) => s === "corner").length);
  });
});

describe("fence: 押すたびの切り替え", () => {
  const cycle = (feasible: ReadonlyArray<FenceShape>, current: FenceShape | null) =>
    nextShape(current, (s) => feasible.includes(s));

  it("fence-placement-corner, fence-placement-remove: 横 → 縦 → L 字 → 無し", () => {
    expect(cycle(shapes, null)).toBe("horizontal");
    expect(cycle(shapes, "horizontal")).toBe("vertical");
    expect(cycle(shapes, "vertical")).toBe("corner");
    expect(cycle(shapes, "corner")).toBeNull();
  });

  it("fence-placement-unplaceable-side: 立てられない向きは飛ばす", () => {
    expect(cycle(["vertical"], null)).toBe("vertical");
    expect(cycle(["vertical"], "vertical")).toBeNull();
    expect(cycle(["horizontal"], "horizontal")).toBeNull();
    expect(cycle([], null)).toBeNull();
  });

  it.prop(
    "どの向きから始めても、立てられる向きだけを通って無しに戻る",
    { feasible: Schema.Array(shape), start: Schema.NullOr(shape) },
    ({ feasible, start }) => {
      let current: FenceShape | null = start;
      for (let i = 0; i < shapes.length; i++) {
        current = cycle(feasible, current);
        if (current === null) return;
        expect(feasible).toContain(current);
      }
      expect(cycle(feasible, current)).toBeNull();
    },
  );
});
