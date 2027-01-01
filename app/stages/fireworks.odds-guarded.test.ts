// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { guarded } from "./fireworks.playout";
import { clears } from "./playout";

describe("花火大会のクリア率", () => {
  it("stage-result-accident: 要所に警備員を置けば、たいていクリアできる", { timeout: 300_000 }, () => {
    expect(clears(guarded, 20)).toBeGreaterThanOrEqual(14);
  });
});
