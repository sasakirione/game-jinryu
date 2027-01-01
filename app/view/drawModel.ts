/* 斜め上から見たミニチュア模型 */
import { occupiedBy } from "../domain/crowd";
import { xOf, yOf } from "../domain/grid";
import type { Rect } from "../domain/venue";
import { conditionsAt } from "../domain/weather";
import { box, circle, fill, type G, INK, label, RED, reach, rect } from "./canvas";
import { cellRect, drawFlows, drawTerrain } from "./drawPlan";
import { fallenCells, fenceStrips, hotspots, personPosition, pieceStyle, turbulentSpots } from "./model";
import { type Camera, depthOf, type Point, project } from "./projection";
import { housesOf, Spectacle } from "./scenery";
import type { Screen } from "./screen";
import { darkCellsOf, smokyCellsOf } from "./visibility";

const WALLS = ["#c9b79a", "#b7a48c", "#d3c4a8", "#a8977f"];
const ROOFS = ["#4a5a78", "#5b4c4c", "#3f5563", "#6e4a42"];
const BURSTS = ["#ffd98a", "#ff8f7a", "#9fd4ff"];

const corners = ({ x, y, width, height }: Rect) => rect(x, y, x + width, y + height);

const piece = (g: G, camera: Camera, x: number, y: number, color: string, size: number) => {
  const p = project(camera, x, y, 0);
  const u = camera.scale * size;
  g.fillStyle = "rgba(10,14,26,.4)";
  g.beginPath();
  g.ellipse(p.x + 0.1 * u, p.y, 0.32 * u, 0.17 * u, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(p.x - 0.27 * u, p.y);
  g.lineTo(p.x + 0.27 * u, p.y);
  g.lineTo(p.x + 0.1 * u, p.y - 0.62 * u);
  g.lineTo(p.x - 0.1 * u, p.y - 0.62 * u);
  g.fill();
  g.beginPath();
  g.arc(p.x, p.y - 0.78 * u, 0.2 * u, 0, Math.PI * 2);
  g.fill();
};

/** 倒れた駒。地面に横たえる */
const fallenPiece = (g: G, camera: Camera, x: number, y: number, color: string) => {
  const p = project(camera, x, y, 0);
  const u = camera.scale;
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(p.x, p.y, 0.45 * u, 0.15 * u, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(p.x + 0.6 * u, p.y, 0.18 * u, 0, Math.PI * 2);
  g.fill();
};

const drawFireworks = (g: G, camera: Camera, bursts: ReadonlyArray<Point>, time: number) => {
  bursts.forEach(({ x, y }, k) => {
    const q = (time / 1.8 + k / 3) % 1;
    const p = project(camera, x, y, 7);
    const radius = camera.scale * 4.5 * Math.sqrt(q);
    g.strokeStyle = BURSTS[k % BURSTS.length] as string;
    g.globalAlpha = 1 - q * q;
    g.lineWidth = Math.max(1, camera.scale * 0.12);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.beginPath();
      g.moveTo(p.x + Math.cos(a) * radius * 0.65, p.y + Math.sin(a) * radius * 0.65);
      g.lineTo(p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius + q * q * camera.scale);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
};

/** 頭の上に差した傘 */
const umbrella = (g: G, camera: Camera, x: number, y: number, color: string) => {
  const p = project(camera, x, y, 0);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(p.x, p.y - 1.05 * camera.scale, 0.45 * camera.scale, 0.3 * camera.scale, 0, Math.PI, Math.PI * 2);
  g.fill();
};

/** 画面全体に降る雨脚 */
const drawRain = (g: G, camera: Camera, time: number) => {
  const { width, height } = g.canvas;
  g.strokeStyle = "rgba(190,215,240,.35)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i < 220; i++) {
    const x = (i * 97.3) % width;
    const y = (i * 61.7 + time * 900) % height;
    g.moveTo(x, y);
    g.lineTo(x - camera.scale * 0.25, y + camera.scale);
  }
  g.stroke();
};

/** 皆既に向かって空が暗くなり、太陽が月に隠れる。progress は 0〜1 */
const drawEclipse = (g: G, camera: Camera, sun: Point, progress: number) => {
  g.fillStyle = `rgba(12,18,48,${0.45 * progress * progress})`;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  const p = project(camera, sun.x, sun.y, 7);
  const radius = camera.scale * 2;
  const disc = (x: number, r: number, color: string) => {
    g.beginPath();
    g.arc(x, p.y, r, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  };
  disc(p.x, radius * 1.5, `rgba(255,236,180,${0.15 + 0.35 * progress})`);
  disc(p.x, radius, "#ffe9a8");
  disc(p.x + radius * 2 * (1 - progress), radius * 0.97, "#121a30");
};

export const drawModel = (g: G, camera: Camera, { session, tool, look }: Screen, time: number) => {
  if (session._tag === "Planning") return;
  const { sim, stage } = session;
  const { venue, rules } = stage;
  const { grid } = venue;
  const { palette, waters, floors, stalls, gatherings, towns, gates, spectacle } = look.scenery;
  fill(
    g,
    camera,
    [
      [0, grid.height, 0],
      [grid.width, grid.height, 0],
      [grid.width, grid.height, -1.5],
      [0, grid.height, -1.5],
    ],
    "#7d5a41",
  );
  fill(
    g,
    camera,
    [
      [0, 0, 0],
      [0, grid.height, 0],
      [0, grid.height, -1.5],
      [0, 0, -1.5],
    ],
    "#5a4030",
  );
  fill(g, camera, rect(0, 0, grid.width, grid.height), palette.ground);
  waters.forEach((area) => fill(g, camera, corners(area.rect), "#28506b"));
  floors.forEach((floor) => fill(g, camera, corners(floor), palette.ground));
  gatherings.forEach((area) => fill(g, camera, corners(area.rect), palette.gathering));
  towns.forEach(({ rect: town, roads }) => {
    fill(g, camera, corners(town), "#58606a");
    roads.forEach((road) => fill(g, camera, corners({ ...town, x: road.x, width: road.width }), palette.ground));
  });
  // 舞台の地面を塗り終えてから重ねる
  drawTerrain(g, camera, venue, "rgba(0,0,0,.45)", 2);
  venue.passages
    .filter((p) => sim.restricted.has(p.id))
    .forEach((p) =>
      p.cells.forEach((cell) => {
        const x = xOf(venue.grid, cell);
        const y = yOf(venue.grid, cell);
        fill(g, camera, rect(x, y, x + 1, y + 1), "rgba(255,200,60,.35)");
      }),
    );

  darkCellsOf(stage, sim.layout, sim.tick).forEach((cell) => fill(g, camera, cellRect(grid, cell), "rgba(8,12,34,.4)"));

  drawFlows(g, camera, venue, sim.layout, "#ffd24a");

  sim.layout.guards.forEach((cell) => {
    const x = xOf(venue.grid, cell) + 0.5;
    const y = yOf(venue.grid, cell) + 0.5;
    fill(g, camera, reach(x, y, rules.guardRadius), "rgba(233,255,90,.08)");
  });

  const fallen = fallenCells(sim.accident);
  const at = (x: number, y: number, draw: () => void) => ({ depth: depthOf(camera, x, y), draw });
  const { umbrellas } = conditionsAt(stage.weather, sim.tick);
  const solids = [
    ...towns
      .flatMap(housesOf)
      .map((h) =>
        at((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, () =>
          box(g, camera, h.x0, h.y0, h.x1, h.y1, h.height, WALLS[h.tone] as string, ROOFS[h.tone] as string),
        ),
      ),
    ...stalls.map(({ x, y, width, height }) =>
      at(x + width / 2, y + height / 2, () => box(g, camera, x, y, x + width, y + height, 1.2, "#d9c39a", "#b0473c")),
    ),
    ...fenceStrips(venue.grid, sim.layout.fences, 0.24).map(({ x, y, width, height }) =>
      at(x + width / 2, y + height / 2, () => box(g, camera, x, y, x + width, y + height, 0.7, "#dc4438", "#fff3e0")),
    ),
    ...sim.layout.screens.map((cell) => {
      const x = xOf(grid, cell);
      const y = yOf(grid, cell);
      return at(x + 0.5, y + 0.5, () => box(g, camera, x, y + 0.35, x + 1, y + 0.65, 1.4, "#2f3b52", "#8a97ad"));
    }),
    ...sim.layout.lamps.map((cell) => {
      const x = xOf(grid, cell) + 0.5;
      const y = yOf(grid, cell) + 0.5;
      return at(x, y, () => {
        box(g, camera, x - 0.08, y - 0.08, x + 0.08, y + 0.08, 2, "#6b7488", "#6b7488");
        const head = project(camera, x, y, 2);
        g.beginPath();
        g.arc(head.x, head.y, camera.scale * 0.35, 0, Math.PI * 2);
        g.fillStyle = "#ffe9a8";
        g.fill();
      });
    }),
    ...sim.layout.guards.map((cell) => {
      const x = xOf(venue.grid, cell) + 0.5;
      const y = yOf(venue.grid, cell) + 0.5;
      const selected = tool._tag === "MoveGuard" && tool.from === cell;
      return at(x, y, () => {
        if (selected) {
          circle(g, camera, x, y, 1.2);
          g.strokeStyle = "#fff";
          g.lineWidth = 2;
          g.stroke();
        }
        piece(g, camera, x, y, "#e9ff5a", 1.9);
      });
    }),
    ...sim.people.map((person) => {
      const p = personPosition(venue.grid, person);
      const { color, size } = pieceStyle(person);
      return at(p.x, p.y, () => {
        if (fallen.has(occupiedBy(person))) return fallenPiece(g, camera, p.x, p.y, color);
        // 具合の悪い人は座り込むので、低く白い輪を付けて描く
        if (sim.ailing.has(person.id)) {
          piece(g, camera, p.x, p.y, "#b9a6d8", 0.65);
          circle(g, camera, p.x, p.y, 0.45);
          g.strokeStyle = "#fff";
          g.lineWidth = 1.5;
          g.stroke();
          return;
        }
        piece(g, camera, p.x, p.y, color, size);
        if (umbrellas) umbrella(g, camera, p.x, p.y, color);
      });
    }),
  ];
  solids.sort((a, b) => a.depth - b.depth).forEach((s) => s.draw());
  // 煙は人より手前を漂う
  smokyCellsOf(stage, sim.tick).forEach((cell) => fill(g, camera, cellRect(grid, cell), "rgba(190,190,200,.22)"));
  // 改札は北側なので、駅舎は人より後ろ (南) に低く置く
  gates.forEach(({ rect: gate, label: text }) => {
    box(g, camera, gate.x, gate.y, gate.x + gate.width, gate.y + gate.height, 0.6, "#cbbd9f", "#41658a");
    label(g, camera, text, gate.x + gate.width / 2, gate.y + gate.height / 2, 1.4, "#fff", INK);
  });

  if (session._tag === "Running" && sim.tick < stage.dismissalTick) {
    Spectacle.$match(spectacle, {
      None: () => {},
      Fireworks: ({ bursts }) => drawFireworks(g, camera, bursts, time),
      Eclipse: ({ sun }) => drawEclipse(g, camera, sun, sim.tick / stage.dismissalTick),
    });
  }

  if (umbrellas) drawRain(g, camera, time);

  // 事故の予兆は建物の陰でも見えるよう最前面に置く
  hotspots(venue.grid, sim.risk, rules.hazard.alarmRisk).forEach(({ cell, level }) => {
    const x = xOf(venue.grid, cell) + 0.5;
    const y = yOf(venue.grid, cell) + 0.5;
    circle(g, camera, x, y, 1.5 + level);
    g.fillStyle = `rgba(255,70,45,${0.15 + level * 0.35})`;
    g.fill();
    g.strokeStyle = "#ff6a4d";
    g.lineWidth = 2;
    g.stroke();
    const ground = project(camera, x, y, 0);
    const top = project(camera, x, y, 4);
    g.beginPath();
    g.moveTo(ground.x, ground.y);
    g.lineTo(top.x, top.y);
    g.stroke();
    g.fillStyle = RED;
    g.fillRect(top.x - 34, top.y - 11, 68, 22);
    g.fillStyle = "#fff";
    g.font = '700 12px "Hiragino Sans", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`危険 ${Math.round(level * 100)}%`, top.x, top.y);
  });

  // 乱流は事故の直前の警告。揺れる輪で、確率の予兆と見分ける
  turbulentSpots(venue.grid, rules, sim.people).forEach((cell) => {
    const x = xOf(venue.grid, cell) + 0.5;
    const y = yOf(venue.grid, cell) + 0.5;
    const shake = Math.sin(time * 24) * 0.25;
    circle(g, camera, x + shake, y, 2.2);
    g.strokeStyle = "#ffe14a";
    g.lineWidth = 3;
    g.stroke();
    label(g, camera, "乱流", x + shake, y + 2.6, 0.9, "#ffe14a", INK);
  });
};
