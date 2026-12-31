import { type Cell, cellAt, type Grid, xOf, yOf } from "./grid";

/** radius 以内で、間に opaque のセルが無ければ見える。向きを揃えてたどるので双方向で同じ */
export const canSee = (grid: Grid, opaque: ReadonlySet<Cell>, a: Cell, b: Cell, radius: number): boolean => {
  const from = Math.min(a, b);
  const to = Math.max(a, b);
  const x = xOf(grid, from);
  const y = yOf(grid, from);
  const dx = xOf(grid, to) - x;
  const dy = yOf(grid, to) - y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const between = Array.from({ length: Math.max(0, steps - 1) }, (_, i) =>
    cellAt(grid, x + Math.round((dx * (i + 1)) / steps), y + Math.round((dy * (i + 1)) / steps)),
  );
  return dx * dx + dy * dy <= radius * radius && !between.some((cell) => opaque.has(cell));
};
