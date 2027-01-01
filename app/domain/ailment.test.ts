// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { type Ailing, ailingAfter, strikes } from "./ailment";
import type { Person } from "./crowd";
import { ordinary, rules, stageOf } from "./fixtures";
import type { Stage } from "./stage";
import { fairWeather, type Heat } from "./weather";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const heats: ReadonlyArray<Heat> = ["caution", "warning", "severe", "danger"];
const illness = { ratePerTick: 0.001, recoveryTicks: 3 };

const person = (id: number, at: number, toward: number | null = null): Person => ({
  id,
  at,
  toward,
  progress: 0,
  pace: 30,
  came: null,
  bound: false,
  ...ordinary(id),
});

const crowdAt = (cell: number, count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => person(from + i, cell));

const ward = (ratePerTick: number, wbgt = 29): Stage =>
  stageOf([".....", "....."], {
    weather: { ...fairWeather, wbgt },
    rules: { ...rules, illness: { ratePerTick, recoveryTicks: 3 } },
  });

const times = (stage: Stage, people: ReadonlyArray<Person>, ailing: Ailing, n: number, tick = 1): Ailing =>
  n === 0 ? ailing : times(stage, people, ailingAfter(stage, tick, people, ailing), n - 1, tick + 1);

describe("strikes", () => {
  const Case = { heat: int(0, 3), crowding: int(1, 12), more: int(0, 12), draw: int(0, 999) };

  it.prop("weather-heat-illness: 同じ抽選なら、混んだ場所や暑い日で当たりが外れることはない", Case, (c) => {
    const draw = c.draw / 1000;
    const heat = heats[c.heat] as Heat;
    if (strikes(illness, heat, c.crowding, draw)) {
      expect(strikes(illness, heat, c.crowding + c.more, draw)).toBe(true);
      expect(strikes(illness, "danger", c.crowding, draw)).toBe(true);
    }
  });

  it.prop("weather-heat-illness: 注意の区分では当たらない", Case, (c) => {
    expect(strikes(illness, "caution", c.crowding, c.draw / 1000)).toBe(false);
  });

  it("確率は 基準の率 × 区分の倍率 × 混み方の 2 乗", () => {
    // 厳重警戒、混み方 10 なら 0.001 × 1 × 100 = 0.1
    expect([0.099, 0.1].map((draw) => strikes(illness, "severe", 10, draw))).toEqual([true, false]);
    expect([0.299, 0.301].map((draw) => strikes(illness, "danger", 10, draw))).toEqual([true, false]);
  });
});

describe("ailingAfter", () => {
  it.prop("weather-heat-illness: 具合が悪くなった人は、番号で覚えて数え始める", { id: int(0, 5000) }, ({ id }) => {
    expect(ailingAfter(ward(1), 1, [person(id, 0)], new Map())).toEqual(new Map([[id, 0]]));
  });

  it("種が違えば、具合が悪くなる人の顔ぶれも違う", () => {
    const people = Array.from({ length: 10 }, (_, i) => person(i, i));
    const wards = Array.from({ length: 32 }, (_, seed) => {
      const ill = ailingAfter({ ...ward(0.5), seed }, 1, people, new Map());
      return [...ill.keys()].join(",");
    });
    expect(new Set(wards).size).toBeGreaterThan(28);
  });

  it("weather-heat-illness: 混んだ場所の人のほうが早く具合が悪くなる", () => {
    const stage = ward(0.002);
    const crowded = crowdAt(0, 8);
    const alone = [person(100, 4), person(101, 9)];
    const ailing = times(stage, [...crowded, ...alone], new Map(), 10);
    expect(ailing.size).toBeGreaterThan(0);
    expect(alone.some((p) => ailing.has(p.id))).toBe(false);
  });

  it.prop("暑くなければ誰も具合が悪くならない", { count: int(0, 12), tick: int(1, 500) }, ({ count, tick }) => {
    expect(ailingAfter(ward(1, 20), tick, crowdAt(0, count), new Map()).size).toBe(0);
  });

  it.prop(
    "weather-heat-illness: 周りがすいた状態が続くと回復する",
    { at: int(0, 9), calm: int(0, 2) },
    ({ at, calm }) => {
      // 発症の抽選が当たらないように、暑さのない日で回復だけを見る
      const stage = ward(1, 20);
      const after = ailingAfter(stage, 1, [person(0, at)], new Map([[0, calm]]));
      expect(after).toEqual(calm + 1 >= 3 ? new Map() : new Map([[0, calm + 1]]));
    },
  );

  it("周りが混んでいる間は回復せず、数え直しになる", () => {
    // 具合の悪い人の隣のマスに 3 人 (2 人を超える)
    const people = [person(0, 0), ...crowdAt(1, 3, 1)];
    expect(ailingAfter(ward(1, 20), 1, people, new Map([[0, 2]]))).toEqual(new Map([[0, 0]]));
  });

  it("踏み出した人は、踏み出した先の混み方で数える", () => {
    const people = [person(0, 0), ...[1, 2, 3].map((id) => person(id, 4, 1))];
    expect(ailingAfter(ward(1, 20), 1, people, new Map([[0, 2]]))).toEqual(new Map([[0, 0]]));
  });

  it("座り込んだ人どうしが固まっていても、周りの人がいなくなれば回復する", () => {
    const ailing = new Map(crowdAt(0, 8).map((p) => [p.id, 0]));
    expect(times(ward(1, 20), crowdAt(0, 8), ailing, 3).size).toBe(0);
  });

  it("傘を差した雨の日は、同じ人数でも混んでいると数える", () => {
    const stage = ward(1, 20);
    const rain = { ...stage, weather: { ...stage.weather, sky: "rain" as const } };
    const people = [person(0, 0), ...crowdAt(1, 2, 1)];
    const ailing = new Map([[0, 0]]);
    expect(ailingAfter(stage, 1, people, ailing)).toEqual(new Map([[0, 1]]));
    expect(ailingAfter(rain, 1, people, ailing)).toEqual(new Map([[0, 0]]));
  });

  it.prop("同じ刻の同じ状況なら同じ結果", { tick: int(1, 100), count: int(0, 12) }, ({ tick, count }) => {
    const stage = ward(0.01);
    expect(ailingAfter(stage, tick, crowdAt(0, count), new Map())).toEqual(
      ailingAfter(stage, tick, crowdAt(0, count), new Map()),
    );
  });
});
