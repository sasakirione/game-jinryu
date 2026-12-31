import { Option } from "effect";
import { type Cell, cellAt, type Grid } from "../domain/grid";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Margin {
  readonly top: number;
  readonly bottom: number;
  readonly side: number;
}

/** tilt 0 は真上からの図面、1 は斜め上からの模型 */
export interface Camera {
  readonly tilt: number;
  readonly scale: number;
  readonly origin: Point;
  readonly cos: number;
  readonly sin: number;
  /** 奥行き方向の縮み */
  readonly depthScale: number;
  /** 高さが画面の上方向に現れる割合 */
  readonly lift: number;
  readonly world: Size;
}

const flat = (camera: Omit<Camera, "scale" | "origin">, x: number, y: number): Point => {
  const u = x - camera.world.width / 2;
  const v = y - camera.world.height / 2;
  return { x: u * camera.cos - v * camera.sin, y: (u * camera.sin + v * camera.cos) * camera.depthScale };
};

export const cameraOf = (tilt: number, view: Size, world: Size, margin: Margin): Camera => {
  const angle = -0.35 * tilt;
  const base = {
    tilt,
    world,
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    depthScale: 1 - 0.38 * tilt,
    lift: 0.8 * tilt,
  };
  const corners = [
    [0, 0],
    [world.width, 0],
    [0, world.height],
    [world.width, world.height],
  ].map(([x, y]) => flat(base, x as number, y as number));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const room = view.height - margin.top - margin.bottom;
  const scale = Math.min(
    (view.width - margin.side * 2) / (Math.max(...xs) - Math.min(...xs)),
    room / (Math.max(...ys) - Math.min(...ys)),
  );
  // 会場の中心を原点に回すので、四隅は上下左右とも対称。中心を合わせるだけでよい
  const origin = { x: view.width / 2, y: margin.top + room / 2 };
  return { ...base, scale, origin };
};

export const project = (camera: Camera, x: number, y: number, z: number): Point => {
  const p = flat(camera, x, y);
  return {
    x: camera.origin.x + p.x * camera.scale,
    y: camera.origin.y + (p.y - z * camera.lift) * camera.scale,
  };
};

/** 画面の点が指す地面の位置 */
export const unproject = (camera: Camera, screen: Point): Point => {
  const x = (screen.x - camera.origin.x) / camera.scale;
  const y = (screen.y - camera.origin.y) / camera.scale / camera.depthScale;
  return {
    x: x * camera.cos + y * camera.sin + camera.world.width / 2,
    y: y * camera.cos - x * camera.sin + camera.world.height / 2,
  };
};

/** 手前にあるものほど大きい。描く順に使う */
export const depthOf = (camera: Camera, x: number, y: number): number => x * camera.sin + y * camera.cos;

export const cellUnder = (camera: Camera, grid: Grid, screen: Point): Option.Option<Cell> => {
  const p = unproject(camera, screen);
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  return x >= 0 && x < grid.width && y >= 0 && y < grid.height ? Option.some(cellAt(grid, x, y)) : Option.none();
};

/** current から target へ、1 回で maxStep まで近づく */
export const approach = (current: number, target: number, maxStep: number): number =>
  current + Math.max(-maxStep, Math.min(maxStep, target - current));

/** 0〜1 の進み具合に緩急をつける */
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);
