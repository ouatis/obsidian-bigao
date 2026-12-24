import { App, Modal, TFile } from 'obsidian';
import { getStrings } from '../../i18n.ts';

export class DeleteFileModal extends Modal {
	constructor(args: {
		app: App;
		file1: TFile;
		file2: TFile;
		onDone: (error: Error | null) => void;
		onCancel?: () => void;
	}) {
		super(args.app);
		this.file1 = args.file1;
		this.file2 = args.file2;
		this.onDone = args.onDone;
		this.onCancel = args.onCancel;
	}

	private readonly file1: TFile;

	private readonly file2: TFile;

	private readonly onDone: (error: Error | null) => void;

	private readonly onCancel?: () => void;

	private settled = false;

	onOpen(): void {
		const t = getStrings();
		// Counteract gravity pull by moving box up for balanced composition
		this.modalEl.addClass('file-diff__modal');

		this.contentEl.createEl('h3', {
			text: t.deleteTitle(this.file2.name),
		});
		this.contentEl.createEl('p', {
			text: t.deleteBody(this.file1.name, this.file2.name),
		});

		const buttonContainer = this.contentEl.createDiv(
			'file-diff__button-container'
		);

		const deleteButton = buttonContainer.createEl('button', {
			text: t.deleteButton,
			cls: 'mod-warning file-diff__modal-action',
		});
		const cancelButton = buttonContainer.createEl('button', {
			text: t.cancel,
		});

		deleteButton.addEventListener('click', () => {
			void this.handleDeleteClick();
		});
		cancelButton.addEventListener('click', () => this.close());
	}

	override onClose(): void {
		if (!this.settled) {
			this.settled = true;
			this.onCancel?.();
		}
	}

	async handleDeleteClick(): Promise<void> {
		if (this.settled) return;
		this.settled = true;
		try {
			await this.app.fileManager.trashFile(this.file2);
			this.close();
			this.onDone(null);
		} catch (error) {
			this.close();
			this.onDone(error instanceof Error ? error : new Error(String(error)));
		}
	}
}
