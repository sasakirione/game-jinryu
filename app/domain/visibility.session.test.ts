// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import { advanceUntil, stageOf } from "./fixtures";
import { apply, Command, type PieceKind, Session, start } from "./session";

const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

// 0 E . v . S
// 5 . # . . .
const stage = stageOf(["E.v.S", ".#..."], {
  audience: 1,
  limits: { fences: 0, guards: 0, lamps: 2, screens: 2 },
});

const ok = (session: Session, command: Command): Session => Result.getOrThrow(apply(session, command));
const toggle = (piece: PieceKind, cell: number) => Command.Toggle({ piece, cell });
const rejection = (session: Session, command: Command): string => {
  const result = apply(session, command);
  return Result.isFailure(result) ? result.failure : "accepted";
};
const layoutOf = (session: Session) => (session._tag === "Planning" ? session.layout : session.sim.layout);

describe.each([
  ["visibility-player-lighting: 照明", "lamp", "lamps"],
  ["visibility-screen-stops-watchers: 目隠し", "screen", "screens"],
] as const)("%s", (_, piece, key) => {
  it("計画フェーズで置けて、もう一度押すと取り除く", () => {
    const placed = ok(start(stage), toggle(piece, 1));
    expect(layoutOf(placed)[key]).toEqual([1]);
    expect(layoutOf(ok(placed, toggle(piece, 1)))[key]).toEqual([]);
  });

  it("舞台の枚数の上限まで置ける", () => {
    const full = ok(ok(start(stage), toggle(piece, 1)), toggle(piece, 3));
    expect(rejection(full, toggle(piece, 5))).toBe("limit-reached");
  });

  it.each([
    ["建物", 6],
    ["入口", 0],
    ["出口", 4],
    ["盤の外", 10],
    ["盤の手前", -1],
  ])("%sには置けない", (_, cell) => {
    expect(rejection(start(stage), toggle(piece, cell))).toBe("not-placeable");
  });

  it("開場後は置けない", () => {
    expect(rejection(ok(start(stage), Command.Open()), toggle(piece, 1))).toBe("wrong-phase");
  });

  it("置いても評価は下がらない", () => {
    const finish = (planning: Session) =>
      advanceUntil(
        ok(planning, Command.Open()),
        (s) => s._tag !== "Running",
        (s) => ok(s, Command.Tick()),
      );
    const scoreOf = (session: Session) =>
      Session.$match(session, {
        Planning: () => null,
        Running: () => null,
        Finished: ({ outcome }) => (outcome._tag === "Clear" ? outcome.score : null),
      });
    const plain = scoreOf(finish(start(stage)));
    expect(plain).not.toBeNull();
    expect(scoreOf(finish(ok(start(stage), toggle(piece, 5))))).toEqual(plain);
  });

  it.prop("何度押しても、上限を超えず重複しない", { cells: Schema.Array(int(0, 9)) }, ({ cells }) => {
    const session = cells.reduce<Session>(
      (s, cell) => Result.getOrElse(apply(s, toggle(piece, cell)), () => s),
      start(stage),
    );
    const placed = layoutOf(session)[key];
    expect(placed.length).toBeLessThanOrEqual(2);
    expect(new Set(placed).size).toBe(placed.length);
  });
});

describe("置ける場所の違い", () => {
  it("照明は観覧場所にも置けるが、目隠しは置けない", () => {
    expect(rejection(start(stage), toggle("lamp", 2))).toBe("accepted");
    expect(rejection(start(stage), toggle("screen", 2))).toBe("not-placeable");
  });

  it("警備員と同じマスに置ける", () => {
    const roomy = { ...stage, limits: { fences: 0, guards: 1, lamps: 1, screens: 1 } };
    const all = (["guard", "lamp", "screen"] as const).reduce((s, piece) => ok(s, toggle(piece, 1)), start(roomy));
    expect(layoutOf(all)).toMatchObject({ guards: [1], lamps: [1], screens: [1] });
  });
});
