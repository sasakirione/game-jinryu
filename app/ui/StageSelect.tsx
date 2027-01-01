import { Option } from "effect";
import type { Card, CardStatus } from "../view/select";
import { GAME_TITLE, pageTitle } from "../view/title";

interface Props {
  readonly cards: ReadonlyArray<Card>;
  readonly onChoose: (id: string) => void;
}

/** 札の下の欄。開く条件か、実施の状況 */
function Mark({ status }: { readonly status: CardStatus }) {
  switch (status._tag) {
    case "Locked":
      return <span className="note">「{status.after}」をクリアすると開く</span>;
    case "Open":
      return <span className="note">未実施</span>;
    case "Cleared":
      return (
        <span className="stamp">
          済<small>最高 {status.best} 点</small>
        </span>
      );
  }
}

/** 最初の画面。警備計画書のつづりから、舞台を 1 つ選ぶ */
export function StageSelect({ cards, onChoose }: Props) {
  return (
    <main className="select">
      <title>{pageTitle(Option.none())}</title>
      <div className="binder">
        <h1>{GAME_TITLE}</h1>
        <p>担当する催しを選ぶ</p>
        <ol>
          {cards.map((card, i) => (
            <li key={card.id}>
              <button
                type="button"
                className="card"
                disabled={card.status._tag === "Locked"}
                onClick={() => onChoose(card.id)}
              >
                <span className="number">第 {i + 1} 号</span>
                <strong>{card.name}</strong>
                <span className="summary">{card.summary}</span>
                <Mark status={card.status} />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
