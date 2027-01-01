/* 真上から見た警備計画書 */
import { type Cell, type Grid, xOf, yOf } from "../domain/grid";
import type { Layout, Stage } from "../domain/stage";
import type { Rect, Venue } from "../domain/venue";
import { circle, fill, type G, INK, label, RED, reach, rect, stroke } from "./canvas";
import { chevron, fenceStrips, oneWayArrows, oneWayNames } from "./model";
import type { Camera } from "./projection";
import { housesOf, type Labeled } from "./scenery";
import type { Screen } from "./screen";
import { terrainSigns, terrainStrokes } from "./terrain";
import { darkCellsOf } from "./visibility";

const PAPER = "#f6f1e4";

const corners = ({ x, y, width, height }: Rect) => rect(x, y, x + width, y + height);

/** 段の線と、坂の上を指す矢じり。図面と模型で共通 */
export const drawTerrain = (g: G, camera: Camera, { grid, terrain }: Venue, color: string, width: number) =>
  terrainStrokes(grid, terrain).forEach((line) =>
    stroke(
      g,
      camera,
      line.map(({ x, y }) => [x, y, 0] as const),
      color,
      width,
      false,
    ),
  );

export const cellRect = (grid: Grid, cell: Cell) => {
  const x = xOf(grid, cell);
  const y = yOf(grid, cell);
  return rect(x, y, x + 1, y + 1);
};

/** 日が暮れた後に暗くなる所と、照明、目隠し */
const drawNightPlan = (g: G, camera: Camera, stage: Stage, layout: Layout) => {
  const { grid } = stage.venue;
  darkCellsOf(stage, layout, stage.visibility.duskTick).forEach((cell) =>
    fill(g, camera, cellRect(grid, cell), "rgba(38,54,79,.22)"),
  );
  layout.screens.forEach((cell) => fill(g, camera, cellRect(grid, cell), INK));
  layout.lamps.forEach((cell) => {
    const x = xOf(grid, cell) + 0.5;
    const y = yOf(grid, cell) + 0.5;
    circle(g, camera, x, y, 0.75);
    g.fillStyle = "#ffd24a";
    g.fill();
    label(g, camera, "灯", x, y, 0.9, INK, "#ffd24a");
  });
};

/** 一方通行の矢印と、制限中の入口の枠。図面と模型で共通 */
export const drawFlows = (g: G, camera: Camera, venue: Venue, { oneWays, metered }: Layout, color: string) => {
  oneWayArrows(venue, oneWays).forEach((arrow) =>
    stroke(
      g,
      camera,
      chevron(arrow, 1.3).map(({ x, y }) => [x, y, 0] as const),
      color,
      4,
      false,
    ),
  );
  if (!metered) return;
  venue.entries.forEach((cell) => {
    const x = xOf(venue.grid, cell);
    const y = yOf(venue.grid, cell);
    stroke(g, camera, rect(x - 0.3, y - 0.3, x + 1.3, y + 1.3), color, 3);
  });
};

const name = (g: G, camera: Camera, { rect: area, label: text }: Labeled, size: number) =>
  label(g, camera, text, area.x + area.width / 2, area.y + area.height / 2, size, INK, PAPER);

export const drawPlan = (g: G, camera: Camera, { session, tool, look }: Screen) => {
  const { grid } = session.stage.venue;
  const { waters, floors, crossings, stalls, gatherings, towns, gates } = look.scenery;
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
  floors.forEach((floor) => stroke(g, camera, corners(floor), INK, 2.5));
  // 輪郭の後に塗って、床どうしのつなぎ目の線を消す
  floors.forEach((floor) => fill(g, camera, corners(floor), PAPER));
  drawTerrain(g, camera, session.stage.venue, INK, 1);
  stalls.forEach((stall) => {
    fill(g, camera, corners(stall), "rgba(197,53,44,.25)");
    stroke(g, camera, corners(stall), INK, 1.2);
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
  const directed =
    session._tag === "Planning" ? oneWayNames(session.stage.venue, session.layout.oneWays) : new Set<string>();
  towns.forEach(({ rect: town, roads }) =>
    roads.forEach((road) => {
      const x = road.x + road.width / 2;
      if (directed.has(road.name)) {
        label(g, camera, road.name, x, town.y + town.height / 2, 0.8, INK, PAPER);
        return;
      }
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
  crossings.forEach(({ name: text, rect: area, heading }) => {
    const y = area.y + area.height / 2;
    const x = area.x + area.width / 2;
    const sign = heading === "west" ? -1 : 1;
    label(g, camera, text, x, y, 1.1, INK, PAPER);
    if (directed.has(text)) return;
    stroke(
      g,
      camera,
      [
        [x + sign * 3, y - 0.7, 0],
        [x + sign * 4, y, 0],
        [x + sign * 3, y + 0.7, 0],
      ],
      "#3b6f96",
      3,
      false,
    );
  });
  if (session._tag === "Planning") {
    // 開場前でも、暮れた後の明るさを見せる
    drawNightPlan(g, camera, session.stage, session.layout);
    drawFlows(g, camera, session.stage.venue, session.layout, RED);
    fenceStrips(grid, session.layout.fences, 0.3).forEach((strip) => fill(g, camera, corners(strip), RED));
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
  // 高低差は置き場所を決める材料なので、いちばん上に書く
  terrainSigns(grid, session.stage.venue.terrain).forEach(({ text, at }) =>
    label(g, camera, text, at.x, at.y, 0.9, INK, PAPER),
  );
};
