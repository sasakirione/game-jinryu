/**
 * 何百刻もシミュレーションを動かす重いテスト。軽い順。
 * 抜けや順の狂いは遅くなるだけで、判定は変わらない
 */
export const heavyTests: ReadonlyArray<string> = [
  "app/domain/surge.test.ts",
  "app/domain/flowControl.test.ts",
  "app/domain/opposing.test.ts",
  "app/domain/visibility.play.test.ts",
  "app/domain/weather.simulation.test.ts",
  "app/domain/simulation.test.ts",
  "app/domain/behaviour.test.ts",
  "app/domain/slope.test.ts",
];

/** 辞書式に比べる */
type Cost = readonly [heavy: number, distance: number, weight: number];

const stemOf = (source: string): string => source.replace(/\.tsx?$/, "");

/** 軽いテストは 0、重いテストは一覧の順に 1 から */
const weightOf = (test: string): number => heavyTests.findIndex((name) => test.endsWith(`/${name}`)) + 1;

const costOf =
  (mutated: ReadonlyArray<string>) =>
  (test: string): Cost => {
    const weight = weightOf(test);
    const own = mutated.some((source) => test.startsWith(`${stemOf(source)}.`));
    return [Math.sign(weight), own ? 0 : 1, weight];
  };

const byCost = (a: Cost, b: Cost): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * 変異を早く見つける順。最初の失敗で打ち切るので、重いテストまで進まないほど速い。
 * 軽いもの同士、重いもの同士では、変異させたファイル自身のテストを先にする
 */
export const killOrder =
  (mutated: ReadonlyArray<string>) =>
  (tests: ReadonlyArray<string>): ReadonlyArray<string> => {
    const cost = costOf(mutated);
    return tests.toSorted((a, b) => byCost(cost(a), cost(b)));
  };
