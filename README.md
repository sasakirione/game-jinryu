# game-jinryu

React Router + Effect + Cloudflare Workers で作るゲーム。仕様はこれから決める。

## 仕様

ゲームの仕様は BDD 方式の YAML で `specs/` に残す。仕様の正はこの YAML。
書き方のルールは [AGENTS.md](./AGENTS.md) を参照。

## 開発

```sh
pnpm install
pnpm dev     # 開発サーバー
pnpm test    # テスト
pnpm check   # 型検査、テスト、ビルド、deploy の dry-run
```
