import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

describe("toolchain", () => {
  it.effect("Effect のプログラムをテストできる", () =>
    Effect.gen(function* () {
      const value = yield* Effect.succeed(21).pipe(Effect.map((n) => n * 2));
      expect(value).toBe(42);
    }),
  );
});
