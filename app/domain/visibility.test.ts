// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { clearDay, stageOf } from "./fixtures";
import { cellAt, distanceBetween, sizeOf } from "./grid";
import { canSee } from "./sight";
import type { Layout, Stage } from "./stage";
import { emptyLayout } from "./stage";
import {
  denseCells,
  isDark,
  isSmoky,
  paceIn,
  type Smoke,
  seesThrough,
  sightRange,
  type Visibility,
} from "./visibility";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const grid = { width: 8, height: 6 };
const rows = Array.from({ length: grid.height }, () => ".".repeat(grid.width));
const cell = int(0, sizeOf(grid) - 1);
const cells = Schema.Array(cell);
const heading = Schema.Literals(["north", "south", "east", "west"]);

const nightly = (overrides: Partial<Visibility> = {}): Stage =>
  stageOf(rows, { visibility: { ...clearDay, duskTick: 10, ...overrides } });
const lamps = (...at: ReadonlyArray<number>): Layout => ({ ...emptyLayout, lamps: at });

describe("暗さ", () => {
  it.prop("日が暮れる前はどこも暗くない", { tick: int(0, 9), at: cell }, ({ tick, at }) => {
    expect(isDark(nightly(), emptyLayout, tick, at)).toBe(false);
  });

  it.prop(
    "visibility-player-lighting: 日が暮れた後、照明から届く範囲と元から明るい場所だけが暗くない",
    { tick: int(10, 40), at: cell, lamp: cell, street: cells, radius: int(0, 6) },
    ({ tick, at, lamp, street, radius }) => {
      const stage = nightly({ litCells: new Set(street), lampRadius: radius });
      const lit = street.includes(at) || distanceBetween(grid, lamp, at) <= radius;
      expect(isDark(stage, lamps(lamp), tick, at)).toBe(!lit);
    },
  );

  it.prop(
    "visibility-dark-slower: 暗い所の歩みは割合の分だけ遅く、止まりはしない",
    { pace: int(1, 100), percent: int(1, 100), at: cell },
    ({ pace, percent, at }) => {
      const stage = nightly({ darkPacePercent: percent });
      expect(paceIn(stage, emptyLayout, 0, at, pace)).toBe(pace);
      const slowed = paceIn(stage, emptyLayout, 10, at, pace);
      expect(slowed).toBe(Math.max(1, Math.floor((pace * percent) / 100)));
      expect(slowed).toBeLessThanOrEqual(pace);
    },
  );
});

describe("煙", () => {
  const smoke: Smoke = { toward: "south", startTick: 4, ticksPerCell: 3, reach: 4 };

  it("visibility-firework-smoke: 風上の端から風下へ、時間とともに広がって止まる", () => {
    const stage = nightly({ smoke });
    const depth = (tick: number) =>
      Array.from({ length: grid.height }, (_, y) => y).filter((y) => isSmoky(stage, tick, cellAt(grid, 0, y))).length;
    expect([0, 4, 6, 7, 10, 16, 99].map(depth)).toEqual([0, 0, 0, 1, 2, 4, 4]);
  });

  it("風向きごとに、風上の端から順にかかる", () => {
    const first = (toward: Smoke["toward"]) => {
      const stage = nightly({ smoke: { ...smoke, toward, reach: 1 } });
      return Array.from({ length: sizeOf(grid) }, (_, c) => c).filter((c) => isSmoky(stage, 99, c));
    };
    expect(first("south")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(first("north")).toEqual([40, 41, 42, 43, 44, 45, 46, 47]);
    expect(first("east")).toEqual([0, 8, 16, 24, 32, 40]);
    expect(first("west")).toEqual([7, 15, 23, 31, 39, 47]);
  });

  it.prop(
    "一度かかった場所は煙の中のまま",
    { toward: heading, at: cell, tick: int(0, 60), later: int(0, 60) },
    ({ toward, at, tick, later }) => {
      const stage = nightly({ smoke: { ...smoke, toward } });
      if (isSmoky(stage, tick, at)) expect(isSmoky(stage, tick + later, at)).toBe(true);
    },
  );

  it.prop("煙が無い舞台では、どこも煙らない", { at: cell, tick: int(0, 60) }, ({ at, tick }) => {
    expect(isSmoky(nightly(), tick, at)).toBe(false);
  });
});

describe("見通せる距離", () => {
  const smoke: Smoke = { toward: "south", startTick: 0, ticksPerCell: 1, reach: 2 };

  it("visibility-firework-smoke: 明るい所、暗い所、煙の中の順に短くなる", () => {
    const stage = nightly({ smoke, darkSight: 5, smokeSight: 3 });
    const clear = cellAt(grid, 0, 5);
    const smoky = cellAt(grid, 0, 0);
    expect(sightRange(stage, emptyLayout, 0, clear)).toBe(stage.rules.sightRadius);
    expect(sightRange(stage, emptyLayout, 20, clear)).toBe(5);
    expect(sightRange(stage, emptyLayout, 20, smoky)).toBe(3);
    // 煙は明るくても見通しを奪う
    expect(sightRange(stage, lamps(smoky), 20, smoky)).toBe(3);
  });
});

describe("人垣", () => {
  it.prop(
    "人垣は、決めた人数以上のセル",
    { people: Schema.Array(Schema.Tuple([cell, int(0, 9)])), blocking: int(1, 9) },
    ({ people, blocking }) => {
      const density = new Map(people);
      const dense = denseCells(density, blocking);
      expect([...dense].sort()).toEqual(
        [...density]
          .filter(([, n]) => n >= blocking)
          .map(([c]) => c)
          .sort(),
      );
    },
  );

  it.prop("人垣が無ければ、距離だけで決まる", { a: cell, b: cell, range: int(0, 10) }, ({ a, b, range }) => {
    expect(seesThrough(grid, new Set(), a, b, range)).toBe(canSee(grid, new Set(), a, b, range));
  });

  it.prop(
    "人垣が増えても、見えなかった所は見えるようにならない",
    { a: cell, b: cell, dense: cells, more: cell },
    ({ a, b, dense, more }) => {
      if (!seesThrough(grid, new Set(dense), a, b, 10)) {
        expect(seesThrough(grid, new Set([...dense, more]), a, b, 10)).toBe(false);
      }
    },
  );

  it("visibility-blocked-by-crowd: 間の人垣は視線をさえぎり、人垣そのものは見える", () => {
    const at = (x: number) => cellAt(grid, x, 0);
    expect(seesThrough(grid, new Set([at(2)]), at(0), at(4), 8)).toBe(false);
    expect(seesThrough(grid, new Set([at(2)]), at(0), at(2), 8)).toBe(true);
  });
});
