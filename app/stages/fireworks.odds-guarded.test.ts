// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { guarded, orders } from "./fireworks.playout";
import { clears } from "./playout";

describe("花火大会のクリア率", () => {
  it("stage-result-accident: 入場を止めて要所に警備員、照明、目隠しを置けば、たいていクリアできる", {
    timeout: 300_000,
  }, () => {
    expect(clears(guarded, 20, orders)).toBeGreaterThanOrEqual(14);
  });
});
