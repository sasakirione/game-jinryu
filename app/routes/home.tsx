import { Option } from "effect";
import { useEffect, useReducer } from "react";
import { Command } from "../domain/session";
import { catalog } from "../stages";
import { Controls } from "../ui/Controls";
import { useStageCanvas } from "../ui/useStageCanvas";
import { GameAction, newGame, nextScenario, play } from "../view/game";
import { headline } from "../view/model";
import { Action } from "../view/screen";
import styles from "./home.css?url";

const TICK_MS = 100;

export const links = () => [{ rel: "stylesheet", href: styles }];

export default function Home() {
  const [game, send] = useReducer(play, catalog, newGame);
  const { screen } = game;
  const { session, look } = screen;
  const dispatch = (action: Action) => send(GameAction.Play({ action }));
  const { canvasRef, cellAtPointer } = useStageCanvas(screen);
  const { title, sub } = headline(session, look.wording);
  const running = session._tag === "Running";

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(
      () => send(GameAction.Play({ action: Action.Run({ command: Command.Tick() }) })),
      TICK_MS,
    );
    return () => clearInterval(timer);
  }, [running]);

  return (
    <main className={session._tag === "Planning" ? "planning" : "running"}>
      <title>{`${session.stage.name} 警備計画`}</title>
      <div className="stage">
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
      </div>

      <Controls
        screen={screen}
        dispatch={dispatch}
        onNext={Option.isSome(nextScenario(game)) ? () => send(GameAction.Advance()) : null}
      />
    </main>
  );
}
