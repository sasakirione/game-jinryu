// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { start } from "../domain/session";
import { fireworks } from "./fireworks";
import { clears } from "./fireworks.playout";

describe("花火大会のクリア率", () => {
  it("stage-result-accident: 何も置かないと、まずクリアできない", { timeout: 120_000 }, () => {
    expect(clears(start(fireworks), 20)).toBeLessThanOrEqual(4);
  });
});
