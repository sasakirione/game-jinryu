# AGENTS.md

## テスト

変異テストとプロパティベーステストは必須。例示ベースのテストだけでは完了にしない。

- プロパティベーステスト: 純粋関数には、任意の入力で成り立つ性質 (不変条件、往復、単調性など) を検証するテストを書く
- 変異テスト: 実装を追加・変更したら実行する。生き残った変異はテストを足して殺す
- 殺せない等価な変異は、理由を記録して除外する

## 仕様の管理

ゲームの仕様は BDD 方式の YAML で `specs/` に残す。仕様の正はこの YAML。

### 進め方

1. 仕様を決める、または変えるときは、先に YAML を書く
2. ユーザーと合意したら `status` を `agreed` にする
3. `agreed` のシナリオからテストを書き、TDD で実装する
4. テスト名にはシナリオの `id` を含める

### 書式

- 1 ファイル 1 フィーチャー。ファイル名は `specs/<feature-id>.yaml`
- キーは英語、本文は日本語
- `id` は kebab-case で一意。一度決めたら変えない
- `given` は前提、`when` は操作かイベントを 1 つ、`then` は観測できる結果
- 実装の詳細 (関数名、型名、画面部品の構造) は書かない
- 未決事項は `open_questions` に残す。推測で埋めない

```yaml
feature:
  id: example-feature
  name: フィーチャー名
  description: 何のための機能か
scenarios:
  - id: example-feature-basic
    name: シナリオ名
    status: draft # draft | agreed
    given:
      - 前提条件
    when: 操作またはイベント
    then:
      - 期待する結果
open_questions:
  - まだ決まっていないこと
```
