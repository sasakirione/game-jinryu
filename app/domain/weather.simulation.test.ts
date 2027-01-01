// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { CELL_UNITS, densityOf, type Person } from "./crowd";
import { calmSurge, ordinary, rules, stageOf } from "./fixtures";
import { xOf } from "./grid";
import { apply, Command, Intervention, start } from "./session";
import { openVenue, type SimState, step } from "./simulation";
import { emptyLayout, type Stage } from "./stage";
import { fairWeather, fleesRain, roomFor, type Weather } from "./weather";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const times = (stage: Stage, state: SimState, n: number): SimState =>
  n === 0 ? state : times(stage, step(stage, state), n - 1);

const run = (stage: Stage, ticks: number): SimState => times(stage, openVenue(stage, emptyLayout), ticks);

const rain: Weather = { ...fairWeather, sky: "rain" };
const frozen: Weather = { ...fairWeather, frozen: true };
const shower: Weather = { ...fairWeather, cloudburst: 5 };

const walker = (id: number, at: number, extra: Partial<Person> = {}): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: 33,
  came: null,
  bound: false,
  ...ordinary(id),
  ...extra,
});

/** 右端の観覧場所から左端の出口まで、一本道を歩く */
const road = (weather: Weather, seed = 1) => stageOf(["S...................v"], { audience: 1, seed, weather });

/** 一本道を出口へ向かって進んだ量 */
const advanced = (stage: Stage, ticks: number): number => {
  const person = run(stage, ticks).people[0] as Person;
  const start = stage.venue.viewing[0] as number;
  return (start - person.at) * CELL_UNITS + person.progress;
};

// 一本道を渡りきらない刻数
const Walk = { seed: int(0, 500), ticks: int(20, 40) };

describe("雨と凍結の歩み", () => {
  it.prop("weather-rain-slower: 雨の日の来場者のほうが、同じ時間で進む距離が短い", Walk, ({ seed, ticks }) => {
    expect(advanced(road(rain, seed), ticks)).toBeLessThan(advanced(road(fairWeather, seed), ticks));
  });

  it.prop("weather-slippery: 凍った路面は濡れた路面よりさらに遅い", Walk, ({ seed, ticks }) => {
    expect(advanced(road(frozen, seed), ticks)).toBeLessThan(advanced(road(rain, seed), ticks));
  });
});

describe("滑りやすさ", () => {
  const Crowd = { count: int(6, 12), seed: int(0, 200) };

  it.prop("weather-slippery: 同じ混み方なら、凍った路面の事故の確率は乾いた路面の 2 倍", Crowd, (c) => {
    const at = (weather: Weather) => {
      const stage = stageOf(["v...S"], {
        audience: c.count,
        seed: c.seed,
        weather,
        rules: { ...rules, hazard: { ...rules.hazard, ratePerTick: 0.001 } },
      });
      return run(stage, 1).risk;
    };
    const dry = at(fairWeather);
    expect(dry.size).toBeGreaterThan(0);
    expect(at(frozen)).toEqual(new Map([...dry].map(([cell, p]) => [cell, Math.min(1, p * 2)])));
  });
});

describe("傘", () => {
  /** 大勢が細い道を通って帰る */
  const queue = (weather: Weather, audience: number) =>
    stageOf(["S.........vv"], {
      audience,
      weather,
      rules: { ...rules, surge: calmSurge, hazard: { ...rules.hazard, ratePerTick: 0 }, sightRadius: 1 },
    });

  const most = (stage: Stage, ticks: number): number => {
    let state = openVenue(stage, emptyLayout);
    let peak = 0;
    for (let i = 0; i < ticks; i++) {
      state = step(stage, state);
      // 観覧場所は開場時に詰め込まれているので、通路だけを数える
      for (const [cell, count] of densityOf(state.people)) {
        if (cell > 0 && cell < 10) peak = Math.max(peak, count);
      }
    }
    return peak;
  };

  it("weather-umbrellas: 傘の列は、同じ広さに入る人数が少ない", () => {
    const sunny = most(queue(fairWeather, 80), 300);
    const rainy = most(queue(rain, 80), 300);
    expect(rainy).toBeLessThanOrEqual(roomFor(rules.capacity, 1.15));
    expect(rainy).toBeLessThan(sunny);
  });

  it("weather-umbrellas: 警備員の整理の上限も傘の分だけ下がる", () => {
    const stage = queue(rain, 80);
    let state = openVenue(stage, { ...emptyLayout, guards: [5] });
    let peak = 0;
    for (let i = 0; i < 300; i++) {
      state = step(stage, state);
      peak = Math.max(peak, densityOf(state.people).get(5) ?? 0);
    }
    expect(peak).toBe(roomFor(rules.orderlyCapacity, 1.15));
  });

  it("weather-umbrellas: 晴れなら見通せる先の混雑を、傘を差していると見通せない", () => {
    // 上の道が近道で、6 歩先に人がたまっている。見通せれば下の道へ回る
    const rows = ["S.........v", "..........."];
    const firstStep = (weather: Weather) => {
      const stage = stageOf(rows, { audience: 0, weather, rules: { ...rules, sightRadius: 8, capacity: 20 } });
      const { width } = stage.venue.grid;
      const opened = openVenue(stage, emptyLayout);
      const jam = Array.from({ length: 5 }, (_, i) => walker(i + 1, 4, { bound: true, pace: 0 }));
      const state = step(stage, { ...opened, people: [walker(0, width - 1), ...jam] });
      const moved = state.people[0] as Person;
      return xOf(stage.venue.grid, moved.toward ?? moved.at);
    };
    expect(firstStep(fairWeather)).toBe(10);
    expect(firstStep(rain)).toBe(9);
  });
});

describe("急な雨", () => {
  const Show = { seed: int(0, 500) };
  const show = (weather: Weather, seed: number) =>
    stageOf(["vvvv....S"], { audience: 6, seed, weather, dismissalTick: 1000 });

  it.prop("weather-sudden-rain: 一部の観客は花火の終わりを待たずに駅へ向かう", Show, ({ seed }) => {
    const state = run(show(shower, seed), 120);
    const ids = new Set(state.people.map((p) => p.id));
    const gone = Array.from({ length: 6 }, (_, id) => id).filter((id) => !ids.has(id));
    expect(gone).toEqual(Array.from({ length: 6 }, (_, id) => id).filter((id) => fleesRain(shower, seed, 5, id)));
  });

  it.prop("急な雨が降らなければ、終わりまで誰も帰らない", Show, ({ seed }) => {
    expect(run(show(fairWeather, seed), 120).left).toBe(0);
  });

  it.prop("雨が降り出す前には誰も帰らない", Show, ({ seed }) => {
    expect(run(show(shower, seed), 5).people.every((p) => p.at < 4 && p.toward === null)).toBe(true);
  });

  it("帰る人がいる道を帰り専用にしても、観覧場所へ行けないとは数えない", () => {
    const seed = Array.from({ length: 100 }, (_, s) => s).find((s) => fleesRain(shower, s, 5, 0)) as number;
    const stage = stageOf(["v....S"], { audience: 1, seed, weather: shower, dismissalTick: 1000 }, [
      { id: "lane", name: "道", cells: new Set([1, 2, 3, 4]), inbound: "west" },
    ]);
    let session = Result.getOrThrow(apply(start(stage), Command.Open()));
    for (let i = 0; i < 12; i++) session = Result.getOrThrow(apply(session, Command.Tick()));
    const order = Intervention.OneWay({ passage: "lane", direction: "outbound" });
    expect(Result.isSuccess(apply(session, Command.Intervene({ intervention: order })))).toBe(true);
  });
});

describe("暑さ", () => {
  const hot: Weather = { ...fairWeather, wbgt: 32 };
  const patient = { ...rules, illness: { ratePerTick: 0, recoveryTicks: 1000 } };

  it("開場時は誰も具合が悪くない", () => {
    expect(openVenue(road(hot), emptyLayout).ailing).toEqual(new Map());
  });

  it("weather-heat-illness: 具合が悪くなった人は立ち止まり、出口に着いていても帰らない", () => {
    const stage = stageOf(["S...v"], { audience: 0, rules: patient });
    const opened = openVenue(stage, emptyLayout);
    const people = [walker(0, 0), walker(1, 3, { toward: 2, progress: 40 }), walker(2, 4)];
    const state = times(
      stage,
      {
        ...opened,
        people,
        ailing: new Map([
          [0, 0],
          [1, 0],
        ]),
      },
      10,
    );
    expect(state.people.slice(0, 2)).toEqual(people.slice(0, 2));
    // 具合の悪くない人は進む
    expect(state.people.find((p) => p.id === 2)?.at).not.toBe(4);
  });

  it("weather-heat-illness: 立ち止まった人は流れを妨げる", () => {
    const stage = stageOf(["S...v"], { audience: 0, rules: patient });
    const opened = openVenue(stage, emptyLayout);
    const sitting = Array.from({ length: rules.capacity }, (_, i) => walker(i + 1, 2));
    const people = [walker(0, 3), ...sitting];
    const ailing = new Map(sitting.map((p) => [p.id, 0]));
    const state = times(stage, { ...opened, people, ailing }, 10);
    expect(state.people[0]?.at).toBe(3);
    expect(state.people[0]?.toward).toBe(null);
  });

  it("weather-heat-illness: 暑い日の混雑では具合の悪い人が出て、回復して全員帰れる", () => {
    const stage = stageOf(["S...vv"], {
      audience: 12,
      weather: hot,
      rules: {
        ...rules,
        hazard: { ...rules.hazard, ratePerTick: 0 },
        illness: { ratePerTick: 0.001, recoveryTicks: 5 },
      },
    });
    let state = openVenue(stage, emptyLayout);
    let worst = 0;
    for (let i = 0; i < 2000 && state.people.length > 0; i++) {
      state = step(stage, state);
      worst = Math.max(worst, state.ailing.size);
    }
    expect(worst).toBeGreaterThan(0);
    expect(state.people.length).toBe(0);
  });
});
