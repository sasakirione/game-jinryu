/* 舞台を順に遊ぶ進行。1 つの舞台の中は screen.ts が持つ */
import { Data, Option } from "effect";
import { type Campaign, isUnlocked, newCampaign, recordClear } from "../domain/campaign";
import type { Scenario } from "./scenery";
import { type Action, initialScreen, reduce, type Screen } from "./screen";

export type Catalog = readonly [Scenario, ...ReadonlyArray<Scenario>];

export interface Game {
  readonly catalog: Catalog;
  readonly campaign: Campaign;
  readonly screen: Screen;
}

export type GameAction = Data.TaggedEnum<{
  Play: { readonly action: Action };
  /** 次の舞台へ進む */
  Advance: {};
}>;
export const GameAction = Data.taggedEnum<GameAction>();

export const newGame = (catalog: Catalog): Game => ({
  catalog,
  campaign: newCampaign(catalog.map(({ stage }) => stage.id)),
  screen: initialScreen(catalog[0]),
});

/** 今の舞台の次にあって、もう開いている舞台 */
export const nextScenario = ({ catalog, campaign, screen }: Game): Option.Option<Scenario> => {
  const current = catalog.findIndex(({ stage }) => stage.id === screen.session.stage.id);
  return Option.fromNullishOr(catalog[current + 1]).pipe(
    Option.filter(({ stage }) => isUnlocked(campaign, stage.id)),
  );
};

const onScreen = (game: Game, action: Action): Game => {
  const screen = reduce(game.screen, action);
  const { session } = screen;
  const cleared = session._tag === "Finished" && session.outcome._tag === "Clear";
  return { ...game, screen, campaign: cleared ? recordClear(game.campaign, session.stage.id) : game.campaign };
};

export const play = (game: Game, action: GameAction): Game =>
  GameAction.$match(action, {
    Play: ({ action }) => onScreen(game, action),
    Advance: () =>
      Option.match(nextScenario(game), {
        onNone: () => game,
        onSome: (scenario) => ({ ...game, screen: initialScreen(scenario) }),
      }),
  });
