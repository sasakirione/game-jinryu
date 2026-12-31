// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { rules, stageOf } from "./fixtures";
import { distanceBetween, neighbors } from "./grid";
import {
  CELL_UNITS,
  densityOf,
  openVenue,
  outcomeOf,
  routesFor,
  type Person,
  type SimState,
  speedAt,
  step,
  capacityAt,
} from "./simulation";
import { emptyLayout, type Stage } from "./stage";

const int = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const person = (id: number, at: number, pace = 30): Person => ({ id, at, toward: null, progress: 0, pace });

const street = ["vvvv....", "vvvv....", "####.###", "........", "SS......"];

const Crowd = {
  audience: int(0, 40),
  total: int(0, 10),
  fireworksEndTick: int(0, 20),
  ticks: int(0, 40),
};

describe("simulation", () => {
  it.prop("人数は保存する: 会場の人 + 退場した人 = 開場時 + 入場した人", Crowd, (c) => {
    const stage = stageOf(["E.vv....", "..vv....", "####.###", "........", "SS......"], {
      audience: c.audience,
      arrivals: { everyTicks: 2, total: c.total },
      fireworksEndTick: c.fireworksEndTick,
    });
    const state = times(stage, openVenue(stage, emptyLayout), c.ticks);
    expect(state.people.length + state.left).toBe(c.audience + state.entered);
    expect(state.entered).toBe(Math.min(c.total, Math.floor(c.ticks / 2)));
    expect(new Set(state.people.map((p) => p.id)).size).toBe(state.people.length);
  });

  it.prop("crowd-movement-blocked-by-fence: 柵や建物には入らず、1 刻で隣より遠くへ飛ばない", Crowd, (c) => {
    const stage = stageOf(street, { audience: c.audience });
    const fences = new Set([28, 29]);
    let state = openVenue(stage, { fences, guards: [] });
    for (let i = 0; i < c.ticks; i++) {
      const before = new Map(state.people.map((p) => [p.id, p]));
      state = step(stage, state);
      for (const p of state.people) {
        const old = before.get(p.id) as Person;
        expect(fences.has(p.at) || stage.venue.walls.has(p.at)).toBe(false);
        expect(distanceBetween(stage.venue.grid, old.at, p.at)).toBeLessThanOrEqual(1);
        if (p.toward !== null) {
          expect(neighbors(stage.venue.grid, p.at)).toContain(p.toward);
          expect(fences.has(p.toward) || stage.venue.walls.has(p.toward)).toBe(false);
        }
      }
    }
  });

  it("crowd-movement-blocked-by-fence: 柵を避ける道があれば遠回りして駅に着く", () => {
    const stage = stageOf(["v..", "##.", "...", "S.."], { audience: 1 });
    const state = times(stage, openVenue(stage, { fences: new Set([7]), guards: [] }), 60);
    expect(state.left).toBe(1);
  });

  it("crowd-movement-individual: 一人ずつ目的地へ近づく", () => {
    const stage = stageOf(["v.....S"], { audience: 1 });
    const one = times(stage, openVenue(stage, emptyLayout), 4);
    expect(one.people[0]?.at).toBe(1);
    const later = times(stage, one, 4);
    expect(later.people[0]?.at).toBe(2);
  });

  it.prop("crowd-movement-slow-in-dense-area: 混むほど遅くなり、止まりはしない", { a: int(0, 50), b: int(0, 50) }, ({ a, b }) => {
    const [low, high] = a <= b ? [a, b] : [b, a];
    expect(speedAt(rules, 30, high)).toBeLessThanOrEqual(speedAt(rules, 30, low));
    expect(speedAt(rules, 30, high)).toBeGreaterThan(0);
  });

  it("crowd-movement-slow-in-dense-area: 一人なら基準の速さ、詰まりきると 1 割", () => {
    expect(speedAt(rules, 80, 1)).toBe(80);
    expect(speedAt(rules, 80, 5)).toBe(40);
    expect(speedAt(rules, 80, 100)).toBe(8);
  });

  it("crowd-movement-slow-in-dense-area: 同じ時間で混んだ場所の人は進みが短い", () => {
    const stage = stageOf(["......S", "......."], { audience: 0 });
    const base = openVenue(stage, emptyLayout);
    const crowd = [person(0, 0), ...[1, 2, 3, 4].map((id) => person(id, 7)), person(5, 7)];
    const state = step(stage, { ...base, people: crowd });
    expect(state.people[0]?.progress).toBeGreaterThan(state.people[5]?.progress as number);
  });

  it.prop("crowd-movement-reproducible: 同じ配置なら同じ結果になる", Crowd, (c) => {
    const stage = stageOf(street, { audience: c.audience, fireworksEndTick: c.fireworksEndTick });
    // 経路の canStep は関数なので、データだけを比べる
    const run = () => {
      const { routes, ...data } = times(stage, openVenue(stage, emptyLayout), c.ticks);
      return { ...data, toExit: routes.toExit };
    };
    expect(run()).toEqual(run());
  });

  it("stage-campaign-fireworks-exodus: 打ち上げ中は観客はとどまり、終わると駅へ向かう", () => {
    const stage = stageOf(["vv....S"], { audience: 2, fireworksEndTick: 10 });
    const during = times(stage, openVenue(stage, emptyLayout), 10);
    expect(during.people.map((p) => p.at)).toEqual([0, 1]);
    const after = times(stage, during, 8);
    expect(after.people.every((p) => p.at > 1)).toBe(true);
  });

  it("観覧場所が混みすぎると空いた観覧場所へ移る", () => {
    const stage = stageOf(["vv..S"], { audience: 0, fireworksEndTick: 100 });
    const base = openVenue(stage, emptyLayout);
    const people = [0, 1, 2, 3].map((id) => person(id, 0, CELL_UNITS * 2));
    const state = step(stage, { ...base, people });
    expect(state.people.map((p) => p.at)).toContain(1);
  });

  it("出口は 1 刻に通せる人数までしか抜けられない", () => {
    const stage = stageOf(["S.."], { audience: 0 });
    const base = openVenue(stage, emptyLayout);
    const state = step(stage, { ...base, people: [person(0, 0), person(1, 0), person(2, 0)] });
    expect(state.left).toBe(1);
    expect(state.people.map((p) => p.id)).toEqual([1, 2]);
  });

  describe("事故と終了", () => {
    const stage = stageOf(["...#S"], { audience: 0 });
    const stuck = (count: number): SimState => ({
      ...openVenue(stage, emptyLayout),
      people: Array.from({ length: count }, (_, id) => person(id, 0)),
    });

    it("stage-result-accident: 危険な密度が一定時間続くと事故になる", () => {
      const before = times(stage, stuck(rules.dangerDensity), rules.accidentTicks - 1);
      expect(outcomeOf(stage, before)).toBe("ongoing");
      expect(outcomeOf(stage, step(stage, before))).toBe("accident");
    });

    it("stage-result-recover-from-danger: 時間内に密度が下がれば続けられ、時間は数え直す", () => {
      const before = times(stage, stuck(rules.dangerDensity), rules.accidentTicks - 1);
      const relieved = step(stage, { ...before, people: before.people.slice(1) });
      expect(outcomeOf(stage, relieved)).toBe("ongoing");
      expect(relieved.danger.size).toBe(0);
      const again = step(stage, { ...relieved, people: before.people });
      expect(outcomeOf(stage, again)).toBe("ongoing");
    });

    it("危険に届かない人数なら何刻たっても事故にならない", () => {
      const state = times(stage, stuck(rules.dangerDensity - 1), 30);
      expect(outcomeOf(stage, state)).toBe("ongoing");
    });

    it("stage-result-clear: 全員が退場し入場も終われば、事故なしでクリア", () => {
      const small = stageOf(["v.S"], { audience: 1 });
      expect(outcomeOf(small, times(small, openVenue(small, emptyLayout), 20))).toBe("clear");
    });

    it("入場予定が残るうちは、会場が空でも終わらない", () => {
      const small = stageOf(["E.S"], { audience: 0, arrivals: { everyTicks: 5, total: 1 } });
      expect(outcomeOf(small, openVenue(small, emptyLayout))).toBe("ongoing");
    });

  });

  it("歩みの速さは人ごとに 5 段階", () => {
    const stage = stageOf(["vS"], { audience: 6 });
    expect(openVenue(stage, emptyLayout).people.map((p) => p.pace)).toEqual([28, 31, 34, 37, 40, 28]);
  });

  it("柵を置いた観覧場所には観客を立たせない", () => {
    const stage = stageOf(["vvS"], { audience: 2 });
    const state = openVenue(stage, { fences: new Set([0]), guards: [] });
    expect(state.people.map((p) => p.at)).toEqual([1, 1]);
  });

  describe("観覧中の移動", () => {
    // 1 は上 0 / 左 3 / 右 5 / 下 7 と接する。下は観覧場所ではない
    const stage = stageOf([".v.", "vvv", "..."], { audience: 0, fireworksEndTick: 100 });
    const at = (cells: ReadonlyArray<number>): SimState => ({
      ...openVenue(stage, emptyLayout),
      people: cells.map((cell, id) => person(id, cell, CELL_UNITS * 10)),
    });
    const moved = (cells: ReadonlyArray<number>) => step(stage, at(cells)).people.map((p) => p.at);

    it("快適な人数までは動かない", () => {
      expect(moved([4, 4])).toEqual([4, 4]);
    });

    it("混みすぎたら、いちばん空いた観覧場所へ移る", () => {
      // 4 に 5 人、1 に 2 人、3 に 1 人、5 は空き
      expect(moved([4, 4, 4, 4, 4, 1, 1, 3])[0]).toBe(5);
      expect(moved([4, 4, 4, 4, 4, 1, 1, 5])[0]).toBe(3);
    });

    it("隣との差が 1 人以下なら移らない", () => {
      expect(moved([4, 4, 4, 1, 1, 3, 3, 5, 5]).slice(0, 3)).toEqual([4, 4, 4]);
    });

    it("観覧場所でない隣や、柵のある隣には移らない", () => {
      const crowd = [4, 4, 4, 1, 1, 3, 3, 5, 5];
      expect(moved(crowd).slice(0, 3)).not.toContain(7);
      const fenced = openVenue(stage, { fences: new Set([5]), guards: [] });
      const state = step(stage, { ...at([4, 4, 4, 4]), routes: fenced.routes });
      expect(state.people.map((p) => p.at)).not.toContain(5);
    });

    it("打ち上げ中に入った人は観覧場所まで歩く", () => {
      expect(moved([7])).toEqual([4]);
    });
  });

  it("ちょうど 1 セル分で次のセルに着く", () => {
    const stage = stageOf(["..S"], { audience: 0 });
    const state = step(stage, { ...openVenue(stage, emptyLayout), people: [person(0, 0, CELL_UNITS)] });
    expect(state.people[0]).toMatchObject({ at: 1, toward: null, progress: 0 });
  });

  it("打ち上げ中や、踏み出した後の人は出口から退場しない", () => {
    const show = stageOf(["S.v"], { audience: 0, fireworksEndTick: 5 });
    const waiting = step(show, { ...openVenue(show, emptyLayout), people: [person(0, 0)] });
    expect(waiting.left).toBe(0);
    const stage = stageOf(["S.."], { audience: 0 });
    const walking = { ...person(0, 0), toward: 1, progress: 10 };
    expect(step(stage, { ...openVenue(stage, emptyLayout), people: [walking] }).left).toBe(0);
  });

  it("入口ごとに 1 人ずつ、重複しない番号で入る", () => {
    const stage = stageOf(["E.E.S"], { audience: 2, arrivals: { everyTicks: 1, total: 3 } });
    const base = { ...openVenue(stage, emptyLayout), people: [] };
    const first = step(stage, base);
    expect(first.people.map((p) => [p.id, p.at])).toEqual([[2, 0], [3, 2]]);
    const second = step(stage, first);
    expect(second.entered).toBe(3);
    expect(second.people.map((p) => p.id)).toEqual([2, 3, 4]);
  });

  it("延べ人数と、快適な人数を超えて混んだ延べ人数を数える", () => {
    const stage = stageOf(["...#S"], { audience: 0 });
    const people = [0, 0, 0, 2, 2].map((at, id) => person(id, at));
    const twice = times(stage, { ...openVenue(stage, emptyLayout), people }, 2);
    expect(twice.personTicks).toBe(10);
    expect(twice.crowdedTicks).toBe(6);
  });

  it("入場が終わったか止まっていれば、空の会場はクリア", () => {
    const stage = stageOf(["E.S"], { audience: 0, arrivals: { everyTicks: 5, total: 2 } });
    const base = openVenue(stage, emptyLayout);
    expect(outcomeOf(stage, { ...base, entered: 2 })).toBe("clear");
    expect(outcomeOf(stage, { ...base, entered: 1 })).toBe("ongoing");
    expect(outcomeOf(stage, { ...base, entryPaused: true })).toBe("clear");
    const noEntry = stageOf(["..S"], { audience: 0, arrivals: { everyTicks: 5, total: 2 } });
    expect(outcomeOf(noEntry, openVenue(noEntry, emptyLayout))).toBe("clear");
  });

  describe("定員と整理", () => {
    const stage = stageOf(["...#S"], { audience: 0 });

    it("警備員の届く範囲は定員が下がる (仮の効果)", () => {
      const guarded = openVenue(stage, { fences: new Set(), guards: [2] });
      expect(capacityAt(stage, guarded, 0)).toBe(rules.orderlyCapacity);
      expect(capacityAt(stage, openVenue(stage, emptyLayout), 0)).toBe(rules.capacity);
      const far = openVenue(stage, { fences: new Set(), guards: [4] });
      expect(capacityAt(stage, far, 0)).toBe(rules.capacity);
    });

    it("満員のセルには踏み出さず、空きの分だけが踏み出す", () => {
      const lane = stageOf(["..S"], { audience: 0 });
      const coming = Array.from({ length: rules.capacity - 1 }, (_, id) => ({
        ...person(id, 0, 1),
        toward: 1,
        progress: 1,
      }));
      const people = [...coming, person(7, 0, 1), person(8, 0, 1)];
      const state = step(lane, { ...openVenue(lane, emptyLayout), people });
      const heading = state.people.filter((p) => p.at === 0 && p.toward === 1);
      expect(heading.map((p) => p.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it("前が混んでいれば、同じ近さの空いた隣へ寄る", () => {
      // 0 -> 1 -> 目的地。下の列からも同じ歩数で行ける
      const wide = stageOf(["..S", "..S"], { audience: 0 });
      const people = [0, 0, 0, 1, 1].map((at, id) => person(id, at, CELL_UNITS * 10));
      const state = step(wide, { ...openVenue(wide, emptyLayout), people });
      expect(state.people.slice(0, 3).some((p) => p.at === 3)).toBe(true);
    });

    it("出口の待ち列は、横の空いた出口へ広がる", () => {
      const gate = stageOf(["SS"], { audience: 0 });
      const people = [0, 0, 0, 0, 0].map((at, id) => person(id, at, CELL_UNITS * 10));
      const state = step(gate, { ...openVenue(gate, emptyLayout), people });
      expect(state.people.some((p) => p.at === 1)).toBe(true);
    });

    it.prop("どのセルも定員を超えず、警備員の近くは整理の人数を超えない", Crowd, (c) => {
      const open = stageOf(["E.......", "........", "vvvv....", "........", "...SS..."], {
        audience: c.audience,
        arrivals: { everyTicks: 3, total: c.total },
        fireworksEndTick: c.fireworksEndTick,
      });
      let state = openVenue(open, { fences: new Set(), guards: [35] });
      const initial = densityOf(state.people);
      for (let i = 0; i < c.ticks; i++) {
        state = step(open, state);
        for (const [cell, count] of densityOf(state.people)) {
          if (open.venue.entries.includes(cell)) continue;
          expect(count).toBeLessThanOrEqual(Math.max(capacityAt(open, state, cell), initial.get(cell) ?? 0));
        }
      }
    });
  });

  describe("横へ寄る", () => {
    // 0 1 2  ── 目的地は右端の 2 と 5
    // 3 4 5
    const stage = stageOf(["..S", "..S"], { audience: 0 });
    /** cell を目指して踏み出し中の人。混み具合だけを作る */
    const occupying = (cell: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        ...person(100 + cell * 10 + i, cell, 1),
        toward: cell,
        progress: 1,
      }));
    const choice = (here: number, ahead: number, aside: number) => {
      const people = [person(0, 0), ...occupying(0, here - 1), ...occupying(1, ahead), ...occupying(3, aside)];
      return step(stage, { ...openVenue(stage, emptyLayout), people }).people[0]?.toward;
    };

    it("前が快適な人数までなら、まっすぐ進む", () => {
      expect(choice(5, rules.comfortDensity, 0)).toBe(1);
    });

    it("前が混んでいて横が 2 人以上空いていれば寄る", () => {
      expect(choice(3, rules.comfortDensity + 1, 1)).toBe(3);
    });

    it("横との差が 1 人なら寄らない", () => {
      expect(choice(3, rules.comfortDensity + 1, 2)).toBe(1);
    });

    it("後ろへは寄らない", () => {
      const lane = stageOf(["...S"], { audience: 0 });
      const people = [person(0, 1), ...occupying(1, 4), ...occupying(2, 3)];
      const state = step(lane, { ...openVenue(lane, emptyLayout), people });
      expect(state.people[0]?.toward).toBe(2);
    });

    it("規制された通路には、寄るためにも入らない", () => {
      const closed = stageOf(["..S", "..S"], { audience: 0 }, [{ id: "low", name: "下", cells: new Set([3]) }]);
      const base = openVenue(closed, emptyLayout);
      const routes = routesFor(closed, emptyLayout, new Set(["low"]));
      const people = [person(0, 0), ...occupying(0, 4), ...occupying(1, 3)];
      expect(step(closed, { ...base, routes, people }).people[0]?.toward).toBe(1);
    });

    it("出ていった人の分はすぐ空き、後ろの人が踏み出せる", () => {
      const lane = stageOf(["..S"], { audience: 0 });
      const people = [person(0, 1, 1), ...occupying(1, rules.capacity - 1), person(1, 0, 1)];
      const state = step(lane, { ...openVenue(lane, emptyLayout), people });
      expect(state.people.at(-1)?.toward).toBe(1);
    });
  });

  it.prop("密度の合計は人数に等しい", { cells: Schema.Array(int(0, 9)) }, ({ cells }) => {
    const density = densityOf(cells.map((at, id) => person(id, at)));
    expect([...density.values()].reduce((a, b) => a + b, 0)).toBe(cells.length);
  });
});
