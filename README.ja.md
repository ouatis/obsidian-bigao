<div align="center">

# Collate

_2 つの草稿を、並べて見比べる。_

[English](./README.md) | [简体中文](./README.zh-CN.md) | **日本語**

<a href="https://community.obsidian.md/plugins/bigao"><img src="img/open-in-obsidian-button.svg" alt="Obsidian で Collate を開く" width="150"></a>

<p>
  <img src="https://img.shields.io/github/v/release/ouatis/obsidian-bigao?style=flat-square&label=version&color=ad3e32" alt="Latest release">
  <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=$.bigao.downloads&style=flat-square&logo=obsidian&logoColor=white&label=downloads&color=d0a85c&cacheSeconds=3600" alt="Gallery downloads">
  <img src="https://img.shields.io/github/license/ouatis/obsidian-bigao?style=flat-square&label=license&color=2f6754" alt="MIT License">
  <a href="https://community.obsidian.md/plugins/bigao"><img src="https://img.shields.io/badge/Obsidian-1.8.7%2B-d0a85c?style=flat-square&logo=obsidian&logoColor=white" alt="Obsidian 1.8.7 or newer"></a>
</p>

</div>

![Collate：2 枚のノートを並べ、異なる語句に色をつけたイメージ。プラグインのスクリーンショットではなく、コンセプトイラストです。](img/cover.svg)

Obsidian のネイティブ分割ペインで 2 つのノートを並べて開き、差分を単語単位で両側にハイライトするプラグインです。

段落の移動を含むマージビューでは、移動先ブロックに 1 行の判断バー（移動を採用 / 移動を却下 / 個別に処理）を表示し、移動元ブロックには元の位置へ戻るバッジを添えます。

中国語テキストは `Intl.Segmenter` で分かち書きするため、行単位ではなく語単位で差分をハイライトします。両ペインとも未保存のエディタバッファを優先して読み込み、短いデバウンス後に自動更新します。一致するテキストには色をつけず、ハイライト自体がノートへ書き込まれることはありません。現時点では左右（上下）のペインに同じ差分色を用いており、「こちら側に固有の語句」を示します（統一された追加/削除の方向ではありません）。

Collate は Till Friebe 氏の [obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff)（MIT）をもとに生まれ、現在は SigiL が ouatis の Obsidian 製品群のひとつとして、[Scriptorium](https://github.com/ouatis/obsidian-scriptorium)、[Desk Lamp](https://github.com/ouatis/obsidian-desklamp)、[Faircopy](https://github.com/ouatis/obsidian-qinggao)、[Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard) とともにメンテナンスしています。静かなパネルと細い罫線はシリーズ共通の視覚リズムで、配色とフォントは Obsidian のテーマに従います。UI 言語は英語と簡体字中国語に対応しています。

> [!NOTE]
> Collate はデスクトップ版 Obsidian 向けです（Windows で検証済み）。モバイル版には対応していません。

## インストール

Obsidian 1.8.7 以降が必要です。Obsidian 公式コミュニティプラグインから導入できます。コミュニティプラグインを有効にし、**設定 → コミュニティプラグイン → 参照** で **Collate** を検索してください。検索を省く場合は [Obsidian で開く](obsidian://show-plugin?id=bigao)。

手動で入れる場合は、[リリースページ](https://github.com/ouatis/obsidian-bigao/releases) から `main.js`、`manifest.json`、`styles.css` をダウンロードし、`<vault>/.obsidian/plugins/bigao/` に配置してからプラグインを有効化します。

## 使い方

コマンドパレットから以下のコマンドを実行します。

| コマンド | 内容 |
| --- | --- |
| `Collate: Start side-by-side comparison` | ノートを 1 つ選び、現在のノートの横に左右分割で並べて比較する |
| `Collate: Start top-and-bottom comparison` | 同様に、上下分割で並べて比較する |
| `Collate: Close side-by-side comparison` | Collate が開いた比較ペインを閉じる |
| `Collate: Compare two notes` | ドキュメント全体の差分ビューを開く |
| `Collate: Compare and merge` | ハンク単位のマージ操作つき差分ビューを開く |
| `Collate: Find sync conflicts and merge` | `sync-conflict` ノートを順に辿ってマージする |

リボンのアイコン（2 カラム）を押すと、コマンドパレットを開かずに左右比較を始められます。簡体字中国語の Obsidian では同じコマンドが `比稿：…` と表示されます。サイドパネルは執筆中のソース側カーソルに追従し、追従のオン/オフはパネルのヘッダーから切り替えられます。`Collate: Close side-by-side comparison` が閉じるのは Collate が開いたノートを表示したままのペインだけで、別用途に切り替えたペインはそのまま残します。草稿間で移動したブロックは 1 つの判断にまとめられ、移動の採用・却下・2 つの独立ハンクへの分割を選べます（移動中に微修正された箇所も明示し、改訂後の表現を保持します）。マージ操作はノートを書き換えるため、確定前に差分を確認しバックアップを残してください。

## 規模に関する注意

全体差分ビューの上限は 1 ノートあたり 4,000 行・1,000,000 文字、差分計算自体は 2,000 編集または 500 ms です。上限を超えた場合は誤って「差分なし」とせず明示的なメッセージを表示します。分割ペインのインラインハイライトは 1 ノート 4,000 行までで、上限を超えるとハイライトは空になります（「差分なし」の意味ではありません）。

エディタ上のハイライトには編集モードが必要です。閲覧モードでは同じ表示は保証されません。両ペインを開いたまま再読み込みした場合、比較ペアは自動で復元されます。Collate はデスクトップ専用プラグインであり、モバイルでは検証していません。

## 開発

```sh
npm ci && npm run verify
```

`npm run verify` が依存関係監査、厳格な TypeScript チェック、ESLint、ユニットテスト、本番ビルド、バンドルスモークテストまでを一括で検証します。メンテナンス規約は `AGENTS.md` にまとめています。

## ライセンス

上流に準じて MIT です。Collate は Till Friebe 氏の [obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff) をベースにしており、復元基準は上流の `1.1.2` タグ（`d566ded402f72e1508f33b640d6f96d7c32c9a00`）です。リボンアイコンは [Phosphor Icons](https://phosphoricons.com)（MIT）を使用しています。元の著作権表記およびサードパーティ表記は [LICENSE](LICENSE) と [NOTICE.md](NOTICE.md) に保持しています。

## デスクシリーズ

SigiL の**デスクシリーズ**の一部です。[Desk over panel](https://ouatis.com/2026/11/desk-over-panel/)（英語）の設計思想に沿い、いずれも単体で動作します。

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium)（Obsidian 長文テーマ） · [SIGIL](https://github.com/ouatis/hugo-theme-sigil)（ミニマルな Hugo テーマ） · [Desk Lamp](https://github.com/ouatis/obsidian-desklamp)（Obsidian 執筆フォーカスプラグイン） · [Faircopy](https://github.com/ouatis/obsidian-qinggao)（Obsidian 日中英混植整形・入力プラグイン） · [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard)（Obsidian スキル管理・配布プラグイン） · [プロジェクト一覧](https://ouatis.com/ja/projects/) · [hi@ouatis.com](mailto:hi@ouatis.com)
