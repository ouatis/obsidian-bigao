export class ActionLineDivider {
	static build(actionLine: HTMLDivElement): void {
		actionLine.createSpan({
			text: '|',
			cls: 'file-diff__action-line file-diff__action-divider',
		});
	}
}
