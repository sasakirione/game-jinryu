import { Command, type Session } from "../domain/session";
import type { Tool } from "../view/model";
import { PACES, paceLabel } from "../view/pace";
import { flowsOf, forecastOf, handsOf, ordersOf, progressOf, stockOf } from "../view/rail";
import { Action, type Screen } from "../view/screen";
import { ResultPanel } from "./ResultPanel";

interface Props {
  readonly screen: Screen;
  readonly dispatch: (action: Action) => void;
  /** 次の舞台へ進む。進める舞台が無ければ null */
  readonly onNext: (() => void) | null;
  /** 舞台の選択へ戻る。開場している間は出さない */
  readonly onLeave: () => void;
}

type Of<Tag extends Session["_tag"]> = Extract<Session, { _tag: Tag }>;

const Message = ({ text }: { readonly text: string | null }) => (
  <p className="message" role="status">
    {text}
  </p>
);

/** 計画中の欄。地図の凡例がそのまま道具箱になる */
function Legend({
  session,
  tool,
  message,
  dispatch,
  onLeave,
}: Props["screen"] & {
  readonly session: Of<"Planning">;
  readonly dispatch: Props["dispatch"];
  readonly onLeave: Props["onLeave"];
}) {
  return (
    <>
      <h2>気象の予報</h2>
      <dl className="forecast">
        {forecastOf(session.stage).map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h2>凡例と資機材</h2>
      <div className="legend">
        {stockOf(session).map((stock) => (
          <ToolRow
            key={stock.name}
            {...stock}
            pressed={tool._tag === stock.tool._tag}
            onSelect={(selected) => dispatch(Action.Select({ tool: selected }))}
          />
        ))}
      </div>
      <p>地図を押して置く。柵のほかは、もう一度押すと取り除く。</p>
      <p>柵はマスの境目に立つ。押すたびに横、縦、L 字、撤去の順に変わる。</p>
      <h2>流れの指定</h2>
      <div className="orders">
        {flowsOf(session).map((flow) => (
          <button
            type="button"
            key={flow.id}
            aria-pressed={flow.pressed}
            onClick={() => dispatch(Action.Run({ command: flow.command }))}
          >
            {flow.label}
          </button>
        ))}
      </div>
      <Message text={message} />
      <button type="button" className="seal" onClick={() => dispatch(Action.Run({ command: Command.Open() }))}>
        開場
        <br />
        する
      </button>
      <button type="button" className="leave" onClick={onLeave}>
        舞台を選び直す
      </button>
    </>
  );
}

function ToolRow({
  tool,
  name,
  placed,
  limit,
  pressed,
  onSelect,
}: ReturnType<typeof stockOf>[number] & { readonly pressed: boolean; readonly onSelect: (tool: Tool) => void }) {
  return (
    <button type="button" className="tool" aria-pressed={pressed} onClick={() => onSelect(tool)}>
      <span className={`glyph ${tool._tag.toLowerCase()}`} aria-hidden="true">
        {tool._tag === "Guard" && "警"}
        {tool._tag === "Lamp" && "灯"}
      </span>
      {name}
      <small>残り {limit - placed}</small>
      <span className="tally" aria-hidden="true">
        {Array.from({ length: limit }, (_, i) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: 個数が固定の目盛りで、並び順がそのまま識別子
            key={i}
            className={i < placed ? "used" : undefined}
          />
        ))}
      </span>
    </button>
  );
}

/** 開場後の欄。本部の進行表と指令 */
function Headquarters({
  session,
  tool,
  message,
  pace,
  look,
  onNext,
  onLeave,
  dispatch,
}: Props["screen"] & {
  readonly session: Of<"Running" | "Finished">;
  readonly dispatch: Props["dispatch"];
  readonly onNext: Props["onNext"];
  readonly onLeave: Props["onLeave"];
}) {
  const { show, present, home, expected } = progressOf(session);
  return (
    <>
      {/* 地図を隠さず、事故の場所を見返せるように欄の中に出す */}
      {session._tag === "Finished" && (
        <ResultPanel
          outcome={session.outcome}
          onRetry={() => dispatch(Action.Run({ command: Command.Retry() }))}
          onNext={onNext}
          onLeave={onLeave}
        />
      )}
      <h2>本部の進行表</h2>
      {session._tag === "Running" && (
        <fieldset className="paces">
          <legend>時間の速さ</legend>
          {PACES.map((choice) => (
            <button
              type="button"
              key={choice}
              aria-pressed={pace === choice}
              onClick={() => dispatch(Action.Pace({ pace: choice }))}
            >
              {paceLabel(choice)}
            </button>
          ))}
        </fieldset>
      )}
      <label className="meter">
        {look.wording.show}
        <span>{show < 1 ? `${Math.floor(show * 100)}%` : "終了"}</span>
        <progress value={show} max={1} />
      </label>
      <label className="meter">
        {look.wording.arrived}
        <span>
          {home} / {expected}人
        </span>
        <progress value={home} max={Math.max(1, expected)} />
      </label>
      <p className="present">
        <strong>{present}</strong>人が会場にいる
      </p>
      {session._tag === "Running" && (
        <>
          <h2 className="hands">
            指令
            <span role="img" aria-label={`残り ${handsOf(session).filter(Boolean).length}`}>
              {handsOf(session).map((ready, i) => (
                <i
                  // biome-ignore lint/suspicious/noArrayIndexKey: 個数が固定の目盛りで、並び順がそのまま識別子
                  key={i}
                  className={ready ? "ready" : undefined}
                />
              ))}
            </span>
          </h2>
          <div className="orders">
            {ordersOf(session).map((order) => (
              <button
                type="button"
                key={order.id}
                aria-pressed={order.done}
                onClick={() =>
                  dispatch(Action.Run({ command: Command.Intervene({ intervention: order.intervention }) }))
                }
              >
                {order.label}
              </button>
            ))}
          </div>
          <h2>駒の見分け方</h2>
          <p>小さい駒は子ども、紫の駒は高齢者。同じ色で固まって歩くのは連れ。</p>
          <p>
            {tool._tag === "MoveGuard" && tool.from !== null
              ? "移動先を地図で選ぶ"
              : "警備員の移動は、地図で警備員を押してから移動先を押す"}
          </p>
        </>
      )}
      <Message text={message} />
    </>
  );
}

/** 地図の右の欄 */
export function Controls({ screen, dispatch, onNext, onLeave }: Props) {
  const { session } = screen;
  return (
    <aside className="rail">
      {session._tag === "Planning" ? (
        <Legend {...screen} session={session} dispatch={dispatch} onLeave={onLeave} />
      ) : (
        <Headquarters {...screen} session={session} dispatch={dispatch} onNext={onNext} onLeave={onLeave} />
      )}
    </aside>
  );
}
