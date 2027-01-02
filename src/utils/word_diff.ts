import { diffArrays, type DiffArraysOptionsAbortable } from 'diff';

import { namespacedId } from '../ids.ts';
import { storageGet } from './app_storage.ts';

export interface WordChange {
	value: string;
	added?: boolean;
	removed?: boolean;
}

export const MAX_WORD_DIFF_TOKENS = 800;
const WORD_DIFF_MAX_EDITS = 400;
const WORD_DIFF_TIMEOUT_MS = 50;

export function chineseDiffEnabled(): boolean {
	try {
		const setting = storageGet(namespacedId('zh-diff')) ?? null;
		return setting === null || setting === '1' || setting === 'true';
	} catch {
		return true;
	}
}

function fallbackTokens(value: string): string[] {
	const tokens = value.split(/([^\S\r\n]+|[()[\]{}'"\r\n]|\b)/);
	const extendedWordChars = /^[A-Za-z\xC0-\u02C6\u02C8-\u02D7\u02DE-\u02FF\u1E00-\u1EFF]+$/;
	for (let index = 0; index < tokens.length - 1; index += 1) {
		if (
			!tokens[index + 1] &&
			tokens[index + 2] &&
			extendedWordChars.test(tokens[index]) &&
			extendedWordChars.test(tokens[index + 2])
		) {
			tokens[index] += tokens[index + 2];
			tokens.splice(index + 1, 2);
			index -= 1;
		}
	}
	return tokens.filter(Boolean);
}

const segmenterCache = new Map<string, Intl.Segmenter>();

function getHostLocale(): string {
	try {
		const host = (typeof window !== 'undefined' ? window : Object) as unknown as {
			moment?: { locale(): string };
		};
		return host.moment?.locale()?.toLowerCase() ?? '';
	} catch {
		return '';
	}
}

/** Pick an Intl.Segmenter locale that fits the script in `value`. */
export function detectSegmenterLocale(value: string, hostLocale = getHostLocale()): string {
	if (/[\u3040-\u30FF\u31F0-\u31FF]/.test(value)) return 'ja';
	if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(value)) return 'ko';
	if (/[\u3400-\u9FFF\uF900-\uFAFF]/.test(value)) {
		if (/^zh[-_](tw|hk|mo|hant)\b/i.test(hostLocale)) return 'zh-Hant';
		return 'zh-Hans';
	}
	return 'en';
}

function getSegmenter(locale: string): Intl.Segmenter {
	let segmenter = segmenterCache.get(locale);
	if (!segmenter) {
		segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
		segmenterCache.set(locale, segmenter);
	}
	return segmenter;
}

export function tokenizeWords(
	value: string,
	useChineseSegmentation = chineseDiffEnabled()
): string[] {
	if (!value) return [];
	if (useChineseSegmentation && typeof Intl.Segmenter === 'function') {
		try {
			const locale = detectSegmenterLocale(value);
			const segments = Array.from(
				getSegmenter(locale).segment(value),
				(segment) => segment.segment
			);
			if (segments.length) return segments.filter(Boolean);
		} catch {
			// Use the compatible fallback when Segmenter is unavailable or fails.
		}
	}
	return fallbackTokens(value);
}

function wholeLineFallback(oldText: string, newText: string): WordChange[] {
	if (oldText === newText) {
		return newText ? [{ value: newText, added: false, removed: false }] : [];
	}
	const result: WordChange[] = [];
	if (oldText) result.push({ value: oldText, added: false, removed: true });
	if (newText) result.push({ value: newText, added: true, removed: false });
	return result;
}

export function diffWordsWithTokenizer(
	oldText: string,
	newText: string,
	tokenizer: (value: string) => string[] = tokenizeWords
): WordChange[] {
	if (oldText === newText) {
		return newText ? [{ value: newText, added: false, removed: false }] : [];
	}
	const oldTokens = tokenizer(oldText);
	const newTokens = tokenizer(newText);
	if (
		oldTokens.length > MAX_WORD_DIFF_TOKENS ||
		newTokens.length > MAX_WORD_DIFF_TOKENS
	) {
		return wholeLineFallback(oldText, newText);
	}
	const options: DiffArraysOptionsAbortable<string> = {
		comparator: (left: string, right: string) =>
			left === right || (!/\S/.test(left) && !/\S/.test(right)),
		maxEditLength: WORD_DIFF_MAX_EDITS,
		timeout: WORD_DIFF_TIMEOUT_MS,
	};
	const changes = diffArrays(oldTokens, newTokens, options);
	if (!changes) {
		return wholeLineFallback(oldText, newText);
	}
	return changes.map((change) => ({
		value: change.value.join(''),
		added: change.added,
		removed: change.removed,
	}));
}
