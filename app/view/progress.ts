/* クリアの記録の保存形式。読み書きそのものは ui が持ち、ここは文字列との往復だけにする */
// Schema は unstable 扱いだが意図して使う
// @effect-diagnostics unstableApiUsage:off
import { Option, Schema } from "effect";
import { type Campaign, recordClear } from "../domain/campaign";

const Points = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));
const Saved = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literal(1),
    best: Schema.Array(Schema.Tuple([Schema.String, Points])),
  }),
);
const decode = Schema.decodeUnknownOption(Saved);
const encode = Schema.encodeSync(Saved);

/** 保存した記録を足し込む。読めない記録は無いものとする */
export const restore = (campaign: Campaign, text: string | null): Campaign =>
  Option.match(decode(text), {
    onNone: () => campaign,
    onSome: ({ best }) => best.reduce((c, [id, score]) => recordClear(c, id, score), campaign),
  });

/** 書き込む文字列。前の保存 (別のタブの分など) を消さないように合わせる。書くものがなければ none */
export const save = (previous: string | null, campaign: Campaign): Option.Option<string> => {
  if (campaign.best.size === 0) return Option.none();
  const { best } = restore(campaign, previous);
  return Option.some(encode({ version: 1, best: [...best] }));
};
