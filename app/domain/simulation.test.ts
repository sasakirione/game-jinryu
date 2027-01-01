// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CELL_UNITS, densityOf, type Person } from "./crowd";
import { Accident } from "./fall";
import { type Fences, isFenced } from "./fence";
import { ordinary, rules, stageOf } from "./fixtures";
import { distanceBetween, neighbors } from "./grid";
import { drawAt } from "./hazard";
import { paceOf } from "./pedestrian";
import { routesFor } from "./routes";
import { openVenue, outcomeOf, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import { capacityAt } from "./supervision";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const person = (id: number, at: number, pace = 30): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace,
  came: null,
  bound: false,
  ...ordinary(id),
});

const street = ["vvvv....", "vvvv....", "####.###", "........", "SS......"];

const Crowd = {
  audience: int(0, 40),
  total: int(0, 10),
  dismissalTick: int(0, 20),
  ticks: int(0, 40),
};

describe("simulation", () => {
  it.prop("人数は保存する: 会場の人 + 退場した人 = 開場時 + 入場した人", Crowd, (c) => {
    const stage = stageOf(["E.vv....", "..vv....", "####.###", "........", "SS......"], {
      audience: c.audience,
      arrivals: { everyTicks: 2, total: c.total },
      dismissalTick: c.dismissalTick,
    });
    const state = times(stage, openVenue(stage, emptyLayout), c.ticks);
    expect(state.people.length + state.left).toBe(c.audience + state.entered);
    expect(state.entered).toBe(Math.min(c.total, Math.floor(c.ticks / 2)));
    expect(new Set(state.people.map((p) => p.id)).size).toBe(state.people.length);
  });

  it.prop("fence-placement-blocks-crossing: 柵はまたがず建物には入らず、1 刻で隣より遠くへ飛ばない", Crowd, (c) => {
    const stage = stageOf(street, { audience: c.audience });
    const { grid } = stage.venue;
    const fences: Fences = new Map([
      [25, "vertical"],
      [28, "corner"],
      [29, "horizontal"],
    ]);
    let state = openVenue(stage, { ...emptyLayout, fences, guards: [] });
    for (let i = 0; i < c.ticks; i++) {
      const before = new Map(state.people.map((p) => [p.id, p]));
      state = step(stage, state);
      for (const p of state.people) {
        const old = before.get(p.id) as Person;
        expect(stage.venue.walls.has(p.at)).toBe(false);
        expect(distanceBetween(grid, old.at, p.at)).toBeLessThanOrEqual(1);
        if (old.at !== p.at) expect(isFenced(grid, fences, old.at, p.at)).toBe(false);
        if (p.toward !== null) {
          expect(neighbors(grid, p.at)).toContain(p.toward);
          expect(stage.venue.walls.has(p.toward)).toBe(false);
          expect(isFenced(grid, fences, p.at, p.toward)).toBe(false);
        }
      }
    }
  });

  it("crowd-movement-blocked-by-fence: 柵を避ける道があれば遠回りして駅に着く", () => {
    const stage = stageOf(["v..", "##.", "...", "S.."], { audience: 1 });
    const state = times(
      stage,
      openVenue(stage, { ...emptyLayout, fences: new Map([[7, "horizontal"]]), guards: [] }),
      60,
    );
    expect(state.left).toBe(1);
  });

  it("fence-placement-walk-along: 柵の両側を、柵に沿って歩ける", () => {
    const stage = stageOf(["..S", "..S"], { audience: 0 });
    const fences: Fences = new Map([
      [0, "horizontal"],
      [1, "horizontal"],
    ]);
    const people = [person(0, 0), person(1, 3)];
    const state = times(stage, { ...openVenue(stage, { ...emptyLayout, fences, guards: [] }), people }, 20);
    expect(state.left).toBe(2);
  });

  it("crowd-movement-individual: 一人ずつ目的地へ近づく", () => {
    const stage = stageOf(["v.....S"], { audience: 0 });
    const one = times(stage, { ...openVenue(stage, emptyLayout), people: [person(0, 0)] }, 4);
    expect(one.people[0]?.at).toBe(1);
    const later = times(stage, one, 4);
    expect(later.people[0]?.at).toBe(2);
  });

  it("crowd-movement-slow-in-dense-area: 同じ時間で混んだ場所の人は進みが短い", () => {
    const stage = stageOf(["......S", "......."], { audience: 0 });
    const base = openVenue(stage, emptyLayout);
    const crowd = [person(0, 0), ...[1, 2, 3, 4].map((id) => person(id, 7)), person(5, 7)];
    const state = step(stage, { ...base, people: crowd });
    expect(state.people[0]?.progress).toBeGreaterThan(state.people[5]?.progress as number);
  });

  it.prop("crowd-movement-reproducible: 同じ配置なら同じ結果になる", Crowd, (c) => {
    const stage = stageOf(street, { audience: c.audience, dismissalTick: c.dismissalTick });
    // 経路の canStep は関数なので、データだけを比べる
    const run = () => {
      const { routes, ...data } = times(stage, openVenue(stage, emptyLayout), c.ticks);
      return { ...data, toExit: routes.toExit };
    };
    expect(run()).toEqual(run());
  });

  it("stage-campaign-fireworks-exodus: 打ち上げ中は観客はとどまり、終わると駅へ向かう", () => {
    const stage = stageOf(["vv....S"], { audience: 2, dismissalTick: 10 });
    const during = times(stage, openVenue(stage, emptyLayout), 10);
    expect(during.people.map((p) => p.at)).toEqual([0, 1]);
    const after = times(stage, during, 8);
    expect(after.people.every((p) => p.at > 1)).toBe(true);
  });

  it("観覧場所が混みすぎると空いた観覧場所へ移る", () => {
    const stage = stageOf(["vv..S"], { audience: 0, dismissalTick: 100 });
    const base = openVenue(stage, emptyLayout);
    const people = [0, 1, 2, 3].map((id) => person(id, 0, CELL_UNITS * 10));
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
    const stuck = (count: number, at = 0): SimState => ({
      ...openVenue(stage, emptyLayout),
      people: Array.from({ length: count }, (_, id) => person(id, at)),
    });
    /** 並んだ 3 マスが同じ人数。中央は左右から支えられている。出口へは行けないので動かない */
    const row = (count: number): SimState => ({
      ...openVenue(stage, emptyLayout),
      people: Array.from({ length: count * 3 }, (_, id) => person(id, id % 3)),
    });
    const safe = { ...stage, rules: { ...rules, hazard: { ...rules.hazard, ratePerTick: 0 } } };

    it("stage-result-accident: 超過密で支え合う場所では群衆なだれになり、倒れ方と場所が残る", () => {
      const state = step(stage, row(rules.hazard.collapseDensity));
      expect(state.accident).toEqual(Accident.Collapse({ cell: 1, fallen: [0, 2] }));
      expect(outcomeOf(stage, state)).toBe("accident");
    });

    it.prop(
      "stage-result-accident-below-onset: 基準に届かなければ、何刻たっても事故にならない",
      { seed: int(0, 1000), ticks: int(0, 30) },
      ({ seed, ticks }) => {
        const state = times({ ...stage, seed }, stuck(rules.hazard.onsetDensity - 1), ticks);
        expect(state.risk.size).toBe(0);
        expect(state.danger.size).toBe(0);
        expect(outcomeOf(stage, state)).toBe("ongoing");
      },
    );

    it.prop(
      "stage-result-accident: 事故はその刻の抽選が確率を下回ったときだけ起きる",
      { seed: int(0, 10_000) },
      ({ seed }) => {
        const likely = { ...stage, seed, rules: { ...rules, hazard: { ...rules.hazard, ratePerTick: 0.01 } } };
        const state = step(likely, row(rules.hazard.collapseDensity));
        const struck = drawAt(seed, 1, 1) < (state.risk.get(1) as number);
        expect(state.accident !== null).toBe(struck);
      },
    );

    it("stage-result-accident: 抽選の値が確率とちょうど同じなら起きない", () => {
      // 基準ちょうどの中央は、周りの詰まりでちょうど 2 倍になる
      const onlyPacked = { onsetDensity: 8, collapseDensity: 8, collapseBoost: 1 };
      const at = (ratePerTick: number) => {
        const hazard = { ...rules.hazard, ...onlyPacked, ratePerTick, saturationTicks: Number.POSITIVE_INFINITY };
        return step({ ...stage, rules: { ...rules, hazard } }, row(8));
      };
      const even = at(drawAt(stage.seed, 1, 1) / 2);
      expect(even.risk.get(1)).toBe(drawAt(stage.seed, 1, 1));
      expect(even.accident).toBeNull();
      expect(at(drawAt(stage.seed, 1, 1)).accident?._tag).toBe("Collapse");
    });

    it("stage-result-risk-duration: 混雑が続くと確率が上がり、空けば数え直す", () => {
      const first = step(safe, stuck(rules.hazard.onsetDensity));
      const second = step(safe, first);
      expect(second.danger.get(0)).toBe(2);
      expect(first.risk.get(0)).toBe(0);
      const some = { ...stage, rules: { ...rules, hazard: { ...rules.hazard, ratePerTick: 0.01 } } };
      const one = step(some, stuck(rules.hazard.onsetDensity));
      const two = step(some, one);
      expect(two.risk.get(0)).toBeGreaterThan(one.risk.get(0) as number);
      const relieved = step(some, { ...two, people: two.people.slice(1) });
      expect(relieved.danger.size).toBe(0);
      expect(step(some, { ...relieved, people: two.people }).risk.get(0)).toBe(one.risk.get(0));
    });

    describe("状況ごとの確率", () => {
      // 0 1 2 3 は一本道、右端が出口。打ち上げ中にして誰も動かさない
      const lane = stageOf(["vvvS"], {
        audience: 0,
        dismissalTick: 100,
        rules: { ...rules, capacity: 100, hazard: { ...rules.hazard, ratePerTick: 0.001, collapseDensity: 50 } },
      });
      const moving = (id: number, at: number, toward: number): Person => ({
        ...person(id, at, 1),
        toward,
        progress: 1,
      });
      const riskAt = (people: ReadonlyArray<Person>, cell: number, guards: ReadonlyArray<number> = []) =>
        step(lane, { ...openVenue(lane, { ...emptyLayout, fences: new Map(), guards }), people }).risk.get(
          cell,
        ) as number;
      const same = Array.from({ length: 6 }, (_, id) => moving(id, 0, 1));
      const clash = [...same.slice(0, 3), ...[3, 4, 5].map((id) => moving(id, 2, 1))];

      it("stage-result-risk-pressure: 向きがぶつかる場所は、そろって進む場所より危ない", () => {
        expect(riskAt(clash, 1)).toBeCloseTo(3 * riskAt(same, 1), 12);
      });

      it("stage-result-risk-surrounding: 通れる隣も詰まっていると危ない", () => {
        const still = (from: number, cell: number) => Array.from({ length: 6 }, (_, i) => moving(from + i, cell, cell));
        const alone = riskAt(still(0, 1), 1);
        expect(riskAt([...still(0, 1), ...still(10, 0)], 1)).toBeCloseTo(1.5 * alone, 12);
        expect(riskAt([...still(0, 1), ...still(10, 0), ...still(20, 2)], 1)).toBeCloseTo(2 * alone, 12);
      });

      it("stage-result-risk-guard: 警備員の届く範囲は確率が下がる", () => {
        expect(riskAt(same, 1, [3])).toBeCloseTo(rules.hazard.guardCalm * riskAt(same, 1), 12);
      });

      it("stage-result-risk-surrounding: 建物と柵は通れる隣に数えない", () => {
        const crowd = (cells: ReadonlyArray<number>) =>
          cells.flatMap((cell) => Array.from({ length: 6 }, (_, i) => moving(cell * 10 + i, cell, cell)));
        const risk = (rows: string, fences: Fences) => {
          const narrow = { ...lane, venue: stageOf([rows]).venue };
          const base = openVenue(narrow, { ...emptyLayout, fences, guards: [] });
          return step(narrow, { ...base, people: crowd([1, 2]) }).risk.get(1) as number;
        };
        const open = risk("vvvS", new Map());
        expect(risk("#vvS", new Map())).toBeCloseTo((4 / 3) * open, 12);
        expect(risk("vvvS", new Map([[0, "vertical"]]))).toBeCloseTo((4 / 3) * open, 12);
      });

      it("建物と柵のほうは、隣に数えない。通れる隣が無ければ 0 割合", () => {
        const boxed = { ...lane, venue: stageOf(["#v#S"]).venue };
        const people = Array.from({ length: 6 }, (_, id) => person(id, 1));
        const open = step(boxed, { ...openVenue(boxed, emptyLayout), people });
        const straight = step(lane, { ...openVenue(lane, emptyLayout), people: people.map((p) => moving(p.id, 1, 1)) });
        expect(open.risk.get(1)).toBeCloseTo(straight.risk.get(1) as number, 12);
      });
    });

    it("stage-result-recover-from-danger: 事故の前に密度が下がれば続けられる", () => {
      const relieved = step(stage, stuck(rules.hazard.onsetDensity - 1));
      expect(outcomeOf(stage, relieved)).toBe("ongoing");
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

  it("pedestrian-behavior-own-pace: 来場者の希望速度は、舞台の種と番号で決まる", () => {
    const stage = stageOf(["vS"], { audience: 6 });
    expect(openVenue(stage, emptyLayout).people.map((p) => p.pace)).toEqual(
      [0, 1, 2, 3, 4, 5].map((id) => paceOf(stage.seed, id)),
    );
  });

  it("pedestrian-behavior-own-pace: 速い人は同じ時間で遠くまで進む", () => {
    const stage = stageOf([".....S"], { audience: 0 });
    const people = [person(0, 0, 24), person(1, 0, 41)];
    const state = times(stage, { ...openVenue(stage, emptyLayout), people }, 12);
    expect(state.people[1]?.at).toBeGreaterThan(state.people[0]?.at as number);
  });

  it("踏み出し終えると、直前にいた場所を覚える", () => {
    const stage = stageOf(["..S"], { audience: 0 });
    const state = step(stage, { ...openVenue(stage, emptyLayout), people: [person(0, 0, CELL_UNITS * 2)] });
    expect(state.people[0]).toMatchObject({ at: 1, came: 0 });
  });

  describe("観覧中の移動", () => {
    // 1 は上 0 / 左 3 / 右 5 / 下 7 と接する。下は観覧場所ではない
    const stage = stageOf([".v.", "vvv", "..."], { audience: 0, dismissalTick: 100 });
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
      const fenced = openVenue(stage, { ...emptyLayout, fences: new Map([[4, "vertical"]]), guards: [] });
      const state = step(stage, { ...at([4, 4, 4, 4]), routes: fenced.routes });
      expect(state.people.map((p) => p.at)).not.toContain(5);
    });

    it("空いていても、満員の観覧場所には移らない", () => {
      const tight = { ...stage, rules: { ...rules, capacity: 2 } };
      const state = step(tight, at([4, 4, 4, 4, 4, 1, 1, 3, 3, 5, 5]));
      expect(state.people.slice(0, 5).map((p) => p.at)).toEqual([4, 4, 4, 4, 4]);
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
    const show = stageOf(["S.v"], { audience: 0, dismissalTick: 5 });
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
    expect(first.people.map((p) => [p.id, p.at])).toEqual([
      [2, 0],
      [3, 2],
    ]);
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
      const guarded = openVenue(stage, { ...emptyLayout, fences: new Map(), guards: [2] });
      expect(capacityAt(stage, guarded, 0)).toBe(rules.orderlyCapacity);
      expect(capacityAt(stage, openVenue(stage, emptyLayout), 0)).toBe(rules.capacity);
      const far = openVenue(stage, { ...emptyLayout, fences: new Map(), guards: [4] });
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
        dismissalTick: c.dismissalTick,
      });
      let state = openVenue(open, { ...emptyLayout, fences: new Map(), guards: [35] });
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

    it("pedestrian-behavior-see-and-steer: 前も横も空いていれば、まっすぐ進む", () => {
      expect(choice(1, 0, 0)).toBe(1);
    });

    it("pedestrian-behavior-see-and-steer: 前が混んでいれば、空いた横へ寄る", () => {
      expect(choice(1, 4, 0)).toBe(3);
    });

    it("pedestrian-behavior-see-and-steer: 横も同じだけ混んでいれば寄らない", () => {
      expect(choice(1, 4, 4)).toBe(1);
    });

    it("規制された通路には、寄るためにも入らない", () => {
      const closed = stageOf(["..S", "..S"], { audience: 0 }, [
        { id: "low", name: "下", cells: new Set([3]), inbound: "north" as const },
      ]);
      const base = openVenue(closed, emptyLayout);
      const routes = routesFor(closed, emptyLayout, new Set(["low"]));
      const people = [person(0, 0), ...occupying(0, 4), ...occupying(1, 3)];
      expect(step(closed, { ...base, routes, people }).people[0]?.toward).toBe(1);
    });

    it("出口に並ぶ人は、自分を混雑に数えない", () => {
      const gate = stageOf(["SS"], { audience: 0 });
      // 先頭は退場する。2 番目は、自分のほかに 1 人の出口と、1 人の隣を比べる
      const people = [person(0, 0), person(1, 0), ...occupying(1, 1)];
      const state = step(gate, { ...openVenue(gate, emptyLayout), people });
      expect(state.people[0]).toMatchObject({ id: 1, toward: null });
    });

    it("出ていった人の分はすぐ空き、後ろの人が踏み出せる", () => {
      const lane = stageOf(["..S"], { audience: 0 });
      const people = [person(0, 1, 1), ...occupying(1, rules.capacity - 1), person(1, 0, 1)];
      // 刻 1 は、駅まで 1 歩の混んだ場所が波の進む番
      const state = step(lane, { ...openVenue(lane, emptyLayout), tick: 1, people });
      expect(state.people.at(-1)?.toward).toBe(1);
    });
  });

  it.prop("密度の合計は人数に等しい", { cells: Schema.Array(int(0, 9)) }, ({ cells }) => {
    const density = densityOf(cells.map((at, id) => person(id, at)));
    expect([...density.values()].reduce((a, b) => a + b, 0)).toBe(cells.length);
  });
});
