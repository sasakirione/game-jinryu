/* どの舞台にも求めること。舞台を足すと自動で対象になる */
// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { cellsIn, type Rect } from "../domain/venue";
import { housesOf } from "../view/scenery";
import { catalog } from "./index";

describe("舞台の一覧", () => {
  it("舞台の id は重ならない", () => {
    expect(new Set(catalog.map(({ stage }) => stage.id)).size).toBe(catalog.length);
  });

  it.each(catalog)("$stage.name: 背景の道は、規制できる通路と一致する", ({ stage, look }) => {
    const { towns, crossings } = look.scenery;
    const roads = [...towns.flatMap((town) => town.roads), ...crossings].map((road) => road.name);
    expect(roads).toEqual(stage.venue.passages.map((passage) => passage.name));
  });

  it.each(catalog)("$stage.name: 家を描く場所は通れない", ({ stage, look }) => {
    const { grid, walls } = stage.venue;
    const covered = look.scenery.towns.flatMap(housesOf).flatMap((h) => {
      const x = Math.floor(h.x0);
      const y = Math.floor(h.y0);
      return cellsIn(grid, { x, y, width: Math.ceil(h.x1) - x, height: Math.ceil(h.y1) - y });
    });
    expect(covered.filter((cell) => !walls.has(cell))).toEqual([]);
  });

  it.each(catalog)("$stage.name: 水の上の通れる場所には床があり、屋台は通れない", ({ stage, look }) => {
    const { grid, walls } = stage.venue;
    const { waters, floors, stalls } = look.scenery;
    const cellsOf = (rects: ReadonlyArray<Rect>) => new Set(rects.flatMap((rect) => cellsIn(grid, rect)));
    const floored = cellsOf(floors);
    const wet = [...cellsOf(waters.map((water) => water.rect))];
    expect(wet.filter((cell) => !walls.has(cell) && !floored.has(cell))).toEqual([]);
    expect([...cellsOf(stalls)].filter((cell) => !walls.has(cell))).toEqual([]);
  });
});
