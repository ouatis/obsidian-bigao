# AGENTS.md — Collate（比稿）

Obsidian 双稿并排与逐词对比插件（manifest `id`: `bigao`，name: `Collate`，中文名「比稿」，原作者 Till Friebe 署名保留在 README 与 LICENSE）。遵循 **Desk over panel**（https://ouatis.com/2026/11/desk-over-panel/）：差异高亮只标“此侧独有”，收敛在 6 条稳定命令内，使用 `Intl.Segmenter` 中文按词分词，绝不静默改写笔记。

## 构建与验证

```bash
npm run verify        # 依赖审计 → 严格 TS → ESLint → 纯逻辑与未压缩构建测试 → 生产构建 → 压缩 bundle 冒烟
npm run build         # 生成 dist/main.js（不自动安装到本地 vault，未经明确请求不覆盖本地安装版）
npm run test:obsidian # 独立临时资料目录桌面验证（须提供 BIGAO_OBSIDIAN_EXE / BIGAO_OBSIDIAN_ASAR，严禁复用真实配置）
```

- 源码 `src/` 是唯一真源；产物输出到 `dist/main.js`（由 GitHub Releases 分发，根目录不再跟踪 `main.js`）。
- 发版前用 `npm version patch|minor --no-git-tag-version` 同步 `package.json` / `manifest.json` / `versions.json`，提交并打与 manifest 一致的 tag（无用户请求不发布、不推送、不覆盖本地安装版）。

## 不可破坏的本地契约

- **稳定持久化标识（禁止改名）**：命令 ID `bigao-panel-on`、`bigao-panel-on-horizontal`、`bigao-panel-off`、`bigao-compare`、`bigao-compare-and-merge`、`bigao-find-sync-conflicts`；视图 ID `bigao-differences-view`、`bigao-panel-view`（保留旧工作区兼容恢复）；派生前缀由 `src/ids.ts` 统一管理。
- **双语默认与文案**：简体中文为默认界面语言（Obsidian 英文界面自动切英文，`bigao-language` 可显式覆盖）；新增用户可见文案须同步 `src/locales/{en,zh-CN}.ts`，已发布 zh-CN 命令名逐字保持一致。
- **禁止独立打包 CodeMirror 扩展**：历史尝试向 Obsidian 注册独立打包的 CM6 decorations 会因双份 `@codemirror/state` 冲突导致新 Markdown 窗格无法打开。当前以只读 DOM 覆盖层绘制分屏差异（底色位于正文与选择层下方）；除非直接从 Obsidian 同运行时拿到兼容模块并在真实分屏验证，否则不要引入独立 CM6 扩展。
- **窗格与生命周期安全**：原生分屏不改动原稿窗格；同方向重选对照稿复用窗格；关闭命令只关插件创建且仍显示原对照稿的窗格，不关用户已改作他用的窗格。`openFile()` 若未成功加载目标 Markdown，须关闭空窗格、保留旧面板并提示失败。所有监听器与计时器在视图关闭/插件卸载时清理。
- **有界计算与竞态防线**：普通全文差异上限 4,000 行 / 1,000,000 字符，差异计算上限 2,000 次编辑或 500 ms，超限须明确提示而非误报“无差异”。两篇笔记并行读取，优先取已打开编辑器的未保存文本，并通过递增修订号阻止过期读取覆盖新稿。
- **选择器与合并边界**：稿件选择器只列 Markdown 笔记并排除当前稿，最多展示 60 项，取消以 `null` 结束；合并操作必须通过显式传入的 Obsidian `App` 执行并保留风险确认。
