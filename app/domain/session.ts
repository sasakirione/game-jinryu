import { Data, Result } from "effect";
import { evaluate, type Score } from "./evaluation";
import { type Cell, sizeOf } from "./grid";
import { UNREACHABLE } from "./navigation";
import { occupiedBy } from "./crowd";
import { openVenue, outcomeOf, type SimState, step } from "./simulation";
import { routesFor, type Routes } from "./routes";
import { emptyLayout, type Layout, type Stage } from "./stage";

export type PieceKind = "fence" | "guard";

export type Intervention = Data.TaggedEnum<{
  MoveGuard: { readonly from: Cell; readonly to: Cell };
  Restrict: { readonly passage: string };
  PauseEntry: {};
}>;
export const Intervention = Data.taggedEnum<Intervention>();

export type Command = Data.TaggedEnum<{
  /** 置く。すでに同じ物があれば取り除く */
  Toggle: { readonly piece: PieceKind; readonly cell: Cell };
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
  | "already-paused";

type Planning = Data.TaggedEnum.Value<Session, "Planning">;
type Running = Data.TaggedEnum.Value<Session, "Running">;
type Checked<A> = Result.Result<A, Rejection>;

export const start = (stage: Stage): Session => Session.Planning({ stage, layout: emptyLayout });

export const remainingInterventions = (session: Session): number =>
  session.stage.interventions - (session._tag === "Planning" ? 0 : session.used);

/** その物を置ける場所か (すでに何かある場所は除く) */
export const canPlace = (stage: Stage, layout: Layout, piece: PieceKind, cell: Cell): boolean => {
  const { venue } = stage;
  const inside = cell >= 0 && cell < sizeOf(venue.grid);
  const taken = layout.fences.has(cell) || layout.guards.includes(cell);
  const reserved =
    venue.walls.has(cell) ||
    venue.exits.includes(cell) ||
    venue.entries.includes(cell) ||
    (piece === "fence" && venue.viewing.includes(cell));
  return inside && !taken && !reserved;
};

const without = (layout: Layout, piece: PieceKind, cell: Cell): Layout | null => {
  if (piece === "fence" && layout.fences.has(cell)) {
    return { ...layout, fences: new Set([...layout.fences].filter((c) => c !== cell)) };
  }
  if (piece === "guard" && layout.guards.includes(cell)) {
    return { ...layout, guards: layout.guards.filter((c) => c !== cell) };
  }
  return null;
};

const toggle = ({ stage, layout }: Planning, piece: PieceKind, cell: Cell): Checked<Session> => {
  const removed = without(layout, piece, cell);
  if (removed) return Result.succeed(Session.Planning({ stage, layout: removed }));
  if (!canPlace(stage, layout, piece, cell)) return Result.fail("not-placeable");
  const count = piece === "fence" ? layout.fences.size : layout.guards.length;
  const limit = piece === "fence" ? stage.limits.fences : stage.limits.guards;
  if (count >= limit) return Result.fail("limit-reached");
  const placed =
    piece === "fence"
      ? { ...layout, fences: new Set([...layout.fences, cell]) }
      : { ...layout, guards: [...layout.guards, cell] };
  return Result.succeed(Session.Planning({ stage, layout: placed }));
};

/** 指定の場所すべてから出口へ行けるか */
const allCanLeave = (routes: Routes, cells: ReadonlyArray<Cell>): boolean =>
  cells.every((cell) => routes.toExit[cell] !== UNREACHABLE);

const open = ({ stage, layout }: Planning): Checked<Session> => {
  const sim = openVenue(stage, layout);
  const origins = [...stage.venue.viewing.filter((c) => !layout.fences.has(c)), ...stage.venue.entries];
  return allCanLeave(sim.routes, origins)
    ? Result.succeed(Session.Running({ stage, sim, used: 0 }))
    : Result.fail("path-blocked");
};

const effectOf = ({ stage, sim }: Running, intervention: Intervention): Checked<SimState> =>
  Intervention.$match(intervention, {
    MoveGuard: ({ from, to }): Checked<SimState> => {
      if (!sim.layout.guards.includes(from)) return Result.fail("no-guard-there");
      // Stryker disable next-line StringLiteral: 等価。canPlace は "fence" かどうかしか区別しない
      if (!canPlace(stage, sim.layout, "guard", to)) return Result.fail("not-placeable");
      const guards = sim.layout.guards.map((g) => (g === from ? to : g));
      return Result.succeed({ ...sim, layout: { ...sim.layout, guards } });
    },
    Restrict: ({ passage }): Checked<SimState> => {
      if (!stage.venue.passages.some((p) => p.id === passage)) return Result.fail("unknown-passage");
      if (sim.restricted.has(passage)) return Result.fail("already-restricted");
      const restricted = new Set([...sim.restricted, passage]);
      const routes = routesFor(stage, sim.layout, restricted);
      const origins = [...sim.people.map(occupiedBy), ...stage.venue.entries];
      return allCanLeave(routes, origins)
        ? Result.succeed({ ...sim, restricted, routes })
        : Result.fail("path-blocked");
    },
    PauseEntry: (): Checked<SimState> => {
      if (sim.entryPaused) return Result.fail("already-paused");
      const turnedAway = stage.venue.entries.length === 0 ? 0 : stage.arrivals.total - sim.entered;
      return Result.succeed({ ...sim, entryPaused: true, turnedAway });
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
    placed: sim.layout.fences.size + sim.layout.guards.length,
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
    outcome:
      outcome === "accident" ? Outcome.Accident() : Outcome.Clear({ score: scoreOf(stage, next) }),
  });
};

const wrongPhase: Checked<Session> = Result.fail("wrong-phase");

/** ゲームの唯一の状態遷移。拒否された操作は状態を変えない */
export const apply = (session: Session, command: Command): Checked<Session> =>
  Command.$match(command, {
    Toggle: ({ piece, cell }) =>
      session._tag === "Planning" ? toggle(session, piece, cell) : wrongPhase,
    Open: () => (session._tag === "Planning" ? open(session) : wrongPhase),
    Intervene: ({ intervention }) =>
      session._tag === "Running" ? intervene(session, intervention) : wrongPhase,
    Tick: () => (session._tag === "Running" ? Result.succeed(tick(session)) : wrongPhase),
    Retry: () => (session._tag === "Finished" ? Result.succeed(start(session.stage)) : wrongPhase),
  });
