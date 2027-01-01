import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { type Cell, neighbors } from "./grid";
import { destinationOf, settle } from "./journey";
import { memoByRef } from "./memo";
import type { Field } from "./navigation";
import { speedAt } from "./pedestrian";
import type { Routes } from "./routes";
import { sightOf } from "./sight";
import type { Layout, Stage } from "./stage";
import { chooseStep } from "./steering";
import { capacityAt } from "./supervision";
import { denseCells, isDark, paceIn, seesThrough, sightRange } from "./visibility";
import { betterViewFrom, isFork, isLocal, isWatching, leaningOf, wanderingOf } from "./wayfinding";

/** 歩みを決めるのに要る状況 */
export interface Walkable {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly layout: Layout;
  readonly routes: Routes;
  /** 日が暮れる前に入口から来た人数 */
  readonly daylightEntered: number;
}

const sightFor = memoByRef((stage: Stage) => sightOf(stage.venue.grid, stage.venue.walls, stage.rules.sightRadius));

/** 観覧中に混みすぎたら、空いている隣の観覧場所へ移る */
const roomierViewing = (stage: Stage, state: Walkable, taken: ReadonlyMap<Cell, number>, at: Cell): Cell | null => {
  const here = taken.get(at) ?? 0;
  if (here <= stage.rules.comfortDensity) return null;
  const candidates = neighbors(stage.venue.grid, at).filter(
    (n) => state.routes.toViewing[n] === 0 && state.routes.canStep(at, n),
  );
  const roomier = candidates.filter((n) => (taken.get(n) ?? 0) < Math.min(here - 1, capacityAt(stage, state, n)));
  return emptiest(roomier, taken);
};

const emptiest = (cells: ReadonlyArray<Cell>, taken: ReadonlyMap<Cell, number>): Cell | null =>
  [...cells].sort((a, b) => (taken.get(a) ?? 0) - (taken.get(b) ?? 0))[0] ?? null;

/** そこから見えるかどうか */
type Sight = (to: Cell) => boolean;
/** 立っている場所ごとの見え方 */
type Eyes = (from: Cell) => Sight;

/** 建物に加え、暗さと煙で距離が縮み、人垣の向こうは見えない */
const eyesOf = (stage: Stage, state: Walkable, density: ReadonlyMap<Cell, number>): Eyes => {
  const { grid } = stage.venue;
  const walls = sightFor(stage);
  const dense = denseCells(density, stage.visibility.blockingCrowd);
  return (from) => {
    // 明るさと煙は立っている場所で決まるので、見る先ごとには調べ直さない
    const range = sightRange(stage, state.layout, state.tick, from);
    // Stryker disable next-line ConditionalExpression,LogicalOperator: 等価。調べ直しを省くだけ
    const unhindered = dense.size === 0 && range === stage.rules.sightRadius;
    return (to) => walls(from, to) && (unhindered || seesThrough(grid, dense, from, to, range));
  };
};

/** 見える混雑を避けながら目的地へ向かう */
const towardGoal = (
  stage: Stage,
  state: Walkable,
  sees: Sight,
  taken: ReadonlyMap<Cell, number>,
  field: Field,
  person: Person,
): Cell | null =>
  chooseStep(
    {
      grid: stage.venue.grid,
      canStep: state.routes.canStep,
      field,
      sees,
      crowd: (cell) => (taken.get(cell) ?? 0) - (cell === person.at ? 1 : 0),
      full: (cell) => (taken.get(cell) ?? 0) >= capacityAt(stage, state, cell),
      horizon: stage.rules.sightRadius,
      preference: person.id,
      came: person.came,
    },
    person.at,
  );

/** 明るいうちに来て、暗い分かれ道に立ち、案内する警備員も見えない、土地勘の無い人 */
const isLost = (stage: Stage, state: Walkable, eyes: Eyes, field: Field, { id, at }: Person): boolean =>
  id < stage.audience + state.daylightEntered &&
  !isLocal(stage, id) &&
  isDark(stage, state.layout, state.tick, at) &&
  isFork(stage.venue.grid, state.routes.canStep, field, at) &&
  !state.layout.guards.some(eyes(at));

/** 目的地へ向かう一歩がどれも人垣で、その先が見えない */
const isBlind = (stage: Stage, state: Walkable, density: ReadonlyMap<Cell, number>, field: Field, at: Cell) => {
  const forward = neighbors(stage.venue.grid, at).filter(
    (n) => state.routes.canStep(at, n) && (field[n] as number) < (field[at] as number),
  );
  return forward.length > 0 && forward.every((n) => (density.get(n) ?? 0) >= stage.visibility.blockingCrowd);
};

/** 自分で道を選べないときは周りの流れに乗る */
const walk = (
  stage: Stage,
  state: Walkable,
  eyes: Eyes,
  density: ReadonlyMap<Cell, number>,
  taken: ReadonlyMap<Cell, number>,
  field: Field,
  person: Person,
): Cell | null => {
  const lost = isLost(stage, state, eyes, field, person);
  const wandering = lost ? wanderingOf(stage, state.tick, person.id) : "decide";
  if (wandering === "hesitate") return null;
  if (wandering === "follow" || isBlind(stage, state, density, field, person.at)) {
    const led = leaningOf(stage.venue.grid, state.people, person.at);
    const open =
      led !== null && state.routes.canStep(person.at, led) && (taken.get(led) ?? 0) < capacityAt(stage, state, led);
    if (open) return led;
  }
  return towardGoal(stage, state, eyes(person.at), taken, field, person);
};

/** 観覧中は、混みすぎか見えにくければ移る */
const watchFrom = (stage: Stage, state: Walkable, taken: ReadonlyMap<Cell, number>, at: Cell): Cell | null =>
  roomierViewing(stage, state, taken, at) ??
  betterViewFrom(
    stage,
    taken,
    (n) =>
      state.routes.toViewing[n] === 0 &&
      state.routes.canStep(at, n) &&
      (taken.get(n) ?? 0) < capacityAt(stage, state, n),
    at,
  );

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数、density は刻の初めの人数 */
const choose = (
  stage: Stage,
  state: Walkable,
  eyes: Eyes,
  density: ReadonlyMap<Cell, number>,
  taken: ReadonlyMap<Cell, number>,
  person: Person,
): Cell | null => {
  if (isWatching(stage, state.layout, state.tick, person)) return null;
  const heading = destinationOf(stage, state.tick, person);
  const field = heading === "viewing" ? state.routes.toViewing : state.routes.toExit;
  return heading === "viewing" && field[person.at] === 0
    ? watchFrom(stage, state, taken, person.at)
    : walk(stage, state, eyes, density, taken, field, person);
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

const advance = (stage: Stage, state: Walkable, density: ReadonlyMap<Cell, number>, person: Walking): Person => {
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const pace = paceIn(stage, state.layout, state.tick, person.at, person.pace);
  const progress = person.progress + speedAt(pace, crowd);
  return progress >= CELL_UNITS
    ? { ...person, at: person.toward, toward: null, progress: 0, came: person.at }
    : { ...person, progress };
};

const claim = (taken: Map<Cell, number>, cell: Cell, delta: number) => taken.set(cell, (taken.get(cell) ?? 0) + delta);

/**
 * 番号順に踏み出し先を予約していく。可変な予約表はこの関数の外に出ない。
 * state.people は刻の初めの全員で、people はそのうち歩く人
 */
export const walkAll = (stage: Stage, state: Walkable, people: ReadonlyArray<Person>): ReadonlyArray<Person> => {
  const density = densityOf(state.people);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  const eyes = eyesOf(stage, state, density);
  return people.map((walker) => {
    if (isWalking(walker)) return advance(stage, state, density, walker);
    const arrived = state.routes.toViewing[walker.at] === 0;
    const person = settle(walker, arrived, state.tick >= stage.dismissalTick);
    const toward = choose(stage, state, eyes, density, taken, person);
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(stage, state, density, { ...person, toward });
  });
};
