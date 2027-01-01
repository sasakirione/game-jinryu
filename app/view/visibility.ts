/* 図面と模型で塗る、暗がりと煙のセル */
import { type Cell, sizeOf } from "../domain/grid";
import type { Layout, Stage } from "../domain/stage";
import { isDark, isSmoky } from "../domain/visibility";

/** 建物を除く、条件に合うセル */
const openCells = (stage: Stage, holds: (cell: Cell) => boolean): ReadonlyArray<Cell> =>
  Array.from({ length: sizeOf(stage.venue.grid) }, (_, cell) => cell).filter(
    (cell) => !stage.venue.walls.has(cell) && holds(cell),
  );

export const darkCellsOf = (stage: Stage, layout: Layout, tick: number): ReadonlyArray<Cell> =>
  openCells(stage, (cell) => isDark(stage, layout, tick, cell));

export const smokyCellsOf = (stage: Stage, tick: number): ReadonlyArray<Cell> =>
  openCells(stage, (cell) => isSmoky(stage, tick, cell));
