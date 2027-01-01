/* どの道を行くか。知っている道 (HSE 45, 46)、案内 (HSE 56, 57)、人の流れ (HSE 45) */
import type { Person } from "./crowd";
import { type Heading, headingBetween } from "./flow";
import { type Cell, cellAt, type Grid, neighbors, xOf, yOf } from "./grid";
import type { CanStep, Field } from "./navigation";
import type { Passage } from "./venue";

/** いちばん大きい通路。同じ大きさが並べば、組の番号で選び分ける */
export const mainPassage = (passages: ReadonlyArray<Passage>, party: number): string | null => {
  const largest = Math.max(...passages.map((p) => p.cells.size));
  const main = passages.filter((p) => p.cells.size === largest);
  return main[party % main.length]?.id ?? null;
};

/** この人がこだわる通路。案内が最優先で、帰りの土地勘のない人は知っている道 */
export const preferredPassage = (
  passages: ReadonlyArray<Passage>,
  { profile, condition }: Person,
  goingHome: boolean,
): string | null => {
  if (condition.guided !== null) return condition.guided;
  return profile.local || !goingHome ? null : (condition.habit ?? mainPassage(passages, profile.party));
};

/** そのセルから踏み出している人の向き */
export type Flows = ReadonlyMap<Cell, ReadonlyArray<Heading>>;

export const flowsOf = (grid: Grid, people: ReadonlyArray<Person>): Flows =>
  people.reduce((flows, { at, toward }) => {
    if (toward !== null) flows.set(at, [...(flows.get(at) ?? []), headingBetween(grid, at, toward)]);
    return flows;
  }, new Map<Cell, ReadonlyArray<Heading>>());

/** 流れを気にする範囲 (歩数) と、流れと呼べる人数 */
export const FLOW_REACH = 3;
export const FLOW_PEOPLE = 4;

/** at から FLOW_REACH 歩以内の盤上のマス */
export const around = (grid: Grid, at: Cell): ReadonlyArray<Cell> => {
  const x = xOf(grid, at);
  const y = yOf(grid, at);
  return Array.from({ length: 2 * FLOW_REACH + 1 }, (_, i) => i - FLOW_REACH).flatMap((dy) => {
    const span = FLOW_REACH - Math.abs(dy);
    return y + dy < 0 || y + dy >= grid.height
      ? []
      : Array.from({ length: 2 * span + 1 }, (_, i) => x - span + i)
          .filter((cx) => cx >= 0 && cx < grid.width)
          .map((cx) => cellAt(grid, cx, y + dy));
  });
};

export interface Crossroad {
  readonly grid: Grid;
  readonly canStep: CanStep;
  readonly field: Field;
  readonly flows: Flows;
  readonly sees: (cell: Cell) => boolean;
  readonly full: (cell: Cell) => boolean;
}

/** 分かれ道で、見える人の過半が向かう方が目的地にも近づくなら、その隣。無ければ null */
export const followStep = ({ grid, canStep, field, flows, sees, full }: Crossroad, at: Cell): Cell | null => {
  const forward = neighbors(grid, at).filter((n) => canStep(at, n) && (field[n] as number) < (field[at] as number));
  if (forward.length < 2) return null;
  const headings = around(grid, at).flatMap((cell) => {
    const there = flows.get(cell);
    return there !== undefined && sees(cell) ? there : [];
  });
  return (
    forward.find((n) => {
      const same = headings.filter((h) => h === headingBetween(grid, at, n)).length;
      return same >= FLOW_PEOPLE && same * 2 > headings.length && !full(n);
    }) ?? null
  );
};
