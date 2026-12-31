// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { approach, cameraOf, cellUnder, depthOf, project, smoothstep, unproject } from "./projection";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const world = { width: 50, height: 36 };
const View = { tilt: int(0, 10), width: int(400, 2000), height: int(400, 1400) };
const margin = { top: 100, bottom: 150, side: 24 };

describe("傾きの動き", () => {
  const Step = { current: int(0, 100), target: int(0, 100), step: int(0, 100) };

  it.prop("目標へ近づき、行き過ぎず、1 回の動きは上限まで", Step, ({ current, target, step }) => {
    const next = approach(current, target, step);
    expect(Math.abs(next - current)).toBe(Math.min(step, Math.abs(target - current)));
    expect(Math.abs(target - next)).toBe(Math.max(0, Math.abs(target - current) - step));
  });

  it.prop("緩急をつけても両端と中央は変わらず、後戻りしない", { a: int(0, 100), b: int(0, 100) }, ({ a, b }) => {
    const [low, high] = a < b ? [a / 100, b / 100] : [b / 100, a / 100];
    expect(smoothstep(low)).toBeLessThanOrEqual(smoothstep(high) + 1e-12);
    expect(smoothstep(1 - low)).toBeCloseTo(1 - smoothstep(low), 12);
    expect([smoothstep(0), smoothstep(0.5), smoothstep(1)]).toEqual([0, 0.5, 1]);
  });

  it("出だしはゆっくり動く", () => {
    expect(smoothstep(0.25)).toBeCloseTo(0.15625, 12);
  });
});

describe("projection", () => {
  it.prop("画面へ映して戻すと元の地点になる", { ...View, x: int(0, 50), y: int(0, 36) }, (a) => {
    const camera = cameraOf(a.tilt / 10, a, world, margin);
    const back = unproject(camera, project(camera, a.x, a.y, 0));
    expect(back.x).toBeCloseTo(a.x, 6);
    expect(back.y).toBeCloseTo(a.y, 6);
  });

  it.prop("会場の四隅は余白の内側に収まる", View, (a) => {
    const camera = cameraOf(a.tilt / 10, a, world, margin);
    for (const [x, y] of [
      [0, 0],
      [50, 0],
      [0, 36],
      [50, 36],
    ] as const) {
      const p = project(camera, x, y, 0);
      expect(p.x).toBeGreaterThanOrEqual(margin.side - 1e-6);
      expect(p.x).toBeLessThanOrEqual(a.width - margin.side + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(margin.top - 1e-6);
      expect(p.y).toBeLessThanOrEqual(a.height - margin.bottom + 1e-6);
    }
  });

  it("stage-flow-start-in-planning: 傾き 0 は真上からで、高さは見えない", () => {
    const camera = cameraOf(0, { width: 1048, height: 970 }, world, margin);
    expect(camera.scale).toBeCloseTo(20, 6);
    expect(project(camera, 0, 0, 0)).toEqual({ x: 24, y: 100 });
    expect(project(camera, 10, 5, 3)).toEqual({ x: 224, y: 200 });
  });

  it("stage-flow-open: 傾けると斜めになり、高いものは上に映る", () => {
    const camera = cameraOf(1, { width: 1000, height: 800 }, world, margin);
    expect(project(camera, 50, 0, 0).y).toBeLessThan(project(camera, 0, 0, 0).y);
    const ground = project(camera, 10, 10, 0);
    const above = project(camera, 10, 10, 2);
    expect(above.x).toBe(ground.x);
    expect(above.y).toBeCloseTo(ground.y - 2 * 0.8 * camera.scale, 6);
  });

  it.prop("会場は余白を除いた領域の中央に映る", View, (a) => {
    const camera = cameraOf(a.tilt / 10, a, world, margin);
    const center = project(camera, 25, 18, 0);
    expect(center.x).toBeCloseTo(a.width / 2, 6);
    expect(center.y).toBeCloseTo(margin.top + (a.height - margin.top - margin.bottom) / 2, 6);
  });

  it("傾けると奥行きが 0.62 倍に縮む", () => {
    const camera = cameraOf(1, { width: 1000, height: 800 }, world, margin);
    expect(camera.depthScale).toBeCloseTo(0.62, 9);
  });

  it("手前 (画面の下) にあるものほど奥行きの値が大きい", () => {
    const camera = cameraOf(1, { width: 1000, height: 800 }, world, margin);
    expect(depthOf(camera, 10, 20)).toBeCloseTo(10 * camera.sin + 20 * camera.cos, 9);
    const spots: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [50, 0],
      [10, 12],
      [30, 30],
    ];
    const byDepth = [...spots].sort((a, b) => depthOf(camera, ...a) - depthOf(camera, ...b));
    const byScreen = [...spots].sort((a, b) => project(camera, ...a, 0).y - project(camera, ...b, 0).y);
    expect(byDepth).toEqual(byScreen);
  });

  it("画面の点の下にあるセルを返す。会場の外は none", () => {
    const camera = cameraOf(0, { width: 1048, height: 970 }, world, margin);
    expect(cellUnder(camera, world, { x: 24, y: 100 })).toEqual(Option.some(0));
    expect(cellUnder(camera, world, { x: 24 + 20 * 3.5, y: 100 + 20 * 2.5 })).toEqual(Option.some(103));
    expect(cellUnder(camera, world, { x: 1023, y: 819 })).toEqual(Option.some(1799));
    for (const point of [
      { x: 23, y: 101 },
      { x: 25, y: 99 },
      { x: 1025, y: 101 },
      { x: 25, y: 821 },
    ]) {
      expect(Option.isNone(cellUnder(camera, world, point))).toBe(true);
    }
  });
});
