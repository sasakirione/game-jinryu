/* 真上から見た警備計画書 */
import { xOf, yOf } from "../domain/grid";
import type { Rect } from "../domain/venue";
import { circle, fill, type G, INK, label, RED, reach, rect, stroke } from "./canvas";
import type { Camera } from "./projection";
import { housesOf, type Labeled } from "./scenery";
import type { Screen } from "./screen";

const PAPER = "#f6f1e4";

const corners = ({ x, y, width, height }: Rect) => rect(x, y, x + width, y + height);

const name = (g: G, camera: Camera, { rect: area, label: text }: Labeled, size: number) =>
  label(g, camera, text, area.x + area.width / 2, area.y + area.height / 2, size, INK, PAPER);

export const drawPlan = (g: G, camera: Camera, { session, tool, look }: Screen) => {
  const { grid } = session.stage.venue;
  const { waters, gatherings, towns, gates } = look.scenery;
  fill(g, camera, rect(0, 0, grid.width, grid.height), PAPER);
  for (let x = 0; x <= grid.width; x++)
    stroke(
      g,
      camera,
      [
        [x, 0, 0],
        [x, grid.height, 0],
      ],
      "rgba(70,110,140,.14)",
      1,
      false,
    );
  for (let y = 0; y <= grid.height; y++)
    stroke(
      g,
      camera,
      [
        [0, y, 0],
        [grid.width, y, 0],
      ],
      "rgba(70,110,140,.14)",
      1,
      false,
    );
  waters.forEach(({ rect: water, ripples }) => {
    fill(g, camera, corners(water), "rgba(50,100,140,.18)");
    // 川の流れは波線
    ripples.forEach((depth, k) =>
      stroke(
        g,
        camera,
        Array.from(
          { length: water.width * 2 + 1 },
          (_, i) => [water.x + i / 2, water.y + depth + Math.sin(i * 0.8 + k * 2) * 0.18, 0] as const,
        ),
        "rgba(50,100,140,.45)",
        1,
        false,
      ),
    );
  });
  gatherings.forEach((area) => stroke(g, camera, corners(area.rect), "rgba(38,54,79,.35)", 1));
  towns.flatMap(housesOf).forEach((h) => {
    fill(g, camera, rect(h.x0, h.y0, h.x1, h.y1), "rgba(38,54,79,.16)");
    // 建物は斜線で塗って、通れる場所と見分ける
    const height = h.y1 - h.y0;
    for (let x = h.x0 - height; x < h.x1; x += 0.6) {
      const from = Math.max(x, h.x0);
      const to = Math.min(x + height, h.x1);
      if (from < to)
        stroke(
          g,
          camera,
          [
            [from, h.y1 - (from - x), 0],
            [to, h.y1 - (to - x), 0],
          ],
          "rgba(38,54,79,.3)",
          1,
          false,
        );
    }
    stroke(g, camera, rect(h.x0, h.y0, h.x1, h.y1), INK, 1.2);
  });
  gates.forEach((gate) => stroke(g, camera, corners(gate.rect), INK, 2.5));
  stroke(g, camera, rect(0, 0, grid.width, grid.height), INK, 2.5);
  towns.forEach(({ rect: town, roads }) =>
    roads.forEach((road) => {
      const x = road.x + road.width / 2;
      g.setLineDash([camera.scale * 0.6, camera.scale * 0.35]);
      stroke(
        g,
        camera,
        [
          [x, town.y + 1, 0],
          [x, town.y + town.height - 1, 0],
        ],
        "#3b6f96",
        3,
        false,
      );
      g.setLineDash([]);
      const south = road.heading === "south";
      const tip = south ? town.y + town.height - 0.4 : town.y + 0.4;
      const tail = south ? tip - 0.8 : tip + 0.8;
      stroke(
        g,
        camera,
        [
          [x - 0.7, tail, 0],
          [x, tip, 0],
          [x + 0.7, tail, 0],
        ],
        "#3b6f96",
        3,
        false,
      );
      label(g, camera, road.name, x, town.y + town.height / 2, 0.8, INK, PAPER);
    }),
  );
  if (session._tag === "Planning") {
    session.layout.fences.forEach((cell) => {
      const x = xOf(grid, cell);
      const y = yOf(grid, cell);
      fill(g, camera, rect(x + 0.05, y + 0.3, x + 0.95, y + 0.7), RED);
    });
    session.layout.guards.forEach((cell) => {
      const x = xOf(grid, cell) + 0.5;
      const y = yOf(grid, cell) + 0.5;
      if (tool._tag === "Guard") {
        g.setLineDash([4, 4]);
        stroke(g, camera, reach(x, y, session.stage.rules.guardRadius), "rgba(197,53,44,.6)", 1);
        g.setLineDash([]);
      }
      circle(g, camera, x, y, 0.75);
      g.fillStyle = PAPER;
      g.fill();
      g.strokeStyle = RED;
      g.lineWidth = 2;
      g.stroke();
      label(g, camera, "警", x, y, 0.9, RED, PAPER);
    });
  }
  waters.forEach((area) => name(g, camera, area, 1.1));
  gatherings.forEach((area) => name(g, camera, area, 1.4));
  gates.forEach((area) => name(g, camera, area, 1.4));
};
