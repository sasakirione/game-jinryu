import { type Cell, distanceBetween } from "./grid";
import type { Layout, Stage } from "./stage";

/** 警備員の整理が届くか */
export const isGuarded = (stage: Stage, layout: Layout, cell: Cell): boolean =>
  layout.guards.some((guard) => distanceBetween(stage.venue.grid, guard, cell) <= stage.rules.guardRadius);

export const capacityAt = (stage: Stage, { layout }: { readonly layout: Layout }, cell: Cell): number =>
  isGuarded(stage, layout, cell) ? stage.rules.orderlyCapacity : stage.rules.capacity;
