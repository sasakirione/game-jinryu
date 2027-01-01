import { occupiedBy, type Person } from "./crowd";
import { isFenced } from "./fence";
import { type Cell, type Grid, neighbors, xOf, yOf } from "./grid";
import { hazardOf, pressureOf, type Velocity } from "./hazard";
import type { Layout, Stage } from "./stage";
import { isGuarded } from "./supervision";
import { footingOf, weightAbove } from "./terrain";
import { isDark } from "./visibility";

/** 事故が起こりうる密度のセルと、それが続いている刻数 */
export const dangerOf = (
  previous: ReadonlyMap<Cell, number>,
  density: ReadonlyMap<Cell, number>,
  onsetDensity: number,
): ReadonlyMap<Cell, number> =>
  new Map(
    [...density].filter(([, count]) => count >= onsetDensity).map(([cell]) => [cell, (previous.get(cell) ?? 0) + 1]),
  );

/**
 * 出発セルの座標。同じセルを占める人は行き先が同じなので、
 * この分散は速度 (行き先 - 出発) の分散に一致する
 */
const originOf = (grid: Grid, person: Person): Velocity => [xOf(grid, person.at), yOf(grid, person.at)];

/** 事故が起こりうるセルごとの、この刻の確率。slip は路面の滑りやすさの倍率で、暗い所はつまずきやすい */
export const risksOf = (
  stage: Stage,
  layout: Layout,
  people: ReadonlyArray<Person>,
  density: ReadonlyMap<Cell, number>,
  danger: ReadonlyMap<Cell, number>,
  slip: number,
  tick: number,
): ReadonlyMap<Cell, number> => {
  const { venue, rules } = stage;
  const occupants = new Map<Cell, Velocity[]>([...danger.keys()].map((cell) => [cell, []]));
  for (const p of people) occupants.get(occupiedBy(p))?.push(originOf(venue.grid, p));
  const fenced = (a: Cell, b: Cell) => isFenced(venue.grid, layout.fences, a, b);
  const packed = (cell: Cell) => danger.has(cell);
  return new Map(
    [...danger].map(([cell, ticks]) => {
      const open = neighbors(venue.grid, cell).filter((n) => !venue.walls.has(n) && !fenced(cell, n));
      const crowdedNeighbors = open.filter(packed).length;
      const chance = hazardOf(rules.hazard, {
        density: density.get(cell) as number,
        ticks,
        pressure: pressureOf(occupants.get(cell) as Velocity[]),
        surrounding: open.length === 0 ? 0 : crowdedNeighbors / open.length,
        guarded: isGuarded(stage, layout, cell),
        footing: footingOf(venue.terrain, cell),
        load: weightAbove(venue.grid, venue.terrain, fenced, packed, cell),
      });
      const trip = isDark(stage, layout, tick, cell) ? stage.visibility.darkTrip : 1;
      return [cell, Math.min(1, chance * slip * trip)];
    }),
  );
};
