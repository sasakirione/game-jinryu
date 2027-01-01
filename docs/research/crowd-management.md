# 群衆マネジメントの文献ノート

`specs/` の根拠を残す。仕様の正は YAML で、ここは出典と数値の控え。
調査日: 2026-12-31。

## 確度の記号

| 記号 | 意味                                                   |
| ---- | ------------------------------------------------------ |
| A    | 本文を読んで確認した                                   |
| B    | 検索結果の要約か二次資料だけ。数値を使う前に原典を読む |

仕様の YAML のコメントに出る `[仮定]` は、文献に根拠がないゲーム上の決め事。

## 出典

| ID         | 確度     | 出典                                                                                                                                                                                                                                                   |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AKASHI     | A        | 明石市民夏まつり事故調査委員会 [花火大会事故調査報告書 (概要版)](https://www.city.akashi.lg.jp/documents/1976/gaiyou.pdf) 2002                                                                                                                         |
| HSE        | A        | HSE [Managing crowds safely (HSG154 第 2 版, 2000)](https://www.gkstill.com/Support/Links/Documents/managing-crowds-safely.pdf) 第三者サイトの写し                                                                                                     |
| HELBING07  | A        | Helbing, Johansson, Al-Abideen [The Dynamics of Crowd Disasters](https://arxiv.org/pdf/physics/0701203) 2007                                                                                                                                           |
| SEYFRIED05 | A        | Seyfried ほか [The Fundamental Diagram of Pedestrian Movement Revisited](https://arxiv.org/html/physics/0506170)                                                                                                                                       |
| MOUSSAID11 | A (一部) | Moussaïd, Helbing, Theraulaz [How simple rules determine pedestrian behavior and crowd disasters](https://pmc.ncbi.nlm.nih.gov/articles/PMC3084058/) PNAS 2011                                                                                         |
| MOUSSAID10 | A (一部) | Moussaïd ほか [The Walking Behaviour of Pedestrian Social Groups](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0010047) PLoS ONE 2010                                                                                           |
| SIEBEN     | A (序論) | Sieben, Schumann, Seyfried [Collective phenomena in crowds](https://arxiv.org/pdf/1702.07012)                                                                                                                                                          |
| STAIRS     | A        | [High-statistics pedestrian dynamics on stairways](https://arxiv.org/html/2307.15609v2)                                                                                                                                                                |
| TOBLER     | A (二次) | [Tobler's hiking function](https://en.wikipedia.org/wiki/Tobler's_hiking_function)                                                                                                                                                                     |
| WBGT       | A        | 環境省 [暑さ指数とは](https://www.wbgt.env.go.jp/wbgt.php)                                                                                                                                                                                             |
| FLOW       | B        | InCrowd Safety [Flow rates, densities and the maths](https://incrowdsafety.co.uk/flow-rates-densities-and-the-maths/) 流量の出典の指針名は書かれていない                                                                                               |
| ITAEWON    | B        | Hwang & Kim [Virtual Reenactment of the Itaewon Crowd Crush](https://onlinelibrary.wiley.com/doi/10.1002/cav.70081) 2025                                                                                                                               |
| MIAO       | B        | Miao ほか [Analysis of Factors Affecting Walking Speed](https://www.researchgate.net/publication/372635967_Analysis_of_Factors_Affecting_Walking_Speed_Based_on_Natural_Field_Data_Considering_the_Attributes_of_Travelers_and_the_Travel_Environment) |
| LIGHT      | B        | [道路照明と歩行者の総説](https://eprints.whiterose.ac.uk/id/eprint/140114/1/1477153516659783.pdf) ほか検索要約                                                                                                                                         |

## 数値の控え

### 密度と速さ

- 自由歩行速度は 1.34 m/s、基本図の最大密度は 5.4 人/㎡ (Weidmann 1993、SEYFRIED05 経由)
- 密度帯 (SEYFRIED05 が引く Weidmann の区分)
  - 0.7 人/㎡ 未満: ほぼ自由に歩け、追い越せる
  - 0.7〜2.3: 速さがほぼ直線的に落ちる
  - 2.3〜4.7: 落ち方がゆるくなる。接触が避けにくい
  - 4.7 以上: 急に落ちる
- 一列歩行で 1 人に必要な長さは `0.36 + 1.06 v` m (0.1 < v < 1.0, SEYFRIED05)
- 希望速度は平均 1.3 m/s、標準偏差 0.2 (MOUSSAID11)

### 危険域

- 局所の最大密度は平均の約 2 倍になる (HELBING07)
- 局所 6 人/㎡ を超えると流量が 3 分の 1 以下になり、流入が流出を上回る (HELBING07)
- 層流 → ストップ・アンド・ゴー → 群衆乱流の順に移る (HELBING07)
- 群衆の圧力 = 局所密度 × 速度の分散。0.02 /s² を超えた時点で乱流が始まった (HELBING07)
- 極端な密度でも流れは完全には止まらない (HELBING07)
- 将棋倒しは 5 人/㎡ 程度でも起こる。一方向に倒れる (AKASHI)
- 群衆なだれは 10 人/㎡ 以上。すき間に向かって周囲から倒れ込む (AKASHI)
- 事故現場の最高密度は推定 13〜15 人/㎡、力は幅 1 m あたり約 400 kg 以上 (AKASHI)

### 人の行動

- 歩行者の 55〜70% は連れと歩く。2〜4 人が多い (MOUSSAID10)
- 連れが多いほど遅い。1 人増えるごとに 0.04〜0.08 m/s (MOUSSAID10)
- 混むと 3 人は V 字、4 人は U 字になる (MOUSSAID10)
- 視野と見通し距離の範囲で、目的地へ最もまっすぐ行ける方向を選ぶ。シミュレーションの値は視野の半角 45〜75 度、距離 8〜10 m (MOUSSAID11)
- 群衆は一般に非合理でも反社会的でもなく、危険時も助け合いが多い (SIEBEN)

### 傾斜と階段

- 歩行速度 `W = 6 exp(-3.5 |S + 0.05|)` km/h、S は勾配 (TOBLER)。平地 5.04 km/h。新しい研究では斜面の速さを高く見積もりすぎるという指摘がある (B)
- 勾配 30 度の駅の階段で、上り 0.63 m/s、下り 0.73 m/s (STAIRS)
- 流量は平地 82 人/m/分、階段・斜面・凹凸 66 人/m/分 (FLOW)
- 梨泰院の事故の路地は幅 3.2〜5.0 m、傾斜 8.85〜11.20 度 (ITAEWON)
- 明石は幅 6 m の橋に幅 3 m の階段。下に夜店があり降りられなかった (AKASHI)

### 気候

- 暑さ指数 (日常生活の区分): 31 以上 危険、28〜31 厳重警戒、25〜28 警戒、25 未満 注意 (WBGT)
- 歩く速さは乾いた日が最も速く、雨、雪の順 (MIAO)
- 雪の路面で 8.0%、氷の路面で 13.4% 遅くなる (MIAO)
- 雨と暑さが速さに与える影響は、研究の結果がそろっていない

### 視界

- 明るい会場に着いて暗くなってから帰ると、道に迷うことがある (HSE 48)
- 照明の足りない場所は、つまずきや滑りの危険 (HSE)
- 見えにくいと観客は押し寄せる。どこからも舞台が見える設計にする (HSE 124)
- 立ち止まって見られる場所は、目隠しをしないと滞留する (AKASHI)
- 照度 14〜290 lx の違いで歩く速さが 0.05〜0.11 m/s 変わる (LIGHT)
- 0.2 lx ではためらいがち、1.0 lx では通常に近い (LIGHT)

### 運用

- 流入の制限は混む前に行う。混んでからのロープ規制は反発が強く止めにくい (AKASHI)
- 客は早く来て良い場所を取り、頼まれても動きたがらない (HSE 44)
- 出口付近で連れを待ち、流れをふさぐ (HSE 44)
- 不慣れな客は他人についていき、主な道に集中する。知っている道や目立つ道を使う (HSE 45-46)
- 案内がないと、客は経験と周りの行動から自分でルールを作る (HSE 56)
- 規則破りを放置すると後に続く人が出る (HSE 54)

## 基本の行動原理の実装

| 項目       | 実装                                                                               | 根拠                                |
| ---------- | ---------------------------------------------------------------------------------- | ----------------------------------- |
| 単位       | 1 セル = 約 1 m、1 刻 = 0.25 秒                                                    | 仮定                                |
| 希望速度   | 平均 1.3 m/s、標準偏差 0.2 の正規分布を 10 等分して代表値を引く                    | MOUSSAID11                          |
| 密度と速さ | `v/v0 = 1 - exp(-1.913 (1/ρ - 1/5.4))`。ρ は同じセルの自分以外の人数               | Weidmann の Kladek 型               |
| 下限       | 1 割。混みきっても流れは止めない                                                   | HELBING07、割合は仮定               |
| 視界       | 8 m 以内で、建物にさえぎられない所 (柵は透ける)                                    | MOUSSAID11                          |
| 進路       | 見える混雑の遅れを足した歩数が最小の隣を選ぶ。横へは得なときだけ、後ろへは行かない | MOUSSAID11 を格子に置き換えた。仮定 |

- Kladek 型の定数は [arXiv の総説](https://arxiv.org/pdf/0802.1620) などの要約と一致することを検索で確認した (確度 B)。式の形は原典未確認
- 視野の角度は持たせず、目的地から遠ざからない方向に限ることで代えている

## 現在の実装とのずれ

- 1 セル = 約 1 ㎡ と仮定した (通り 4 セル幅を、梨泰院の路地 3.2〜5.0 m に合わせる)
- 年齢、連れ、土地勘の割合と係数は仮値 (`app/domain/profile.ts`)。迷子は扱わない
- 満員のセルには踏み出せない。文献では極端な密度でも流れは止まらず、押し合いになる
- 事故は確率で決まるが、転倒のきっかけや力の伝わりそのものは描いていない
- 立ち止まって見る場所は舞台ごとに指定した通り道だけで、見通しからは計算しない
- 傾斜、階段、天候、明るさがない

## 事故の確率モデル

1 セル 1 刻の確率は、次の掛け算 (上限 1)。係数はすべて `[仮定]`。

| 要素              | 倍率                                                   | 根拠      |
| ----------------- | ------------------------------------------------------ | --------- |
| 密度              | 5 人以上で `率 × (密度 - 4)²`、10 人以上はさらに 20 倍 | AKASHI    |
| 持続              | 1〜2 倍 (100 刻で頭打ち)                               | 仮定      |
| 圧力 (速度の分散) | 1〜3 倍                                                | HELBING07 |
| 周囲の詰まり      | 1〜2 倍                                                | AKASHI    |
| 警備員の整理      | 0.1 倍                                                 | 仮定      |

天候、傾斜、階段、明るさは未実装なので入れていない。年齢差は確率でなく、速さと体調に入れた。

花火大会の率は 3e-7。抽選の種を 20 通り変えて、配置なしのクリアは 4 回以下、要所に 6 人置くと 14 回以上になることをテストで確かめている。

## 読めなかった資料

- Weidmann 1993 の原典は未読。傾斜や気温の係数は確認できていない
- Bosina & Weidmann の速度要因の文献集約 (Physica A, 2017) は本文を入手できていない
- Jin の煙中歩行の実験と、Fruin の原典は未読
