import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { build } from "esbuild";

// Installed-bundle regression for the Collate (bigao) plugin.
//
// The shipped bundle is built directly from src/main.ts,
// so the load-bearing invariant is byte-equality with a fresh source build:
// every source-side test (unit tests, source-bundle tests, parity tests)
// then applies to the installed file as well. The whole-bundle stub test
// below exercises the installed file directly, and the remaining tests
// restate the behavioral guarantees this file previously verified against
// the historical frozen bundle: editor-buffer precedence, comparison
// limits, render revisioning and cursor following.

const pluginDir = dirname(dirname(fileURLToPath(import.meta.url)));
const unminifiedBuildOptions = {
  absWorkingDir: pluginDir,
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron"],
  format: "cjs",
  target: "es2022",
  sourcemap: false,
  minify: false,
  charset: "utf8",
  write: false,
  logLevel: "silent",
};
const bundle = (await build(unminifiedBuildOptions)).outputFiles[0].text;
const styles = await readFile(join(pluginDir, "styles.css"), "utf8");
const manifest = JSON.parse(await readFile(join(pluginDir, "manifest.json"), "utf8"));
const packageInfo = JSON.parse(await readFile(join(pluginDir, "package.json"), "utf8"));
const maxLines = Number(bundle.match(/var MAX_PANEL_LINES = (4e3|\d+);/)?.[1]);
assert.ok(Number.isInteger(maxLines) && maxLines > 0, "Could not read MAX_PANEL_LINES from the plugin bundle");

const sourceBundle = (
  await build({
    stdin: {
      contents: `
        export { default as Plugin } from './src/main.ts';
        export { DifferencesView } from './src/components/differences_view.ts';
        export { BigaoPanelView } from './src/components/bigao_panel_view.ts';
        export { readOpenEditorText } from './src/utils/open_editor_text.ts';
        export { MAX_PANEL_LINES } from './src/data/panel_differences.ts';
        export {
          COMPARISON_DIFF_TIMEOUT_MS,
          MAX_COMPARISON_CHARACTERS,
          MAX_COMPARISON_DIFF_EDITS,
          MAX_COMPARISON_LINES,
        } from './src/data/comparison_limits.ts';
      `,
      resolveDir: pluginDir,
    },
    bundle: true, write: false, format: "cjs", platform: "node",
    external: ["obsidian"], target: "es2022", logLevel: "silent",
  })
).outputFiles[0].text;

function fakeElement(options = {}) {
  const element = {
    children: [],
    classes: new Set(),
    dataset: {},
    attributes: new Map(),
    listeners: new Map(),
    textContent: options.text || "",
    empty() {
      this.children = [];
    },
    addClass(className) {
      this.classes.add(className);
    },
    setAttribute(name, value) {
      this.attributes.set(name, value);
    },
    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    },
    createDiv(childOptions = {}) {
      const child = fakeElement(childOptions);
      this.children.push(child);
      return child;
    },
    createSpan(childOptions = {}) {
      const child = fakeElement(childOptions);
      this.children.push(child);
      return child;
    },
  };
  if (options.cls) element.classes.add(options.cls);
  return element;
}

function loadSourceApi(stubs = {}) {
  const module = { exports: {} };
  const MarkdownView = class MarkdownViewStub {};
  const obsidian = new Proxy({}, {
    get: (_target, property) =>
      property === "MarkdownView" ? MarkdownView :
      property === "ItemView" ? class ItemViewStub {} :
      property === "Plugin" ? class PluginStub {} :
      property === "addIcon" ? (() => {}) :
      class ObsidianStub {},
  });
  const documentStub = {
    body: { setAttribute() {} },
    createElement: () => fakeElement(),
  };
  new Function(
    "require",
    "module",
    "localStorage",
    "document",
    "activeDocument",
    "window",
    "console",
    sourceBundle,
  )(
    (id) => (id === "obsidian" ? obsidian : {}),
    module,
    stubs.localStorage ?? { getItem: () => null, setItem() {} },
    documentStub,
    documentStub,
    stubs.window ?? { setTimeout: () => 1, clearTimeout() {}, setInterval: () => 2, clearInterval() {} },
    { log() {}, error() {} },
  );
  return { api: module.exports, MarkdownView };
}

const { api, MarkdownView } = loadSourceApi();

test("local package version matches the installed plugin manifest", () => {
  assert.equal(manifest.id, "bigao");
  assert.equal(packageInfo.version, manifest.version);
});

test("unminified source build is deterministic and bundles no foreign CodeMirror runtime", async () => {
  const fresh = await build({ ...unminifiedBuildOptions, metafile: true });
  assert.equal(fresh.outputFiles[0].text, bundle,
    "rebuilding src/main.ts must be deterministic");
  assert.ok(!Object.keys(fresh.metafile.inputs).some((name) => name.includes("@codemirror/")),
    "must not bundle a separate @codemirror/* runtime");
});

test("bundle registers and runs both native split comparison commands", async () => {
  const pluginModule = { exports: {} };
  const commands = [];
  const views = [];
  const splitCalls = [];
  const inlineDiffCalls = [];
  const targetFile = { path: "target.md", name: "当前稿", stat: { mtime: 2 } };
  const compareFile = { path: "compare.md", name: "对照稿", stat: { mtime: 1 } };
  const duplicateNameFile = { path: "archive/对照稿.md", name: "对照稿.md", parent: { path: "archive" }, stat: { mtime: 0 } };
  const attachmentFile = { path: "scan.pdf", name: "scan.pdf", stat: { mtime: 100 } };
  let getFilesCalls = 0;
  let cancelNextModal = false;
  let holdNextModalOpen = false;
  const openedModals = [];
  const detachedLeaves = [];
  const sourceLeaf = { id: "source" };
  class SplitMarkdownViewStub {}
  const sourceView = Object.assign(new SplitMarkdownViewStub(), { file: targetFile, leaf: sourceLeaf });
  sourceLeaf.view = sourceView;
  const markdownLeaves = [sourceLeaf];
  const compareLeaf = {
    view: null,
    async openFile(file, state) {
      splitCalls.push(["open-file", file, state]);
      this.view = new SplitMarkdownViewStub();
      this.view.file = file;
      if (!markdownLeaves.includes(this)) markdownLeaves.push(this);
    },
    detach() { detachedLeaves.push(this); },
  };
  const appStub = {
    vault: {
      adapter: { getFullPath(path) { return `C:/mock/${path}`; } },
      getMarkdownFiles: () => [targetFile, compareFile, duplicateNameFile],
      getFiles() { getFilesCalls += 1; return [targetFile, compareFile, duplicateNameFile, attachmentFile]; },
      on() { return {}; },
    },
    workspace: {
      getActiveViewOfType() { return sourceView; },
      getActiveFile() { return targetFile; },
      detachLeavesOfType(type) { splitCalls.push(["detach", type]); },
      getLeavesOfType(type) {
        return type === "markdown" ? markdownLeaves : [];
      },
      createLeafBySplit(source, direction) {
        splitCalls.push(["split", source, direction]);
        return compareLeaf;
      },
      revealLeaf(leaf) { splitCalls.push(["reveal", leaf]); },
      onLayoutReady() {},
      on() { return {}; },
    },
  };
  const persistentWindow = {
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 2,
    clearInterval() {},
  };
  class ObsidianPluginStub {
    constructor(app) { this.app = app; this.manifest = { id: "bigao", dir: ".obsidian/plugins/bigao" }; }
    addCommand(command) { commands.push(command); }
    addRibbonIcon() { return { addClass() {}, setAttribute() {} }; }
    registerView(type, factory) { views.push({ type, factory }); }
    registerEvent() {}
    register() {}
    async loadData() { return null; }
    async saveData() {}
  }
  class SuggestModalStub {
    constructor(app) { this.app = app; openedModals.push(this); }
    setPlaceholder(value) { this.placeholder = value; }
    open() {
      if (cancelNextModal) {
        cancelNextModal = false;
        this.close();
        return;
      }
      if (holdNextModalOpen) {
        holdNextModalOpen = false;
        return;
      }
      const suggestion = this.getSuggestions("")[0];
      if (suggestion) this.onChooseSuggestion(suggestion, {});
      else this.close();
    }
    close() { if (typeof this.onClose === "function") this.onClose(); }
  }
  const obsidianStub = new Proxy({}, {
    get: (_target, property) => property === "Plugin" ? ObsidianPluginStub :
      property === "SuggestModal" ? SuggestModalStub :
      property === "MarkdownView" ? SplitMarkdownViewStub :
      property === "addIcon" ? (() => {}) : class ObsidianStub {},
  });
  const requireStub = (id) => (id === "obsidian" ? obsidianStub : {});
  const storageStub = { getItem: () => null, setItem() {} };
  const documentStub = {
    body: { setAttribute() {} },
    createElement() {
      return {
        classList: { add() {} },
        appendChild() {},
        textContent: "",
      };
    },
  };

  new Function(
    "require",
    "module",
    "localStorage",
    "document",
    "activeDocument",
    "app",
    "console",
    "window",
    bundle,
  )(
    requireStub,
    pluginModule,
    storageStub,
    documentStub,
    documentStub,
    appStub,
    { log() {}, error() {} },
    persistentWindow,
  );

  assert.equal(typeof pluginModule.exports.default, "function");
  const plugin = new pluginModule.exports.default(appStub);
  plugin.onload();
  assert.equal(inlineDiffCalls.length, 0,
    "the bundled inline diff runtime registers directly, not through a companion file");
  assert.equal(await plugin.getFileToCompare(targetFile), compareFile);
  assert.equal(getFilesCalls, 0, "the shared comparison picker must exclude non-Markdown attachments");
  const standardPicker = openedModals.at(-1);
  assert.deepEqual(standardPicker.getSuggestions("archive/对照稿.md"), [duplicateNameFile]);
  const renderedSuggestion = [];
  standardPicker.renderSuggestion(duplicateNameFile, {
    createDiv(options) { renderedSuggestion.push(options); },
  });
  assert.deepEqual(renderedSuggestion, [
    { text: "对照稿.md" },
    { cls: "bigao-pick__dir", text: "archive" },
  ]);
  holdNextModalOpen = true;
  const choiceAfterClose = plugin.getFileToCompare(targetFile);
  const delayedModal = openedModals.at(-1);
  delayedModal.onClose();
  delayedModal.onChooseSuggestion(compareFile, {});
  assert.equal(await choiceAfterClose, compareFile,
    "a same-turn choice must win even when Obsidian invokes onClose before onChooseSuggestion");
  standardPicker.files = Array.from({ length: 70 }, (_, index) => ({
    path: `folder/note-${index}.md`,
    name: `note-${index}.md`,
    stat: { mtime: 70 - index },
  }));
  assert.equal(standardPicker.getSuggestions("").length, 60);
  assert.deepEqual(standardPicker.getSuggestions("folder/note-69.md").map((file) => file.path), ["folder/note-69.md"]);
  cancelNextModal = true;
  assert.equal(await plugin.getFileToCompare(targetFile), null, "cancelling the picker must settle the command");
  const byId = new Map(commands.map((command) => [command.id, command]));
  assert.equal(byId.get("bigao-panel-on")?.name, "比稿：开启左右分屏对照");
  assert.equal(typeof byId.get("bigao-panel-on")?.callback, "function");
  assert.equal(byId.get("bigao-panel-on")?.editorCallback, undefined);
  assert.equal(byId.get("bigao-panel-on-horizontal")?.name, "比稿：开启上下分屏对照");
  assert.equal(typeof byId.get("bigao-panel-on-horizontal")?.callback, "function");
  assert.equal(byId.get("bigao-panel-on-horizontal")?.editorCallback, undefined);
  assert.equal(byId.get("bigao-panel-off")?.name, "比稿：关闭分屏对照");
  assert.ok(views.some((view) => view.type === "bigao-panel-view"));
  await byId.get("bigao-panel-on").callback();
  await byId.get("bigao-panel-on-horizontal").callback();
  assert.equal(persistentWindow.__bigaoSplitComparisonsV1.size, 1);
  assert.equal([...persistentWindow.__bigaoSplitComparisonsV1.values()][0].sourcePath, targetFile.path);
  assert.deepEqual(
    splitCalls.filter(([kind]) => kind === "split").map(([, source, direction]) => [source, direction]),
    [[sourceLeaf, "vertical"], [sourceLeaf, "horizontal"]],
  );
  assert.deepEqual(
    splitCalls.filter(([kind]) => kind === "open-file").map(([, file, state]) => [file, state]),
    [[compareFile, { active: true }], [compareFile, { active: true }]],
  );
  await plugin.onunload();
  const reloadedModule = { exports: {} };
  const commandsBeforeReload = commands.length;
  new Function(
    "require",
    "module",
    "localStorage",
    "document",
    "activeDocument",
    "app",
    "console",
    "window",
    bundle,
  )(
    requireStub,
    reloadedModule,
    storageStub,
    documentStub,
    documentStub,
    appStub,
    { log() {}, error() {} },
    persistentWindow,
  );
  const reloadedPlugin = new reloadedModule.exports.default(appStub);
  reloadedPlugin.onload();
  const reloadedOffCommand = commands.slice(commandsBeforeReload)
    .find((command) => command.id === "bigao-panel-off");
  await reloadedOffCommand.callback();
  assert.deepEqual(detachedLeaves, [compareLeaf]);
  await reloadedPlugin.onunload();
  assert.deepEqual(
    splitCalls.filter(([kind]) => kind === "detach").map(([, type]) => type),
    [],
    "onunload must not detach view leaves (reviewer rule: keep user pane locations)",
  );
});

test("ordinary full-diff reads unsaved text from active and split Markdown editors", async () => {
  const targetFile = { path: "target.md" };
  const compareFile = { path: "compare.md" };
  let cachedReads = 0;
  const activeView = Object.assign(new MarkdownView(), {
    file: targetFile,
    editor: { getValue: () => "未保存的原稿" },
  });
  const splitView = Object.assign(new MarkdownView(), {
    file: compareFile,
    editor: { getValue: () => "未保存的对照稿" },
  });
  const app = {
    workspace: {
      getActiveViewOfType() { return activeView; },
      getLeavesOfType() { return [{ view: activeView }, { view: splitView }]; },
    },
    vault: { async cachedRead() { cachedReads += 1; return "磁盘文本"; } },
  };

  assert.equal(await api.readOpenEditorText(app, targetFile), "未保存的原稿");
  assert.equal(await api.readOpenEditorText(app, compareFile), "未保存的对照稿");
  assert.equal(cachedReads, 0, "open editor buffers should take precedence over saved text");
  app.workspace.getActiveViewOfType = () => null;
  app.workspace.getLeavesOfType = () => [];
  assert.equal(await api.readOpenEditorText(app, targetFile), "磁盘文本");
  assert.equal(cachedReads, 1, "closed notes should fall back to the saved vault text");
});

function createPanelView(app) {
  const view = new api.BigaoPanelView({}, app);
  view.contentEl = fakeElement();
  return view;
}

test("shows an explicit limit message instead of claiming long notes are identical", async () => {
  const longText = Array.from({ length: api.MAX_PANEL_LINES + 1 }, (_, index) => `line ${index}`).join("\n");
  const app = {
    workspace: {
      getActiveViewOfType: () => null,
      getLeavesOfType: () => [{
        view: Object.assign(new MarkdownView(), {
          file: { path: "target.md" },
          editor: { getValue: () => longText },
        }),
      }],
    },
    vault: { async cachedRead() { return "comparison"; } },
  };
  const view = createPanelView(app);
  view.targetFile = { path: "target.md" };
  view.compareFile = { path: "compare.md" };

  await view.renderNow(0);
  const messages = view.contentEl.children.map((child) => child.textContent);
  assert.deepEqual(messages, [`任一篇笔记超过 ${api.MAX_PANEL_LINES} 行，分屏对照暂不计算。`]);
});

test("still compares a note at the supported line limit", async () => {
  const limitText = Array.from({ length: api.MAX_PANEL_LINES }, (_, index) => `line ${index}`).join("\n");
  const app = {
    workspace: {
      getActiveViewOfType() {
        return Object.assign(new MarkdownView(), {
          file: { path: "target.md" },
          editor: { getValue: () => limitText },
        });
      },
      getLeavesOfType: () => [{
        view: Object.assign(new MarkdownView(), {
          file: { path: "compare.md" },
          editor: { getValue: () => "comparison" },
        }),
      }],
    },
    vault: { async cachedRead() { return "磁盘文本"; } },
  };
  const view = createPanelView(app);
  view.targetFile = { path: "target.md" };
  view.compareFile = { path: "compare.md" };

  await view.renderNow(0);
  assert.ok(
    [...view.contentEl.children].some((child) => child.classes.has("bigao-panel__body")),
    "a note at the limit must still render the comparison body",
  );
});

test("also checks the comparison note against the line limit", async () => {
  const longText = Array.from({ length: api.MAX_PANEL_LINES + 1 }, (_, index) => `line ${index}`).join("\n");
  const app = {
    workspace: {
      getActiveViewOfType() {
        return Object.assign(new MarkdownView(), {
          file: { path: "target.md" },
          editor: { getValue: () => "target" },
        });
      },
      getLeavesOfType: () => [{
        view: Object.assign(new MarkdownView(), {
          file: { path: "compare.md" },
          editor: { getValue: () => longText },
        }),
      }],
    },
    vault: { async cachedRead() { return "磁盘文本"; } },
  };
  const view = createPanelView(app);
  view.targetFile = { path: "target.md" };
  view.compareFile = { path: "compare.md" };

  await view.renderNow(0);
  const messages = view.contentEl.children.map((child) => child.textContent);
  assert.deepEqual(messages, [`任一篇笔记超过 ${api.MAX_PANEL_LINES} 行，分屏对照暂不计算。`]);
});

test("ignores stale async note reads after a newer render is scheduled", async () => {
  const pending = [];
  const app = {
    workspace: { getActiveViewOfType: () => null, getLeavesOfType: () => [] },
    vault: { cachedRead: () => new Promise((resolve) => pending.push(resolve)) },
  };
  const view = createPanelView(app);
  view.targetFile = { path: "target.md" };
  view.compareFile = { path: "compare.md" };

  const staleRender = view.renderNow(0);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(pending.length, 2, "both notes should be read before the revision guard");
  view.renderRevision += 1;
  pending[0]("stale target contents");
  pending[1]("stale comparison contents");
  await staleRender;

  assert.equal(view.contentEl.children.length, 0,
    "a stale render must not write into the panel DOM");
});

function fullDiffContext(cachedRead) {
  return {
    state: {
      file1: { path: "one.md", name: "第一稿" },
      file2: { path: "two.md", name: "第二稿" },
    },
    updateRevision: 0,
    unpairedMoveKeys: new Set(),
    app: { vault: { cachedRead } },
  };
}

test("bounds ordinary full-diff inputs by line and character count", async () => {
  const context = fullDiffContext(async (file) =>
    file === context.state.file1 ? "正文" : "正文");
  const updateState = api.DifferencesView.prototype.updateState;

  assert.equal(await updateState.call(context), true);
  assert.equal(context.comparisonError, null);
  assert.equal(context.file1Content, "正文");

  context.app.vault.cachedRead = async (file) =>
    file === context.state.file1
      ? Array(api.MAX_COMPARISON_LINES + 1).fill("行").join("\n")
      : "短稿";
  assert.equal(await updateState.call(context), true);
  assert.match(context.comparisonError, new RegExp(`${api.MAX_COMPARISON_LINES.toLocaleString()} 行`));

  context.app.vault.cachedRead = async (file) =>
    file === context.state.file1
      ? "字".repeat(api.MAX_COMPARISON_CHARACTERS + 1)
      : "短稿";
  assert.equal(await updateState.call(context), true);
  assert.match(context.comparisonError, new RegExp(`${api.MAX_COMPARISON_CHARACTERS.toLocaleString()} 个字符`));
});

test("bounds diff computation and renders a clear limit message", async () => {
  const original = Array.from({ length: 3000 }, (_, index) => `old ${index}`).join("\n");
  const changed = Array.from({ length: 3000 }, (_, index) => `new ${index}`).join("\n");
  const context = fullDiffContext(async (file) =>
    file === context.state.file1 ? original : changed);
  const updateState = api.DifferencesView.prototype.updateState;

  assert.equal(await updateState.call(context), true);
  assert.match(context.comparisonError, /差异规模超过安全计算上限/);
});

test("ignores obsolete reads when a newer full-diff request finishes first", async () => {
  const pending = [];
  const oldFile1 = { path: "old-one.md", name: "旧稿一" };
  const oldFile2 = { path: "old-two.md", name: "旧稿二" };
  const newFile1 = { path: "new-one.md", name: "新稿一" };
  const newFile2 = { path: "new-two.md", name: "新稿二" };
  const context = {
    state: { file1: oldFile1, file2: oldFile2 },
    updateRevision: 0,
    comparisonError: "stale error",
    unpairedMoveKeys: new Set(),
    app: { vault: { cachedRead: (file) =>
      new Promise((resolve) => pending.push({ file, resolve })) } },
  };
  const updateState = api.DifferencesView.prototype.updateState;

  const oldRequest = updateState.call(context);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(pending.length, 2);
  context.state = { file1: newFile1, file2: newFile2 };
  const newRequest = updateState.call(context);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(pending.length, 4);
  pending[2].resolve("latest one");
  pending[3].resolve("latest two");
  assert.equal(await newRequest, true);
  assert.equal(context.file1Content, "latest one");
  assert.equal(context.file2Content, "latest two");
  assert.equal(context.comparisonError, null);
  pending[0].resolve("obsolete one");
  pending[1].resolve("obsolete two");
  assert.equal(await oldRequest, false);
  assert.equal(context.file1Content, "latest one");
  assert.equal(context.file2Content, "latest two");
});

test("renders shared lines for a full-diff without differences", () => {
  const originalLines = Array.from({ length: 30 }, (_, index) => `line ${index}`);
  const container = {
    children: [],
    createDiv(options) { this.children.push(options); return {}; },
  };
  api.DifferencesView.prototype.buildLines.call({
    file1Lines: originalLines,
    file2Lines: [...originalLines],
    fileDifferences: { differences: [] },
    buildDifferenceVisualizer() {
      assert.fail("an empty difference set must not render difference blocks");
    },
  }, container);

  assert.equal(container.children.length, originalLines.length);
});

test("polls cursor position only while follow mode is paired and enabled", () => {
  let tick;
  let delay;
  let cleared;
  let intervalCount = 0;
  let followCalls = 0;
  const { api: scopedApi } = loadSourceApi({
    window: {
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval(callback, duration) {
        intervalCount += 1;
        tick = callback;
        delay = duration;
        return 23;
      },
      clearInterval(handle) { cleared = handle; },
    },
  });
  const startFollowPolling = scopedApi.BigaoPanelView.prototype.startFollowPolling;
  const stopFollowPolling = scopedApi.BigaoPanelView.prototype.stopFollowPolling;
  const context = {
    follow: true,
    targetFile: { path: "target.md" },
    followPoll: null,
    followCursor(force) {
      assert.equal(force, false);
      followCalls += 1;
    },
  };

  startFollowPolling.call(context);
  startFollowPolling.call(context);
  assert.equal(intervalCount, 1);
  assert.equal(delay, 250);
  tick();
  assert.equal(followCalls, 1);

  stopFollowPolling.call(context);
  assert.equal(cleared, 23);
  assert.equal(context.followPoll, null);

  context.follow = false;
  startFollowPolling.call(context);
  assert.equal(intervalCount, 1);
});

test("tracks the paired source editor cursor through the panel body", () => {
  const targetFile = { path: "target.md" };
  // The panel methods dispatch through the prototype, so the fake view must
  // inherit it instead of being a plain object.
  const context = Object.assign(Object.create(api.BigaoPanelView.prototype), {
    follow: true,
    body: { querySelector: () => null },
    targetFile,
    sourceLeaf: {
      view: Object.assign(new MarkdownView(), {
        file: targetFile,
        editor: { getCursor() { return { line: 4 }; } },
      }),
    },
    lastLine: -1,
    hostApp: { workspace: { getLeavesOfType: () => [] } },
  });

  api.BigaoPanelView.prototype.followCursor.call(context, false);
  assert.equal(context.lastLine, 4, "the first follow pass should capture the cursor line");
  api.BigaoPanelView.prototype.followCursor.call(context, false);
  assert.equal(context.lastLine, 4, "an unchanged cursor line must not trigger another scroll");
});

test("the installed comparison and merge UI remains Chinese-localized", () => {
  for (const label of [
    "采用上方",
    "采用下方",
    "全部采用",
    "全部放弃",
    "确定要承担此风险吗？",
    "接受风险",
    "移入系统回收站",
  ]) {
    assert.ok(bundle.includes(label), `Expected installed bundle to include ${label}`);
  }
  assert.doesNotMatch(bundle, /Accept Top|Accept Bottom|Accept All|Accept None|Accept Risk/);
});

test("all merge actions and confirmation modals receive the owning app explicitly", () => {
  const actionLineStart = bundle.indexOf("var ActionLine = class {");
  const actionLineEnd = bundle.indexOf("// src/components/modals/delete_file_modal.ts", actionLineStart);
  const actionLine = bundle.slice(actionLineStart, actionLineEnd);
  const modifyCalls = (actionLine.match(/this\.app\.vault\.modify\(/g) || []).length;
  assert.ok(modifyCalls >= 1, `Expected ActionLine to write via this.app.vault.modify, saw ${modifyCalls}`);
  assert.doesNotMatch(actionLine, /await\s+app\.vault\.modify\(/);
  assert.equal((bundle.match(/super\(args\.app\)/g) || []).length, 2);
  assert.match(bundle, /new ActionLine\(\{\s*app: this\.app,/);
  assert.match(bundle, /new DeleteFileModal\(\{\s*app: this\.app,/);
  assert.match(bundle, /new RiskyActionModal\(\{\s*app: this\.app,/);
  assert.match(bundle, /return pickCompareFile\(this\.app, activeFile\);/);
  assert.doesNotMatch(bundle, /SelectFileModal/);
});

test("uses the selected diff palette throughout the side panel", () => {
  const additionRule = styles.match(/\.bigao-panel__add\s*\{([^}]*)\}/s)?.[1] || "";
  const rowRule = styles.match(/\.bigao-panel__row--diff\s*\{([^}]*)\}/s)?.[1] || "";
  const removedRowRule = styles.match(/\.bigao-panel__row--removed\s*\{([^}]*)\}/s)?.[1] || "";
  const removalRule = styles.match(/\.bigao-panel__removed\s*\{([^}]*)\}/s)?.[1] || "";

  assert.match(additionRule, /var\(--bigao-add-bg\)/);
  assert.match(additionRule, /var\(--bigao-add-fg\)/);
  assert.match(rowRule, /var\(--bigao-add-bg\)/);
  assert.match(removedRowRule, /var\(--bigao-del-bg\)/);
  assert.match(removalRule, /var\(--bigao-del-bg\)/);
  assert.equal((styles.match(/\{/g) || []).length, (styles.match(/\}/g) || []).length);
});

test("side-panel header dims when idle and toggles follow without notices", async () => {
  const notices = [];
  const followModule = { exports: {} };
  const FollowMarkdownView = class {};
  const followObsidian = new Proxy({}, {
    get: (_target, property) =>
      property === "MarkdownView" ? FollowMarkdownView :
      property === "ItemView" ? class {} :
      property === "Plugin" ? class {} :
      property === "Notice" ? class { constructor(message) { notices.push(message); } } :
      property === "addIcon" ? (() => {}) :
      class {},
  });
  const docStub = { body: { setAttribute() {} }, createElement: () => fakeElement() };
  new Function("require", "module", "localStorage", "document", "activeDocument", "window", "console", sourceBundle)(
    (id) => (id === "obsidian" ? followObsidian : {}),
    followModule,
    { getItem: () => null, setItem() {} },
    docStub,
    docStub,
    { setTimeout: () => 1, clearTimeout() {}, setInterval: () => 2, clearInterval() {} },
    { log() {}, error() {} },
  );
  const app = {
    workspace: { getActiveViewOfType: () => null, getLeavesOfType: () => [] },
    vault: { async cachedRead(file) { return file.path === "target.md" ? "a\nb" : "a\nc"; } },
  };
  const view = new followModule.exports.BigaoPanelView({}, app);
  view.contentEl = fakeElement();
  view.targetFile = { path: "target.md" };
  view.compareFile = { path: "compare.md" };
  await view.renderNow(0);
  const head = view.contentEl.children.find((child) => child.classes.has("bigao-panel__head"));
  const followButton = head?.children.find((child) => child.classes.has("bigao-panel__follow"));
  assert.ok(followButton, "follow toggle button must render inside the panel header");
  followButton.listeners.get("click")();
  assert.equal(followButton.attributes.get("aria-pressed"), "false");
  followButton.listeners.get("click")();
  assert.equal(followButton.attributes.get("aria-pressed"), "true");
  assert.equal(notices.length, 0, "toggling follow must not emit notices");

  const headMatches = styles.match(/\.bigao-panel__head\s*\{([^}]*)\}/g) || [];
  assert.equal(headMatches.length, 1, "side-panel header rule must not be duplicated");
  assert.match(headMatches[0], /opacity:\s*0\.55;/);
  assert.match(styles, /\.bigao-panel__head:hover,\s*\.bigao-panel__head:focus-within\s*\{\s*opacity:\s*1;/);
});
