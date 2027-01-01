import { fresh } from "./condition";
import type { Person } from "./crowd";
import { profileOf, uniform } from "./profile";
import type { Rules, Stage } from "./stage";
import { type Passage, parseMap } from "./venue";
import type { ShowView, Visibility } from "./visibility";
import { fairWeather } from "./weather";

/** テスト用の小さな舞台 */
export const rules: Rules = {
  // 基準の密度に達したら必ず事故になる率。テストを確定させる
  hazard: {
    onsetDensity: 6,
    collapseDensity: 8,
    ratePerTick: 1,
    collapseBoost: 4,
    saturationTicks: 5,
    guardCalm: 0.5,
    alarmRisk: 0.1,
  },
  comfortDensity: 2,
  sightRadius: 8,
  exitPerTick: 1,
  guardRadius: 2,
  capacity: 8,
  orderlyCapacity: 4,
  parTicks: 100,
  meter: { reach: 4, density: 2 },
  illness: { ratePerTick: 0.001, recoveryTicks: 3 },
  surge: { wave: { delay: 1, period: 4 }, turbulence: 3, pushDensity: 7, crushCapacity: 10, shoveChance: 0.5 },
};

/** 日が暮れず煙も無い。視界の影響が無い舞台 */
export const clearDay: Visibility = {
  duskTick: Number.POSITIVE_INFINITY,
  litCells: new Set(),
  lampRadius: 3,
  darkSight: 5,
  smokeSight: 3,
  darkPacePercent: 80,
  darkTrip: 2,
  smoke: null,
  blockingCrowd: Number.POSITIVE_INFINITY,
  hesitate: 0,
  follow: 0,
  show: null,
};

/** 何も立ち止まらせず、何もさえぎらない催し。テストで一部を上書きして使う */
export const noShow: ShowView = {
  toward: "north",
  obstructions: new Set(),
  reach: 0,
  peopleWall: Number.POSITIVE_INFINITY,
  crush: 0,
  screenRadius: 0,
};

/** 波も押し込みも乱流も起きない。高密度の前兆と関係ない仕組みを確かめるときに使う */
export const calmSurge: Rules["surge"] = {
  wave: { delay: 1, period: Number.POSITIVE_INFINITY },
  turbulence: Number.POSITIVE_INFINITY,
  pushDensity: Number.POSITIVE_INFINITY,
  crushCapacity: 0,
  shoveChance: 0,
};

export const stageOf = (
  rows: ReadonlyArray<string>,
  overrides: Partial<Omit<Stage, "venue">> = {},
  passages: ReadonlyArray<Passage> = [],
): Stage => ({
  id: "test",
  name: "テスト",
  seed: 1,
  mix: uniform,
  venue: parseMap(rows, passages),
  audience: 4,
  arrivals: { everyTicks: 3, total: 0 },
  dismissalTick: 0,
  inboundUntil: 0,
  interventions: 3,
  limits: { fences: 4, guards: 2, lamps: 0, screens: 0 },
  rules,
  weather: fairWeather,
  visibility: clearDay,
  ...overrides,
});

/** 一人で来た土地勘のある、元気な大人 */
export const ordinary = (id: number): Pick<Person, "profile" | "condition"> => ({
  profile: profileOf(1, uniform, id),
  condition: fresh,
});

/** テスト用の来場者。指定しなければ、一人で来た土地勘のある大人 */
export const person = (id: number, at: number, overrides: Partial<Person> = {}): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: 100,
  came: null,
  bound: false,
  ...ordinary(id),
  ...overrides,
});

/** 条件を満たすまで進める。終わらない変異や退行は、回り続けずに失敗させる */
export const advanceUntil = <A>(value: A, done: (value: A) => boolean, next: (value: A) => A, limit = 2000): A => {
  let current = value;
  for (let i = 0; !done(current); i++) {
    if (i >= limit) throw new Error(`${limit} 回進めても終わらない`);
    current = next(current);
  }
  return current;
};
