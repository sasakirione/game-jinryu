/** セルは行優先の通し番号 */
export type Cell = number;

export interface Grid {
  readonly width: number;
  readonly height: number;
}

export const sizeOf = (grid: Grid): number => grid.width * grid.height;
export const cellAt = (grid: Grid, x: number, y: number): Cell => y * grid.width + x;
export const xOf = (grid: Grid, cell: Cell): number => cell % grid.width;
export const yOf = (grid: Grid, cell: Cell): number => Math.floor(cell / grid.width);

/** 上下左右の隣。斜めは柵の角をすり抜けるので含めない */
export const neighbors = (grid: Grid, cell: Cell): ReadonlyArray<Cell> => {
  const x = xOf(grid, cell);
  const y = yOf(grid, cell);
  return [
    ...(y > 0 ? [cell - grid.width] : []),
    ...(x > 0 ? [cell - 1] : []),
    ...(x < grid.width - 1 ? [cell + 1] : []),
    ...(y < grid.height - 1 ? [cell + grid.width] : []),
  ];
};

/** 2 点間のマンハッタン距離 */
export const distanceBetween = (grid: Grid, a: Cell, b: Cell): number =>
  Math.abs(xOf(grid, a) - xOf(grid, b)) + Math.abs(yOf(grid, a) - yOf(grid, b));
