// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { Accident } from "./fall";
import { ordinary, rules, stageOf } from "./fixtures";
import { neighbors } from "./grid";
import { drawAt } from "./hazard";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Layout, type Stage } from "./stage";
import { CHANCE_SALT, limitInto, shoveOf } from "./surge";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const person = (id: number, at: number, pace = 30, came: number | null = null): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace,
  came,
  bound: false,
  ...ordinary(id),
});
const crowd = (count: number, at: number, from = 0, came: number | null = null) =>
  Array.from({ length: count }, (_, i) => person(from + i, at, 30, came));

/** 事故の抽選を切った舞台。動きだけを調べる */
const calm = (stage: Stage): Stage => ({
  ...stage,
  rules: { ...stage.rules, hazard: { ...stage.rules.hazard, ratePerTick: 0 } },
});
const surging = (stage: Stage, surge: Partial<Stage["rules"]["surge"]>): Stage => ({
  ...stage,
  rules: { ...stage.rules, surge: { ...stage.rules.surge, ...surge } },
});
const opened = (stage: Stage, people: ReadonlyArray<Person>, layout: Layout = emptyLayout): SimState => ({
  ...openVenue(stage, layout),
  people,
});
const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const countAt = (state: SimState, cell: number): number => densityOf(state.people).get(cell) ?? 0;

describe("止まっては進む波", () => {
  const stage = calm(stageOf(["........S"], { audience: 0 }));
  const wave = { delay: 1, period: 4 };
  const slow = surging(stage, { wave });

  /** 刻 tick に、駅まで 8 歩の場所にいる count 人の先頭が進んだ量 */
  const progressed = (tick: number, count: number): number => {
    const state = step(slow, { ...opened(slow, crowd(count, 0)), tick });
    const [first] = state.people;
    return first?.progress ?? 0;
  };

  it("crowd-danger-stop-and-go: 混んだ場所では、波の番が来ると足が止まり、過ぎるとまた進む", () => {
    // 8 歩の場所は delay 1、周期 4 なので、刻 0 と 1 で進み、2 と 3 で止まる
    const packed = rules.hazard.onsetDensity;
    expect([0, 1, 2, 3].map((tick) => progressed(tick, packed) > 0)).toEqual([true, true, false, false]);
  });

  it("crowd-danger-stop-and-go: 基準より空いていれば、波の番でも止まらない", () => {
    const free = rules.hazard.onsetDensity - 1;
    expect([0, 1, 2, 3].every((tick) => progressed(tick, free) > 0)).toBe(true);
  });

  it("crowd-danger-stop-and-go: 同じ刻でも、後ろの場所ほど波が遅れて届く", () => {
    const people = [...crowd(6, 6, 0), ...crowd(6, 5, 6)];
    const front = (state: SimState) => [state.people[0]?.progress, state.people[6]?.progress];
    const [near, far] = front(step(slow, { ...opened(slow, people), tick: 0 }));
    // 駅まで 2 歩は止まる番、3 歩は進む番
    expect(near).toBe(0);
    expect(far).toBeGreaterThan(0);
  });

  it("stage-campaign-fireworks-exodus: 観覧中の場所は止める流れが無いので波で固まらない", () => {
    const watching = surging(calm(stageOf(["vv...S"], { audience: 0, dismissalTick: 100 })), { wave });
    const state = step(watching, { ...opened(watching, crowd(6, 0)), tick: 2 });
    expect(state.people.some((p) => occupiedBy(p) === 1)).toBe(true);
  });
});

describe("乱流", () => {
  // 中央の広場。混んで乱れていれば、進みたい向きと関係なく押し流される
  const stage = calm(stageOf(["...", "...", "..S"], { audience: 0 }));
  const always = surging(stage, { turbulence: 0, shoveChance: 1, wave: { delay: 1, period: 2 } });

  it.prop(
    "crowd-danger-turbulence: 押し流される先は通れる隣だけで、押し込める上限を超えない",
    { seed: int(0, 10_000), count: int(6, 10), ticks: int(1, 20) },
    ({ seed, count, ticks }) => {
      const seeded = { ...always, seed };
      let state = opened(seeded, crowd(count, 4));
      for (let i = 0; i < ticks; i++) {
        state = step(seeded, state);
        for (const p of state.people) {
          if (p.toward !== null) expect(neighbors(seeded.venue.grid, p.at)).toContain(p.toward);
        }
        for (const n of densityOf(state.people).values()) {
          expect(n).toBeLessThanOrEqual(Math.max(count, seeded.rules.surge.crushCapacity));
        }
      }
    },
  );

  it("crowd-danger-turbulence: 自分の意思と関係なく、目的地から遠ざかる向きにも流される", () => {
    const targets = Array.from({ length: 30 }, (_, seed) => {
      const seeded = { ...always, seed };
      return step(seeded, opened(seeded, crowd(6, 4))).people.map(occupiedBy);
    }).flat();
    // 駅は右下なので、上 (1) と左 (3) は遠ざかる向き
    expect(targets).toContain(1);
    expect(targets).toContain(3);
  });

  it("crowd-danger-turbulence: 穏やかな場所では、目的地へ向かう向きにしか進まない", () => {
    const targets = step(stage, opened(stage, crowd(6, 4))).people.map(occupiedBy);
    expect(targets.every((cell) => [4, 5, 7].includes(cell))).toBe(true);
  });

  it("crowd-movement-reproducible: 押し流される向きも、同じ種なら同じになる", () => {
    const run = () => times(always, opened(always, crowd(8, 4)), 10).people;
    expect(run()).toEqual(run());
  });

  it("shoveOf: 抽選に外れた人と、行き先の無い人は動かない", () => {
    const options = [1, 3];
    expect(shoveOf({ seed: 1, tick: 1, id: 0, chance: 0 }, options)).toBeNull();
    expect(shoveOf({ seed: 1, tick: 1, id: 0, chance: 1 }, [])).toBeNull();
    expect(options).toContain(shoveOf({ seed: 1, tick: 1, id: 0, chance: 1 }, options));
  });
});

describe("押し流される先", () => {
  // 中央 (4) の周りは、上が建物、左が柵、右が満員。空いているのは下 (7) だけ
  const stage = calm(stageOf([".#.", "...", "..S"], { audience: 0 }));
  const fences = new Map([[3, "vertical" as const]]);
  const always = surging(stage, { turbulence: 0, shoveChance: 1, wave: { delay: 1, period: 2 } });

  it.prop(
    "crowd-danger-turbulence: 建物、柵の向こう、満員の場所へは流されない",
    { seed: int(0, 10_000) },
    ({ seed }) => {
      const people = [...crowd(6, 4), ...crowd(rules.capacity, 5, 100)];
      const seeded = { ...always, seed };
      const state = step(seeded, opened(seeded, people, { ...emptyLayout, fences }));
      const center = state.people.filter((p) => p.id < 100).map(occupiedBy);
      expect(center.filter((cell) => cell !== 4 && cell !== 7)).toEqual([]);
    },
  );

  it("crowd-danger-turbulence: 目的地へ行けない場所では、流されない", () => {
    const cut = surging(calm(stageOf(["...#S"], { audience: 0 })), { turbulence: 0, shoveChance: 1 });
    const state = step(cut, opened(cut, crowd(6, 1)));
    expect(state.people.every((p) => p.toward === null)).toBe(true);
  });

  it("shoveOf: 抽選の値が確率とちょうど同じなら動かない", () => {
    const chance = drawAt(1 ^ CHANCE_SALT, 2, 3);
    expect(shoveOf({ seed: 1, tick: 2, id: 3, chance }, [9])).toBeNull();
  });

  it("crowd-movement-reproducible: 押し流される先は版をまたいで変わらない", () => {
    const picks = Array.from({ length: 12 }, (_, id) =>
      shoveOf({ seed: 12345, tick: 6, id, chance: 0.5 }, [0, 1, 2, 3]),
    );
    expect(picks).toEqual([null, null, 0, 0, null, 0, 3, null, 1, null, null, 3]);
  });
});

describe("空間を求めて押す", () => {
  const { surge, capacity, orderlyCapacity } = rules;

  it.prop(
    "苦しくない人は定員まで。苦しい人は押し込める上限まで。整理が届く所は整理の定員まで",
    { here: int(0, 20), guarded: Schema.Boolean },
    (a) => {
      const limit = limitInto(rules, a.here, a.guarded);
      const expected = a.guarded ? orderlyCapacity : a.here >= surge.pushDensity ? surge.crushCapacity : capacity;
      expect(limit).toBe(expected);
    },
  );

  // 右端の観覧場所が満員で、手前の人は行き場がない
  const stage = calm(stageOf([".v"], { audience: 0, dismissalTick: 100 }));
  /** 刻 1 は、観覧場所まで 1 歩の場所が波の進む番 */
  const packed = (behind: number): SimState => ({
    ...opened(stage, [...crowd(behind, 0), ...crowd(capacity, 1, 100)]),
    tick: 1,
  });

  it("crowd-danger-push-for-space: 身動きが取れない人は満員の場所へも押し入り、圧力が隣へ伝わる", () => {
    const state = step(stage, packed(surge.pushDensity));
    expect(countAt(state, 1)).toBeGreaterThan(capacity);
    expect(countAt(state, 1)).toBeLessThanOrEqual(surge.crushCapacity);
  });

  it("crowd-danger-push-for-space: 苦しくなければ満員の場所へは踏み出さない", () => {
    const state = step(stage, packed(surge.pushDensity - 1));
    expect(countAt(state, 1)).toBe(capacity);
  });
});

describe("転倒", () => {
  // 必ず抽選に当たる舞台
  const stage = stageOf(["....S"], { audience: 0 });
  /** 東へ向かう列。先頭は満員のマスへ踏み出したばかりで、後ろはその手前で待っている */
  const queue = [
    ...crowd(rules.capacity, 1).map((p) => ({ ...p, toward: 2 })),
    ...crowd(rules.surge.pushDensity - 1, 1, 50, 0),
  ];

  it("crowd-danger-domino: 詰まって同じ向きに進む列で一人が転ぶと、後ろが倒れて事故になる", () => {
    const state = step(stage, opened(stage, queue));
    expect(state.accident).toEqual(Accident.Domino({ cell: 2, fallen: [1] }));
  });

  it("crowd-danger-stumble-in-open: 後ろに詰まった人がいなければ、転んでも事故にならない", () => {
    const state = step(stage, opened(stage, crowd(6, 2, 0, 1)));
    expect(state.risk.size).toBeGreaterThan(0);
    expect(state.accident).toBeNull();
  });
});

describe("歩みの量", () => {
  it("1 セルは CELL_UNITS で、波が無ければ 1 刻で歩みの分だけ進む", () => {
    const stage = calm(stageOf(["...S"], { audience: 0 }));
    const state = step(stage, opened(stage, [person(0, 0, CELL_UNITS - 1)]));
    expect(state.people[0]?.progress).toBe(CELL_UNITS - 1);
  });
});
