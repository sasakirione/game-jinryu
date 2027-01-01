import { Data } from "effect";
import { CELL_UNITS, type Person } from "../domain/crowd";
import { type Fences, sidesOf } from "../domain/fence";
import { type Cell, distanceBetween, type Grid, xOf, yOf } from "../domain/grid";
import { Command, Intervention, type Rejection, type Session } from "../domain/session";
import type { Rect } from "../domain/venue";
import type { Point } from "./projection";
import type { Wording } from "./scenery";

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
    Fence: () => (session._tag === "Planning" ? { tool, command: Command.Toggle({ piece: "fence", cell }) } : nothing),
    Guard: () => (session._tag === "Planning" ? { tool, command: Command.Toggle({ piece: "guard", cell }) } : nothing),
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

const messages: Readonly<Record<Exclude<Rejection, "path-blocked">, string>> = {
  "wrong-phase": "今はその操作はできません",
  "not-placeable": "そこには置けません",
  "limit-reached": "これ以上は置けません",
  "no-intervention-left": "介入の手数が残っていません",
  "no-guard-there": "そこに警備員はいません",
  "unknown-passage": "その通路はありません",
  "already-restricted": "その通路はもう規制しています",
  "already-paused": "入場はもう止めています",
  "already-one-way": "その通路はもう一方通行です",
  "already-metered": "入場はもう制限しています",
};

export const rejectionMessage = (rejection: Rejection, wording: Wording): string =>
  rejection === "path-blocked" ? wording.pathBlocked : messages[rejection];

export const headline = (session: Session, wording: Wording): { readonly title: string; readonly sub: string } => {
  const { name } = session.stage;
  if (session._tag === "Planning") return { title: `${name} 警備計画書`, sub: "開場前" };
  if (session._tag === "Finished") {
    return { title: name, sub: session.outcome._tag === "Accident" ? "事故が発生した" : "全員が無事に帰った" };
  }
  const watching = session.sim.tick < session.stage.dismissalTick;
  return { title: name, sub: watching ? wording.showing : wording.dismissed };
};

/** 柵を描く細い帯 (セル単位)。立っている辺の上に中心を置く */
export const fenceStrips = (grid: Grid, fences: Fences, thickness: number): ReadonlyArray<Rect> =>
  [...fences].flatMap(([cell, shape]) => {
    const x = xOf(grid, cell);
    const y = yOf(grid, cell);
    return sidesOf(shape).map((side) =>
      side === "south"
        ? { x, y: y + 1 - thickness / 2, width: 1, height: thickness }
        : { x: x + 1 - thickness / 2, y, width: thickness, height: 1 },
    );
  });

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

export const hotspots = (grid: Grid, risk: ReadonlyMap<Cell, number>, alarmRisk: number): ReadonlyArray<Hotspot> =>
  [...risk]
    .filter(([, chance]) => chance >= alarmRisk * VISIBLE_LEVEL)
    .sort(([, a], [, b]) => b - a)
    .reduce<ReadonlyArray<Hotspot>>(
      (found, [cell, chance]) =>
        found.some((h) => distanceBetween(grid, h.cell, cell) <= MERGE_DISTANCE)
          ? found
          : // biome-ignore lint/performance/noAccumulatingSpread: 上位の数件しか残らないので、不変のまま畳み込む
            [...found, { cell, level: Math.min(1, chance / alarmRisk) }],
      [],
    );
