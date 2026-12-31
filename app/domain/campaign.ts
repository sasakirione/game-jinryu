/** 舞台は順に開く。進み具合の保存は未決なので、値として持つだけにする */
export interface Campaign {
  readonly order: ReadonlyArray<string>;
  readonly cleared: ReadonlySet<string>;
}

export const newCampaign = (order: ReadonlyArray<string>): Campaign => ({ order, cleared: new Set() });

export const recordClear = (campaign: Campaign, id: string): Campaign => ({
  ...campaign,
  cleared: new Set([...campaign.cleared, id]),
});

export const isUnlocked = ({ order, cleared }: Campaign, id: string): boolean =>
  order.some((stage, i) => stage === id && order.slice(0, i).every((before) => cleared.has(before)));
