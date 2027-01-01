/* 舞台は順に開く。クリアの記録は、舞台ごとの総合の最高点として持つ (点がある = クリア済み) */
import { Option } from "effect";

export interface Campaign {
  readonly order: ReadonlyArray<string>;
  readonly best: ReadonlyMap<string, number>;
}

export const newCampaign = (order: ReadonlyArray<string>): Campaign => ({ order, best: new Map() });

export const bestOf = ({ best }: Campaign, id: string): Option.Option<number> => Option.fromUndefinedOr(best.get(id));

export const recordClear = (campaign: Campaign, id: string, score: number): Campaign => ({
  ...campaign,
  best: new Map(campaign.best).set(id, Math.max(score, campaign.best.get(id) ?? score)),
});

export const isUnlocked = ({ order, best }: Campaign, id: string): boolean =>
  order.some((stage, i) => stage === id && order.slice(0, i).every((before) => best.has(before)));
