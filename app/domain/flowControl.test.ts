// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { occupiedBy } from "./crowd";
import { advanceUntil, rules, stageOf } from "./fixtures";
import { againstFlow } from "./flow";
import { apply, Command, Intervention, remainingInterventions, type Session, start } from "./session";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/*
 * 0 E v v . .
 * 5 . . . . .
 *10 . # # # .
 *15 . . . . S
 */
const rows = ["Evv..", ".....", ".###.", "....S"];
const west = { id: "west", name: "西", cells: new Set([10, 15]), inbound: "north" as const };
const east = { id: "east", name: "東", cells: new Set([14]), inbound: "north" as const };
const stage = stageOf(
  rows,
  { audience: 2, arrivals: { everyTicks: 2, total: 6 }, dismissalTick: 4, interventions: 3 },
  [west, east],
);

const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));
const run = (session: Session, ...commands: Command[]): Session => commands.reduce(ok, session);
const rejection = (session: Session, command: Command): string => {
  const result = apply(session, command);
  return Result.isFailure(result) ? result.failure : "accepted";
};
const ticks = (session: Session, n: number): Session => (n === 0 ? session : ticks(ok(session, Command.Tick()), n - 1));
const finish = (session: Session) =>
  advanceUntil(
    session,
    (s) => s._tag !== "Running",
    (s) => ok(s, Command.Tick()),
  );
const sim = (session: Session) => {
  if (session._tag === "Planning") throw new Error("開場していない");
  return session.sim;
};
const layoutOf = (session: Session) => (session._tag === "Planning" ? session.layout : session.sim.layout);

const toggle = (passage: string) => Command.ToggleOneWay({ passage });
const meter = Command.ToggleMeter();
const oneWay = (passage: string, direction: "inbound" | "outbound") =>
  Command.Intervene({ intervention: Intervention.OneWay({ passage, direction }) });
const metering = Command.Intervene({ intervention: Intervention.Meter() });
const running = () => run(start(stage), Command.Open());

/** 通路を指定と逆に踏み出している人がいないか */
const nobodyAgainst = (session: Session, direction: "inbound" | "outbound"): boolean =>
  sim(session).people.every(
    (p) => p.toward === null || !againstFlow(stage.venue.grid, { ...west, direction }, p.at, p.toward),
  );

describe("flow-control: 計画", () => {
  it("flow-control-plan-one-way: 押すたびに指定なし、行き専用、帰り専用、指定なしと変わり、手数は減らない", () => {
    const once = run(start(stage), toggle("west"));
    const twice = run(once, toggle("west"));
    const thrice = run(twice, toggle("west"));
    expect(layoutOf(once).oneWays).toEqual(new Map([["west", "inbound"]]));
    expect(layoutOf(twice).oneWays).toEqual(new Map([["west", "outbound"]]));
    expect(layoutOf(thrice).oneWays).toEqual(new Map());
    expect(remainingInterventions(twice)).toBe(3);
  });

  it("ほかの通路の指定は変えない", () => {
    const both = run(start(stage), toggle("west"), toggle("east"), toggle("east"));
    expect(layoutOf(both).oneWays).toEqual(
      new Map([
        ["west", "inbound"],
        ["east", "outbound"],
      ]),
    );
  });

  it("無い通路は指定できない", () => {
    expect(rejection(start(stage), toggle("north"))).toBe("unknown-passage");
  });

  it("flow-control-plan-metering: 押すたびに制限する、しないが入れ替わり、開場したときから効く", () => {
    const metered = run(start(stage), meter);
    expect(layoutOf(metered).metered).toBe(true);
    expect(layoutOf(run(metered, meter)).metered).toBe(false);
    expect(remainingInterventions(metered)).toBe(3);
    expect(layoutOf(run(metered, Command.Open())).metered).toBe(true);
  });

  it("flow-control-plan-blocked: 帰れなくなる指定では開場できない", () => {
    const blocked = run(start(stage), toggle("west"), toggle("east"));
    expect(rejection(blocked, Command.Open())).toBe("path-blocked");
  });

  it("flow-control-plan-blocked: 入口から観覧場所へ行けなくなる指定では開場できない", () => {
    // 入口は下、観覧場所は上。帰り専用にすると行きが通れない
    const narrow = stageOf(["v", ".", "E", "S"], { audience: 1, inboundUntil: 9, dismissalTick: 9 }, [
      { id: "lane", name: "道", cells: new Set([1]), inbound: "north" },
    ]);
    const outbound = run(start(narrow), toggle("lane"), toggle("lane"));
    expect(rejection(outbound, Command.Open())).toBe("path-blocked");
    expect(run(start(narrow), Command.Open())._tag).toBe("Running");
  });

  it("開場後は計画の指定を切り替えられない", () => {
    expect(rejection(running(), toggle("west"))).toBe("wrong-phase");
    expect(rejection(running(), meter)).toBe("wrong-phase");
  });
});

describe("flow-control: 指令", () => {
  it("flow-control-one-way: 手数が 1 減り、指定の逆へ踏み出す人がいなくなる", () => {
    const ordered = run(ticks(running(), 6), oneWay("west", "inbound"));
    expect(remainingInterventions(ordered)).toBe(2);
    const moved = ticks(ordered, 4);
    advanceUntil(
      moved,
      (s) => s._tag !== "Running",
      (s) => {
        const next = ok(s, Command.Tick());
        expect(nobodyAgainst(next, "inbound")).toBe(true);
        return next;
      },
    );
  });

  it("flow-control-one-way-detour: 逆向きに行きたい人は別の道を通る", () => {
    const ordered = run(running(), oneWay("west", "inbound"));
    const done = finish(ordered);
    expect(done).toMatchObject({ outcome: { _tag: "Clear" } });
    expect(sim(done).left).toBe(8);
  });

  it("flow-control-one-way-inside: 逆向きで中にいた人は指定の向きに出てから向かい直す", () => {
    // 帰りの人が西の通路に入ったところで、行き専用にする
    const inside = advanceUntil(
      running(),
      (s) => sim(s).people.some((p) => west.cells.has(occupiedBy(p))),
      (s) => ok(s, Command.Tick()),
    );
    const done = finish(run(inside, oneWay("west", "inbound")));
    expect(done).toMatchObject({ outcome: { _tag: "Clear" } });
  });

  it("flow-control-one-way-blocked: 帰れなくなる指令は断り、手数を使わない", () => {
    const one = run(running(), oneWay("west", "inbound"));
    expect(rejection(one, oneWay("east", "inbound"))).toBe("path-blocked");
    expect(remainingInterventions(one)).toBe(2);
  });

  it("flow-control-one-way-blocked: 向かっている人が観覧場所へ行けなくなる指令は断る", () => {
    const narrow = stageOf(["v", ".", "E", "S"], { audience: 1, inboundUntil: 9, dismissalTick: 9 }, [
      { id: "lane", name: "道", cells: new Set([1]), inbound: "north" },
    ]);
    const opened = run(start(narrow), Command.Open());
    expect(rejection(opened, oneWay("lane", "outbound"))).toBe("path-blocked");
    // 行き専用だと、今度は観客が帰れない
    expect(rejection(opened, oneWay("lane", "inbound"))).toBe("path-blocked");
    // もう丘を目指す人がいなければ、帰り専用にできる
    expect(rejection(ticks(opened, 9), oneWay("lane", "outbound"))).toBe("accepted");
  });

  it("flow-control-no-release: 出した指定は変えられず、手数も減らない", () => {
    const ordered = run(running(), oneWay("west", "inbound"), metering);
    expect(rejection(ordered, oneWay("west", "outbound"))).toBe("already-one-way");
    expect(rejection(ordered, oneWay("west", "inbound"))).toBe("already-one-way");
    expect(rejection(ordered, metering)).toBe("already-metered");
    expect(remainingInterventions(ordered)).toBe(1);
  });

  it("flow-control-no-release: 計画で出した指定も開場後は変えられない", () => {
    const planned = run(start(stage), toggle("west"), meter, Command.Open());
    expect(rejection(planned, oneWay("west", "outbound"))).toBe("already-one-way");
    expect(rejection(planned, metering)).toBe("already-metered");
  });

  it("無い通路と、規制した通路は一方通行にできない", () => {
    expect(rejection(running(), oneWay("north", "inbound"))).toBe("unknown-passage");
    const closed = run(running(), Command.Intervene({ intervention: Intervention.Restrict({ passage: "east" }) }));
    expect(rejection(closed, oneWay("east", "inbound"))).toBe("already-restricted");
  });
});

describe("flow-control: 入場の制限", () => {
  /* 0 E . v . . . S。観客 3 人が観覧場所に固まっている */
  const lane = stageOf(["E.v...S"], {
    audience: 3,
    arrivals: { everyTicks: 2, total: 4 },
    dismissalTick: 12,
    inboundUntil: 100,
    rules: { ...rules, comfortDensity: 9, meter: { reach: 3, density: 1 } },
  });
  const opened = () => run(start(lane), Command.Open());

  it("flow-control-metering: 先が混んでいる間は入れず、すけばまた入る", () => {
    const held = ticks(run(opened(), metering), 12);
    expect(sim(held).entered).toBe(0);
    expect(remainingInterventions(held)).toBe(2);
    const resumed = advanceUntil(
      held,
      (s) => sim(s).entered > 0,
      (s) => ok(s, Command.Tick()),
    );
    expect(sim(resumed).entered).toBe(1);
  });

  it("flow-control-metering: 制限しなければ、混んでいても入る", () => {
    expect(sim(ticks(opened(), 2)).entered).toBe(1);
  });

  it("flow-control-metering-waiting: 待った人も全員が入って帰るまでクリアにならず、帰らせた数に入らない", () => {
    const done = finish(run(opened(), metering));
    expect(done).toMatchObject({ outcome: { _tag: "Clear" } });
    expect(sim(done)).toMatchObject({ entered: 4, left: 7, turnedAway: 0 });
  });

  it.prop("入場を制限しても、入る人が制限しないときより多くなる刻は無い", { n: int(0, 11) }, ({ n }) => {
    expect(sim(ticks(run(opened(), metering), n)).entered).toBeLessThanOrEqual(sim(ticks(opened(), n)).entered);
  });
});

describe("flow-control: 性質", () => {
  // 絞った道で事故になるのは正しい挙動なので、事故を切って行き止まりだけを調べる
  const safe = { ...stage, rules: { ...rules, hazard: { ...rules.hazard, ratePerTick: 0, collapseDensity: 99 } } };

  it.prop(
    "どう指定しても、開場できた計画なら全員が帰れる",
    { presses: Schema.Array(Schema.Literals(["west", "east", "meter"])) },
    ({ presses }) => {
      const planned = presses.reduce<Session>((s, p) => ok(s, p === "meter" ? meter : toggle(p)), start(safe));
      const opened = apply(planned, Command.Open());
      if (Result.isFailure(opened)) {
        expect(opened.failure).toBe("path-blocked");
        return;
      }
      const done = finish(opened.success);
      expect(done).toMatchObject({ outcome: { _tag: "Clear" } });
      expect(sim(done).left).toBe(stage.audience + stage.arrivals.total);
    },
  );
});
