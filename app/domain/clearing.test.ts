// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { stepAway, yieldDelay } from "./clearing";
import { distanceBetween, neighbors } from "./grid";

const grid = { width: 6, height: 5 };
const cell = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 29 }));
const cells = Schema.Array(cell).check(Schema.isMaxLength(8));

describe("clearing", () => {
  it("pedestrian-behavior-keep-spot: 渋る刻数は、催しの間は 10〜30 秒、後は 5 秒まで", () => {
    expect([yieldDelay(0, true), yieldDelay(0.5, true), yieldDelay(1, true)]).toEqual([40, 80, 120]);
    expect([yieldDelay(0, false), yieldDelay(0.5, false), yieldDelay(1, false)]).toEqual([0, 10, 20]);
  });

  it.prop(
    "pedestrian-behavior-keep-spot: 退く先は、行けて空きがあり、いちばん近い警備員からいちばん遠ざかる隣",
    { at: cell, guards: cells.check(Schema.isMinLength(1)), blocked: cells, crowded: cells },
    ({ at, guards, blocked, crowded }) => {
      const canStep = (_: number, to: number) => !blocked.includes(to);
      const full = (c: number) => crowded.includes(c);
      const toExit = Array.from({ length: 30 }, (_, c) => c);
      const distance = (c: number) => Math.min(...guards.map((g) => distanceBetween(grid, g, c)));
      const open = neighbors(grid, at).filter((n) => canStep(at, n) && !full(n) && distance(n) > distance(at));
      const next = stepAway({ grid, canStep, guards, full, toExit }, at);
      if (open.length === 0) expect(next).toBeNull();
      else {
        const best = Math.max(...open.map(distance));
        expect(next).toBe(Math.min(...open.filter((n) => distance(n) === best)));
      }
    },
  );
});
