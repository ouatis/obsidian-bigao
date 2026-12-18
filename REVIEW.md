# Review instructions

Failure in this repo means renaming persisted command/view IDs (`bigao-*`), reintroducing independently bundled CodeMirror 6 decorations (breaks new Markdown panes via duplicate `@codemirror/state`), mutating notes during inline diff, closing user-repurposed panes, removing bounded diff limits (4,000 lines / 1M chars / 2,000 edits / 500 ms), or leaking listeners/timers. Treat any of those as **Important**.

- Every claim about behavior must cite an exact file path and line number.
- When touching split-pane or async read/render paths, verify revision-counter guards prevent stale reads from overwriting newer buffers and failed `openFile()` cleans up empty panes.
- Verify zh-CN remains the default UI language, existing zh-CN command names stay verbatim, and new strings exist in both `en` and `zh-CN`.
- Skip `package-lock.json`, `dist/` build noise, and anything `npm run verify` already enforces.
- Style and naming suggestions are a **Nit**. Report five of those at most.
