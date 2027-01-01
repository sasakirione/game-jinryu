/* 右の欄 (凡例と本部の進行表) に出す値 */
import { fenceCount } from "../domain/fence";
import { Intervention, type Outcome, remainingInterventions, type Session } from "../domain/session";
import { pendingOf } from "../domain/simulation";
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

export const ordersOf = ({ stage, sim }: Running): ReadonlyArray<Order> => [
  ...stage.venue.passages.map(({ id, name }) => {
    const done = sim.restricted.has(id);
    return {
      id,
      label: done ? `${name}は規制中` : `${name}を規制`,
      done,
      intervention: Intervention.Restrict({ passage: id }),
    };
  }),
  {
    id: "entry",
    label: sim.entryPaused ? "入場は停止中" : "入場を停止",
    done: sim.entryPaused,
    intervention: Intervention.PauseEntry(),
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
