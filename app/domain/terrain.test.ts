// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CELL_UNITS } from "./crowd";
import { type Heading, opposite } from "./flow";
import { cellAt, type Grid } from "./grid";
import {
  flat,
  footingOf,
  type Incline,
  inclineOn,
  paceFactor,
  type Steepness,
  strideOn,
  type Terrain,
  weightAbove,
} from "./terrain";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const grid: Grid = { width: 5, height: 5 };
const center = cellAt(grid, 2, 2);
const beside: Readonly<Record<Heading, number>> = {
  north: center - 5,
  south: center + 5,
  east: center + 1,
  west: center - 1,
};

const AnyHeading = Schema.Literals(["north", "south", "east", "west"]);
const AnySteepness = Schema.Literals(["gentle", "steep", "stairs"]);
const Step = { steepness: AnySteepness, up: AnyHeading };

/** center に踏み込む一歩の倍率 */
const onto = (incline: Incline, heading: Heading): number =>
  paceFactor(grid, inclineOn([center], incline), beside[opposite(heading)], center);

const uphill = (steepness: Steepness) => onto({ steepness, up: "north" }, "north");
const downhill = (steepness: Steepness) => onto({ steepness, up: "north" }, "south");

describe("paceFactor", () => {
  it.prop(
    "平らな所へ踏み出すなら、どこから来ても速さは変わらない",
    { ...Step, heading: AnyHeading },
    ({ steepness, up, heading }) => {
      const terrain = inclineOn([beside[opposite(heading)]], { steepness, up });
      expect(paceFactor(grid, terrain, beside[opposite(heading)], center)).toBe(1);
      expect(paceFactor(grid, flat, beside[opposite(heading)], center)).toBe(1);
    },
  );

  it.prop("terrain-slope-uphill-slower: 上りはどの地形でも遅い", Step, ({ steepness, up }) => {
    expect(onto({ steepness, up }, up)).toBeLessThan(1);
  });

  it.prop("傾斜を横切る一歩は平らと同じ", { ...Step, heading: AnyHeading }, ({ steepness, up, heading }) => {
    const across = heading !== up && heading !== opposite(up);
    expect(onto({ steepness, up }, heading) === 1).toBe(across);
  });

  it("terrain-slope-downhill: ゆるい下りは少し速く、急な下りは遅い", () => {
    expect(downhill("gentle")).toBe(1.19);
    expect(downhill("steep")).toBe(0.75);
  });

  it("terrain-slope-stairs: 階段はどちら向きも遅く、上りは下りより遅い", () => {
    expect([uphill("stairs"), downhill("stairs")]).toEqual([0.47, 0.54]);
    expect([uphill("gentle"), uphill("steep")]).toEqual([0.84, 0.53]);
  });
});

describe("strideOn", () => {
  const Stride = { speed: int(1, CELL_UNITS), factor: int(47, 119), cells: int(1, 40) };

  /** 端数を持ち越しながら cells 進むのにかかる刻数 */
  const ticksFor = (stride: number, cells: number) => Math.ceil((cells * CELL_UNITS) / stride);

  it.prop("平らなら速さそのまま", Stride, ({ speed }) => {
    expect(strideOn(speed, 1)).toBe(speed);
  });

  it.prop("遅くなる地形では、1 セルでも何セルでも平らより早く着かない", Stride, ({ speed, factor, cells }) => {
    if (factor >= 100) return;
    const onFlat = cells * Math.ceil(CELL_UNITS / speed);
    const climbed = ticksFor(strideOn(speed, factor / 100), cells);
    expect(climbed).toBeGreaterThanOrEqual(onFlat);
  });

  it.prop("進む量は 1 以上で、倍率が大きいほど減らない", Stride, ({ speed, factor }) => {
    expect(strideOn(speed, factor / 100)).toBeGreaterThanOrEqual(1);
    if (factor === 99 || factor === 100) return;
    expect(strideOn(speed, (factor + 1) / 100)).toBeGreaterThanOrEqual(strideOn(speed, factor / 100));
  });

  it.prop("足が出ない刻は、どんな地形でも進まない", { factor: Stride.factor }, ({ factor }) => {
    expect(strideOn(0, factor / 100)).toBe(0);
  });

  it("平らで 4 刻かかる速さは、0.5 倍で 8 刻ぶん、1.19 倍で 3.4 刻ぶんになる", () => {
    expect(strideOn(26, 0.5)).toBe(12);
    expect(strideOn(26, 1.19)).toBe(29);
  });
});

describe("footingOf", () => {
  it.prop("terrain-slope-fall-risk: 坂より階段、平らより坂で転びやすい", { up: AnyHeading }, ({ up }) => {
    const on = (steepness: Steepness) => footingOf(inclineOn([center], { steepness, up }), center);
    expect(footingOf(flat, center)).toBe(1);
    expect(on("gentle")).toBeGreaterThan(1);
    expect(on("steep")).toBeGreaterThan(on("gentle"));
    expect(on("stairs")).toBeGreaterThan(on("steep"));
  });
});

describe("weightAbove", () => {
  // 北が高い 1 列の道。下の 2 マスは平ら
  const column: Grid = { width: 1, height: 8 };
  const slope = (steepness: Steepness): Terrain => inclineOn([0, 1, 2, 3, 4, 5], { steepness, up: "north" });
  const open = (_a: number, _b: number) => false;
  const AnyPacked = { packed: Schema.Array(int(0, 7)), extra: int(0, 7), steepness: AnySteepness };
  const load = (terrain: Terrain, packed: ReadonlySet<number>, cell: number, blocked = open) =>
    weightAbove(column, terrain, blocked, (c) => packed.has(c), cell);

  it.prop("平らな道には重みがかからない", AnyPacked, ({ packed }) => {
    for (let cell = 0; cell < 8; cell++) expect(load(flat, new Set(packed), cell)).toBe(0);
  });

  it.prop("詰まる人が増えても、重みは減らない", AnyPacked, ({ packed, extra, steepness }) => {
    for (let cell = 0; cell < 8; cell++) {
      expect(load(slope(steepness), new Set([...packed, extra]), cell)).toBeGreaterThanOrEqual(
        load(slope(steepness), new Set(packed), cell),
      );
    }
  });

  it.prop(
    "terrain-slope-downhill-pressure: 詰まった坂では下ほど重く、坂の下の平らなマスにもかかる",
    { steepness: AnySteepness },
    ({ steepness }) => {
      const all = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
      const loads = [0, 1, 2, 3, 4, 5, 6].map((cell) => load(slope(steepness), all, cell));
      expect(loads[0]).toBe(0);
      for (let cell = 1; cell < 7; cell++) expect(loads[cell]).toBeGreaterThan(loads[cell - 1] as number);
      // 平らなマスどうしは重みを伝えない
      expect(load(slope(steepness), all, 7)).toBe(0);
    },
  );

  it("人の切れ目と柵の先の重みは届かない", () => {
    const gap = new Set([0, 1, 3, 4, 5]);
    expect(load(slope("stairs"), gap, 5)).toBeCloseTo(0.6);
    const fenced = (a: number, b: number) => Math.min(a, b) === 3;
    expect(load(slope("stairs"), new Set([0, 1, 2, 3, 4, 5]), 5, fenced)).toBeCloseTo(0.3);
  });

  it("重みは角を曲がって伝わらない", () => {
    // 南の端から北へ 1 段上り、そこから東へ上る。東の段の重みは南まで届かない
    const corner: Terrain = new Map([
      ...inclineOn([cellAt(grid, 2, 2)], { steepness: "stairs", up: "north" }),
      ...inclineOn([cellAt(grid, 3, 2)], { steepness: "stairs", up: "east" }),
    ]);
    expect(weightAbove(grid, corner, open, () => true, cellAt(grid, 2, 3))).toBeCloseTo(0.3);
    expect(weightAbove(grid, corner, open, () => true, cellAt(grid, 2, 2))).toBeCloseTo(0.3);
  });

  it("傾斜の重みはゆるい坂、急な坂、階段の順に大きい", () => {
    const pair = new Set([0, 1]);
    const [gentle, steep, stairs] = (["gentle", "steep", "stairs"] as const).map((s) => load(slope(s), pair, 1));
    expect([gentle, steep, stairs]).toEqual([0.1, 0.25, 0.3]);
  });

  it.prop("会場の端は、どの向きに坂があっても越えない", { up: AnyHeading, cell: int(0, 24) }, ({ up, cell }) => {
    const everywhere = inclineOn(
      Array.from({ length: 25 }, (_, c) => c),
      { steepness: "stairs", up },
    );
    const load = weightAbove(grid, everywhere, open, () => true, cell);
    const x = cell % 5;
    const y = Math.floor(cell / 5);
    const above = { north: y, south: 4 - y, east: 4 - x, west: x }[up];
    expect(load).toBeCloseTo(above * 0.3);
  });
});
