// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { clearDay, stageOf } from "../domain/fixtures";
import { sizeOf } from "../domain/grid";
import { apply, Command, start } from "../domain/session";
import { emptyLayout } from "../domain/stage";
import { click, Tool } from "./model";
import { stockOf } from "./rail";
import { darkCellsOf, smokyCellsOf } from "./visibility";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const stage = stageOf(["......", ".#...."], {
  visibility: {
    ...clearDay,
    duskTick: 5,
    litCells: new Set([0]),
    lampRadius: 1,
    smoke: { toward: "south", startTick: 0, ticksPerCell: 1, reach: 1 },
  },
  limits: { fences: 4, guards: 2, lamps: 3, screens: 1 },
});
const planning = start(stage);

describe("view: 暗がりと煙", () => {
  it("visibility-player-lighting: 建物を除き、街灯と照明の届かない所が暗い", () => {
    expect(darkCellsOf(stage, emptyLayout, 5)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11]);
    expect(darkCellsOf(stage, { ...emptyLayout, lamps: [3] }, 5)).toEqual([1, 5, 6, 8, 10, 11]);
    expect(darkCellsOf(stage, emptyLayout, 4)).toEqual([]);
  });

  it("visibility-firework-smoke: 煙がかかっている所", () => {
    expect(smokyCellsOf(stage, 0)).toEqual([]);
    expect(smokyCellsOf(stage, 1)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it.prop("照明を増やしても、暗い所は増えない", { lamps: Schema.Array(int(0, sizeOf(stage.venue.grid) - 1)) }, (c) => {
    const before = new Set(darkCellsOf(stage, emptyLayout, 9));
    for (const cell of darkCellsOf(stage, { ...emptyLayout, lamps: c.lamps }, 9)) expect(before.has(cell)).toBe(true);
  });
});

describe("view: 照明と目隠しの道具", () => {
  it.each([
    [Tool.Lamp(), "lamp"],
    [Tool.Screen(), "screen"],
  ] as const)("visibility-player-lighting: 計画中に選んで置く", (tool, piece) => {
    expect(click(planning, tool, 3)).toEqual({ tool, command: Command.Toggle({ piece, cell: 3 }) });
    const opened = Result.getOrThrow(apply(planning, Command.Open()));
    expect(click(opened, tool, 3).command).toBeNull();
  });

  it("持っている舞台だけ、残りの数を出す", () => {
    if (planning._tag !== "Planning") throw new Error("計画中ではない");
    const placed = { ...planning, layout: { ...emptyLayout, lamps: [2], screens: [3] } };
    expect(stockOf(placed).slice(2)).toEqual([
      { tool: Tool.Lamp(), name: "照明", placed: 1, limit: 3 },
      { tool: Tool.Screen(), name: "目隠し", placed: 1, limit: 1 },
    ]);
  });
});
