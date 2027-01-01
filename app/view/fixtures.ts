/* テスト用の見た目と舞台。花火大会と取り違えないよう、文言はわざと別の催しにする */
import { stageOf } from "../domain/fixtures";
import type { Stage } from "../domain/stage";
import { type Look, type Scenario, Spectacle } from "./scenery";

export const look: Look = {
  summary: "港で演奏会",
  wording: {
    show: "演奏",
    showing: "演奏中",
    dismissed: "終演、港への帰宅が始まった",
    arrived: "港に着いた",
    pathBlocked: "港への道が完全に塞がってしまいます",
  },
  scenery: {
    palette: { ground: "#000", gathering: "#000" },
    waters: [],
    floors: [],
    crossings: [],
    stalls: [],
    gatherings: [],
    towns: [],
    gates: [],
    spectacle: Spectacle.None(),
  },
};

export const scenarioOf = (stage: Stage): Scenario => ({ stage, look });

export const scenarios = (
  first: string,
  ...rest: ReadonlyArray<string>
): readonly [Scenario, ...ReadonlyArray<Scenario>] => {
  const one = (id: string) => scenarioOf(stageOf(["v...S"], { id, audience: 1, interventions: 1 }));
  return [one(first), ...rest.map(one)];
};
