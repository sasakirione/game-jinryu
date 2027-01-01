// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { advanceUntil, stageOf } from "../domain/fixtures";
import { Command, Intervention } from "../domain/session";
import { scenarioOf } from "./fixtures";
import { headline } from "./model";
import { PACES, type Pace } from "./pace";
import { Action, initialScreen, reduce, type Screen } from "./screen";

const scenario = scenarioOf(stageOf(["vv...", "....S"], { audience: 4, dismissalTick: 5, interventions: 2 }));
const run = (screen: Screen, command: Command) => reduce(screen, Action.Run({ command }));
const pick = (screen: Screen, pace: Pace) => reduce(screen, Action.Pace({ pace }));
const tick = (screen: Screen) => run(screen, Command.Tick());
const order = Command.Intervene({ intervention: Intervention.PauseEntry() });
const planning = initialScreen(scenario);
const running = run(planning, Command.Open());
const finish = (screen: Screen) => advanceUntil(screen, (s) => s.session._tag !== "Running", tick);

describe("screen: 時間の速さ", () => {
  it("time-control-default-speed: 開場した直後は等速", () => {
    expect(planning.pace).toBe("normal");
    expect(running.pace).toBe("normal");
  });

  it("time-control-pause: 一時停止中は時間が進まない", () => {
    const paused = pick(running, "paused");
    expect(paused.pace).toBe("paused");
    expect(tick(paused)).toBe(paused);
  });

  it("time-control-pause: 止まっていることが見出しに出る", () => {
    const { session, look } = running;
    const moving = headline(session, look.wording, "normal");
    expect(headline(session, look.wording, "paused")).toEqual({
      title: moving.title,
      sub: `${moving.sub} (一時停止中)`,
    });
    expect(headline(session, look.wording, "quadruple")).toEqual(moving);
    expect(headline(planning.session, look.wording, "paused")).toEqual(headline(planning.session, look.wording));
  });

  it("time-control-resume: 速さを選び直すと、止めた時点から進む", () => {
    const resumed = pick(pick(tick(running), "paused"), "double");
    expect(tick(resumed).session).toEqual(tick(tick(running)).session);
  });

  it("time-control-order-while-paused: 一時停止中も指令が出せて、時間は止まったまま", () => {
    const paused = pick(tick(running), "paused");
    const ordered = run(paused, order);
    expect(ordered.pace).toBe("paused");
    expect(ordered.session).toEqual(run(tick(running), order).session);
    expect(ordered.session).not.toEqual(paused.session);
  });

  it("開場していない間は速さを変えない", () => {
    expect(pick(planning, "quadruple")).toBe(planning);
    const finished = finish(running);
    expect(pick(finished, "paused")).toBe(finished);
  });

  it("time-control-reset: 挑戦し直して開場すると等速に戻る", () => {
    const finished = finish(pick(running, "quadruple"));
    const again = run(run(finished, Command.Retry()), Command.Open());
    expect(again.pace).toBe("normal");
  });

  const moves = [
    ...PACES.map((pace) => Action.Pace({ pace })),
    Action.Run({ command: Command.Tick() }),
    Action.Run({ command: order }),
  ];

  it.prop(
    "time-control-same-result: 速さをどう変えても、進んだ刻と指令が同じなら同じ結果になる",
    { picks: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: moves.length - 1 }))) },
    ({ picks }) => {
      const chosen = picks.map((i) => moves[i]!);
      // 一時停止中の Tick を除き、速さの操作を捨てた列
      const effective = chosen.reduce<{ pace: Pace; kept: Command[] }>(
        ({ pace, kept }, action) => {
          if (action._tag === "Pace") return { pace: action.pace, kept };
          if (action._tag !== "Run" || (pace === "paused" && action.command._tag === "Tick")) return { pace, kept };
          return { pace, kept: [...kept, action.command] };
        },
        { pace: "normal", kept: [] },
      ).kept;
      expect(chosen.reduce(reduce, running).session).toEqual(effective.reduce(run, running).session);
    },
  );
});
