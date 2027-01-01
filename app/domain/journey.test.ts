// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import type { Person } from "./crowd";
import { ordinary, stageOf } from "./fixtures";
import { destinationOf, headingOf, settle } from "./journey";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import { fairWeather, fleesRain } from "./weather";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const Clock = { tick: int(0, 50), dismissalTick: int(0, 50), inboundUntil: int(0, 50), bound: Schema.Boolean };

const person = (id: number, at: number, bound: boolean, came: number | null = null): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: 100,
  came,
  bound,
  ...ordinary(id),
});

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

describe("journey: 行き先", () => {
  it.prop("催しの間は全員が観覧場所を目指す", Clock, (c) => {
    if (c.tick < c.dismissalTick) expect(destinationOf(c, c.tick, c)).toBe("viewing");
  });

  it.prop("stage-eclipse-latecomers: 催しの後に丘を目指すのは、向かう途中の人が期限の前にいるときだけ", Clock, (c) => {
    if (c.tick >= c.dismissalTick) {
      expect(destinationOf(c, c.tick, c)).toBe(c.bound && c.tick < c.inboundUntil ? "viewing" : "exit");
    }
  });

  it("stage-eclipse-latecomers: 期限ちょうどの刻には帰る", () => {
    const clock = { dismissalTick: 5, inboundUntil: 8 };
    expect([7, 8].map((tick) => destinationOf(clock, tick, { bound: true }))).toEqual(["viewing", "exit"]);
  });

  it.prop(
    "stage-eclipse-latecomers-go-home: 着いた人は向かう途中ではなくなり、帰りは来た方へも戻れる",
    { bound: Schema.Boolean, atViewing: Schema.Boolean, dismissed: Schema.Boolean },
    ({ bound, atViewing, dismissed }) => {
      const before = person(0, 3, bound, 2);
      const after = settle(before, atViewing, dismissed);
      if (bound && atViewing) expect(after).toEqual({ ...before, bound: false, came: dismissed ? null : 2 });
      else expect(after).toBe(before);
    },
  );
});

describe("journey: 通しの動き", () => {
  // 左端が丘、中ほどが出口、右端が入口。入口の人は出口の前を通って丘へ向かう
  const stage = stageOf(["v..S..E"], {
    audience: 0,
    arrivals: { everyTicks: 1, total: 1 },
    dismissalTick: 0,
    inboundUntil: 100,
  });

  it("開場時の観客は向かう途中ではなく、入口から来る人は向かう途中", () => {
    const open = openVenue({ ...stage, audience: 1 }, emptyLayout);
    expect(open.people.map((p) => p.bound)).toEqual([false]);
    expect(step(stage, open).people.map((p) => p.bound)).toEqual([false, true]);
  });

  it("stage-eclipse-latecomers: 丘へ向かう人は出口の前を素通りする", () => {
    const state = times(stage, openVenue(stage, emptyLayout), 18);
    expect(state.left).toBe(0);
    expect(state.people[0]?.at).toBeLessThan(3);
  });

  it("stage-eclipse-latecomers-go-home: 丘に着いたら引き返して帰る", () => {
    const state = times(stage, openVenue(stage, emptyLayout), 60);
    expect(state.left).toBe(1);
    expect(state.people).toEqual([]);
  });

  it("期限を過ぎて入場した人は、そのまま帰る", () => {
    const late = { ...stage, inboundUntil: 0 };
    const state = times(late, openVenue(late, emptyLayout), 30);
    expect(state.left).toBe(1);
  });

  it("歩いている途中の人は、踏み出し終えるまで着いたことにしない", () => {
    const base = openVenue(stage, emptyLayout);
    const walking: Person = { ...person(0, 0, true), toward: 1, progress: 1, pace: 1 };
    const state = step({ ...stage, arrivals: { everyTicks: 1, total: 0 } }, { ...base, people: [walking] });
    expect(state.people[0]?.bound).toBe(true);
  });

  it.each([
    { tick: 5, came: null },
    { tick: 4, came: 1 },
  ])("stage-eclipse-latecomers-go-home: 催しの後 (刻 $tick) に着くと来た道を忘れる: $came", ({ tick, came }) => {
    const held = { ...stage, dismissalTick: 5, arrivals: { everyTicks: 1, total: 0 } };
    const arrived = { ...person(0, 0, true, 1), pace: 1 };
    const state = step(held, { ...openVenue(held, emptyLayout), tick, people: [arrived] });
    expect(state.people[0]).toMatchObject({ bound: false, came });
  });
});

describe("journey: 急な雨", () => {
  const Rain = { tick: int(0, 50), cloudburst: int(0, 50), seed: int(0, 200), id: int(0, 200), bound: Schema.Boolean };

  it.prop("weather-sudden-rain: 観ている人のうち、雨で帰る人だけが先に出口へ向かう", Rain, (c) => {
    const stage = {
      dismissalTick: 40,
      inboundUntil: 45,
      seed: c.seed,
      weather: { ...fairWeather, cloudburst: c.cloudburst },
    };
    const leaves = !c.bound && fleesRain(stage.weather, c.seed, c.tick, c.id);
    expect(headingOf(stage, c.tick, c)).toBe(leaves ? "exit" : destinationOf(stage, c.tick, c));
  });
});
