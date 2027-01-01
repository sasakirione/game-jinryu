// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  conditionsAt,
  crowdingOf,
  fairWeather,
  fleesRain,
  footingOf,
  footprintOf,
  grips,
  type Heat,
  heatLoadOf,
  heatOf,
  roomFor,
  sightRadiusIn,
  slipOf,
  type Weather,
} from "./weather";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const order: ReadonlyArray<Heat> = ["caution", "warning", "severe", "danger"];
const shower: Weather = { ...fairWeather, cloudburst: 10 };

describe("heatOf", () => {
  it("weather-heat-illness: 暑さ指数の区分は 25、28、31 が境目", () => {
    expect([24.9, 25, 27.9, 28, 30.9, 31].map(heatOf)).toEqual([
      "caution",
      "warning",
      "warning",
      "severe",
      "severe",
      "danger",
    ]);
  });

  it.prop("暑さ指数が上がって区分が下がることはない", { wbgt: int(-10, 45), more: int(0, 20) }, ({ wbgt, more }) => {
    expect(order.indexOf(heatOf(wbgt + more))).toBeGreaterThanOrEqual(order.indexOf(heatOf(wbgt)));
  });

  it("weather-heat-illness: 注意では具合が悪くならず、区分が上がるほど起きやすい", () => {
    expect(order.map(heatLoadOf)).toEqual([0, 0.3, 1, 3]);
  });
});

describe("conditionsAt", () => {
  it("基準の天気は、暑くない晴れ", () => {
    expect(fairWeather).toEqual({ sky: "clear", wbgt: 20, frozen: false, cloudburst: null });
  });

  it.prop("晴れの日はいつでも、乾いていて傘を差さない", { tick: int(0, 10000) }, ({ tick }) => {
    expect(conditionsAt(fairWeather, tick)).toEqual({ surface: "dry", umbrellas: false });
  });

  it.prop("weather-rain-slower: 雨の日は初めから路面が濡れて傘を差す", { tick: int(0, 10000) }, ({ tick }) => {
    expect(conditionsAt({ ...fairWeather, sky: "rain" }, tick)).toEqual({ surface: "wet", umbrellas: true });
  });

  it.prop("weather-sudden-rain: 急な雨は決まった刻から降り続く", { tick: int(0, 100) }, ({ tick }) => {
    expect(conditionsAt(shower, tick).umbrellas).toBe(tick >= 10);
    expect(conditionsAt(shower, tick).surface).toBe(tick >= 10 ? "wet" : "dry");
  });

  it.prop("weather-slippery: 凍った路面は雨でも凍ったまま", { tick: int(0, 100), rain: Schema.Boolean }, (c) => {
    const weather: Weather = { ...fairWeather, frozen: true, sky: c.rain ? "rain" : "clear" };
    expect(conditionsAt(weather, c.tick)).toEqual({ surface: "frozen", umbrellas: c.rain });
  });
});

describe("路面", () => {
  it("weather-slippery: 乾き、濡れ、凍結の順に遅く滑りやすい", () => {
    expect(["dry", "wet", "frozen"].map((s) => footingOf(s as "dry"))).toEqual([1000, 950, 866]);
    expect(["dry", "wet", "frozen"].map((s) => slipOf(s as "dry"))).toEqual([1, 1.5, 2]);
  });
});

describe("grips", () => {
  const Step = { tick: int(0, 100000), id: int(0, 5000) };

  it.prop("晴れの乾いた路面では、毎刻足が前に出る", Step, ({ tick, id }) => {
    expect(grips(1000, tick, id)).toBe(true);
  });

  it.prop(
    "weather-slippery: 1000 刻のうち足が前に出るのは、路面の値の回数ちょうど",
    { footing: int(0, 1000), id: int(0, 5000) },
    ({ footing, id }) => {
      expect(Array.from({ length: 1000 }, (_, tick) => grips(footing, tick, id)).filter(Boolean).length).toBe(footing);
    },
  );
});

describe("傘", () => {
  const dry = { surface: "dry", umbrellas: false } as const;
  const wet = { surface: "wet", umbrellas: true } as const;

  it("weather-umbrellas: 傘を差すと一人が 1.15 人分の場所を取る", () => {
    expect([footprintOf(dry), footprintOf(wet)]).toEqual([1, 1.15]);
    expect([0, 1].map((n) => crowdingOf(n, 1.15))).toEqual([0, 1]);
    expect(crowdingOf(5, 1.15)).toBeCloseTo(5.6);
    // 花火大会の上限 12 人は 10 人に、警備員の整理の 8 人は 7 人になる
    expect([0, 1, 8, 12].map((n) => roomFor(n, 1.15))).toEqual([0, 1, 7, 10]);
  });

  const Counts = { count: int(0, 50), capacity: int(0, 50) };

  it.prop("傘が無ければ人数も上限も変わらない", Counts, ({ count, capacity }) => {
    expect(crowdingOf(count, 1)).toBe(count);
    expect(roomFor(capacity, 1)).toBe(capacity);
  });

  it.prop("weather-umbrellas: 同じ広さに入れる人数は増えない", Counts, ({ capacity }) => {
    const room = roomFor(capacity, 1.15);
    expect(room).toBeLessThanOrEqual(capacity);
    // 上限まで入れても、傘なしの上限を超える混み方にはならない。もう 1 人は超える
    expect(crowdingOf(room, 1.15)).toBeLessThanOrEqual(capacity);
    if (capacity > 0) expect(crowdingOf(room + 1, 1.15)).toBeGreaterThan(capacity);
  });

  it.prop("weather-umbrellas: 傘を差すと近くまでしか見通せない", { radius: int(3, 40) }, ({ radius }) => {
    expect(sightRadiusIn(radius, dry)).toBe(radius);
    expect(sightRadiusIn(radius, wet)).toBeLessThan(radius);
    expect(sightRadiusIn(radius, wet)).toBeGreaterThan(0);
  });

  it("weather-umbrellas: 花火大会の見通し 8 は 5 になる", () => {
    expect(sightRadiusIn(8, wet)).toBe(5);
  });
});

describe("fleesRain", () => {
  it("種が違えば、帰る観客の顔ぶれも違う", () => {
    const crowds = Array.from({ length: 32 }, (_, seed) =>
      Array.from({ length: 64 }, (_, id) => (fleesRain(shower, seed, 10, id) ? "1" : "0")).join(""),
    );
    expect(new Set(crowds).size).toBe(32);
  });

  const Who = { seed: int(0, 1000), id: int(0, 5000), tick: int(0, 100) };

  it.prop("急な雨の前や、雨の予定が無ければ誰も帰らない", Who, ({ seed, id, tick }) => {
    expect(fleesRain(fairWeather, seed, tick, id)).toBe(false);
    expect(fleesRain({ ...fairWeather, cloudburst: tick + 1 }, seed, tick, id)).toBe(false);
  });

  it.prop("weather-sudden-rain: 一度帰ると決めた人は気が変わらない", Who, ({ seed, id, tick }) => {
    expect(fleesRain(shower, seed, tick + 10, id)).toBe(fleesRain(shower, seed, 10, id));
  });

  it.prop("weather-sudden-rain: 帰るのは一部で、約 3 割", { seed: int(0, 200) }, ({ seed }) => {
    const leaving = Array.from({ length: 1000 }, (_, id) => fleesRain(shower, seed, 10, id)).filter(Boolean).length;
    expect(leaving).toBeGreaterThan(220);
    expect(leaving).toBeLessThan(380);
  });
});
