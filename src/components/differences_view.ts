import { structuredPatch, type StructuredPatchOptionsAbortable } from 'diff';
import { ItemView, Notice, TFile, ViewStateResult, WorkspaceLeaf } from 'obsidian';
import { Difference } from '../data/difference.ts';
import { FileDifferences } from '../data/file_differences.ts';
import {
	filterUnpairedMoves,
	movePairingsFromPairs,
	movePairKey,
	pairMovedBlocks,
	type BlockPair,
	type MoveInfo,
} from '../data/block_pairing.ts';
import {
	COMPARISON_DIFF_TIMEOUT_MS,
	MAX_COMPARISON_CHARACTERS,
	MAX_COMPARISON_DIFF_EDITS,
	MAX_COMPARISON_LINES,
} from '../data/comparison_limits.ts';
import { countLines, preventEmptyString } from '../utils/string_utils.ts';
import { diffWordsWithTokenizer, tokenizeWords } from '../utils/word_diff.ts';
import { namespacedId } from '../ids.ts';
import { getStrings } from '../i18n.ts';
import { readOpenEditorText } from '../utils/open_editor_text.ts';
import { ActionLine } from './action_line.ts';
import { DeleteFileModal } from './modals/delete_file_modal.ts';

export function differencesViewType(): string {
	return namespacedId('differences-view');
}

export interface ViewState {
	file1: TFile;
	file2: TFile;
	showMergeOption: boolean;
	continueCallback?: (shouldContinue: boolean) => Promise<void>;
}

export class DifferencesView extends ItemView {
	private updateRevision = 0;
	private comparisonError: string | null = null;
	private editorUpdateTimer: number | null = null;
	private mergeInFlight = false;
	private closed = false;
	private hasInitialScroll = false;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);

		this.registerEvent(
			this.app.vault.on('modify', async (file) => {
				if (
					this.mergeInFlight ||
					!this.state ||
					(file !== this.state.file1 && file !== this.state.file2)
				) {
					return;
				}

				this.clearEditorUpdateTimer();
				if (await this.updateState()) this.build({ preserveScroll: true });
			})
		);
		this.registerEvent(
			this.app.vault.on('delete', (file) => {
				if (
					!this.state ||
					(file !== this.state.file1 && file !== this.state.file2)
				) {
					return;
				}
				this.clearEditorUpdateTimer();
				this.updateRevision += 1;
				this.comparisonError = getStrings().errorFileDeleted(file.name);
				this.build();
			})
		);
		this.registerEvent(
			this.app.vault.on('rename', (file) => {
				if (
					!this.state ||
					(file !== this.state.file1 && file !== this.state.file2)
				) {
					return;
				}
				(this.leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.();
				this.clearEditorUpdateTimer();
				void this.refreshComparison(true);
			})
		);
		this.registerEvent(
			this.app.workspace.on('editor-change', (_editor, info) => {
				const file = info?.file;
				if (
					this.mergeInFlight ||
					!file ||
					!this.state ||
					(file.path !== this.state.file1.path && file.path !== this.state.file2.path)
				) {
					return;
				}
				this.scheduleEditorUpdate();
			})
		);
	}

	private state!: ViewState;

	private file1Content = '';

	private file2Content = '';

	private fileDifferences!: FileDifferences;

	/** Diff blocks paired as moves; keys are indexes into fileDifferences.differences. */
	private movePairings: Map<number, MoveInfo> = new Map();

	/** Move pairs surviving the unpair filter, by both sides' difference indexes. */
	private movePairByIndex: Map<number, BlockPair> = new Map();

	/** Move pairs the user split apart, keyed by removed-block content and positions. */
	private unpairedMoveKeys = new Set<string>();

	private file1Lines: string[] = [];

	private file2Lines: string[] = [];

	private wasDeleteModalShown = false;

	override getViewType(): string {
		return differencesViewType();
	}

	override getDisplayText(): string {
		if (this.state?.file1 && this.state?.file2) {
			return getStrings().viewDisplayNamePair(
				this.state.file1.name,
				this.state.file2.name
			);
		}
		return getStrings().viewDisplayName;
	}

	override async setState(
		state: ViewState,
		result: ViewStateResult
	): Promise<void> {
		this.clearEditorUpdateTimer();
		this.closed = false;
		this.unpairedMoveKeys.clear();
		this.wasDeleteModalShown = false;
		this.hasInitialScroll = false;
		await super.setState(state, result);
		this.state = state;

		if (await this.updateState()) this.build();
	}

	override onunload(): void {
		this.closed = true;
		this.updateRevision += 1;
		this.clearEditorUpdateTimer();
		void this.state?.continueCallback?.(false);
		super.onunload();
	}

	override async onClose(): Promise<void> {
		this.closed = true;
		this.updateRevision += 1;
		this.clearEditorUpdateTimer();
		void this.state?.continueCallback?.(false);
	}

	private scheduleEditorUpdate(): void {
		this.updateRevision += 1;
		this.clearEditorUpdateTimer();
		this.editorUpdateTimer = window.setTimeout(() => {
			this.editorUpdateTimer = null;
			void this.refreshComparison(true);
		}, 180);
	}

	private clearEditorUpdateTimer(): void {
		if (this.editorUpdateTimer === null) return;
		window.clearTimeout(this.editorUpdateTimer);
		this.editorUpdateTimer = null;
	}

	private async refreshComparison(preserveScroll = false): Promise<void> {
		if (await this.updateState()) this.build({ preserveScroll });
	}

	private async runMergeWrite(task: () => Promise<void>): Promise<void> {
		if (this.mergeInFlight || this.closed) return;
		this.mergeInFlight = true;
		this.clearEditorUpdateTimer();
		try {
			await task();
		} finally {
			this.mergeInFlight = false;
		}
	}

	private async updateState(): Promise<boolean> {
		const state = this.state;
		if (!state?.file1 || !state?.file2) return false;
		const revision = ++this.updateRevision;

		try {
			const [file1Content, file2Content] = await Promise.all([
				readOpenEditorText(this.app, state.file1),
				readOpenEditorText(this.app, state.file2),
			]);
			if (revision !== this.updateRevision || state !== this.state || this.closed) return false;

			const tooLongMessage = (file: TFile, content: string): string | null => {
				const t = getStrings();
				const lineCount = countLines(content);
				if (lineCount > MAX_COMPARISON_LINES) {
					return t.limitLines(file.name, MAX_COMPARISON_LINES);
				}
				if (content.length > MAX_COMPARISON_CHARACTERS) {
					return t.limitCharacters(file.name, MAX_COMPARISON_CHARACTERS);
				}
				return null;
			};
			const limitMessage =
				tooLongMessage(state.file1, file1Content) ??
				tooLongMessage(state.file2, file2Content);
			if (limitMessage) {
				this.comparisonError = limitMessage;
				return true;
			}

			// Normalize line endings for diffing while preserving trailing spaces
			// (such as Markdown two-space hard line breaks).
			const file1Lines = file1Content
				.replace(/\r\n?/g, '\n')
				.concat('\n')
				.split('\n');
			const file2Lines = file2Content
				.replace(/\r\n?/g, '\n')
				.concat('\n')
				.split('\n');
			const diffOptions = {
				maxEditLength: MAX_COMPARISON_DIFF_EDITS,
				timeout: COMPARISON_DIFF_TIMEOUT_MS,
			} as StructuredPatchOptionsAbortable;
			const parsedDiff = structuredPatch(
				state.file1.path,
				state.file2.path,
				file1Lines.join('\n'),
				file2Lines.join('\n'),
				undefined,
				undefined,
				diffOptions
			);
			if (!parsedDiff) {
				this.comparisonError = getStrings().limitDiffBudget(
					MAX_COMPARISON_DIFF_EDITS,
					COMPARISON_DIFF_TIMEOUT_MS
				);
				return true;
			}

			const fileDifferences = FileDifferences.fromParsedDiff(parsedDiff);
			const movePairs = filterUnpairedMoves(
				pairMovedBlocks(fileDifferences.differences, tokenizeWords),
				this.unpairedMoveKeys
			);
			this.movePairings = movePairingsFromPairs(movePairs);
			this.movePairByIndex = new Map();
			for (const pair of movePairs) {
				this.movePairByIndex.set(pair.added.differenceIndex, pair);
				this.movePairByIndex.set(pair.removed.differenceIndex, pair);
			}
			if (revision !== this.updateRevision || state !== this.state || this.closed) return false;
			this.file1Content = file1Content;
			this.file2Content = file2Content;
			this.file1Lines = file1Lines;
			this.file2Lines = file2Lines;
			this.fileDifferences = fileDifferences;
			this.comparisonError = null;
			return true;
		} catch (error) {
			if (revision !== this.updateRevision || state !== this.state || this.closed) return false;
			console.error(getStrings().logFullDiffFailed, error);
			this.comparisonError = getStrings().readError(
				error instanceof Error ? error.message : String(error)
			);
			return true;
		}
	}

	private build(options: { preserveScroll?: boolean } = {}): void {
		const preserveScroll = options.preserveScroll === true && this.hasInitialScroll;
		const previousScrollTop = preserveScroll ? this.contentEl.scrollTop : 0;

		this.contentEl.empty();
		if (this.comparisonError) {
			this.contentEl.createDiv({ cls: 'file-diff__error', text: this.comparisonError });
			return;
		}

		const container = this.contentEl.createDiv({
			cls: 'file-diff__container',
		});

		this.buildLines(container);
		this.buildSummaryLine(container);

		if (preserveScroll) {
			this.contentEl.scrollTop = previousScrollTop;
		} else {
			this.hasInitialScroll = true;
			this.scrollToFirstDifference();
		}

		if (
			this.fileDifferences.differences.length === 0 &&
			this.state.showMergeOption &&
			!this.wasDeleteModalShown &&
			this.file1Content.replace(/\r\n/g, '\n') ===
				this.file2Content.replace(/\r\n/g, '\n')
		) {
			void this.maybeShowDeleteModal(this.updateRevision, this.state);
		}
	}

	/**
	 * The quiet line that ends the sheet: how many differences this
	 * comparison holds. The family's cover language carries a page-number
	 * feel; the merge view gets the same sense of a finished page.
	 */
	private buildSummaryLine(container: HTMLDivElement): void {
		const count = this.fileDifferences.differences.length;
		container.createDiv({
			cls: 'file-diff__summary',
			text: count === 0 ? getStrings().summaryNoDifferences : getStrings().summaryDifferences(count),
		});
	}

	private buildLines(container: HTMLDivElement): void {
		let lineCount1 = 0;
		let lineCount2 = 0;
		let differenceIndex = 0;
		while (lineCount1 < this.file1Lines.length || lineCount2 < this.file2Lines.length) {
			const differences = this.fileDifferences.differences;
			while (
				differenceIndex < differences.length &&
				(differences[differenceIndex].file1Start < lineCount1 ||
					differences[differenceIndex].file2Start < lineCount2)
			) {
				differenceIndex += 1;
			}
			const candidate = differences[differenceIndex];
			const difference =
				candidate?.file1Start === lineCount1 &&
				candidate.file2Start === lineCount2
					? candidate
					: null;

			if (difference != null) {
				const move = this.movePairings.get(differenceIndex);
				const differenceContainer = container.createDiv({
					cls: 'difference',
				});
				this.buildDifferenceVisualizer(differenceContainer, difference, differenceIndex, move);
				differenceIndex += 1;
				lineCount1 += difference.file1Lines.length;
				lineCount2 += difference.file2Lines.length;
			} else {
				const line =
					lineCount1 <= lineCount2
						? this.file1Lines[lineCount1]
						: this.file2Lines[lineCount2];
				container.createDiv({
					// Necessary to give the line a height when it's empty.
					text: preventEmptyString(line),
					cls: 'file-diff__line',
				});
				lineCount1 += 1;
				lineCount2 += 1;
			}
		}
	}

	private buildDifferenceVisualizer(
		container: HTMLDivElement,
		difference: Difference,
		differenceIndex: number,
		move?: MoveInfo
	): void {
		if (move) {
			container.addClass('is-moved');
			container.createDiv({
				cls: 'file-diff__moved-badge',
				text:
					move.kind === 'moved-out'
						? getStrings().movedOutLabel(move.line)
						: getStrings().movedInLabel(move.line),
			});
		}
		if (this.state.showMergeOption) {
			const pair = this.movePairByIndex.get(differenceIndex);
			if (pair && pair.added.differenceIndex === differenceIndex) {
				const removedDifference = this.fileDifferences.differences[pair.removed.differenceIndex];
				// One decision controls both halves; the merged line lives on the
				// moved-in hunk and the moved-out hunk carries only its badge.
				new ActionLine({
					app: this.app,
					difference,
					file1: this.state.file1,
					file2: this.state.file2,
					file1Content: this.file1Content,
					file2Content: this.file2Content,
					movePair: {
						removed: {
							start: pair.removed.start,
							file2Start: removedDifference.file2Start,
							lines: pair.removed.lines,
						},
						added: {
							file1Start: difference.file1Start,
							file2Start: pair.added.start,
							lines: pair.added.lines,
						},
						score: pair.score,
						onUnpair: () => {
							this.unpairedMoveKeys.add(
								movePairKey(pair.removed.lines, pair.removed.start, pair.added.start)
							);
							void this.refreshComparison(true);
						},
					},
					runMergeWrite: (task) => this.runMergeWrite(task),
					triggerRebuild: () => {
						void this.refreshComparison(true);
					},
				}).build(container);
			} else if (!pair) {
				new ActionLine({
					app: this.app,
					difference,
					file1: this.state.file1,
					file2: this.state.file2,
					file1Content: this.file1Content,
					file2Content: this.file2Content,
					runMergeWrite: (task) => this.runMergeWrite(task),
					triggerRebuild: () => {
						void this.refreshComparison(true);
					},
				}).build(container);
			}
		}

		// Draw top diff
		for (let i = 0; i < difference.file1Lines.length; i += 1) {
			const line1 = difference.file1Lines[i];
			const line2 = difference.file2Lines[i];

			const lineDiv = container.createDiv({ cls: 'file-diff__line file-diff__top-line__bg' });
			const diffSpans = this.buildDiffLine(line1, line2, 'file-diff_top-line__character');

			// Remove border radius if applicable
			if (i < difference.file1Lines.length - 1 || difference.file2Lines.length !== 0) {
				lineDiv.classList.add('file-diff__no-bottom-border');
			}
			if (i !== 0) {
				lineDiv.classList.add('file-diff__no-top-border');
			}

			lineDiv.appendChild(diffSpans);
		}

		// Draw bottom diff
		for (let i = 0; i < difference.file2Lines.length; i += 1) {
			const line1 = difference.file1Lines[i];
			const line2 = difference.file2Lines[i];

			const lineDiv = container.createDiv({ cls: 'file-diff__line file-diff__bottom-line__bg' });
			const diffSpans = this.buildDiffLine(line2, line1, 'file-diff_bottom-line__character');

			// Remove border radius if applicable
			if ((i == 0 && difference.file1Lines.length > 0) || i > 0) {
				lineDiv.classList.add('file-diff__no-top-border');
			}
			if (i < difference.file2Lines.length - 1) {
				lineDiv.classList.add('file-diff__no-bottom-border');
			}

			lineDiv.appendChild(diffSpans);
		}
	}

	private buildDiffLine(line1: string, line2: string, charClass: string) {
		const fragment = createDiv();

		if (line1 != undefined && line1.length === 0) {
			fragment.textContent = preventEmptyString(line1);
		} else if (line1 != undefined && line2 != undefined) {
			const differences = diffWordsWithTokenizer(line2, line1);

			for (const difference of differences) {
				if (difference.removed) {
					continue;
				}

				const span = createSpan();
				// Necessary to give the line a height when it's empty.
				span.textContent = preventEmptyString(difference.value);
				if (difference.added) {
					span.classList.add(charClass);
				}
				fragment.appendChild(span);
			}
		} else if (line1 != undefined && line2 == undefined) {
			const span = createSpan();
			// Necessary to give the line a height when it's empty.
			span.textContent = preventEmptyString(line1);
			span.classList.add(charClass);
			fragment.appendChild(span);
		} else {
			fragment.textContent = preventEmptyString(line1);
		}

		return fragment;
	}

	private scrollToFirstDifference(): void {
		if (this.fileDifferences.differences.length === 0) {
			return;
		}
		if (typeof this.contentEl.getElementsByClassName !== 'function') {
			return;
		}
		const containerEl = this.contentEl.getElementsByClassName('file-diff__container')[0];
		const differenceEl = this.contentEl.getElementsByClassName('difference')[0];
		if (!containerEl || !differenceEl) {
			return;
		}
		const containerRect = containerEl.getBoundingClientRect();
		const elementRect = differenceEl.getBoundingClientRect();
		this.contentEl.scrollTo({
			top: elementRect.top - containerRect.top - 100,
			behavior: 'smooth',
		});
	}

	private async maybeShowDeleteModal(revision: number, state: ViewState): Promise<void> {
		try {
			// Wait a moment to avoid appearing overly aggressive with the modal.
			await sleep(200);
			if (
				this.closed ||
				this.wasDeleteModalShown ||
				revision !== this.updateRevision ||
				state !== this.state
			) {
				return;
			}
			// Confirm the saved disk files also match verbatim (LF-normalized) so
			// unsaved editor edits or trailing-space differences never prompt deletion.
			const [disk1, disk2] = await Promise.all([
				this.app.vault.cachedRead(state.file1),
				this.app.vault.cachedRead(state.file2),
			]);
			if (
				this.closed ||
				this.wasDeleteModalShown ||
				revision !== this.updateRevision ||
				state !== this.state
			) {
				return;
			}
			if (disk1.replace(/\r\n/g, '\n') !== disk2.replace(/\r\n/g, '\n')) {
				return;
			}
			this.wasDeleteModalShown = true;
			await this.showDeleteModal();
		} catch (error) {
			console.error(getStrings().logFullDiffFailed, error);
			if (typeof Notice === 'function') {
				new Notice(
					getStrings().noticeDeleteFailed(
						error instanceof Error ? error.message : String(error)
					)
				);
			}
		}
	}

	async showDeleteModal(): Promise<void> {
		return new Promise((resolve, reject) => {
			new DeleteFileModal({
				app: this.app,
				file1: this.state.file1,
				file2: this.state.file2,
				onDone: (e) => {
					if (e) {
						return reject(e);
					}
					void this.state.continueCallback?.(true);
					this.leaf.detach();
					return resolve();
				},
				onCancel: () => resolve(),
			}).open();
		});
	}
}
