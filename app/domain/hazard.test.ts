// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { drawAt, type Exposure, type Hazard, hazardOf, pressureOf, type Velocity } from "./hazard";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const hazard: Hazard = {
  onsetDensity: 5,
  collapseDensity: 10,
  ratePerTick: 0.001,
  collapseBoost: 4,
  saturationTicks: 10,
  guardCalm: 0.25,
  alarmRisk: 0.01,
};

const calm: Exposure = { density: 5, ticks: 0, pressure: 0, surrounding: 0, guarded: false, footing: 1, load: 0 };

const AnyExposure = {
  density: int(0, 20),
  ticks: int(0, 100),
  pressure: int(0, 100),
  surrounding: int(0, 4),
  guarded: Schema.Boolean,
  footing: int(10, 20),
  load: int(0, 30),
};
type Raw = {
  density: number;
  ticks: number;
  pressure: number;
  surrounding: number;
  guarded: boolean;
  footing: number;
  load: number;
};
const exposure = (r: Raw): Exposure => ({
  ...r,
  pressure: r.pressure / 100,
  surrounding: r.surrounding / 4,
  footing: r.footing / 10,
  load: r.load / 10,
});
const risk = (e: Exposure) => hazardOf(hazard, e);

describe("hazardOf", () => {
  it.prop("確率は 0 以上 1 以下", AnyExposure, (r) => {
    expect(risk(exposure(r))).toBeGreaterThanOrEqual(0);
    expect(risk(exposure(r))).toBeLessThanOrEqual(1);
  });

  it.prop("stage-result-accident-below-onset: 基準より空いていれば、他の条件が何でも 0", AnyExposure, (r) => {
    expect(risk({ ...exposure(r), density: r.density % 5 })).toBe(0);
  });

  it.prop("stage-result-accident: 基準以上なら確率がある", AnyExposure, (r) => {
    expect(risk({ ...exposure(r), density: 5 + r.density })).toBeGreaterThan(0);
  });

  it.prop("stage-result-risk-density: 人が増えても確率は下がらない", AnyExposure, (r) => {
    const e = exposure(r);
    expect(risk({ ...e, density: e.density + 1 })).toBeGreaterThanOrEqual(risk(e));
  });

  it.prop("stage-result-risk-duration: 長く続いても確率は下がらない", AnyExposure, (r) => {
    const e = exposure(r);
    expect(risk({ ...e, ticks: e.ticks + 1 })).toBeGreaterThanOrEqual(risk(e));
  });

  it.prop("stage-result-risk-pressure / surrounding: 乱れや周りの詰まりが増えても下がらない", AnyExposure, (r) => {
    const e = exposure(r);
    expect(risk({ ...e, pressure: 1 })).toBeGreaterThanOrEqual(risk(e));
    expect(risk({ ...e, surrounding: 1 })).toBeGreaterThanOrEqual(risk(e));
    expect(risk({ ...e, guarded: true })).toBeLessThanOrEqual(risk(e));
  });

  it("stage-result-risk-density: 基準では基本の率、超えた分の 2 乗で増え、なだれの密度で跳ねる", () => {
    expect(risk(calm)).toBeCloseTo(0.001, 12);
    expect(risk({ ...calm, density: 7 })).toBeCloseTo(0.009, 12);
    expect(risk({ ...calm, density: 9 })).toBeCloseTo(0.025, 12);
    expect(risk({ ...calm, density: 10 })).toBeCloseTo(0.144, 12);
  });

  it("各要素は掛け算で効く", () => {
    expect(risk({ ...calm, ticks: 5 })).toBeCloseTo(0.0015, 12);
    expect(risk({ ...calm, ticks: 99 })).toBeCloseTo(0.002, 12);
    expect(risk({ ...calm, pressure: 1 })).toBeCloseTo(0.003, 12);
    expect(risk({ ...calm, surrounding: 1 })).toBeCloseTo(0.002, 12);
    expect(risk({ ...calm, guarded: true })).toBeCloseTo(0.00025, 12);
  });
});

const Directions = { picks: Schema.Array(int(0, 4)) };
const vectors: ReadonlyArray<Velocity> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const velocities = (picks: ReadonlyArray<number>) => picks.map((i) => vectors[i] as Velocity);

describe("pressureOf", () => {
  it.prop(
    "stage-result-risk-pressure: 速度の分散は 0 以上 1 以下で、順番と左右の反転に依らない",
    Directions,
    ({ picks }) => {
      const v = velocities(picks);
      const p = pressureOf(v);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
      expect(pressureOf([...v].reverse())).toBeCloseTo(p, 12);
      expect(pressureOf(v.map(([x, y]) => [-x, -y] as const))).toBeCloseTo(p, 12);
    },
  );

  it.prop("全員が同じ動きなら 0", { pick: int(0, 4), n: int(0, 20) }, ({ pick, n }) => {
    expect(pressureOf(Array.from({ length: n }, () => vectors[pick] as Velocity))).toBeCloseTo(0, 12);
  });

  it("正面からぶつかる流れは 1、直角は 0.5、半分が止まると 0.25", () => {
    expect(
      pressureOf([
        [1, 0],
        [-1, 0],
      ]),
    ).toBe(1);
    expect(
      pressureOf([
        [0, 1],
        [0, -1],
      ]),
    ).toBe(1);
    expect(
      pressureOf([
        [1, 0],
        [0, 1],
      ]),
    ).toBe(0.5);
    expect(
      pressureOf([
        [1, 0],
        [0, 0],
      ]),
    ).toBe(0.25);
  });
});

describe("drawAt", () => {
  const Key = { seed: int(0, 1_000_000), tick: int(0, 5000), cell: int(0, 5000) };

  it.prop("crowd-movement-reproducible: 同じ鍵なら同じ値で、[0, 1) に入る", Key, ({ seed, tick, cell }) => {
    const x = drawAt(seed, tick, cell);
    expect(drawAt(seed, tick, cell)).toBe(x);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
  });

  it("crowd-movement-reproducible: 値は版をまたいで変わらない", () => {
    expect([drawAt(1, 2, 3), drawAt(20261231, 130, 640), drawAt(0, 0, 0)]).toEqual([
      0.7856410937383771, 0.16347118094563484, 0.3366690054535866,
    ]);
  });

  it("どの鍵の成分を変えても値は一様に散らばる", () => {
    const n = 20_000;
    for (const at of [(i: number) => drawAt(i, 7, 7), (i: number) => drawAt(7, i, 7), (i: number) => drawAt(7, 7, i)]) {
      const bins = Array.from({ length: 10 }, () => 0);
      for (let i = 0; i < n; i++) bins[Math.floor(at(i) * 10)]! += 1;
      for (const count of bins) expect(Math.abs(count - n / 10)).toBeLessThan(200);
    }
  });
});

describe("hazardOf の地形", () => {
  it.prop(
    "terrain-slope-fall-risk, terrain-slope-downhill-pressure: 足場が悪いほど、上の重みがかかるほど危ない",
    AnyExposure,
    (r) => {
      const e = exposure(r);
      expect(risk({ ...e, footing: e.footing + 0.5 })).toBeGreaterThanOrEqual(risk(e));
      expect(risk({ ...e, load: e.load + 0.5 })).toBeGreaterThanOrEqual(risk(e));
    },
  );

  it("足場と重みは、それぞれ掛け算で効く", () => {
    expect(hazardOf(hazard, { ...calm, footing: 2 })).toBeCloseTo(2 * hazardOf(hazard, calm), 10);
    expect(hazardOf(hazard, { ...calm, load: 0.5 })).toBeCloseTo(1.5 * hazardOf(hazard, calm), 10);
  });
});
