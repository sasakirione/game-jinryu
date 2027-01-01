/*
 * 見え方で変わる来場者の判断: 土地勘、暗がりの迷い、花火の見物。
 * pedestrian-behavior の仕様を待たずに、視界に要る分だけを持つ
 */
import type { Person } from "./crowd";
import { headingBetween } from "./flow";
import { type Cell, distanceBetween, type Grid, neighbors, xOf, yOf } from "./grid";
import { drawAt } from "./hazard";
import type { CanStep, Field } from "./navigation";
import type { Layout, Stage } from "./stage";
import type { ShowView } from "./visibility";

/** 抽選の系列を、事故や歩く速さと分ける */
const LOCAL = 0x10ca1;
const WANDER = 0x3a7de;
const WATCH = 0x5ee;

export const isLocal = (stage: Stage, id: number): boolean =>
  // Stryker disable next-line EqualityOperator: 等価とみなす。抽選値が割合にちょうど一致するのは 2^-32 の偶然
  drawAt(stage.seed ^ LOCAL, 0, id) < stage.visibility.localShare;

export const isFork = (grid: Grid, canStep: CanStep, field: Field, at: Cell): boolean =>
  neighbors(grid, at).filter((n) => canStep(at, n) && (field[n] as number) < (field[at] as number)).length >= 2;

/** at と隣にいる歩行者の多くが向かう向きへ、at から一歩ずれた先 */
export const leaningOf = (grid: Grid, people: ReadonlyArray<Person>, at: Cell): Cell | null => {
  const headings = people
    .filter((p): p is Person & { readonly toward: Cell } => p.toward !== null && distanceBetween(grid, p.at, at) <= 1)
    .map((p) => headingBetween(grid, p.at, p.toward));
  const votes = (cell: Cell) => headings.filter((h) => h === headingBetween(grid, at, cell)).length;
  const [best] = neighbors(grid, at)
    .filter((n) => votes(n) > 0)
    .sort((a, b) => votes(b) - votes(a));
  return best ?? null;
};

export type Wandering = "hesitate" | "follow" | "decide";

export const wanderingOf = (stage: Stage, tick: number, id: number): Wandering => {
  const { hesitate, follow } = stage.visibility;
  const draw = drawAt(stage.seed ^ WANDER, tick, id);
  // Stryker disable next-line EqualityOperator: 等価とみなす。抽選値が割合にちょうど一致するのは 2^-32 の偶然
  if (draw < hesitate) return "hesitate";
  // Stryker disable next-line EqualityOperator: 等価とみなす。抽選値が割合にちょうど一致するのは 2^-32 の偶然
  return draw < hesitate + follow ? "follow" : "decide";
};

export const isScreened = (stage: Stage, layout: Layout, cell: Cell): boolean => {
  const { show } = stage.visibility;
  return (
    show !== null &&
    layout.screens.some((screen) => distanceBetween(stage.venue.grid, screen, cell) <= show.screenRadius)
  );
};

/** cell から催しの方角へ順に並ぶ reach 個までのセル */
const toShow = (grid: Grid, { toward, reach }: ShowView, cell: Cell): ReadonlyArray<Cell> => {
  const [dx, dy] = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[toward] as [number, number];
  return (
    Array.from({ length: reach }, (_, i) => ({
      x: xOf(grid, cell) + dx * (i + 1),
      y: yOf(grid, cell) + dy * (i + 1),
    }))
      // 上下にはみ出た番号には人も建物も無いので、除くのは行をまたぐ左右だけ
      .filter(({ x }) => x >= 0 && x < grid.width)
      .map(({ x, y }) => y * grid.width + x)
  );
};

export const hasGoodView = (stage: Stage, density: ReadonlyMap<Cell, number>, cell: Cell): boolean => {
  const { show } = stage.visibility;
  if (show === null) return false;
  const ahead = toShow(stage.venue.grid, show, cell);
  const people = ahead.reduce((sum, c) => sum + (density.get(c) ?? 0), 0);
  return people < show.peopleWall && !ahead.some((c) => show.obstructions.has(c));
};

export const isWatching = (stage: Stage, layout: Layout, tick: number, { id, at }: Person): boolean => {
  const { show } = stage.visibility;
  return (
    show !== null &&
    tick < stage.dismissalTick &&
    show.vistas.has(at) &&
    !isScreened(stage, layout, at) &&
    // Stryker disable next-line EqualityOperator: 等価とみなす。抽選値が割合にちょうど一致するのは 2^-32 の偶然
    drawAt(stage.seed ^ WATCH, 0, id) < show.watcherShare
  );
};

/** 見えにくい観客の移る先。見える隣が無ければ、催しの方へ詰める */
export const betterViewFrom = (
  stage: Stage,
  density: ReadonlyMap<Cell, number>,
  canMoveTo: (cell: Cell) => boolean,
  at: Cell,
): Cell | null => {
  const { show } = stage.visibility;
  if (show === null || hasGoodView(stage, density, at)) return null;
  const open = neighbors(stage.venue.grid, at).filter((n) => canMoveTo(n) && (density.get(n) ?? 0) < show.crush);
  const [clear] = open
    .filter((n) => hasGoodView(stage, density, n))
    .sort((a, b) => (density.get(a) ?? 0) - (density.get(b) ?? 0));
  const [front] = toShow(stage.venue.grid, show, at);
  return clear ?? open.find((n) => n === front) ?? null;
};
