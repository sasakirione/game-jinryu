/* 舞台を選んで順に遊ぶ進行。1 つの舞台の中は screen.ts が持つ */
import { Data, Option } from "effect";
import { type Campaign, isUnlocked, newCampaign, recordClear } from "../domain/campaign";
import { restore } from "./progress";
import type { Scenario } from "./scenery";
import { type Action, initialScreen, reduce, type Screen } from "./screen";

export type Catalog = readonly [Scenario, ...ReadonlyArray<Scenario>];

export interface Game {
  readonly catalog: Catalog;
  readonly campaign: Campaign;
  /** 遊んでいる舞台。none なら舞台の選択画面 */
  readonly screen: Option.Option<Screen>;
}

export type GameAction = Data.TaggedEnum<{
  /** 選択画面で舞台を選ぶ */
  Choose: { readonly id: string };
  /** 舞台の選択へ戻る */
  Leave: {};
  /** 端末に保存した記録を読み込む */
  Restore: { readonly text: string | null };
  Play: { readonly action: Action };
  /** 次の舞台へ進む */
  Advance: {};
}>;
export const GameAction = Data.taggedEnum<GameAction>();

export const newGame = (catalog: Catalog): Game => ({
  catalog,
  campaign: newCampaign(catalog.map(({ stage }) => stage.id)),
  screen: Option.none(),
});

const open = (game: Game, scenario: Scenario): Game => ({ ...game, screen: Option.some(initialScreen(scenario)) });

/** 今の舞台の次にあって、もう開いている舞台 */
export const nextScenario = ({ catalog, campaign, screen }: Game): Option.Option<Scenario> =>
  Option.flatMap(screen, ({ session }) => {
    const current = catalog.findIndex(({ stage }) => stage.id === session.stage.id);
    return Option.fromNullishOr(catalog[current + 1]).pipe(
      Option.filter(({ stage }) => isUnlocked(campaign, stage.id)),
    );
  });

const choose = (game: Game, id: string): Game =>
  Option.fromUndefinedOr(game.catalog.find(({ stage }) => stage.id === id)).pipe(
    Option.filter(() => Option.isNone(game.screen) && isUnlocked(game.campaign, id)),
    Option.match({ onNone: () => game, onSome: (scenario) => open(game, scenario) }),
  );

/** 開場している間は戻れない */
const leave = (game: Game): Game =>
  Option.exists(game.screen, ({ session }) => session._tag !== "Running") ? { ...game, screen: Option.none() } : game;

const onScreen = (game: Game, action: Action): Game =>
  Option.match(game.screen, {
    onNone: () => game,
    onSome: (before) => {
      const screen = reduce(before, action);
      const { session } = screen;
      const campaign =
        session._tag === "Finished" && session.outcome._tag === "Clear"
          ? recordClear(game.campaign, session.stage.id, session.outcome.score.total)
          : game.campaign;
      return { ...game, campaign, screen: Option.some(screen) };
    },
  });

export const play = (game: Game, action: GameAction): Game =>
  GameAction.$match(action, {
    Choose: ({ id }) => choose(game, id),
    Leave: () => leave(game),
    Restore: ({ text }) => ({ ...game, campaign: restore(game.campaign, text) }),
    Play: ({ action }) => onScreen(game, action),
    Advance: () =>
      Option.match(nextScenario(game), {
        onNone: () => game,
        onSome: (scenario) => open(game, scenario),
      }),
  });
