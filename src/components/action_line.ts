import { App, Notice, TFile } from 'obsidian';
import { Difference } from '../data/difference.ts';
import { applyMove, deleteLines, insertLines, replaceLines } from '../utils/string_utils.ts';
import { readOpenEditorText } from '../utils/open_editor_text.ts';
import { ActionLineButton } from './action_line_button.ts';
import { ActionLineDivider } from './action_line_divider.ts';
import { getStrings } from '../i18n.ts';

type VoidCallback = () => void;
type MergeWriteRunner = (task: () => Promise<void>) => Promise<void>;

/** A paired move: one hunk removed from file1, its counterpart added to file2. */
export interface ActionLineMovePair {
	removed: { start: number; file2Start: number; lines: string[] };
	added: { file1Start: number; file2Start: number; lines: string[] };
	/** Word-overlap similarity between the two sides, 0..1. */
	score: number;
	onUnpair: VoidCallback;
}

interface PendingFileWrite {
	file: TFile;
	expected: string;
	next: string;
}

export class ActionLine {
	constructor(args: {
		app: App;
		difference: Difference;
		file1: TFile;
		file2: TFile;
		file1Content: string;
		file2Content: string;
		movePair?: ActionLineMovePair;
		triggerRebuild: VoidCallback;
		runMergeWrite?: MergeWriteRunner;
	}) {
		this.app = args.app;
		this.difference = args.difference;
		this.file1 = args.file1;
		this.file2 = args.file2;
		this.file1Content = args.file1Content;
		this.file2Content = args.file2Content;
		this.movePair = args.movePair;
		this.triggerRebuild = args.triggerRebuild;
		this.runMergeWrite = args.runMergeWrite;
	}

	private app: App;

	private difference: Difference;

	private file1: TFile;

	private file2: TFile;

	private file1Content: string;

	private file2Content: string;

	private movePair?: ActionLineMovePair;

	private triggerRebuild: VoidCallback;

	private runMergeWrite?: MergeWriteRunner;

	private localBusy = false;

	build(container: HTMLDivElement): void {
		const t = getStrings();
		const actionLine = container.createDiv({
			cls: 'file-diff__action-row',
		});

		if (this.movePair) {
			new ActionLineButton({
				text: t.acceptMove,
				onClick: (e) => { void this.acceptMoveClick(e); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.rejectMove,
				onClick: (e) => { void this.rejectMoveClick(e); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.unpairMove,
				onClick: (e) => {
					e.preventDefault();
					this.movePair?.onUnpair();
				},
			}).build(actionLine);
			if (this.movePair.score < 1) {
				actionLine.createSpan({
					text: t.nearMoveHint,
					cls: 'file-diff__near-move-hint',
				});
			}
			return;
		}

		const hasMinusLines = this.difference.file1Lines.length > 0;
		const hasPlusLines = this.difference.file2Lines.length > 0;

		if (hasPlusLines && hasMinusLines) {
			new ActionLineButton({
				text: t.keepTop,
				onClick: (e) => { void this.acceptTopClick(e, this.difference); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.keepBottom,
				onClick: (e) => { void this.acceptBottomClick(e, this.difference); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.keepAll,
				onClick: (e) => { void this.acceptAllClick(e, this.difference); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.discardAll,
				onClick: (e) => { void this.acceptNoneClick(e, this.difference); },
			}).build(actionLine);
		} else if (hasMinusLines) {
			new ActionLineButton({
				text: t.keepVersionOf(this.file1.name),
				onClick: (e) => { void this.insertFile1Difference(e, this.difference); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.deleteBlock,
				onClick: (e) => { void this.discardFile1Difference(e, this.difference); },
			}).build(actionLine);
		} else if (hasPlusLines) {
			new ActionLineButton({
				text: t.keepVersionOf(this.file2.name),
				onClick: (e) => { void this.insertFile2Difference(e, this.difference); },
			}).build(actionLine);
			ActionLineDivider.build(actionLine);
			new ActionLineButton({
				text: t.deleteBlock,
				onClick: (e) => { void this.discardFile2Difference(e, this.difference); },
			}).build(actionLine);
		}
	}

	private async executeWrites(writes: readonly PendingFileWrite[]): Promise<void> {
		const runner: MergeWriteRunner = this.runMergeWrite ?? (async (task) => {
			if (this.localBusy) return;
			this.localBusy = true;
			try {
				await task();
			} finally {
				this.localBusy = false;
			}
		});

		await runner(async () => {
			const t = getStrings();
			try {
				const liveContents = await Promise.all(
					writes.map((write) => readOpenEditorText(this.app, write.file))
				);
				for (let index = 0; index < writes.length; index += 1) {
					if (liveContents[index] !== writes[index].expected) {
						if (typeof Notice === 'function') {
							new Notice(t.noticeMergeStale);
						}
						this.triggerRebuild();
						return;
					}
				}

				const applied: PendingFileWrite[] = [];
				try {
					for (const write of writes) {
						await this.app.vault.modify(write.file, write.next);
						applied.push(write);
					}
				} catch (writeError) {
					for (const previous of applied.reverse()) {
						try {
							await this.app.vault.modify(previous.file, previous.expected);
						} catch {
							// Best-effort rollback if the second write of a pair fails.
						}
					}
					throw writeError;
				}
			} catch (error) {
				console.error(t.logFullDiffFailed, error);
				if (typeof Notice === 'function') {
					new Notice(
						t.noticeMergeFailed(error instanceof Error ? error.message : String(error))
					);
				}
			}
			this.triggerRebuild();
		});
	}

	private async acceptTopClick(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = replaceLines({
			fullText: this.file2Content,
			newLines: difference.file1Lines,
			position: difference.file2Start,
			linesToReplace: difference.file2Lines.length,
		});
		await this.executeWrites([
			{ file: this.file2, expected: this.file2Content, next: newContent },
		]);
	}

	private async acceptBottomClick(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = replaceLines({
			fullText: this.file1Content,
			newLines: difference.file2Lines,
			position: difference.file1Start,
			linesToReplace: difference.file1Lines.length,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newContent },
		]);
	}

	private async acceptAllClick(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const combinedLines = [
			...difference.file1Lines,
			...difference.file2Lines,
		];

		const newFile1Content = replaceLines({
			fullText: this.file1Content,
			newLines: combinedLines,
			position: difference.file1Start,
			linesToReplace: difference.file1Lines.length,
		});
		const newFile2Content = replaceLines({
			fullText: this.file2Content,
			newLines: combinedLines,
			position: difference.file2Start,
			linesToReplace: difference.file2Lines.length,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newFile1Content },
			{ file: this.file2, expected: this.file2Content, next: newFile2Content },
		]);
	}

	private async acceptNoneClick(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newFile1Content = deleteLines({
			fullText: this.file1Content,
			position: difference.file1Start,
			count: difference.file1Lines.length,
		});
		const newFile2Content = deleteLines({
			fullText: this.file2Content,
			position: difference.file2Start,
			count: difference.file2Lines.length,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newFile1Content },
			{ file: this.file2, expected: this.file2Content, next: newFile2Content },
		]);
	}

	private async insertFile1Difference(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = insertLines({
			fullText: this.file2Content,
			newLines: difference.file1Lines,
			position: difference.file2Start,
		});
		await this.executeWrites([
			{ file: this.file2, expected: this.file2Content, next: newContent },
		]);
	}

	private async insertFile2Difference(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = insertLines({
			fullText: this.file1Content,
			newLines: difference.file2Lines,
			position: difference.file1Start,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newContent },
		]);
	}

	async discardFile1Difference(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = deleteLines({
			fullText: this.file1Content,
			position: difference.file1Start,
			count: difference.file1Lines.length,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newContent },
		]);
	}

	async discardFile2Difference(
		event: MouseEvent,
		difference: Difference
	): Promise<void> {
		event.preventDefault();

		const newContent = deleteLines({
			fullText: this.file2Content,
			position: difference.file2Start,
			count: difference.file2Lines.length,
		});
		await this.executeWrites([
			{ file: this.file2, expected: this.file2Content, next: newContent },
		]);
	}

	/** Converges both notes to the moved position: one write on file1 only. */
	private async acceptMoveClick(event: MouseEvent): Promise<void> {
		event.preventDefault();
		const pair = this.movePair;
		if (!pair) return;

		const newContent = applyMove({
			fullText: this.file1Content,
			removedStart: pair.removed.start,
			removedCount: pair.removed.lines.length,
			insertStart: pair.added.file1Start,
			insertedLines: pair.added.lines,
		});
		await this.executeWrites([
			{ file: this.file1, expected: this.file1Content, next: newContent },
		]);
	}

	/** Converges both notes to the original position: one write on file2 only. */
	private async rejectMoveClick(event: MouseEvent): Promise<void> {
		event.preventDefault();
		const pair = this.movePair;
		if (!pair) return;

		const newContent = applyMove({
			fullText: this.file2Content,
			removedStart: pair.added.file2Start,
			removedCount: pair.added.lines.length,
			insertStart: pair.removed.file2Start,
			insertedLines: pair.removed.lines,
		});
		await this.executeWrites([
			{ file: this.file2, expected: this.file2Content, next: newContent },
		]);
	}
}
