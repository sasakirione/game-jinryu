import { pushesThrough, startsBreaching } from "./breach";
import { stepAway, yieldDelay } from "./clearing";
import { isUnwell } from "./condition";
import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { type Cell, distanceBetween, neighbors } from "./grid";
import { type Destination, destinationOf, settle } from "./journey";
import { memoByRef } from "./memo";
import { type Field, UNREACHABLE } from "./navigation";
import { partiesOf, waitsForParty } from "./party";
import { speedAt } from "./pedestrian";
import type { Routes, Way } from "./routes";
import { sightOf } from "./sight";
import type { Layout, Stage } from "./stage";
import { chooseStep } from "./steering";
import { capacityAt, isGuarded } from "./supervision";
import { type Flows, flowsOf, followStep, preferredPassage } from "./wayfinding";

/** 歩みを決めるのに要る状況 */
export interface Walkable {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly layout: Layout;
  readonly routes: Routes;
  /** 警備員が案内している通路 */
  readonly guiding: string | null;
  /** 場所を空ける誘導を始めた刻 */
  readonly clearing: number | null;
}

/** 刻の初めの全員から読み取れること */
interface Scene {
  readonly density: ReadonlyMap<Cell, number>;
  readonly parties: ReadonlyMap<number, ReadonlyArray<Person>>;
  readonly flows: Flows;
  readonly fallen: ReadonlyArray<Cell>;
  readonly breachers: ReadonlyArray<Cell>;
}

const sceneOf = (stage: Stage, { people }: Walkable): Scene => ({
  density: densityOf(people),
  parties: partiesOf(people),
  flows: flowsOf(stage.venue.grid, people),
  fallen: people.filter((p) => p.condition.down > 0).map(occupiedBy),
  breachers: people.filter((p) => p.condition.breaching).map(occupiedBy),
});

const sightFor = memoByRef((stage: Stage) => sightOf(stage.venue.grid, stage.venue.walls, stage.rules.sightRadius));

const fieldOf = (way: Way, heading: Destination): Field => (heading === "viewing" ? way.toViewing : way.toExit);

const isShowing = (stage: Stage, state: Walkable): boolean => state.tick < stage.dismissalTick;

/** 誘導が始まっていて、その人が場所を譲る気になった */
const yields = (stage: Stage, state: Walkable, person: Person): boolean =>
  state.clearing !== null &&
  state.tick - state.clearing >= yieldDelay(person.profile.reluctance, isShowing(stage, state)) &&
  isGuarded(stage, state.layout, person.at);

/** 歩き出す前に気づくこと。通った道を覚え、案内を見て、規制を越えるかを決める */
const perceive = (stage: Stage, state: Walkable, scene: Scene, person: Person): Person => {
  const { routes, layout, guiding } = state;
  const { condition, profile, at } = person;
  const passage = person.bound ? stage.venue.passages.find((p) => p.cells.has(at)) : undefined;
  const seesGuide = profile.obedient && layout.guards.some((g) => sightFor(stage)(at, g));
  const heading = destinationOf(stage, state.tick, person);
  const tempted = startsBreaching(
    stage.venue.grid,
    {
      heldUp: heldUp(routes, heading, at),
      guarded: isGuarded(stage, layout, at),
      crowded: (scene.density.get(at) ?? 0) > stage.rules.comfortDensity,
      breachers: scene.breachers,
    },
    person,
    at,
  );
  return {
    ...person,
    condition: {
      ...condition,
      habit: passage?.id ?? condition.habit,
      guided: (seesGuide ? guiding : null) ?? condition.guided,
      breaching: condition.breaching || tempted,
    },
  };
};

/** 規制が無ければもっと近いのに、その手前にいる */
const heldUp = (routes: Routes, heading: Destination, at: Cell): boolean =>
  routes.nearClosed.has(at) && (fieldOf(routes.open, heading)[at] as number) < (fieldOf(routes, heading)[at] as number);

/** 混みきってから規制されたときに、押し通ることにする人 */
export const pushThrough = (stage: Stage, state: Walkable): ReadonlyArray<Person> => {
  const density = densityOf(state.people);
  return state.people.map((person) => {
    const cell = occupiedBy(person);
    const pushes = pushesThrough(
      {
        heldUp: heldUp(state.routes, destinationOf(stage, state.tick, person), cell),
        guarded: isGuarded(stage, state.layout, cell),
        crowded: (density.get(cell) ?? 0) > stage.rules.comfortDensity,
      },
      person,
    );
    return pushes ? { ...person, condition: { ...person.condition, breaching: true } } : person;
  });
};

/** この人が今使う道。規制を越える人、こだわりの通路がある人、その他の順 */
const wayFor = (stage: Stage, state: Walkable, person: Person, heading: Destination): Way => {
  const { routes, layout } = state;
  const guarded = (cell: Cell) => isGuarded(stage, layout, cell);
  if (person.condition.breaching && (routes.closed.has(person.at) || !guarded(person.at))) {
    const { canStep, ...fields } = routes.open;
    return {
      ...fields,
      canStep: (from, to) => canStep(from, to) && (routes.closed.has(from) || !routes.closed.has(to) || !guarded(to)),
    };
  }
  const passage = preferredPassage(stage.venue.passages, person, heading === "exit");
  // Stryker disable next-line ConditionalExpression: 等価。null という通路は無いので、引いても同じ
  const via = passage === null ? undefined : routes.via.get(passage);
  // こだわりの道が使えなければ、ふつうの道
  return via !== undefined && fieldOf(via, heading)[person.at] !== UNREACHABLE ? via : routes;
};

/** 誘導中の観覧場所には入らない。空けた人は、その周りにも戻らない */
const keptOut =
  (stage: Stage, state: Walkable, person: Person) =>
  (cell: Cell): boolean => {
    const inZone = (c: Cell) => isGuarded(stage, state.layout, c);
    return (
      state.clearing !== null &&
      !inZone(person.at) &&
      inZone(cell) &&
      (person.condition.cleared || stage.venue.viewing.includes(cell))
    );
  };

/** 観覧中に混みすぎたら、空いている隣の観覧場所へ移る */
const roomierViewing = (
  stage: Stage,
  state: Walkable,
  way: Way,
  taken: ReadonlyMap<Cell, number>,
  person: Person,
): Cell | null => {
  const { at } = person;
  const barred = keptOut(stage, state, person);
  const here = taken.get(at) ?? 0;
  if (here <= stage.rules.comfortDensity) return null;
  const candidates = neighbors(stage.venue.grid, at).filter(
    (n) => way.toViewing[n] === 0 && way.canStep(at, n) && !barred(n),
  );
  const roomier = candidates.filter((n) => (taken.get(n) ?? 0) < Math.min(here - 1, capacityAt(stage, state, n)));
  return emptiest(roomier, taken);
};

const emptiest = (cells: ReadonlyArray<Cell>, taken: ReadonlyMap<Cell, number>): Cell | null =>
  [...cells].sort((a, b) => (taken.get(a) ?? 0) - (taken.get(b) ?? 0))[0] ?? null;

/** 見える混雑を避けながら目的地へ向かう。土地勘のない人は人の流れにも引かれる */
const towardGoal = (
  stage: Stage,
  state: Walkable,
  scene: Scene,
  taken: ReadonlyMap<Cell, number>,
  way: Way,
  heading: Destination,
  person: Person,
): Cell | null => {
  const { grid } = stage.venue;
  const sight = sightFor(stage);
  const sees = (cell: Cell) => sight(person.at, cell);
  const mild = (scene.density.get(person.at) ?? 0) < stage.rules.hazard.onsetDensity;
  const barred = keptOut(stage, state, person);
  // 転んだ人のマスは、混みきっていなければ避けて通る
  const full = (cell: Cell) =>
    (taken.get(cell) ?? 0) >= capacityAt(stage, state, cell) || (mild && scene.fallen.includes(cell)) || barred(cell);
  const { canStep } = way;
  const followed =
    person.profile.local || person.condition.guided !== null
      ? null
      : followStep({ grid, canStep, field: fieldOf(state.routes, heading), flows: scene.flows, sees, full }, person.at);
  if (followed !== null) return followed;
  return chooseStep(
    {
      grid,
      canStep,
      field: fieldOf(way, heading),
      sees,
      crowd: (cell) => (taken.get(cell) ?? 0) - (cell === person.at ? 1 : 0),
      full,
      horizon: stage.rules.sightRadius,
      preference: person.id,
      came: person.came,
    },
    person.at,
  );
};

/** 遅れた連れを待っている */
const isWaiting = (stage: Stage, state: Walkable, parties: Scene["parties"], person: Person): boolean => {
  const mates = parties.get(person.profile.party);
  if (mates === undefined) return false;
  const heading = destinationOf(stage, state.tick, person);
  const sight = sightFor(stage);
  return waitsForParty(
    { field: fieldOf(state.routes, heading), sees: (cell) => sight(person.at, cell), goingHome: heading === "exit" },
    person,
    // 自分が混じっていても、自分より遅れてはいないので影響しない
    mates,
  );
};

/** 転んだ人がそばにいて、手を貸す余裕がある */
const isHelping = (stage: Stage, scene: Scene, { profile, at }: Person): boolean =>
  profile.helper &&
  (scene.density.get(at) ?? 0) < stage.rules.hazard.onsetDensity &&
  scene.fallen.some((cell) => distanceBetween(stage.venue.grid, at, cell) <= 1);

/** 花火がよく見える通り道で見上げている (AKASHI) */
const isWatching = (stage: Stage, state: Walkable, person: Person): boolean =>
  person.profile.watcher &&
  isShowing(stage, state) &&
  stage.venue.lookouts.has(person.at) &&
  !yields(stage, state, person);

interface Move {
  readonly person: Person;
  readonly toward: Cell | null;
}

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数 */
const decide = (
  stage: Stage,
  state: Walkable,
  scene: Scene,
  taken: ReadonlyMap<Cell, number>,
  person: Person,
): Move => {
  const stay = { person, toward: null };
  if (person.condition.down > 0 || isHelping(stage, scene, person)) return stay;
  const heading = destinationOf(stage, state.tick, person);
  const way = wayFor(stage, state, person, heading);
  const spectating = heading === "viewing" && (person.condition.cleared || way.toViewing[person.at] === 0);
  if (spectating && yields(stage, state, person)) {
    const toward = stepAway(
      {
        grid: stage.venue.grid,
        canStep: way.canStep,
        guards: state.layout.guards,
        full: (cell) => (taken.get(cell) ?? 0) >= capacityAt(stage, state, cell),
        toExit: way.toExit,
      },
      person.at,
    );
    return { person: { ...person, condition: { ...person.condition, cleared: true } }, toward };
  }
  if (isWaiting(stage, state, scene.parties, person)) {
    const waited = person.condition.waited + 1;
    return { person: { ...person, condition: { ...person.condition, waited } }, toward: null };
  }
  if (isWatching(stage, state, person)) return stay;
  const toward =
    heading === "viewing" && way.toViewing[person.at] === 0
      ? roomierViewing(stage, state, way, taken, person)
      : towardGoal(stage, state, scene, taken, way, heading, person);
  return { person, toward };
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

const advance = (density: ReadonlyMap<Cell, number>, person: Walking): Person => {
  if (person.condition.down > 0) return person;
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const speed = speedAt(person.pace, crowd);
  const progress = person.progress + (isUnwell(person.condition) ? Math.ceil(speed / 2) : speed);
  return progress >= CELL_UNITS
    ? { ...person, at: person.toward, toward: null, progress: 0, came: person.at }
    : { ...person, progress };
};

const claim = (taken: Map<Cell, number>, cell: Cell, delta: number) => taken.set(cell, (taken.get(cell) ?? 0) + delta);

/** 出口に着いていて、転んでも連れを待ってもいない人 */
export const leaversOf = (stage: Stage, state: Walkable): ReadonlyArray<Person> => {
  const parties = partiesOf(state.people);
  return state.people.filter(
    (p) =>
      p.toward === null &&
      state.routes.toExit[p.at] === 0 &&
      destinationOf(stage, state.tick, p) === "exit" &&
      p.condition.down === 0 &&
      !isWaiting(stage, state, parties, p),
  );
};

/**
 * 番号順に踏み出し先を予約していく。可変な予約表はこの関数の外に出ない。
 * state.people は刻の初めの全員で、people はそのうち歩く人
 */
export const walkAll = (stage: Stage, state: Walkable, people: ReadonlyArray<Person>): ReadonlyArray<Person> => {
  const scene = sceneOf(stage, state);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  return people.map((walker) => {
    if (isWalking(walker))
      return advance(scene.density, { ...perceive(stage, state, scene, walker), toward: walker.toward });
    const arrived = state.routes.toViewing[walker.at] === 0;
    const settled = settle(walker, arrived, state.tick >= stage.dismissalTick);
    const { person, toward } = decide(stage, state, scene, taken, perceive(stage, state, scene, settled));
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(scene.density, { ...person, toward });
  });
};
