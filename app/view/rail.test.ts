// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { fenceCount } from "../domain/fence";
import { stageOf } from "../domain/fixtures";
import { apply, Command, Intervention, Outcome, Session, start } from "../domain/session";
import { Tool } from "./model";
import { handsOf, ordersOf, progressOf, stockOf, verdictOf } from "./rail";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const passages = [{ id: "a", name: "西通り", cells: new Set([2]), inbound: "north" as const }];
const stage = stageOf(["vv...", "E...S"], { dismissalTick: 10, arrivals: { everyTicks: 2, total: 6 } }, passages);
const planning = start(stage) as Extract<Session, { _tag: "Planning" }>;
const running = Result.getOrThrow(apply(planning, Command.Open())) as Extract<Session, { _tag: "Running" }>;
const withSim = (sim: Partial<typeof running.sim>) => Session.Running({ ...running, sim: { ...running.sim, ...sim } });

describe("rail: 資機材の残り", () => {
  it("stage-flow-place-in-planning: 道具ごとに置いた数と上限を出す", () => {
    const placed = Result.getOrThrow(apply(planning, Command.Toggle({ piece: "guard", cell: 3 })));
    expect(stockOf(placed as typeof planning)).toEqual([
      { tool: Tool.Fence(), name: "柵", placed: 0, limit: 4 },
      { tool: Tool.Guard(), name: "警備員", placed: 1, limit: 2 },
    ]);
  });

  it.prop("置いた数は置いた物の数と一致し、上限を超えない", { cells: Schema.Array(int(0, 9)) }, ({ cells }) => {
    const session = cells.reduce<Session>(
      (s, cell) => Result.getOrElse(apply(s, Command.Toggle({ piece: "fence", cell })), () => s),
      planning,
    ) as typeof planning;
    const [fence] = stockOf(session);
    expect(fence?.placed).toBe(fenceCount(session.layout.fences));
    expect(fenceCount(session.layout.fences)).toBeLessThanOrEqual(fence?.limit ?? 0);
  });
});

describe("rail: 指令の残り", () => {
  it("stage-flow-intervene: 使った手数の分だけ印が消える", () => {
    expect(handsOf(running)).toEqual([true, true, true]);
    expect(handsOf(Session.Running({ ...running, used: 1 }))).toEqual([true, true, false]);
  });

  it.prop("印の数は手数の上限、残っている印は残り手数", { used: int(0, 3) }, ({ used }) => {
    const hands = handsOf(Session.Running({ ...running, used }));
    expect(hands).toHaveLength(stage.interventions);
    expect(hands.filter(Boolean)).toHaveLength(stage.interventions - used);
  });
});

describe("rail: 指令の一覧", () => {
  it("stage-flow-restrict-passage, stage-flow-pause-entry: 通路の規制と入場の停止が並ぶ", () => {
    expect(ordersOf(running)).toEqual([
      { id: "a", label: "西通りを規制", done: false, intervention: Intervention.Restrict({ passage: "a" }) },
      { id: "entry", label: "入場を停止", done: false, intervention: Intervention.PauseEntry() },
    ]);
  });

  it("出し終えた指令は、今の状態を名前にする", () => {
    expect(ordersOf(withSim({ restricted: new Set(["a"]), entryPaused: true }))).toMatchObject([
      { label: "西通りは規制中", done: true },
      { label: "入場は停止中", done: true },
    ]);
  });
});

describe("rail: 進み具合", () => {
  it("催しの経過と、駅に着いた人数を出す", () => {
    expect(progressOf(running)).toEqual({ show: 0, present: 4, home: 0, expected: 10 });
    expect(progressOf(withSim({ tick: 5, left: 3 }))).toMatchObject({ show: 0.5, home: 3, expected: 13 });
  });

  it("stage-flow-pause-entry: 入場を止めたら、これから来る人は数えない", () => {
    expect(progressOf(withSim({ entryPaused: true })).expected).toBe(4);
  });

  it("催しが無い舞台は、最初から催し終了", () => {
    const quiet = stageOf(["v...S"]);
    const opened = Result.getOrThrow(apply(start(quiet), Command.Open())) as typeof running;
    expect(progressOf(opened).show).toBe(1);
  });

  it.prop(
    "催しの経過は 0 以上 1 以下で、時間とともに戻らない。帰った人は全体を超えない",
    { tick: int(0, 100), later: int(0, 100), left: int(0, 50) },
    ({ tick, later, left }) => {
      const before = progressOf(withSim({ tick, left }));
      const after = progressOf(withSim({ tick: tick + later, left }));
      expect(before.show).toBeGreaterThanOrEqual(0);
      expect(after.show).toBeLessThanOrEqual(1);
      expect(after.show).toBeGreaterThanOrEqual(before.show);
      expect(before.home).toBeLessThanOrEqual(before.expected);
    },
  );
});

describe("rail: 判定の判子", () => {
  it("stage-result-clear, stage-result-accident: 結果を判子の文字にする", () => {
    const score = { speed: 1, satisfaction: 2, cost: 3, total: 2 };
    expect(verdictOf(Outcome.Clear({ score }))).toBe("無事故");
    expect(verdictOf(Outcome.Accident())).toBe("事故");
  });
});
