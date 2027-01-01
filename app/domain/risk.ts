import type { Person } from "./crowd";
import { isFenced } from "./fence";
import { type Cell, neighbors } from "./grid";
import { hazardOf, pressureOf, type Velocity } from "./hazard";
import { velocitiesByCell } from "./phase";
import type { Layout, Stage } from "./stage";
import { isGuarded } from "./supervision";

/** 事故が起こりうる密度のセルと、それが続いている刻数 */
export const dangerOf = (
  previous: ReadonlyMap<Cell, number>,
  density: ReadonlyMap<Cell, number>,
  onsetDensity: number,
): ReadonlyMap<Cell, number> =>
  new Map(
    [...density].filter(([, count]) => count >= onsetDensity).map(([cell]) => [cell, (previous.get(cell) ?? 0) + 1]),
  );

/** 事故が起こりうるセルごとの、この刻の確率 */
export const risksOf = (
  stage: Stage,
  layout: Layout,
  people: ReadonlyArray<Person>,
  density: ReadonlyMap<Cell, number>,
  danger: ReadonlyMap<Cell, number>,
): ReadonlyMap<Cell, number> => {
  const { venue, rules } = stage;
  const occupants = velocitiesByCell(venue.grid, people);
  return new Map(
    [...danger].map(([cell, ticks]) => {
      const open = neighbors(venue.grid, cell).filter(
        (n) => !venue.walls.has(n) && !isFenced(venue.grid, layout.fences, cell, n),
      );
      const packed = open.filter((n) => danger.has(n)).length;
      return [
        cell,
        hazardOf(rules.hazard, {
          density: density.get(cell) as number,
          ticks,
          pressure: pressureOf(occupants.get(cell) as Velocity[]),
          surrounding: open.length === 0 ? 0 : packed / open.length,
          guarded: isGuarded(stage, layout, cell),
        }),
      ];
    }),
  );
};
