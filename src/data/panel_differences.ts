import { structuredPatch, type StructuredPatchOptionsAbortable } from 'diff';
import {
	COMPARISON_DIFF_TIMEOUT_MS,
	MAX_COMPARISON_CHARACTERS,
	MAX_COMPARISON_DIFF_EDITS,
} from './comparison_limits.ts';
import { FileDifferences } from './file_differences.ts';
import { lineSimilarity, pairMovedBlocks } from './block_pairing.ts';
import { countLines } from '../utils/string_utils.ts';

export interface CharacterRange {
	from: number;
	to: number;
}

export interface PanelDifference {
	/** Zero-based line in the current note. */
	a: number;
	/** Matching zero-based line in the comparison note, or -1 when new. */
	b: number;
	ranges: CharacterRange[];
	whole?: boolean;
	removed?: boolean;
	removedLines?: number;
}

export type WordTokenizer = (text: string) => string[];

export const MAX_PANEL_LINES = 4000;

const MAX_LCS_CELLS = 1_000_000;
const MAX_LINE_MATCH_PAIRS = 65_536;
const MAX_TOKEN_COUNT = 800;

interface TokenOffset {
	t: string;
	s: number;
	e: number;
}

function tokenize(text: string, wordTokenizer?: WordTokenizer): string[] {
	if (wordTokenizer) {
		try {
			return wordTokenizer(text || '');
		} catch {
			// Fall back to whitespace-preserving tokens if segmentation fails.
		}
	}
	return text ? text.split(/(\s+)/) : [];
}

function tokenOffsets(tokens: string[]): TokenOffset[] {
	const offsets: TokenOffset[] = [];
	let position = 0;
	for (const token of tokens) {
		if (!token) continue;
		offsets.push({ t: token, s: position, e: position + token.length });
		position += token.length;
	}
	return offsets;
}

function addedRanges(
	oldLine: string,
	currentLine: string,
	wordTokenizer: WordTokenizer | undefined,
	budget: { remaining: number }
): CharacterRange[] {
	if (!currentLine) return [];
	const oldTokens = tokenOffsets(tokenize(oldLine, wordTokenizer));
	const currentTokens = tokenOffsets(tokenize(currentLine, wordTokenizer));
	if (!currentTokens.length) return [];
	if (!oldTokens.length) return [{ from: 0, to: currentLine.length }];

	const cells = oldTokens.length * currentTokens.length;
	if (
		oldTokens.length > MAX_TOKEN_COUNT ||
		currentTokens.length > MAX_TOKEN_COUNT ||
		cells > budget.remaining
	) {
		return [{ from: 0, to: currentLine.length }];
	}
	budget.remaining -= cells;

	const dp: number[][] = Array.from(
		{ length: oldTokens.length + 1 },
		() => new Array<number>(currentTokens.length + 1).fill(0)
	);
	for (let oldIndex = oldTokens.length - 1; oldIndex >= 0; oldIndex -= 1) {
		for (
			let currentIndex = currentTokens.length - 1;
			currentIndex >= 0;
			currentIndex -= 1
		) {
			dp[oldIndex][currentIndex] =
				oldTokens[oldIndex].t === currentTokens[currentIndex].t
					? dp[oldIndex + 1][currentIndex + 1] + 1
					: Math.max(
							dp[oldIndex + 1][currentIndex],
							dp[oldIndex][currentIndex + 1]
						);
		}
	}

	const ranges: CharacterRange[] = [];
	let oldIndex = 0;
	let currentIndex = 0;
	while (oldIndex < oldTokens.length && currentIndex < currentTokens.length) {
		if (oldTokens[oldIndex].t === currentTokens[currentIndex].t) {
			oldIndex += 1;
			currentIndex += 1;
		} else if (dp[oldIndex + 1][currentIndex] >= dp[oldIndex][currentIndex + 1]) {
			oldIndex += 1;
		} else {
			ranges.push({
				from: currentTokens[currentIndex].s,
				to: currentTokens[currentIndex].e,
			});
			currentIndex += 1;
		}
	}
	while (currentIndex < currentTokens.length) {
		ranges.push({
			from: currentTokens[currentIndex].s,
			to: currentTokens[currentIndex].e,
		});
		currentIndex += 1;
	}
	return ranges;
}

/**
 * Computes changed current-note lines against the comparison note.
 * `wordTokenizer` should preserve the source text when concatenated so ranges
 * remain valid UTF-16 offsets for rendering.
 */
export function computePanelDifferences(
	docText: string,
	otherText: string,
	wordTokenizer?: WordTokenizer
): PanelDifference[] {
	const differences: PanelDifference[] = [];
	const normalizedCurrent = (docText || '').replace(/\r\n?/g, '\n');
	const normalizedOther = (otherText || '').replace(/\r\n?/g, '\n');
	const currentLines = normalizedCurrent.split('\n');
	if (
		countLines(normalizedCurrent) > MAX_PANEL_LINES ||
		countLines(normalizedOther) > MAX_PANEL_LINES ||
		normalizedCurrent.length > MAX_COMPARISON_CHARACTERS ||
		normalizedOther.length > MAX_COMPARISON_CHARACTERS
	) {
		return differences;
	}

	let patchCurrent = normalizedCurrent;
	let patchOther = normalizedOther;
	if (patchCurrent && !patchCurrent.endsWith('\n')) patchCurrent += '\n';
	if (patchOther && !patchOther.endsWith('\n')) patchOther += '\n';
	const diffOptions = {
		context: 0,
		maxEditLength: MAX_COMPARISON_DIFF_EDITS,
		timeout: COMPARISON_DIFF_TIMEOUT_MS,
	} as StructuredPatchOptionsAbortable;
	const parsed = structuredPatch('', '', patchOther, patchCurrent, '', '', diffOptions);
	if (!parsed || !parsed.hunks.length) return differences;

	const changes = FileDifferences.fromParsedDiff(parsed).differences;
	const budget = { remaining: MAX_LCS_CELLS };

	// Moved or rewritten paragraphs line up across hunks through block pairing
	// instead of showing up as a brand-new block plus a bare removal count.
	const globallyUsedOld = new Set<number>();
	const prematched = new Map<number, Map<number, PanelDifference>>();
	for (const pair of pairMovedBlocks(changes, wordTokenizer)) {
		const matched = new Map<number, PanelDifference>();
		const used = new Set<number>();
		for (let index = 0; index < pair.added.lines.length; index += 1) {
			const currentLine = String(pair.added.lines[index] || '').replace(/\r$/, '');
			if (!currentLine.trim()) continue;

			let match = -1;
			if (pair.added.lines.length * pair.removed.lines.length > MAX_LINE_MATCH_PAIRS) {
				match = index < pair.removed.lines.length ? index : -1;
			} else {
				// Prefer an exact line match first (handles `\n\n`-separated moved
				// paragraphs where `[para, ""]` pairs with `["", para]`).
				if (
					index < pair.removed.lines.length &&
					!used.has(index) &&
					String(pair.removed.lines[index] || '').replace(/\r$/, '') === currentLine
				) {
					match = index;
				} else {
					for (let candidateIndex = 0; candidateIndex < pair.removed.lines.length; candidateIndex += 1) {
						if (used.has(candidateIndex)) continue;
						const candidateLine = String(pair.removed.lines[candidateIndex] || '').replace(/\r$/, '');
						if (candidateLine === currentLine) {
							match = candidateIndex;
							break;
						}
					}
				}
				if (match < 0) {
					let bestScore = 0;
					for (let candidateIndex = 0; candidateIndex < pair.removed.lines.length; candidateIndex += 1) {
						if (used.has(candidateIndex)) continue;
						const candidateLine = String(pair.removed.lines[candidateIndex] || '').replace(/\r$/, '');
						if (!candidateLine.trim()) continue;
						const score = lineSimilarity(candidateLine, currentLine, wordTokenizer);
						if (score > bestScore) {
							bestScore = score;
							match = candidateIndex;
						}
					}
				}
			}

			let ranges: CharacterRange[];
			if (match < 0) {
				ranges = [{ from: 0, to: currentLine.length }];
			} else {
				used.add(match);
				globallyUsedOld.add(pair.removed.start + match);
				const oldLine = String(pair.removed.lines[match] || '').replace(/\r$/, '');
				ranges = addedRanges(oldLine, currentLine, wordTokenizer, budget);
			}

			const nonEmptyRanges = ranges.filter((range) => range.to > range.from);
			const removed =
				match >= 0 &&
				String(pair.removed.lines[match] || '').replace(/\r$/, '') !== currentLine;
			if (nonEmptyRanges.length || removed) {
				matched.set(index, {
					a: pair.added.start + index,
					b: match < 0 ? -1 : pair.removed.start + match,
					ranges: nonEmptyRanges,
					whole: match < 0,
					removed,
				});
			}
		}
		prematched.set(pair.added.differenceIndex, matched);
	}

	for (let changeIndex = 0; changeIndex < changes.length; changeIndex += 1) {
		const change = changes[changeIndex];
		const oldLines = change.file1Lines || [];
		const newLines = change.file2Lines || [];

		const prematchedLines = prematched.get(changeIndex);
		if (prematchedLines) {
			for (const difference of prematchedLines.values()) differences.push(difference);
			continue;
		}
		const usedOld = new Set<number>();
		for (let index = 0; index < newLines.length; index += 1) {
			const currentLine = String(newLines[index] || '').replace(/\r$/, '');
			if (!currentLine.trim()) continue;

			let match = -1;
			const positionalOld = index < oldLines.length
				? String(oldLines[index] || '').replace(/\r$/, '')
				: '';
			if (
				(oldLines.length === newLines.length && Boolean(positionalOld.trim()) && !usedOld.has(index)) ||
				oldLines.length * newLines.length > MAX_LINE_MATCH_PAIRS
			) {
				match = index < oldLines.length ? index : -1;
			} else {
				let bestScore = 0;
				for (let candidateIndex = 0; candidateIndex < oldLines.length; candidateIndex += 1) {
					if (usedOld.has(candidateIndex)) continue;
					const candidate = String(oldLines[candidateIndex] || '').replace(/\r$/, '');
					if (!candidate.trim()) continue;
					const score = lineSimilarity(candidate, currentLine, wordTokenizer);
					if (score > bestScore) {
						bestScore = score;
						match = candidateIndex;
					}
				}
			}

			let ranges: CharacterRange[];
			if (match < 0) {
				ranges = [{ from: 0, to: currentLine.length }];
			} else {
				usedOld.add(match);
				const oldLine = String(oldLines[match] || '').replace(/\r$/, '');
				ranges = addedRanges(oldLine, currentLine, wordTokenizer, budget);
			}

			const nonEmptyRanges = ranges.filter((range) => range.to > range.from);
			const removed =
				match >= 0 &&
				String(oldLines[match] || '').replace(/\r$/, '') !== currentLine;
			if (nonEmptyRanges.length || removed) {
				differences.push({
					a: change.file2Start + index,
					b: match < 0 ? -1 : change.file1Start + match,
					ranges: nonEmptyRanges,
					whole: match < 0,
					removed,
				});
			}
		}

		let removedLineCount = 0;
		for (let index = 0; index < oldLines.length; index += 1) {
			if (usedOld.has(index)) continue;
			if (globallyUsedOld.has(change.file1Start + index)) continue;
			if (!String(oldLines[index] || '').trim()) continue;
			removedLineCount += 1;
		}
		if (removedLineCount > 0) {
			const anchorLine = Math.min(
				change.file2Start + newLines.length,
				currentLines.length - 1
			);
			const existing = differences.find((difference) => difference.a === anchorLine);
			if (existing) {
				existing.removedLines = (existing.removedLines || 0) + removedLineCount;
			} else {
				differences.push({
					a: anchorLine,
					b: -1,
					ranges: [],
					removedLines: removedLineCount,
				});
			}
		}
	}
	return differences;
}
