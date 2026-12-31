/* Canvas の基本の描画。draw*.ts と同じく目で確かめる層 */
import { type Camera, project } from "./projection";

export type G = CanvasRenderingContext2D;
type P3 = readonly [number, number, number];

export const INK = "#26364f";
export const RED = "#c5352c";

const trace = (g: G, camera: Camera, points: ReadonlyArray<P3>, close = true) => {
  g.beginPath();
  points.forEach((point, i) => {
    const { x, y } = project(camera, ...point);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  if (close) g.closePath();
};

export const fill = (g: G, camera: Camera, points: ReadonlyArray<P3>, color: string) => {
  trace(g, camera, points);
  g.fillStyle = color;
  g.fill();
};

export const stroke = (g: G, camera: Camera, points: ReadonlyArray<P3>, color: string, width: number, close = true) => {
  trace(g, camera, points, close);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
};

export const rect = (x0: number, y0: number, x1: number, y1: number, z = 0): ReadonlyArray<P3> => [
  [x0, y0, z],
  [x1, y0, z],
  [x1, y1, z],
  [x0, y1, z],
];

export const box = (
  g: G,
  camera: Camera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  h: number,
  wall: string,
  roof: string,
) => {
  fill(
    g,
    camera,
    [
      [x0, y0, 0],
      [x0, y1, 0],
      [x0, y1, h],
      [x0, y0, h],
    ],
    `color-mix(in srgb, ${wall} 60%, black)`,
  );
  fill(
    g,
    camera,
    [
      [x0, y1, 0],
      [x1, y1, 0],
      [x1, y1, h],
      [x0, y1, h],
    ],
    `color-mix(in srgb, ${wall} 85%, black)`,
  );
  fill(g, camera, rect(x0, y0, x1, y1, h), roof);
};

export const label = (
  g: G,
  camera: Camera,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  halo: string,
) => {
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

export const circle = (g: G, camera: Camera, x: number, y: number, radius: number) => {
  const p = project(camera, x, y, 0);
  g.beginPath();
  g.ellipse(p.x, p.y, radius * camera.scale, radius * camera.scale * camera.depthScale, 0, 0, Math.PI * 2);
};

/** 整理の届く範囲。歩数 (マンハッタン距離) で測るのでひし形になる */
export const reach = (x: number, y: number, radius: number): ReadonlyArray<P3> => [
  [x, y - radius - 0.5, 0],
  [x + radius + 0.5, y, 0],
  [x, y + radius + 0.5, 0],
  [x - radius - 0.5, y, 0],
];
