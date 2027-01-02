export type LineEnding = '\r\n' | '\n';

/** Detects the dominant line ending of a note so edits preserve Windows CRLF vs LF. */
export function detectEol(text: string): LineEnding {
	return text.includes('\r\n') ? '\r\n' : '\n';
}

/** Counts logical lines while ignoring a normal trailing newline. */
export function countLines(text: string): number {
	const normalized = (text || '').replace(/\r\n?/g, '\n');
	return Math.max(1, normalized.split('\n').length - (normalized.endsWith('\n') ? 1 : 0));
}

function splitLinesPreservingEol(fullText: string): { lines: string[]; eol: LineEnding } {
	const eol = detectEol(fullText);
	const lines = fullText.replace(/\r\n/g, '\n').split('\n');
	return { lines, eol };
}

function stripCr(line: string): string {
	return line.replace(/\r$/, '');
}

/** Inserts an array of lines at `position`, preserving blank lines and EOL style. */
export function insertLines(args: {
	fullText: string;
	newLines: readonly string[];
	position: number;
}): string {
	const { lines, eol } = splitLinesPreservingEol(args.fullText);
	lines.splice(args.position, 0, ...args.newLines.map(stripCr));
	return lines.join(eol);
}

/**
 * Replaces `linesToReplace` lines at `position` with `newLines`.
 * Distinct from `replaceLine`: `newLines: ['']` replaces with a blank line,
 * whereas `newLines: []` deletes the target range.
 */
export function replaceLines(args: {
	fullText: string;
	newLines: readonly string[];
	position: number;
	linesToReplace: number;
}): string {
	const { lines, eol } = splitLinesPreservingEol(args.fullText);
	lines.splice(args.position, args.linesToReplace, ...args.newLines.map(stripCr));
	return lines.join(eol);
}

/** Method to insert a line in a string */
export function insertLine(args: {
	fullText: string;
	newLine: string;
	position: number;
}): string {
	return insertLines({
		fullText: args.fullText,
		newLines: args.newLine.replace(/\r\n/g, '\n').split('\n'),
		position: args.position,
	});
}

/** Method to replace a line in a string */
export function replaceLine(args: {
	fullText: string;
	newLine: string;
	position: number;
	linesToReplace: number;
}): string {
	if (args.newLine === '') {
		return replaceLines({
			fullText: args.fullText,
			newLines: [],
			position: args.position,
			linesToReplace: args.linesToReplace,
		});
	}
	return replaceLines({
		fullText: args.fullText,
		newLines: args.newLine.replace(/\r\n/g, '\n').split('\n'),
		position: args.position,
		linesToReplace: args.linesToReplace,
	});
}

/** Method to delete a line in a string */
export function deleteLines(args: {
	fullText: string;
	position: number;
	count: number;
}): string {
	const { lines, eol } = splitLinesPreservingEol(args.fullText);
	lines.splice(args.position, args.count);
	return lines.join(eol);
}

/**
 * Applies an accepted or rejected move in one splice pass: deletes `removedCount`
 * lines at `removedStart` and inserts `insertedLines` at `insertStart`, both
 * positions given in the target text's coordinates. One call means one write and
 * one undo step, and the two positions may sit in either order.
 */
export function applyMove(args: {
	fullText: string;
	removedStart: number;
	removedCount: number;
	insertStart: number;
	insertedLines: readonly string[];
}): string {
	const { lines, eol } = splitLinesPreservingEol(args.fullText);
	const cleanInserted = args.insertedLines.map(stripCr);
	if (args.removedStart < args.insertStart) {
		lines.splice(args.removedStart, args.removedCount);
		// Deleting first shifts the original insert position left; the clamp is
		// defensive, since diff hunks never overlap in target coordinates.
		const insertAt = Math.max(args.removedStart, args.insertStart - args.removedCount);
		lines.splice(insertAt, 0, ...cleanInserted);
	} else {
		lines.splice(args.insertStart, 0, ...cleanInserted);
		// Inserting first shifts the original removal position right.
		lines.splice(args.removedStart + cleanInserted.length, args.removedCount);
	}
	return lines.join(eol);
}

/** Returns an invisible character when the text is empty. */
export function preventEmptyString(text: string): string {
	return text !== '' ? text : '‎';
}
