// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { stageOf } from "./fixtures";
import { distanceBetween, sizeOf } from "./grid";
import { routesFor } from "./routes";
import { emptyLayout } from "./stage";
import type { Passage } from "./venue";

const rows = ["..........", "..........", "..........", "....S....."];
const passage = (id: string, cells: ReadonlyArray<number>): Passage => ({
  id,
  name: id,
  cells: new Set(cells),
  inbound: "north",
});

describe("routes", () => {
  it("pedestrian-behavior-familiar-route: こだわる通路のほかには、どの通路にも入らない", () => {
    const stage = stageOf(rows, {}, [passage("a", [11]), passage("b", [13]), passage("c", [15])]);
    const way = routesFor(stage, emptyLayout, new Set()).via.get("a");
    expect([way?.canStep(1, 11), way?.canStep(3, 13), way?.canStep(5, 15)]).toEqual([true, false, false]);
  });

  it.prop(
    "pedestrian-behavior-imitate-breach: 越えたくなるのは、規制した通路の外側 3 歩以内",
    { cells: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 29 }))) },
    ({ cells }) => {
      const stage = stageOf(rows, {}, [passage("a", cells)]);
      const { grid } = stage.venue;
      const { nearClosed } = routesFor(stage, emptyLayout, new Set(["a"]));
      const expected = Array.from({ length: sizeOf(grid) }, (_, c) => c).filter(
        (c) => !cells.includes(c) && cells.some((s) => distanceBetween(grid, c, s) <= 3),
      );
      expect([...nearClosed]).toEqual(expected);
    },
  );
});
