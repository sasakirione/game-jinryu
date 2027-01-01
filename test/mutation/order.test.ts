// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { existsSync } from "node:fs";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { heavyTests, killOrder } from "./order";

const pool = [
  "/w/app/domain/slope.test.ts",
  "/w/app/domain/simulation.test.ts",
  "/w/app/domain/phase.test.ts",
  "/w/app/domain/visibility.test.ts",
  "/w/app/domain/visibility.play.test.ts",
  "/w/app/view/visibility.test.ts",
  "/w/app/view/model.test.ts",
] as const;
const sources = ["/w/app/domain/phase.ts", "/w/app/domain/visibility.ts", "/w/app/domain/simulation.ts"] as const;

const Case = {
  files: Schema.Array(Schema.Literals(pool)),
  mutated: Schema.Array(Schema.Literals(sources)),
};

describe("変異テストで回す順", () => {
  it("変異させたファイル自身のテスト、軽いテスト、重いテストの順に並べる", () => {
    expect(killOrder(["/w/app/domain/visibility.ts"])(pool)).toEqual([
      "/w/app/domain/visibility.test.ts",
      "/w/app/domain/phase.test.ts",
      "/w/app/view/visibility.test.ts",
      "/w/app/view/model.test.ts",
      "/w/app/domain/visibility.play.test.ts",
      "/w/app/domain/simulation.test.ts",
      "/w/app/domain/slope.test.ts",
    ]);
  });

  it("自身のテストでも、重いものは軽いテストの後に回す", () => {
    expect(killOrder(["/w/app/domain/simulation.ts"])(pool).slice(-3)).toEqual([
      "/w/app/domain/simulation.test.ts",
      "/w/app/domain/visibility.play.test.ts",
      "/w/app/domain/slope.test.ts",
    ]);
  });

  it("重いテストは一覧の順で、どれも軽いテストの後", () => {
    const heavy = heavyTests.map((name) => `/w/${name}`);
    expect(killOrder([])([...heavy.toReversed(), "/w/app/domain/phase.test.ts"])).toEqual([
      "/w/app/domain/phase.test.ts",
      ...heavy,
    ]);
  });

  it("一覧の先頭のテストも、自身のテストだからといって軽いテストより先にはしない", () => {
    const [lightest] = heavyTests.map((name) => `/w/${name}`) as [string];
    const light = "/w/app/domain/phase.test.ts";
    expect(killOrder([lightest.replace(".test.ts", ".ts")])([lightest, light])).toEqual([light, lightest]);
  });

  it("変異させたファイルが複数でも、それぞれ自身のテストを先にする", () => {
    const tests = ["/w/app/view/model.test.ts", "/w/app/domain/phase.test.ts", "/w/app/domain/visibility.test.ts"];
    expect(killOrder(["/w/app/domain/phase.ts", "/w/app/domain/visibility.ts"])(tests)).toEqual([
      "/w/app/domain/phase.test.ts",
      "/w/app/domain/visibility.test.ts",
      "/w/app/view/model.test.ts",
    ]);
  });

  it("途中のフォルダー名に .ts があっても、自身のテストを見分ける", () => {
    expect(killOrder(["/my.ts/phase.ts"])(["/my.ts/fence.test.ts", "/my.ts/phase.test.ts"])).toEqual([
      "/my.ts/phase.test.ts",
      "/my.ts/fence.test.ts",
    ]);
  });

  it.prop("テストを落としも増やしもしない", Case, ({ files, mutated }) => {
    expect([...killOrder(mutated)(files)].sort()).toEqual([...files].sort());
  });

  it.prop("並べ直しても変わらない", Case, ({ files, mutated }) => {
    const once = killOrder(mutated)(files);
    expect(killOrder(mutated)(once)).toEqual(once);
  });

  it.prop("軽いテストは、どの重いテストよりも先", Case, ({ files, mutated }) => {
    const heavy = killOrder(mutated)(files).map((file) => heavyTests.some((name) => file.endsWith(`/${name}`)));
    expect(heavy).toEqual([...heavy].sort((a, b) => Number(a) - Number(b)));
  });

  it("重いテストの一覧は、今あるファイルだけを指す", () => {
    expect(heavyTests.filter((name) => !existsSync(name))).toEqual([]);
  });
});
