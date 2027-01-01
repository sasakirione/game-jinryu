// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Person } from "./crowd";
import { Accident, fallAt, headingsOf, type Site } from "./fall";
import { ordinary } from "./fixtures";
import type { Heading } from "./flow";
import { neighbors } from "./grid";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** 東西にまっすぐな 1 本道 */
const row = (densities: ReadonlyArray<number>, headings: ReadonlyArray<Heading | null>): Site => ({
  grid: { width: densities.length, height: 1 },
  fences: new Map(),
  density: new Map(densities.map((n, cell) => [cell, n])),
  headings: new Map(headings.flatMap((h, cell) => (h === null ? [] : [[cell, h] as const]))),
  onsetDensity: 5,
  collapseDensity: 10,
});

const east = (n: number): ReadonlyArray<Heading> => Array.from({ length: n }, () => "east");

/** 中央が 4 の 3×3。上下左右の人数を与える */
const plaza = (center: number, around: readonly [number, number, number, number]): Site => ({
  grid: { width: 3, height: 3 },
  fences: new Map(),
  density: new Map([
    [4, center],
    [1, around[0]],
    [3, around[1]],
    [5, around[2]],
    [7, around[3]],
  ]),
  headings: new Map(),
  onsetDensity: 5,
  collapseDensity: 10,
});

const HEADINGS = ["east", "west", "north", "south", null] as const;
const Line = { cells: Schema.Array(Schema.Tuple([int(0, 14), int(0, 4)])), at: int(0, 100) };

describe("fallAt", () => {
  it.prop("crowd-danger-domino: 倒れるのは後ろに続く、詰まって同じ向きの場所だけで、途切れたら止まる", Line, (a) => {
    if (a.cells.length === 0) return;
    const densities = a.cells.map(([n]) => n);
    const headings = a.cells.map(([, h]) => HEADINGS[h] as Heading | null);
    const site = row(densities, headings);
    const struck = a.at % a.cells.length;
    const accident = fallAt(site, struck);
    if (accident?._tag !== "Domino") return;
    const step = headings[struck] === "east" ? -1 : 1;
    const behind = (i: number) => struck + step * (i + 1);
    expect(accident.fallen).toEqual(accident.fallen.map((_, i) => behind(i)));
    for (const cell of accident.fallen) {
      expect(densities[cell]).toBeGreaterThanOrEqual(5);
      expect(headings[cell]).toBe(headings[struck]);
    }
    const next = behind(accident.fallen.length);
    expect((densities[next] ?? 0) >= 5 && headings[next] === headings[struck]).toBe(false);
  });

  it("crowd-danger-domino: 前の一人が転ぶと、後ろが順に倒れる", () => {
    const site = row([5, 6, 5, 2, 7], east(5));
    expect(fallAt(site, 2)).toEqual(Accident.Domino({ cell: 2, fallen: [1, 0] }));
    const westward = row([2, 6, 5, 7, 4], ["west", "west", "west", "west", "west"]);
    expect(fallAt(westward, 1)).toEqual(Accident.Domino({ cell: 1, fallen: [2, 3] }));
  });

  it("crowd-danger-domino: 南北の流れでも後ろへ倒れる", () => {
    const column: Site = {
      ...row([6, 6, 6], ["south", "south", "south"]),
      grid: { width: 1, height: 3 },
    };
    expect(fallAt(column, 2)).toEqual(Accident.Domino({ cell: 2, fallen: [1, 0] }));
  });

  it("crowd-danger-domino: 後ろとの間に柵があれば伝わらない", () => {
    const site = { ...row([5, 5, 5], east(3)), fences: new Map([[0, "vertical" as const]]) };
    expect(fallAt(site, 2)).toEqual(Accident.Domino({ cell: 2, fallen: [1] }));
  });

  it("crowd-danger-stumble-in-open: 後ろが空いているか、向きがそろっていなければ事故にならない", () => {
    expect(fallAt(row([4, 9], east(2)), 1)).toBeNull();
    expect(fallAt(row([9, 9], ["west", "east"]), 1)).toBeNull();
    expect(fallAt(row([9, 9], ["east", null]), 1)).toBeNull();
    expect(fallAt(row([9, 9], [null, "east"]), 1)).toBeNull();
  });

  const Around = { center: int(0, 15), a: int(0, 15), b: int(0, 15), c: int(0, 15), d: int(0, 15) };

  it.prop("crowd-danger-collapse: 超過密で 2 方向以上から押されていれば、周りがすき間へ倒れ込む", Around, (x) => {
    const site = plaza(x.center, [x.a, x.b, x.c, x.d]);
    const packed = neighbors(site.grid, 4).filter((n) => (site.density.get(n) ?? 0) >= 5);
    expect(fallAt(site, 4)).toEqual(
      x.center >= 10 && packed.length >= 2 ? Accident.Collapse({ cell: 4, fallen: packed }) : null,
    );
  });

  it("crowd-danger-collapse: 支えが 1 方向だけなら、超過密でもなだれにならない", () => {
    expect(fallAt(plaza(12, [9, 0, 0, 0]), 4)).toBeNull();
  });

  it("crowd-danger-collapse: 柵の向こうの人は支えに数えない", () => {
    const site = { ...plaza(12, [9, 0, 0, 9]), fences: new Map([[4, "horizontal" as const]]) };
    expect(fallAt(site, 4)).toBeNull();
  });
});

describe("headingsOf", () => {
  const grid = { width: 3, height: 1 };
  const person = (at: number, toward: number | null, came: number | null): Person => ({
    at,
    toward,
    progress: 0,
    pace: 30,
    came,
    bound: false,
    id: 0,
    ...ordinary(0),
  });

  it("歩いている人は踏み出した向き、立ち止まった人は来た向き", () => {
    expect([...headingsOf(grid, [person(0, 1, null)])]).toEqual([[1, "east"]]);
    expect([...headingsOf(grid, [person(1, null, 2)])]).toEqual([[1, "west"]]);
    expect([...headingsOf(grid, [person(1, null, null)])]).toEqual([]);
  });

  it("crowd-danger-domino: 過半数が同じ向きの場所だけに向きがある", () => {
    const eastward = person(0, 1, null);
    const westward = person(2, 1, null);
    const standing = person(1, null, null);
    expect([...headingsOf(grid, [eastward, westward])]).toEqual([]);
    expect([...headingsOf(grid, [eastward, standing])]).toEqual([]);
    expect([...headingsOf(grid, [eastward, eastward, westward])]).toEqual([[1, "east"]]);
  });
});
