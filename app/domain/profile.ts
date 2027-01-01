/*
 * 一人ひとりの特徴。舞台の種と番号だけで決まるので、同じ舞台なら同じ顔ぶれになる。
 * 割合は合意した仮値 (specs/pedestrian-behavior.yaml)、細かい係数は仮定
 */
import { drawAt } from "./hazard";
import { paceOf } from "./pedestrian";

/** 来場者の混ざり方。どれも割合 (0〜1) */
export interface Mix {
  /** 連れのいる人 */
  readonly grouped: number;
  readonly child: number;
  readonly elderly: number;
  /** 土地勘のない人 */
  readonly unfamiliar: number;
  /** 花火がよく見える所で立ち止まる人 */
  readonly watcher: number;
  /** 混むと自分から規制を越える人 */
  readonly defiant: number;
  /** 越えた人がいると続く人 */
  readonly follower: number;
  /** 混みきってから規制されると押し通る人 */
  readonly pushy: number;
  /** 案内が見えれば従う人 */
  readonly obedient: number;
  /** 転んだ人に手を貸す人 */
  readonly helper: number;
}

/** 全員が、一人で来て指示にも規制にも手を加えない土地勘のある大人 */
export const uniform: Mix = {
  grouped: 0,
  child: 0,
  elderly: 0,
  unfamiliar: 0,
  watcher: 0,
  defiant: 0,
  follower: 0,
  pushy: 0,
  obedient: 0,
  helper: 0,
};

export const standard: Mix = {
  grouped: 0.6,
  child: 0.1,
  elderly: 0.1,
  unfamiliar: 0.5,
  watcher: 0.3,
  defiant: 0.05,
  follower: 0.6,
  pushy: 0.5,
  obedient: 0.8,
  helper: 0.5,
};

export type Age = "child" | "adult" | "elderly";

export interface Profile {
  readonly age: Age;
  /** 連れの先頭の番号。一人なら自分の番号 */
  readonly party: number;
  readonly partySize: number;
  readonly local: boolean;
  readonly watcher: boolean;
  readonly defiant: boolean;
  readonly follower: boolean;
  readonly pushy: boolean;
  readonly obedient: boolean;
  readonly helper: boolean;
  /** 場所を離れる渋り具合 (0〜1) */
  readonly reluctance: number;
}

/** この人数ごとに、決まった数が連れ立つ */
const BLOCK = 10;
const SIZES = [2, 3, 4] as const;

/** n 人を 2〜4 人の組に分ける。draw は i 番目の組の大きさを選ぶ 0〜1 の値 */
export const partition = (n: number, draw: (i: number) => number, i = 0): ReadonlyArray<number> => {
  // 残りが 1 人になる大きさは選ばない
  const open = SIZES.filter((size) => size <= n && n - size !== 1);
  const size = open[Math.floor(draw(i) * open.length)];
  return size === undefined ? [] : [size, ...partition(n - size, draw, i + 1)];
};

/* 抽選の種類。刻 0 は希望速度、刻 1 以降は事故の判定が使うので、負の刻を使う */
const Salt = {
  party: -1,
  child: -2,
  elderly: -3,
  local: -4,
  watcher: -5,
  defiant: -6,
  follower: -7,
  pushy: -8,
  obedient: -9,
  helper: -10,
  reluctance: -11,
} as const;
const STRIDE = 16;

const partyOf = (seed: number, mix: Mix, id: number): Pick<Profile, "party" | "partySize"> => {
  const start = id - (id % BLOCK);
  const sizes = partition(Math.round(mix.grouped * BLOCK), (i) => drawAt(seed, Salt.party - i * STRIDE, start));
  const heads = sizes.map((_, i) => start + sizes.slice(0, i).reduce((a, b) => a + b, 0));
  // 組は先頭から詰まっているので、末尾が自分を越える最初の組が自分の組
  const index = heads.findIndex((head, i) => id < head + (sizes[i] as number));
  return index < 0 ? { party: id, partySize: 1 } : { party: heads[index] as number, partySize: sizes[index] as number };
};

/** 連れの先頭でない人の割合。子どもはこの中から選ぶ */
const FOLLOWING_SHARE = 0.62;

/** 抽選値が割合の内側か */
// Stryker disable next-line EqualityOperator: 等価。抽選値がちょうど割合と一致することはない
const hit = (draw: number, ratio: number): boolean => draw < ratio;

const ageOf = (seed: number, mix: Mix, id: number, party: number): Age => {
  if (id !== party && hit(drawAt(seed, Salt.child, id) * mix.grouped * FOLLOWING_SHARE, mix.child)) return "child";
  return hit(drawAt(seed, Salt.elderly, id) * (1 - mix.child), mix.elderly) ? "elderly" : "adult";
};

export const profileOf = (seed: number, mix: Mix, id: number): Profile => {
  const { party, partySize } = partyOf(seed, mix, id);
  /** 連れで揃う性分は、先頭の番号で抽選する */
  const shared = (salt: number, ratio: number) => hit(drawAt(seed, salt, party), ratio);
  return {
    age: ageOf(seed, mix, id, party),
    party,
    partySize,
    local: !shared(Salt.local, mix.unfamiliar),
    watcher: shared(Salt.watcher, mix.watcher),
    defiant: shared(Salt.defiant, mix.defiant),
    follower: shared(Salt.follower, mix.follower),
    pushy: shared(Salt.pushy, mix.pushy),
    obedient: shared(Salt.obedient, mix.obedient),
    helper: hit(drawAt(seed, Salt.helper, id), mix.helper),
    reluctance: drawAt(seed, Salt.reluctance, party),
  };
};

const AGE_PACE: Readonly<Record<Age, number>> = { child: 0.7, adult: 1, elderly: 0.75 };

const soloPace = (seed: number, mix: Mix, id: number): number =>
  Math.round(paceOf(seed, id) * AGE_PACE[profileOf(seed, mix, id).age]);

/** 連れはいちばん遅い人に合わせ、人数が増えるごとにさらに少し遅くなる (MOUSSAID10) */
export const paceFor = (seed: number, mix: Mix, id: number): number => {
  const { party, partySize } = profileOf(seed, mix, id);
  const slowest = Math.min(...Array.from({ length: partySize }, (_, i) => soloPace(seed, mix, party + i)));
  return slowest - (partySize - 1);
};
