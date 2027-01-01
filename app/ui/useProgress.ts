import { Option } from "effect";
import { useEffect } from "react";
import type { Campaign } from "../domain/campaign";
import { GameAction } from "../view/game";
import { save } from "../view/progress";

const KEY = "game-jinryu:progress";

/** 端末の保存が使えない (拒否、容量切れ) ときは、記録なしで遊べるようにする */
const read = (): string | null => Option.getOrNull(Option.liftThrowable(() => localStorage.getItem(KEY))());
const write = Option.liftThrowable((text: string) => localStorage.setItem(KEY, text));

/** クリアの記録を、端末の保存と行き来させる。保存はサーバーにないので、表示のあとで読む */
export const useProgress = (campaign: Campaign, send: (action: GameAction) => void) => {
  useEffect(() => send(GameAction.Restore({ text: read() })), [send]);

  useEffect(() => {
    Option.map(save(read(), campaign), write);
  }, [campaign]);
};
