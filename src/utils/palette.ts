import { namespacedId } from '../ids.ts';
import { storageGet } from './app_storage.ts';

const palettes = ['scriptorium', 'classic', 'mono', 'ocean', 'forest'] as const;

export type Palette = (typeof palettes)[number];

const decoratedBodies = new Set<HTMLElement>();

function collectHostBodies(targetDoc?: Document): HTMLElement[] {
	const bodies = new Set<HTMLElement>();
	if (targetDoc?.body) bodies.add(targetDoc.body);
	if (typeof activeDocument !== 'undefined' && activeDocument?.body) {
		bodies.add(activeDocument.body);
	}
	return [...bodies];
}

export function applyPalette(targetDoc?: Document): void {
	try {
		const bodies = targetDoc
			? (targetDoc.body ? [targetDoc.body] : [])
			: collectHostBodies();
		if (!bodies.length) return;
		const selected = storageGet(namespacedId('palette')) ?? undefined;
		const palette = palettes.includes(selected as Palette)
			? selected as Palette
			: 'scriptorium';
		for (const body of bodies) {
			body.setAttribute('data-bigao-palette', palette);
			decoratedBodies.add(body);
		}
	} catch {
		// The theme attributes are optional; comparison must still work.
	}
}

export function clearPalette(): void {
	try {
		const bodies = new Set<HTMLElement>([
			...decoratedBodies,
			...collectHostBodies(),
		]);
		for (const body of bodies) {
			try {
				body.removeAttribute?.('data-bigao-palette');
			} catch {
				// Detached popout windows may reject DOM writes on unload.
			}
		}
		decoratedBodies.clear();
	} catch {
		// Unload cleanup is best-effort.
	}
}
