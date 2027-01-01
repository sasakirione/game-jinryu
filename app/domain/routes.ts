import { isFenced } from "./fence";
import { type CanStep, distanceField, type Field } from "./navigation";
import type { Layout, Stage } from "./stage";

/** 配置と規制から決まる道。どちらかが変わったら作り直す */
export interface Routes {
  readonly canStep: CanStep;
  readonly toExit: Field;
  readonly toViewing: Field;
}

export const routesFor = (stage: Stage, layout: Layout, restricted: ReadonlySet<string>): Routes => {
  const { venue } = stage;
  const closed = venue.passages.filter((p) => restricted.has(p.id));
  const canStep: CanStep = (from, to) =>
    !venue.walls.has(to) &&
    !isFenced(venue.grid, layout.fences, from, to) &&
    closed.every((p) => p.cells.has(from) || !p.cells.has(to));
  return {
    canStep,
    toExit: distanceField(venue.grid, canStep, venue.exits),
    toViewing: distanceField(venue.grid, canStep, venue.viewing),
  };
};
