import type { Outcome } from "../domain/session";

interface Props {
  readonly outcome: Outcome;
  readonly onRetry: () => void;
}

export function ResultPanel({ outcome, onRetry }: Props) {
  return (
    <section className="result" aria-label="結果">
      <h2>{outcome._tag === "Accident" ? "事故発生" : "クリア"}</h2>
      {outcome._tag === "Clear" && (
        <dl>
          <dt>速さ</dt>
          <dd>{outcome.score.speed}</dd>
          <dt>満足度</dt>
          <dd>{outcome.score.satisfaction}</dd>
          <dt>費用</dt>
          <dd>{outcome.score.cost}</dd>
          <dt>総合</dt>
          <dd>{outcome.score.total}</dd>
        </dl>
      )}
      <button type="button" className="primary" onClick={onRetry}>
        もう一度
      </button>
    </section>
  );
}
