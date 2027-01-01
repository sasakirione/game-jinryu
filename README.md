# game-jinryu

React Router + Effect + Cloudflare Workers で作るゲーム。催しの群衆をさばく。舞台は花火大会と日食観測会。

## 仕様

ゲームの仕様は BDD 方式の YAML で `specs/` に残す。仕様の正はこの YAML。
書き方のルールは [AGENTS.md](./AGENTS.md) を参照。
群衆の行動や環境の仕様の根拠は [文献ノート](./docs/research/crowd-management.md) にまとめる。

## 開発

```sh
pnpm install
pnpm dev     # 開発サーバー
pnpm test    # テスト
pnpm check   # 型生成のあと、Biome・型検査・テスト・ビルドと deploy の dry-run を並列で実行
pnpm lint    # Biome の lint と整形の確認
pnpm format  # 整形と安全な自動修正
pnpm test:mutation  # 変異テスト。前回から変わった分だけ (スコア 100% を下回ると失敗)
pnpm test:mutation:full  # 全件。依存の更新や設定の変更のあとに使う
```

## 構成

| 場所          | 中身                                                               |
| ------------- | ------------------------------------------------------------------ |
| `app/domain/` | 純粋なゲームのロジック                                             |
| `app/stages/` | 舞台ごとの地図、数値、言葉と背景。数値はすべて仮値                 |
| `app/view/`   | 射影と画面の状態 (純粋)、Canvas への描画 (`canvas.ts`, `draw*.ts`) |
| `app/ui/`     | React の部品とフック                                               |

## 舞台の足し方

1. `app/stages/<id>.ts` に `Scenario` (ルールの `Stage` と、説明・言葉・背景の `Look`) を書く
2. `app/stages/index.ts` の `catalog` に、遊ぶ順で足す

`app/stages/catalog.test.ts` が全舞台を検査する。

## 変異テストの速さ

- 最初の失敗で打ち切るので、軽いテストから回す (`test/mutation/order.ts`)。何百刻も動かすテストを足したら `heavyTests` に書く
- 性質テストの反例は縮小しない (`test/mutation/setup.ts`)
- CI は `test/mutation/shards.ts` の組に分けて並列に回す。手元で 1 組だけ回すなら `STRYKER_SHARD=walk pnpm test:mutation --incrementalFile reports/walk.json`

## 変異テストの対象外

- `app/view/canvas.ts`, `app/view/draw*.ts`, `app/view/scenery.ts`, `app/ui/`, `app/routes/`: 描画と配線。画面を目で確かめる
- `app/stages/`: 仮値のデータ。通しプレイのテストは時間がかかるので変異テストでは実行しない
- 等価な変異はコード上の `// Stryker disable` に理由を書く
