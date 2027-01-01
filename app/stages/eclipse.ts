import type { Cell } from "../domain/grid";
import { standard } from "../domain/profile";
import type { Stage } from "../domain/stage";
import { inclineOn } from "../domain/terrain";
import { cellsIn, type Passage, type Rect, type Venue } from "../domain/venue";
import { type Scenario, Spectacle } from "../view/scenery";

export const grid = { width: 50, height: 36 };

export const terminal: Rect = { x: 0, y: 9, width: 7, height: 14 };
export const gorge: Rect = { x: 14, y: 0, width: 20, height: 36 };
/** 橋の床は幅 6、丘側の階段は半分の幅 3。階段は橋から直角に曲がって降りる */
export const deck: Rect = { x: 14, y: 8, width: 18, height: 6 };
export const stairs: Rect = { x: 29, y: 14, width: 3, height: 6 };
export const landing: Rect = { x: 29, y: 20, width: 5, height: 3 };
/** 階段を降りた先に並ぶ屋台。ここで道が狭くなる */
export const stalls: ReadonlyArray<Rect> = [{ x: 32, y: 20, width: 2, height: 1 }];
export const trail: Rect = { x: 14, y: 33, width: 20, height: 3 };
export const hill: Rect = { x: 36, y: 4, width: 12, height: 24 };

const cells = (rect: Rect): ReadonlyArray<Cell> => cellsIn(grid, rect);

const passages: ReadonlyArray<Passage> = [
  { id: "bridge", name: "橋", cells: new Set(cells(deck)), inbound: "east" },
  { id: "trail", name: "谷道", cells: new Set(cells(trail)), inbound: "east" },
];

const open = new Set([deck, stairs, landing, trail].flatMap(cells));
const stalled = new Set(stalls.flatMap(cells));

const venue: Venue = {
  grid,
  walls: new Set([
    ...cells(terminal),
    ...cells(gorge).filter((cell) => !open.has(cell) || stalled.has(cell)),
    ...stalled,
  ]),
  exits: cells({ x: terminal.x + terminal.width, y: terminal.y + 1, width: 1, height: terminal.height - 2 }),
  viewing: cells(hill),
  // 入口はバス乗り場の前。橋に近い側に置く
  entries: cells({ x: terminal.x + terminal.width + 1, y: terminal.y + 1, width: 1, height: 2 }),
  passages,
  // 橋の側が高い。丘から帰る人は上る
  terrain: inclineOn(cells(stairs), { steepness: "stairs", up: "north" }),
  // 橋と階段の上は、空が開けて日食がよく見える
  lookouts: new Set([deck, stairs].flatMap(cells)),
};

/** 数値はすべて仮値。触りながら調整する */
export const eclipse: Stage = {
  id: "eclipse",
  name: "日食観測会",
  seed: 7413,
  mix: standard,
  venue,
  audience: 400,
  arrivals: { everyTicks: 2, total: 200 },
  dismissalTick: 100,
  inboundUntil: 400,
  interventions: 3,
  limits: { fences: 24, guards: 6, lamps: 0, screens: 0 },
  rules: {
    hazard: {
      onsetDensity: 5,
      collapseDensity: 10,
      ratePerTick: 2e-7,
      collapseBoost: 20,
      saturationTicks: 100,
      guardCalm: 0.1,
      alarmRisk: 0.001,
    },
    comfortDensity: 3,
    sightRadius: 8,
    exitPerTick: 4,
    guardRadius: 7,
    capacity: 12,
    orderlyCapacity: 8,
    parTicks: 2400,
    meter: { reach: 36, density: 2 },
    illness: { ratePerTick: 3e-6, recoveryTicks: 40 },
    surge: { wave: { delay: 2, period: 16 }, turbulence: 3, pushDensity: 8, crushCapacity: 15, shoveChance: 0.05 },
  },
  weather: { sky: "clear", wbgt: 5, frozen: false, cloudburst: null },
  visibility: {
    duskTick: Number.POSITIVE_INFINITY,
    litCells: new Set(),
    lampRadius: 3,
    darkSight: 5,
    smokeSight: 3,
    darkPacePercent: 80,
    darkTrip: 2,
    smoke: null,
    blockingCrowd: Number.POSITIVE_INFINITY,
    hesitate: 0,
    follow: 0,
    show: null,
  },
};

export const eclipseScenario: Scenario = {
  stage: eclipse,
  look: {
    summary: "冬の高原の皆既日食。細い階段で、帰る人と来る人がぶつかる。",
    wording: {
      show: "日食",
      showing: "太陽が欠けていく",
      dismissed: "皆既が終わった、帰りのバスへ向かい始めた",
      arrived: "バスに乗った",
      pathBlocked: "バス乗り場への道が完全に塞がってしまいます",
    },
    scenery: {
      palette: { ground: "#8d949c", gathering: "#c3ced8" },
      waters: [{ rect: gorge, label: "渓谷", ripples: [2, 26, 30] }],
      floors: [deck, stairs, landing, trail],
      crossings: passages.map(({ name }, i) => ({ name, rect: i === 0 ? deck : trail, heading: "west" })),
      stalls,
      gatherings: [{ rect: hill, label: "観測の丘" }],
      towns: [],
      gates: [{ rect: terminal, label: "バス乗り場" }],
      spectacle: Spectacle.Eclipse({ sun: { x: 25, y: 4 } }),
    },
  },
};
