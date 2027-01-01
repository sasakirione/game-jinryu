// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { bestOf, isUnlocked } from "../domain/campaign";
import { advanceUntil, stageOf } from "../domain/fixtures";
import { Command } from "../domain/session";
import { scenarioOf, scenarios } from "./fixtures";
import { type Game, GameAction, newGame, nextScenario, play } from "./game";
import { Tool } from "./model";
import { Action, type Screen } from "./screen";

const catalog = scenarios("a", "b", "c");
const choose = (game: Game, id: string) => play(game, GameAction.Choose({ id }));
const title = newGame(catalog);
const start = choose(title, "a");
const leave = (game: Game) => play(game, GameAction.Leave());
const screenOf = (game: Game): Screen => Option.getOrThrow(game.screen);
const command = (c: Command) => GameAction.Play({ action: Action.Run({ command: c }) });
const finish = (game: Game) =>
  advanceUntil(
    play(game, command(Command.Open())),
    (g) => screenOf(g).session._tag !== "Running",
    (g) => play(g, command(Command.Tick())),
  );
const advance = (game: Game) => play(game, GameAction.Advance());
const stageId = (game: Game) => screenOf(game).session.stage.id;

describe("game", () => {
  it("stage-campaign-first-is-fireworks: 最初は一覧の先頭の舞台で、後の舞台は閉じている", () => {
    expect(stageId(start)).toBe("a");
    expect(isUnlocked(start.campaign, "b")).toBe(false);
    expect(Option.isNone(nextScenario(start))).toBe(true);
    expect(advance(start)).toBe(start);
  });

  it("stage-campaign-unlock-next: クリアすると次の舞台が開き、進める", () => {
    const cleared = finish(start);
    expect(screenOf(cleared).session).toMatchObject({ outcome: { _tag: "Clear" } });
    expect(isUnlocked(cleared.campaign, "b")).toBe(true);
    expect(Option.map(nextScenario(cleared), (s) => s.stage.id)).toEqual(Option.some("b"));
    const next = advance(cleared);
    expect(screenOf(next)).toMatchObject({ session: { _tag: "Planning" }, tool: Tool.Fence(), message: null });
    expect(stageId(next)).toBe("b");
  });

  it("stage-campaign-different-venues: 次の舞台は、その舞台の見た目で始まる", () => {
    const [first, second] = catalog;
    const other = { ...second!, look: { ...first.look, wording: { ...first.look.wording, show: "別" } } };
    const next = advance(finish(choose(newGame([first, other]), "a")));
    expect(screenOf(next).look).toBe(other.look);
  });

  it("stage-campaign-failure-keeps-locked: 事故で終わると次は閉じたままで、同じ舞台に再挑戦できる", () => {
    // 3 マスが超過密で支え合うので、中央で群衆なだれになる
    const crush = stageOf(["vvvS"], { id: "crush", audience: 27, dismissalTick: 100 });
    const failed = finish(choose(newGame([scenarioOf(crush), catalog[0]]), "crush"));
    expect(screenOf(failed).session).toMatchObject({ outcome: { _tag: "Accident" } });
    expect(Option.isNone(nextScenario(failed))).toBe(true);
    expect(advance(failed)).toBe(failed);
    const retried = play(failed, command(Command.Retry()));
    expect(screenOf(retried).session._tag).toBe("Planning");
    expect(stageId(retried)).toBe("crush");
  });

  it("最後の舞台をクリアしても、その先はない", () => {
    const last = finish(advance(finish(advance(finish(start)))));
    expect(stageId(last)).toBe("c");
    expect(Option.isNone(nextScenario(last))).toBe(true);
  });

  it("stage-select-first-screen: 開いた直後は、どの舞台も始まっていない", () => {
    expect(Option.isNone(title.screen)).toBe(true);
    expect(play(title, command(Command.Open()))).toBe(title);
    expect(advance(title)).toBe(title);
    expect(leave(title)).toBe(title);
  });

  it("stage-select-choose: 遊べる舞台を選ぶと計画フェーズで始まる", () => {
    expect(screenOf(start)).toMatchObject({ session: { _tag: "Planning" }, tool: Tool.Fence(), message: null });
    expect(stageId(start)).toBe("a");
  });

  it("stage-select-locked: 閉じた舞台や知らない舞台は選べない", () => {
    expect(choose(title, "b")).toBe(title);
    expect(choose(title, "zzz")).toBe(title);
  });

  it("遊んでいる途中で、別の舞台には飛べない", () => {
    const cleared = finish(start);
    expect(choose(cleared, "b")).toBe(cleared);
  });

  it("stage-select-back: 計画中と結果の後は戻れて、記録は残り、舞台の状態は捨てる", () => {
    expect(Option.isNone(leave(start).screen)).toBe(true);
    const left = leave(finish(start));
    expect(Option.isNone(left.screen)).toBe(true);
    expect(isUnlocked(left.campaign, "b")).toBe(true);
    expect(screenOf(choose(left, "a")).session).toMatchObject({ _tag: "Planning" });
    expect(stageId(choose(left, "b"))).toBe("b");
  });

  it("stage-select-no-back-while-running: 開場している間は戻れない", () => {
    const running = play(start, command(Command.Open()));
    expect(screenOf(running).session._tag).toBe("Running");
    expect(leave(running)).toBe(running);
  });

  it("stage-select-best-score: クリアすると総合の点が記録される", () => {
    const cleared = finish(start);
    const { session } = screenOf(cleared);
    const score = session._tag === "Finished" && session.outcome._tag === "Clear" ? session.outcome.score.total : null;
    expect(bestOf(cleared.campaign, "a")).toEqual(Option.fromNullishOr(score));
    expect(Option.isSome(bestOf(cleared.campaign, "a"))).toBe(true);
  });

  it("stage-select-saved: 保存した記録を読むと、開いた舞台が元に戻る", () => {
    const text = '{"version":1,"best":[["a",80]]}';
    const restored = play(title, GameAction.Restore({ text }));
    expect(bestOf(restored.campaign, "a")).toEqual(Option.some(80));
    expect(Option.isNone(restored.screen)).toBe(true);
    expect(stageId(choose(restored, "b"))).toBe("b");
  });

  const moves = [
    command(Command.Open()),
    command(Command.Tick()),
    command(Command.Retry()),
    GameAction.Advance(),
    GameAction.Leave(),
    GameAction.Choose({ id: "a" }),
    GameAction.Choose({ id: "b" }),
    GameAction.Choose({ id: "c" }),
  ] as const;

  it.prop(
    "どんな操作列でも、遊んでいる舞台は開いていて、クリアの記録は減らない",
    { picks: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: moves.length - 1 }))) },
    ({ picks }) => {
      // 1 回の Tick では終わらないので、同じ操作を数回ずつ重ねる
      picks
        .flatMap((i) => Array.from({ length: i === 1 ? 20 : 1 }, () => moves[i]!))
        .reduce((game, move) => {
          const after = play(game, move);
          if (Option.isSome(after.screen)) expect(isUnlocked(after.campaign, stageId(after))).toBe(true);
          expect([...game.campaign.best.keys()].every((id) => after.campaign.best.has(id))).toBe(true);
          return after;
        }, title);
    },
  );
});
