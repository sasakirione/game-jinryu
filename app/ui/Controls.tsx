import { Command, Intervention } from "../domain/session";
import { statusLine, Tool } from "../view/model";
import { Action, type Screen } from "../view/screen";

interface Props {
  readonly screen: Screen;
  readonly dispatch: (action: Action) => void;
}

/** 画面の下の操作盤 */
export function Controls({ screen, dispatch }: Props) {
  const { session, tool, message } = screen;
  const run = (command: Command) => () => dispatch(Action.Run({ command }));
  const intervene = (intervention: Intervention) => run(Command.Intervene({ intervention }));
  const toolButton = (label: string, value: Tool) => (
    <button type="button" aria-pressed={tool._tag === value._tag} onClick={() => dispatch(Action.Select({ tool: value }))}>
      {label}
    </button>
  );

  return (
    <footer>
      <p className="message" role="status">
        {message}
      </p>
      <p>{statusLine(session)}</p>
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
  );
}
