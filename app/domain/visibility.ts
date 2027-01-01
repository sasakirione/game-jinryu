/* 明るさ、煙、人垣で決まる見通し。根拠は specs/visibility.yaml、数値は仮値 */
import type { Heading } from "./flow";
import { type Cell, distanceBetween, type Grid, xOf, yOf } from "./grid";
import { canSee } from "./sight";
import type { Layout, Stage } from "./stage";

/** 風下へ広がる煙。風上の端から ticksPerCell 刻ごとに 1 セル進み、reach セルで止まる */
export interface Smoke {
  readonly toward: Heading;
  readonly startTick: number;
  readonly ticksPerCell: number;
  readonly reach: number;
}

/** 見上げる催し (花火など)。数値は仮値 */
export interface ShowView {
  /** 催しが見える方角 */
  readonly toward: Heading;
  /** 視線をさえぎる建物 */
  readonly obstructions: ReadonlySet<Cell>;
  /** 催しの方角のこのセル数までの建物と人が邪魔になる */
  readonly reach: number;
  /** reach の中にこの人数がいると、人垣で見えにくい */
  readonly peopleWall: number;
  /** 見えにくい観客が詰め寄るとき、1 セルに入ろうとする上限 */
  readonly crush: number;
  /** 歩いている人が立ち止まって見上げる、見晴らしのよい所 */
  readonly vistas: ReadonlySet<Cell>;
  /** 見晴らしのよい所で立ち止まる人の割合 */
  readonly watcherShare: number;
  /** 目隠し 1 つが隠す歩数 */
  readonly screenRadius: number;
}

export interface Visibility {
  /** この刻から暗くなる。暮れない舞台は無限大 */
  readonly duskTick: number;
  /** 街灯などで元から明るい場所 */
  readonly litCells: ReadonlySet<Cell>;
  /** 照明 1 つが明るくする歩数 */
  readonly lampRadius: number;
  /** 明るい所の距離は Rules.sightRadius */
  readonly darkSight: number;
  readonly smokeSight: number;
  /** 暗い所で、明るい所の何 % の速さで歩くか */
  readonly darkPacePercent: number;
  /** 暗い所で事故の確率に掛ける倍率 */
  readonly darkTrip: number;
  readonly smoke: Smoke | null;
  /** この人数が詰まったセルは、向こうを見通せない */
  readonly blockingCrowd: number;
  /** 土地勘のある来場者の割合 */
  readonly localShare: number;
  /** 暗がりの分かれ道で迷った人が、1 刻に立ち止まる割合と周りについていく割合 */
  readonly hesitate: number;
  readonly follow: number;
  readonly show: ShowView | null;
}

export const isDark = (stage: Stage, layout: Layout, tick: number, cell: Cell): boolean => {
  const { duskTick, litCells, lampRadius } = stage.visibility;
  return (
    tick >= duskTick &&
    !litCells.has(cell) &&
    !layout.lamps.some((lamp) => distanceBetween(stage.venue.grid, lamp, cell) <= lampRadius)
  );
};

/** 風上の端から何セル目か */
const depthFrom: Readonly<Record<Heading, (grid: Grid, cell: Cell) => number>> = {
  south: (grid, cell) => yOf(grid, cell),
  north: (grid, cell) => grid.height - 1 - yOf(grid, cell),
  east: (grid, cell) => xOf(grid, cell),
  west: (grid, cell) => grid.width - 1 - xOf(grid, cell),
};

export const isSmoky = (stage: Stage, tick: number, cell: Cell): boolean => {
  const { smoke } = stage.visibility;
  if (smoke === null) return false;
  const front = Math.min(smoke.reach, Math.floor((tick - smoke.startTick) / smoke.ticksPerCell));
  return depthFrom[smoke.toward](stage.venue.grid, cell) < front;
};

export const sightRange = (stage: Stage, layout: Layout, tick: number, cell: Cell): number => {
  const { darkSight, smokeSight } = stage.visibility;
  return Math.min(
    stage.rules.sightRadius,
    isDark(stage, layout, tick, cell) ? darkSight : Number.POSITIVE_INFINITY,
    isSmoky(stage, tick, cell) ? smokeSight : Number.POSITIVE_INFINITY,
  );
};

export const paceIn = (stage: Stage, layout: Layout, tick: number, cell: Cell, pace: number): number =>
  isDark(stage, layout, tick, cell)
    ? Math.max(1, Math.floor((pace * stage.visibility.darkPacePercent) / 100))
    : pace;

/** 向こうが見通せないほど人が詰まったセル */
export const denseCells = (density: ReadonlyMap<Cell, number>, blocking: number): ReadonlySet<Cell> =>
  new Set([...density].filter(([, count]) => count >= blocking).map(([cell]) => cell));

/** range 以内で、間に人垣が無ければ見える */
export const seesThrough = (grid: Grid, dense: ReadonlySet<Cell>, a: Cell, b: Cell, range: number): boolean =>
  canSee(grid, dense, a, b, range);
