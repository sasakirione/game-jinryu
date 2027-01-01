// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { start } from "../domain/session";
import { eclipse } from "./eclipse";
import { clears } from "./playout";

describe("日食の舞台のクリア率", () => {
  it("stage-eclipse-accident: 何も置かないと、まずクリアできない", { timeout: 300_000 }, () => {
    expect(clears(start(eclipse), 20)).toBeLessThanOrEqual(4);
  });
});
