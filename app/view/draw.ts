/*
 * Canvas へ描くだけの命令的な層。判断はすべて model.ts と projection.ts に置く。
 * 見た目は目で確かめるので、単体テストと変異テストの対象外にする。
 */
import type { G } from "./canvas";
import { drawModel } from "./drawModel";
import { drawPlan } from "./drawPlan";
import type { Camera } from "./projection";
import type { Screen } from "./screen";

/** tilt が 0 と 1 の間は、図面と模型を重ねて切り替える */
export const draw = (g: G, camera: Camera, screen: Screen, time: number) => {
  if (camera.tilt > 0) drawModel(g, camera, screen, time);
  const paper = 1 - Math.min(1, Math.max(0, (camera.tilt - 0.15) / 0.55));
  if (paper > 0) {
    g.globalAlpha = paper;
    drawPlan(g, camera, screen);
    g.globalAlpha = 1;
  }
};
