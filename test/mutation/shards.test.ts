// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { globSync, readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { allTargets, shardNames, targetsOf } from "./shards";

const sources = globSync("app/**/*.ts");

/** Stryker と同じく、後ろの指定ほど優先する */
const selects = (patterns: ReadonlyArray<string>, file: string): boolean =>
  patterns.reduce(
    (on, pattern) =>
      pattern.startsWith("!") ? on && !matchesGlob(file, pattern.slice(1)) : on || matchesGlob(file, pattern),
    false,
  );

const owners = (file: string) => shardNames.filter((name) => selects(targetsOf(name), file));

describe("変異テストの分割", () => {
  it("対象のファイルはちょうど 1 つの組に入り、対象外はどこにも入らない", () => {
    const wrong = sources.filter((file) => owners(file).length !== (selects(allTargets, file) ? 1 : 0));
    expect(wrong).toEqual([]);
  });

  it.prop(
    "新しく足したドメインのファイルも、ちょうど 1 つの組に入る",
    { name: Schema.String.check(Schema.isPattern(/^[a-z]{1,12}$/)) },
    ({ name }) => {
      expect(owners(`app/domain/${name}.ts`)).toHaveLength(1);
    },
  );

  it("どの組にも対象があり、名指しのファイルは全部ある", () => {
    expect(shardNames.filter((name) => !sources.some((file) => selects(targetsOf(name), file)))).toEqual([]);
    const named = shardNames.flatMap(targetsOf).map((pattern) => pattern.replace(/^!/, ""));
    expect(named.filter((pattern) => !pattern.includes("*") && !sources.includes(pattern))).toEqual([]);
  });

  it("テストと、テスト用のデータは変異させない", () => {
    const helpers = sources.filter((file) => file.endsWith(".test.ts") || file.endsWith("/fixtures.ts"));
    expect(helpers.filter((file) => selects(allTargets, file))).toEqual([]);
  });

  it("組の名前を省くと全体、知らない名前なら失敗する", () => {
    expect(targetsOf(undefined)).toEqual(allTargets);
    expect(() => targetsOf("nothing")).toThrow("nothing");
  });

  it("CI は全部の組を回す", () => {
    const shard = /shard: \[(.*)\]/.exec(readFileSync(".github/workflows/ci.yml", "utf8"))?.[1]?.split(", ");
    expect(shard).toEqual(shardNames);
  });
});
