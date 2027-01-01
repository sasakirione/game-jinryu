import { Option } from "effect";
import { useReducer } from "react";
import { catalog } from "../stages";
import { StagePlay } from "../ui/StagePlay";
import { StageSelect } from "../ui/StageSelect";
import { useProgress } from "../ui/useProgress";
import { GameAction, newGame, nextScenario, play } from "../view/game";
import { cards } from "../view/select";
import styles from "./home.css?url";

export const links = () => [{ rel: "stylesheet", href: styles }];

export default function Home() {
  const [game, send] = useReducer(play, catalog, newGame);
  useProgress(game.campaign, send);

  return Option.match(game.screen, {
    onNone: () => <StageSelect cards={cards(game)} onChoose={(id) => send(GameAction.Choose({ id }))} />,
    onSome: (screen) => <StagePlay screen={screen} hasNext={Option.isSome(nextScenario(game))} send={send} />,
  });
}
