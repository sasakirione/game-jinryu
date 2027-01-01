import { Data, Result } from "effect";
import { occupiedBy } from "./crowd";
import { evaluate, type Score } from "./evaluation";
import { across, type FenceShape, type Fences, fenceCount, nextShape, sidesOf } from "./fence";
import { type Direction, nextDirection, type OneWays } from "./flow";
import { type Cell, sizeOf } from "./grid";
import { headingOf } from "./journey";
import { pushThrough } from "./movement";
import { UNREACHABLE } from "./navigation";
import { type Routes, routesFor } from "./routes";
import { openVenue, outcomeOf, type SimState, step } from "./simulation";
import { emptyLayout, type Layout, type Stage } from "./stage";

export type PieceKind = "fence" | "guard" | "lamp" | "screen";

export type Intervention = Data.TaggedEnum<{
  MoveGuard: { readonly from: Cell; readonly to: Cell };
  Restrict: { readonly passage: string };
  PauseEntry: {};
  OneWay: { readonly passage: string; readonly direction: Direction };
  /** 入場を制限して、先の混み具合を見ながら少しずつ入れる */
  Meter: {};
  /** 警備員が、その通路へ案内する */
  Guide: { readonly passage: string };
  /** 警備員の周りの観客に、場所を空けるよう誘導する */
  ClearSpots: {};
}>;
export const Intervention = Data.taggedEnum<Intervention>();

export type Command = Data.TaggedEnum<{
  /** 警備員、照明、目隠しは置くか取り除く。柵は押すたびに 横 → 縦 → L 字 → 無し と変わる */
  Toggle: { readonly piece: PieceKind; readonly cell: Cell };
  /** 押すたびに 指定なし → 行き専用 → 帰り専用 と変わる */
  ToggleOneWay: { readonly passage: string };
  ToggleMeter: {};
  Open: {};
  Intervene: { readonly intervention: Intervention };
  Tick: {};
  Retry: {};
}>;
export const Command = Data.taggedEnum<Command>();

export type Outcome = Data.TaggedEnum<{
  Accident: {};
  Clear: { readonly score: Score };
}>;
export const Outcome = Data.taggedEnum<Outcome>();

export type Session = Data.TaggedEnum<{
  Planning: { readonly stage: Stage; readonly layout: Layout };
  Running: { readonly stage: Stage; readonly sim: SimState; readonly used: number };
  Finished: { readonly stage: Stage; readonly sim: SimState; readonly used: number; readonly outcome: Outcome };
}>;
export const Session = Data.taggedEnum<Session>();

export type Rejection =
  | "wrong-phase"
  | "not-placeable"
  | "limit-reached"
  | "path-blocked"
  | "no-intervention-left"
  | "no-guard-there"
  | "unknown-passage"
  | "already-restricted"
  | "already-paused"
  | "already-one-way"
  | "already-metered"
  | "no-guard"
  | "already-guiding"
  | "already-clearing";

type Planning = Data.TaggedEnum.Value<Session, "Planning">;
type Running = Data.TaggedEnum.Value<Session, "Running">;
type Checked<A> = Result.Result<A, Rejection>;

export const start = (stage: Stage): Session => Session.Planning({ stage, layout: emptyLayout });

export const remainingInterventions = (session: Session): number =>
  session.stage.interventions - (session._tag === "Planning" ? 0 : session.used);

/** 建物・出口・入口でない盤上のマスか */
const isFree = ({ venue }: Stage, cell: Cell): boolean =>
  cell >= 0 &&
  cell < sizeOf(venue.grid) &&
  !venue.walls.has(cell) &&
  !venue.exits.includes(cell) &&
  !venue.entries.includes(cell);

/** 警備員を置ける場所か */
export const canPlaceGuard = (stage: Stage, layout: Layout, cell: Cell): boolean =>
  isFree(stage, cell) && !layout.guards.includes(cell);

/** そのマスにその形の柵を立てられるか (枚数の上限は別) */
export const canPlaceFence = (stage: Stage, cell: Cell, shape: FenceShape): boolean => {
  const { venue } = stage;
  return (
    isFree(stage, cell) &&
    !venue.viewing.includes(cell) &&
    sidesOf(shape).every((side) => {
      const beyond = across(venue.grid, cell, side);
      return beyond !== null && !venue.walls.has(beyond);
    })
  );
};

const withFence = (fences: Fences, cell: Cell, shape: FenceShape | null): Fences => {
  const others = [...fences].filter(([c]) => c !== cell);
  return new Map(shape === null ? others : [...others, [cell, shape]]);
};

const toggleFence = ({ stage, layout }: Planning, cell: Cell): Checked<Session> => {
  const current = layout.fences.get(cell) ?? null;
  const elsewhere = fenceCount(withFence(layout.fences, cell, null));
  const placeable = (shape: FenceShape) => canPlaceFence(stage, cell, shape);
  const next = nextShape(
    current,
    (shape) => placeable(shape) && elsewhere + sidesOf(shape).length <= stage.limits.fences,
  );
  if (current === null && next === null) {
    return Result.fail(nextShape(null, placeable) === null ? "not-placeable" : "limit-reached");
  }
  return Result.succeed(
    Session.Planning({ stage, layout: { ...layout, fences: withFence(layout.fences, cell, next) } }),
  );
};

/** 1 マスに 1 つ置くもの。placeable は新しく置けるマスか */
const spots = {
  guard: { key: "guards", placeable: canPlaceGuard },
  lamp: { key: "lamps", placeable: (stage: Stage, _: Layout, cell: Cell) => isFree(stage, cell) },
  screen: {
    key: "screens",
    // 観覧場所は見るための場所なので、目隠しは立てない
    placeable: (stage: Stage, _: Layout, cell: Cell) => isFree(stage, cell) && !stage.venue.viewing.includes(cell),
  },
} as const;

const toggleSpot = ({ stage, layout }: Planning, piece: keyof typeof spots, cell: Cell): Checked<Session> => {
  const { key, placeable } = spots[piece];
  const placed = layout[key];
  const place = (cells: ReadonlyArray<Cell>) =>
    Result.succeed(Session.Planning({ stage, layout: { ...layout, [key]: cells } }));
  if (placed.includes(cell)) return place(placed.filter((c) => c !== cell));
  if (!placeable(stage, layout, cell)) return Result.fail("not-placeable");
  if (placed.length >= stage.limits[key]) return Result.fail("limit-reached");
  return place([...placed, cell]);
};

/** 指定の場所すべてから出口へ行けるか */
const allCanLeave = (routes: Routes, cells: ReadonlyArray<Cell>): boolean =>
  cells.every((cell) => routes.toExit[cell] !== UNREACHABLE);

/** after の道で、丘へ向かう人と入口が観覧場所へ行けなくなるか。before で行けない場所は数えない */
const cutsOffViewing = (stage: Stage, sim: SimState, before: Routes, after: Routes): boolean => {
  const walkers = sim.people.map((p) => ({ id: p.id, cell: occupiedBy(p), bound: p.bound }));
  // 入口からはこれから丘を目指す人が来る。向かう途中の人の行き先は番号によらない
  const entries = stage.venue.entries.map((cell) => ({ id: 0, cell, bound: true }));
  return [...walkers, ...entries]
    .filter((someone) => headingOf(stage, sim.tick, someone) === "viewing")
    .some(({ cell }) => before.toViewing[cell] !== UNREACHABLE && after.toViewing[cell] === UNREACHABLE);
};

const open = ({ stage, layout }: Planning): Checked<Session> => {
  const sim = openVenue(stage, layout);
  const origins = [...stage.venue.viewing, ...stage.venue.entries];
  const twoWay = routesFor(stage, { ...layout, oneWays: new Map() }, sim.restricted);
  return allCanLeave(sim.routes, origins) && !cutsOffViewing(stage, sim, twoWay, sim.routes)
    ? Result.succeed(Session.Running({ stage, sim, used: 0 }))
    : Result.fail("path-blocked");
};

const hasPassage = (stage: Stage, id: string): boolean => stage.venue.passages.some((p) => p.id === id);

const withOneWay = (oneWays: OneWays, passage: string, direction: Direction | null): OneWays => {
  const others = [...oneWays].filter(([id]) => id !== passage);
  return new Map(direction === null ? others : [...others, [passage, direction]]);
};

const toggleOneWay = ({ stage, layout }: Planning, passage: string): Checked<Session> => {
  if (!hasPassage(stage, passage)) return Result.fail("unknown-passage");
  const oneWays = withOneWay(layout.oneWays, passage, nextDirection(layout.oneWays.get(passage) ?? null));
  return Result.succeed(Session.Planning({ stage, layout: { ...layout, oneWays } }));
};

const imposeOneWay = (stage: Stage, sim: SimState, passage: string, direction: Direction): Checked<SimState> => {
  if (!hasPassage(stage, passage)) return Result.fail("unknown-passage");
  if (sim.layout.oneWays.has(passage)) return Result.fail("already-one-way");
  if (sim.restricted.has(passage)) return Result.fail("already-restricted");
  const layout = { ...sim.layout, oneWays: withOneWay(sim.layout.oneWays, passage, direction) };
  const routes = routesFor(stage, layout, sim.restricted);
  const origins = [...sim.people.map(occupiedBy), ...stage.venue.entries];
  return allCanLeave(routes, origins) && !cutsOffViewing(stage, sim, sim.routes, routes)
    ? Result.succeed({ ...sim, layout, routes })
    : Result.fail("path-blocked");
};

const effectOf = ({ stage, sim }: Running, intervention: Intervention): Checked<SimState> =>
  Intervention.$match(intervention, {
    MoveGuard: ({ from, to }): Checked<SimState> => {
      if (!sim.layout.guards.includes(from)) return Result.fail("no-guard-there");
      if (!canPlaceGuard(stage, sim.layout, to)) return Result.fail("not-placeable");
      const guards = sim.layout.guards.map((g) => (g === from ? to : g));
      return Result.succeed({ ...sim, layout: { ...sim.layout, guards } });
    },
    Restrict: ({ passage }): Checked<SimState> => {
      if (!hasPassage(stage, passage)) return Result.fail("unknown-passage");
      if (sim.restricted.has(passage)) return Result.fail("already-restricted");
      const restricted = new Set([...sim.restricted, passage]);
      const routes = routesFor(stage, sim.layout, restricted);
      const origins = [...sim.people.map(occupiedBy), ...stage.venue.entries];
      return allCanLeave(routes, origins)
        ? Result.succeed({ ...sim, restricted, routes, people: pushThrough(stage, { ...sim, routes }) })
        : Result.fail("path-blocked");
    },
    PauseEntry: (): Checked<SimState> => {
      if (sim.entryPaused) return Result.fail("already-paused");
      const turnedAway = stage.venue.entries.length === 0 ? 0 : stage.arrivals.total - sim.entered;
      return Result.succeed({ ...sim, entryPaused: true, turnedAway });
    },
    OneWay: ({ passage, direction }): Checked<SimState> => imposeOneWay(stage, sim, passage, direction),
    Meter: (): Checked<SimState> =>
      sim.layout.metered
        ? Result.fail("already-metered")
        : Result.succeed({ ...sim, layout: { ...sim.layout, metered: true } }),
    Guide: ({ passage }): Checked<SimState> => {
      if (!hasPassage(stage, passage)) return Result.fail("unknown-passage");
      if (sim.layout.guards.length === 0) return Result.fail("no-guard");
      if (sim.restricted.has(passage)) return Result.fail("already-restricted");
      if (sim.guiding === passage) return Result.fail("already-guiding");
      return Result.succeed({ ...sim, guiding: passage });
    },
    ClearSpots: (): Checked<SimState> => {
      if (sim.layout.guards.length === 0) return Result.fail("no-guard");
      if (sim.clearing !== null) return Result.fail("already-clearing");
      return Result.succeed({ ...sim, clearing: sim.tick });
    },
  });

const intervene = (session: Running, intervention: Intervention): Checked<Session> =>
  remainingInterventions(session) <= 0
    ? Result.fail("no-intervention-left")
    : Result.map(effectOf(session, intervention), (sim) =>
        Session.Running({ stage: session.stage, sim, used: session.used + 1 }),
      );

const scoreOf = (stage: Stage, sim: SimState): Score =>
  evaluate({
    tick: sim.tick,
    parTicks: stage.rules.parTicks,
    personTicks: sim.personTicks,
    crowdedTicks: sim.crowdedTicks,
    turnedAway: sim.turnedAway,
    expected: stage.audience + stage.arrivals.total,
    placed: fenceCount(sim.layout.fences) + sim.layout.guards.length,
    placeable: stage.limits.fences + stage.limits.guards,
  });

const tick = ({ stage, sim, used }: Running): Session => {
  const next = step(stage, sim);
  const outcome = outcomeOf(stage, next);
  if (outcome === "ongoing") return Session.Running({ stage, sim: next, used });
  return Session.Finished({
    stage,
    sim: next,
    used,
    outcome: outcome === "accident" ? Outcome.Accident() : Outcome.Clear({ score: scoreOf(stage, next) }),
  });
};

const wrongPhase: Checked<Session> = Result.fail("wrong-phase");

/** ゲームの唯一の状態遷移。拒否された操作は状態を変えない */
export const apply = (session: Session, command: Command): Checked<Session> =>
  Command.$match(command, {
    Toggle: ({ piece, cell }) => {
      if (session._tag !== "Planning") return wrongPhase;
      return piece === "fence" ? toggleFence(session, cell) : toggleSpot(session, piece, cell);
    },
    ToggleOneWay: ({ passage }) => (session._tag === "Planning" ? toggleOneWay(session, passage) : wrongPhase),
    ToggleMeter: () => {
      if (session._tag !== "Planning") return wrongPhase;
      const layout = { ...session.layout, metered: !session.layout.metered };
      return Result.succeed(Session.Planning({ stage: session.stage, layout }));
    },
    Open: () => (session._tag === "Planning" ? open(session) : wrongPhase),
    Intervene: ({ intervention }) => (session._tag === "Running" ? intervene(session, intervention) : wrongPhase),
    Tick: () => (session._tag === "Running" ? Result.succeed(tick(session)) : wrongPhase),
    Retry: () => (session._tag === "Finished" ? Result.succeed(start(session.stage)) : wrongPhase),
  });
