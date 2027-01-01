import { type Cell, cellAt, type Grid, sizeOf, xOf, yOf } from "./grid";

/** 直線距離が radius 以内か */
export const isWithin = (grid: Grid, a: Cell, b: Cell, radius: number): boolean => {
  const dx = xOf(grid, b) - xOf(grid, a);
  const dy = yOf(grid, b) - yOf(grid, a);
  return dx * dx + dy * dy <= radius * radius;
};

/** radius 以内で、間に opaque のセルが無ければ見える。向きを揃えてたどるので双方向で同じ */
export const canSee = (grid: Grid, opaque: ReadonlySet<Cell>, a: Cell, b: Cell, radius: number): boolean => {
  const from = Math.min(a, b);
  const to = Math.max(a, b);
  const x = xOf(grid, from);
  const y = yOf(grid, from);
  const dx = xOf(grid, to) - x;
  const dy = yOf(grid, to) - y;
  // 安い距離の判定を先にして、遠ければ視線をたどらない
  if (!isWithin(grid, from, to, radius)) return false;
  // 視線は混雑の見積もりで何度も引くので、配列を作らず、さえぎられた所で打ち切る
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 1; i < steps; i++) {
    if (opaque.has(cellAt(grid, x + Math.round((dx * i) / steps), y + Math.round((dy * i) / steps)))) return false;
  }
  return true;
};

const UNKNOWN = 0;
const VISIBLE = 1;
const HIDDEN = 2;

/**
 * 会場と見通せる距離を固定した canSee。建物は動かないので一度調べた組は覚えておく。
 * opaque は変わらないことが前提。覚え書きは外に漏れない
 */
export const sightOf = (grid: Grid, opaque: ReadonlySet<Cell>, radius: number): ((a: Cell, b: Cell) => boolean) => {
  const size = sizeOf(grid);
  const known = new Uint8Array(size * size);
  return (a, b) => {
    const key = a * size + b;
    // Stryker disable next-line ConditionalExpression: 等価。覚え書きは速さのためだけ
    if (known[key] !== UNKNOWN) return known[key] === VISIBLE;
    const visible = canSee(grid, opaque, a, b, radius);
    known[key] = visible ? VISIBLE : HIDDEN;
    return visible;
  };
};
