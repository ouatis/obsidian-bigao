import type { Strings } from '../i18n.ts';

/** 简体中文是本插件的原始界面语言；迁移到 i18n 时逐条保留了原文案。 */
export const ZH_CN: Strings = {
	commandPanelVertical: '比稿：开启左右分屏对照',
	commandPanelHorizontal: '比稿：开启上下分屏对照',
	commandPanelOff: '比稿：关闭分屏对照',
	commandCompare: '比稿：对比两篇',
	commandCompareAndMerge: '比稿：对比并合并',
	commandFindSyncConflicts: '比稿：查找同步冲突并合并',

	noticeNoComparisonPanes: '比稿：没有由比稿创建的分屏对照窗格',
	noticeNoOtherNotes: '库里没有其他笔记可作为对照',
	noticeOpenEditorFirst: '比稿：请先在笔记编辑窗格中打开一篇稿子',
	noticeOpenFailed: (error) => `比稿：打开分屏对照失败 —— ${error}`,
	noticeNoSyncConflicts: '比稿：未找到同步冲突文件',
	noticeMergeStale: '比稿：稿件在差异加载后已变动，已刷新内容，请确认后再操作。',
	noticeMergeFailed: (error) => `比稿：写入稿件失败 —— ${error}`,
	noticeDeleteFailed: (error) => `比稿：移入回收站失败 —— ${error}`,
	errorFileDeleted: (name) => `「${name}」已被删除或移走。`,
	errorPaneNotLoaded: (name) => `「${name}」没有载入分屏窗格`,

	pickerPlaceholder: '选择一篇作为对照稿…（可输入名称或路径筛选）',

	keepTop: '采用上方',
	keepBottom: '采用下方',
	keepAll: '全部采用',
	discardAll: '全部放弃',
	keepVersionOf: (name) => `采用「${name}」的版本`,
	deleteBlock: '删除这段',

	viewDisplayName: '比稿',
	viewDisplayNamePair: (name1, name2) => `比稿：${name1} ↔ ${name2}`,
	limitLines: (name, lines) =>
		`「${name}」超过 ${lines.toLocaleString()} 行，全文差异视图暂不计算。可缩短稿件，或使用原生分屏阅读。`,
	limitCharacters: (name, characters) =>
		`「${name}」超过 ${characters.toLocaleString()} 个字符，全文差异视图暂不计算。可缩短稿件，或使用原生分屏阅读。`,
	limitDiffBudget: (edits, milliseconds) =>
		`两篇稿件的差异规模超过安全计算上限（${edits.toLocaleString()} 次编辑或 ${milliseconds} 毫秒）。可使用原生分屏继续阅读。`,
	readError: (error) => `读取或计算差异失败：${error}`,

	panelDisplayName: '比稿：对照差异',
	differenceCount: (count) => `${count} 处差异`,
	followToggleTitle: '切换是否跟随原稿光标',
	followOn: '跟随中',
	followOff: '不跟随',
	panelHint: '用「比稿：开启左右分屏对照」选择一篇对照稿。',
	panelLineLimit: (lines) => `任一篇笔记超过 ${lines} 行，分屏对照暂不计算。`,
	panelUpdateFailed: (error) => `更新失败：${error}`,
	panelRemovedLines: (count) => `− 对照稿多 ${count} 行`,
	panelRemovedBlock: '− 对照稿有删减',

	riskyTitle: '确定要承担此风险吗？',
	riskyBody: '合并操作会不可逆地修改文件。请谨慎继续，仅在你已了解并接受相关风险时执行。',
	riskyAccept: '接受风险',
	deleteTitle: (name) => `删除「${name}」？`,
	deleteBody: (keptName, removedName) =>
		`「${keptName}」与「${removedName}」的内容完全相同。` +
		`要删除这个重复文件吗？文件会移入系统回收站。`,
	deleteButton: '删除',
	cancel: '取消',
	movedOutLabel: (line) => `↔ 移至对照稿第 ${line} 行`,
	movedInLabel: (line) => `↔ 自原稿第 ${line} 行移入`,
	acceptMove: '接受移动',
	rejectMove: '拒绝移动',
	unpairMove: '拆开处理',
	nearMoveHint: '近似移动 · 采用对照稿文字',
	summaryDifferences: (count) => `共 ${count} 处差异`,
	summaryNoDifferences: '无差异',
	logUpdatePanesFailed: '比稿：更新分屏对照失败',
	logPrepareSplitFailed: '比稿：准备分屏对照失败',
	logPanelRefreshFailed: '比稿：面板更新失败',
	logFullDiffFailed: '比稿：读取或计算全文差异失败',
	logInlineRefreshFailed: '比稿：行内差异刷新失败',
	logRestoreSplitFailed: '比稿：恢复分屏对照失败',
	logSaveSplitFailed: '比稿：保存分屏对照失败',
};
