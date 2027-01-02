import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const helperBundle = (
	await build({
		entryPoints: [join(root, 'src', 'components', 'inline_diff.ts')],
		bundle: true,
		write: false,
		external: ['obsidian'],
		format: 'cjs',
		target: 'es2022',
		minify: true,
	})
).outputFiles[0].text;

test('inline-diff helper refreshes on edits, layout changes, and saved-file modifications without registering CM extensions', () => {
	const pendingTimers = new Map();
	const listeners = [];
	const registeredEvents = [];
	let cleanup;
	let nextTimerId = 0;
	const windowApi = {
		setTimeout(callback) {
			const id = ++nextTimerId;
			pendingTimers.set(id, callback);
			return id;
		},
		clearTimeout(id) { pendingTimers.delete(id); },
	};
	const module = { exports: {} };
	new Function('require', 'module', 'window', 'document', 'activeDocument', 'createFragment', 'console', helperBundle)(
		(id) => id === 'obsidian' ? {} : {},
		module,
		windowApi,
		{},
		{},
		() => ({ children: [], appendChild() {} }),
		{ error(...args) { throw new Error(String(args[0])); } },
	);

	const app = {
		workspace: {
			getLeavesOfType() { return []; },
			on(event, callback) { listeners.push([event, callback]); return { event }; },
		},
		vault: { on(event, callback) { listeners.push([event, callback]); return { event }; } },
	};
	const plugin = {
		app,
		registerEditorExtension() { assert.fail('inline overlay must not register a CodeMirror extension'); },
		registerEvent(eventRef) { registeredEvents.push(eventRef); },
		register(callback) { cleanup = callback; },
	};
	module.exports.registerInlineDiffRuntime(plugin);

	assert.deepEqual(listeners.map(([event]) => event), ['editor-change', 'layout-change', 'modify', 'rename', 'delete']);
	assert.equal(registeredEvents.length, 5);
	assert.equal(pendingTimers.size, 1, 'initial refresh should be deferred');
	const [timerId, runRefresh] = pendingTimers.entries().next().value;
	pendingTimers.delete(timerId);
	runRefresh();
	assert.equal(pendingTimers.size, 0);
	cleanup();
	assert.equal(pendingTimers.size, 0);
});

test('renders word highlights in both visible Markdown panes without changing either document', () => {
	const pendingTimers = new Map();
	let nextTimerId = 0;
	class FakeElement {
		constructor(rect = {}, ownerDocument = null) {
			this.children = [];
			this.style = {};
			this.rect = { left: 0, top: 0, width: 0, height: 0, ...rect };
			this.scrollLeft = 0;
			this.scrollTop = 0;
			this.className = '';
			this.parentElement = null;
			this.ownerDocument = ownerDocument;
			this.listeners = new Map();
		}
		setAttribute() {}
		appendChild(child) {
			child.parentElement = this;
			this.children.push(child);
			return child;
		}
		addEventListener(type, fn) {
			const list = this.listeners.get(type) ?? [];
			list.push(fn);
			this.listeners.set(type, list);
		}
		removeEventListener(type, fn) {
			const list = this.listeners.get(type) ?? [];
			this.listeners.set(type, list.filter((entry) => entry !== fn));
		}
		remove() {
			if (this.parentElement) {
				this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
				this.parentElement = null;
			}
		}
		replaceChildren(...children) {
			this.children = children.flatMap((child) => child.isFragment ? child.children : [child]);
			for (const child of this.children) child.parentElement = this;
		}
		getBoundingClientRect() { return this.rect; }
	}
	class FakeFragment {
		constructor() { this.children = []; this.isFragment = true; }
		appendChild(child) { this.children.push(child); return child; }
	}
	const makeDoc = (name) => {
		let createdRanges = 0;
		const doc = {
			name,
			createdRanges: () => createdRanges,
			createElement: () => new FakeElement({}, doc),
			createDocumentFragment: () => new FakeFragment(),
			createRange() {
				createdRanges += 1;
				return {
					setStart() {},
					setEnd() {},
					getClientRects: () => [{ left: 20, top: 90, width: 48, height: 20 }],
					detach() {},
				};
			},
		};
		return doc;
	};
	const mainDoc = makeDoc('main');
	const popoutDoc = makeDoc('popout');
	const domAtPosCalls = [];
	const makeLeaf = (path, text, left, doc, viewportOverride) => {
		const scrollDOM = new FakeElement({ left, top: 50, width: 420, height: 700 }, doc);
		const lineElement = new FakeElement({ left, top: 80, width: 420, height: 24 }, doc);
		lineElement.nodeType = 1;
		lineElement.closest = (selector) => selector === '.cm-line' ? lineElement : null;
		const cm = {
			scrollDOM,
			dom: scrollDOM,
			viewport: viewportOverride ?? { from: 0, to: text.length },
			state: { doc: { toString: () => text } },
			domAtPos: (pos, side) => {
				domAtPosCalls.push({ path, pos, side });
				return { node: lineElement, offset: 0 };
			},
		};
		const editor = { cm, getValue: () => text };
		return { view: { file: { path }, editor }, scrollDOM, text };
	};
	const sourceLeaf = makeLeaf('source.md', 'the bright moon', 0, mainDoc, { from: 5, to: 10 });
	const compareLeaf = makeLeaf('compare.md', 'the quiet moon', 500, popoutDoc);
	const pendingMap = new Map([
		[compareLeaf, {
			comparePath: 'compare.md',
			sourcePath: 'source.md',
			direction: 'vertical',
			sourceLeaf,
		}],
	]);
	const windowApi = {
		__bigaoSplitComparisonsV1: pendingMap,
		setTimeout(callback) {
			const id = ++nextTimerId;
			pendingTimers.set(id, callback);
			return id;
		},
		clearTimeout(id) { pendingTimers.delete(id); },
	};
	const module = { exports: {} };
	new Function('require', 'module', 'window', 'document', 'activeDocument', 'console', 'Node', 'createEl', 'createDiv', 'createSpan', 'createFragment', helperBundle)(
		(id) => id === 'obsidian' ? {} : {},
		module,
		windowApi,
		mainDoc,
		mainDoc,
		{ error(...args) { throw new Error(String(args[0])); } },
		{ ELEMENT_NODE: 1 },
		(tag) => mainDoc.createElement(tag),
		() => mainDoc.createElement('div'),
		() => mainDoc.createElement('span'),
		() => mainDoc.createDocumentFragment(),
	);
	const listeners = new Map();
	let activeLeaves = [sourceLeaf, compareLeaf];
	const app = {
		workspace: {
			getLeavesOfType: () => activeLeaves,
			on(event, callback) { listeners.set(event, callback); return { event }; },
		},
		vault: {
			on(event, callback) { listeners.set(event, callback); return { event }; },
		},
	};
	const flush = () => {
		while (pendingTimers.size) {
			const [id, callback] = pendingTimers.entries().next().value;
			pendingTimers.delete(id);
			callback();
		}
	};
	const plugin = { app, registerEvent() {}, register() {} };
	module.exports.registerInlineDiffRuntime(plugin);
	flush();

	for (const leaf of [sourceLeaf, compareLeaf]) {
		const overlay = leaf.scrollDOM.children.find((child) => child.className === 'bigao-inline-overlay');
		assert.ok(overlay, `${leaf.view.file.path} should have an overlay`);
		assert.ok(
			overlay.children.some((child) => child.className === 'bigao-inline-add'),
			`${leaf.view.file.path} should render its changed word highlight`,
		);
	}
	assert.equal(popoutDoc.createdRanges() > 0, true, 'popout pane must create ranges in its own ownerDocument');
	assert.equal(
		compareLeaf.scrollDOM.children[0].ownerDocument,
		popoutDoc,
		'popout pane must create overlay nodes in its own ownerDocument',
	);
	for (const call of domAtPosCalls.filter((entry) => entry.path === 'source.md')) {
		assert.ok(call.pos >= 5 && call.pos <= 10, `expected clamped viewport pos, got ${call.pos}`);
	}

	// Renaming the compare note keeps tracking and highlights intact.
	compareLeaf.view.file.path = 'renamed.md';
	listeners.get('rename')({ path: 'renamed.md' }, 'compare.md');
	flush();
	assert.equal(pendingMap.get(compareLeaf)?.comparePath, 'renamed.md');
	assert.ok(compareLeaf.scrollDOM.children.some((child) => child.className === 'bigao-inline-overlay'));

	// Deleting the compare note clears overlays, unsubscribes scroll listeners, and removes registry entry.
	listeners.get('delete')({ path: 'renamed.md' });
	flush();
	assert.equal(pendingMap.size, 0);
	assert.equal((sourceLeaf.scrollDOM.listeners.get('scroll') ?? []).length, 0,
		'surviving pane must unsubscribe scroll listener once comparison clears');
	assert.equal(sourceLeaf.view.editor.getValue(), 'the bright moon');
	assert.equal(compareLeaf.view.editor.getValue(), 'the quiet moon');
	activeLeaves = [];
});

test('notifies once when inline split comparison exceeds the 4000-line cap', () => {
	const pendingTimers = new Map();
	let nextTimerId = 0;
	const notices = [];
	class FakeNotice {
		constructor(message) { notices.push(message); }
	}
	let sourceText = `${'line\n'.repeat(4001)}end`;
	const compareText = 'short note';
	const makeLeaf = (path, getText) => ({
		view: { file: { path }, editor: { getValue: getText } },
	});
	const sourceLeaf = makeLeaf('long.md', () => sourceText);
	const compareLeaf = makeLeaf('short.md', () => compareText);
	const pendingMap = new Map([
		[compareLeaf, {
			comparePath: 'short.md',
			sourcePath: 'long.md',
			direction: 'vertical',
			sourceLeaf,
		}],
	]);
	const windowApi = {
		__bigaoSplitComparisonsV1: pendingMap,
		moment: { locale: () => 'en' },
		setTimeout(callback) {
			const id = ++nextTimerId;
			pendingTimers.set(id, callback);
			return id;
		},
		clearTimeout(id) { pendingTimers.delete(id); },
	};
	const module = { exports: {} };
	new Function('require', 'module', 'window', 'document', 'activeDocument', 'console', helperBundle)(
		(id) => id === 'obsidian' ? { Notice: FakeNotice } : {},
		module,
		windowApi,
		{},
		{},
		{ error(...args) { throw new Error(String(args[0])); } },
	);
	const app = {
		workspace: {
			getLeavesOfType: () => [sourceLeaf, compareLeaf],
			on() { return {}; },
		},
		vault: { on() { return {}; } },
	};
	const flush = () => {
		while (pendingTimers.size) {
			const [id, callback] = pendingTimers.entries().next().value;
			pendingTimers.delete(id);
			callback();
		}
	};
	module.exports.registerInlineDiffRuntime({ app, registerEvent() {}, register() {} });
	flush();
	assert.equal(notices.length, 1, 'should notify once when exceeding MAX_PANEL_LINES');
	assert.match(notices[0], /4000/);

	module.exports.scheduleInlineDiffRefresh(app, 0);
	flush();
	assert.equal(notices.length, 1, 'repeated refreshes on the same oversized pair should not spam notices');

	sourceText = 'short again';
	module.exports.scheduleInlineDiffRefresh(app, 0);
	flush();
	sourceText = `${'line\n'.repeat(4001)}end`;
	module.exports.scheduleInlineDiffRefresh(app, 0);
	flush();
	assert.equal(notices.length, 2, 'should notify again if the note drops below the cap and later exceeds it');
});
