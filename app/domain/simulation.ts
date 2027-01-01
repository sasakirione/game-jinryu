import { type Ailing, ailingAfter } from "./ailment";
import { endure, fresh } from "./condition";
import { densityOf, occupiedBy, type Person } from "./crowd";
import { type Accident, fallAt, headingsOf } from "./fall";
import type { Cell } from "./grid";
import { drawAt } from "./hazard";
import { destinationOf } from "./journey";
import { isCrowdedAhead } from "./metering";
import { leaversOf, walkAll } from "./movement";
import { paceFor, profileOf } from "./profile";
import { dangerOf, risksOf } from "./risk";
import { type Routes, routesFor } from "./routes";
import type { Layout, Stage } from "./stage";
import { conditionsAt, crowdingOf, footprintOf, slipOf } from "./weather";

export interface SimState {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly entered: number;
  /** うち、日が暮れる前に来た人数 */
  readonly daylightEntered: number;
  readonly left: number;
  readonly layout: Layout;
  readonly restricted: ReadonlySet<string>;
  /** 警備員が案内している通路 */
  readonly guiding: string | null;
  /** 場所を空ける誘導を始めた刻 */
  readonly clearing: number | null;
  readonly entryPaused: boolean;
  /** 入場停止で入れなくなった人数 */
  readonly turnedAway: number;
  /** 事故が起こりうる密度が続いている刻数 (続いているセルだけ) */
  readonly danger: ReadonlyMap<Cell, number>;
  /** この刻の事故の確率 (0 でないセルだけ) */
  readonly risk: ReadonlyMap<Cell, number>;
  /** 起きた事故。転んだだけで倒れ込まなければ null のまま */
  readonly accident: Accident | null;
  /** 暑さで具合が悪くなり、立ち止まっている人 */
  readonly ailing: Ailing;
  /** 延べの人 × 刻と、そのうち混雑していたもの。満足度の採点に使う */
  readonly personTicks: number;
  readonly crowdedTicks: number;
  /** layout と restricted から導出した経路 */
  readonly routes: Routes;
}

export type Outcome = "ongoing" | "accident" | "clear";

const spawn = (stage: Stage, id: number, at: Cell, bound: boolean): Person => ({
  id,
  at,
  toward: null,
  progress: 0,
  pace: paceFor(stage.seed, stage.mix, id),
  came: null,
  bound,
  profile: profileOf(stage.seed, stage.mix, id),
  condition: fresh,
});

export const openVenue = (stage: Stage, layout: Layout): SimState => {
  const { viewing } = stage.venue;
  return {
    tick: 0,
    people: Array.from({ length: stage.audience }, (_, id) =>
      spawn(stage, id, viewing[id % viewing.length] as Cell, false),
    ),
    entered: 0,
    daylightEntered: 0,
    left: 0,
    layout,
    restricted: new Set(),
    guiding: null,
    clearing: null,
    entryPaused: false,
    turnedAway: 0,
    danger: new Map(),
    risk: new Map(),
    accident: null,
    ailing: new Map(),
    personTicks: 0,
    crowdedTicks: 0,
    routes: routesFor(stage, layout, new Set()),
  };
};

/** 今の刻に人を通す入口。入場を制限している間は、先が混んでいる入口は待たせる */
const admitting = (
  stage: Stage,
  { layout, routes }: SimState,
  tick: number,
  people: ReadonlyArray<Person>,
): ReadonlyArray<Cell> => {
  const { grid, entries } = stage.venue;
  if (!layout.metered) return entries;
  const heading = destinationOf(stage, tick, { bound: true });
  const field = heading === "viewing" ? routes.toViewing : routes.toExit;
  const density = densityOf(people);
  return entries.filter(
    (entry) => !isCrowdedAhead({ grid, canStep: routes.canStep, field }, density, entry, stage.rules.meter),
  );
};

const arrivalsAt = (
  stage: Stage,
  state: SimState,
  tick: number,
  walking: ReadonlyArray<Person>,
): ReadonlyArray<Person> => {
  const { everyTicks } = stage.arrivals;
  if (state.entryPaused || tick % everyTicks !== 0) return [];
  // ここまでに入れるはずの人数。連れがまとまって入って超えた分は、後の刻で待つ
  const due = (tick / everyTicks) * stage.venue.entries.length;
  // 局所的な可変配列は外に漏れない
  return admitting(stage, state, tick, walking).reduce<Person[]>((arrived, cell) => {
    const entered = state.entered + arrived.length;
    if (entered < due) arrived.push(...partyAt(stage, entered, cell));
    return arrived;
  }, []);
};

/** entered 番目の来場者と、その後に続く連れ */
const partyAt = (stage: Stage, entered: number, cell: Cell): ReadonlyArray<Person> => {
  const first = stage.audience + entered;
  const { party, partySize } = profileOf(stage.seed, stage.mix, first);
  const size = Math.max(0, Math.min(party + partySize - first, stage.arrivals.total - entered));
  return Array.from({ length: size }, (_, i) => spawn(stage, first + i, cell, true));
};

/** 抽選に当たった場所で一人が転ぶ。周りが詰まっていれば事故になる */
const accidentOf = (
  stage: Stage,
  state: SimState,
  tick: number,
  people: ReadonlyArray<Person>,
  density: ReadonlyMap<Cell, number>,
  risk: ReadonlyMap<Cell, number>,
): Accident | null => {
  const struck = [...risk].filter(([cell, p]) => drawAt(stage.seed, tick, cell) < p);
  // Stryker disable next-line ConditionalExpression: 等価。抽選に当たらないとき、周りを調べる手間を省くだけ
  if (struck.length === 0) return null;
  const site = {
    grid: stage.venue.grid,
    fences: state.layout.fences,
    density,
    headings: headingsOf(stage.venue.grid, people),
    onsetDensity: stage.rules.hazard.onsetDensity,
    collapseDensity: stage.rules.hazard.collapseDensity,
  };
  return struck.reduce<Accident | null>((found, [cell]) => found ?? fallAt(site, cell), null);
};

export const step = (stage: Stage, state: SimState): SimState => {
  const atExit = leaversOf(stage, state)
    .filter((p) => !state.ailing.has(p.id))
    .slice(0, stage.rules.exitPerTick);
  const leaving = new Set(atExit.map((p) => p.id));
  const moved = walkAll(
    stage,
    state,
    state.people.filter((p) => !leaving.has(p.id)),
  );
  const tick = state.tick + 1;
  const arrived = arrivalsAt(stage, state, tick, moved);
  const crowd = [...moved, ...arrived];
  const after = densityOf(crowd);
  const people = crowd.map((p) => ({
    ...p,
    condition: endure(
      p.condition,
      p.profile.age !== "adult",
      (after.get(occupiedBy(p)) ?? 0) >= stage.rules.hazard.onsetDensity,
    ),
  }));
  const conditions = conditionsAt(stage.weather, tick);
  const footprint = footprintOf(conditions);
  // 事故は人数ではなく混み方で起こる。傘を差すと同じ人数でも混む
  const crowding = new Map([...after].map(([cell, count]) => [cell, crowdingOf(count, footprint)]));
  const danger = dangerOf(state.danger, crowding, stage.rules.hazard.onsetDensity);
  const risk = risksOf(stage, state.layout, people, crowding, danger, slipOf(conditions.surface), tick);
  const crowded = people.filter((p) => (after.get(occupiedBy(p)) ?? 0) > stage.rules.comfortDensity).length;
  return {
    ...state,
    tick,
    people,
    entered: state.entered + arrived.length,
    daylightEntered: state.daylightEntered + (tick < stage.visibility.duskTick ? arrived.length : 0),
    left: state.left + leaving.size,
    danger,
    risk,
    accident: accidentOf(stage, state, tick, people, crowding, risk),
    ailing: ailingAfter(stage, tick, people, state.ailing),
    personTicks: state.personTicks + people.length,
    crowdedTicks: state.crowdedTicks + crowded,
  };
};

/** これから入口に現れる人数 */
export const pendingOf = (stage: Stage, state: SimState): number =>
  state.entryPaused || stage.venue.entries.length === 0 ? 0 : Math.max(0, stage.arrivals.total - state.entered);

export const outcomeOf = (stage: Stage, state: SimState): Outcome => {
  if (state.accident !== null) return "accident";
  return state.people.length === 0 && pendingOf(stage, state) === 0 ? "clear" : "ongoing";
};
