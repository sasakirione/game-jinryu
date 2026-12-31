import { Data } from "effect";
import { type Cell, distanceBetween, type Grid, xOf, yOf } from "../domain/grid";
import { Command, Intervention, type Rejection, remainingInterventions, type Session } from "../domain/session";
import { CELL_UNITS, type Person } from "../domain/crowd";
import type { Point } from "./projection";

export type Tool = Data.TaggedEnum<{
  Fence: {};
  Guard: {};
  /** from が null の間は、移す警備員を選んでいる */
  MoveGuard: { readonly from: Cell | null };
}>;
export const Tool = Data.taggedEnum<Tool>();

export interface Click {
  readonly tool: Tool;
  readonly command: Command | null;
}

export const click = (session: Session, tool: Tool, cell: Cell): Click => {
  const nothing = { tool, command: null };
  return Tool.$match(tool, {
    Fence: () =>
      session._tag === "Planning" ? { tool, command: Command.Toggle({ piece: "fence", cell }) } : nothing,
    Guard: () =>
      session._tag === "Planning" ? { tool, command: Command.Toggle({ piece: "guard", cell }) } : nothing,
    MoveGuard: ({ from }): Click => {
      if (session._tag !== "Running") return nothing;
      if (from === null) {
        return session.sim.layout.guards.includes(cell)
          ? { tool: Tool.MoveGuard({ from: cell }), command: null }
          : nothing;
      }
      return {
        tool: Tool.MoveGuard({ from: null }),
        command: Command.Intervene({ intervention: Intervention.MoveGuard({ from, to: cell }) }),
      };
    },
  });
};

const messages: Readonly<Record<Rejection, string>> = {
  "wrong-phase": "今はその操作はできません",
  "not-placeable": "そこには置けません",
  "limit-reached": "これ以上は置けません",
  "path-blocked": "駅への道が完全に塞がってしまいます",
  "no-intervention-left": "介入の手数が残っていません",
  "no-guard-there": "そこに警備員はいません",
  "unknown-passage": "その通路はありません",
  "already-restricted": "その通路はもう規制しています",
  "already-paused": "入場はもう止めています",
};

export const rejectionMessage = (rejection: Rejection): string => messages[rejection];

export const headline = (session: Session): { readonly title: string; readonly sub: string } => {
  const { name } = session.stage;
  if (session._tag === "Planning") return { title: `${name} 警備計画書`, sub: "開場前" };
  if (session._tag === "Finished") {
    return { title: name, sub: session.outcome._tag === "Accident" ? "事故が発生した" : "全員が無事に帰った" };
  }
  const watching = session.sim.tick < session.stage.fireworksEndTick;
  return { title: name, sub: watching ? "打ち上げ中" : "打ち上げ終了、駅への帰宅が始まった" };
};

/** 画面の下に出す状況 */
export const statusLine = (session: Session): string => {
  if (session._tag === "Planning") {
    const { layout, stage } = session;
    return `柵 ${layout.fences.size}/${stage.limits.fences}　警備員 ${layout.guards.length}/${stage.limits.guards}`;
  }
  const { sim } = session;
  return `会場に ${sim.people.length}人　駅に着いた ${sim.left}人　介入の残り ${remainingInterventions(session)}`;
};

const fraction = (value: number): number => value - Math.floor(value);

/** 駒の立ち位置 (セル単位)。番号から決まるずれで、重なりを避ける */
export const personPosition = (grid: Grid, person: Person): Point => {
  const to = person.toward ?? person.at;
  const t = person.progress / CELL_UNITS;
  // 黄金比による低食い違い量列
  const dx = (fraction(person.id * 0.618034) - 0.5) * 0.7;
  const dy = (fraction(person.id * 0.754878) - 0.5) * 0.7;
  return {
    x: xOf(grid, person.at) + 0.5 + dx + (xOf(grid, to) - xOf(grid, person.at)) * t,
    y: yOf(grid, person.at) + 0.5 + dy + (yOf(grid, to) - yOf(grid, person.at)) * t,
  };
};

export interface Hotspot {
  readonly cell: Cell;
  /** 事故の起こりやすさ。1 で最大の警告 */
  readonly level: number;
}

const MERGE_DISTANCE = 4;
/** 最大の警告のこの割合に満たない場所は知らせない。うるさいと前兆が読めない */
const VISIBLE_LEVEL = 0.1;

export const hotspots = (
  grid: Grid,
  risk: ReadonlyMap<Cell, number>,
  alarmRisk: number,
): ReadonlyArray<Hotspot> =>
  [...risk]
    .filter(([, chance]) => chance >= alarmRisk * VISIBLE_LEVEL)
    .sort(([, a], [, b]) => b - a)
    .reduce<ReadonlyArray<Hotspot>>(
      (found, [cell, chance]) =>
        found.some((h) => distanceBetween(grid, h.cell, cell) <= MERGE_DISTANCE)
          ? found
          : [...found, { cell, level: Math.min(1, chance / alarmRisk) }],
      [],
    );
