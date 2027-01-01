// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { yieldDelay } from "./clearing";
import { fresh } from "./condition";
import { occupiedBy, type Person } from "./crowd";
import { person, rules, stageOf } from "./fixtures";
import { type Profile, profileOf, uniform } from "./profile";
import { routesFor } from "./routes";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import type { Passage } from "./venue";

const walker = (id: number, at: number, overrides: Partial<Profile> = {}, rest: Partial<Person> = {}): Person =>
  person(id, at, { profile: { ...profileOf(1, uniform, id), ...overrides }, ...rest });
const opened = (
  stage: Stage,
  people: ReadonlyArray<Person>,
  over: Partial<SimState> = {},
  guards: ReadonlyArray<number> = [],
): SimState => ({ ...openVenue(stage, { ...emptyLayout, guards }), people, ...over });
const one = (stage: Stage, state: SimState) => step(stage, state).people.map(occupiedBy);

describe("場所を空ける誘導", () => {
  /* 0 が観覧場所、警備員は 0 で届くのは 0〜2、5 は入口でも出口でもないただの道 */
  const stage = stageOf(["v.....S"], {
    audience: 0,
    dismissalTick: 1000,
    rules: { ...rules, guardRadius: 2, capacity: 2, orderlyCapacity: 2 },
  });
  const settled = (at: number) => walker(0, at, { reluctance: 0 });

  it("pedestrian-behavior-keep-spot: 渋る時間は、指令を出した刻から数える", () => {
    const at = (tick: number) => opened(stage, [settled(0)], { clearing: 100, tick }, [0]);
    const delay = yieldDelay(0, true);
    expect(one(stage, at(100 + delay - 1))).toEqual([0]);
    expect(one(stage, at(100 + delay))).toEqual([1]);
  });

  const elapsed = { clearing: 0, tick: 500 };

  it("pedestrian-behavior-keep-spot: 催しが終わった刻からは、渋る時間が短くなる", () => {
    const late = { ...stage, inboundUntil: 2000 };
    const heading = walker(0, 1, { reluctance: 0 }, { bound: true, condition: { ...fresh, cleared: true } });
    const clearing = 1000 - yieldDelay(0, false);
    expect(one(late, opened(late, [heading], { clearing, tick: 1000 }, [0]))).toEqual([2]);
  });

  it("pedestrian-behavior-keep-spot: 退いた人は、空けたことを覚える", () => {
    const moved = step(stage, opened(stage, [settled(0)], elapsed, [0])).people[0];
    expect(moved?.condition.cleared).toBe(true);
    expect(moved && occupiedBy(moved)).toBe(1);
  });

  it("pedestrian-behavior-keep-spot: 満員の先へは退けない", () => {
    const still = [1, 2].map((id) => walker(id, 2, {}, { toward: 1, pace: 0 }));
    expect(one(stage, opened(stage, [settled(0), ...still], elapsed, [0]))[0]).toBe(0);
    expect(one(stage, opened(stage, [settled(0), still[0] as Person], elapsed, [0]))[0]).toBe(1);
  });

  it("pedestrian-behavior-keep-spot: 通りがかりの人と、帰る人は退かない", () => {
    const passing = walker(0, 1, { reluctance: 0 }, { bound: true });
    expect(one(stage, opened(stage, [passing], elapsed, [1]))).toEqual([0]);
    // 出口側に警備員がいる。退くなら 4、帰るなら 6 (出口)
    const leaving = walker(0, 5, { reluctance: 0 }, { condition: { ...fresh, cleared: true } });
    expect(one(stage, opened(stage, [leaving], { clearing: 0, tick: 1000 }, [6]))).toEqual([6]);
  });

  it("pedestrian-behavior-keep-spot: 空けた人は周りに戻らず、指令が無ければ誰でも近づける", () => {
    const back = (cleared: boolean, clearing: number | null) =>
      one(
        stage,
        opened(
          stage,
          [walker(0, 3, {}, { bound: true, condition: { ...fresh, cleared } })],
          { clearing, tick: 500 },
          [0],
        ),
      );
    expect(back(true, 0)).toEqual([3]);
    expect(back(false, 0)).toEqual([2]);
    expect(back(true, null)).toEqual([2]);
    const near = walker(0, 1, {}, { bound: true });
    expect(one(stage, opened(stage, [near], {}, [0]))).toEqual([0]);
  });

  it("pedestrian-behavior-keep-spot: 場所を空けた人も、帰りは警備員の周りを通れる", () => {
    const leaving = walker(0, 0, {}, { condition: { ...fresh, cleared: true } });
    expect(one(stage, opened(stage, [leaving], { clearing: 0, tick: 1000 }, [3]))).toEqual([1]);
  });
});

describe("案内と道のこだわり", () => {
  /* 上の行 0〜4、下の行 15〜19。西の道 {5, 10}、中の道 {7, 12} */
  const west: Passage = { id: "west", name: "西", cells: new Set([0, 5, 10]), inbound: "north" };
  const mid: Passage = { id: "mid", name: "中", cells: new Set([7, 12]), inbound: "north" };
  const base = stageOf([".....", ".#.##", ".#.##", "..S.."], { audience: 0, dismissalTick: 100 }, [west, mid]);
  const stage = { ...base, venue: { ...base.venue, viewing: [2] } };

  it("pedestrian-behavior-familiar-route: 知っている道にこだわるのは帰りだけ", () => {
    const inbound = walker(0, 17, { local: false }, { bound: true });
    expect(one(stage, opened(stage, [inbound]))).toEqual([12]);
  });

  it("pedestrian-behavior-obey-guide: 警備員のうち一人でも見えれば案内に従う", () => {
    const dim = { ...stage, rules: { ...rules, sightRadius: 1 } };
    const state = opened(dim, [walker(0, 2, { obedient: true })], { guiding: "west" }, [1, 19]);
    expect(step(dim, state).people[0]?.condition.guided).toBe("west");
  });

  it("pedestrian-behavior-obey-guide: 案内された人は、人の流れより案内を優先する", () => {
    const plaza = stageOf([".....", ".....", "S...."], { audience: 0 });
    const against = [11, 12, 13, 14].map((id) => walker(id, 2, {}, { toward: 7, pace: 0 }));
    const first = (guided: string | null) =>
      one(plaza, opened(plaza, [walker(0, 3, { local: false }, { condition: { ...fresh, guided } }), ...against]))[0];
    expect(first(null)).toBe(8);
    expect(first("west")).toBe(2);
  });
});

describe("規制を越える条件", () => {
  /* 一本道の中ほど {4, 5} を規制する。下の行は迂回路 */
  const gate: Passage = { id: "gate", name: "門", cells: new Set([4, 5]), inbound: "west" };
  const stage = stageOf([".......S", ".######.", "........"], { audience: 0, rules: { ...rules, guardRadius: 1 } }, [
    gate,
  ]);
  const restricted = new Set(["gate"]);
  const closed = (people: ReadonlyArray<Person>, guards: ReadonlyArray<number> = []) =>
    opened(stage, people, { restricted, routes: routesFor(stage, { ...emptyLayout, guards }, restricted) }, guards);
  const crowd = (count: number, at: number) =>
    Array.from({ length: count }, (_, id) => walker(id, at, { defiant: true }, { pace: 0 }));
  const breaching = (state: SimState) => step(stage, state).people.some((p) => p.condition.breaching);

  it("pedestrian-behavior-imitate-breach: 快適な人数ちょうどまでは、待てる", () => {
    expect(breaching(closed(crowd(rules.comfortDensity, 3)))).toBe(false);
    expect(breaching(closed(crowd(rules.comfortDensity + 1, 3)))).toBe(true);
  });

  it("pedestrian-behavior-imitate-breach: 遠くにいる人と、遠回りにならない人は越えようとしない", () => {
    expect(breaching(closed(crowd(3, 16)))).toBe(false);
    expect(breaching(closed(crowd(3, 6)))).toBe(false);
  });

  const decided = (at: number) => walker(0, at, {}, { condition: { ...fresh, breaching: true } });

  it("pedestrian-behavior-imitate-breach: 整理の届く所にいる人は、先が手薄でも越えない", () => {
    expect(one(stage, closed([decided(3)], [2]))).not.toEqual([4]);
  });

  it("pedestrian-behavior-imitate-breach: 越える人も、整理の届く通路には入れない", () => {
    expect(one(stage, closed([decided(3)], [22]))).toEqual([4]);
    expect(one(stage, closed([decided(3)], [5]))).not.toEqual([4]);
  });

  it("pedestrian-behavior-imitate-breach: 通路の外なら整理の届く所も歩け、中に入った人は進める", () => {
    expect(one(stage, closed([decided(1)], [3]))).toEqual([2]);
    expect(one(stage, closed([decided(4)], [5]))).toEqual([5]);
  });
});

describe("連れと出口", () => {
  const road = stageOf(["...........................S"], { audience: 0, rules: { ...rules, sightRadius: 8 } });
  const pair = (a: number, b: number, rest: Partial<Person> = {}) =>
    [a, b].map((at, id) => walker(id, at, { party: 0, partySize: 2 }, rest));

  it("pedestrian-behavior-group-together: 出口から遠くても、見える連れは待つ", () => {
    expect(one(road, opened(road, pair(8, 3)))).toEqual([8, 4]);
  });

  it("pedestrian-behavior-wait-at-exit: 会場へ向かうときは、見えない連れを待たない", () => {
    const hill = stageOf(["v.........."], {
      audience: 0,
      dismissalTick: 100,
      rules: { ...rules, sightRadius: 1 },
    });
    expect(one(hill, opened(hill, pair(3, 8, { bound: true })))).toEqual([2, 7]);
  });
});

describe("手を貸す", () => {
  /* 下の行の 5 が出口でない道。4 が出口 */
  const stage = stageOf(["....S", "....."], { audience: 0 });
  const fallen = (id: number, at: number) => walker(id, at, {}, { condition: { ...fresh, down: 50 } });
  const first = (helper: boolean, ...down: ReadonlyArray<Person>) =>
    one(stage, opened(stage, [walker(0, 1, { helper }), ...down]))[0];

  it("pedestrian-behavior-cooperate: 手を貸す人は、隣か同じ所の転んだ人のそばで立ち止まる", () => {
    expect(first(true, fallen(1, 6))).toBe(1);
    expect(first(true, fallen(1, 1))).toBe(1);
    expect(first(false, fallen(1, 6))).toBe(2);
    expect(first(true)).toBe(2);
    expect(first(true, fallen(1, 6), fallen(2, 9))).toBe(1);
    expect(first(true, fallen(1, 8))).toBe(2);
  });

  it("pedestrian-behavior-cooperate: 歩いている途中で転んだ人は進まず、出口でも出られない", () => {
    const midway = walker(0, 0, {}, { toward: 1, progress: 30, condition: { ...fresh, down: 5 } });
    expect(step(stage, opened(stage, [midway])).people[0]?.progress).toBe(30);
    expect(step(stage, opened(stage, [fallen(0, 4)])).people).toHaveLength(1);
  });
});

describe("追い越し", () => {
  it("pedestrian-behavior-own-pace: 速い来場者は、すき間があれば遅い来場者を追い越す", () => {
    const road = stageOf(["..........S"], { audience: 0 });
    const slow = walker(0, 2, {}, { pace: 25 });
    const fast = walker(1, 0, {}, { pace: 100 });
    const end = Array.from({ length: 6 }).reduce<SimState>((s) => step(road, s), opened(road, [slow, fast]));
    const [behind, ahead] = end.people.map(occupiedBy);
    expect(ahead).toBeGreaterThan(behind as number);
  });
});

describe("止まっては進む波", () => {
  const stage = stageOf(["v.....S"], { audience: 0, dismissalTick: 1000 });
  const inbound = Array.from({ length: rules.hazard.onsetDensity }, (_, id) => person(id, 4, { bound: true }));
  const stepping = (tick: number) =>
    step(stage, opened(stage, inbound, { tick })).people.filter((p) => occupiedBy(p) !== 4).length;

  it("crowd-danger-stop-and-go: 観覧場所へ向かう途中の人も、止まる番では進めない", () => {
    expect(stepping(2)).toBe(0);
    expect(stepping(0)).toBeGreaterThan(0);
  });
});
