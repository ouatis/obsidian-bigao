import { EN } from './locales/en.ts';
import { ZH_CN } from './locales/zh-CN.ts';
import { namespacedId } from './ids.ts';
import { storageGet } from './utils/app_storage.ts';

export type Language = 'zh-CN' | 'en';

export interface Strings {
	/** 命令面板里的命令名。Command names in the palette. */
	commandPanelVertical: string;
	commandPanelHorizontal: string;
	commandPanelOff: string;
	commandCompare: string;
	commandCompareAndMerge: string;
	commandFindSyncConflicts: string;
	/** 通知。Notices. */
	noticeNoComparisonPanes: string;
	noticeNoOtherNotes: string;
	noticeOpenEditorFirst: string;
	noticeOpenFailed: (error: string) => string;
	noticeNoSyncConflicts: string;
	noticeMergeStale: string;
	noticeMergeFailed: (error: string) => string;
	noticeDeleteFailed: (error: string) => string;
	errorFileDeleted: (name: string) => string;
	errorPaneNotLoaded: (name: string) => string;
	/** 对照稿选择器。Comparison-note picker. */
	pickerPlaceholder: string;
	/** 全文差异的动作按钮。Action buttons of the full diff. */
	keepTop: string;
	keepBottom: string;
	keepAll: string;
	discardAll: string;
	keepVersionOf: (name: string) => string;
	deleteBlock: string;
	/** 全文差异视图。Full-diff view. */
	viewDisplayName: string;
	viewDisplayNamePair: (name1: string, name2: string) => string;
	limitLines: (name: string, lines: number) => string;
	limitCharacters: (name: string, characters: number) => string;
	limitDiffBudget: (edits: number, milliseconds: number) => string;
	readError: (error: string) => string;
	/** 侧边对照面板。Side-by-side comparison panel. */
	panelDisplayName: string;
	differenceCount: (count: number) => string;
	followToggleTitle: string;
	followOn: string;
	followOff: string;
	panelHint: string;
	panelLineLimit: (lines: number) => string;
	panelUpdateFailed: (error: string) => string;
	panelRemovedLines: (count: number) => string;
	panelRemovedBlock: string;
	/** 确认弹窗。Confirmation modals. */
	riskyTitle: string;
	riskyBody: string;
	riskyAccept: string;
	deleteTitle: (name: string) => string;
	deleteBody: (keptName: string, removedName: string) => string;
	deleteButton: string;
	cancel: string;
	/** 全文差异视图的移动标注。Full-diff move badges. */
	movedOutLabel: (line: number) => string;
	movedInLabel: (line: number) => string;
	/** 移动对的合并动作行。Merged action line for a move pair. */
	acceptMove: string;
	rejectMove: string;
	unpairMove: string;
	nearMoveHint: string;
	/** 差异视图底部的完成线。Summary line at the end of the diff sheet. */
	summaryDifferences: (count: number) => string;
	summaryNoDifferences: string;
	/** 控制台诊断日志。Console diagnostics. */
	logUpdatePanesFailed: string;
	logPrepareSplitFailed: string;
	logPanelRefreshFailed: string;
	logFullDiffFailed: string;
	logInlineRefreshFailed: string;
	logRestoreSplitFailed: string;
	logSaveSplitFailed: string;
}

/** The Obsidian interface language, detected through moment's locale. */
function interfaceLanguage(): Language {
	try {
		const host = (typeof window !== 'undefined' ? window : Object) as unknown as {
			moment?: { locale(): string };
		};
		const moment = host.moment;
		if (!moment) return 'zh-CN';
		return moment.locale().toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
	} catch {
		return 'zh-CN';
	}
}

/**
 * 简体中文保持默认，已安装的中文环境不受影响；
 * 英文环境跟随 Obsidian 的界面语言（moment.locale 检测）。
 * 可用 app-scoped 存储的 bigao-language 键显式指定 en 或 zh-CN。
 */
export function getLanguage(): Language {
	const override = storageGet(namespacedId('language'));
	if (override === 'en' || override === 'zh-CN') return override;
	return interfaceLanguage();
}

export function getStrings(): Strings {
	return getLanguage() === 'en' ? EN : ZH_CN;
}
