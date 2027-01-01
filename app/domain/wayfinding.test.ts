// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { person } from "./fixtures";
import { cellAt } from "./grid";
import { type Crossroad, FLOW_PEOPLE, flowsOf, followStep, mainPassage } from "./wayfinding";

const passage = (id: string, size: number) => ({
  id,
  name: id,
  cells: new Set(Array.from({ length: size }, (_, i) => i)),
  inbound: "north" as const,
});

describe("wayfinding: 大きな道", () => {
  it("pedestrian-behavior-familiar-route: いちばん大きい通路を選び、並べば組ごとに分かれる", () => {
    expect([0, 1].map((party) => mainPassage([passage("narrow", 1), passage("wide", 3)], party))).toEqual([
      "wide",
      "wide",
    ]);
    expect([0, 1, 2].map((party) => mainPassage([passage("a", 2), passage("b", 2)], party))).toEqual(["a", "b", "a"]);
    expect(mainPassage([], 0)).toBeNull();
  });
});

/* 5x3。中央下 (2, 2) から、上の左端へ向かう。上と左が前進、右は後退 */
const grid = { width: 5, height: 3 };
const at = cellAt(grid, 2, 2);
const [up, left, right] = [cellAt(grid, 2, 1), cellAt(grid, 1, 2), cellAt(grid, 3, 2)];
const field = Array.from({ length: 15 }, (_, c) => (c % 5) + Math.floor(c / 5));

/** from から to へ踏み出している人の群れ */
const walking = (count: number, from: number, to: number) =>
  Array.from({ length: count }, (_, id) => person(id, from, { toward: to }));

const follow = (people: ReturnType<typeof walking>, over: Partial<Crossroad> = {}) =>
  followStep(
    { grid, canStep: () => true, field, flows: flowsOf(grid, people), sees: () => true, full: () => false, ...over },
    at,
  );

const leftward = walking(FLOW_PEOPLE, right, at);

describe("wayfinding: 人の流れ", () => {
  it("pedestrian-behavior-follow-others: そのセルから踏み出している向きを数える", () => {
    expect([...flowsOf(grid, [...walking(2, right, at), person(9, left)])]).toEqual([[right, ["west", "west"]]]);
  });

  it("pedestrian-behavior-follow-others: 見える過半が向かう、前進できる方へ進む", () => {
    expect(follow(leftward)).toBe(left);
    expect(follow(walking(FLOW_PEOPLE, at, up))).toBe(up);
  });

  it("pedestrian-behavior-follow-others: 人数が足りないか、半分以下なら流れとみなさない", () => {
    expect(follow(walking(FLOW_PEOPLE - 1, right, at))).toBeNull();
    expect(follow([...leftward, ...walking(FLOW_PEOPLE, at, right)])).toBeNull();
    expect(follow(leftward, { sees: () => false })).toBeNull();
  });

  it("pedestrian-behavior-follow-others: 目的地から遠ざかる流れや、満員の先には続かない", () => {
    expect(follow(walking(FLOW_PEOPLE, at, right))).toBeNull();
    expect(follow(leftward, { full: (cell) => cell === left })).toBeNull();
  });

  it("pedestrian-behavior-follow-others: 分かれ道でなければ、流れに引かれない", () => {
    expect(follow(leftward, { canStep: (_, to) => to !== up })).toBeNull();
    // 横ばいの隣は前進に数えない
    const flat = field.map((steps, cell) => (cell === up ? (field[at] as number) : steps));
    expect(follow(leftward, { field: flat })).toBeNull();
  });
});
