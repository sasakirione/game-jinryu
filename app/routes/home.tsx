import { useEffect, useReducer, useRef } from "react";
import { Command, Intervention, remainingInterventions, type Session } from "../domain/session";
import { fireworks } from "../stages/fireworks";
import { draw } from "../view/draw";
import { headline, Tool } from "../view/model";
import { cameraOf, cellUnder } from "../view/projection";
import { Action, initialScreen, reduce, type Screen } from "../view/screen";
import styles from "./home.css?url";

const MARGIN = { top: 96, bottom: 132, side: 24 };
const TICK_MS = 100;
/** 図面から模型へ切り替わる秒数 */
const TILT_SECONDS = 1.6;

export const links = () => [{ rel: "stylesheet", href: styles }];
export const meta = () => [{ title: "花火大会 警備計画" }];

const cameraFor = (canvas: HTMLCanvasElement, screen: Screen, tilt: number) =>
  cameraOf(
    tilt * tilt * (3 - 2 * tilt),
    { width: canvas.clientWidth, height: canvas.clientHeight },
    screen.session.stage.venue.grid,
    MARGIN,
  );

/** 画面の状態を canvas へ描き続ける */
const useStageCanvas = (screen: Screen) => {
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
      const step = calm ? 1 : dt / TILT_SECONDS;
      tiltRef.current += Math.max(-step, Math.min(step, target - tiltRef.current));
      const dpr = Math.min(2, devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, height);
      draw(g, cameraFor(canvas, screenRef.current, tiltRef.current), screenRef.current, calm ? 0.8 : now / 1000);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const cellAtPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const found = cellUnder(cameraFor(canvas, screenRef.current, tiltRef.current), screen.session.stage.venue.grid, {
      x: clientX - bounds.left,
      y: clientY - bounds.top,
    });
    return found._tag === "Some" ? found.value : null;
  };

  return { canvasRef, cellAtPointer };
};

const note = (session: Session): string => {
  if (session._tag === "Planning") {
    const { layout, stage } = session;
    return `柵 ${layout.fences.size}/${stage.limits.fences}　警備員 ${layout.guards.length}/${stage.limits.guards}`;
  }
  const { sim } = session;
  return `会場に ${sim.people.length}人　駅に着いた ${sim.left}人　介入の残り ${remainingInterventions(session)}`;
};

export default function Home() {
  const [screen, dispatch] = useReducer(reduce, fireworks, initialScreen);
  const { session, tool, message } = screen;
  const { canvasRef, cellAtPointer } = useStageCanvas(screen);
  const { title, sub } = headline(session);
  const running = session._tag === "Running";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => dispatch(Action.Run({ command: Command.Tick() })), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  const run = (command: Command) => () => dispatch(Action.Run({ command }));
  const intervene = (intervention: Intervention) => run(Command.Intervene({ intervention }));
  const toolButton = (label: string, value: Tool) => (
    <button type="button" aria-pressed={tool._tag === value._tag} onClick={() => dispatch(Action.Select({ tool: value }))}>
      {label}
    </button>
  );

  return (
    <main className={session._tag === "Planning" ? "planning" : "running"}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${session.stage.name}の会場`}
        onClick={(event) => {
          const cell = cellAtPointer(event.clientX, event.clientY);
          if (cell !== null) dispatch(Action.Click({ cell }));
        }}
      />
      <header>
        <h1>{title}</h1>
        <p>{sub}</p>
      </header>

      {session._tag === "Finished" && (
        <section className="result" aria-label="結果">
          <h2>{session.outcome._tag === "Accident" ? "事故発生" : "クリア"}</h2>
          {session.outcome._tag === "Clear" && (
            <dl>
              <dt>速さ</dt>
              <dd>{session.outcome.score.speed}</dd>
              <dt>満足度</dt>
              <dd>{session.outcome.score.satisfaction}</dd>
              <dt>費用</dt>
              <dd>{session.outcome.score.cost}</dd>
              <dt>総合</dt>
              <dd>{session.outcome.score.total}</dd>
            </dl>
          )}
          <button type="button" className="primary" onClick={run(Command.Retry())}>
            もう一度
          </button>
        </section>
      )}

      <footer>
        <p className="message" role="status">
          {message}
        </p>
        <p>{note(session)}</p>
        {session._tag === "Planning" && (
          <div className="actions">
            {toolButton("柵", Tool.Fence())}
            {toolButton("警備員", Tool.Guard())}
            <button type="button" className="primary" onClick={run(Command.Open())}>
              開場する
            </button>
          </div>
        )}
        {session._tag === "Running" && (
          <div className="actions">
            <span>{tool._tag === "MoveGuard" && tool.from !== null ? "移動先を選ぶ" : "警備員を選ぶと移動できる"}</span>
            {session.stage.venue.passages.map((passage) => (
              <button type="button" key={passage.id} onClick={intervene(Intervention.Restrict({ passage: passage.id }))}>
                {passage.name}を規制
              </button>
            ))}
            <button type="button" onClick={intervene(Intervention.PauseEntry())}>
              入場を停止
            </button>
          </div>
        )}
      </footer>
    </main>
  );
}
