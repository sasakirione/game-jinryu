// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Heading } from "../domain/flow";
import { flat, inclineOn, type Steepness, type Terrain } from "../domain/terrain";
import { cellsIn, type Rect } from "../domain/venue";
import type { Point } from "./projection";
import { terrainSigns, terrainStrokes } from "./terrain";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const grid = { width: 12, height: 12 };
const AnyArea = {
  x: int(0, 6),
  y: int(0, 6),
  width: int(1, 5),
  height: int(1, 5),
  steepness: Schema.Literals(["gentle", "steep", "stairs"]),
  up: Schema.Literals(["north", "south", "east", "west"]),
};
type Area = Rect & { readonly steepness: Steepness; readonly up: Heading };
const terrainOf = ({ steepness, up, ...rect }: Area): Terrain => inclineOn(cellsIn(grid, rect), { steepness, up });

/** up の向きにどれだけ高い位置か */
const height = (up: Heading, { x, y }: Point): number => ({ north: -y, south: y, east: x, west: -x })[up];

const within = ({ x, y, width, height }: Rect, p: Point) =>
  p.x >= x && p.x <= x + width && p.y >= y && p.y <= y + height;

describe("terrain の見取り図", () => {
  it("平らな会場には何も描かない", () => {
    expect(terrainStrokes(grid, flat)).toEqual([]);
    expect(terrainSigns(grid, flat)).toEqual([]);
  });

  it.prop("terrain-slope-visible-in-plan: 印は坂と階段の中にだけ描く", AnyArea, (area) => {
    const strokes = terrainStrokes(grid, terrainOf(area));
    for (const point of strokes.flat()) expect(within(area, point)).toBe(true);
  });

  it.prop("terrain-slope-visible-in-plan: 階段は段の線を、高い向きと直角に 1 マス 2 本引く", AnyArea, (area) => {
    const stairs = { ...area, steepness: "stairs" as const };
    const strokes = terrainStrokes(grid, terrainOf(stairs));
    expect(strokes).toHaveLength(2 * area.width * area.height);
    for (const line of strokes) {
      const [from, to] = line as [Point, Point];
      expect(height(area.up, from)).toBeCloseTo(height(area.up, to));
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBe(1);
    }
    expect(new Set(strokes.map((line) => JSON.stringify(line))).size).toBe(strokes.length);
  });

  it.prop("terrain-slope-visible-in-plan: 坂の矢じりは高いほうを指し、急な坂ほど多い", AnyArea, (area) => {
    const marks = (steepness: Steepness) => terrainStrokes(grid, terrainOf({ ...area, steepness }));
    expect(marks("steep")).toHaveLength(area.width * area.height);
    expect(marks("gentle").length).toBeLessThanOrEqual(marks("steep").length);
    for (const line of [...marks("steep"), ...marks("gentle")]) {
      const [left, tip, right] = line as [Point, Point, Point];
      expect(height(area.up, tip)).toBeGreaterThan(height(area.up, left));
      expect(height(area.up, tip)).toBeGreaterThan(height(area.up, right));
    }
  });

  it("ゆるい坂の矢じりは市松に置く", () => {
    const area = { x: 1, y: 0, width: 2, height: 2, steepness: "gentle", up: "east" } as const;
    const tips = terrainStrokes(grid, terrainOf(area)).map((line) => line[1] as Point);
    expect(tips.map(({ x, y }) => [Math.floor(x), Math.floor(y)])).toEqual([
      [2, 0],
      [1, 1],
    ]);
  });

  it.prop("terrain-slope-visible-in-plan: 名前と、高いほうと低いほうを示す", AnyArea, (area) => {
    const signs = terrainSigns(grid, terrainOf(area));
    const name = { gentle: "坂", steep: "急な坂", stairs: "階段" }[area.steepness];
    expect(signs.map((s) => s.text)).toEqual([name, "▲高", "低"]);
    const [middle, high, low] = signs.map((s) => s.at) as [Point, Point, Point];
    for (const point of [middle, high, low]) expect(within(area, point)).toBe(true);
    const length = area.up === "north" || area.up === "south" ? area.height : area.width;
    expect(height(area.up, high) - height(area.up, middle)).toBeCloseTo((length - 1) / 2);
    expect(height(area.up, middle) - height(area.up, low)).toBeCloseTo((length - 1) / 2);
  });

  it("隣り合っていても、段階か向きが違えば別の場所として示す", () => {
    const terrain: Terrain = new Map([
      ...inclineOn(cellsIn(grid, { x: 0, y: 0, width: 2, height: 2 }), { steepness: "stairs", up: "north" }),
      ...inclineOn(cellsIn(grid, { x: 2, y: 0, width: 2, height: 2 }), { steepness: "steep", up: "north" }),
      ...inclineOn(cellsIn(grid, { x: 4, y: 0, width: 2, height: 2 }), { steepness: "steep", up: "south" }),
      ...inclineOn(cellsIn(grid, { x: 8, y: 0, width: 2, height: 2 }), { steepness: "steep", up: "south" }),
    ]);
    expect(terrainSigns(grid, terrain).filter((s) => s.text === "低")).toHaveLength(4);
  });
});
