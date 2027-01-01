import type { Ailing } from "./ailment";
import { pushesThrough, startsBreaching } from "./breach";
import { stepAway, yieldDelay } from "./clearing";
import { isUnwell } from "./condition";
import { CELL_UNITS, densityOf, occupiedBy, type Person } from "./crowd";
import { betterViewFrom, isFork, isWatching, leaningOf, wanderingOf } from "./gaze";
import { type Cell, distanceBetween, neighbors } from "./grid";
import { type Destination, headingOf, settle } from "./journey";
import { memoByRef } from "./memo";
import { type Field, UNREACHABLE } from "./navigation";
import { partiesOf, waitsForParty } from "./party";
import { speedAt } from "./pedestrian";
import { halted, type Phase, phasesBy } from "./phase";
import type { Routes, Way } from "./routes";
import { sightOf } from "./sight";
import { type Layout, type Stage, thresholdsOf } from "./stage";
import { chooseStep } from "./steering";
import { isGuarded } from "./supervision";
import { limitInto, shoveOf } from "./surge";
import { paceFactor, strideOn } from "./terrain";
import { denseCells, isDark, paceIn, seesThrough, sightRange } from "./visibility";
import { type Flows, flowsOf, followStep, preferredPassage } from "./wayfinding";
import {
  type Conditions,
  conditionsAt,
  crowdingOf,
  footingOf,
  footprintOf,
  grips,
  roomFor,
  sightRadiusIn,
} from "./weather";

/** 歩みを決めるのに要る状況 */
export interface Walkable {
  readonly tick: number;
  readonly people: ReadonlyArray<Person>;
  readonly layout: Layout;
  readonly routes: Routes;
  readonly ailing: Ailing;
  /** 日が暮れる前に入口から来た人数 */
  readonly daylightEntered: number;
  /** 警備員が案内している通路 */
  readonly guiding: string | null;
  /** 場所を空ける誘導を始めた刻 */
  readonly clearing: number | null;
}

/** その刻の足元と傘の具合 */
interface Going {
  readonly tick: number;
  readonly footing: number;
  readonly footprint: number;
  /** 見通せる距離 (セル) */
  readonly sightRadius: number;
}

const goingOf = (stage: Stage, tick: number, conditions: Conditions): Going => ({
  tick,
  footing: footingOf(conditions.surface),
  footprint: footprintOf(conditions),
  sightRadius: sightRadiusIn(stage.rules.sightRadius, conditions),
});

/** from にいる人が to に踏み込める人数の上限。苦しい人は押し込み、傘は場所を取る */
const roomAt = (
  stage: Stage,
  { layout }: Walkable,
  going: Going,
  taken: ReadonlyMap<Cell, number>,
  from: Cell,
  to: Cell,
): number => roomFor(limitInto(stage.rules, taken.get(from) ?? 0, isGuarded(stage, layout, to)), going.footprint);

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

/** そこから見えるかどうか */
type Sight = (to: Cell) => boolean;
/** 立っている場所ごとの見え方 */
type Eyes = (from: Cell) => Sight;

/** 建物に加え、傘と暗さと煙で距離が縮み、人垣の向こうは見えない */
const eyesOf = (stage: Stage, state: Walkable, going: Going, density: ReadonlyMap<Cell, number>): Eyes => {
  const { grid } = stage.venue;
  const walls = sightFor(stage);
  const dense = denseCells(density, stage.visibility.blockingCrowd);
  return (from) => {
    // 明るさと煙は立っている場所で決まるので、見る先ごとには調べ直さない
    const range = Math.min(going.sightRadius, sightRange(stage, state.layout, state.tick, from));
    // Stryker disable next-line ConditionalExpression,LogicalOperator: 等価。調べ直しを省くだけ
    const unhindered = dense.size === 0 && range === stage.rules.sightRadius;
    return (to) => walls(from, to) && (unhindered || seesThrough(grid, dense, from, to, range));
  };
};

const fieldOf = (way: Way, heading: Destination): Field => (heading === "viewing" ? way.toViewing : way.toExit);

const isShowing = (stage: Stage, state: Walkable): boolean => state.tick < stage.dismissalTick;

/** 誘導が始まっていて、その人が場所を譲る気になった */
const yields = (stage: Stage, state: Walkable, person: Person): boolean =>
  state.clearing !== null &&
  state.tick - state.clearing >= yieldDelay(person.profile.reluctance, isShowing(stage, state)) &&
  isGuarded(stage, state.layout, person.at);

/** 歩き出す前に気づくこと。通った道を覚え、案内を見て、規制を越えるかを決める */
const perceive = (stage: Stage, state: Walkable, scene: Scene, eyes: Eyes, person: Person): Person => {
  const { routes, layout, guiding } = state;
  const { condition, profile, at } = person;
  const passage = person.bound ? stage.venue.passages.find((p) => p.cells.has(at)) : undefined;
  const seesGuide = profile.obedient && layout.guards.some(eyes(at));
  const heading = headingOf(stage, state.tick, person);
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
        heldUp: heldUp(state.routes, headingOf(stage, state.tick, person), cell),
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

/** 誘導中の観覧場所には入らない。空けた人は、その周りにも戻らない。帰り道はふさがない */
const keptOut =
  (stage: Stage, state: Walkable, person: Person) =>
  (cell: Cell): boolean => {
    const inZone = (c: Cell) => isGuarded(stage, state.layout, c);
    return (
      state.clearing !== null &&
      headingOf(stage, state.tick, person) === "viewing" &&
      !inZone(person.at) &&
      inZone(cell) &&
      (person.condition.cleared || stage.venue.viewing.includes(cell))
    );
  };

/** 観覧中に混みすぎたら、空いている隣の観覧場所へ移る */
const roomierViewing = (
  stage: Stage,
  state: Walkable,
  going: Going,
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
  const roomier = candidates.filter(
    (n) => (taken.get(n) ?? 0) < Math.min(here - 1, roomAt(stage, state, going, taken, at, n)),
  );
  return emptiest(roomier, taken);
};

const emptiest = (cells: ReadonlyArray<Cell>, taken: ReadonlyMap<Cell, number>): Cell | null =>
  [...cells].sort((a, b) => (taken.get(a) ?? 0) - (taken.get(b) ?? 0))[0] ?? null;

/** 見える混雑を避けながら目的地へ向かう。土地勘のない人は人の流れにも引かれる */
const towardGoal = (
  stage: Stage,
  state: Walkable,
  going: Going,
  sees: Sight,
  scene: Scene,
  taken: ReadonlyMap<Cell, number>,
  way: Way,
  heading: Destination,
  person: Person,
): Cell | null => {
  const { grid } = stage.venue;
  const mild = (scene.density.get(person.at) ?? 0) < stage.rules.hazard.onsetDensity;
  const barred = keptOut(stage, state, person);
  // 転んだ人のマスは、混みきっていなければ避けて通る
  const full = (cell: Cell) =>
    (taken.get(cell) ?? 0) >= roomAt(stage, state, going, taken, person.at, cell) ||
    (mild && scene.fallen.includes(cell)) ||
    barred(cell);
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
      horizon: going.sightRadius,
      preference: person.id,
      came: person.came,
    },
    person.at,
  );
};

/** 明るいうちに来て、暗い分かれ道に立ち、案内する警備員も見えない、土地勘の無い人 */
const isLost = (
  stage: Stage,
  state: Walkable,
  eyes: Eyes,
  way: Way,
  field: Field,
  { id, at, profile }: Person,
): boolean =>
  id < stage.audience + state.daylightEntered &&
  !profile.local &&
  isDark(stage, state.layout, state.tick, at) &&
  isFork(stage.venue.grid, way.canStep, field, at) &&
  !state.layout.guards.some(eyes(at));

/** 目的地へ向かう一歩がどれも人垣で、その先が見えない */
const isBlind = (stage: Stage, density: ReadonlyMap<Cell, number>, way: Way, field: Field, at: Cell) => {
  const forward = neighbors(stage.venue.grid, at).filter(
    (n) => way.canStep(at, n) && (field[n] as number) < (field[at] as number),
  );
  return forward.length > 0 && forward.every((n) => (density.get(n) ?? 0) >= stage.visibility.blockingCrowd);
};

/** 自分で道を選べないときは周りの流れに乗る */
const walk = (
  stage: Stage,
  state: Walkable,
  going: Going,
  eyes: Eyes,
  scene: Scene,
  taken: ReadonlyMap<Cell, number>,
  way: Way,
  heading: Destination,
  person: Person,
): Cell | null => {
  const field = fieldOf(way, heading);
  const lost = isLost(stage, state, eyes, way, field, person);
  const wandering = lost ? wanderingOf(stage, state.tick, person.id) : null;
  if (wandering === "hesitate") return null;
  if (wandering === "follow" || isBlind(stage, scene.density, way, field, person.at)) {
    const led = leaningOf(stage.venue.grid, state.people, person.at);
    const open =
      led !== null &&
      way.canStep(person.at, led) &&
      !keptOut(stage, state, person)(led) &&
      (taken.get(led) ?? 0) < roomAt(stage, state, going, taken, person.at, led);
    if (open) return led;
  }
  return towardGoal(stage, state, going, eyes(person.at), scene, taken, way, heading, person);
};

/** 観覧中は、混みすぎか見えにくければ移る */
const watchFrom = (
  stage: Stage,
  state: Walkable,
  going: Going,
  way: Way,
  taken: ReadonlyMap<Cell, number>,
  person: Person,
): Cell | null => {
  const { at } = person;
  const barred = keptOut(stage, state, person);
  return (
    roomierViewing(stage, state, going, way, taken, person) ??
    betterViewFrom(
      stage,
      taken,
      (n) =>
        way.toViewing[n] === 0 &&
        way.canStep(at, n) &&
        !barred(n) &&
        (taken.get(n) ?? 0) < roomAt(stage, state, going, taken, at, n),
      at,
    )
  );
};

/** 遅れた連れを待っている */
const isWaiting = (stage: Stage, state: Walkable, eyes: Eyes, parties: Scene["parties"], person: Person): boolean => {
  const mates = parties.get(person.profile.party);
  if (mates === undefined) return false;
  const heading = headingOf(stage, state.tick, person);
  return waitsForParty(
    { field: fieldOf(state.routes, heading), sees: eyes(person.at), goingHome: heading === "exit" },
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

interface Move {
  readonly person: Person;
  readonly toward: Cell | null;
}

/** 乱流の中で立っている人が、目的地と関係なく押し流される先 */
const shoved = (
  stage: Stage,
  state: Walkable,
  going: Going,
  taken: ReadonlyMap<Cell, number>,
  way: Way,
  field: Field,
  { id, at }: Person,
): Cell | null => {
  const options = neighbors(stage.venue.grid, at).filter(
    (n) =>
      way.canStep(at, n) && field[n] !== UNREACHABLE && (taken.get(n) ?? 0) < roomAt(stage, state, going, taken, at, n),
  );
  return shoveOf({ seed: stage.seed, tick: state.tick, id, chance: stage.rules.surge.shoveChance }, options);
};

/** 踏み出すかどうかを決める。taken は踏み出した先も数えた人数 */
const decide = (
  stage: Stage,
  state: Walkable,
  going: Going,
  eyes: Eyes,
  scene: Scene,
  taken: ReadonlyMap<Cell, number>,
  phase: Phase | undefined,
  person: Person,
): Move => {
  const stay = { person, toward: null };
  if (person.condition.down > 0) return stay;
  const heading = headingOf(stage, state.tick, person);
  const way = wayFor(stage, state, person, heading);
  const pushed = phase === "turbulent" ? shoved(stage, state, going, taken, way, fieldOf(way, heading), person) : null;
  if (pushed !== null) return { person, toward: pushed };
  if (isHelping(stage, scene, person)) return stay;
  const spectating = heading === "viewing" && (person.condition.cleared || way.toViewing[person.at] === 0);
  if (spectating && yields(stage, state, person)) {
    const toward = stepAway(
      {
        grid: stage.venue.grid,
        canStep: way.canStep,
        guards: state.layout.guards,
        full: (cell) => (taken.get(cell) ?? 0) >= roomAt(stage, state, going, taken, person.at, cell),
        toExit: way.toExit,
      },
      person.at,
    );
    return { person: { ...person, condition: { ...person.condition, cleared: true } }, toward };
  }
  if (isWaiting(stage, state, eyes, scene.parties, person)) {
    const waited = person.condition.waited + 1;
    return { person: { ...person, condition: { ...person.condition, waited } }, toward: null };
  }
  if (isWatching(stage, state.layout, state.tick, person) && !yields(stage, state, person)) return stay;
  const toward =
    heading === "viewing" && way.toViewing[person.at] === 0
      ? watchFrom(stage, state, going, way, taken, person)
      : walk(stage, state, going, eyes, scene, taken, way, heading, person);
  return { person, toward };
};

type Walking = Person & { readonly toward: Cell };

const isWalking = (person: Person): person is Walking => person.toward !== null;

/** この一歩の、地形による速さの比 */
const slopeOf = ({ venue }: Stage, person: Walking): number =>
  paceFactor(venue.grid, venue.terrain, person.at, person.toward);

const advance = (
  stage: Stage,
  state: Walkable,
  going: Going,
  density: ReadonlyMap<Cell, number>,
  person: Walking,
): Person => {
  if (person.condition.down > 0) return person;
  const crowd = Math.max(density.get(person.at) ?? 0, density.get(person.toward) ?? 0);
  const pace = paceIn(stage, state.layout, state.tick, person.at, person.pace);
  const speed = grips(going.footing, going.tick, person.id) ? speedAt(pace, crowdingOf(crowd, going.footprint)) : 0;
  // 圧迫で具合の悪い人は半分の速さになる
  const able = isUnwell(person.condition) ? Math.ceil(speed / 2) : speed;
  const factor = slopeOf(stage, person);
  const progress = person.progress + strideOn(able, factor);
  if (progress < CELL_UNITS) return { ...person, progress };
  // 傾斜では端数を残す。残さないと切り上げの刻数に丸まって、地形の差が消える
  const rest = factor === 1 ? 0 : progress - CELL_UNITS;
  return { ...person, at: person.toward, toward: null, progress: rest, came: person.at };
};

/** 残った端数は傾斜の上でだけ使う */
const setOut = (stage: Stage, person: Walking): Walking =>
  slopeOf(stage, person) === 1 ? { ...person, progress: 0 } : person;

const claim = (taken: Map<Cell, number>, cell: Cell, delta: number) => taken.set(cell, (taken.get(cell) ?? 0) + delta);

/** 出口に着いていて、転んでも連れを待ってもいない人 */
export const leaversOf = (stage: Stage, state: Walkable): ReadonlyArray<Person> => {
  const parties = partiesOf(state.people);
  const going = goingOf(stage, state.tick, conditionsAt(stage.weather, state.tick));
  const eyes = eyesOf(stage, state, going, densityOf(state.people));
  return state.people.filter(
    (p) =>
      p.toward === null &&
      state.routes.toExit[p.at] === 0 &&
      headingOf(stage, state.tick, p) === "exit" &&
      p.condition.down === 0 &&
      !isWaiting(stage, state, eyes, parties, p),
  );
};

/** 止まっては進む波の止まる番では、足を進められない。観覧中の人は列ではないので除く */
const isHalted = (stage: Stage, state: Walkable, phase: Phase | undefined, person: Person): boolean => {
  if (phase !== "wave") return false;
  const heading = headingOf(stage, state.tick, person);
  const distance = fieldOf(state.routes, heading)[person.at] as number;
  const watching = heading === "viewing" && distance === 0;
  return !watching && halted(stage.rules.surge.wave, state.tick, distance);
};

/**
 * 番号順に踏み出し先を予約していく。可変な予約表はこの関数の外に出ない。
 * state.people は刻の初めの全員で、people はそのうち歩く人
 */
export const walkAll = (stage: Stage, state: Walkable, people: ReadonlyArray<Person>): ReadonlyArray<Person> => {
  const scene = sceneOf(stage, state);
  const taken = new Map<Cell, number>();
  for (const p of state.people) claim(taken, occupiedBy(p), 1);
  const going = goingOf(stage, state.tick, conditionsAt(stage.weather, state.tick));
  const eyes = eyesOf(stage, state, going, scene.density);
  const phases = phasesBy(stage.venue.grid, thresholdsOf(stage.rules), state.people);
  return people.map((walker) => {
    // 暑さで具合の悪い人は、踏み出した途中でも立ち止まる
    if (state.ailing.has(walker.id)) return walker;
    const arrived = walker.toward === null && state.routes.toViewing[walker.at] === 0;
    const settled = arrived ? settle(walker, arrived, state.tick >= stage.dismissalTick) : walker;
    const noticed = { ...perceive(stage, state, scene, eyes, settled), toward: settled.toward };
    const phase = phases.get(occupiedBy(noticed));
    if (isHalted(stage, state, phase, noticed)) return noticed;
    if (isWalking(noticed)) return advance(stage, state, going, scene.density, noticed);
    const { person, toward } = decide(stage, state, going, eyes, scene, taken, phase, noticed);
    if (toward === null) return person;
    claim(taken, person.at, -1);
    claim(taken, toward, 1);
    return advance(stage, state, going, scene.density, setOut(stage, { ...person, toward }));
  });
};
