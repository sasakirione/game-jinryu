import { densityOf, occupiedBy, type Person } from "./crowd";
import { type Accident, fallAt, headingsOf } from "./fall";
import type { Cell } from "./grid";
import { drawAt } from "./hazard";
import { destinationOf } from "./journey";
import { isCrowdedAhead } from "./metering";
import { walkAll } from "./movement";
import { paceOf } from "./pedestrian";
import { dangerOf, risksOf } from "./risk";
import { type Routes, routesFor } from "./routes";
import type { Layout, Stage } from "./stage";

export interface SimState {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly entered: number;
  readonly left: number;
  readonly layout: Layout;
  readonly restricted: ReadonlySet<string>;
  readonly entryPaused: boolean;
  /** 入場停止で入れなくなった人数 */
  readonly turnedAway: number;
  /** 事故が起こりうる密度が続いている刻数 (続いているセルだけ) */
  readonly danger: ReadonlyMap<Cell, number>;
  /** この刻の事故の確率 (0 でないセルだけ) */
  readonly risk: ReadonlyMap<Cell, number>;
  /** 起きた事故。転んだだけで倒れ込まなければ null のまま */
  readonly accident: Accident | null;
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
  pace: paceOf(stage.seed, id),
  came: null,
  bound,
});

export const openVenue = (stage: Stage, layout: Layout): SimState => {
  const { viewing } = stage.venue;
  return {
    tick: 0,
    people: Array.from({ length: stage.audience }, (_, id) =>
      spawn(stage, id, viewing[id % viewing.length] as Cell, false),
    ),
    entered: 0,
    left: 0,
    layout,
    restricted: new Set(),
    entryPaused: false,
    turnedAway: 0,
    danger: new Map(),
    risk: new Map(),
    accident: null,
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
  const { everyTicks, total } = stage.arrivals;
  if (state.entryPaused || tick % everyTicks !== 0) return [];
  return admitting(stage, state, tick, walking)
    .slice(0, Math.max(0, total - state.entered))
    .map((cell, i) => spawn(stage, stage.audience + state.entered + i, cell, true));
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
  const atExit = state.people
    .filter(
      (p) => p.toward === null && state.routes.toExit[p.at] === 0 && destinationOf(stage, state.tick, p) === "exit",
    )
    .slice(0, stage.rules.exitPerTick);
  const leaving = new Set(atExit.map((p) => p.id));
  const moved = walkAll(
    stage,
    state,
    state.people.filter((p) => !leaving.has(p.id)),
  );
  const tick = state.tick + 1;
  const arrived = arrivalsAt(stage, state, tick, moved);
  const people = [...moved, ...arrived];
  const after = densityOf(people);
  const danger = dangerOf(state.danger, after, stage.rules.hazard.onsetDensity);
  const risk = risksOf(stage, state.layout, people, after, danger);
  const crowded = people.filter((p) => (after.get(occupiedBy(p)) ?? 0) > stage.rules.comfortDensity).length;
  return {
    ...state,
    tick,
    people,
    entered: state.entered + arrived.length,
    left: state.left + leaving.size,
    danger,
    risk,
    accident: accidentOf(stage, state, tick, people, after, risk),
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
