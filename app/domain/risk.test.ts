// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { dangerOf } from "./risk";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const counts = Schema.Array(Schema.Tuple([int(0, 20), int(0, 12)]));

describe("dangerOf", () => {
  it.prop(
    "危ないのは基準以上の場所だけで、続いた刻数は 1 ずつ増える",
    { previous: counts, density: counts, onset: int(1, 8) },
    (a) => {
      const previous = new Map(a.previous);
      const density = new Map(a.density);
      const danger = dangerOf(previous, density, a.onset);
      expect([...danger.keys()]).toEqual([...density].filter(([, n]) => n >= a.onset).map(([cell]) => cell));
      for (const [cell, ticks] of danger) expect(ticks).toBe((previous.get(cell) ?? 0) + 1);
    },
  );
});
