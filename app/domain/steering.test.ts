// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { cellAt, neighbors, sizeOf } from "./grid";
import { distanceField, UNREACHABLE } from "./navigation";
import { canSee } from "./sight";
import { chooseStep, type Surroundings } from "./steering";
import { parseMap } from "./venue";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** 地図と混雑から、(x, y) にいる人の次の一歩を決める */
const scene = (
  rows: ReadonlyArray<string>,
  crowd: ReadonlyArray<readonly [x: number, y: number, count: number]> = [],
) => {
  const venue = parseMap(rows);
  const { grid, walls } = venue;
  const counts = new Map(crowd.map(([x, y, n]) => [cellAt(grid, x, y), n]));
  const canStep = (_: number, to: number) => !walls.has(to);
  return (x: number, y: number, overrides: Partial<Surroundings> = {}) => {
    const at = cellAt(grid, x, y);
    const next = chooseStep(
      {
        grid,
        canStep,
        field: distanceField(grid, canStep, venue.exits),
        sees: (cell) => canSee(grid, walls, at, cell, 8),
        crowd: (cell) => (counts.get(cell) ?? 0) - (cell === at ? 1 : 0),
        full: () => false,
        horizon: 8,
        preference: 0,
        came: null,
        ...overrides,
      },
      at,
    );
    return next === null ? null : ([next % grid.width, Math.floor(next / grid.width)] as const);
  };
};

describe("steering", () => {
  const plaza = ["SSSSSSS", ".......", ".......", ".......", ".......", "......."];
  const size = { width: 7, height: 6 };
  const ahead = [[3, 2, 6]] as const;

  it("pedestrian-behavior-see-and-steer: 空いていれば目的地へまっすぐ進む", () => {
    expect(scene(plaza)(3, 5)).toEqual([3, 4]);
  });

  it("pedestrian-behavior-see-and-steer: 正面の塊はぶつかる前に回り込む", () => {
    // 3 歩先に塊がある。隣はまだ空いているが、横へ出る
    expect(scene(plaza, ahead)(3, 5)).toEqual([2, 5]);
    expect(scene(plaza, ahead)(3, 5, { preference: 1 })).toEqual([4, 5]);
  });

  it("pedestrian-behavior-see-and-steer: 横へ出た後は、元の場所へ戻らない", () => {
    expect(scene(plaza, ahead)(3, 5, { came: cellAt(size, 2, 5) })).toEqual([4, 5]);
    // 前進なら、直前にいた場所でも進める
    expect(scene(plaza)(3, 5, { came: cellAt(size, 3, 4) })).toEqual([3, 4]);
  });

  it("pedestrian-behavior-see-and-steer: 視界より遠い塊には反応しない", () => {
    const sees = (cell: number) => canSee(size, new Set(), cellAt(size, 3, 5), cell, 1);
    expect(scene(plaza, ahead)(3, 5, { sees })).toEqual([3, 4]);
  });

  it("pedestrian-behavior-see-and-steer: 先読みの歩数より遠い塊には反応しない", () => {
    expect(scene(plaza, ahead)(3, 5, { horizon: 1 })).toEqual([3, 4]);
    expect(scene(plaza, ahead)(3, 5, { horizon: 2 })).toEqual([2, 5]);
  });

  it("pedestrian-behavior-blind-behind: 角の先の混雑は、見えるまで進路に影響しない", () => {
    // 右下からは左回りも上回りも同じ歩数。左回りの先が角の向こうで混んでいる
    const rows = ["S...", ".##.", ".##.", "...."];
    const clear = scene(rows);
    const jammed = scene(rows, [[0, 1, 9]]);
    for (const preference of [0, 1]) {
      expect(jammed(3, 3, { preference })).toEqual(clear(3, 3, { preference }));
    }
    expect(jammed(3, 3, { preference: 1 })).toEqual([2, 3]);
    expect(jammed(3, 3, { preference: 1, sees: () => true })).toEqual([3, 2]);
  });

  it("pedestrian-behavior-see-and-steer: 隣のすぐ先の塊も避ける", () => {
    expect(scene(plaza, [[3, 3, 6]])(3, 5)).toEqual([2, 5]);
  });

  it("pedestrian-behavior-see-and-steer: 先にすいた道が 1 本でもあれば、その道で見積もる", () => {
    // (2, 1) の上は混んでいるが、左へ抜ける道は空いている
    const corner = scene(["S..", "...", "..."], [[2, 0, 9]]);
    expect(corner(2, 2, { preference: 0 })).toEqual([2, 1]);
  });

  it("横や後ろは、満員の前進より得でなければ選ばない", () => {
    // 左は満員だが空いて見え、上は混んでいる。右へ戻る道は上より良いが左には劣る
    const fork = scene(["S...", "....", "...."], [[2, 0, 9]]);
    const full = (cell: number) => cell === cellAt({ width: 4, height: 3 }, 1, 1);
    expect(fork(2, 1, { full })).toEqual([2, 0]);
  });

  it("目的地にいれば、混んでいても目的地でない隣には出ない", () => {
    expect(scene(["S.", ".S"], [[0, 0, 9]])(0, 0)).toBeNull();
  });

  it("同じくらい良い道が複数あれば、好みの番号で選び分ける", () => {
    const step = scene(["S..", "...", "..."]);
    const chosen = [0, 1, 2, 3].map((preference) => step(2, 2, { preference }));
    expect(chosen).toEqual([
      [2, 1],
      [1, 2],
      [2, 1],
      [1, 2],
    ]);
  });

  it("満員の隣には踏み出さない。横がましでなければ待つ", () => {
    const lane = scene(["...S", "####"]);
    expect(lane(0, 0, { full: (cell) => cell === 1 })).toBeNull();
    const step = scene(plaza);
    expect(step(3, 5, { full: (cell) => cell === cellAt({ width: 7, height: 6 }, 3, 4) })).toBeNull();
  });

  it("後ろも同じ混雑を通るなら、戻らない", () => {
    expect(scene(["...S"], [[2, 0, 9]])(1, 0)).toEqual([2, 0]);
  });

  it("目的地にいれば、今より空いた隣の目的地へだけ寄る", () => {
    const gate = (here: number, side: number) =>
      scene(
        ["SS"],
        [
          [0, 0, here],
          [1, 0, side],
        ],
      )(0, 0);
    expect(gate(5, 0)).toEqual([1, 0]);
    expect(gate(1, 0)).toBeNull();
    expect(gate(3, 2)).toBeNull();
  });

  it("目的地へ行けなければ動かない", () => {
    expect(scene(["..#S"])(0, 0)).toBeNull();
  });

  it.prop(
    "混雑が無ければ、必ず目的地へ 1 歩近づく",
    { at: int(1, 29), preference: int(0, 7) },
    ({ at, preference }) => {
      const grid = { width: 6, height: 5 };
      const canStep = () => true;
      const field = distanceField(grid, canStep, [0]);
      const next = chooseStep(
        {
          grid,
          canStep,
          field,
          sees: () => true,
          crowd: () => 0,
          full: () => false,
          horizon: 8,
          preference,
          came: null,
        },
        at,
      );
      expect(field[next as number]).toBe((field[at] as number) - 1);
    },
  );

  it.prop(
    "どんな混雑でも、行ける隣を選び、満員と直前の場所への後戻りはしない",
    {
      walls: Schema.Array(int(0, 29)),
      counts: Schema.Array(int(0, 9)),
      at: int(0, 29),
      preference: int(0, 7),
      came: int(0, 29),
    },
    ({ walls, counts, at, preference, came }) => {
      const grid = { width: 6, height: 5 };
      const blocked = new Set(walls.filter((c) => c !== at));
      const canStep = (_: number, to: number) => !blocked.has(to);
      const field = distanceField(grid, canStep, [0]);
      const full = (cell: number) => (counts[cell] ?? 0) >= 8;
      const next = chooseStep(
        { grid, canStep, field, sees: () => true, crowd: (c) => counts[c] ?? 0, full, horizon: 8, preference, came },
        at,
      );
      expect(sizeOf(grid)).toBe(30);
      if (next === null) return;
      expect(field[at]).not.toBe(UNREACHABLE);
      expect(neighbors(grid, at)).toContain(next);
      expect(blocked.has(next) || full(next)).toBe(false);
      if (next === came) expect(field[next] as number).toBeLessThan(field[at] as number);
    },
  );
});
