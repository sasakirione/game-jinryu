// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { guarded, orders } from "./eclipse.playout";
import { clears } from "./playout";

describe("日食の舞台のクリア率", () => {
  it("stage-eclipse-clear: 対策すれば、たいていクリアできる", { timeout: 300_000 }, () => {
    expect(clears(guarded, 20, orders)).toBeGreaterThanOrEqual(14);
  });
});
