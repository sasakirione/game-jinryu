// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Person } from "./crowd";
import { ordinary } from "./fixtures";
import { halted, phaseOf, phasesBy, velocitiesByCell } from "./phase";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const Moment = { tick: int(0, 5000), distance: int(0, 200), delay: int(1, 10), half: int(1, 10) };
const thresholds = { onsetDensity: 5, turbulence: 3 };

describe("halted", () => {
  it.prop("crowd-danger-stop-and-go: 止まる波は delay 刻で 1 歩だけ後ろ (目的地の反対) へ伝わる", Moment, (m) => {
    const wave = { delay: m.delay, period: m.half * 2 };
    expect(halted(wave, m.tick + m.delay, m.distance + 1)).toBe(halted(wave, m.tick, m.distance));
  });

  it.prop("crowd-danger-stop-and-go: どの場所も周期の前半は進み、後半は止まる", Moment, (m) => {
    const wave = { delay: m.delay, period: m.half * 2 };
    const cycle = Array.from({ length: wave.period }, (_, i) => halted(wave, m.tick + i, m.distance));
    expect(cycle.filter(Boolean)).toHaveLength(m.half);
    expect(halted(wave, m.tick + wave.period, m.distance)).toBe(halted(wave, m.tick, m.distance));
  });

  it("目的地では刻 0 から進み、半周期で止まる", () => {
    const wave = { delay: 2, period: 4 };
    expect([0, 1, 2, 3, 4].map((tick) => halted(wave, tick, 0))).toEqual([false, false, true, true, false]);
    expect([0, 1, 2, 3].map((tick) => halted(wave, tick, 1))).toEqual([true, true, false, false]);
  });
});

describe("phaseOf", () => {
  const Cell = { density: int(0, 20), pressure: int(0, 100) };

  it.prop("基準より空いていれば、動きがどれだけ乱れても自由に歩ける", Cell, ({ density, pressure }) => {
    expect(phaseOf(thresholds, density % 5, pressure / 100)).toBe("free");
  });

  it.prop("crowd-danger-turbulence: 人が増えても、乱れが増えても、穏やかな相へは戻らない", Cell, (c) => {
    const rank = { free: 0, wave: 1, turbulent: 2 };
    const at = (density: number, pressure: number) => rank[phaseOf(thresholds, density, pressure)];
    const pressure = c.pressure / 100;
    expect(at(c.density + 1, pressure)).toBeGreaterThanOrEqual(at(c.density, pressure));
    expect(at(c.density, Math.min(1, pressure + 0.1))).toBeGreaterThanOrEqual(at(c.density, pressure));
  });

  it("基準以上は波、密度 × 乱れが基準に達したら乱流", () => {
    expect(phaseOf(thresholds, 4, 1)).toBe("free");
    expect(phaseOf(thresholds, 5, 0)).toBe("wave");
    expect(phaseOf(thresholds, 5, 0.59)).toBe("wave");
    expect(phaseOf(thresholds, 6, 0.5)).toBe("turbulent");
  });
});

describe("velocitiesByCell", () => {
  const person = (at: number, toward: number | null): Person => ({
    at,
    toward,
    progress: 0,
    pace: 30,
    came: null,
    bound: false,
    id: 0,
    ...ordinary(0),
  });

  it("占めているセルごとに、出発セルの座標を集める", () => {
    const grid = { width: 3, height: 2 };
    const byCell = velocitiesByCell(grid, [person(0, 1), person(4, 1), person(1, null)]);
    expect([...byCell]).toEqual([
      [
        1,
        [
          [0, 0],
          [1, 1],
          [1, 0],
        ],
      ],
    ]);
  });
});

describe("phasesBy", () => {
  const person = (at: number, toward: number | null): Person => ({
    at,
    toward,
    progress: 0,
    pace: 30,
    came: null,
    bound: false,
    id: 0,
    ...ordinary(0),
  });

  it("crowd-danger-turbulence: 占めているセルごとに、人数と動きの乱れから相を決める", () => {
    const grid = { width: 3, height: 1 };
    const clash = [...Array.from({ length: 3 }, () => person(0, 1)), ...Array.from({ length: 3 }, () => person(2, 1))];
    const still = Array.from({ length: 5 }, () => person(0, null));
    expect([...phasesBy(grid, thresholds, [...clash, ...still])]).toEqual([
      [1, "turbulent"],
      [0, "wave"],
    ]);
  });
});
