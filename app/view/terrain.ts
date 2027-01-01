/* 見取り図と模型に描く、坂と階段の印。どこが傾いていて、どちらが高いか */
import type { Heading } from "../domain/flow";
import { type Cell, type Grid, neighbors, xOf, yOf } from "../domain/grid";
import type { Incline, Steepness, Terrain } from "../domain/terrain";
import { chevron } from "./model";
import type { Point } from "./projection";

export interface Sign {
  readonly text: string;
  readonly at: Point;
}

/** 階段の段は 1 マスに 2 本 */
const TREADS = [0.25, 0.75];

const strokesIn = (grid: Grid, cell: Cell, { steepness, up }: Incline): ReadonlyArray<ReadonlyArray<Point>> => {
  const x = xOf(grid, cell);
  const y = yOf(grid, cell);
  if (steepness === "stairs") {
    return TREADS.map((t) =>
      up === "north" || up === "south"
        ? [
            { x, y: y + t },
            { x: x + 1, y: y + t },
          ]
        : [
            { x: x + t, y },
            { x: x + t, y: y + 1 },
          ],
    );
  }
  // ゆるい坂は矢じりを間引いて、急な坂と見分ける
  // Stryker disable next-line ArithmeticOperator: 等価。x + y と x - y は偶奇が同じ
  if (steepness === "gentle" && (x + y) % 2 !== 0) return [];
  return [chevron({ x: x + 0.5, y: y + 0.5, heading: up }, 0.3)];
};

export const terrainStrokes = (grid: Grid, terrain: Terrain): ReadonlyArray<ReadonlyArray<Point>> =>
  [...terrain].flatMap(([cell, incline]) => strokesIn(grid, cell, incline));

/** 同じ傾きでつながったマスのまとまり。局所的な可変状態は外に漏れない */
const areasOf = (grid: Grid, terrain: Terrain) => {
  const seen = new Set<Cell>();
  return [...terrain].flatMap(([start, incline]) => {
    if (seen.has(start)) return [];
    const same = (cell: Cell) => {
      const other = terrain.get(cell);
      return other?.steepness === incline.steepness && other.up === incline.up;
    };
    // Set は、たどっている間に足した要素も順に回る
    const cells = new Set([start]);
    for (const cell of cells) {
      for (const next of neighbors(grid, cell).filter(same)) cells.add(next);
    }
    for (const cell of cells) seen.add(cell);
    return [{ incline, cells: [...cells] }];
  });
};

const names: Readonly<Record<Steepness, string>> = { gentle: "坂", steep: "急な坂", stairs: "階段" };

const rise: Readonly<Record<Heading, Point>> = {
  north: { x: 0, y: -1 },
  south: { x: 0, y: 1 },
  east: { x: 1, y: 0 },
  west: { x: -1, y: 0 },
};

/** まとまりごとに、中央に名前、高い端と低い端に目印を置く */
export const terrainSigns = (grid: Grid, terrain: Terrain): ReadonlyArray<Sign> =>
  areasOf(grid, terrain).flatMap(({ incline, cells }) => {
    const xs = cells.map((cell) => xOf(grid, cell));
    const ys = cells.map((cell) => yOf(grid, cell));
    const width = Math.max(...xs) - Math.min(...xs);
    const height = Math.max(...ys) - Math.min(...ys);
    const middle = { x: Math.min(...xs) + width / 2 + 0.5, y: Math.min(...ys) + height / 2 + 0.5 };
    const d = rise[incline.up];
    const end = (sign: number): Point => ({
      x: middle.x + (sign * d.x * width) / 2,
      y: middle.y + (sign * d.y * height) / 2,
    });
    return [
      { text: names[incline.steepness], at: middle },
      { text: "▲高", at: end(1) },
      { text: "低", at: end(-1) },
    ];
  });
