// @effect/vitest は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { advanceUntil, stageOf } from "../domain/fixtures";
import { Command, Intervention } from "../domain/session";
import { scenarioOf } from "./fixtures";
import { Tool } from "./model";
import { Action, initialScreen, reduce } from "./screen";

const stage = stageOf(["vv...", "....S"], { interventions: 1 });
const initial = initialScreen(scenarioOf(stage));
const run = (...actions: Action[]) => actions.reduce(reduce, initial);
const command = (c: Command) => Action.Run({ command: c });
const pause = command(Command.Intervene({ intervention: Intervention.PauseEntry() }));
const restrict = command(Command.Intervene({ intervention: Intervention.Restrict({ passage: "x" }) }));

describe("screen", () => {
  it("stage-flow-start-in-planning: 最初は計画フェーズで、道具は柵", () => {
    expect(initial).toMatchObject({ session: { _tag: "Planning" }, tool: Tool.Fence(), message: null });
  });

  it("stage-flow-place-in-planning: 選んだ道具がクリックした場所に置かれる", () => {
    const screen = run(Action.Select({ tool: Tool.Guard() }), Action.Click({ cell: 3 }));
    expect(screen.session).toMatchObject({ layout: { guards: [3] } });
  });

  it("拒否されると状態は変わらず、理由が出る。次の成功で消える", () => {
    const rejected = run(Action.Click({ cell: 9 }));
    expect(rejected.session).toEqual(initial.session);
    expect(rejected.message).toBe("そこには置けません");
    expect(reduce(rejected, Action.Click({ cell: 3 })).message).toBeNull();
    expect(reduce(rejected, Action.Select({ tool: Tool.Guard() })).message).toBeNull();
  });

  it("stage-campaign-different-venues: 拒否の理由は、その舞台の言葉で出る", () => {
    const walled = initialScreen(scenarioOf(stageOf(["v.S"])));
    const screen = [Action.Click({ cell: 1 }), command(Command.Open())].reduce(reduce, walled);
    expect(screen.message).toBe("港への道が完全に塞がってしまいます");
  });

  it("stage-flow-no-intervention-left: 手数切れはプレイヤーに伝わる", () => {
    const screen = run(command(Command.Open()), pause, restrict);
    expect(screen.message).toBe("介入の手数が残っていません");
  });

  it("時間が進んでも理由の表示は消えない", () => {
    const screen = run(command(Command.Open()), pause, restrict, command(Command.Tick()));
    expect(screen.message).toBe("介入の手数が残っていません");
    expect(screen.session).toMatchObject({ sim: { tick: 1 } });
  });

  it("終了したら、直前の理由の表示は消える", () => {
    const screen = advanceUntil(
      run(command(Command.Open()), pause, restrict),
      (s) => s.session._tag !== "Running",
      (s) => reduce(s, command(Command.Tick())),
    );
    expect(screen.message).toBeNull();
  });

  it("開場後の時間切れの Tick は黙って無視する", () => {
    expect(run(command(Command.Tick()))).toEqual(initial);
  });

  it("開場すると警備員の移動、再挑戦すると柵が選ばれる", () => {
    const opened = run(command(Command.Open()));
    expect(opened.tool).toEqual(Tool.MoveGuard({ from: null }));
    const screen = advanceUntil(
      opened,
      (s) => s.session._tag !== "Running",
      (s) => reduce(s, command(Command.Tick())),
    );
    expect(reduce(screen, command(Command.Retry())).tool).toEqual(Tool.Fence());
  });

  it("同じフェーズの操作では道具が変わらない", () => {
    const screen = run(Action.Select({ tool: Tool.Guard() }), Action.Click({ cell: 3 }));
    expect(screen.tool).toEqual(Tool.Guard());
  });

  it("指示にならないクリックは選択だけを更新する", () => {
    const guard = run(Action.Select({ tool: Tool.Guard() }), Action.Click({ cell: 3 }));
    const opened = reduce(guard, command(Command.Open()));
    const picked = reduce(opened, Action.Click({ cell: 3 }));
    expect(picked.tool).toEqual(Tool.MoveGuard({ from: 3 }));
    expect(picked.session).toBe(opened.session);
    expect(reduce(picked, Action.Click({ cell: 4 })).session).toMatchObject({ sim: { layout: { guards: [4] } } });
  });
});
