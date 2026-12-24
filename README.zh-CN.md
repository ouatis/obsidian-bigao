<div align="center">

# Collate · 比稿

_两份稿子，并排放着。_

[English](./README.md) | **简体中文** | [日本語](./README.ja.md)

<a href="https://community.obsidian.md/plugins/bigao"><img src="img/open-in-obsidian-button.svg" alt="在 Obsidian 中打开 Collate" width="150"></a>

<p>
  <img src="https://img.shields.io/github/v/release/ouatis/obsidian-bigao?style=flat-square&label=version&color=ad3e32" alt="Latest release">
  <img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=$.bigao.downloads&style=flat-square&logo=obsidian&logoColor=white&label=downloads&color=d0a85c&cacheSeconds=3600" alt="Gallery downloads">
  <img src="https://img.shields.io/github/license/ouatis/obsidian-bigao?style=flat-square&label=license&color=2f6754" alt="MIT License">
  <a href="https://community.obsidian.md/plugins/bigao"><img src="https://img.shields.io/badge/Obsidian-1.8.7%2B-d0a85c?style=flat-square&logo=obsidian&logoColor=white" alt="Obsidian 1.8.7 or newer"></a>
</p>

</div>

![Collate：两张稿纸并排，差异的词在两侧着色。概念插画，非插件截图。](img/cover.svg)

在 Obsidian 原生左右或上下分屏中对照两篇 Markdown 笔记，并在两篇原文内按词高亮差异。

合并视图中的移动段落：移入块上是一行决定：接受移动、拒绝移动、拆开处理，移出块以徽章指回。

中文通过 `Intl.Segmenter` 分词，差异精确到词而不是整行。两侧都优先读取已打开笔记的未保存编辑缓冲区，编辑后短暂防抖刷新；相同内容不着色，高亮本身不改写笔记正文。分屏两侧目前使用相同的差异词配色，表示「这一侧独有的内容」，不代表统一的新增或删除方向。

比稿基于 Till Friebe 的 [obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff)（MIT）修改，现由 SigiL 维护，与 [Scriptorium](https://github.com/ouatis/obsidian-scriptorium)、[Desk Lamp](https://github.com/ouatis/obsidian-desklamp)、[Faircopy](https://github.com/ouatis/obsidian-qinggao)、[Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard) 同属 ouatis 的 Obsidian 家族：安静的面板与细线共享同一种节奏；配色与字体跟随你的 Obsidian 主题，提供中英文界面。

> [!NOTE]
> 比稿运行于桌面端 Obsidian（已在 Windows 实测）；不支持移动端。

## 安装

需要 Obsidian 1.8.7 或更新版本。在 **设置 → 第三方插件 → 浏览** 中搜索 **Collate** 即可安装，或在 Obsidian 里直接打开：[安装 Collate](obsidian://show-plugin?id=bigao)。

手动安装：从 [Releases 页面](https://github.com/ouatis/obsidian-bigao/releases)下载 `main.js`、`manifest.json`、`styles.css` 三个文件，放入 `<vault>/.obsidian/plugins/bigao/`，然后在第三方插件设置中启用。

## 命令

| 命令 | 作用 |
| --- | --- |
| `比稿：开启左右分屏对照` | 选择一篇笔记，在左右分屏中对照当前稿 |
| `比稿：开启上下分屏对照` | 同上，上下排列 |
| `比稿：关闭分屏对照` | 关闭由比稿创建且仍显示对照稿的窗格 |
| `比稿：对比两篇` | 全文差异视图 |
| `比稿：对比并合并` | 带逐段合并动作的全文差异视图 |
| `比稿：查找同步冲突并合并` | 逐篇处理 `sync-conflict` 笔记并合并 |

功能区的两栏图标可直接开启左右分屏对照，无需打开命令面板。英文界面的 Obsidian 中同样的命令显示为 `Collate: …`。侧边对照面板在写作时跟随原稿光标，面板头部有跟随开关。关闭命令不会关掉已被你改作他用的窗格。在两稿之间移动过的段落会被配成一对、合成一个决定：接受移动、拒绝移动，或拆开处理退回两段独立操作；近似移动（途中改过文字）会明确提示，并采用对照稿的文字。合并操作会修改笔记，确认前请检查差异并保留备份。

## 规模与限制

全文差异视图每篇最多 4,000 行、1,000,000 字符，差异计算上限为 2,000 次编辑或 500 毫秒；超限会显示明确提示，不会误报「无差异」。分屏行内高亮同样以每篇 4,000 行为上限，超限后高亮保持为空，不应据此判断两篇相同。

编辑器内高亮需要笔记处于编辑模式，不保证阅读模式显示同样效果；工作区重载后，只要两个对照窗格仍打开，对照关系与行内高亮会自动恢复。比稿为桌面端插件，不支持移动端。

## 开发与验证

```sh
npm ci && npm run verify
```

`npm run verify` 是完整的门禁：依赖审计、严格 TypeScript 检查、ESLint、源码单元测试、干净的生产构建与 bundle 冒烟测试。维护约定见 `AGENTS.md`。

## 来源与许可

MIT，沿用上游。比稿基于 [Till Friebe / obsidian-file-diff](https://github.com/friebetill/obsidian-file-diff)；还原所用基线为上游 `1.1.2` 标签（`d566ded402f72e1508f33b640d6f96d7c32c9a00`）。功能区图标出自 [Phosphor Icons](https://phosphoricons.com)（MIT）。原作者版权及第三方声明见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。

## 书桌系列

属于 SigiL 的**书桌系列**——遵循 [Desk over panel](https://ouatis.com/2026/11/desk-over-panel/)（英文）的克制工具群，每件只做一件事、均可独立使用。

[Scriptorium](https://github.com/ouatis/obsidian-scriptorium)（Obsidian 长文读写主题） · [SIGIL](https://github.com/ouatis/hugo-theme-sigil)（极简 Hugo 主题） · [Desk Lamp](https://github.com/ouatis/obsidian-desklamp)（Obsidian 写作聚焦插件） · [Faircopy](https://github.com/ouatis/obsidian-qinggao)（Obsidian 中英文混排与输入插件） · [Skill Switchboard](https://github.com/ouatis/obsidian-skill-switchboard)（Obsidian 技能维护与分发插件） · [全部项目](https://ouatis.com/projects/) · [hi@ouatis.com](mailto:hi@ouatis.com)
