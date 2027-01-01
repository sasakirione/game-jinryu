import type { Cell } from "../domain/grid";
import { standard } from "../domain/profile";
import type { Stage } from "../domain/stage";
import { flat } from "../domain/terrain";
import { cellsIn, type Passage, type Rect, type Venue } from "../domain/venue";
import { type Scenario, Spectacle } from "../view/scenery";

/** 1 セルは見本 (docs/mockups) の座標で 2 四方 */
export const grid = { width: 50, height: 36 };

export const river: Rect = { x: 0, y: 0, width: 50, height: 6 };
export const viewingArea: Rect = { x: 3, y: 8, width: 44, height: 8 };
export const block: Rect = { x: 0, y: 20, width: 50, height: 9 };
export const station: Rect = { x: 18, y: 33, width: 14, height: 3 };

export const streets = [
  { id: "west", name: "西通り", x: 9, width: 4 },
  { id: "central", name: "中央通り", x: 23, width: 4 },
  { id: "east", name: "東通り", x: 38, width: 3 },
] as const;

const cells = (rect: Rect): ReadonlyArray<Cell> => cellsIn(grid, rect);

const passages: ReadonlyArray<Passage> = streets.map(({ id, name, x, width }) => ({
  id,
  name,
  cells: new Set(cells({ x, width, y: block.y, height: block.height })),
  // 会場は北、駅は南
  inbound: "north",
}));

const open = new Set(passages.flatMap((p) => [...p.cells]));
const south: Rect = { x: 0, y: station.y, width: grid.width, height: station.height };

const venue: Venue = {
  grid,
  walls: new Set([...cells(river), ...cells(block).filter((c) => !open.has(c)), ...cells(south)]),
  exits: cells({ x: station.x, y: station.y - 1, width: station.width, height: 1 }),
  viewing: cells(viewingArea),
  entries: cells({ x: 0, y: 17, width: 1, height: 1 }).concat(cells({ x: grid.width - 1, y: 17, width: 1, height: 1 })),
  passages,
  terrain: flat,
  // 観覧エリアの手前の通りと、入口からの道の両端は、花火がよく見える。入口の脇まで含めると、入った人が積み上がる
  lookouts: new Set([
    ...cells({ x: viewingArea.x, y: 17, width: viewingArea.width, height: 3 }),
    ...[4, 41].flatMap((x) => cells({ x, width: 5, y: viewingArea.y + viewingArea.height, height: 4 })),
  ]),
};

/** 数値はすべて仮値。触りながら調整する */
export const fireworks: Stage = {
  id: "fireworks",
  name: "花火大会",
  seed: 20261231,
  mix: standard,
  venue,
  audience: 500,
  arrivals: { everyTicks: 2, total: 100 },
  dismissalTick: 100,
  inboundUntil: 0,
  interventions: 3,
  limits: { fences: 24, guards: 6, lamps: 6, screens: 4 },
  rules: {
    hazard: {
      onsetDensity: 5,
      collapseDensity: 10,
      ratePerTick: 3e-7,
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
  weather: { sky: "clear", wbgt: 29, frozen: false, cloudburst: 80 },
  visibility: {
    // 打ち上げの途中で日が暮れる
    duskTick: 50,
    // 観覧エリアと中央通り、駅前だけに明かりがある。脇の通りは暗い
    litCells: new Set([
      ...cells(viewingArea),
      ...cells({ x: streets[1].x, width: streets[1].width, y: block.y, height: station.y - block.y }),
      ...cells({ x: station.x, width: station.width, y: block.y + block.height, height: 4 }),
    ]),
    lampRadius: 4,
    darkSight: 5,
    smokeSight: 3,
    darkPacePercent: 90,
    darkTrip: 1.2,
    // 川からの風で、打ち上げの煙が観覧エリアの手前まで流れる
    smoke: { toward: "south", startTick: 30, ticksPerCell: 6, reach: 11 },
    blockingCrowd: 5,
    hesitate: 0.2,
    follow: 0.3,
    show: {
      toward: "north",
      obstructions: new Set(cells(block).filter((c) => !open.has(c))),
      reach: 3,
      peopleWall: 9,
      crush: 2,
      screenRadius: 2,
    },
  },
};

export const fireworksScenario: Scenario = {
  stage: fireworks,
  look: {
    summary: "夏の夜。打ち上げが終わると、観客が一斉に駅へ向かう。",
    wording: {
      show: "打ち上げ",
      showing: "打ち上げ中",
      dismissed: "打ち上げ終了、駅への帰宅が始まった",
      arrived: "駅に着いた",
      pathBlocked: "駅への道が完全に塞がってしまいます",
    },
    scenery: {
      palette: { ground: "#77726c", gathering: "#56705a" },
      floors: [],
      crossings: [],
      stalls: [],
      waters: [{ rect: river, label: "川 (打ち上げ場所)", ripples: [1.2, 2.6, 4.4] }],
      gatherings: [{ rect: viewingArea, label: "観覧エリア" }],
      // 帰り道は駅 (南) へ向かう
      towns: [{ rect: block, roads: streets.map(({ name, x, width }) => ({ name, x, width, heading: "south" })) }],
      gates: [{ rect: station, label: "駅" }],
      spectacle: Spectacle.Fireworks({ bursts: [12, 25, 37].map((x) => ({ x, y: 2 })) }),
    },
  },
};
