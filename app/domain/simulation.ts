import { Option } from "effect";
import { type Cell, distanceBetween, type Grid, neighbors, xOf, yOf } from "./grid";
import { drawAt, hazardOf, pressureOf, type Velocity } from "./hazard";
import { type CanStep, distanceField, type Field, nextStep, UNREACHABLE } from "./navigation";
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
  /** 事故が起こりうる密度が続いている刻数 (続いているセルだけ) */
  readonly danger: ReadonlyMap<Cell, number>;
  /** この刻の事故の確率 (0 でないセルだけ) */
  readonly risk: ReadonlyMap<Cell, number>;
  /** 事故が起きたセル */
  readonly accident: Cell | null;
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
    risk: new Map(),
    accident: null,
    personTicks: 0,
    crowdedTicks: 0,
    routes: routesFor(stage, layout, new Set()),
  };
};

/** その人が場所を占めているセル。踏み出した時点で移ったとみなす */
export const occupiedBy = (person: Person): Cell => person.toward ?? person.at;

export const densityOf = (people: ReadonlyArray<Person>): ReadonlyMap<Cell, number> =>
  people.reduce(
    (density, p) => density.set(occupiedBy(p), (density.get(occupiedBy(p)) ?? 0) + 1),
    new Map<Cell, number>(),
  );

/** 一人なら pace のまま、jamDensity で 1 割まで落ちる */
export const speedAt = (rules: Rules, pace: number, density: number): number => {
  const others = Math.max(0, density - 1);
  const room = Math.max(0, rules.jamDensity - others);
  return Math.max(Math.ceil(pace / 10), Math.floor((pace * room) / rules.jamDensity));
};

const isGuarded = (stage: Stage, layout: Layout, cell: Cell): boolean =>
  layout.guards.some((guard) => distanceBetween(stage.venue.grid, guard, cell) <= stage.rules.guardRadius);

export const capacityAt = (stage: Stage, state: SimState, cell: Cell): number =>
  isGuarded(stage, state.layout, cell) ? stage.rules.orderlyCapacity : stage.rules.capacity;

/** 観覧中に混みすぎたら、空いている隣の観覧場所へ移る */
const roomierViewing = (
  stage: Stage,
  state: SimState,
  taken: ReadonlyMap<Cell, number>,
  at: Cell,
): Cell | null => {
  const here = taken.get(at) ?? 0;
  if (here <= stage.rules.comfortDensity) return null;
  const candidates = neighbors(stage.venue.grid, at).filter(
    (n) => state.routes.toViewing[n] === 0 && state.routes.canStep(at, n),
  );
  return emptiest(candidates.filter((n) => (taken.get(n) ?? 0) < here - 1), taken);
};

const emptiest = (cells: ReadonlyArray<Cell>, taken: ReadonlyMap<Cell, number>): Cell | null =>
  [...cells].sort((a, b) => (taken.get(a) ?? 0) - (taken.get(b) ?? 0))[0] ?? null;

/** 目的地へ近づく隣を選ぶ。混んでいれば同じ近さの空いた隣へ寄る */
const towardGoal = (
  stage: Stage,
  state: SimState,
  taken: ReadonlyMap<Cell, number>,
  field: Field,
  person: Person,
): Cell | null => {
  const { grid } = stage.venue;
  const ahead = Option.getOrNull(nextStep(grid, state.routes.canStep, field, person.at, person.id));
  const here = taken.get(person.at) ?? 0;
  if (field[person.at] === UNREACHABLE) return null;
  if (ahead !== null && (taken.get(ahead) ?? 0) <= stage.rules.comfortDensity) return ahead;
  const aside = neighbors(grid, person.at).filter(
    (n) =>
      field[n] === field[person.at] &&
      state.routes.canStep(person.at, n) &&
      (taken.get(n) ?? 0) < here - 1,
  );
  return emptiest(aside, taken) ?? ahead;
};

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数 */
const choose = (
  stage: Stage,
  state: SimState,
  taken: ReadonlyMap<Cell, number>,
  person: Person,
): Cell | null => {
  const watching = state.tick < stage.fireworksEndTick;
  const field = watching ? state.routes.toViewing : state.routes.toExit;
  const toward =
    watching && field[person.at] === 0
      ? roomierViewing(stage, state, taken, person.at)
      : towardGoal(stage, state, taken, field, person);
  // Stryker disable next-line ConditionalExpression: 等価。null は定員判定を通っても null が返る
  if (toward === null) return null;
  return (taken.get(toward) ?? 0) < capacityAt(stage, state, toward) ? toward : null;
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

const advance = (rules: Rules, density: ReadonlyMap<Cell, number>, person: Walking): Person => {
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const progress = person.progress + speedAt(rules, person.pace, crowd);
  return progress >= CELL_UNITS
    ? { ...person, at: person.toward, toward: null, progress: 0 }
    : { ...person, progress };
};

const claim = (taken: Map<Cell, number>, cell: Cell, delta: number) =>
  taken.set(cell, (taken.get(cell) ?? 0) + delta);

/** 番号順に踏み出し先を予約していく。可変な予約表はこの関数の外に出ない */
const walkAll = (stage: Stage, state: SimState, people: ReadonlyArray<Person>): ReadonlyArray<Person> => {
  const density = densityOf(state.people);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  return people.map((person) => {
    if (isWalking(person)) return advance(stage.rules, density, person);
    const toward = choose(stage, state, taken, person);
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(stage.rules, density, { ...person, toward });
  });
};

const arrivalsAt = (stage: Stage, state: SimState, tick: number): ReadonlyArray<Person> => {
  const { everyTicks, total } = stage.arrivals;
  if (state.entryPaused || tick % everyTicks !== 0) return [];
  return stage.venue.entries
    .slice(0, Math.max(0, total - state.entered))
    .map((cell, i) => spawn(stage.audience + state.entered + i, cell));
};

/**
 * 出発セルの座標。同じセルを占める人は行き先が同じなので、
 * この分散は速度 (行き先 - 出発) の分散に一致する
 */
const originOf = (grid: Grid, person: Person): Velocity => [xOf(grid, person.at), yOf(grid, person.at)];

/** 事故が起こりうるセルごとの、この刻の確率 */
const risksOf = (
  stage: Stage,
  layout: Layout,
  people: ReadonlyArray<Person>,
  density: ReadonlyMap<Cell, number>,
  danger: ReadonlyMap<Cell, number>,
): ReadonlyMap<Cell, number> => {
  const { venue, rules } = stage;
  const occupants = new Map<Cell, Velocity[]>([...danger.keys()].map((cell) => [cell, []]));
  for (const p of people) occupants.get(occupiedBy(p))?.push(originOf(venue.grid, p));
  return new Map(
    [...danger].map(([cell, ticks]) => {
      const open = neighbors(venue.grid, cell).filter((n) => !venue.walls.has(n) && !layout.fences.has(n));
      const packed = open.filter((n) => danger.has(n)).length;
      return [
        cell,
        hazardOf(rules.hazard, {
          density: density.get(cell) as number,
          ticks,
          pressure: pressureOf(occupants.get(cell) as Velocity[]),
          surrounding: open.length === 0 ? 0 : packed / open.length,
          guarded: isGuarded(stage, layout, cell),
        }),
      ];
    }),
  );
};

export const step = (stage: Stage, state: SimState): SimState => {
  const atExit = state.people
    .filter((p) => p.toward === null && state.routes.toExit[p.at] === 0 && state.tick >= stage.fireworksEndTick)
    .slice(0, stage.rules.exitPerTick);
  const leaving = new Set(atExit.map((p) => p.id));
  const moved = walkAll(stage, state, state.people.filter((p) => !leaving.has(p.id)));
  const tick = state.tick + 1;
  const arrived = arrivalsAt(stage, state, tick);
  const people = [...moved, ...arrived];
  const after = densityOf(people);
  const danger = new Map(
    [...after]
      .filter(([, count]) => count >= stage.rules.hazard.onsetDensity)
      .map(([cell]) => [cell, (state.danger.get(cell) ?? 0) + 1]),
  );
  const risk = risksOf(stage, state.layout, people, after, danger);
  const struck = [...risk].find(([cell, p]) => drawAt(stage.seed, tick, cell) < p);
  const crowded = people.filter((p) => (after.get(occupiedBy(p)) ?? 0) > stage.rules.comfortDensity).length;
  return {
    ...state,
    tick,
    people,
    entered: state.entered + arrived.length,
    left: state.left + leaving.size,
    danger,
    risk,
    accident: struck?.[0] ?? null,
    personTicks: state.personTicks + people.length,
    crowdedTicks: state.crowdedTicks + crowded,
  };
};

export const outcomeOf = (stage: Stage, state: SimState): Outcome => {
  if (state.accident !== null) return "accident";
  const coming = !state.entryPaused && state.entered < stage.arrivals.total && stage.venue.entries.length > 0;
  return state.people.length === 0 && !coming ? "clear" : "ongoing";
};
