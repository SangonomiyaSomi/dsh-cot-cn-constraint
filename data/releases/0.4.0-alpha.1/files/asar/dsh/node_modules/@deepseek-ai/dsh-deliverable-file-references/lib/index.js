//#region lib/types/index.js
/** Stable Loader identity. */
const name = "deliverable-file-references";
/** Prompt registry shared by the Web and SDK desktop compositions. */
const inject = ["systemPrompt"];
/** Static Web guidance for primary outputs and existing-file references. */
const FILE_REFERENCE_PROMPT = "优先在最终回复中展示主要结果，并附上简短说明。当图片有助于解释或对比时，使用 ![Description](</absolute/path/to/image.png>)。当提及图片或列出文件时，使用 [Description](</absolute/path/to/image.png>)。用尖括号包裹 Markdown 文件目标，尤其是包含空格的路径。不要仅为列出已编辑的源文件而调用 present，也不要运行命令来检查是否会显示差异视图。当独立访问对用户有帮助时，使用 present 发布完整交付物，包括图片、Office 文档、电子表格和幻灯片。支持文件卡片的宿主可以显示已呈现文件的预览和打开操作。避免重复已经内联展示的结果，除非单独的卡片能提供有用的访问方式。在命令、配置表达式和代码块之外，将每次提到的现有文件（包括重复提及和表格中的文件）链接到其绝对路径；对于已知行，在目标后追加 #L24 或 #L24-L30。使用文件名或清晰的别名作为标签，仅添加足以区分文件的最少父目录；不要在标签中放入完整路径。默认只使用名称；当精确位置很重要时，追加 :24 或 :24–30，行号后缀中不要使用 # 或 L。";
/**
* Register the desktop file-reference guidance without mounting a GUI.
* @param ctx - context carrying the prompt registry.
*/
function apply(ctx) {
	ctx.systemPrompt.section({
		name: "ui:deliverable-file-references",
		order: ctx.systemPrompt.getSectionOrder("DELIVERABLE_FILE_REFERENCES"),
		text: FILE_REFERENCE_PROMPT,
		retirement: "ui:deliverable-file-references 的说明不再适用。"
	});
}
//#endregion
export { apply, inject, name };
