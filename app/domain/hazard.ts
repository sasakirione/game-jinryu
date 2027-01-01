/** 事故の確率モデル。根拠は docs/research/crowd-management.md、数値はどれも仮値 */
export interface Hazard {
  /** この人数から事故が起こりうる (AKASHI の将棋倒し。1 セル = 約 1 ㎡ は仮定) */
  readonly onsetDensity: number;
  /** この人数から確率が跳ねる (AKASHI の群衆なだれ) */
  readonly collapseDensity: number;
  /** ちょうど onsetDensity の場所で、1 刻に事故が起きる確率 */
  readonly ratePerTick: number;
  readonly collapseBoost: number;
  /** 混雑がこの刻数続くと、持続の倍率が頭打ちになる */
  readonly saturationTicks: number;
  /** 警備員の近くで確率に掛ける倍率 (0〜1) */
  readonly guardCalm: number;
  /** この確率に達したら、警告を最大にする */
  readonly alarmRisk: number;
}

/** ある場所が、ある刻にさらされている状況 */
export interface Exposure {
  readonly density: number;
  /** onsetDensity 以上が続いている刻数 */
  readonly ticks: number;
  /** 速度の分散 (0〜1) */
  readonly pressure: number;
  /** 通れる隣のうち、同じく詰まっている割合 (0〜1) */
  readonly surrounding: number;
  readonly guarded: boolean;
  /** 足場の悪さの倍率 (平らで乾いていれば 1) */
  readonly footing: number;
  /** 高い側に詰まった人の重み。0 ならかかっていない */
  readonly load: number;
}

export const hazardOf = (hazard: Hazard, exposure: Exposure): number => {
  const { density, ticks, pressure, surrounding, guarded, footing, load } = exposure;
  if (density < hazard.onsetDensity) return 0;
  const over = density - hazard.onsetDensity + 1;
  const base = hazard.ratePerTick * over ** 2 * (density >= hazard.collapseDensity ? hazard.collapseBoost : 1);
  const lasting = 1 + Math.min(1, ticks / hazard.saturationTicks);
  const turbulent = 1 + 2 * pressure;
  const packed = 1 + surrounding;
  const terrain = footing * (1 + load);
  return Math.min(1, base * lasting * turbulent * packed * terrain * (guarded ? hazard.guardCalm : 1));
};

/** 2 次元の値。pressureOf は分散なので、全体を同じだけずらしても結果は変わらない */
export type Velocity = readonly [x: number, y: number];

const mean = (values: ReadonlyArray<number>): number =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

/** 群衆の圧力のうち速度の分散の部分 (HELBING07)。密度の部分は基礎の確率が持つ */
export const pressureOf = (velocities: ReadonlyArray<Velocity>): number =>
  mean(velocities.map(([x, y]) => x * x + y * y)) -
  mean(velocities.map(([x]) => x)) ** 2 -
  mean(velocities.map(([, y]) => y)) ** 2;

const scramble = (n: number): number => {
  const a = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  const b = Math.imul(a ^ (a >>> 15), 0x735a2d97);
  return (b ^ (b >>> 15)) >>> 0;
};

/** 状態を持たない乱数。(seed, 刻, セル) が同じなら同じ値なので、プレイは再現する */
export const drawAt = (seed: number, tick: number, cell: number): number =>
  scramble(scramble(scramble(seed + 0x9e3779b9) + tick) + cell) / 2 ** 32;
