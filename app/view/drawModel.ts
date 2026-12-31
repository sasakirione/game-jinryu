/* 斜め上から見たミニチュア模型 */
import { xOf, yOf } from "../domain/grid";
import { box, circle, fill, type G, INK, label, reach, RED, rect } from "./canvas";
import { hotspots, personPosition } from "./model";
import { type Camera, depthOf, project } from "./projection";
import { houses, scenery } from "./scenery";
import type { Screen } from "./screen";

const PIECES = ["#f4e7cb", "#e2574a", "#5d9fce", "#f2b84b", "#dfa1ad", "#8fbf9a"];
const WALLS = ["#c9b79a", "#b7a48c", "#d3c4a8", "#a8977f"];
const ROOFS = ["#4a5a78", "#5b4c4c", "#3f5563", "#6e4a42"];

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

const drawFireworks = (g: G, camera: Camera, time: number) => {
  [12, 25, 37].forEach((x, k) => {
    const q = (time / 1.8 + k / 3) % 1;
    const p = project(camera, x, 2, 7);
    const radius = camera.scale * 4.5 * Math.sqrt(q);
    g.strokeStyle = ["#ffd98a", "#ff8f7a", "#9fd4ff"][k] as string;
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

export const drawModel = (g: G, camera: Camera, { session, tool }: Screen, time: number) => {
  if (session._tag === "Planning") return;
  const { sim, stage } = session;
  const { venue, rules } = stage;
  const { grid, river, block, station, streets, viewingArea } = scenery;
  fill(g, camera, [[0, grid.height, 0], [grid.width, grid.height, 0], [grid.width, grid.height, -1.5], [0, grid.height, -1.5]], "#7d5a41");
  fill(g, camera, [[0, 0, 0], [0, grid.height, 0], [0, grid.height, -1.5], [0, 0, -1.5]], "#5a4030");
  fill(g, camera, rect(0, 0, grid.width, grid.height), "#77726c");
  fill(g, camera, rect(0, 0, river.width, river.height), "#28506b");
  fill(g, camera, rect(viewingArea.x, viewingArea.y, viewingArea.x + viewingArea.width, viewingArea.y + viewingArea.height), "#56705a");
  fill(g, camera, rect(0, block.y, grid.width, block.y + block.height), "#58606a");
  streets.forEach((s) => fill(g, camera, rect(s.x, block.y, s.x + s.width, block.y + block.height), "#77726c"));
  venue.passages
    .filter((p) => sim.restricted.has(p.id))
    .forEach((p) =>
      p.cells.forEach((cell) => {
        const x = xOf(venue.grid, cell);
        const y = yOf(venue.grid, cell);
        fill(g, camera, rect(x, y, x + 1, y + 1), "rgba(255,200,60,.35)");
      }),
    );

  sim.layout.guards.forEach((cell) => {
    const x = xOf(venue.grid, cell) + 0.5;
    const y = yOf(venue.grid, cell) + 0.5;
    fill(g, camera, reach(x, y, rules.guardRadius), "rgba(233,255,90,.08)");
  });

  const at = (x: number, y: number, draw: () => void) => ({ depth: depthOf(camera, x, y), draw });
  const solids = [
    ...houses.map((h) =>
      at((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, () =>
        box(g, camera, h.x0, h.y0, h.x1, h.y1, h.height, WALLS[h.tone] as string, ROOFS[h.tone] as string),
      ),
    ),
    ...[...sim.layout.fences].map((cell) => {
      const x = xOf(venue.grid, cell);
      const y = yOf(venue.grid, cell);
      return at(x + 0.5, y + 0.5, () => box(g, camera, x, y + 0.35, x + 1, y + 0.65, 0.7, "#dc4438", "#fff3e0"));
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
      return at(p.x, p.y, () => piece(g, camera, p.x, p.y, PIECES[person.id % PIECES.length] as string, 1));
    }),
  ];
  solids.sort((a, b) => a.depth - b.depth).forEach((s) => s.draw());
  // 改札は北側なので、駅舎は人より後ろ (南) に低く置く
  box(g, camera, station.x, station.y, station.x + station.width, station.y + station.height, 0.6, "#cbbd9f", "#41658a");
  label(g, camera, "駅", station.x + station.width / 2, station.y + 1.5, 1.4, "#fff", INK);

  if (session._tag === "Running" && sim.tick < stage.fireworksEndTick) drawFireworks(g, camera, time);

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
};
