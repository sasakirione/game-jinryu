/* 一人ひとりの、時間とともに変わる状態 */
export interface Condition {
  /** 混雑で具合の悪くなった度合い */
  readonly distress: number;
  /** 転んでいて起き上がるまでの刻数。転ばせるのは crowd-danger の役目 */
  readonly down: number;
  /** 連れを待った刻数 */
  readonly waited: number;
  /** 規制を越えることにした */
  readonly breaching: boolean;
  /** 会場へ来るときに通った通路 */
  readonly habit: string | null;
  /** 案内に従って向かう通路 */
  readonly guided: string | null;
  /** 誘導されて場所を空けた */
  readonly cleared: boolean;
}

export const fresh: Condition = {
  distress: 0,
  down: 0,
  waited: 0,
  breaching: false,
  habit: null,
  guided: null,
  cleared: false,
};

/** この度合いに達したら具合が悪い。大人なら混雑の中で 30 秒 (仮定) */
export const UNWELL = 120;

export const isUnwell = ({ distress }: Condition): boolean => distress >= UNWELL;

/** 1 刻ぶん。frail は子どもと高齢者で、圧迫に弱い */
export const endure = (condition: Condition, frail: boolean, crowded: boolean): Condition => {
  const strain = frail ? 2 : 1;
  return {
    ...condition,
    distress: Math.max(0, Math.min(UNWELL * 2, condition.distress + (crowded ? strain : -1))),
    down: Math.max(0, condition.down - 1),
  };
};
