import { Option } from "effect";
import { useEffect } from "react";
import { Command } from "../domain/session";
import { GameAction } from "../view/game";
import { headline } from "../view/model";
import { intervalOf } from "../view/pace";
import { Action, type Screen } from "../view/screen";
import { pageTitle } from "../view/title";
import { Controls } from "./Controls";
import { useStageCanvas } from "./useStageCanvas";

interface Props {
  readonly screen: Screen;
  readonly hasNext: boolean;
  readonly send: (action: GameAction) => void;
}

/** 1 つの舞台を遊ぶ画面 */
export function StagePlay({ screen, hasNext, send }: Props) {
  const { session, look, pace } = screen;
  const dispatch = (action: Action) => send(GameAction.Play({ action }));
  const { canvasRef, cellAtPointer } = useStageCanvas(screen);
  const { title, sub } = headline(session, look.wording, pace);
  // 時間を進める間隔。開場していないか一時停止中なら null
  const interval = session._tag === "Running" ? Option.getOrNull(intervalOf(pace)) : null;

  useEffect(() => {
    if (interval === null) return;
    const timer = setInterval(
      () => send(GameAction.Play({ action: Action.Run({ command: Command.Tick() }) })),
      interval,
    );
    return () => clearInterval(timer);
  }, [interval, send]);

  return (
    <main className={session._tag === "Planning" ? "planning" : "running"}>
      <title>{pageTitle(Option.some(session.stage.name))}</title>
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
        onNext={hasNext ? () => send(GameAction.Advance()) : null}
        onLeave={() => send(GameAction.Leave())}
      />
    </main>
  );
}
