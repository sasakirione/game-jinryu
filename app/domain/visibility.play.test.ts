// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Person } from "./crowd";
import { advanceUntil, clearDay, noShow, ordinary, rules, stageOf } from "./fixtures";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Layout, type Stage } from "./stage";
import type { ShowView, Visibility } from "./visibility";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const night = (overrides: Partial<Visibility> = {}): Visibility => ({ ...clearDay, duskTick: 0, ...overrides });

const stranger = (id: number): Pick<Person, "profile" | "condition"> => {
  const { profile, condition } = ordinary(id);
  return { profile: { ...profile, local: false }, condition };
};

const person = (id: number, at: number, overrides: Partial<Person> = {}): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: 30,
  came: null,
  bound: false,
  // 指定しなければ土地勘の無い人。暗がりで迷うかを調べるため
  ...stranger(id),
  ...overrides,
});

/** 決まった人を置いて開場した状態 */
const withPeople = (stage: Stage, people: ReadonlyArray<Person>, layout: Layout = emptyLayout): SimState => ({
  ...openVenue(stage, layout),
  people,
});

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const find = (state: SimState, id: number): Person => state.people.find((p) => p.id === id) as Person;

describe("visibility-dark-slower: 暗い場所では遅くなり、つまずきやすい", () => {
  // 上の道は街灯があり、下の道は暗い
  const rows = [".....S", "######", ".....S"];
  const litCells = new Set([0, 1, 2, 3, 4, 5]);
  const stage = stageOf(rows, { audience: 0, visibility: night({ litCells }) });

  it("暗い道の来場者のほうが進む距離が短い", () => {
    const state = step(stage, withPeople(stage, [person(0, 0), person(1, 12)]));
    expect(find(state, 0).progress).toBe(30);
    expect(find(state, 1).progress).toBe(24);
  });

  it("照明の届く所は、明るい道と同じように歩く (visibility-player-lighting)", () => {
    const layout = { ...emptyLayout, lamps: [12] };
    const state = step(stage, withPeople(stage, [person(1, 12)], layout));
    expect(find(state, 1).progress).toBe(30);
  });

  it("暗くて混んだ所は、転倒が起きやすい", () => {
    const hazard = { ...rules.hazard, ratePerTick: 0.01 };
    const crowdedAt = (visibility: Visibility) => {
      const jam = stageOf(["..S"], { audience: 0, visibility, rules: { ...rules, hazard, exitPerTick: 0 } });
      const people = Array.from({ length: 6 }, (_, id) => person(id, 2));
      return step(jam, withPeople(jam, people)).risk.get(2) as number;
    };
    expect(crowdedAt(night())).toBeCloseTo(crowdedAt(clearDay) * 2, 10);
    expect(crowdedAt(night({ darkTrip: 1000 }))).toBe(1);
  });
});

describe("visibility-lost-after-dark: 明るいうちに来た人は、暗い帰り道で迷いやすい", () => {
  // 左上の出口へは、上回りと左回りのどちらでも行ける
  const rows = ["S...", "....", "....", "...."];
  const here = 10;
  const lostStage = (visibility: Partial<Visibility>, overrides: Partial<Stage> = {}) =>
    stageOf(rows, {
      audience: 1,
      visibility: night({ duskTick: 1, hesitate: 1, ...visibility }),
      ...overrides,
    });
  /** 日が暮れた後の刻に、分かれ道に立たせる */
  const dusk = (stage: Stage, people: ReadonlyArray<Person>, layout: Layout = emptyLayout) => ({
    ...withPeople(stage, people, layout),
    tick: 1,
  });
  const me = person(0, here);
  const moveOf = (stage: Stage, state: SimState) => find(step(stage, state), 0).toward;

  it("土地勘の無い人は、分かれ道で立ち止まる", () => {
    const stage = lostStage({});
    expect(moveOf(stage, dusk(stage, [me]))).toBeNull();
  });

  it("土地勘の無い人は、分かれ道で周りについていく", () => {
    const stage = lostStage({ hesitate: 0, follow: 1 });
    // 隣の人たちは下へ歩いている。目的地からは遠ざかる
    const others = [person(5, 6, { toward: 10, progress: 1 }), person(6, 9, { toward: 13, progress: 1 })];
    expect(moveOf(stage, dusk(stage, [me, ...others]))).toBe(14);
  });

  it("ついていく人がいなければ、自分で選ぶ", () => {
    const stage = lostStage({ hesitate: 0, follow: 1 });
    expect(moveOf(stage, dusk(stage, [me]))).not.toBeNull();
  });

  it("ついていく先へ踏み出せなければ、自分で選ぶ", () => {
    const stage = lostStage({ hesitate: 0, follow: 1 }, { rules: { ...rules, capacity: 1 } });
    const ahead = person(5, 14);
    const leader = person(6, 9, { toward: 13, progress: 1 });
    expect(moveOf(stage, dusk(stage, [me, ahead, leader]))).not.toBe(14);
    expect(moveOf(stage, dusk(stage, [me, ahead, leader]))).not.toBeNull();
  });

  it.each([
    ["土地勘がある", lostStage({}), emptyLayout, person(0, here, ordinary(0))],
    ["まだ暗くない", lostStage({ duskTick: 100 }), emptyLayout, me],
    ["照明がある", lostStage({}), { ...emptyLayout, lamps: [here] }, me],
    ["暗くなってから来た", lostStage({}, { audience: 0 }), emptyLayout, me],
  ])("%s人は迷わない", (_, stage, layout, who) => {
    expect(moveOf(stage, dusk(stage, [who], layout))).not.toBeNull();
  });

  it("分かれ道でなければ迷わない", () => {
    const stage = lostStage({});
    expect(moveOf(stage, dusk(stage, [person(0, 3)]))).toBe(2);
  });

  it("明るいうちに入口から来た人も、暗い帰り道で迷う", () => {
    const stage = stageOf(["S...", "...E"], {
      audience: 0,
      arrivals: { everyTicks: 1, total: 3 },
      visibility: night({ duskTick: 3 }),
    });
    const after = times(stage, openVenue(stage, emptyLayout), 4);
    // 刻 1 と 2 に来た 2 人が明るいうちの来場
    expect(after.entered).toBe(3);
    expect(after.daylightEntered).toBe(2);
  });

  it("明るいうちに入口から来た人は、分かれ道で迷う", () => {
    const stage = lostStage({}, { audience: 0 });
    expect(moveOf(stage, { ...dusk(stage, [me]), daylightEntered: 1 })).toBeNull();
  });
});

describe("visibility-blocked-by-crowd: 人混みの中では案内や出口が見えない", () => {
  const rows = ["S....", ".....", ".....", "....."];
  const stage = stageOf(rows, {
    audience: 1,
    visibility: night({ hesitate: 1, blockingCrowd: 3 }),
    rules: { ...rules, guardRadius: 0 },
  });
  const me = person(0, 13);
  const guard = { ...emptyLayout, guards: [11] };
  const wall = [1, 2, 3].map((id) => person(id, 12, { pace: 1 }));

  it("見える警備員の案内に従い、迷わず進む", () => {
    expect(find(step(stage, withPeople(stage, [me], guard)), 0).toward).not.toBeNull();
  });

  it("人垣の向こうの警備員は見えず、案内に従えない", () => {
    expect(find(step(stage, withPeople(stage, [me, ...wall], guard)), 0).toward).toBeNull();
  });

  it("暗い所では、遠い警備員は見えない", () => {
    const dim = stageOf(["S.......", "........"], {
      audience: 1,
      visibility: night({ hesitate: 1, darkSight: 2 }),
    });
    const from = person(0, 12);
    const at = (guard: number) =>
      find(step(dim, withPeople(dim, [from], { ...emptyLayout, guards: [guard] })), 0).toward;
    expect(at(10)).not.toBeNull();
    expect(at(9)).toBeNull();
  });

  it("暗くても遠くまで見える舞台でも、人垣はさえぎる", () => {
    const far = { ...stage, visibility: { ...stage.visibility, darkSight: stage.rules.sightRadius } };
    expect(find(step(far, withPeople(far, [me, ...wall], guard)), 0).toward).toBeNull();
  });

  describe("前の人についていくのは、先がすべて人垣のときだけ", () => {
    const open = ["S....", ".....", "....."];
    const blocking = (overrides: Partial<Stage> = {}) =>
      stageOf(open, { audience: 0, visibility: { ...clearDay, blockingCrowd: 3 }, ...overrides });
    const jam = (at: number) => [1, 2, 3].map((id) => person(id, at, { pace: 1 }));

    it("目的地への一歩が 1 つでも空いていれば、自分で選ぶ", () => {
      const stage = blocking();
      const downward = [8, 9].map((id) => person(id, 8, { toward: 13, progress: 1 }));
      const state = step(stage, withPeople(stage, [person(0, 8), ...jam(7), ...downward]));
      expect(find(state, 0).toward).toBe(3);
    });

    it("出口で順番を待つ人は、周りにつられて離れない", () => {
      const stage = blocking({ rules: { ...rules, exitPerTick: 0 } });
      const away = [5, 6].map((id) => person(id, 0, { toward: 1, progress: 1 }));
      expect(find(step(stage, withPeople(stage, [person(0, 0), ...away])), 0).toward).toBeNull();
    });

    it("歩数が同じ隣は、目的地への一歩に数えない", () => {
      // 下の段の中ほどの 2 マスは、どちらからも出口まで同じ歩数
      const twoExits = stageOf(["S..S", "...."], { audience: 0, visibility: { ...clearDay, blockingCrowd: 3 } });
      const westward = [7, 8].map((id) => person(id, 5, { toward: 4, progress: 1 }));
      const state = step(twoExits, withPeople(twoExits, [person(0, 5), ...jam(1), ...jam(4), ...westward]));
      // 同じ歩数の空いた隣があっても目的地には近づかないので、見えないまま前の人に続く
      expect(find(state, 0).toward).toBe(4);
    });
  });

  it("先が見えない来場者は、前の人の動きについていく", () => {
    const narrow = stageOf([".....", "S....", "....."], {
      audience: 0,
      visibility: { ...clearDay, blockingCrowd: 3 },
    });
    // 出口への一歩は詰まっていて、隣の人は下へ歩いている
    const jam = [1, 2, 3].map((id) => person(id, 7, { pace: 1 }));
    const downward = [8, 9, 10, 11].map((id) => person(id, 8, { toward: 13, progress: 1 }));
    const state = step(narrow, withPeople(narrow, [person(0, 8), ...jam, ...downward]));
    expect(find(state, 0).toward).toBe(13);
  });
});

describe("visibility-firework-smoke: 花火の煙が流れてくると見通しが悪くなる", () => {
  const rows = ["SSSSSSS", ".......", ".......", ".......", ".......", "......."];
  const me = person(0, 38);
  const crowd = [1, 2, 3, 4, 5, 6].map((id) => person(id, 17, { pace: 1 }));
  const moveIn = (visibility: Visibility) => {
    const stage = stageOf(rows, { audience: 0, visibility });
    return find(step(stage, withPeople(stage, [me, ...crowd])), 0).toward;
  };

  it("煙の中では近くしか見えず、混雑の先の異変に気づくのが遅れる", () => {
    const smoke = { toward: "north", startTick: -100, ticksPerCell: 1, reach: 6 } as const;
    expect(moveIn(clearDay)).not.toBe(31);
    expect(moveIn({ ...clearDay, smoke, smokeSight: 2 })).toBe(31);
  });
});

describe("visibility-screen-stops-watchers: 目隠しを置くと立ち止まらない", () => {
  const base = stageOf(["S.....v"], { audience: 0, dismissalTick: 50, visibility: { ...clearDay, show: noShow } });
  const stage = { ...base, venue: { ...base.venue, lookouts: new Set([2, 3]) } };
  const walker = person(0, 2, { bound: true, profile: { ...stranger(0).profile, watcher: true } });
  const positionWith = (layout: Layout) => find(times(stage, withPeople(stage, [walker], layout), 8), 0).at;

  it("よく見える所では立ち止まり、目隠しを置くと流れが戻る", () => {
    expect(positionWith(emptyLayout)).toBe(2);
    expect(positionWith({ ...emptyLayout, screens: [2, 3] })).toBeGreaterThan(3);
  });
});

describe("visibility-crowd-toward-view: 見えにくい観客は見える場所へ詰め寄る", () => {
  const show: ShowView = { ...noShow, toward: "north", reach: 2, peopleWall: 2, crush: 4 };
  const rows = ["vv", "vv", "vv", "..", "S."];
  const stage = stageOf(rows, { audience: 0, dismissalTick: 100, visibility: { ...clearDay, show } });
  // 左の列の前の 2 人が、後ろの 1 人の視界をふさぐ
  const front = [person(1, 2, { pace: 1 }), person(2, 2, { pace: 1 })];

  it("花火が上がっている間、見える場所へ移る", () => {
    const state = step(stage, withPeople(stage, [...front, person(0, 4)]));
    expect(find(state, 0).toward).toBe(5);
  });

  it("警備員が整理している所には、上限を超えて詰め寄らない", () => {
    const orderly = { ...stage, rules: { ...rules, orderlyCapacity: 1 } };
    const layout = { ...emptyLayout, guards: [4] };
    const right = person(3, 5, { pace: 1 });
    const state = step(orderly, withPeople(orderly, [...front, right, person(0, 4)], layout));
    expect(find(state, 0).toward).toBeNull();
  });

  it("催しが無ければ、その場で見る", () => {
    const calm = { ...stage, visibility: clearDay };
    expect(find(step(calm, withPeople(calm, [...front, person(0, 4)])), 0).toward).toBeNull();
  });

  it.prop("観客が増えても、見える場所への移動は観覧場所の中", { audience: int(0, 40) }, ({ audience }) => {
    const packed = { ...stage, audience };
    advanceUntil(
      { state: openVenue(packed, emptyLayout), n: 0 },
      ({ n }) => n >= 30,
      ({ state, n }) => {
        const next = step(packed, state);
        for (const p of next.people) expect(p.toward ?? p.at).toBeLessThan(6);
        return { state: next, n: n + 1 };
      },
    );
  });
});
