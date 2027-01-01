import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// 花火大会の通しプレイはバランス (ステージの仮値) の確認で、ロジックは単体テストが守る。
// 変異のたびに数百人を数百刻動かすと終わらないので、変異テストでは外す。
// 計装すると性質テストは遅くなるので、1 本あたりの持ち時間を延ばす
export default mergeConfig(
  base,
  defineConfig({ test: { testTimeout: 30_000, exclude: [...configDefaults.exclude, "app/stages/**"] } }),
);
