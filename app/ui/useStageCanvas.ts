import { Option } from "effect";
import { useEffect, useRef } from "react";
import type { Cell } from "../domain/grid";
import { draw } from "../view/draw";
import { approach, cameraOf, cellUnder, smoothstep } from "../view/projection";
import type { Screen } from "../view/screen";

const MARGIN = { top: 96, bottom: 132, side: 24 };
/** 図面から模型へ切り替わる秒数 */
const TILT_SECONDS = 1.6;

const cameraFor = (canvas: HTMLCanvasElement, screen: Screen, tilt: number) =>
  cameraOf(
    smoothstep(tilt),
    { width: canvas.clientWidth, height: canvas.clientHeight },
    screen.session.stage.venue.grid,
    MARGIN,
  );

/** 表示の大きさと画素密度に描画面を合わせて、まっさらにする */
const prepare = (canvas: HTMLCanvasElement, g: CanvasRenderingContext2D) => {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
};

/** 画面の状態を canvas へ描き続ける */
export const useStageCanvas = (screen: Screen) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenRef = useRef(screen);
  const tiltRef = useRef(0);
  screenRef.current = screen;

  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = performance.now();
    let frame = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      const g = canvas?.getContext("2d");
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!canvas || !g) return;
      const target = screenRef.current.session._tag === "Planning" ? 0 : 1;
      tiltRef.current = approach(tiltRef.current, target, calm ? 1 : dt / TILT_SECONDS);
      prepare(canvas, g);
      draw(g, cameraFor(canvas, screenRef.current, tiltRef.current), screenRef.current, calm ? 0.8 : now / 1000);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const cellAtPointer = (clientX: number, clientY: number): Cell | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const camera = cameraFor(canvas, screenRef.current, tiltRef.current);
    const pointer = { x: clientX - bounds.left, y: clientY - bounds.top };
    return Option.getOrNull(cellUnder(camera, screen.session.stage.venue.grid, pointer));
  };

  return { canvasRef, cellAtPointer };
};
