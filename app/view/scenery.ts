import { block, grid, river, station, streets, viewingArea } from "../stages/fireworks";

/** 花火大会の背景の描き分け。通れる・通れないの判定はドメインの venue が持つ */
export const scenery = { grid, river, block, station, streets, viewingArea };

const spans = streets.reduce<ReadonlyArray<readonly [number, number]>>(
  (found, street) => {
    const [from, to] = found.at(-1) as readonly [number, number];
    return [...found.slice(0, -1), [from, street.x], [street.x + street.width, to]];
  },
  [[0, grid.width]],
);

/** 通りに挟まれた区画に並べる家 */
export const houses = spans.flatMap(([from, to]) => {
  const count = Math.max(1, Math.round((to - from) / 3.5));
  const width = (to - from) / count;
  return Array.from({ length: count * 3 }, (_, i) => {
    const x = from + (i % count) * width;
    const y = block.y + 0.3 + Math.floor(i / count) * 2.9;
    return { x0: x + 0.2, x1: x + width - 0.2, y0: y, y1: y + 2.5, height: 1 + (i % 3) * 0.3, tone: i % 4 };
  });
});
