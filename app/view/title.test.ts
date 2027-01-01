// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { GAME_TITLE, pageTitle } from "./title";

describe("title", () => {
  it("stage-select-game-title: ゲームのタイトルは「人流シミュレーター」", () => {
    expect(GAME_TITLE).toBe("人流シミュレーター");
    expect(pageTitle(Option.none())).toBe("人流シミュレーター");
  });

  it.prop("stage-select-game-title: 舞台のタブの名前は、舞台の名前とゲームのタイトル", [Schema.String], ([name]) => {
    expect(pageTitle(Option.some(name))).toBe(`${name} | 人流シミュレーター`);
  });
});
