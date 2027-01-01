import { Data, Result } from "effect";
import type { Cell } from "../domain/grid";
import { apply, type Command, type Session, start } from "../domain/session";
import { click, rejectionMessage, Tool } from "./model";
import type { Pace } from "./pace";
import type { Look, Scenario } from "./scenery";

export interface Screen {
  readonly session: Session;
  readonly tool: Tool;
  readonly message: string | null;
  /** 実行フェーズの時間の速さ */
  readonly pace: Pace;
  /** この舞台の言葉と背景 */
  readonly look: Look;
}

export type Action = Data.TaggedEnum<{
  Run: { readonly command: Command };
  Click: { readonly cell: Cell };
  Select: { readonly tool: Tool };
  Pace: { readonly pace: Pace };
}>;
export const Action = Data.taggedEnum<Action>();

export const initialScreen = ({ stage, look }: Scenario): Screen => ({
  look,
  session: start(stage),
  tool: Tool.Fence(),
  message: null,
  pace: "normal",
});

const toolFor = (before: Session, after: Session, tool: Tool): Tool => {
  if (before._tag === after._tag) return tool;
  if (after._tag === "Planning") return Tool.Fence();
  return Tool.MoveGuard({ from: null });
};

const execute = (screen: Screen, command: Command): Screen => {
  const isTick = command._tag === "Tick";
  if (isTick && screen.pace === "paused") return screen;
  return Result.match(apply(screen.session, command), {
    onSuccess: (session) => {
      const samePhase = session._tag === screen.session._tag;
      return {
        ...screen,
        session,
        tool: toolFor(screen.session, session, screen.tool),
        // 時間が進むだけなら理由を残す。フェーズが変わったら消す
        message: isTick && samePhase ? screen.message : null,
        // 開場や挑戦し直しでは等速から始める
        pace: samePhase ? screen.pace : "normal",
      };
    },
    onFailure: (rejection) =>
      isTick ? screen : { ...screen, message: rejectionMessage(rejection, screen.look.wording) },
  });
};

export const reduce = (screen: Screen, action: Action): Screen =>
  Action.$match(action, {
    Run: ({ command }) => execute(screen, command),
    Select: ({ tool }): Screen => ({ ...screen, tool, message: null }),
    Pace: ({ pace }) => (screen.session._tag === "Running" ? { ...screen, pace } : screen),
    Click: ({ cell }) => {
      const { tool, command } = click(screen.session, screen.tool, cell);
      const selected = { ...screen, tool };
      return command === null ? selected : execute(selected, command);
    },
  });
