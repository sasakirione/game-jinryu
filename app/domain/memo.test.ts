// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { memoByRef } from "./memo";

describe("memoByRef", () => {
  it.prop(
    "元の関数と同じ値を返し、同じ鍵では 1 回しか計算しない",
    { values: Schema.Array(Schema.Int) },
    ({ values }) => {
      let calls = 0;
      const sum = memoByRef((key: { readonly values: ReadonlyArray<number> }) => {
        calls++;
        return key.values.reduce((a, b) => a + b, 0);
      });
      const key = { values };
      const expected = values.reduce((a, b) => a + b, 0);
      expect([sum(key), sum(key)]).toEqual([expected, expected]);
      expect(calls).toBe(1);
      sum({ values });
      expect(calls).toBe(2);
    },
  );
});
