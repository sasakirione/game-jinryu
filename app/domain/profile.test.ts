// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { paceOf } from "./pedestrian";
import { paceFor, partition, profileOf, standard, uniform } from "./profile";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const seeds = int(0, 1000);
const ids = int(0, 5000);

const crowd = Array.from({ length: 20_000 }, (_, id) => profileOf(1, standard, id));
const share = (test: (p: (typeof crowd)[number]) => boolean) => crowd.filter(test).length / crowd.length;

describe("profile", () => {
  it("pedestrian-behavior-group-together: 6 割に 2 人から 4 人の連れがいる", () => {
    expect(share((p) => p.partySize > 1)).toBeCloseTo(0.6, 2);
    expect(new Set(crowd.map((p) => p.partySize))).toEqual(new Set([1, 2, 3, 4]));
  });

  it("pedestrian-behavior-vulnerable: 子どもと高齢者はそれぞれ約 1 割", () => {
    expect(share((p) => p.age === "child")).toBeGreaterThan(0.08);
    expect(share((p) => p.age === "child")).toBeLessThan(0.12);
    expect(share((p) => p.age === "elderly")).toBeGreaterThan(0.08);
    expect(share((p) => p.age === "elderly")).toBeLessThan(0.12);
  });

  it("pedestrian-behavior-vulnerable: 子どもは必ず大人と連れ立っている", () => {
    expect(crowd.every((p, id) => p.age !== "child" || (p.party !== id && p.partySize > 1))).toBe(true);
  });

  it("pedestrian-behavior-familiar-route: 土地勘のない来場者は半分", () => {
    expect(share((p) => !p.local)).toBeCloseTo(0.5, 1);
  });

  it("pedestrian-behavior-stop-to-watch: 立ち止まって見る人は 3 割", () => {
    expect(share((p) => p.watcher)).toBeCloseTo(0.3, 1);
  });

  it.prop("連れ分けは人数をちょうど使い切り、どの組も 2〜4 人", { n: int(2, 40), seed: seeds }, ({ n, seed }) => {
    const sizes = partition(n, (i) => ((seed + i * 7) % 11) / 11);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(n);
    expect(sizes.every((s) => s >= 2 && s <= 4)).toBe(true);
  });

  it("1 人だけは組にできない", () => {
    expect(partition(1, () => 0)).toEqual([]);
    expect(partition(0, () => 0)).toEqual([]);
  });

  it.prop(
    "pedestrian-behavior-group-together: 連れは番号が続き、土地勘と立ち止まりやすさを共にする",
    { seed: seeds, id: ids },
    ({ seed, id }) => {
      const me = profileOf(seed, standard, id);
      const members = Array.from({ length: me.partySize }, (_, i) => profileOf(seed, standard, me.party + i));
      expect(id).toBeGreaterThanOrEqual(me.party);
      expect(id).toBeLessThan(me.party + me.partySize);
      for (const mate of members) {
        expect(mate).toMatchObject({ party: me.party, partySize: me.partySize, local: me.local, watcher: me.watcher });
      }
    },
  );

  it.prop("混ぜない舞台では、全員が一人で来た土地勘のある大人", { seed: seeds, id: ids }, ({ seed, id }) => {
    expect(profileOf(seed, uniform, id)).toMatchObject({
      age: "adult",
      local: true,
      watcher: false,
      party: id,
      partySize: 1,
      defiant: false,
      follower: false,
      obedient: false,
      helper: false,
      pushy: false,
    });
    expect(paceFor(seed, uniform, id)).toBe(paceOf(seed, id));
  });

  it.prop(
    "pedestrian-behavior-group-together: 連れは同じ速さで、いちばん遅い人の一人歩きより遅い",
    { seed: seeds, id: ids },
    ({ seed, id }) => {
      const me = profileOf(seed, standard, id);
      const members = Array.from({ length: me.partySize }, (_, i) => me.party + i);
      const paces = members.map((m) => paceFor(seed, standard, m));
      expect(new Set(paces).size).toBe(1);
      if (me.partySize > 1) expect(paces[0]).toBeLessThan(Math.min(...members.map((m) => paceOf(seed, m))));
      expect(paces[0]).toBeGreaterThan(0);
    },
  );

  it("pedestrian-behavior-vulnerable: 一人で歩く高齢者は大人より遅い", () => {
    const solo = (age: string) =>
      crowd.flatMap((p, id) => (p.partySize === 1 && p.age === age ? [paceFor(1, standard, id) / paceOf(1, id)] : []));
    expect(solo("adult").every((r) => r === 1)).toBe(true);
    expect(solo("elderly").length).toBeGreaterThan(0);
    expect(solo("elderly").every((r) => r < 0.85)).toBe(true);
  });
});

describe("profile: 顔ぶれの固定", () => {
  const first = Array.from({ length: 1000 }, (_, id) => profileOf(1, standard, id));
  const count = (test: (p: (typeof first)[number]) => boolean) => first.filter(test).length;

  it("pedestrian-behavior-reproducible: 同じ種なら、いつ遊んでも同じ顔ぶれになる", () => {
    expect(first.slice(0, 40).map((p) => p.party)).toEqual([
      0, 0, 0, 0, 4, 4, 6, 7, 8, 9, 10, 10, 12, 12, 12, 12, 16, 17, 18, 19, 20, 20, 20, 23, 23, 23, 26, 27, 28, 29, 30,
      30, 30, 33, 33, 33, 36, 37, 38, 39,
    ]);
    expect([count((p) => p.age === "child"), count((p) => p.age === "elderly"), count((p) => p.helper)]).toEqual([
      101, 105, 507,
    ]);
  });

  it("混ぜない舞台の割合は、すべて 0", () => {
    expect(Object.values(uniform)).toEqual(Object.keys(standard).map(() => 0));
  });
});
