/*
 * Canvas へ描くだけの命令的な層。判断はすべて model.ts と projection.ts に置く。
 * 見た目は目で確かめるので、単体テストと変異テストの対象外にする。
 */
import { xOf, yOf } from "../domain/grid";
import { hotspots, personPosition } from "./model";
import { type Camera, depthOf, project } from "./projection";
import { houses, scenery } from "./scenery";
import type { Screen } from "./screen";

type G = CanvasRenderingContext2D;
type P3 = readonly [number, number, number];

const INK = "#26364f";
const RED = "#c5352c";
const PIECES = ["#f4e7cb", "#e2574a", "#5d9fce", "#f2b84b", "#dfa1ad", "#8fbf9a"];
const WALLS = ["#c9b79a", "#b7a48c", "#d3c4a8", "#a8977f"];
const ROOFS = ["#4a5a78", "#5b4c4c", "#3f5563", "#6e4a42"];

const trace = (g: G, camera: Camera, points: ReadonlyArray<P3>, close = true) => {
  g.beginPath();
  points.forEach((point, i) => {
    const { x, y } = project(camera, ...point);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  if (close) g.closePath();
};

const fill = (g: G, camera: Camera, points: ReadonlyArray<P3>, color: string) => {
  trace(g, camera, points);
  g.fillStyle = color;
  g.fill();
};

const stroke = (g: G, camera: Camera, points: ReadonlyArray<P3>, color: string, width: number, close = true) => {
  trace(g, camera, points, close);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
};

const rect = (x0: number, y0: number, x1: number, y1: number, z = 0): ReadonlyArray<P3> => [
  [x0, y0, z],
  [x1, y0, z],
  [x1, y1, z],
  [x0, y1, z],
];

const box = (g: G, camera: Camera, x0: number, y0: number, x1: number, y1: number, h: number, wall: string, roof: string) => {
  fill(g, camera, [[x0, y0, 0], [x0, y1, 0], [x0, y1, h], [x0, y0, h]], `color-mix(in srgb, ${wall} 60%, black)`);
  fill(g, camera, [[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]], `color-mix(in srgb, ${wall} 85%, black)`);
  fill(g, camera, rect(x0, y0, x1, y1, h), roof);
};

const label = (g: G, camera: Camera, text: string, x: number, y: number, size: number, color: string, halo: string) => {
  const p = project(camera, x, y, 0);
  g.font = `600 ${Math.max(11, size * camera.scale)}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 4;
  g.strokeStyle = halo;
  g.strokeText(text, p.x, p.y);
  g.fillStyle = color;
  g.fillText(text, p.x, p.y);
};

const circle = (g: G, camera: Camera, x: number, y: number, radius: number) => {
  const p = project(camera, x, y, 0);
  g.beginPath();
  g.ellipse(p.x, p.y, radius * camera.scale, radius * camera.scale * camera.depthScale, 0, 0, Math.PI * 2);
};

/** 整理の届く範囲。歩数 (マンハッタン距離) で測るのでひし形になる */
const reach = (x: number, y: number, radius: number): ReadonlyArray<P3> => [
  [x, y - radius - 0.5, 0],
  [x + radius + 0.5, y, 0],
  [x, y + radius + 0.5, 0],
  [x - radius - 0.5, y, 0],
];

const drawPlan = (g: G, camera: Camera, { session, tool }: Screen) => {
  const { grid, river, block, station, streets, viewingArea } = scenery;
  const paper = "#f6f1e4";
  fill(g, camera, rect(0, 0, grid.width, grid.height), paper);
  for (let x = 0; x <= grid.width; x++) stroke(g, camera, [[x, 0, 0], [x, grid.height, 0]], "rgba(70,110,140,.14)", 1, false);
  for (let y = 0; y <= grid.height; y++) stroke(g, camera, [[0, y, 0], [grid.width, y, 0]], "rgba(70,110,140,.14)", 1, false);
  fill(g, camera, rect(0, 0, river.width, river.height), "rgba(50,100,140,.18)");
  stroke(g, camera, rect(viewingArea.x, viewingArea.y, viewingArea.x + viewingArea.width, viewingArea.y + viewingArea.height), "rgba(38,54,79,.35)", 1);
  houses.forEach((h) => {
    fill(g, camera, rect(h.x0, h.y0, h.x1, h.y1), "rgba(38,54,79,.16)");
    stroke(g, camera, rect(h.x0, h.y0, h.x1, h.y1), INK, 1.2);
  });
  stroke(g, camera, rect(station.x, station.y, station.x + station.width, station.y + station.height), INK, 2.5);
  stroke(g, camera, rect(0, 0, grid.width, grid.height), INK, 2.5);
  streets.forEach((s) => {
    const x = s.x + s.width / 2;
    g.setLineDash([camera.scale * 0.6, camera.scale * 0.35]);
    stroke(g, camera, [[x, block.y + 1, 0], [x, block.y + block.height - 1, 0]], "#3b6f96", 3, false);
    g.setLineDash([]);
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

const drawModel = (g: G, camera: Camera, { session, tool }: Screen, time: number) => {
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
