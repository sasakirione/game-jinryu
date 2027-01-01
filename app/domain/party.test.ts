// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { person } from "./fixtures";
import { partiesOf, waitsForParty } from "./party";
import { profileOf, uniform } from "./profile";

const member = (id: number, at: number, party = 0, partySize = 3) =>
  person(id, at, { profile: { ...profileOf(1, uniform, id), party, partySize } });

describe("party", () => {
  it("pedestrian-behavior-group-together: 連れのいる人だけを組ごとにまとめる", () => {
    const [a, b, c] = [member(0, 1), member(1, 2), member(2, 3)];
    const alone = member(3, 4, 3, 1);
    expect([...partiesOf([a, alone, b, c])]).toEqual([[0, [a, b, c]]]);
  });

  it("pedestrian-behavior-group-together: 連れの一人でも遅れていれば待つ", () => {
    const field = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
    const outlook = { field, sees: () => true, goingHome: false };
    expect(waitsForParty(outlook, member(0, 5), [member(1, 5), member(2, 0)])).toBe(true);
    expect(waitsForParty(outlook, member(0, 5), [member(1, 5), member(2, 9)])).toBe(false);
  });
});
