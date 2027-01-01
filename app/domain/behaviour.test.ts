// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { yieldDelay } from "./clearing";
import { fresh, UNWELL } from "./condition";
import { occupiedBy, type Person } from "./crowd";
import { advanceUntil, person, rules, stageOf } from "./fixtures";
import { cellAt, distanceBetween, sizeOf } from "./grid";
import { PATIENCE } from "./party";
import { type Profile, profileOf, standard, uniform } from "./profile";
import { routesFor } from "./routes";
import { apply, Command, Intervention, remainingInterventions, Session, start } from "./session";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import type { Passage } from "./venue";
import { around, FLOW_REACH } from "./wayfinding";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const traits = (id: number, overrides: Partial<Profile> = {}): Profile => ({
  ...profileOf(1, uniform, id),
  ...overrides,
});

/** 100 ずつ進むので、空いた道では 1 刻で 1 セル */
const walker = (id: number, at: number, overrides: Partial<Profile> = {}, rest: Partial<Person> = {}): Person =>
  person(id, at, { profile: traits(id, overrides), ...rest });

const pair = (a: number, b: number, overrides: Partial<Profile> = {}): ReadonlyArray<Person> => [
  walker(0, a, { party: 0, partySize: 2, ...overrides }),
  walker(1, b, { party: 0, partySize: 2, ...overrides }),
];

const opened = (stage: Stage, people: ReadonlyArray<Person>, over: Partial<SimState> = {}): SimState => ({
  ...openVenue(stage, emptyLayout),
  people,
  ...over,
});
const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);
const where = (state: SimState) => state.people.map((p) => occupiedBy(p));
const one = (stage: Stage, state: SimState) => where(step(stage, state));

const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));
const rejection = (session: Session, command: Command): string => {
  const result = apply(session, command);
  return Result.isFailure(result) ? result.failure : "accepted";
};
const order = (intervention: Intervention) => Command.Intervene({ intervention });
const withSim = (session: Session, over: (sim: SimState) => Partial<SimState>): Session => {
  if (session._tag !== "Running") throw new Error("開場していない");
  return Session.Running({ ...session, sim: { ...session.sim, ...over(session.sim) } });
};
const simOf = (session: Session): SimState => {
  if (session._tag === "Planning") throw new Error("開場していない");
  return session.sim;
};

describe("連れ", () => {
  const road = stageOf([".........S"], { audience: 0 });

  it("pedestrian-behavior-group-together: 見える連れが遅れると待ち、遅れた連れは追いかける", () => {
    expect(one(road, opened(road, pair(5, 0)))).toEqual([5, 1]);
  });

  it("pedestrian-behavior-group-together: 少しの差なら待たない。一人で来た人は待たない", () => {
    expect(one(road, opened(road, pair(3, 1)))).toEqual([4, 2]);
    expect(one(road, opened(road, [walker(0, 5), walker(1, 0)]))).toEqual([6, 1]);
  });

  it("pedestrian-behavior-wait-at-exit: 連れが見えなくなったら、出口の近くで立ち止まって待つ", () => {
    const dim = stageOf([".........S"], { audience: 0, rules: { ...rules, sightRadius: 2 } });
    expect(one(dim, opened(dim, pair(4, 0)))).toEqual([5, 1]);
    expect(one(dim, opened(dim, pair(5, 0)))).toEqual([5, 1]);
  });

  it("pedestrian-behavior-wait-at-exit: 出口にいても連れを待つ間は出ない", () => {
    const state = step(road, opened(road, pair(9, 0)));
    expect(state.people).toHaveLength(2);
    expect(state.people[0]?.condition.waited).toBeGreaterThan(0);
  });

  it("pedestrian-behavior-wait-at-exit: 待ちきれなくなったら帰る", () => {
    const [leader, lagger] = pair(9, 0) as [Person, Person];
    const tired = { ...leader, condition: { ...fresh, waited: PATIENCE } };
    expect(step(road, opened(road, [tired, lagger])).people).toHaveLength(1);
  });

  it("pedestrian-behavior-wait-at-exit: 立ち止まった人の後ろは進みが遅くなる", () => {
    const blocked = [2, 3, 4].map((id) => walker(id, 4, {}, { toward: 5, pace: 0 }));
    const behind = walker(5, 4, {}, { pace: 100 });
    const state = times(road, opened(road, [...blocked, behind]), 2);
    const alone = times(road, opened(road, [behind]), 2);
    expect(state.people.at(-1)?.at).toBeLessThan(alone.people[0]?.at as number);
  });

  const plaza = stageOf(["........", "........", "....S..."], { audience: 0 });

  it.prop(
    "pedestrian-behavior-group-together: 連れを待っても、いつかは全員が出口を出る",
    { cells: Schema.Array(int(0, 23)).check(Schema.isMinLength(1), Schema.isMaxLength(4)) },
    ({ cells }) => {
      const party = cells.map((cell, id) => walker(id, cell, { party: 0, partySize: cells.length }));
      const end = advanceUntil(
        opened(plaza, party),
        (s) => s.people.length === 0,
        (s) => step(plaza, s),
      );
      expect(end.left).toBe(cells.length);
    },
  );
});

describe("花火に立ち止まる", () => {
  const base = stageOf(["v....E"], { audience: 0, dismissalTick: 10, inboundUntil: 20 });
  const stage = { ...base, venue: { ...base.venue, lookouts: new Set([3]) } };
  const inbound = (overrides: Partial<Profile>, rest: Partial<Person> = {}) =>
    walker(0, 3, overrides, { bound: true, ...rest });

  it("pedestrian-behavior-stop-to-watch: 見える道では、立ち止まる人が花火の間は見上げる", () => {
    expect(one(stage, opened(stage, [inbound({ watcher: true })]))).toEqual([3]);
    expect(one(stage, opened(stage, [inbound({ watcher: false })]))).toEqual([2]);
    expect(one(stage, opened(stage, [walker(0, 4, { watcher: true }, { bound: true })]))).toEqual([3]);
  });

  it("pedestrian-behavior-stop-to-watch: 花火が終われば歩き出す", () => {
    expect(one(stage, opened(stage, [inbound({ watcher: true })], { tick: 10 }))).toEqual([2]);
  });

  it("pedestrian-behavior-stop-to-watch: 後ろから来る人の流れが滞る", () => {
    const standing = [1, 2, 3].map((id) => walker(id, 3, { watcher: true }, { bound: true }));
    const follower = walker(4, 4, {}, { bound: true });
    const slow = times(stage, opened(stage, [...standing, follower]), 2);
    const free = times(stage, opened(stage, [follower]), 2);
    expect(slow.people.at(-1)?.at).toBeGreaterThan(free.people[0]?.at as number);
  });
});

describe("場所を空ける指令", () => {
  /* 0 1 2 3 4 5 6 / 観覧場所は 0〜2、警備員は 1 (届くのは 0〜2 と 7〜10) */
  const stage = stageOf(["vvv....", "......S"], {
    audience: 0,
    dismissalTick: 400,
    rules: { ...rules, guardRadius: 2, comfortDensity: 5 },
  });
  const layout = { ...emptyLayout, guards: [8] };
  const settled = (cell: number, reluctance: number) => walker(0, cell, { reluctance });
  const clearing = (people: ReadonlyArray<Person>, tick = 0): SimState => ({
    ...openVenue(stage, layout),
    people,
    clearing: 0,
    tick,
  });

  it("pedestrian-behavior-keep-spot: すぐには動かず、しばらくして警備員から離れる", () => {
    const delay = yieldDelay(0.5, true);
    expect(delay).toBeGreaterThan(0);
    expect(one(stage, clearing([settled(1, 0.5)], delay - 1))).toEqual([1]);
    expect(one(stage, clearing([settled(1, 0.5)], delay))).toEqual([2]);
    const gone = times(stage, clearing([settled(1, 0.5)], delay), 20);
    expect([0, 1, 2, 7, 8, 9, 10]).not.toContain(gone.people[0]?.at);
  });

  it("pedestrian-behavior-keep-spot: 指令が無ければ動かない", () => {
    expect(one(stage, { ...openVenue(stage, layout), people: [settled(1, 0)], tick: 300 })).toEqual([1]);
  });

  it.prop(
    "pedestrian-behavior-keep-spot: 花火の間は、終わった後より動きにくい",
    { reluctance: int(0, 100) },
    ({ reluctance }) => {
      expect(yieldDelay(reluctance / 100, true)).toBeGreaterThan(yieldDelay(reluctance / 100, false));
    },
  );

  it("pedestrian-behavior-keep-spot: 立ち止まって見ていた人も歩き出す", () => {
    const venue = { ...stage.venue, lookouts: new Set([9]) };
    const viewed = { ...stage, venue };
    const watcher = walker(0, 9, { watcher: true, reluctance: 0 }, { bound: true });
    expect(one(viewed, { ...clearing([watcher], 0) })).toEqual([9]);
    expect(one(viewed, { ...clearing([watcher], yieldDelay(0, true)) })).not.toEqual([9]);
  });

  it("pedestrian-behavior-keep-spot: 空けた観覧場所には入り直さない", () => {
    const outside = walker(0, 4, {}, { bound: true });
    expect(times(stage, clearing([outside]), 5).people[0]?.at).toBeGreaterThanOrEqual(3);
  });

  it("pedestrian-behavior-keep-spot: 指令は手数を 1 使い、二度は出せず、警備員がいないと出せない", () => {
    const crowd = { ...stage, audience: 1 };
    const planned = ok(start(crowd), Command.Toggle({ piece: "guard", cell: 8 }));
    const running = ok(planned, Command.Open());
    const cleared = ok(running, order(Intervention.ClearSpots()));
    expect(simOf(cleared).clearing).toBe(0);
    expect(remainingInterventions(cleared)).toBe(2);
    expect(rejection(cleared, order(Intervention.ClearSpots()))).toBe("already-clearing");
    expect(rejection(ok(start(crowd), Command.Open()), order(Intervention.ClearSpots()))).toBe("no-guard");
  });
});

/*
 * 0 . . . . .
 * 5 . # . # #    西の道は 5, 10、中の道は 7, 12
 *10 . # . # #
 *15 . . . . .
 *     出口は下の行
 */
const fork = (overrides: Partial<Stage> = {}) => {
  const west: Passage = { id: "west", name: "西", cells: new Set([5, 10]), inbound: "north" };
  const mid: Passage = { id: "mid", name: "中", cells: new Set([7, 12]), inbound: "north" };
  return stageOf([".....", ".#.##", ".#.##", "..S.."], { audience: 0, ...overrides }, [west, mid]);
};

describe("帰り道の選び方", () => {
  const stage = fork();
  const used = (state: SimState, cells: ReadonlyArray<number>) =>
    Array.from({ length: 12 }).reduce<{ state: SimState; seen: boolean }>(
      ({ state, seen }) => {
        const next = step(stage, state);
        return { state: next, seen: seen || where(next).some((cell) => cells.includes(cell)) };
      },
      { state, seen: false },
    ).seen;
  /** 上の行の中ほど。中の道が近い */
  const from = (overrides: Partial<Profile>, habit: string | null) =>
    walker(0, 2, overrides, { condition: { ...fresh, habit } });

  it("pedestrian-behavior-familiar-route: 土地勘のない人は来た道を選び、土地勘のある人は近道を使う", () => {
    expect(used(opened(stage, [from({ local: false }, "west")]), [5, 10])).toBe(true);
    expect(used(opened(stage, [from({ local: true }, "west")]), [5, 10])).toBe(false);
  });

  it("pedestrian-behavior-familiar-route: 来た道が無い人は大きな道を選ぶ", () => {
    const wide: Passage = { id: "west", name: "西", cells: new Set([0, 5, 10]), inbound: "north" };
    const big = stageOf([".....", ".#.##", ".#.##", "..S.."], { audience: 0 }, [
      wide,
      stage.venue.passages[1] as Passage,
    ]);
    const walked = times(big, opened(big, [from({ local: false }, null)]), 3);
    expect([5, 10, 15]).toContain(walked.people[0]?.at);
  });

  it("pedestrian-behavior-familiar-route: 来るときに通った通路を覚える", () => {
    const hill = fork({ dismissalTick: 100 });
    const venue = { ...hill.venue, viewing: [2] };
    const arriving = { ...hill, venue };
    const state = times(arriving, opened(arriving, [walker(0, 15, { local: false }, { bound: true })]), 10);
    expect(state.people[0]?.condition.habit).toBe("west");
  });

  it("pedestrian-behavior-familiar-route: 来た道が規制されていれば、別の道を使う", () => {
    const restricted = new Set(["west"]);
    const state = opened(stage, [from({ local: false }, "west")], {
      restricted,
      routes: routesFor(stage, emptyLayout, restricted),
    });
    expect(used(state, [7, 12])).toBe(true);
  });

  const moving = (id: number, at: number, toward: number) => walker(id, at, {}, { toward, pace: 0 });

  it("pedestrian-behavior-follow-others: 道を知らない人は、分かれ道で多くの人が向かう方へ進む", () => {
    const plaza = stageOf([".....", ".....", "..S.."], { audience: 0 });
    // 左へ向かう人が 4 人
    const flow = [11, 12, 13, 14].map((id) => moving(id, 3, 2));
    const step1 = (local: boolean, crowd: ReadonlyArray<Person>) =>
      one(plaza, opened(plaza, [walker(1, 4, { local }), ...crowd]))[0];
    const own = step1(true, flow);
    expect(step1(false, flow)).toBe(3);
    expect(step1(false, flow.slice(0, 3))).toBe(own);
    expect(own).toBe(9);
  });

  it("pedestrian-behavior-obey-guide: 案内する警備員が見える人は案内の道を選び、見えない人は変えない", () => {
    const layout = { ...emptyLayout, guards: [0] };
    const guided = (seeing: number, overrides: Partial<Profile> = {}) => {
      const dim = { ...stage, rules: { ...rules, sightRadius: seeing } };
      const state = { ...openVenue(dim, layout), people: [walker(0, 2, { obedient: true, ...overrides })] };
      return step(dim, { ...state, guiding: "west" }).people[0];
    };
    expect(guided(8)?.condition.guided).toBe("west");
    expect(occupiedBy(guided(8) as Person)).toBe(1);
    expect(guided(1)?.condition.guided).toBeNull();
    expect(guided(8, { obedient: false })?.condition.guided).toBeNull();
  });

  it("pedestrian-behavior-obey-guide: 指令は手数を使い、同じ案内は重ねて出せない", () => {
    const staffed = { ...stage, audience: 1, venue: { ...stage.venue, viewing: [4] } };
    const running = ok(ok(start(staffed), Command.Toggle({ piece: "guard", cell: 0 })), Command.Open());
    const guide = order(Intervention.Guide({ passage: "west" }));
    const guiding = ok(running, guide);
    expect(simOf(guiding).guiding).toBe("west");
    expect(remainingInterventions(guiding)).toBe(2);
    expect(rejection(guiding, guide)).toBe("already-guiding");
    expect(rejection(guiding, order(Intervention.Guide({ passage: "mid" })))).toBe("accepted");
    expect(rejection(running, order(Intervention.Guide({ passage: "none" })))).toBe("unknown-passage");
    const closed = ok(running, order(Intervention.Restrict({ passage: "west" })));
    expect(rejection(closed, guide)).toBe("already-restricted");
    expect(rejection(ok(start(staffed), Command.Open()), guide)).toBe("no-guard");
  });
});

describe("流れを見る範囲", () => {
  it.prop(
    "pedestrian-behavior-follow-others: 周りとして見るのは、盤上の決まった歩数以内のマスすべて",
    { x: int(0, 11), y: int(0, 8) },
    ({ x, y }) => {
      const grid = { width: 12, height: 9 };
      const at = cellAt(grid, x, y);
      const near = Array.from({ length: sizeOf(grid) }, (_, c) => c).filter(
        (c) => distanceBetween(grid, at, c) <= FLOW_REACH,
      );
      expect([...around(grid, at)].sort((a, b) => a - b)).toEqual(near);
    },
  );
});

describe("規制を越える", () => {
  /* 一本道。中ほどの 4 を規制すると、下の迂回路を回ることになる */
  const gate: Passage = { id: "gate", name: "門", cells: new Set([4]), inbound: "west" };
  const stage = stageOf([".......S", ".######.", "........"], { audience: 0 }, [gate]);
  const restricted = new Set(["gate"]);
  const closed = (people: ReadonlyArray<Person>, guards: ReadonlyArray<number> = []): SimState => ({
    ...openVenue(stage, { ...emptyLayout, guards }),
    people,
    restricted,
    routes: routesFor(stage, { ...emptyLayout, guards }, restricted),
  });
  const breaching = (state: SimState) => step(stage, state).people.map((p) => p.condition.breaching);
  const waiting = (first: Partial<Profile>) => [
    walker(0, 3, first, { pace: 0 }),
    walker(1, 3, {}, { pace: 0 }),
    walker(2, 3, {}, { pace: 0 }),
    walker(3, 2, { follower: true }, { pace: 0 }),
  ];

  it("pedestrian-behavior-imitate-breach: 混んで待たされた人が越えると、周りも越え始める", () => {
    const first = step(stage, closed(waiting({ defiant: true })));
    expect(first.people[0]?.condition.breaching).toBe(true);
    expect(step(stage, first).people[3]?.condition.breaching).toBe(true);
    const through = times(stage, closed([walker(0, 3, {}, { condition: { ...fresh, breaching: true } })]), 1);
    expect(where(through)).toEqual([4]);
  });

  it("pedestrian-behavior-imitate-breach: すいていれば越えず、越える人がいなければ続かない", () => {
    expect(breaching(closed([walker(0, 3, { defiant: true })]))).toEqual([false]);
    expect(breaching(closed(waiting({})))).toEqual([false, false, false, false]);
  });

  it("pedestrian-behavior-imitate-breach: 整理の届く所に警備員がいれば誰も越えない", () => {
    const guarded = times(stage, closed(waiting({ defiant: true }), [3]), 5);
    expect(guarded.people.some((p) => p.condition.breaching)).toBe(false);
    const decided = walker(0, 3, {}, { condition: { ...fresh, breaching: true } });
    expect(where(step(stage, closed([decided], [3])))).not.toEqual([4]);
  });

  const restrictNow = (crowd: number, guards: ReadonlyArray<number> = []) => {
    const crowded = { ...stage, audience: 1 };
    const venue = { ...crowded.venue, viewing: [0] };
    const planned = guards.reduce<Session>(
      (s, cell) => ok(s, Command.Toggle({ piece: "guard", cell })),
      start({ ...crowded, venue }),
    );
    const people = Array.from({ length: crowd }, (_, id) => walker(id, 3, { pushy: true }));
    const running = withSim(ok(planned, Command.Open()), () => ({ people }));
    return simOf(ok(running, order(Intervention.Restrict({ passage: "gate" })))).people.filter(
      (p) => p.condition.breaching,
    ).length;
  };

  it("pedestrian-behavior-late-restriction: 混みきってから規制すると押し通ろうとする", () => {
    expect(restrictNow(6)).toBe(6);
    expect(restrictNow(6, [3])).toBe(0);
  });

  it.prop(
    "pedestrian-behavior-late-restriction: 混む前の規制なら誰も押し通らない",
    { early: int(1, rules.comfortDensity), late: int(rules.comfortDensity + 1, 8) },
    ({ early, late }) => {
      expect(restrictNow(early)).toBe(0);
      expect(restrictNow(late)).toBeGreaterThan(restrictNow(early));
    },
  );
});

describe("転んだ人と具合の悪い人", () => {
  const road = stageOf([".....S"], { audience: 0 });
  const fallen = walker(0, 2, {}, { condition: { ...fresh, down: 50 } });

  it("pedestrian-behavior-cooperate: 転んだ人は動けない", () => {
    expect(one(road, opened(road, [fallen]))).toEqual([2]);
    expect(step(road, opened(road, [fallen])).people[0]?.condition.down).toBe(49);
  });

  it("pedestrian-behavior-cooperate: 近くの人は立ち止まって手を貸すか、避ける", () => {
    expect(one(road, opened(road, [fallen, walker(1, 1, { helper: true })]))).toEqual([2, 1]);
    expect(one(road, opened(road, [fallen, walker(1, 1)]))).toEqual([2, 1]);
    const wide = stageOf(["...S.", "....."], { audience: 0 });
    const down = { ...fallen, id: 9, at: 0 };
    expect(one(wide, opened(wide, [down, walker(2, 5)]))).toEqual([0, 6]);
    expect(one(road, opened(road, [fallen, walker(1, 4, { helper: true })]))).toEqual([2, 5]);
  });

  it("pedestrian-behavior-cooperate: 混みきっていれば、手を貸す余裕はない", () => {
    const crush = Array.from({ length: rules.hazard.onsetDensity }, (_, i) =>
      walker(i + 2, 1, { helper: true }, { pace: 100 }),
    );
    expect(one(road, opened(road, [fallen, ...crush])).slice(1)).toContain(2);
  });

  it("pedestrian-behavior-vulnerable: 具合が悪くなると進むのが遅くなる", () => {
    const sick = walker(0, 0, {}, { pace: 40, condition: { ...fresh, distress: UNWELL } });
    expect(step(road, opened(road, [sick])).people[0]?.progress).toBe(20);
  });

  it("pedestrian-behavior-vulnerable: 押し合う所では、子どもと高齢者が大人より早く悪くなる", () => {
    const ages = ["child", "elderly", "adult", "adult", "adult", "adult"] as const;
    const crush = ages.map((age, id) => walker(id, 2, { age }, { pace: 0 }));
    const state = times(road, opened(road, crush), 10);
    expect(state.people.slice(0, 3).map((p) => p.condition.distress)).toEqual([20, 20, 10]);
    const roomy = times(road, opened(road, crush.slice(0, rules.hazard.onsetDensity - 1)), 10);
    expect(roomy.people[0]?.condition.distress).toBe(0);
  });
});

describe("入場と再現", () => {
  const mixed = (seed: number) =>
    stageOf(
      ["vvvvvvvv", "vvvvvvvv", "E......E", "...SS..."],
      { seed, mix: standard, audience: 20, arrivals: { everyTicks: 2, total: 30 }, dismissalTick: 30 },
      [{ id: "a", name: "道", cells: new Set([26, 27]), inbound: "north" }],
    );

  it.prop(
    "pedestrian-behavior-group-together: 連れは同じ入口からまとまって入り、入場の速さは変わらない",
    { seed: int(0, 200), ticks: int(1, 40) },
    ({ seed, ticks }) => {
      const stage = mixed(seed);
      const state = times(stage, openVenue(stage, emptyLayout), ticks);
      const pace = Math.floor(ticks / 2) * stage.venue.entries.length;
      expect(state.entered).toBeGreaterThanOrEqual(Math.min(30, pace));
      expect(state.entered).toBeLessThanOrEqual(Math.min(30, pace + 3));
      const ids = [...state.people.map((p) => p.id)].sort((a, b) => a - b);
      expect(new Set(ids).size).toBe(ids.length);
    },
  );

  it.prop(
    "pedestrian-behavior-reproducible: 同じ舞台で同じ時点に同じ指令を出せば、一人ひとりの動きが同じ",
    { seed: int(0, 200) },
    ({ seed }) => {
      const play = () => {
        const planned = ok(start(mixed(seed)), Command.Toggle({ piece: "guard", cell: 17 }));
        const running = ok(planned, Command.Open());
        const guided = ok(running, order(Intervention.Guide({ passage: "a" })));
        const ticked = Array.from({ length: 50 }).reduce<Session>(
          (s) => (s._tag === "Running" ? ok(s, Command.Tick()) : s),
          guided,
        );
        return simOf(ticked).people;
      };
      expect(play()).toEqual(play());
    },
  );
});
