// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Person } from "./crowd";
import { clearDay, noShow, stageOf } from "./fixtures";
import { betterViewFrom, hasGoodView, isFork, isLocal, isScreened, isWatching, leaningOf, wanderingOf } from "./gaze";
import { cellAt, distanceBetween, neighbors, sizeOf } from "./grid";
import { distanceField } from "./navigation";
import { emptyLayout, type Layout, type Stage } from "./stage";
import type { ShowView, Visibility } from "./visibility";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const grid = { width: 7, height: 6 };
const rows = Array.from({ length: grid.height }, () => ".".repeat(grid.width));
const cell = int(0, sizeOf(grid) - 1);
const cells = Schema.Array(cell);
const at = (x: number, y: number) => cellAt(grid, x, y);
const open = () => true;

const show: ShowView = { ...noShow, toward: "north", reach: 3, peopleWall: 4, screenRadius: 1, crush: 3 };
const staged = (overrides: Partial<ShowView> = {}, visibility: Partial<Visibility> = {}): Stage =>
  stageOf(rows, { dismissalTick: 10, visibility: { ...clearDay, ...visibility, show: { ...show, ...overrides } } });
const screens = (...screens: ReadonlyArray<number>): Layout => ({ ...emptyLayout, screens });

const person = (id: number, where: number, toward: number | null = null): Person => ({
  id,
  at: where,
  toward,
  progress: 0,
  pace: 30,
  came: null,
  bound: false,
});

describe("土地勘", () => {
  it.prop("同じ舞台の同じ人は、いつも同じ", { id: int(0, 10_000) }, ({ id }) => {
    const stage = staged({}, { localShare: 0.5 });
    expect(isLocal(stage, id)).toBe(isLocal(stage, id));
  });

  it.prop("割合が 0 なら誰も持たず、1 なら全員が持つ", { id: int(0, 10_000) }, ({ id }) => {
    expect(isLocal(staged({}, { localShare: 0 }), id)).toBe(false);
    expect(isLocal(staged({}, { localShare: 1 }), id)).toBe(true);
  });

  it("舞台の種が違えば、土地勘、迷い方、見物する人の顔ぶれが変わる", () => {
    const where = at(2, 2);
    const base = staged({ vistas: new Set([where]), watcherShare: 0.5 }, { localShare: 0.5, hesitate: 0.5 });
    const traits = (seed: number) => {
      const stage = { ...base, seed };
      return Array.from({ length: 200 }, (_, id) => [
        isLocal(stage, id),
        wanderingOf(stage, 1, id),
        isWatching(stage, emptyLayout, 0, person(id, where)),
      ]);
    };
    const [a, b] = [traits(0), traits(2 ** 24)];
    for (const i of [0, 1, 2]) expect(a.map((t) => t[i])).not.toEqual(b.map((t) => t[i]));
  });

  it("持つ人の数は、割合に近い", () => {
    const stage = staged({}, { localShare: 0.3 });
    const count = Array.from({ length: 2000 }, (_, id) => isLocal(stage, id)).filter(Boolean).length;
    expect(count).toBeGreaterThan(500);
    expect(count).toBeLessThan(700);
  });
});

describe("分かれ道", () => {
  it.prop("目的地に近づく隣が 2 つ以上ある所", { goal: cell, from: cell }, ({ goal, from }) => {
    const field = distanceField(grid, open, [goal]);
    const forward = neighbors(grid, from).filter((n) => (field[n] as number) < (field[from] as number));
    expect(isFork(grid, open, field, from)).toBe(forward.length >= 2);
  });

  it("目的地までの歩数が同じ隣は、近づく道に数えない", () => {
    const level = Array.from({ length: sizeOf(grid) }, () => 3);
    expect(isFork(grid, open, level, at(1, 1))).toBe(false);
  });

  it("踏み出せない向きは数えない", () => {
    const canStep = (_: number, to: number) => to !== at(1, 0);
    const field = distanceField(grid, canStep, [at(0, 0)]);
    expect(isFork(grid, open, distanceField(grid, open, [at(0, 0)]), at(1, 1))).toBe(true);
    expect(isFork(grid, canStep, field, at(1, 1))).toBe(false);
  });
});

describe("周りの流れ", () => {
  const here = at(3, 3);

  it("visibility-lost-after-dark: 周りでいちばん多くの人が向かう方へ一歩ずれる", () => {
    const people = [person(1, at(3, 2), at(2, 2)), person(2, here, at(2, 3)), person(3, at(4, 3), at(4, 2))];
    expect(leaningOf(grid, people, here)).toBe(at(2, 3));
  });

  it("離れた人と、立っている人は数えない", () => {
    const people = [person(1, at(3, 1), at(2, 1)), person(2, at(2, 2), at(1, 2)), person(3, at(3, 2))];
    expect(leaningOf(grid, people, here)).toBeNull();
  });

  it("会場の外へ向かう流れはたどらない", () => {
    expect(leaningOf(grid, [person(1, at(1, 0), at(0, 0))], at(0, 0))).toBeNull();
    expect(leaningOf(grid, [person(1, at(5, 0), at(6, 0))], at(6, 0))).toBeNull();
    expect(leaningOf(grid, [person(1, at(0, 1), at(0, 0))], at(0, 0))).toBeNull();
    expect(leaningOf(grid, [person(1, at(0, 4), at(0, 5))], at(0, 5))).toBeNull();
  });

  it.prop("選ぶのは隣のセルだけ", { people: Schema.Array(Schema.Tuple([cell, cell])), from: cell }, (c) => {
    const people = c.people.map(([where, to], id) =>
      person(id, where, neighbors(grid, where)[to % neighbors(grid, where).length] as number),
    );
    const next = leaningOf(grid, people, c.from);
    if (next !== null) expect(neighbors(grid, c.from)).toContain(next);
  });
});

describe("迷い", () => {
  it.prop("同じ人の同じ刻は同じ迷い方", { tick: int(0, 500), id: int(0, 5000) }, ({ tick, id }) => {
    const stage = staged({}, { hesitate: 0.3, follow: 0.4 });
    expect(wanderingOf(stage, tick, id)).toBe(wanderingOf(stage, tick, id));
  });

  it.prop("割合の両端では、迷い方が決まる", { tick: int(0, 500), id: int(0, 5000) }, ({ tick, id }) => {
    expect(wanderingOf(staged({}, { hesitate: 1, follow: 0 }), tick, id)).toBe("hesitate");
    expect(wanderingOf(staged({}, { hesitate: 0, follow: 1 }), tick, id)).toBe("follow");
    expect(wanderingOf(staged({}, { hesitate: 0, follow: 0 }), tick, id)).toBe("decide");
  });

  it("刻と人で迷い方が変わり、割合に近い", () => {
    const stage = staged({}, { hesitate: 0.3, follow: 0.4 });
    const of = (kind: string) =>
      Array.from({ length: 3000 }, (_, i) => wanderingOf(stage, i % 50, Math.floor(i / 50))).filter((w) => w === kind)
        .length / 3000;
    expect(of("hesitate")).toBeCloseTo(0.3, 1);
    expect(of("follow")).toBeCloseTo(0.4, 1);
  });
});

describe("目隠し", () => {
  it.prop(
    "目隠しから届く所だけが隠れる",
    { at: cell, placed: cells, radius: int(0, 4) },
    ({ at: where, placed, radius }) => {
      const stage = staged({ screenRadius: radius });
      expect(isScreened(stage, screens(...placed), where)).toBe(
        placed.some((s) => distanceBetween(grid, s, where) <= radius),
      );
    },
  );

  it("催しが無い舞台では、目隠しは何も隠さない", () => {
    expect(isScreened(stageOf(rows), screens(0), 0)).toBe(false);
  });
});

describe("花火の見え方", () => {
  const here = at(3, 4);
  const crowd = (...counts: ReadonlyArray<readonly [number, number]>) => new Map(counts);
  const good = (stage: Stage, density = crowd()) => hasGoodView(stage, density, here);

  it("visibility-crowd-toward-view: 催しの方角の建物と人垣にさえぎられると見えにくい", () => {
    expect(good(staged())).toBe(true);
    expect(good(staged({ obstructions: new Set([at(3, 2)]) }))).toBe(false);
    expect(good(staged(), crowd([at(3, 3), 2], [at(3, 1), 2]))).toBe(false);
    expect(good(staged(), crowd([at(3, 3), 3]))).toBe(true);
  });

  it("届かない距離、自分のセル、別の方角の人や建物は邪魔にならない", () => {
    expect(good(staged({ obstructions: new Set([at(3, 0), at(2, 3), at(3, 5), here]) }))).toBe(true);
    expect(good(staged(), crowd([here, 9], [at(3, 0), 9], [at(4, 4), 9]))).toBe(true);
  });

  it("会場の端より向こうは空が開けている", () => {
    expect(hasGoodView(staged(), crowd(), at(3, 0))).toBe(true);
    const west = staged({ toward: "west", obstructions: new Set([at(6, 0)]) });
    expect(hasGoodView(west, crowd(), at(0, 1))).toBe(true);
    const east = staged({ toward: "east", obstructions: new Set([at(0, 1)]) });
    expect(hasGoodView(east, crowd(), at(6, 0))).toBe(true);
  });

  it.each([
    ["north", at(3, 2)],
    ["south", at(3, 6 - 1)],
    ["east", at(5, 3)],
    ["west", at(1, 3)],
  ] as const)("%s の催しは、その方角の建物だけにさえぎられる", (toward, building) => {
    const from = at(3, 3);
    const view = (obstruction: number) =>
      hasGoodView(staged({ toward, reach: 2, obstructions: new Set([obstruction]) }), crowd(), from);
    expect(view(building)).toBe(false);
    expect(view(2 * from - building)).toBe(true);
  });

  it("いちばん奥の列の建物もさえぎる", () => {
    expect(hasGoodView(staged({ obstructions: new Set([at(3, 0)]) }), crowd(), at(3, 1))).toBe(false);
  });

  it("催しの無い舞台では見えない", () => {
    expect(good(stageOf(rows))).toBe(false);
  });

  it.prop("人が増えても、見えにくい所が見えるようにはならない", { a: cells, more: cell }, ({ a, more }) => {
    const count = (list: ReadonlyArray<number>) =>
      list.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map<number, number>());
    const stage = staged();
    if (!good(stage, count(a))) expect(good(stage, count([...a, more]))).toBe(false);
  });
});

describe("立ち止まって見上げる", () => {
  const where = at(2, 2);
  const stage = staged({ vistas: new Set([where]), watcherShare: 1 });
  const walker = person(0, where);

  it("visibility-screen-stops-watchers: 催しの最中に、見晴らしのよい所で立ち止まる", () => {
    expect(isWatching(stage, emptyLayout, 0, walker)).toBe(true);
    expect(isWatching(stage, screens(where), 0, walker)).toBe(false);
  });

  it("催しの後、見晴らしの外、催しの無い舞台では立ち止まらない", () => {
    expect(isWatching(stage, emptyLayout, 10, walker)).toBe(false);
    expect(isWatching(stage, emptyLayout, 0, person(0, where + 1))).toBe(false);
    expect(isWatching(stageOf(rows, { dismissalTick: 10 }), emptyLayout, 0, walker)).toBe(false);
  });

  it("立ち止まるのは一部の来場者", () => {
    const some = staged({ vistas: new Set([where]), watcherShare: 0.4 });
    const share =
      Array.from({ length: 2000 }, (_, id) => isWatching(some, emptyLayout, 0, person(id, where))).filter(Boolean)
        .length / 2000;
    expect(share).toBeCloseTo(0.4, 1);
  });
});

describe("見える場所への移動", () => {
  const here = at(3, 3);
  const everywhere = () => true;
  const move = (
    density: ReadonlyMap<number, number>,
    stage: Stage = staged(),
    viewing: (c: number) => boolean = everywhere,
  ) => betterViewFrom(stage, density, viewing, here);

  it("visibility-crowd-toward-view: 見えていれば動かない", () => {
    expect(move(new Map([[here, 9]]))).toBeNull();
  });

  it("visibility-crowd-toward-view: 人垣の陰からは、見える隣へ移る", () => {
    const next = move(new Map([[at(3, 2), 4]]));
    expect([at(2, 3), at(4, 3)]).toContain(next);
  });

  it("見える隣の中では、すいている方を選ぶ", () => {
    expect(
      move(
        new Map([
          [at(3, 2), 4],
          [at(2, 3), 2],
        ]),
      ),
    ).toBe(at(4, 3));
  });

  it("見える隣が無ければ、前へ詰める", () => {
    const blocked = new Map([
      [at(3, 2), 2],
      [at(3, 1), 4],
      [at(2, 2), 4],
      [at(4, 2), 4],
    ]);
    expect(move(blocked)).toBe(at(3, 2));
  });

  it("詰めるのは催しの方角だけで、ほかの空いた隣へは移らない", () => {
    const blocked = new Map([
      [at(3, 4), 2],
      [at(3, 5), 4],
      [at(2, 4), 4],
      [at(4, 4), 4],
      [at(2, 5), 4],
      [at(4, 5), 4],
    ]);
    const south = staged({ toward: "south" });
    expect(move(blocked, south)).toBe(at(3, 4));
    expect(move(new Map([...blocked, [at(3, 4), 3]]), south)).toBeNull();
  });

  it("詰める先がいっぱいなら、その場にとどまる", () => {
    const packed = new Map([
      [at(3, 2), 3],
      [at(3, 1), 4],
      [at(2, 3), 3],
      [at(4, 3), 3],
      [at(3, 4), 3],
      [at(2, 2), 4],
      [at(4, 2), 4],
    ]);
    expect(move(packed)).toBeNull();
  });

  it("観覧場所の外へは移らず、催しの無い舞台では動かない", () => {
    expect(move(new Map([[at(3, 2), 4]]), staged(), () => false)).toBeNull();
    expect(move(new Map([[at(3, 2), 4]]), stageOf(rows))).toBeNull();
  });
});
