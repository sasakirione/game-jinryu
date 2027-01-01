// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { densityOf, occupiedBy, type Person } from "./crowd";
import { ordinary, stageOf } from "./fixtures";
import type { OneWays } from "./flow";
import { pressureOf } from "./hazard";
import { velocitiesByCell } from "./phase";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout } from "./stage";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

// 上の道が近道、下は遠回り。西の端が駅、東の端が観覧場所
const passage = { id: "top", name: "上の道", cells: new Set([1, 2, 3, 4, 5]), inbound: "east" as const };
const base = stageOf(["S.....v", ".#####.", "......."], { audience: 0, dismissalTick: 0, inboundUntil: 1000 }, [
  passage,
]);
const stage = { ...base, rules: { ...base.rules, hazard: { ...base.rules.hazard, ratePerTick: 0 } } };

const person = (id: number, at: number, bound: boolean): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: 30,
  came: null,
  bound,
  ...ordinary(id),
});

/** 通路の西に会場へ向かう人、東に帰る人 */
const meeting = (count: number): ReadonlyArray<Person> => [
  ...Array.from({ length: count }, (_, i) => person(i, 1, true)),
  ...Array.from({ length: count }, (_, i) => person(100 + i, 5, false)),
];

interface Peak {
  readonly density: number;
  readonly pressure: number;
}

const collide = (count: number, oneWays: OneWays, ticks: number): Peak => {
  let state: SimState = { ...openVenue(stage, { ...emptyLayout, oneWays }), people: meeting(count) };
  let peak: Peak = { density: 0, pressure: 0 };
  for (let i = 0; i < ticks; i++) {
    state = step(stage, state);
    const inside = (cell: number) => passage.cells.has(cell);
    const density = densityOf(state.people.filter((p) => inside(occupiedBy(p))));
    const pressures = [...velocitiesByCell(stage.venue.grid, state.people)]
      .filter(([cell]) => inside(cell))
      .map(([, v]) => pressureOf(v));
    peak = {
      density: Math.max(peak.density, ...density.values()),
      pressure: Math.max(peak.pressure, ...pressures),
    };
  }
  return peak;
};

describe("行きと帰りの衝突", () => {
  const twoWay: OneWays = new Map();
  const oneWay: OneWays = new Map([["top", "outbound"]]);

  it("crowd-danger-opposing-flows: ぶつかる通路では、密度と圧力が一方通行より高くなる", () => {
    const clash = collide(6, twoWay, 300);
    const ordered = collide(6, oneWay, 300);
    expect(clash.density).toBeGreaterThan(ordered.density);
    expect(clash.pressure).toBeGreaterThan(ordered.pressure);
  });

  it.prop(
    "crowd-danger-opposing-flows: 一方通行の通路では、逆向きに歩く人がいない",
    { count: int(1, 8), ticks: int(1, 300), seed: int(0, 1000) },
    ({ count, ticks, seed }) => {
      const seeded = { ...stage, seed };
      let state: SimState = { ...openVenue(seeded, { ...emptyLayout, oneWays: oneWay }), people: meeting(count) };
      for (let i = 0; i < ticks; i++) {
        state = step(seeded, state);
        for (const p of state.people) {
          if (p.toward !== null && passage.cells.has(p.at) && passage.cells.has(p.toward)) {
            expect(p.toward).toBe(p.at - 1);
          }
        }
      }
    },
  );
});
