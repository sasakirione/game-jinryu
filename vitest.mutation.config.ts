import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// 花火大会の通しプレイはバランス (ステージの仮値) の確認で、ロジックは単体テストが守る。
// 変異のたびに数百人を数百刻動かすと終わらないので、変異テストでは外す。
export default mergeConfig(
  base,
  defineConfig({ test: { exclude: [...configDefaults.exclude, "app/stages/**"] } }),
);
