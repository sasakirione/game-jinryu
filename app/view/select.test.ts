// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { isUnlocked, recordClear } from "../domain/campaign";
import { scenarios } from "./fixtures";
import { type Game, newGame } from "./game";
import { CardStatus, cards } from "./select";

const catalog = scenarios("a", "b", "c");
const title = newGame(catalog);
const cleared = (game: Game, id: string, score: number): Game => ({
  ...game,
  campaign: recordClear(game.campaign, id, score),
});

describe("select", () => {
  it("stage-select-first-screen: 舞台の一覧が遊ぶ順に、名前と説明つきで並ぶ", () => {
    expect(cards(title).map(({ id, name, summary }) => ({ id, name, summary }))).toEqual(
      catalog.map(({ stage, look }) => ({ id: stage.id, name: stage.name, summary: look.summary })),
    );
  });

  it("stage-select-locked: 閉じた舞台は、先にクリアする舞台の名前が分かる", () => {
    const named = newGame([
      { ...catalog[0], stage: { ...catalog[0].stage, name: "一番" } },
      { ...catalog[1]!, stage: { ...catalog[1]!.stage, name: "二番" } },
      catalog[2]!,
    ]);
    expect(cards(named).map((card) => card.status)).toEqual([
      CardStatus.Open(),
      CardStatus.Locked({ after: "一番" }),
      CardStatus.Locked({ after: "一番" }),
    ]);
    expect(cards(cleared(named, "a", 10))[2]?.status).toEqual(CardStatus.Locked({ after: "二番" }));
  });

  it("stage-select-cleared: クリアした舞台に最高点が出て、次が選べる", () => {
    expect(cards(cleared(title, "a", 72)).map((card) => card.status)).toEqual([
      CardStatus.Cleared({ best: 72 }),
      CardStatus.Open(),
      CardStatus.Locked({ after: catalog[1]!.stage.name }),
    ]);
  });

  it.prop(
    "閉じた札は、開いていない舞台と一致する",
    { ids: Schema.Array(Schema.Literals(["a", "b", "c"])) },
    ({ ids }) => {
      const game = ids.reduce((g, id) => cleared(g, id, 1), title);
      for (const card of cards(game)) expect(card.status._tag !== "Locked").toBe(isUnlocked(game.campaign, card.id));
    },
  );
});
