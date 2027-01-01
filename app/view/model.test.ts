// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { Accident } from "../domain/fall";
import { fenceCount } from "../domain/fence";
import { rules, stageOf } from "../domain/fixtures";
import { apply, Command, Intervention, Outcome, Session, start } from "../domain/session";
import { look } from "./fixtures";
import {
  chevron,
  click,
  fallenCells,
  fenceStrips,
  headline,
  hotspots,
  oneWayArrows,
  oneWayNames,
  personPosition,
  rejectionMessage,
  Tool,
  turbulentSpots,
} from "./model";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const stage = stageOf(["vv...", "....S"], { dismissalTick: 5 });
const planning = start(stage);
const running = Result.getOrThrow(apply(planning, Command.Open())) as Extract<Session, { _tag: "Running" }>;
const at = (tick: number, people = running.sim.people) =>
  Session.Running({ ...running, sim: { ...running.sim, tick, people } });

describe("view model: クリック", () => {
  it("stage-flow-place-in-planning: 計画中は選んだ道具を置く", () => {
    expect(click(planning, Tool.Fence(), 3)).toEqual({
      tool: Tool.Fence(),
      command: Command.Toggle({ piece: "fence", cell: 3 }),
    });
    expect(click(planning, Tool.Guard(), 3).command).toEqual(Command.Toggle({ piece: "guard", cell: 3 }));
    expect(click(planning, Tool.MoveGuard({ from: null }), 3).command).toBeNull();
  });

  it("stage-flow-move-guard: 警備員、移動先の順に選ぶと指示になる", () => {
    const opened = Result.getOrThrow(
      apply(Result.getOrThrow(apply(planning, Command.Toggle({ piece: "guard", cell: 5 }))), Command.Open()),
    );
    const picked = click(opened, Tool.MoveGuard({ from: null }), 5);
    expect(picked).toEqual({ tool: Tool.MoveGuard({ from: 5 }), command: null });
    expect(click(opened, picked.tool, 7)).toEqual({
      tool: Tool.MoveGuard({ from: null }),
      command: Command.Intervene({ intervention: Intervention.MoveGuard({ from: 5, to: 7 }) }),
    });
    expect(click(opened, Tool.MoveGuard({ from: null }), 6)).toEqual({
      tool: Tool.MoveGuard({ from: null }),
      command: null,
    });
  });

  it("開場後は柵や警備員の道具では何も起きない", () => {
    expect(click(running, Tool.Fence(), 3).command).toBeNull();
    expect(click(running, Tool.Guard(), 3).command).toBeNull();
  });
});

describe("view model: 表示", () => {
  it("stage-flow-no-intervention-left: 手数が無いことを言葉で伝える", () => {
    expect(rejectionMessage("no-intervention-left", look.wording)).toBe("介入の手数が残っていません");
  });

  it("拒否の理由はどれも別の文になる", () => {
    const all = [
      "wrong-phase",
      "not-placeable",
      "limit-reached",
      "path-blocked",
      "no-intervention-left",
      "no-guard-there",
      "unknown-passage",
      "already-restricted",
      "already-paused",
    ] as const;
    const messages = all.map((r) => rejectionMessage(r, look.wording));
    expect(messages.every((m) => m.length > 0)).toBe(true);
    expect(new Set(messages).size).toBe(all.length);
  });

  it("フェーズごとの見出し", () => {
    expect(headline(planning, look.wording)).toEqual({ title: "テスト 警備計画書", sub: "開場前" });
    expect(headline(at(4), look.wording)).toEqual({ title: "テスト", sub: "演奏中" });
    expect(headline(at(5), look.wording)).toEqual({ title: "テスト", sub: "終演、港への帰宅が始まった" });
    const finished = (outcome: Outcome) => Session.Finished({ stage, sim: running.sim, used: 0, outcome });
    expect(headline(finished(Outcome.Accident()), look.wording)).toEqual({ title: "テスト", sub: "事故が発生した" });
    const score = { speed: 1, satisfaction: 2, cost: 3, total: 2 };
    expect(headline(finished(Outcome.Clear({ score })), look.wording)).toEqual({
      title: "テスト",
      sub: "全員が無事に帰った",
    });
  });

  it.prop("駒は今いるセルと踏み出し先の間にいる", { id: int(0, 5000), progress: int(0, 99) }, ({ id, progress }) => {
    const grid = stage.venue.grid;
    const resting = personPosition(grid, { id, at: 1, toward: null, progress: 0, pace: 30, came: null, bound: false });
    const moving = personPosition(grid, { id, at: 1, toward: 2, progress, pace: 30, came: null, bound: false });
    expect(Math.abs(resting.x - 1.5)).toBeLessThanOrEqual(0.35 + 1e-9);
    expect(Math.abs(resting.y - 0.5)).toBeLessThanOrEqual(0.35 + 1e-9);
    expect(moving.x - resting.x).toBeCloseTo(progress / 100, 9);
    expect(moving.y).toBeCloseTo(resting.y, 9);
  });

  it("同じセルの人は別の場所に立つ", () => {
    const spots = Array.from({ length: 12 }, (_, id) =>
      personPosition(stage.venue.grid, { id, at: 0, toward: null, progress: 0, pace: 30, came: null, bound: false }),
    );
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(12);
  });

  it("立ち位置のずれは黄金比の列で決まる", () => {
    const person = { id: 1, at: 7, toward: 2, progress: 50, pace: 30, came: null, bound: false };
    const spot = personPosition(stage.venue.grid, person);
    expect(spot.x).toBeCloseTo(2.5 + (0.618034 - 0.5) * 0.7, 9);
    expect(spot.y).toBeCloseTo(1.5 - 0.5 + (0.754878 - 0.5) * 0.7, 9);
  });

  it("縦の移動も間を進む", () => {
    const from = personPosition(stage.venue.grid, {
      id: 0,
      at: 0,
      toward: null,
      progress: 0,
      pace: 30,
      came: null,
      bound: false,
    });
    const half = personPosition(stage.venue.grid, {
      id: 0,
      at: 0,
      toward: 5,
      progress: 50,
      pace: 30,
      came: null,
      bound: false,
    });
    expect(half.y - from.y).toBeCloseTo(0.5, 9);
  });

  it("弱すぎる危険は知らせない。最大の 1 割からは知らせる", () => {
    const grid = { width: 10, height: 6 };
    expect(hotspots(grid, new Map([[0, 0.9]]), 10)).toEqual([]);
    expect(hotspots(grid, new Map([[0, 1]]), 10)).toEqual([{ cell: 0, level: 0.1 }]);
  });

  it("stage-result-accident: 危険が長く続く場所から順に、近いものはまとめて知らせる", () => {
    const grid = { width: 30, height: 1 };
    const danger = new Map([
      [0, 3],
      [2, 9],
      [20, 5],
      [27, 1],
    ]);
    expect(hotspots(grid, danger, 10)).toEqual([
      { cell: 2, level: 0.9 },
      { cell: 20, level: 0.5 },
      { cell: 27, level: 0.1 },
    ]);
    expect(hotspots(grid, new Map([[0, 99]]), 10)).toEqual([{ cell: 0, level: 1 }]);
    expect(
      hotspots(
        grid,
        new Map([
          [0, 2],
          [4, 1],
        ]),
        10,
      ),
    ).toHaveLength(1);
    expect(
      hotspots(
        grid,
        new Map([
          [0, 2],
          [5, 1],
        ]),
        10,
      ),
    ).toHaveLength(2);
  });
});

describe("view model: 柵の線", () => {
  const grid = { width: 4, height: 3 };

  it("fence-placement-horizontal, fence-placement-vertical: 横は下の辺、縦は右の辺に沿った細い帯", () => {
    expect(fenceStrips(grid, new Map([[5, "horizontal"]]), 0.5)).toEqual([{ x: 1, y: 1.75, width: 1, height: 0.5 }]);
    expect(fenceStrips(grid, new Map([[5, "vertical"]]), 0.5)).toEqual([{ x: 1.75, y: 1, width: 0.5, height: 1 }]);
  });

  it("fence-placement-corner: L 字は 2 本", () => {
    expect(fenceStrips(grid, new Map([[0, "corner"]]), 0.5)).toEqual([
      { x: 0, y: 0.75, width: 1, height: 0.5 },
      { x: 0.75, y: 0, width: 0.5, height: 1 },
    ]);
  });

  it.prop(
    "帯の数は柵の枚数で、長さは 1 マス",
    { placed: Schema.Array(Schema.Literals(["horizontal", "vertical", "corner"])) },
    ({ placed }) => {
      const fences = new Map(placed.map((shape, cell) => [cell, shape] as const));
      const strips = fenceStrips(grid, fences, 0.2);
      expect(strips).toHaveLength(fenceCount(fences));
      for (const { width, height } of strips) expect([width, height].sort()).toEqual([0.2, 1]);
    },
  );
});

describe("view model: 一方通行の矢印", () => {
  // 横長の通路。行きは東
  const passages = [{ id: "a", name: "橋", cells: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), inbound: "east" as const }];
  const venue = stageOf(["E..........S"], {}, passages).venue;

  it("flow-control-plan-one-way: 指定した通路に、通してよい向きの矢印を両端寄りに 2 つ出す", () => {
    expect(oneWayArrows(venue, new Map([["a", "inbound"]]))).toEqual([
      { x: 3, y: 0.5, heading: "east" },
      { x: 9, y: 0.5, heading: "east" },
    ]);
    expect(oneWayArrows(venue, new Map([["a", "outbound"]]))).toMatchObject([{ heading: "west" }, { heading: "west" }]);
  });

  it("縦長の通路は縦に並べる", () => {
    const lane = [{ id: "a", name: "道", cells: new Set([1, 2, 3, 4, 5]), inbound: "north" as const }];
    const tall = stageOf(["E", ".", ".", ".", ".", ".", "S"], {}, lane).venue;
    expect(oneWayArrows(tall, new Map([["a", "inbound"]]))).toEqual([
      { x: 0.5, y: 2, heading: "north" },
      { x: 0.5, y: 5, heading: "north" },
    ]);
  });

  it("南向きも縦に並べる", () => {
    const lane = [{ id: "a", name: "道", cells: new Set([1, 2, 3, 4, 5]), inbound: "north" as const }];
    const tall = stageOf(["E", ".", ".", ".", ".", ".", "S"], {}, lane).venue;
    expect(oneWayArrows(tall, new Map([["a", "outbound"]]))).toEqual([
      { x: 0.5, y: 2, heading: "south" },
      { x: 0.5, y: 5, heading: "south" },
    ]);
  });

  it("矢じりの羽と先の位置", () => {
    expect(chevron({ x: 10, y: 20, heading: "east" }, 4)).toEqual([
      { x: 8, y: 24 },
      { x: 12, y: 20 },
      { x: 8, y: 16 },
    ]);
    expect(chevron({ x: 10, y: 20, heading: "south" }, 4)).toEqual([
      { x: 6, y: 18 },
      { x: 10, y: 22 },
      { x: 14, y: 18 },
    ]);
  });

  it("flow-control-no-release: すでに出している指定は理由を伝える", () => {
    expect(rejectionMessage("already-one-way", look.wording)).toBe("その通路はもう一方通行です");
    expect(rejectionMessage("already-metered", look.wording)).toBe("入場はもう制限しています");
  });

  it("指定が無ければ矢印は無い", () => {
    expect(oneWayArrows(venue, new Map())).toEqual([]);
  });

  it.prop(
    "矢じりは先が向きの側にあり、軸について対称",
    { x: int(0, 50), y: int(0, 50), heading: Schema.Literals(["north", "south", "east", "west"]) },
    ({ x, y, heading }) => {
      const [left, tip, right] = chevron({ x, y, heading }, 1);
      const [dx, dy] = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[heading] as [number, number];
      expect((tip.x - x) * dx + (tip.y - y) * dy).toBeGreaterThan(0);
      for (const wing of [left, right]) expect((wing.x - x) * dx + (wing.y - y) * dy).toBeLessThan(0);
      expect((left.x + right.x) / 2 - x).toBeCloseTo(((left.x + right.x) / 2 - x) * Math.abs(dx));
      expect((left.y + right.y) / 2 - y).toBeCloseTo(((left.y + right.y) / 2 - y) * Math.abs(dy));
      expect(Math.hypot(tip.x - left.x, tip.y - left.y)).toBeCloseTo(Math.hypot(tip.x - right.x, tip.y - right.y));
    },
  );
});

describe("view model: 帰り道の目印", () => {
  const passages = [
    { id: "a", name: "橋", cells: new Set([1]), inbound: "east" as const },
    { id: "b", name: "谷道", cells: new Set([2]), inbound: "east" as const },
  ];
  const venue = stageOf(["E..S"], {}, passages).venue;

  it("flow-control-plan-one-way: 向きを指定した通路は、元の帰り道の目印を出さない", () => {
    expect(oneWayNames(venue, new Map([["b", "inbound"]]))).toEqual(new Set(["谷道"]));
    expect(oneWayNames(venue, new Map())).toEqual(new Set());
  });
});

describe("view model: 高密度の前兆と事故", () => {
  const grid = { width: 20, height: 1 };
  /** cell へ左右から踏み出した人。ぶつかって乱れる */
  const clash = (cell: number) =>
    Array.from({ length: 8 }, (_, id) => ({
      id,
      at: id % 2 === 0 ? cell - 1 : cell + 1,
      toward: cell,
      progress: 0,
      pace: 30,
      came: null,
      bound: false,
    }));

  it("crowd-danger-turbulence: 乱流の場所を、近いものはまとめて知らせる", () => {
    // 4 歩以内はまとめる
    const people = [...clash(1), ...clash(5), ...clash(15)];
    expect(turbulentSpots(grid, rules, people)).toEqual([1, 15]);
  });

  it("crowd-danger-turbulence: そろって詰まっているだけの場所は知らせない", () => {
    const still = clash(5).map((p) => ({ ...p, at: 5, toward: null }));
    expect(turbulentSpots(grid, rules, still)).toEqual([]);
  });

  it("crowd-danger-domino, crowd-danger-collapse: 倒れ方を言葉で分ける", () => {
    const ended = (accident: Accident) =>
      headline(
        Session.Finished({
          ...running,
          sim: { ...running.sim, accident },
          outcome: Outcome.Accident(),
        }),
        look.wording,
      ).sub;
    expect(ended(Accident.Domino({ cell: 1, fallen: [0] }))).toBe("将棋倒しが発生した");
    expect(ended(Accident.Collapse({ cell: 1, fallen: [0, 2] }))).toBe("群衆なだれが発生した");
  });

  it("crowd-danger-domino: 倒れて見せるのは、転んだ場所と続いて倒れた場所", () => {
    expect(fallenCells(Accident.Domino({ cell: 2, fallen: [1, 0] }))).toEqual(new Set([2, 1, 0]));
    expect(fallenCells(null)).toEqual(new Set());
  });
});
