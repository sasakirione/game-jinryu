import type { Rules, Stage } from "./stage";
import { parseMap, type Passage } from "./venue";

/** テスト用の小さな舞台 */
export const rules: Rules = {
  dangerDensity: 6,
  accidentTicks: 5,
  comfortDensity: 2,
  jamDensity: 8,
  exitPerTick: 1,
  guardRadius: 2,
  capacity: 8,
  orderlyCapacity: 4,
  parTicks: 100,
};

export const stageOf = (
  rows: ReadonlyArray<string>,
  overrides: Partial<Omit<Stage, "venue">> = {},
  passages: ReadonlyArray<Passage> = [],
): Stage => ({
  id: "test",
  name: "テスト",
  venue: parseMap(rows, passages),
  audience: 4,
  arrivals: { everyTicks: 3, total: 0 },
  fireworksEndTick: 0,
  interventions: 3,
  limits: { fences: 4, guards: 2 },
  rules,
  ...overrides,
});
