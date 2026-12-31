/** 配点は仮。specs/stage-result.yaml の open_questions が決まったら見直す */
export interface Performance {
  readonly tick: number;
  readonly parTicks: number;
  readonly personTicks: number;
  readonly crowdedTicks: number;
  readonly turnedAway: number;
  /** 来るはずだった人数 */
  readonly expected: number;
  readonly placed: number;
  readonly placeable: number;
}

export interface Score {
  readonly speed: number;
  readonly satisfaction: number;
  readonly cost: number;
  readonly total: number;
}

const ratio = (part: number, whole: number): number => (whole === 0 ? 0 : Math.min(1, part / whole));

export const evaluate = (p: Performance): Score => {
  const speed = Math.round(100 * Math.min(1, p.parTicks / p.tick));
  const satisfaction = Math.round(
    100 * (1 - ratio(p.crowdedTicks, p.personTicks)) * (1 - ratio(p.turnedAway, p.expected)),
  );
  const cost = Math.round(100 * (1 - ratio(p.placed, p.placeable)));
  return { speed, satisfaction, cost, total: Math.round((speed + satisfaction + cost) / 3) };
};
