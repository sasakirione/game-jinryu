import { Option } from "effect";

export const GAME_TITLE = "人流シミュレーター";

/** タブの名前。舞台を遊んでいる間は、舞台の名前を前に置く */
export const pageTitle = (stageName: Option.Option<string>): string =>
  Option.match(stageName, {
    onNone: () => GAME_TITLE,
    onSome: (name) => `${name} | ${GAME_TITLE}`,
  });
