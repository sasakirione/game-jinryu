// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { fenceCount } from "../domain/fence";
import { stageOf } from "../domain/fixtures";
import { apply, Command, Intervention, Outcome, Session, start } from "../domain/session";
import { fairWeather } from "../domain/weather";
import { Tool } from "./model";
import { flowsOf, forecastOf, handsOf, ordersOf, progressOf, stockOf, verdictOf } from "./rail";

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
      {
        id: "a-inbound",
        label: "西通りを行き専用に",
        done: false,
        intervention: Intervention.OneWay({ passage: "a", direction: "inbound" }),
      },
      {
        id: "a-outbound",
        label: "西通りを帰り専用に",
        done: false,
        intervention: Intervention.OneWay({ passage: "a", direction: "outbound" }),
      },
      { id: "meter", label: "入場を制限", done: false, intervention: Intervention.Meter() },
      { id: "entry", label: "入場を停止", done: false, intervention: Intervention.PauseEntry() },
    ]);
  });

  it("出し終えた指令は、今の状態を名前にする", () => {
    expect(ordersOf(withSim({ restricted: new Set(["a"]), entryPaused: true }))).toMatchObject([
      { label: "西通りは規制中", done: true },
      { label: "西通りを行き専用に" },
      { label: "西通りを帰り専用に" },
      { label: "入場を制限", done: false },
      { label: "入場は停止中", done: true },
    ]);
  });

  it("flow-control-no-release: 一方通行にした通路は、向きの指令を 1 つにまとめる", () => {
    const layout = { ...running.sim.layout, oneWays: new Map([["a", "outbound" as const]]), metered: true };
    expect(ordersOf(withSim({ layout }))).toMatchObject([
      { label: "西通りを規制" },
      { id: "a-outbound", label: "西通りは帰り専用", done: true },
      { label: "入場は制限中", done: true },
      { label: "入場を停止" },
    ]);
  });
});

describe("rail: 計画中の流れの指定", () => {
  it("flow-control-plan-one-way, flow-control-plan-metering: 今の指定を名前にして並べる", () => {
    expect(flowsOf(planning)).toEqual([
      { id: "a", label: "西通り: 両方向", pressed: false, command: Command.ToggleOneWay({ passage: "a" }) },
      { id: "meter", label: "入場: 制限なし", pressed: false, command: Command.ToggleMeter() },
    ]);
  });

  it.prop("押した回数が指定に表れる", { presses: int(0, 8) }, ({ presses }) => {
    const pressed = Array.from({ length: presses }).reduce<Session>(
      (s) => Result.getOrThrow(apply(s, Command.ToggleOneWay({ passage: "a" }))),
      planning,
    ) as typeof planning;
    const [way] = flowsOf(pressed);
    expect(way?.label).toBe(["西通り: 両方向", "西通り: 行き専用", "西通り: 帰り専用"][presses % 3]);
    expect(way?.pressed).toBe(presses % 3 !== 0);
  });

  it("入場の制限を押すと、名前と押し込みが変わる", () => {
    const metered = Result.getOrThrow(apply(planning, Command.ToggleMeter())) as typeof planning;
    expect(flowsOf(metered)[1]).toMatchObject({ label: "入場: 少しずつ", pressed: true });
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
});

describe("rail: 天気の予報", () => {
  const of = (weather: Partial<typeof fairWeather>) =>
    forecastOf(stageOf(["v.S"], { weather: { ...fairWeather, ...weather } }));

  it("weather-forecast-in-planning: 天気と暑さ指数の区分を出す", () => {
    expect(of({})).toEqual([
      { label: "天気", value: "晴れ" },
      { label: "暑さ", value: "注意 (暑さ指数 20)" },
    ]);
  });

  it("weather-forecast-in-planning: 暑さは区分の名前で出す", () => {
    expect([25, 29, 31].map((wbgt) => of({ wbgt })[1]?.value)).toEqual([
      "警戒 (暑さ指数 25)",
      "厳重警戒 (暑さ指数 29)",
      "危険 (暑さ指数 31)",
    ]);
  });

  it("weather-forecast-in-planning: 雨と急な雨は分けて知らせ、凍結は路面を足す", () => {
    expect(of({ cloudburst: 10 })[0]?.value).toBe("晴れ、途中で急な強い雨");
    expect(of({ sky: "rain" })[0]?.value).toBe("雨");
    expect(of({ sky: "rain", cloudburst: 10 })[0]?.value).toBe("雨");
    expect(of({ frozen: true })[2]).toEqual({ label: "路面", value: "凍結" });
  });
});

describe("rail: 警備員への指令", () => {
  const guarded = (over: Partial<typeof running.sim> = {}) =>
    ordersOf({ ...running, sim: { ...running.sim, layout: { ...running.sim.layout, guards: [3] }, ...over } }).filter(
      (o) => o.id === "clear" || o.id.endsWith("-guide"),
    );

  it("pedestrian-behavior-obey-guide, pedestrian-behavior-keep-spot: 警備員がいれば、案内と場所を空ける指令が並ぶ", () => {
    expect(guarded()).toEqual([
      { id: "a-guide", label: "西通りへ案内", done: false, intervention: Intervention.Guide({ passage: "a" }) },
      { id: "clear", label: "警備員の周りを空ける", done: false, intervention: Intervention.ClearSpots() },
    ]);
  });

  it("出し終えた指令は、今の状態を名前にする", () => {
    expect(guarded({ guiding: "a", clearing: 0 })).toMatchObject([
      { label: "西通りへ案内中", done: true },
      { label: "場所を空けるよう誘導中", done: true },
    ]);
  });
});
