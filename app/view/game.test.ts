// @effect/vitest と Schema 由来の Arbitrary は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { isUnlocked } from "../domain/campaign";
import { advanceUntil, stageOf } from "../domain/fixtures";
import { Command } from "../domain/session";
import { scenarioOf, scenarios } from "./fixtures";
import { type Game, GameAction, newGame, nextScenario, play } from "./game";
import { Tool } from "./model";
import { Action } from "./screen";

const catalog = scenarios("a", "b", "c");
const start = newGame(catalog);
const command = (c: Command) => GameAction.Play({ action: Action.Run({ command: c }) });
const finish = (game: Game) =>
  advanceUntil(
    play(game, command(Command.Open())),
    (g) => g.screen.session._tag !== "Running",
    (g) => play(g, command(Command.Tick())),
  );
const advance = (game: Game) => play(game, GameAction.Advance());
const stageId = (game: Game) => game.screen.session.stage.id;

describe("game", () => {
  it("stage-campaign-first-is-fireworks: 最初は一覧の先頭の舞台で、後の舞台は閉じている", () => {
    expect(stageId(start)).toBe("a");
    expect(isUnlocked(start.campaign, "b")).toBe(false);
    expect(Option.isNone(nextScenario(start))).toBe(true);
    expect(advance(start)).toBe(start);
  });

  it("stage-campaign-unlock-next: クリアすると次の舞台が開き、進める", () => {
    const cleared = finish(start);
    expect(cleared.screen.session).toMatchObject({ outcome: { _tag: "Clear" } });
    expect(isUnlocked(cleared.campaign, "b")).toBe(true);
    expect(Option.map(nextScenario(cleared), (s) => s.stage.id)).toEqual(Option.some("b"));
    const next = advance(cleared);
    expect(next.screen).toMatchObject({ session: { _tag: "Planning" }, tool: Tool.Fence(), message: null });
    expect(stageId(next)).toBe("b");
  });

  it("stage-campaign-different-venues: 次の舞台は、その舞台の見た目で始まる", () => {
    const [first, second] = catalog;
    const other = { ...second!, look: { ...first.look, wording: { ...first.look.wording, show: "別" } } };
    const next = advance(finish(newGame([first, other])));
    expect(next.screen.look).toBe(other.look);
  });

  it("stage-campaign-failure-keeps-locked: 事故で終わると次は閉じたままで、同じ舞台に再挑戦できる", () => {
    // 3 マスが超過密で支え合うので、中央で群衆なだれになる
    const crush = stageOf(["vvvS"], { id: "crush", audience: 27, dismissalTick: 100 });
    const failed = finish(newGame([scenarioOf(crush), catalog[0]]));
    expect(failed.screen.session).toMatchObject({ outcome: { _tag: "Accident" } });
    expect(Option.isNone(nextScenario(failed))).toBe(true);
    expect(advance(failed)).toBe(failed);
    const retried = play(failed, command(Command.Retry()));
    expect(retried.screen.session._tag).toBe("Planning");
    expect(stageId(retried)).toBe("crush");
  });

  it("最後の舞台をクリアしても、その先はない", () => {
    const last = finish(advance(finish(advance(finish(start)))));
    expect(stageId(last)).toBe("c");
    expect(Option.isNone(nextScenario(last))).toBe(true);
  });

  const moves = [
    command(Command.Open()),
    command(Command.Tick()),
    command(Command.Retry()),
    GameAction.Advance(),
  ] as const;

  it.prop(
    "どんな操作列でも、遊んでいる舞台は開いていて、クリアの記録は減らない",
    { picks: Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 }))) },
    ({ picks }) => {
      // 1 回の Tick では終わらないので、同じ操作を数回ずつ重ねる
      picks
        .flatMap((i) => Array.from({ length: i === 1 ? 20 : 1 }, () => moves[i]!))
        .reduce((game, move) => {
          const after = play(game, move);
          expect(isUnlocked(after.campaign, stageId(after))).toBe(true);
          expect([...game.campaign.cleared].every((id) => after.campaign.cleared.has(id))).toBe(true);
          return after;
        }, start);
    },
  );
});
