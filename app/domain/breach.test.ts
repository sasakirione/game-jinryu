// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { IMITATION_REACH, startsBreaching } from "./breach";
import { person } from "./fixtures";
import { profileOf, uniform } from "./profile";

const grid = { width: 20, height: 1 };
const follower = person(0, 0, { profile: { ...profileOf(1, uniform, 0), follower: true } });

describe("breach", () => {
  it.prop(
    "pedestrian-behavior-imitate-breach: 越えた人が決まった距離の内にいるときだけ続く",
    { distance: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 19 })) },
    ({ distance }) => {
      const temptation = { heldUp: true, guarded: false, crowded: false, breachers: [distance] };
      expect(startsBreaching(grid, temptation, follower, 0)).toBe(distance <= IMITATION_REACH);
    },
  );
});
