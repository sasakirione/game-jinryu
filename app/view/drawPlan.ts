/* 真上から見た警備計画書 */
import { xOf, yOf } from "../domain/grid";
import { circle, fill, type G, INK, label, reach, RED, rect, stroke } from "./canvas";
import type { Camera } from "./projection";
import { houses, scenery } from "./scenery";
import type { Screen } from "./screen";

export const drawPlan = (g: G, camera: Camera, { session, tool }: Screen) => {
  const { grid, river, block, station, streets, viewingArea } = scenery;
  const paper = "#f6f1e4";
  fill(g, camera, rect(0, 0, grid.width, grid.height), paper);
  for (let x = 0; x <= grid.width; x++) stroke(g, camera, [[x, 0, 0], [x, grid.height, 0]], "rgba(70,110,140,.14)", 1, false);
  for (let y = 0; y <= grid.height; y++) stroke(g, camera, [[0, y, 0], [grid.width, y, 0]], "rgba(70,110,140,.14)", 1, false);
  fill(g, camera, rect(0, 0, river.width, river.height), "rgba(50,100,140,.18)");
  // 川の流れは波線
  [1.2, 2.6, 4.4].forEach((y, k) =>
    stroke(
      g,
      camera,
      Array.from({ length: grid.width * 2 + 1 }, (_, i) => [i / 2, y + Math.sin(i * 0.8 + k * 2) * 0.18, 0] as const),
      "rgba(50,100,140,.45)",
      1,
      false,
    ),
  );
  stroke(g, camera, rect(viewingArea.x, viewingArea.y, viewingArea.x + viewingArea.width, viewingArea.y + viewingArea.height), "rgba(38,54,79,.35)", 1);
  houses.forEach((h) => {
    fill(g, camera, rect(h.x0, h.y0, h.x1, h.y1), "rgba(38,54,79,.16)");
    // 建物は斜線で塗って、通れる場所と見分ける
    const height = h.y1 - h.y0;
    for (let x = h.x0 - height; x < h.x1; x += 0.6) {
      const from = Math.max(x, h.x0);
      const to = Math.min(x + height, h.x1);
      if (from < to) stroke(g, camera, [[from, h.y1 - (from - x), 0], [to, h.y1 - (to - x), 0]], "rgba(38,54,79,.3)", 1, false);
    }
    stroke(g, camera, rect(h.x0, h.y0, h.x1, h.y1), INK, 1.2);
  });
  stroke(g, camera, rect(station.x, station.y, station.x + station.width, station.y + station.height), INK, 2.5);
  stroke(g, camera, rect(0, 0, grid.width, grid.height), INK, 2.5);
  streets.forEach((s) => {
    const x = s.x + s.width / 2;
    g.setLineDash([camera.scale * 0.6, camera.scale * 0.35]);
    stroke(g, camera, [[x, block.y + 1, 0], [x, block.y + block.height - 1, 0]], "#3b6f96", 3, false);
    g.setLineDash([]);
    // 帰り道は駅 (南) へ向かう
    const tip = block.y + block.height - 0.4;
    stroke(g, camera, [[x - 0.7, tip - 0.8, 0], [x, tip, 0], [x + 0.7, tip - 0.8, 0]], "#3b6f96", 3, false);
    label(g, camera, s.name, x, block.y + block.height / 2, 0.8, INK, paper);
  });
  if (session._tag === "Planning") {
    const { grid: cells } = session.stage.venue;
    session.layout.fences.forEach((cell) => {
      const x = xOf(cells, cell);
      const y = yOf(cells, cell);
      fill(g, camera, rect(x + 0.05, y + 0.3, x + 0.95, y + 0.7), RED);
    });
    session.layout.guards.forEach((cell) => {
      const x = xOf(cells, cell) + 0.5;
      const y = yOf(cells, cell) + 0.5;
      if (tool._tag === "Guard") {
        g.setLineDash([4, 4]);
        stroke(g, camera, reach(x, y, session.stage.rules.guardRadius), "rgba(197,53,44,.6)", 1);
        g.setLineDash([]);
      }
      circle(g, camera, x, y, 0.75);
      g.fillStyle = paper;
      g.fill();
      g.strokeStyle = RED;
      g.lineWidth = 2;
      g.stroke();
      label(g, camera, "警", x, y, 0.9, RED, paper);
    });
  }
  label(g, camera, "川 (打ち上げ場所)", grid.width / 2, river.height / 2, 1.1, INK, paper);
  label(g, camera, "観覧エリア", grid.width / 2, viewingArea.y + viewingArea.height / 2, 1.4, INK, paper);
  label(g, camera, "駅", station.x + station.width / 2, station.y + station.height / 2, 1.4, INK, paper);
};
