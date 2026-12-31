// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { evaluate, type Performance } from "./evaluation";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const perf: Performance = {
  tick: 200,
  parTicks: 100,
  personTicks: 1000,
  crowdedTicks: 250,
  turnedAway: 20,
  expected: 100,
  placed: 3,
  placeable: 12,
};

describe("evaluation", () => {
  it("stage-result-clear: 速さ・満足度・費用と総合点を出す", () => {
    expect(evaluate(perf)).toEqual({ speed: 50, satisfaction: 60, cost: 75, total: 62 });
  });

  it("人がいなければ混雑の不満は無い", () => {
    expect(evaluate({ ...perf, personTicks: 0, crowdedTicks: 0, expected: 0, turnedAway: 0 }).satisfaction).toBe(100);
    expect(evaluate({ ...perf, placeable: 0, placed: 0 }).cost).toBe(100);
  });

  it.prop(
    "どの点も 0 から 100",
    { tick: int(1, 10000), crowded: int(0, 1000), turned: int(0, 100), placed: int(0, 12) },
    (a) => {
      const score = evaluate({
        ...perf,
        tick: a.tick,
        crowdedTicks: a.crowded,
        turnedAway: a.turned,
        placed: a.placed,
      });
      for (const value of Object.values(score)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    },
  );

  it.prop("遅いほど、混むほど、置くほど点は上がらない", { a: int(1, 500), b: int(1, 500) }, ({ a, b }) => {
    const [low, high] = a <= b ? [a, b] : [b, a];
    expect(evaluate({ ...perf, tick: high }).speed).toBeLessThanOrEqual(evaluate({ ...perf, tick: low }).speed);
    expect(evaluate({ ...perf, crowdedTicks: high }).satisfaction).toBeLessThanOrEqual(
      evaluate({ ...perf, crowdedTicks: low }).satisfaction,
    );
    expect(evaluate({ ...perf, placeable: 500, placed: high }).cost).toBeLessThanOrEqual(
      evaluate({ ...perf, placeable: 500, placed: low }).cost,
    );
  });
});
