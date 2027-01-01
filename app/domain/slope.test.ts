// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { calmSurge, ordinary, stageOf } from "./fixtures";
import type { Heading } from "./flow";
import { cellAt, xOf } from "./grid";
import { risksOf } from "./risk";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import { inclineOn, type Steepness, strideOn, type Terrain } from "./terrain";
import { cellsIn, type Rect } from "./venue";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const person = (id: number, at: number, pace: number): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace,
  came: null,
  bound: false,
  ...ordinary(id),
});

const LENGTH = 60;
const road = `.${".".repeat(LENGTH)}S`;

/** 東の出口へ向かう 1 列の道。rect の範囲に地形を敷く */
const sloped = (rows: ReadonlyArray<string>, terrain: (stage: Stage) => Terrain): Stage => {
  const stage = stageOf(rows, { audience: 0 });
  return { ...stage, venue: { ...stage.venue, terrain: terrain(stage) } };
};

const inclined = (rows: ReadonlyArray<string>, rect: Rect | null, steepness: Steepness, up: Heading): Stage =>
  sloped(rows, (stage) => (rect === null ? new Map() : inclineOn(cellsIn(stage.venue.grid, rect), { steepness, up })));

const whole: Rect = { x: 0, y: 0, width: road.length, height: 1 };

type Kind = "flat" | `${Steepness}-${"up" | "down"}`;

const roadOf = (kind: Kind): Stage => {
  if (kind === "flat") return inclined([road], null, "stairs", "east");
  const [steepness, climb] = kind.split("-") as [Steepness, "up" | "down"];
  // 東へ歩くので、東が高ければ上り
  return inclined([road], whole, steepness, climb === "up" ? "east" : "west");
};

/** 一人で ticks の間に歩いた距離 (歩みの量) */
const distance = (kind: Kind, pace: number, ticks: number): number => {
  const stage = roadOf(kind);
  const state = { ...openVenue(stage, emptyLayout), people: [person(0, 0, pace)] };
  const [walker] = times(stage, state, ticks).people as [Person];
  return xOf(stage.venue.grid, walker.at) * CELL_UNITS + walker.progress;
};

const Walk = { pace: int(24, 41) };
const cellsWalked = (kind: Kind, pace: number) => distance(kind, pace, 100) / CELL_UNITS;

describe("坂と階段を歩く", () => {
  it.prop("terrain-slope-uphill-slower: どの速さの人も、上り坂では進む距離が短い", Walk, ({ pace }) => {
    for (const kind of ["gentle-up", "steep-up"] as const) {
      expect(cellsWalked(kind, pace)).toBeLessThan(cellsWalked("flat", pace));
    }
  });

  it.prop("terrain-slope-downhill: ゆるい下りは平らより速く、急な下りは遅い", Walk, ({ pace }) => {
    expect(cellsWalked("gentle-down", pace)).toBeGreaterThan(cellsWalked("flat", pace));
    expect(cellsWalked("steep-down", pace)).toBeLessThan(cellsWalked("flat", pace));
  });

  it.prop("terrain-slope-stairs: 階段は平らより遅く、上りは下りより遅い", Walk, ({ pace }) => {
    expect(cellsWalked("stairs-down", pace)).toBeLessThan(cellsWalked("flat", pace));
    expect(cellsWalked("stairs-up", pace)).toBeLessThan(cellsWalked("stairs-down", pace));
  });

  it.prop("傾斜の端数は次の平らなマスへ持ち越さない", Walk, ({ pace }) => {
    // 最初の 1 マスだけ上り坂。そこを抜けた後の歩みは、平らな道と同じ量になる
    const stage = inclined([road], { x: 1, y: 0, width: 1, height: 1 }, "gentle", "east");
    const from = { ...openVenue(stage, emptyLayout), people: [person(0, 0, pace)] };
    const step2 = (state: SimState): SimState =>
      (state.people[0] as Person).toward === 2 ? state : step2(step(stage, state));
    const walker = step2(from).people[0] as Person;
    expect(walker.progress).toBe(distance("flat", pace, 1));
  });
});

/** 幅 2 の長い行列が東の出口へ向かう。x = 10〜14 が地形 */
const queue = (steepness: Steepness | null) => {
  const rows = Array.from({ length: 2 }, () => `vvvvvvvvvv${".".repeat(10)}S`);
  const stage = inclined(
    rows,
    steepness === null ? null : { x: 10, y: 0, width: 5, height: 2 },
    steepness ?? "stairs",
    "east",
  );
  return { ...stage, audience: 100, rules: { ...stage.rules, hazard: { ...stage.rules.hazard, ratePerTick: 0 } } };
};

const leftAfter = (stage: Stage, ticks: number) => times(stage, openVenue(stage, emptyLayout), ticks).left;

const countIn = (stage: Stage, state: SimState, rect: Rect): number => {
  const cells = new Set(cellsIn(stage.venue.grid, rect));
  return state.people.filter((p) => cells.has(occupiedBy(p))).length;
};

describe("傾斜の端数", () => {
  it.prop("平らな道で余った歩みは、坂へ持ち越さない", Walk, ({ pace }) => {
    // 2 マス目から上り坂。踏み出した刻の歩みは、坂の 1 刻ぶんだけになる
    const stage = inclined([road], { x: 2, y: 0, width: 1, height: 1 }, "gentle", "east");
    const from = { ...openVenue(stage, emptyLayout), people: [person(0, 0, pace)] };
    const onSlope = (state: SimState): SimState =>
      (state.people[0] as Person).toward === 2 ? state : onSlope(step(stage, state));
    expect((onSlope(from).people[0] as Person).progress).toBe(strideOn(pace, 0.84));
  });
});

// 何千刻も動かすので、変異テストの計装が入ると CI では 30 秒を超える
describe("坂と階段の流れ", { timeout: 120_000 }, () => {
  it.prop(
    "terrain-slope-lower-flow: 同じ幅の平らな道より少ない人数しか通れない",
    { ticks: int(350, 500) },
    (c) => {
      const flatRoad = leftAfter(queue(null), c.ticks);
      for (const steepness of ["steep", "stairs"] as const) {
        expect(leftAfter(queue(steepness), c.ticks)).toBeLessThan(flatRoad);
      }
    },
    { arbitrary: { runs: 4 } },
  );

  // 幅 4 の橋の先が幅 2 の階段。西が低いので出口へは下り
  const bridge = (stairs: boolean, exitPerTick = 4) => {
    const rows = ["vvvvvv....######", "vvvvvv..........", "vvvvvv.........S", "vvvvvv....######"];
    const stage = inclined(rows, stairs ? { x: 10, y: 1, width: 4, height: 2 } : null, "stairs", "west");
    return {
      ...stage,
      audience: 200,
      rules: { ...stage.rules, exitPerTick, surge: calmSurge, hazard: { ...stage.rules.hazard, ratePerTick: 0 } },
    };
  };
  const before: Rect = { x: 6, y: 0, width: 4, height: 4 };

  it("terrain-slope-narrowing-stairs: 階段の手前に人が溜まる", () => {
    const crowd = (stage: Stage) => countIn(stage, times(stage, openVenue(stage, emptyLayout), 240), before);
    expect(crowd(bridge(true))).toBeGreaterThan(crowd(bridge(false)));
  });

  it("terrain-slope-narrowing-stairs: 階段の下が混んでいると、さらに降りられなくなる", () => {
    const above: Rect = { x: 0, y: 0, width: 10, height: 4 };
    /** 1000 刻からの 200 刻で、階段より上にいる人がどれだけ減るか。混雑で体調を崩すと遅くなるので、詰まりきるまで待つ */
    const descending = (stage: Stage) => {
      const early = times(stage, openVenue(stage, emptyLayout), 1000);
      const late = times(stage, early, 200);
      return { fewer: countIn(stage, early, above) - countIn(stage, late, above), state: late };
    };
    expect(descending(bridge(true)).fewer).toBeGreaterThan(0);
    const jammed = descending(bridge(true, 0));
    expect(jammed.fewer).toBe(0);
    const stage = bridge(true, 0);
    // 階段の下の平らな所が満員で、階段の人も進めない
    expect(densityOf(jammed.state.people).get(cellAt(stage.venue.grid, 14, 2))).toBe(stage.rules.capacity);
    expect(countIn(stage, jammed.state, { x: 10, y: 1, width: 4, height: 2 })).toBeGreaterThan(0);
  });
});

describe("坂と階段の危険", () => {
  // 西が低い、幅 1 の詰まった坂。x = 0 は坂を下りきった平らな所
  const alley = (steepness: Steepness | null) => {
    const stage = inclined(
      ["........"],
      steepness === null ? null : { x: 1, y: 0, width: 7, height: 1 },
      steepness ?? "stairs",
      "east",
    );
    return { ...stage, rules: { ...stage.rules, hazard: { ...stage.rules.hazard, ratePerTick: 1e-6 } } };
  };
  const risks = (stage: Stage, count: number) => {
    const people = Array.from({ length: 8 * count }, (_, id) => person(id, Math.floor(id / count), 30));
    const danger = new Map(Array.from({ length: 8 }, (_, cell) => [cell, 1]));
    const found = risksOf(stage, emptyLayout, people, densityOf(people), danger, 1, 0);
    return Array.from({ length: 8 }, (_, cell) => found.get(cell) as number);
  };
  const AnyCrowd = { count: int(6, 12), steepness: Schema.Literals(["gentle", "steep", "stairs"]) };

  it.prop(
    "terrain-slope-downhill-pressure: 坂の下ほど危なく、同じ密度の平らな道より危ない",
    AnyCrowd,
    ({ count, steepness }) => {
      const sloping = risks(alley(steepness), count);
      const level = risks(alley(null), count);
      // 両端は詰まった隣が 1 つだけで比べられないので、内側を見る
      for (let x = 1; x < 6; x++) expect(sloping[x]).toBeGreaterThan(sloping[x + 1] as number);
      for (let x = 0; x < 7; x++) expect(sloping[x]).toBeGreaterThan(level[x] as number);
    },
  );

  it("terrain-slope-fall-risk: 上の重みがない一番上の段でも、階段は平らより危ない", () => {
    expect((risks(alley("stairs"), 6)[7] as number) / (risks(alley(null), 6)[7] as number)).toBeCloseTo(2);
  });
});
