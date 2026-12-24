import { App, Modal } from 'obsidian';
import { getStrings } from '../../i18n.ts';

export class RiskyActionModal extends Modal {
	constructor(args: {
		app: App;
		onAccept: (error: Error | null) => void;
		onCancel?: () => void;
	}) {
		super(args.app);
		this.onAccept = args.onAccept;
		this.onCancel = args.onCancel;
	}

	private readonly onAccept: (error: Error | null) => void;

	private readonly onCancel?: () => void;

	private settled = false;

	onOpen(): void {
		const t = getStrings();
		// Counteract gravity pull by moving box up for balanced composition
		this.modalEl.addClass('file-diff__modal');

		this.contentEl.createEl('h3', { text: t.riskyTitle });
		this.contentEl.createEl('p', {
			text: t.riskyBody,
		});

		const buttonContainer = this.contentEl.createDiv(
			'file-diff__button-container'
		);

		const deleteButton = buttonContainer.createEl('button', {
			text: t.riskyAccept,
			cls: 'mod-warning file-diff__modal-action',
		});
		const cancelButton = buttonContainer.createEl('button', {
			text: t.cancel,
		});

		cancelButton.addEventListener('click', () => this.close());
		deleteButton.addEventListener('click', () => {
			if (this.settled) return;
			this.settled = true;
			this.close();
			this.onAccept(null);
		});
	}

	override onClose(): void {
		if (!this.settled) {
			this.settled = true;
			this.onCancel?.();
		}
	}
}
