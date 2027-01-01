/* 一人が転ぶか、うずくまったときの倒れ方 (AKASHI)。周りが詰まっていなければ何も起きない */
import { Data } from "effect";
import { occupiedBy, type Person } from "./crowd";
import { type Fences, isFenced } from "./fence";
import { type Heading, headingBetween } from "./flow";
import { type Cell, type Grid, neighbors } from "./grid";

export type Accident = Data.TaggedEnum<{
  /** 将棋倒し。fallen は後ろへ倒れていく順 */
  Domino: { readonly cell: Cell; readonly fallen: ReadonlyArray<Cell> };
  /** 群衆なだれ。fallen は cell のすき間へ倒れ込む周り */
  Collapse: { readonly cell: Cell; readonly fallen: ReadonlyArray<Cell> };
}>;
export const Accident = Data.taggedEnum<Accident>();

/** 転んだ場所の周りの様子 */
export interface Site {
  readonly grid: Grid;
  readonly fences: Fences;
  readonly density: ReadonlyMap<Cell, number>;
  /** 過半数が同じ向きに進んでいる場所の、その向き */
  readonly headings: ReadonlyMap<Cell, Heading>;
  readonly onsetDensity: number;
  readonly collapseDensity: number;
}

/** 超過密で支え合っているとみなす、押してくる方向の数 */
const SUPPORTS = 2;

const packedAround = (site: Site, cell: Cell): ReadonlyArray<Cell> =>
  neighbors(site.grid, cell).filter(
    (n) => (site.density.get(n) ?? 0) >= site.onsetDensity && !isFenced(site.grid, site.fences, cell, n),
  );

/** cell へ向かって詰まって進んでいる列を、後ろへたどる。同じ向きにしか進まないので必ず終わる */
const queueBehind = (site: Site, cell: Cell, heading: Heading): ReadonlyArray<Cell> => {
  const behind = packedAround(site, cell).find(
    (n) => headingBetween(site.grid, n, cell) === heading && site.headings.get(n) === heading,
  );
  return behind === undefined ? [] : [behind, ...queueBehind(site, behind, heading)];
};

export const fallAt = (site: Site, cell: Cell): Accident | null => {
  const around = packedAround(site, cell);
  if ((site.density.get(cell) ?? 0) >= site.collapseDensity && around.length >= SUPPORTS) {
    return Accident.Collapse({ cell, fallen: around });
  }
  const heading = site.headings.get(cell);
  if (heading === undefined) return null;
  const fallen = queueBehind(site, cell, heading);
  return fallen.length === 0 ? null : Accident.Domino({ cell, fallen });
};

const headingOf = (grid: Grid, { at, toward, came }: Person): Heading | null => {
  if (toward !== null) return headingBetween(grid, at, toward);
  return came === null ? null : headingBetween(grid, came, at);
};

export const headingsOf = (grid: Grid, people: ReadonlyArray<Person>): ReadonlyMap<Cell, Heading> => {
  const tally = new Map<Cell, { total: number; by: Map<Heading, number> }>();
  for (const person of people) {
    const cell = occupiedBy(person);
    const count = tally.get(cell) ?? { total: 0, by: new Map<Heading, number>() };
    const heading = headingOf(grid, person);
    count.total += 1;
    if (heading !== null) count.by.set(heading, (count.by.get(heading) ?? 0) + 1);
    tally.set(cell, count);
  }
  return new Map(
    [...tally].flatMap(([cell, { total, by }]) =>
      [...by].filter(([, n]) => n * 2 > total).map(([heading]) => [cell, heading] as const),
    ),
  );
};
