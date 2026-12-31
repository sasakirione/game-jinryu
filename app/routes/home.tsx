import { useEffect, useReducer } from "react";
import { Command } from "../domain/session";
import { fireworks } from "../stages/fireworks";
import { Controls } from "../ui/Controls";
import { ResultPanel } from "../ui/ResultPanel";
import { useStageCanvas } from "../ui/useStageCanvas";
import { headline } from "../view/model";
import { Action, initialScreen, reduce } from "../view/screen";
import styles from "./home.css?url";

const TICK_MS = 100;

export const links = () => [{ rel: "stylesheet", href: styles }];
export const meta = () => [{ title: "花火大会 警備計画" }];

export default function Home() {
  const [screen, dispatch] = useReducer(reduce, fireworks, initialScreen);
  const { session } = screen;
  const { canvasRef, cellAtPointer } = useStageCanvas(screen);
  const { title, sub } = headline(session);
  const running = session._tag === "Running";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => dispatch(Action.Run({ command: Command.Tick() })), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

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
        <ResultPanel outcome={session.outcome} onRetry={() => dispatch(Action.Run({ command: Command.Retry() }))} />
      )}

      <Controls screen={screen} dispatch={dispatch} />
    </main>
  );
}
