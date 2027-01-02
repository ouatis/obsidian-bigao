import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const diffViewBundle = (
	await build({
		entryPoints: [join(root, 'src', 'components', 'differences_view.ts')],
		bundle: true,
		write: false,
		external: ['obsidian'],
		format: 'cjs',
		target: 'es2022',
	})
).outputFiles[0].text;

const pluginBundle = (
	await build({
		entryPoints: [join(root, 'src', 'main.ts')],
		bundle: true,
		write: false,
		external: ['obsidian'],
		format: 'cjs',
		target: 'es2022',
	})
).outputFiles[0].text;

function makeFakeElement(tag = 'div', opts = {}) {
	const el = {
		tag,
		cls: opts.cls ?? '',
		textContent: opts.text ?? '',
		children: [],
		listeners: new Map(),
		scrollTop: 0,
		classList: {
			add(...names) {
				el.cls = [el.cls, ...names].filter(Boolean).join(' ');
			},
		},
		addClass(name) {
			el.classList.add(name);
		},
		empty() {
			el.children.length = 0;
			el.textContent = '';
		},
		createDiv(options = {}) {
			const child = makeFakeElement('div', typeof options === 'string' ? { cls: options } : options);
			el.children.push(child);
			return child;
		},
		createSpan(options = {}) {
			const child = makeFakeElement('span', typeof options === 'string' ? { cls: options } : options);
			el.children.push(child);
			return child;
		},
		createEl(childTag, options = {}) {
			const child = makeFakeElement(childTag, options);
			el.children.push(child);
			return child;
		},
		appendChild(child) {
			el.children.push(child);
			return child;
		},
		addEventListener(type, fn) {
			const list = el.listeners.get(type) ?? [];
			list.push(fn);
			el.listeners.set(type, list);
		},
		onClickEvent(fn) {
			el.addEventListener('click', fn);
		},
		getElementsByClassName(name) {
			const found = [];
			const walk = (node) => {
				if (node.cls?.split(/\s+/).includes(name)) found.push(node);
				for (const child of node.children ?? []) walk(child);
			};
			walk(el);
			return found;
		},
		getBoundingClientRect() {
			return { top: 200, left: 0, width: 400, height: 40 };
		},
		scrollTo({ top }) {
			el.scrollTop = top;
		},
	};
	return el;
}

function findButtons(rootEl) {
	const out = [];
	const walk = (node) => {
		if (node.tag === 'button') out.push(node);
		for (const child of node.children ?? []) walk(child);
	};
	walk(rootEl);
	return out;
}

function createDiffHarness({ file1Text, file2Text, disk1Text, disk2Text, failModifyOn }) {
	const files = new Map([
		['a.md', disk1Text ?? file1Text],
		['b.md', disk2Text ?? file2Text],
	]);
	const editorTexts = new Map();
	if (disk1Text !== undefined) editorTexts.set('a.md', file1Text);
	if (disk2Text !== undefined) editorTexts.set('b.md', file2Text);

	const notices = [];
	const openedDeleteModals = [];
	const vaultListeners = new Map();
	const workspaceListeners = new Map();
	let modifyCalls = 0;

	class ItemViewStub {
		constructor(leaf) {
			this.leaf = leaf;
			this.app = leaf.app;
			this.contentEl = leaf.contentEl;
		}
		registerEvent() {}
		async setState() {}
		onunload() {}
	}
	class ModalStub {
		constructor(app) {
			this.app = app;
			this.modalEl = makeFakeElement('div');
			this.contentEl = makeFakeElement('div');
		}
		open() {
			openedDeleteModals.push(this);
			this.onOpen?.();
		}
		close() {
			this.onClose?.();
		}
	}
	class MarkdownViewStub {}
	class NoticeStub {
		constructor(msg) { notices.push(msg); }
	}

	const file1 = { path: 'a.md', name: 'a.md' };
	const file2 = { path: 'b.md', name: 'b.md' };
	const leaves = [];
	for (const [path, file] of [['a.md', file1], ['b.md', file2]]) {
		if (editorTexts.has(path)) {
			const view = Object.assign(new MarkdownViewStub(), {
				file,
				editor: { getValue: () => editorTexts.get(path) },
			});
			leaves.push({ view });
		}
	}

	const app = {
		workspace: {
			getActiveViewOfType: () => null,
			getLeavesOfType: (type) => (type === 'markdown' ? leaves : []),
			on(event, cb) {
				workspaceListeners.set(event, cb);
				return { event };
			},
		},
		vault: {
			on(event, cb) {
				vaultListeners.set(event, cb);
				return { event };
			},
			async cachedRead(file) {
				return files.get(file.path);
			},
			async modify(file, content) {
				modifyCalls += 1;
				if (failModifyOn && failModifyOn(file.path, modifyCalls)) {
					throw new Error('disk write failed');
				}
				files.set(file.path, content);
				if (editorTexts.has(file.path)) editorTexts.set(file.path, content);
				await vaultListeners.get('modify')?.(file);
			},
		},
		fileManager: {
			async trashFile(file) {
				files.delete(file.path);
			},
		},
	};

	const module = { exports: {} };
	new Function(
		'require', 'module', 'window', 'createDiv', 'createSpan', 'sleep', 'console', diffViewBundle
	)(
		(id) => (id === 'obsidian' ? {
			ItemView: ItemViewStub,
			Modal: ModalStub,
			MarkdownView: MarkdownViewStub,
			Notice: NoticeStub,
		} : {}),
		module,
		{ setTimeout, clearTimeout, moment: { locale: () => 'en' } },
		() => makeFakeElement('div'),
		() => makeFakeElement('span'),
		() => Promise.resolve(),
		{ log() {}, error() {} },
	);

	const contentEl = makeFakeElement('div');
	let detached = false;
	const leaf = {
		app,
		contentEl,
		detach() { detached = true; },
		updateHeader() {},
	};
	const view = new module.exports.DifferencesView(leaf);
	return {
		view,
		file1,
		file2,
		files,
		editorTexts,
		notices,
		openedDeleteModals,
		vaultListeners,
		contentEl,
		getModifyCalls: () => modifyCalls,
		isDetached: () => detached,
	};
}

async function clickButton(btn) {
	const handlers = btn.listeners.get('click') ?? [];
	for (const fn of handlers) {
		await fn({ preventDefault() {} });
	}
	await new Promise((resolve) => setTimeout(resolve, 15));
}

test('Reject move restores the moved paragraph to file2 in both down and up moves', async () => {
	for (const [label, f1, f2] of [
		['moved-down', 'Alpha paragraph\nBeta paragraph\nGamma paragraph', 'Beta paragraph\nGamma paragraph\nAlpha paragraph'],
		['moved-up', 'Beta paragraph\nGamma paragraph\nAlpha paragraph', 'Alpha paragraph\nBeta paragraph\nGamma paragraph'],
		['near-move', 'Alpha beta gamma\nMiddle line\nEnd line', 'Middle line\nEnd line\nAlpha beta delta'],
	]) {
		const h = createDiffHarness({ file1Text: f1, file2Text: f2 });
		await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
		const rejectBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Reject move');
		assert.ok(rejectBtn, `${label}: expected Reject move button`);
		await clickButton(rejectBtn);
		assert.equal(h.files.get('b.md'), f1, `${label}: file2 must converge to file1 without deleting paragraph`);
		assert.equal(h.files.get('a.md'), f1, `${label}: file1 must stay untouched`);
	}
});

test('Accept move converges file1 to file2', async () => {
	const f1 = 'Alpha paragraph\nBeta paragraph\nGamma paragraph';
	const f2 = 'Beta paragraph\nGamma paragraph\nAlpha paragraph';
	const h = createDiffHarness({ file1Text: f1, file2Text: f2 });
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	const acceptBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Accept move');
	assert.ok(acceptBtn);
	await clickButton(acceptBtn);
	assert.equal(h.files.get('a.md'), f2);
	assert.equal(h.files.get('b.md'), f2);
});

test('Keep top preserves a single blank line instead of deleting it', async () => {
	const h = createDiffHarness({ file1Text: 'A\n\nC', file2Text: 'A\nB\nC' });
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	const keepTopBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Keep top');
	assert.ok(keepTopBtn);
	await clickButton(keepTopBtn);
	assert.equal(h.files.get('b.md'), 'A\n\nC');
});

test('CRLF and trailing two-space hard breaks are preserved and never falsely trigger DeleteFileModal', async () => {
	const h = createDiffHarness({
		file1Text: 'Line one  \r\nLine two  \r\nLine three',
		file2Text: 'Line one  \r\nLine two\r\nLine three',
	});
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	assert.equal(h.openedDeleteModals.length, 0, 'trailing-space difference must not open delete modal');
	const keepTopBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Keep top');
	assert.ok(keepTopBtn, 'trailing-space difference must appear as a real hunk');
	await clickButton(keepTopBtn);
	assert.equal(h.files.get('b.md'), 'Line one  \r\nLine two  \r\nLine three');
});

test('Unsaved editor edits matching file2 do not open DeleteFileModal while disk differs', async () => {
	const h = createDiffHarness({
		file1Text: 'Same in editor',
		file2Text: 'Same in editor',
		disk1Text: 'Different on disk',
		disk2Text: 'Same in editor',
	});
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	await new Promise((resolve) => setTimeout(resolve, 25));
	assert.equal(h.openedDeleteModals.length, 0);
});

test('Stale snapshot aborts write without clobbering concurrent edits', async () => {
	const h = createDiffHarness({ file1Text: 'A\nB\nC', file2Text: 'A\nX\nC' });
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	const keepTopBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Keep top');
	assert.ok(keepTopBtn);
	// Simulate an edit arriving after build() before the click fires.
	h.files.set('b.md', 'A\nUSER_NEW_EDIT\nC');
	await clickButton(keepTopBtn);
	assert.equal(h.files.get('b.md'), 'A\nUSER_NEW_EDIT\nC', 'stale click must not overwrite newer content');
	assert.equal(h.getModifyCalls(), 0);
	assert.equal(h.notices.length, 1);
});

test('Two-file merge rolls back file1 if writing file2 fails and shows a notice', async () => {
	const h = createDiffHarness({
		file1Text: 'A\nB\nC',
		file2Text: 'A\nX\nC',
		failModifyOn: (path, call) => path === 'b.md' && call === 2,
	});
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	const keepAllBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Keep all');
	assert.ok(keepAllBtn);
	await clickButton(keepAllBtn);
	assert.equal(h.files.get('a.md'), 'A\nB\nC', 'file1 must roll back when file2 write fails');
	assert.equal(h.files.get('b.md'), 'A\nX\nC');
	assert.equal(h.notices.length, 1);
});

test('Deleting a compared file replaces stale merge actions with an error banner, and rebuild preserves scroll', async () => {
	const h = createDiffHarness({ file1Text: 'A\nB\nC\nD\nE\nF', file2Text: 'A\nX\nC\nD\nY\nF' });
	await h.view.setState({ file1: h.file1, file2: h.file2, showMergeOption: true }, {});
	h.contentEl.scrollTop = 420;
	const keepTopBtn = findButtons(h.contentEl).find((b) => b.textContent === 'Keep top');
	await clickButton(keepTopBtn);
	assert.equal(h.contentEl.scrollTop, 420, 'post-merge rebuild must preserve scroll position');

	h.vaultListeners.get('delete')(h.file2);
	assert.equal(findButtons(h.contentEl).length, 0, 'deleted file must clear stale merge buttons');
	assert.equal(h.contentEl.getElementsByClassName('file-diff__error').length, 1);
});

test('find-sync-conflicts notifies on 0 conflicts without opening RiskyActionModal and palette cleans up popouts', async () => {
	const commands = [];
	const notices = [];
	let riskyOpened = false;
	const mainAttrs = new Map();
	const popoutAttrs = new Map();
	const mainDoc = {
		body: {
			setAttribute: (k, v) => mainAttrs.set(k, v),
			removeAttribute: (k) => mainAttrs.delete(k),
		},
	};
	const popoutDoc = {
		body: {
			setAttribute: (k, v) => popoutAttrs.set(k, v),
			removeAttribute: (k) => popoutAttrs.delete(k),
		},
	};
	const workspaceListeners = new Map();
	class PluginStub {
		constructor(app) { this.app = app; }
		addCommand(c) { commands.push(c); }
		addRibbonIcon() { return {}; }
		registerView() {}
		registerEvent() {}
		register() {}
		async loadData() { return null; }
		async saveData() {}
	}
	class ModalStub {
		open() { riskyOpened = true; }
	}
	class NoticeStub {
		constructor(m) { notices.push(m); }
	}
	const app = {
		loadLocalStorage: (k) => (k === 'bigao-palette' ? 'ocean' : null),
		saveLocalStorage() {},
		workspace: {
			on(e, cb) { workspaceListeners.set(e, cb); return {}; },
			onLayoutReady() {},
			getLeavesOfType: () => [],
			detachLeavesOfType() {},
		},
		vault: {
			on() { return {}; },
			getMarkdownFiles: () => [],
		},
	};
	const module = { exports: {} };
	let activeDoc = mainDoc;
	const env = new Function(
		'require', 'module', 'window', 'getActiveDoc', 'console',
		'const activeDocument = new Proxy({}, { get: (_, p) => getActiveDoc()[p] });\n' + pluginBundle,
	);
	const obsidianProxy = new Proxy({}, {
		get: (_target, key) => ({
			Plugin: PluginStub,
			Modal: ModalStub,
			Notice: NoticeStub,
			addIcon() {},
		})[key] ?? class {},
	});
	env(
		(id) => (id === 'obsidian' ? obsidianProxy : {}),
		module,
		{ setTimeout: () => 1, clearTimeout() {}, moment: { locale: () => 'en' } },
		() => activeDoc,
		{ log() {}, error() {} },
	);
	const plugin = new module.exports.default(app);
	plugin.onload();
	assert.equal(mainAttrs.get('data-bigao-palette'), 'ocean');

	// Popout window opens and receives the palette.
	workspaceListeners.get('window-open')({}, { document: popoutDoc });
	assert.equal(popoutAttrs.get('data-bigao-palette'), 'ocean');

	// Zero sync conflicts notifies cleanly without opening RiskyActionModal.
	const syncCmd = commands.find((c) => c.id === 'bigao-find-sync-conflicts');
	await syncCmd.callback();
	assert.equal(riskyOpened, false);
	assert.equal(notices.length, 1);

	// Unloading while popout is focused must still clean up BOTH windows.
	activeDoc = popoutDoc;
	plugin.onunload();
	assert.equal(mainAttrs.has('data-bigao-palette'), false);
	assert.equal(popoutAttrs.has('data-bigao-palette'), false);
});
