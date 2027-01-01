// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { againstFlow, type Heading, headingBetween, nextDirection, type OneWayPassage, opposite } from "./flow";
import { neighbors, sizeOf } from "./grid";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const headings = ["north", "south", "east", "west"] as const;

/*
 * 0 1 2
 * 3 4 5
 * 6 7 8
 */
const grid = { width: 3, height: 3 };
const row = new Set([3, 4, 5]);
const way = (direction: "inbound" | "outbound"): OneWayPassage => ({ cells: row, inbound: "east", direction });

describe("flow", () => {
  it("隣へ踏み出す向き", () => {
    expect([1, 3, 5, 7].map((to) => headingBetween(grid, 4, to))).toEqual(["north", "west", "east", "south"]);
  });

  it("幅 1 の会場でも上下を取り違えない", () => {
    expect(headingBetween({ width: 1, height: 3 }, 1, 2)).toBe("south");
    expect(headingBetween({ width: 1, height: 3 }, 1, 0)).toBe("north");
  });

  it("flow-control-one-way: 行き専用は行きと逆の向きだけを止める", () => {
    expect(againstFlow(grid, way("inbound"), 4, 3)).toBe(true);
    expect(againstFlow(grid, way("inbound"), 4, 5)).toBe(false);
    expect(againstFlow(grid, way("inbound"), 4, 1)).toBe(false);
    expect(againstFlow(grid, way("outbound"), 4, 5)).toBe(true);
    expect(againstFlow(grid, way("outbound"), 4, 3)).toBe(false);
  });

  it("flow-control-one-way: 出入りの一歩にも向きが掛かり、通路の外には掛からない", () => {
    const short: OneWayPassage = { cells: new Set([4]), inbound: "east", direction: "inbound" };
    expect(againstFlow(grid, short, 5, 4)).toBe(true);
    expect(againstFlow(grid, short, 4, 3)).toBe(true);
    expect(againstFlow(grid, short, 1, 0)).toBe(false);
  });

  it("flow-control-plan-one-way: 指定なし、行き専用、帰り専用の順に変わる", () => {
    expect(nextDirection(null)).toBe("inbound");
    expect(nextDirection("inbound")).toBe("outbound");
    expect(nextDirection("outbound")).toBe(null);
  });

  it.prop("逆の逆は元の向き", { heading: Schema.Literals(headings) }, ({ heading }) => {
    expect(opposite(heading)).not.toBe(heading);
    expect(opposite(opposite(heading))).toBe(heading);
  });

  it.prop(
    "行き専用と帰り専用は、同じ一歩の往復を入れ替える",
    { from: int(0, 8), pick: int(0, 3) },
    ({ from, pick }) => {
      const beside = neighbors(grid, from);
      const to = beside[pick % beside.length] as number;
      expect(from).toBeLessThan(sizeOf(grid));
      expect(againstFlow(grid, way("inbound"), from, to)).toBe(againstFlow(grid, way("outbound"), to, from));
    },
  );

  it.prop(
    "戻る一歩の向きは逆",
    { from: int(0, 8), pick: int(0, 3), inbound: Schema.Literals(headings) },
    ({ from, pick }) => {
      const beside = neighbors(grid, from);
      const to = beside[pick % beside.length] as number;
      expect(headingBetween(grid, to, from)).toBe(opposite(headingBetween(grid, from, to) as Heading));
    },
  );
});
