/** 画面のうち、純粋な計算だけを変異させる。描画と配線は目で確かめる */
const view = [
  "projection",
  "model",
  "pace",
  "screen",
  "rail",
  "scenery",
  "game",
  "select",
  "title",
  "progress",
  "terrain",
  "visibility",
].map((name) => `app/view/${name}.ts`);

const walk = ["movement", "steering"].map((name) => `app/domain/${name}.ts`);
const plan = ["session", "profile", "routes", "grid", "fence", "venue", "simulation", "weather", "sight"].map(
  (name) => `app/domain/${name}.ts`,
);

const domain = ["app/domain/**/*.ts", "!app/domain/**/*.test.ts", "!app/domain/fixtures.ts"];

/** rest は残り全部。新しいドメインのファイルは、どの組にも書かなければここに入る */
const shards: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ["walk", walk],
  ["plan", plan],
  ["view", view],
  ["rest", [...domain, ...[...walk, ...plan].map((file) => `!${file}`)]],
]);

export const shardNames: ReadonlyArray<string> = [...shards.keys()];

export const allTargets: ReadonlyArray<string> = [...domain, ...view];

/** 組の名前から、変異させるファイルの指定を返す。省くと全体 */
export const targetsOf = (name: string | undefined): ReadonlyArray<string> => {
  if (name === undefined) return allTargets;
  const targets = shards.get(name);
  if (targets === undefined) throw new Error(`変異テストの組に ${name} はない`);
  return targets;
};
