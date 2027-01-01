/* 右の欄 (凡例と本部の進行表) に出す値 */
import { fenceCount } from "../domain/fence";
import type { Direction } from "../domain/flow";
import { Command, Intervention, type Outcome, remainingInterventions, type Session } from "../domain/session";
import { pendingOf } from "../domain/simulation";
import type { Stage } from "../domain/stage";
import type { Venue } from "../domain/venue";
import { conditionsAt, type Heat, heatOf, type Weather } from "../domain/weather";
import { Tool } from "./model";

type Planning = Extract<Session, { _tag: "Planning" }>;
type Running = Extract<Session, { _tag: "Running" }>;
type Opened = Exclude<Session, Planning>;

export interface Stock {
  readonly tool: Tool;
  readonly name: string;
  readonly placed: number;
  readonly limit: number;
}

export const stockOf = ({ stage, layout }: Planning): ReadonlyArray<Stock> => [
  { tool: Tool.Fence(), name: "柵", placed: fenceCount(layout.fences), limit: stage.limits.fences },
  { tool: Tool.Guard(), name: "警備員", placed: layout.guards.length, limit: stage.limits.guards },
  // 照明と目隠しは、持っている舞台だけ出す
  ...[
    { tool: Tool.Lamp(), name: "照明", placed: layout.lamps.length, limit: stage.limits.lamps },
    { tool: Tool.Screen(), name: "目隠し", placed: layout.screens.length, limit: stage.limits.screens },
  ].filter(({ limit }) => limit > 0),
];

/** 手数 1 つにつき 1 つの印。true はまだ使える */
export const handsOf = (session: Running): ReadonlyArray<boolean> =>
  Array.from({ length: session.stage.interventions }, (_, i) => i < remainingInterventions(session));

export interface Order {
  readonly id: string;
  readonly label: string;
  readonly done: boolean;
  readonly intervention: Intervention;
}

const directions: ReadonlyArray<Direction> = ["inbound", "outbound"];
const only: Readonly<Record<Direction, string>> = { inbound: "行き専用", outbound: "帰り専用" };

/** 通路の向きの指令。一度出したら、出した向きだけを見せる */
const oneWayOrders = (passage: string, name: string, current: Direction | undefined): ReadonlyArray<Order> =>
  (current === undefined ? directions : [current]).map((direction) => ({
    id: `${passage}-${direction}`,
    label: current === undefined ? `${name}を${only[direction]}に` : `${name}は${only[direction]}`,
    done: current !== undefined,
    intervention: Intervention.OneWay({ passage, direction }),
  }));

/** 警備員がいるときだけ出せる指令 */
const guardOrders = (
  passages: Venue["passages"],
  { layout, guiding, clearing }: Running["sim"],
): ReadonlyArray<Order> =>
  layout.guards.length === 0
    ? []
    : [
        ...passages.map(({ id, name }) => ({
          id: `${id}-guide`,
          label: guiding === id ? `${name}へ案内中` : `${name}へ案内`,
          done: guiding === id,
          intervention: Intervention.Guide({ passage: id }),
        })),
        {
          id: "clear",
          label: clearing === null ? "警備員の周りを空ける" : "場所を空けるよう誘導中",
          done: clearing !== null,
          intervention: Intervention.ClearSpots(),
        },
      ];

export const ordersOf = ({ stage, sim }: Running): ReadonlyArray<Order> => [
  ...stage.venue.passages.flatMap(({ id, name }) => {
    const done = sim.restricted.has(id);
    return [
      {
        id,
        label: done ? `${name}は規制中` : `${name}を規制`,
        done,
        intervention: Intervention.Restrict({ passage: id }),
      },
      ...oneWayOrders(id, name, sim.layout.oneWays.get(id)),
    ];
  }),
  {
    id: "meter",
    label: sim.layout.metered ? "入場は制限中" : "入場を制限",
    done: sim.layout.metered,
    intervention: Intervention.Meter(),
  },
  {
    id: "entry",
    label: sim.entryPaused ? "入場は停止中" : "入場を停止",
    done: sim.entryPaused,
    intervention: Intervention.PauseEntry(),
  },
  ...guardOrders(stage.venue.passages, sim),
];

export interface Flow {
  readonly id: string;
  readonly label: string;
  readonly pressed: boolean;
  readonly command: Command;
}

/** 計画中の流れの指定。名前は今の指定を表す */
export const flowsOf = ({ stage, layout }: Planning): ReadonlyArray<Flow> => [
  ...stage.venue.passages.map(({ id, name }) => {
    const direction = layout.oneWays.get(id);
    return {
      id,
      label: `${name}: ${direction === undefined ? "両方向" : only[direction]}`,
      pressed: direction !== undefined,
      command: Command.ToggleOneWay({ passage: id }),
    };
  }),
  {
    id: "meter",
    label: layout.metered ? "入場: 少しずつ" : "入場: 制限なし",
    pressed: layout.metered,
    command: Command.ToggleMeter(),
  },
];

export interface Progress {
  /** 催しの経過。0〜1 */
  readonly show: number;
  readonly present: number;
  readonly home: number;
  /** 会場に来る人の総数。帰った人を含む */
  readonly expected: number;
}

export const progressOf = ({ stage, sim }: Opened): Progress => ({
  show: sim.tick >= stage.dismissalTick ? 1 : sim.tick / stage.dismissalTick,
  present: sim.people.length,
  home: sim.left,
  expected: sim.left + sim.people.length + pendingOf(stage, sim),
});

export const verdictOf = (outcome: Outcome): "無事故" | "事故" => (outcome._tag === "Accident" ? "事故" : "無事故");

export interface Forecast {
  readonly label: string;
  readonly value: string;
}

const heatNames: Readonly<Record<Heat, string>> = {
  caution: "注意",
  warning: "警戒",
  severe: "厳重警戒",
  danger: "危険",
};

const skyOf = ({ sky, cloudburst }: Weather): string => {
  if (sky === "rain") return "雨";
  return cloudburst === null ? "晴れ" : "晴れ、途中で急な強い雨";
};

/** 警備計画書に載せる天気の予報 */
export const forecastOf = ({ weather }: Pick<Stage, "weather">): ReadonlyArray<Forecast> => [
  { label: "天気", value: skyOf(weather) },
  { label: "暑さ", value: `${heatNames[heatOf(weather.wbgt)]} (暑さ指数 ${weather.wbgt})` },
  ...(conditionsAt(weather, 0).surface === "frozen" ? [{ label: "路面", value: "凍結" }] : []),
];
