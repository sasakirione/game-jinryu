import { Data } from "effect";
import { CELL_UNITS, type Person } from "../domain/crowd";
import type { Accident } from "../domain/fall";
import { type Fences, sidesOf } from "../domain/fence";
import { allowedHeading, type Heading, type OneWays } from "../domain/flow";
import { type Cell, distanceBetween, type Grid, xOf, yOf } from "../domain/grid";
import { phasesBy } from "../domain/phase";
import { Command, Intervention, type PieceKind, type Rejection, type Session } from "../domain/session";
import { type Rules, thresholdsOf } from "../domain/stage";
import type { Rect, Venue } from "../domain/venue";
import { conditionsAt } from "../domain/weather";
import type { Pace } from "./pace";
import type { Point } from "./projection";
import type { Wording } from "./scenery";

export type Tool = Data.TaggedEnum<{
  Fence: {};
  Guard: {};
  Lamp: {};
  Screen: {};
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
  const put = (piece: PieceKind): Click =>
    session._tag === "Planning" ? { tool, command: Command.Toggle({ piece, cell }) } : nothing;
  return Tool.$match(tool, {
    Fence: () => put("fence"),
    Guard: () => put("guard"),
    Lamp: () => put("lamp"),
    Screen: () => put("screen"),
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
  "no-guard": "警備員がいません",
  "already-guiding": "もうその通路へ案内しています",
  "already-clearing": "もう場所を空けるよう誘導しています",
};

export const rejectionMessage = (rejection: Rejection, wording: Wording): string =>
  rejection === "path-blocked" ? wording.pathBlocked : messages[rejection];

const accidentName = (accident: Accident | null): string => {
  if (accident === null) return "事故が発生した";
  return accident._tag === "Domino" ? "将棋倒しが発生した" : "群衆なだれが発生した";
};

export const headline = (
  session: Session,
  wording: Wording,
  pace?: Pace,
): { readonly title: string; readonly sub: string } => {
  const { name } = session.stage;
  if (session._tag === "Planning") return { title: `${name} 警備計画書`, sub: "開場前" };
  if (session._tag === "Finished") {
    const sub = session.outcome._tag === "Accident" ? accidentName(session.sim.accident) : "全員が無事に帰った";
    return { title: name, sub };
  }
  const watching = session.sim.tick < session.stage.dismissalTick;
  const phase = watching ? wording.showing : wording.dismissed;
  const rain = conditionsAt(session.stage.weather, session.sim.tick).umbrellas ? "、雨が降っている" : "";
  const halted = pace === "paused" ? " (一時停止中)" : "";
  return { title: name, sub: `${phase}${rain}${halted}` };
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

export interface Arrow extends Point {
  readonly heading: Heading;
}

/** 通路の長さに対する矢印の位置。中央は通路の名前が使う */
const ARROW_SPOTS = [0.2, 0.8];

/** 一方通行の通路に描く矢印。通してよい向きを指す */
export const oneWayArrows = (venue: Venue, oneWays: OneWays): ReadonlyArray<Arrow> =>
  venue.passages.flatMap(({ id, cells, inbound }) => {
    const direction = oneWays.get(id);
    if (direction === undefined) return [];
    const heading = allowedHeading(inbound, direction);
    const xs = [...cells].map((cell) => xOf(venue.grid, cell));
    const ys = [...cells].map((cell) => yOf(venue.grid, cell));
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const width = Math.max(...xs) + 1 - left;
    const height = Math.max(...ys) + 1 - top;
    const upright = heading === "north" || heading === "south";
    return ARROW_SPOTS.map((spot) => ({
      x: left + width * (upright ? 0.5 : spot),
      y: top + height * (upright ? spot : 0.5),
      heading,
    }));
  });

/** 向きを指定した通路の名前。舞台の背景にある帰り道の目印と打ち消し合うのを避ける */
export const oneWayNames = (venue: Venue, oneWays: OneWays): ReadonlySet<string> =>
  new Set(venue.passages.filter(({ id }) => oneWays.has(id)).map(({ name }) => name));

const aim: Readonly<Record<Heading, Point>> = {
  north: { x: 0, y: -1 },
  south: { x: 0, y: 1 },
  east: { x: 1, y: 0 },
  west: { x: -1, y: 0 },
};

/** 矢じりの折れ線。左の羽、先、右の羽の順 */
export const chevron = ({ x, y, heading }: Arrow, size: number): readonly [Point, Point, Point] => {
  const d = aim[heading];
  const half = { x: d.x * size * 0.5, y: d.y * size * 0.5 };
  const back = { x: x - half.x, y: y - half.y };
  const side = { x: -d.y * size, y: d.x * size };
  return [
    { x: back.x + side.x, y: back.y + side.y },
    { x: x + half.x, y: y + half.y },
    { x: back.x - side.x, y: back.y - side.y },
  ];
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

const ADULTS = ["#f4e7cb", "#e2574a", "#5d9fce", "#f2b84b", "#dfa1ad", "#8fbf9a"];
export const ELDERLY = "#a98bd8";

/** 駒の色と大きさ。連れは同じ色、子どもは小さく、高齢者は色を変える。土地勘は見せない */
export const pieceStyle = ({ profile }: Pick<Person, "id" | "profile">): { color: string; size: number } => ({
  color: profile.age === "elderly" ? ELDERLY : (ADULTS[profile.party % ADULTS.length] as string),
  size: profile.age === "child" ? 0.7 : 1,
});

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

/** 乱流になっている場所。近いものはまとめる */
export const turbulentSpots = (grid: Grid, rules: Rules, people: ReadonlyArray<Person>): ReadonlyArray<Cell> =>
  [...phasesBy(grid, thresholdsOf(rules), people)]
    .filter(([, phase]) => phase === "turbulent")
    .map(([cell]) => cell)
    .reduce<ReadonlyArray<Cell>>(
      (found, cell) =>
        found.some((other) => distanceBetween(grid, other, cell) <= MERGE_DISTANCE)
          ? found
          : // biome-ignore lint/performance/noAccumulatingSpread: まとめた後は数件しか残らないので、不変のまま畳み込む
            [...found, cell],
      [],
    );

/** 人が倒れているセル */
export const fallenCells = (accident: Accident | null): ReadonlySet<Cell> =>
  new Set(accident === null ? [] : [accident.cell, ...accident.fallen]);
