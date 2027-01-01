// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { type FenceShape, fenceCount } from "./fence";
import { advanceUntil, ordinary, rules, stageOf } from "./fixtures";
import { apply, Command, Intervention, remainingInterventions, Session, start } from "./session";
import { cellsIn, parseMap } from "./venue";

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
  { audience: 2, arrivals: { everyTicks: 2, total: 6 }, dismissalTick: 4, interventions: 2 },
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
const running = () => run(start(stage), Command.Open());
const sim = (session: Session) => {
  if (session._tag === "Planning") throw new Error("開場していない");
  return session.sim;
};
const intervene = (intervention: Intervention) => Command.Intervene({ intervention });
const fence = (cell: number) => Command.Toggle({ piece: "fence", cell });
const guard = (cell: number) => Command.Toggle({ piece: "guard", cell });
const lines = (...entries: ReadonlyArray<readonly [number, FenceShape]>) => new Map(entries);
const fencesOf = (session: Session) => (session._tag === "Planning" ? session.layout : session.sim.layout).fences;

describe("session: 計画", () => {
  it("stage-flow-start-in-planning: 計画フェーズから始まり、来場者はまだ動かない", () => {
    const session = start(stage);
    expect(session._tag).toBe("Planning");
    expect(rejection(session, Command.Tick())).toBe("wrong-phase");
  });

  it("stage-flow-place-in-planning: 柵と警備員を置ける。もう一度選ぶと取り除く", () => {
    const placed = run(start(stage), fence(9), guard(7));
    expect(placed).toMatchObject({ layout: { guards: [7] } });
    expect(fencesOf(placed)).toEqual(lines([9, "horizontal"]));
    // 9 の右は会場の外なので、次に押すと取り除く
    const removed = run(placed, fence(9), guard(7));
    expect(removed).toMatchObject({ layout: { guards: [] } });
    expect(fencesOf(removed)).toEqual(lines());
  });

  it("fence-placement-horizontal, fence-placement-vertical, fence-placement-corner, fence-placement-remove: 押すたびに形が変わる", () => {
    const presses = (n: number) => fencesOf(run(start(stage), ...Array.from({ length: n }, () => fence(5))));
    expect(presses(1)).toEqual(lines([5, "horizontal"]));
    expect(presses(2)).toEqual(lines([5, "vertical"]));
    expect(presses(3)).toEqual(lines([5, "corner"]));
    expect(presses(4)).toEqual(lines());
  });

  it("fence-placement-corner-out-of-stock: 残りが無ければ L 字は飛ばす", () => {
    const full = run(start(stage), fence(5), fence(5), fence(9), fence(15), fence(16));
    expect(fenceCount(fencesOf(full))).toBe(4);
    expect(fencesOf(run(full, fence(5))).has(5)).toBe(false);
  });

  it("fence-placement-unplaceable-side: 建物や会場の外に面する向きは飛ばす", () => {
    // 6 の下は建物、19 の隣の 18 の下は会場の外
    expect(fencesOf(run(start(stage), fence(6)))).toEqual(lines([6, "vertical"]));
    expect(fencesOf(run(start(stage), fence(6), fence(6)))).toEqual(lines());
    expect(fencesOf(run(start(stage), fence(18)))).toEqual(lines([18, "vertical"]));
    // 10 の右は建物
    expect(fencesOf(run(start(stage), fence(10), fence(10)))).toEqual(lines());
  });

  it("fence-placement-reserved-cell: 建物・出口・入口・観覧場所・盤の外には置けない", () => {
    for (const cell of [11, 19, 0, -1, 20, 1]) expect(rejection(start(stage), fence(cell))).toBe("not-placeable");
    for (const cell of [11, 19, 0, -1, 20]) expect(rejection(start(stage), guard(cell))).toBe("not-placeable");
    expect(rejection(start(stage), guard(1))).toBe("accepted");
  });

  it("fence-placement-with-guard: 柵と警備員は同じマスに置ける", () => {
    expect(rejection(run(start(stage), fence(6)), guard(6))).toBe("accepted");
    expect(rejection(run(start(stage), guard(6)), fence(6))).toBe("accepted");
    const opened = run(start(stage), fence(6), guard(5), Command.Open());
    const moved = run(opened, intervene(Intervention.MoveGuard({ from: 5, to: 6 })));
    expect(sim(moved).layout.guards).toEqual([6]);
    expect(fencesOf(moved)).toEqual(lines([6, "vertical"]));
  });

  it("置ける数には上限がある", () => {
    const fences = run(start(stage), fence(5), fence(6), fence(7), fence(8));
    expect(rejection(fences, fence(9))).toBe("limit-reached");
    expect(rejection(fences, fence(5))).toBe("accepted");
    expect(rejection(run(start(stage), guard(5), guard(6)), guard(7))).toBe("limit-reached");
  });

  it("stage-flow-open: 開場すると実行フェーズになり、計画した配置のまま動き出す", () => {
    const session = run(start(stage), fence(6), Command.Open());
    expect(session._tag).toBe("Running");
    expect(fencesOf(session)).toEqual(lines([6, "vertical"]));
    expect(sim(ticks(session, 12)).people).not.toEqual(sim(session).people);
  });

  it("駅への道を完全に塞いだままは開場できない (仮の扱い)", () => {
    const sealed = run(start(stage), fence(10), fence(14));
    expect(rejection(sealed, Command.Open())).toBe("path-blocked");
  });

  it.prop(
    "crowd-movement-blocked-by-fence: どう柵を置いても、開場できたなら全員に駅への道がある",
    { cells: Schema.Array(int(0, 19)) },
    ({ cells }) => {
      const planned = cells.reduce<Session>(
        (s, cell) => Result.getOrElse(apply(s, fence(cell)), () => s),
        start(stage),
      );
      const opened = apply(planned, Command.Open());
      if (Result.isFailure(opened)) return;
      const state = sim(opened.success);
      for (const person of state.people) expect(state.routes.toExit[person.at]).toBeLessThan(20);
    },
  );
});

describe("session: 介入", () => {
  it("stage-flow-intervene: 介入の効果が反映され、残り手数が 1 減る", () => {
    const before = running();
    expect(remainingInterventions(before)).toBe(2);
    const after = run(before, intervene(Intervention.PauseEntry()));
    expect(sim(after).entryPaused).toBe(true);
    expect(remainingInterventions(after)).toBe(1);
  });

  it("stage-flow-no-intervention-left: 手数が無ければ会場は変わらず、理由が返る", () => {
    const spent = run(
      running(),
      intervene(Intervention.PauseEntry()),
      intervene(Intervention.Restrict({ passage: "east" })),
    );
    expect(rejection(spent, intervene(Intervention.Restrict({ passage: "west" })))).toBe("no-intervention-left");
  });

  it("stage-flow-move-guard: 指示した場所へ警備員が移る", () => {
    const opened = run(start(stage), guard(5), guard(6), Command.Open());
    const after = run(opened, intervene(Intervention.MoveGuard({ from: 5, to: 8 })));
    expect(sim(after).layout.guards).toEqual([8, 6]);
    expect(rejection(opened, intervene(Intervention.MoveGuard({ from: 7, to: 8 })))).toBe("no-guard-there");
    expect(rejection(opened, intervene(Intervention.MoveGuard({ from: 5, to: 6 })))).toBe("not-placeable");
    expect(rejection(opened, intervene(Intervention.MoveGuard({ from: 5, to: 11 })))).toBe("not-placeable");
  });

  it("stage-flow-restrict-passage: 規制した通路には新しく入らない", () => {
    let session = run(running(), intervene(Intervention.Restrict({ passage: "west" })));
    for (let i = 0; i < 40 && session._tag === "Running"; i++) {
      const before = new Set(
        sim(session)
          .people.filter((p) => west.cells.has(p.at))
          .map((p) => p.id),
      );
      session = ok(session, Command.Tick());
      for (const p of sim(session).people) {
        if (west.cells.has(p.at)) expect(before.has(p.id)).toBe(true);
      }
    }
    expect(sim(session).restricted).toEqual(new Set(["west"]));
  });

  it("同じ通路は二重に規制できず、知らない通路も規制できない", () => {
    const once = run(running(), intervene(Intervention.Restrict({ passage: "west" })));
    expect(rejection(once, intervene(Intervention.Restrict({ passage: "west" })))).toBe("already-restricted");
    expect(rejection(once, intervene(Intervention.Restrict({ passage: "north" })))).toBe("unknown-passage");
    expect(rejection(once, intervene(Intervention.Restrict({ passage: "east" })))).toBe("path-blocked");
  });

  it("stage-flow-pause-entry: 新しい来場者は入らず、会場の人は動き続ける", () => {
    const paused = run(ticks(running(), 2), intervene(Intervention.PauseEntry()));
    const later = ticks(paused, 12);
    expect(sim(later).entered).toBe(sim(paused).entered);
    expect(sim(later).turnedAway).toBe(5);
    expect(sim(later).people).not.toEqual(sim(paused).people);
    expect(rejection(paused, intervene(Intervention.PauseEntry()))).toBe("already-paused");
  });

  it.prop(
    "stage-flow-no-recovery: 時間が進んでも残り手数は増えない",
    { n: int(0, 40), use: Schema.Boolean },
    ({ n, use }) => {
      let session = use ? run(running(), intervene(Intervention.PauseEntry())) : running();
      const remaining = remainingInterventions(session);
      for (let i = 0; i < n && session._tag === "Running"; i++) session = ok(session, Command.Tick());
      expect(remainingInterventions(session)).toBe(remaining);
    },
  );

  it("crowd-movement-reproducible: 同じ時点の同じ介入なら、動きも成否も評価も同じになる", () => {
    const play = () => {
      const paused = run(ticks(running(), 3), intervene(Intervention.PauseEntry()));
      const end = finish(paused);
      if (end._tag !== "Finished") throw new Error("終わっていない");
      const { routes: _, ...data } = end.sim;
      return { data, outcome: end.outcome };
    };
    expect(play()).toEqual(play());
  });
});

describe("session: 終了", () => {
  const short = stageOf(["v.S"], { audience: 1 });

  it("stage-result-clear: 事故なく全員が退場するとクリアになり採点される", () => {
    const session = finish(run(start(short), Command.Open()));
    expect(session).toMatchObject({ _tag: "Finished", outcome: { _tag: "Clear", score: { speed: 100, cost: 100 } } });
    expect(rejection(session, Command.Tick())).toBe("wrong-phase");
    expect(ok(session, Command.Retry())).toEqual(start(short));
  });

  it("stage-result-accident: 基準以上の密度で事故になると失敗し、同じステージに再挑戦できる", () => {
    const tight = stageOf(["v.S"], { audience: 20, rules: { ...rules, exitPerTick: 0 } });
    const session = finish(run(start(tight), Command.Open()));
    expect(session).toMatchObject({ outcome: { _tag: "Accident" } });
    expect(sim(session).accident).not.toBeNull();
    expect(ok(session, Command.Retry())).toEqual(start(tight));
  });

  it("フェーズに合わない操作は受け付けない", () => {
    expect(rejection(start(stage), intervene(Intervention.PauseEntry()))).toBe("wrong-phase");
    expect(rejection(start(stage), Command.Retry())).toBe("wrong-phase");
    expect(rejection(running(), Command.Open())).toBe("wrong-phase");
    expect(rejection(running(), fence(6))).toBe("wrong-phase");
    expect(rejection(running(), Command.Retry())).toBe("wrong-phase");
  });
});

describe("session: 境界", () => {
  it("計画中の残り手数はステージの手数そのもの", () => {
    expect(remainingInterventions(start(stage))).toBe(2);
  });

  it("取り除くのは選んだ 1 つだけ", () => {
    const placed = run(start(stage), fence(6), fence(8), guard(7), guard(8));
    const after = run(placed, fence(6), guard(7));
    expect(after).toMatchObject({ layout: { guards: [8] } });
    expect(fencesOf(after)).toEqual(lines([8, "vertical"]));
  });

  it("左上の端にも置ける", () => {
    const corner = stageOf(["..S"]);
    expect(rejection(start(corner), fence(0))).toBe("accepted");
  });

  it("観覧場所や入口の一部だけが塞がれても開場できない", () => {
    const split = stageOf(["v#v.S"]);
    expect(rejection(start(split), Command.Open())).toBe("path-blocked");
  });

  it("fence-placement-blocks-crossing: 柵で観覧場所が出口から切り離されると開場できない", () => {
    const pocket = stageOf(["v..S"]);
    expect(rejection(run(start(pocket), fence(1)), Command.Open())).toBe("path-blocked");
  });

  it("規制の確認は、踏み出した先から出口へ行けるかを見る", () => {
    const lane = stageOf(["v..S"], { audience: 0 }, [
      { id: "lane", name: "道", cells: new Set([2]), inbound: "north" as const },
    ]);
    const opened = run(start(lane), Command.Open()) as Extract<Session, { _tag: "Running" }>;
    const person = { id: 0, at: 1, toward: 2, progress: 10, pace: 30, came: null, bound: false, ...ordinary(0) };
    const entering = Session.Running({ ...opened, sim: { ...opened.sim, people: [person] } });
    expect(rejection(entering, intervene(Intervention.Restrict({ passage: "lane" })))).toBe("accepted");
    const outside = Session.Running({ ...opened, sim: { ...opened.sim, people: [{ ...person, toward: null }] } });
    expect(rejection(outside, intervene(Intervention.Restrict({ passage: "lane" })))).toBe("path-blocked");
  });

  it("移動先が塞がっていると理由が返る", () => {
    const opened = run(start(stage), guard(5), Command.Open());
    expect(rejection(opened, intervene(Intervention.MoveGuard({ from: 5, to: 19 })))).toBe("not-placeable");
  });

  it("入口の無い舞台で入場を止めても、断った人はいない", () => {
    const closed = stageOf(["v.S"], { arrivals: { everyTicks: 1, total: 9 } });
    const paused = run(start(closed), Command.Open(), intervene(Intervention.PauseEntry()));
    expect(sim(paused).turnedAway).toBe(0);
  });

  it("採点は置いた数、来るはずの人数、混雑から計算する", () => {
    const small = stageOf(["E.v.S", "....."], {
      audience: 1,
      arrivals: { everyTicks: 1, total: 3 },
      limits: { fences: 6, guards: 2, lamps: 0, screens: 0 },
    });
    const planned = run(start(small), fence(5), guard(6), Command.Open());
    const session = finish(run(planned, intervene(Intervention.PauseEntry())));
    // 4 人中 3 人を断った。置いたのは上限 8 のうち 2
    expect(session).toMatchObject({ outcome: { score: { satisfaction: 25, cost: 75 } } });
  });
});

describe("venue", () => {
  it("空の地図と、通路を持たない地図", () => {
    expect(parseMap([]).grid).toEqual({ width: 0, height: 0 });
    expect(parseMap(["."]).passages).toEqual([]);
  });

  it("矩形のセルを行優先で並べる", () => {
    expect(cellsIn({ width: 5, height: 4 }, { x: 1, y: 2, width: 2, height: 2 })).toEqual([11, 12, 16, 17]);
  });
});
