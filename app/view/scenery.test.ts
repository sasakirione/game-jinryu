// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { housesOf, type Town } from "./scenery";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** 左から順に「空き地の幅」と「道の幅」を並べて、重ならない道の町を作る */
const towns = {
  x: int(0, 20),
  y: int(0, 20),
  height: int(3, 20),
  parts: Schema.Array(Schema.Struct({ gap: int(0, 20), road: int(1, 5) })).check(Schema.isMaxLength(4)),
  tail: int(0, 20),
};
const townOf = (c: {
  x: number;
  y: number;
  height: number;
  parts: ReadonlyArray<{ gap: number; road: number }>;
  tail: number;
}): Town => {
  const roads = c.parts.reduce<ReadonlyArray<Town["roads"][number]>>((found, { gap, road }, i) => {
    const last = found.at(-1);
    const from = last ? last.x + last.width : c.x;
    // biome-ignore lint/performance/noAccumulatingSpread: 通りは 4 本までの生成器
    return [...found, { name: `${i}`, x: from + gap, width: road, heading: "south" }];
  }, []);
  const last = roads.at(-1);
  const end = (last ? last.x + last.width : c.x) + c.tail;
  return { rect: { x: c.x, y: c.y, width: end - c.x, height: c.height }, roads };
};

describe("scenery: 町並みの家", () => {
  it.prop("家は町の中に収まり、幅と奥行きが正で、道を塞がない", towns, (c) => {
    const town = townOf(c);
    for (const h of housesOf(town)) {
      expect(h.x0).toBeGreaterThanOrEqual(town.rect.x);
      expect(h.x1).toBeLessThanOrEqual(town.rect.x + town.rect.width);
      expect(h.y0).toBeGreaterThanOrEqual(town.rect.y);
      expect(h.y1).toBeLessThanOrEqual(town.rect.y + town.rect.height);
      expect(h.x1).toBeGreaterThan(h.x0);
      expect(h.y1).toBeGreaterThan(h.y0);
      for (const road of town.roads) expect(h.x1 <= road.x || h.x0 >= road.x + road.width).toBe(true);
    }
  });

  it.prop("道の並べ方の順は、家の並びに影響しない", towns, (c) => {
    const town = townOf(c);
    expect(housesOf({ ...town, roads: [...town.roads].reverse() })).toEqual(housesOf(town));
  });

  it("道に挟まれた区画を、幅に応じた軒数で 3 列に埋める", () => {
    const houses = housesOf({
      rect: { x: 0, y: 20, width: 16, height: 9 },
      roads: [{ name: "a", x: 7, width: 2, heading: "south" }],
    });
    expect(houses).toHaveLength(2 * 2 * 3);
    expect(houses[0]).toEqual({ x0: 0.2, x1: 3.3, y0: 20.3, y1: 22.8, height: 1, tone: 0 });
    expect(houses[3]).toMatchObject({ x0: 3.7, height: 1, tone: 3, y0: 23.2 });
  });

  it("家の幅が残らない細い隙間には建てない", () => {
    const road = (x: number) => ({ name: "a", x, width: 2, heading: "south" }) as const;
    const narrow = (gap: number) => housesOf({ rect: { x: 0, y: 0, width: gap + 2, height: 9 }, roads: [road(gap)] });
    expect(narrow(0.4)).toEqual([]);
    expect(narrow(0.2)).toEqual([]);
    expect(narrow(0.5)).toHaveLength(3);
  });

  it("家の高さは 3 通りを順に繰り返す", () => {
    const houses = housesOf({ rect: { x: 0, y: 0, width: 14, height: 3 }, roads: [] });
    expect(houses.map((h) => h.height)).toEqual([1, 1.3, 1.6, 1]);
  });
});
