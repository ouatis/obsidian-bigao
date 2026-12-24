<div align="center">

# Collate

_Two drafts, side by side._

**English** | [简体中文](./README.zh-CN.md) | [日本語](./README.ja.md)

<a href="https://community.obsidian.md/plugins/bigao"><img src="img/open-in-obsidian-button.svg" alt="Open Collate in Obsidian" width="150"></a>

<p>
  <img src="https://img.shields.io/github/v/release/ouatis/obsidian-bigao?style=flat-square&label=version&color=ad3e32" alt="Latest release">
  <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=$.bigao.downloads&style=flat-square&logo=obsidian&logoColor=white&label=downloads&color=d0a85c&cacheSeconds=3600" alt="Gallery downloads">
  <img src="https://img.shields.io/github/license/ouatis/obsidian-bigao?style=flat-square&label=license&color=2f6754" alt="MIT License">
  <a href="https://community.obsidian.md/plugins/bigao"><img src="https://img.shields.io/badge/Obsidian-1.8.7%2B-d0a85c?style=flat-square&logo=obsidian&logoColor=white" alt="Obsidian 1.8.7 or newer"></a>
</p>

</div>

![Collate: two note sheets side by side, differing words tinted in both. Concept illustration, not a plugin screenshot.](img/cover.svg)

An Obsidian plugin that opens two notes in a native split and marks what differs between them — in both notes, down to the word.

In the merge view of a moved paragraph, the moved-in block carries one decision line — Accept move, Reject move, Handle separately — and the moved-out block links back with a badge.

Chinese text is segmented through `Intl.Segmenter` for word-level diffs. Both sides read unsaved editor buffers first, refresh after a short debounce, and never write to the notes. Both split panes share the same difference tint ("unique to this side"), rather than an add/delete direction.

Collate grew out of Till Friebe's [obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff) (MIT) and is maintained by SigiL alongside [Scriptorium](https://github.com/ouatis/obsidian-scriptorium), [Desk Lamp](https://github.com/ouatis/obsidian-desklamp), [Faircopy](https://github.com/ouatis/obsidian-qinggao), and [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard). Colors and fonts follow your Obsidian theme; English and Simplified Chinese are supported.

> [!NOTE]
> Collate runs on desktop Obsidian (verified on Windows); mobile is not supported.

## Install

Requires Obsidian 1.8.7 or newer. Install from **Settings → Community plugins → Browse** (search **Collate**), or [open it in Obsidian](obsidian://show-plugin?id=bigao).

Manual install: download `main.js`, `manifest.json`, and `styles.css` from the [releases page](https://github.com/ouatis/obsidian-bigao/releases), place them in `<vault>/.obsidian/plugins/bigao/`, and enable the plugin.

## Use

| Command | What it does |
| --- | --- |
| `Collate: Start side-by-side comparison` | Pick a note and open it next to the current one in a left/right split |
| `Collate: Start top-and-bottom comparison` | The same, stacked vertically |
| `Collate: Close side-by-side comparison` | Close the comparison panes Collate created |
| `Collate: Compare two notes` | Full-document diff view |
| `Collate: Compare and merge` | Diff view with per-hunk merge actions |
| `Collate: Find sync conflicts and merge` | Walk through `sync-conflict` notes and merge them one by one |

The ribbon icon (two columns) starts side-by-side comparison directly; in Simplified Chinese Obsidian the commands read `比稿：…`. The side panel follows the source cursor while you write (toggle in its header), and `Close side-by-side comparison` leaves repurposed panes untouched. Moved blocks pair into one decision (accept, reject, or split; near-moves note route edits). Merge actions modify notes — review differences and keep backups before confirming.

## Notes on scale

Full-diff is bounded to 4,000 lines and 1,000,000 characters per note, and diff computation to 2,000 edits or 500 ms; inline split highlighting caps at 4,000 lines per note. Oversized inputs show a notice or empty highlight rather than a false "no differences".

Editor highlighting requires editing mode, and open comparison pairs restore automatically on reload. Collate is desktop-only and untested on mobile.

## Development

```sh
npm ci && npm run verify
```

`npm run verify` runs dependency audit, strict TypeScript, ESLint, unit tests, production build, and bundle smoke tests. Maintenance conventions live in `AGENTS.md`.

## License

MIT, following upstream. Collate is based on [obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff) by Till Friebe; the restoration baseline is the upstream `1.1.2` tag (`d566ded402f72e1508f33b640d6f96d7c32c9a00`). Ribbon icon from [Phosphor Icons](https://phosphoricons.com) (MIT). Original copyright and third-party notices live in [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

## Desk Series

Part of SigiL's **Desk Series** — quiet instruments built under [Desk over panel](https://ouatis.com/2026/11/desk-over-panel/). Each tool does one job and works independently.

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium) (Obsidian reading & writing theme) · [SIGIL](https://github.com/ouatis/hugo-theme-sigil) (Minimal Hugo theme) · [Desk Lamp](https://github.com/ouatis/obsidian-desklamp) (Obsidian focus-mode plugin) · [Faircopy](https://github.com/ouatis/obsidian-qinggao) (Obsidian CJK Markdown formatting plugin) · [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard) (Obsidian Agent Skills sync plugin) · [All projects](https://ouatis.com/en/projects/) · [hi@ouatis.com](mailto:hi@ouatis.com)
