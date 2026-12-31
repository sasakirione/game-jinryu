import { Option } from "effect";
import { type Cell, distanceBetween, neighbors } from "./grid";
import { type CanStep, distanceField, type Field, nextStep } from "./navigation";
import type { Layout, Rules, Stage } from "./stage";

/** 1 セルを渡りきる歩みの量。整数で数えて再現性を保つ */
export const CELL_UNITS = 100;

export interface Person {
  readonly id: number;
  readonly at: Cell;
  /** 踏み出した先。踏み出した時点で、そのセルには入ったものとみなす */
  readonly toward: Cell | null;
  readonly progress: number;
  /** 空いた道で 1 刻に進む量 */
  readonly pace: number;
}

export interface Routes {
  readonly canStep: CanStep;
  readonly toExit: Field;
  readonly toViewing: Field;
}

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
  /** 危険な密度が続いている刻数 (続いているセルだけ) */
  readonly danger: ReadonlyMap<Cell, number>;
  /** 延べの人 × 刻と、そのうち混雑していたもの。満足度の採点に使う */
  readonly personTicks: number;
  readonly crowdedTicks: number;
  /** layout と restricted から導出した経路 */
  readonly routes: Routes;
}

export type Outcome = "ongoing" | "accident" | "clear";

export const routesFor = (stage: Stage, layout: Layout, restricted: ReadonlySet<string>): Routes => {
  const { venue } = stage;
  const closed = venue.passages.filter((p) => restricted.has(p.id));
  const canStep: CanStep = (from, to) =>
    !venue.walls.has(to) &&
    !layout.fences.has(to) &&
    closed.every((p) => p.cells.has(from) || !p.cells.has(to));
  return {
    canStep,
    toExit: distanceField(venue.grid, canStep, venue.exits),
    toViewing: distanceField(venue.grid, canStep, venue.viewing),
  };
};

const paceOf = (id: number): number => 28 + (id % 5) * 3;

const spawn = (id: number, at: Cell): Person => ({ id, at, toward: null, progress: 0, pace: paceOf(id) });

export const openVenue = (stage: Stage, layout: Layout): SimState => {
  const open = stage.venue.viewing.filter((cell) => !layout.fences.has(cell));
  return {
    tick: 0,
    people: Array.from({ length: stage.audience }, (_, id) => spawn(id, open[id % open.length] as Cell)),
    entered: 0,
    left: 0,
    layout,
    restricted: new Set(),
    entryPaused: false,
    turnedAway: 0,
    danger: new Map(),
    personTicks: 0,
    crowdedTicks: 0,
    routes: routesFor(stage, layout, new Set()),
  };
};

export const densityOf = (people: ReadonlyArray<Person>): ReadonlyMap<Cell, number> =>
  people.reduce((density, p) => density.set(p.at, (density.get(p.at) ?? 0) + 1), new Map<Cell, number>());

/** 一人なら pace のまま、jamDensity で 1 割まで落ちる */
export const speedAt = (rules: Rules, pace: number, density: number): number => {
  const others = Math.max(0, density - 1);
  const room = Math.max(0, rules.jamDensity - others);
  return Math.max(Math.ceil(pace / 10), Math.floor((pace * room) / rules.jamDensity));
};

export const thresholdAt = (stage: Stage, state: SimState, cell: Cell): number => {
  const { dangerDensity, guardBonus, guardRadius } = stage.rules;
  const guarded = state.layout.guards.some(
    (guard) => distanceBetween(stage.venue.grid, guard, cell) <= guardRadius,
  );
  return dangerDensity + (guarded ? guardBonus : 0);
};

/** 観覧中に混みすぎたら、空いている隣の観覧場所へ移る */
const roomierViewing = (
  stage: Stage,
  state: SimState,
  density: ReadonlyMap<Cell, number>,
  at: Cell,
): Cell | null => {
  const here = density.get(at) ?? 0;
  if (here <= stage.rules.comfortDensity) return null;
  const roomier = neighbors(stage.venue.grid, at)
    .filter((n) => state.routes.toViewing[n] === 0 && state.routes.canStep(at, n))
    .filter((n) => (density.get(n) ?? 0) < here - 1)
    .sort((a, b) => (density.get(a) ?? 0) - (density.get(b) ?? 0));
  return roomier[0] ?? null;
};

const walk = (
  stage: Stage,
  state: SimState,
  density: ReadonlyMap<Cell, number>,
  person: Person,
): Person => {
  const watching = state.tick < stage.fireworksEndTick;
  const field = watching ? state.routes.toViewing : state.routes.toExit;
  const settled = watching && field[person.at] === 0;
  const toward =
    person.toward ??
    (settled
      ? roomierViewing(stage, state, density, person.at)
      : Option.getOrNull(nextStep(stage.venue.grid, state.routes.canStep, field, person.at, person.id)));
  if (toward === null) return person;
  const progress = person.progress + speedAt(stage.rules, person.pace, density.get(person.at) ?? 0);
  return progress >= CELL_UNITS
    ? { ...person, at: toward, toward: null, progress: 0 }
    : { ...person, toward, progress };
};

const arrivalsAt = (stage: Stage, state: SimState, tick: number): ReadonlyArray<Person> => {
  const { everyTicks, total } = stage.arrivals;
  if (state.entryPaused || tick % everyTicks !== 0) return [];
  return stage.venue.entries
    .slice(0, Math.max(0, total - state.entered))
    .map((cell, i) => spawn(stage.audience + state.entered + i, cell));
};

export const step = (stage: Stage, state: SimState): SimState => {
  const density = densityOf(state.people);
  const atExit = state.people
    .filter((p) => p.toward === null && state.routes.toExit[p.at] === 0 && state.tick >= stage.fireworksEndTick)
    .slice(0, stage.rules.exitPerTick);
  const leaving = new Set(atExit.map((p) => p.id));
  const moved = state.people.filter((p) => !leaving.has(p.id)).map((p) => walk(stage, state, density, p));
  const tick = state.tick + 1;
  const arrived = arrivalsAt(stage, state, tick);
  const people = [...moved, ...arrived];
  const after = densityOf(people);
  const danger = new Map(
    [...after]
      .filter(([cell, count]) => count >= thresholdAt(stage, state, cell))
      .map(([cell]) => [cell, (state.danger.get(cell) ?? 0) + 1]),
  );
  const crowded = people.filter((p) => (after.get(p.at) ?? 0) > stage.rules.comfortDensity).length;
  return {
    ...state,
    tick,
    people,
    entered: state.entered + arrived.length,
    left: state.left + leaving.size,
    danger,
    personTicks: state.personTicks + people.length,
    crowdedTicks: state.crowdedTicks + crowded,
  };
};

export const outcomeOf = (stage: Stage, state: SimState): Outcome => {
  if ([...state.danger.values()].some((ticks) => ticks >= stage.rules.accidentTicks)) return "accident";
  const coming = !state.entryPaused && state.entered < stage.arrivals.total && stage.venue.entries.length > 0;
  return state.people.length === 0 && !coming ? "clear" : "ongoing";
};
