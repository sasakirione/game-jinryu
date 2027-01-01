/* 舞台の選択画面に並べる札 */
import { Data, Option } from "effect";
import { bestOf, isUnlocked } from "../domain/campaign";
import type { Game } from "./game";

export type CardStatus = Data.TaggedEnum<{
  /** after をクリアすると開く */
  Locked: { readonly after: string };
  Open: {};
  Cleared: { readonly best: number };
}>;
export const CardStatus = Data.taggedEnum<CardStatus>();

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly status: CardStatus;
}

const statusOf = ({ catalog, campaign }: Game, id: string): CardStatus => {
  // 閉じた舞台の手前には、まだクリアしていない舞台が必ずある
  const blocker = catalog.find(({ stage }) => Option.isNone(bestOf(campaign, stage.id)));
  if (!isUnlocked(campaign, id) && blocker) return CardStatus.Locked({ after: blocker.stage.name });
  return Option.match(bestOf(campaign, id), {
    onNone: () => CardStatus.Open(),
    onSome: (best) => CardStatus.Cleared({ best }),
  });
};

export const cards = (game: Game): ReadonlyArray<Card> =>
  game.catalog.map(({ stage, look }) => ({
    id: stage.id,
    name: stage.name,
    summary: look.summary,
    status: statusOf(game, stage.id),
  }));
