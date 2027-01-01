import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { type Cell, neighbors } from "./grid";
import { pressureOf } from "./hazard";
import { destinationOf, settle } from "./journey";
import { memoByRef } from "./memo";
import { type Field, UNREACHABLE } from "./navigation";
import { speedAt } from "./pedestrian";
import { halted, type Phase, phaseOf, velocitiesByCell } from "./phase";
import type { Routes } from "./routes";
import { sightOf } from "./sight";
import type { Layout, Stage } from "./stage";
import { chooseStep } from "./steering";
import { capacityAt, isGuarded } from "./supervision";
import { limitInto, shoveOf } from "./surge";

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

/** from にいる人が to に踏み込める人数の上限 */
const roomFor = (stage: Stage, { layout }: Walkable, taken: ReadonlyMap<Cell, number>, from: Cell, to: Cell): number =>
  limitInto(stage.rules, taken.get(from) ?? 0, isGuarded(stage, layout, to));

/** 刻の初めの混み方から決まる、各セルの相 */
const phasesOf = (stage: Stage, people: ReadonlyArray<Person>): ReadonlyMap<Cell, Phase> => {
  const thresholds = { onsetDensity: stage.rules.hazard.onsetDensity, turbulence: stage.rules.surge.turbulence };
  return new Map(
    [...velocitiesByCell(stage.venue.grid, people)].map(([cell, velocities]) => [
      cell,
      phaseOf(thresholds, velocities.length, pressureOf(velocities)),
    ]),
  );
};

/** 乱流の中で立っている人が、目的地と関係なく押し流される先 */
const shoved = (
  stage: Stage,
  state: Walkable,
  taken: ReadonlyMap<Cell, number>,
  field: Field,
  { id, at }: Person,
): Cell | null => {
  const options = neighbors(stage.venue.grid, at).filter(
    (n) =>
      state.routes.canStep(at, n) &&
      field[n] !== UNREACHABLE &&
      (taken.get(n) ?? 0) < roomFor(stage, state, taken, at, n),
  );
  return shoveOf({ seed: stage.seed, tick: state.tick, id, chance: stage.rules.surge.shoveChance }, options);
};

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
      full: (cell) => (taken.get(cell) ?? 0) >= roomFor(stage, state, taken, person.at, cell),
      horizon: stage.rules.sightRadius,
      preference: person.id,
      came: person.came,
    },
    person.at,
  );
};

/** この刻の行き先と、そこまでの歩数 */
const headingOf = (stage: Stage, state: Walkable, person: Person) => {
  const destination = destinationOf(stage, state.tick, person);
  const field = destination === "viewing" ? state.routes.toViewing : state.routes.toExit;
  return { field, watching: destination === "viewing" && field[person.at] === 0 };
};

type Aim = ReturnType<typeof headingOf>;

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数 */
const choose = (
  stage: Stage,
  state: Walkable,
  taken: ReadonlyMap<Cell, number>,
  { field, watching }: Aim,
  phase: Phase | undefined,
  person: Person,
): Cell | null => {
  const pushed = phase === "turbulent" ? shoved(stage, state, taken, field, person) : null;
  if (pushed !== null) return pushed;
  return watching ? roomierViewing(stage, state, taken, person.at) : towardGoal(stage, state, taken, field, person);
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

const advance = (density: ReadonlyMap<Cell, number>, person: Walking): Person => {
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const progress = person.progress + speedAt(person.pace, crowd);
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
  const phases = phasesOf(stage, state.people);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  return people.map((walker) => {
    const arrived = walker.toward === null && state.routes.toViewing[walker.at] === 0;
    const person = arrived ? settle(walker, arrived, state.tick >= stage.dismissalTick) : walker;
    const aim = headingOf(stage, state, person);
    const phase = phases.get(occupiedBy(person));
    // 波の止まる番では、誰も足を進められない。観覧中の人は列ではないので除く
    if (
      phase === "wave" &&
      !aim.watching &&
      halted(stage.rules.surge.wave, state.tick, aim.field[person.at] as number)
    ) {
      return person;
    }
    if (isWalking(person)) return advance(density, person);
    const toward = choose(stage, state, taken, aim, phase, person);
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(density, { ...person, toward });
  });
};
