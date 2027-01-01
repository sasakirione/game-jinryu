import type { Outcome } from "../domain/session";
import { verdictOf } from "../view/rail";

interface Props {
  readonly outcome: Outcome;
  readonly onRetry: () => void;
  readonly onNext: (() => void) | null;
  readonly onLeave: () => void;
}

export function ResultPanel({ outcome, onRetry, onNext, onLeave }: Props) {
  return (
    <section className="result" aria-label="結果">
      <h2>警備実施報告</h2>
      <p className="verdict">{verdictOf(outcome)}</p>
      {outcome._tag === "Clear" && (
        <table>
          <tbody>
            {(
              [
                ["速さ", outcome.score.speed],
                ["満足度", outcome.score.satisfaction],
                ["費用", outcome.score.cost],
                ["総合", outcome.score.total],
              ] as const
            ).map(([name, points]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" onClick={onRetry}>
        もう一度
      </button>
      {onNext && (
        <button type="button" onClick={onNext}>
          次の舞台へ
        </button>
      )}
      <button type="button" className="leave" onClick={onLeave}>
        舞台を選び直す
      </button>
    </section>
  );
}
