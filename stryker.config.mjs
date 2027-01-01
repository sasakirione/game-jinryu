// @ts-check
import { targetsOf } from "./test/mutation/shards.ts";

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.mutation.config.ts" },
  plugins: ["@stryker-mutator/vitest-runner"],
  // CI は STRYKER_SHARD で組に分けて並列に回す。手元では全体
  mutate: [...targetsOf(process.env.STRYKER_SHARD)],
  reporters: ["clear-text", "json"],
  coverageAnalysis: "perTest",
  incremental: true,
  tempDirName: ".stryker-tmp",
  thresholds: { high: 100, low: 95, break: 100 },
};
