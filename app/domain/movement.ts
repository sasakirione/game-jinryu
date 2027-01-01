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
import { paceFactor, strideOn } from "./terrain";

/** 歩みを決めるのに要る状況 */
export interface Walkable {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly layout: Layout;
  readonly routes: Routes;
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

/** 見える混雑を避けながら目的地へ向かう */
const towardGoal = (
  stage: Stage,
  state: Walkable,
  taken: ReadonlyMap<Cell, number>,
  field: Field,
  person: Person,
): Cell | null => {
  const { grid } = stage.venue;
  const sees = sightFor(stage);
  return chooseStep(
    {
      grid,
      canStep: state.routes.canStep,
      field,
      sees: (cell) => sees(person.at, cell),
      crowd: (cell) => (taken.get(cell) ?? 0) - (cell === person.at ? 1 : 0),
      full: (cell) => (taken.get(cell) ?? 0) >= capacityAt(stage, state, cell),
      horizon: stage.rules.sightRadius,
      preference: person.id,
      came: person.came,
    },
    person.at,
  );
};

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数 */
const choose = (stage: Stage, state: Walkable, taken: ReadonlyMap<Cell, number>, person: Person): Cell | null => {
  const heading = destinationOf(stage, state.tick, person);
  const field = heading === "viewing" ? state.routes.toViewing : state.routes.toExit;
  return heading === "viewing" && field[person.at] === 0
    ? roomierViewing(stage, state, taken, person.at)
    : towardGoal(stage, state, taken, field, person);
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

/** この一歩の、地形による速さの比 */
const slopeOf = ({ venue }: Stage, person: Walking): number =>
  paceFactor(venue.grid, venue.terrain, person.at, person.toward);

const advance = (stage: Stage, density: ReadonlyMap<Cell, number>, person: Walking): Person => {
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const factor = slopeOf(stage, person);
  const progress = person.progress + strideOn(speedAt(person.pace, crowd), factor);
  if (progress < CELL_UNITS) return { ...person, progress };
  // 傾斜では端数を残す。残さないと切り上げの刻数に丸まって、地形の差が消える
  const rest = factor === 1 ? 0 : progress - CELL_UNITS;
  return { ...person, at: person.toward, toward: null, progress: rest, came: person.at };
};

/** 残った端数は傾斜の上でだけ使う */
const setOut = (stage: Stage, person: Walking): Walking =>
  slopeOf(stage, person) === 1 ? { ...person, progress: 0 } : person;

const claim = (taken: Map<Cell, number>, cell: Cell, delta: number) => taken.set(cell, (taken.get(cell) ?? 0) + delta);

/**
 * 番号順に踏み出し先を予約していく。可変な予約表はこの関数の外に出ない。
 * state.people は刻の初めの全員で、people はそのうち歩く人
 */
export const walkAll = (stage: Stage, state: Walkable, people: ReadonlyArray<Person>): ReadonlyArray<Person> => {
  const density = densityOf(state.people);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  return people.map((walker) => {
    if (isWalking(walker)) return advance(stage, density, walker);
    const arrived = state.routes.toViewing[walker.at] === 0;
    const person = settle(walker, arrived, state.tick >= stage.dismissalTick);
    const toward = choose(stage, state, taken, person);
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(stage, density, setOut(stage, { ...person, toward }));
  });
};
