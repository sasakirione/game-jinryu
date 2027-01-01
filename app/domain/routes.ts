import { isFenced } from "./fence";
import { againstFlow } from "./flow";
import { type Cell, distanceBetween, sizeOf } from "./grid";
import { type CanStep, distanceField, type Field } from "./navigation";
import type { Layout, Stage } from "./stage";

/** ある条件で歩ける道と、目的地までの歩数 */
export interface Way {
  readonly canStep: CanStep;
  readonly toExit: Field;
  readonly toViewing: Field;
}

/** 配置と規制から決まる道。どちらかが変わったら作り直す */
export interface Routes extends Way {
  /** 通行規制を越える人の道 */
  readonly open: Way;
  /** 通路ごとの、ほかの通路を使わない道 */
  readonly via: ReadonlyMap<string, Way>;
  /** 通行規制している通路のマス */
  readonly closed: ReadonlySet<Cell>;
  /** そのすぐ外側。ここで待たされると越えたくなる */
  readonly nearClosed: ReadonlySet<Cell>;
}

const NEAR_REACH = 3;

export const routesFor = (stage: Stage, layout: Layout, restricted: ReadonlySet<string>): Routes => {
  const { venue } = stage;
  const closed = venue.passages.filter((p) => restricted.has(p.id));
  const oneWays = venue.passages.flatMap((p) => {
    const direction = layout.oneWays.get(p.id);
    return direction === undefined ? [] : [{ ...p, direction }];
  });
  const physical: CanStep = (from, to) =>
    !venue.walls.has(to) &&
    !isFenced(venue.grid, layout.fences, from, to) &&
    oneWays.every((p) => !againstFlow(venue.grid, p, from, to));
  const canStep: CanStep = (from, to) =>
    physical(from, to) && closed.every((p) => p.cells.has(from) || !p.cells.has(to));
  const wayOf = (step: CanStep): Way => ({
    canStep: step,
    toExit: distanceField(venue.grid, step, venue.exits),
    toViewing: distanceField(venue.grid, step, venue.viewing),
  });
  const base = wayOf(canStep);
  const via = new Map(
    venue.passages.map(({ id }) => {
      const others = venue.passages.filter((p) => p.id !== id);
      return [id, wayOf((from, to) => canStep(from, to) && others.every((p) => p.cells.has(from) || !p.cells.has(to)))];
    }),
  );
  const shut = new Set(closed.flatMap((p) => [...p.cells]));
  const nearClosed = new Set(
    Array.from({ length: sizeOf(venue.grid) }, (_, cell) => cell).filter(
      (cell) => !shut.has(cell) && [...shut].some((s) => distanceBetween(venue.grid, cell, s) <= NEAR_REACH),
    ),
  );
  // Stryker disable next-line ConditionalExpression: 等価。規制が無ければ同じ道になるので、計算を省くだけ
  const open = closed.length === 0 ? base : wayOf(physical);
  return { ...base, open, via, closed: shut, nearClosed };
};
