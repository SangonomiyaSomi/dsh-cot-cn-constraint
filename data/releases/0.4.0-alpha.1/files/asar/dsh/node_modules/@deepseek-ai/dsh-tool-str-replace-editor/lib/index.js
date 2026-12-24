import { isAbsolute } from "node:path";
import z from "@deepseek-ai/schemastery";
import { FsError } from "@deepseek-ai/dsh-fs";
import { truncateWithoutSplittingSurrogatePair } from "@deepseek-ai/dsh-output-retention";
import { sandboxDenialMarker } from "@deepseek-ai/dsh-sandbox";
import { ToolArgsError, defineTool } from "@deepseek-ai/dsh-tools";
//#region lib/types/index.js
/**
* Model-facing `str_replace_editor` over the Harness filesystem seam.
* @module @deepseek-ai/dsh-tool-str-replace-editor
*/
const TRUNCATED_MESSAGE = "<response clipped><NOTE>为节省上下文，这里只向你显示了该文件的一部分。你应当先用 `grep -n` 在文件内搜索，找到所需内容的行号，再重试此工具。</NOTE>";
const DEFAULT_DESCRIPTION = `
用于查看、创建和编辑文件的自定义编辑工具
* 状态在多次命令调用以及与用户的讨论之间保持持久
* 如果 \`path\` 是文件，\`view\` 显示应用 \`cat -n\` 的结果。如果 \`path\` 是目录，\`view\` 会列出最多 2 层深的非隐藏文件和目录
* 如果指定的 \`path\` 已作为文件存在，则不能使用 \`create\` 命令
* 如果某个 \`command\` 产生很长的输出，它会被截断并标记为 \`<response clipped>\`
* 所选命令未使用的参数如果为 null 占位符，将被视为省略。必需参数仍需提供值；删除匹配项时请省略 \`str_replace.new_str\`，而不是将其设为 null

使用 \`str_replace\` 命令的注意事项：
* \`old_str\` 参数应精确匹配原始文件中的一行或多行连续内容。注意空白字符！
* 如果 \`old_str\` 参数在文件中不唯一，则不会执行替换。请确保在 \`old_str\` 中包含足够的上下文以使其唯一
* \`new_str\` 参数应包含替换 \`old_str\` 的编辑后行
`.trim();
function maybeTruncate(content, maxOutputChars) {
	return content.length <= maxOutputChars ? content : truncateWithoutSplittingSurrogatePair(content, maxOutputChars) + TRUNCATED_MESSAGE;
}
function codepointCompare(left, right) {
	return left < right ? -1 : left > right ? 1 : 0;
}
function matchOffsets(content, search) {
	const offsets = [];
	let offset = 0;
	while (true) {
		const match = content.indexOf(search, offset);
		if (match < 0) return offsets;
		offsets.push(match);
		offset = match + search.length;
	}
}
function lineNumbersAt(content, offsets) {
	let line = 1;
	let cursor = 0;
	return offsets.map((offset) => {
		while (cursor < offset) {
			if (content[cursor] === "\n") line += 1;
			cursor += 1;
		}
		return line;
	});
}
var MutationPolicy = class {
	policy;
	constructor(ctx) {
		this.policy = ctx.fs.sandboxMode === void 0 ? void 0 : ctx.get("sandboxPolicy");
		if (ctx.fs.sandboxMode !== void 0 && this.policy === void 0) throw new Error("tool-str-replace-editor: the mounted filesystem confines but ctx.sandboxPolicy is missing");
	}
	resolve(exec) {
		const request = {};
		if (exec.agent !== void 0) request.session = exec.agent.session;
		if (exec.parent !== void 0) request.parent = exec.parent.token;
		return this.policy?.resolve(request);
	}
	mapError(error, policy) {
		if (!(error instanceof FsError) || error.code !== "FS_SANDBOX_DENIED") return error;
		const mode = policy.mode;
		return new FsError(sandboxDenialMarker(mode), "FS_SANDBOX_DENIED", { cause: error });
	}
};
async function resolveTarget(ctx, path, signal) {
	if (path.trim().length === 0) throw new ToolArgsError(["path 必须是非空字符串"]);
	if (!isAbsolute(path)) throw new ToolArgsError([`路径 ${path} 不是绝对路径，它应以 \`/\` 开头。也许你想写的是 /${path}？`]);
	return ctx.fs.resolve(path, { signal });
}
async function statExisting(ctx, target, command, exec) {
	const info = await ctx.fs.stat(target, exec.signal);
	if (info === void 0) {
		ctx.emit("fs/observed", target, { kind: "absent" }, exec);
		throw new FsError(`路径 ${target.displayPath} 不存在。请提供有效的路径。`, "FS_NOT_FOUND");
	}
	if (info.type === "directory" && command !== "view") throw new FsError(`路径 ${target.displayPath} 是目录，对目录只能使用 \`view\` 命令`, "FS_NOT_REGULAR_FILE");
	return info;
}
function requiredForCommand(value, parameter, command, allowEmpty = true) {
	if (value === void 0) throw new ToolArgsError([`命令 ${command} 需要参数 \`${parameter}\``]);
	if (!allowEmpty && value.length === 0) throw new ToolArgsError([`命令 ${command} 的参数 \`${parameter}\` 为空`]);
	return value;
}
function formatFileView(path, content, maxOutputChars, viewRange) {
	const allLines = content.split("\n");
	let lines = allLines;
	let initialLine = 1;
	let finalLine;
	let prompt = `以下是 ${path} 的内容及行号（共 ${allLines.length} 行）`;
	if (viewRange !== void 0) {
		const [requestedInitialLine, requestedFinalLine] = viewRange;
		if (viewRange.length !== 2 || requestedInitialLine === void 0 || requestedFinalLine === void 0 || !viewRange.every(Number.isInteger)) throw new ToolArgsError(["无效的 `view_range`。它应是包含两个整数的列表。"]);
		initialLine = requestedInitialLine;
		finalLine = requestedFinalLine;
		if (initialLine < 1 || initialLine > allLines.length) throw new ToolArgsError([`无效的 \`view_range\`：[${viewRange.join(", ")}]。其第一个元素 \`${initialLine}\` 应在文件的行范围内：[1, ${allLines.length}]`]);
		if (finalLine > allLines.length) throw new ToolArgsError([`无效的 \`view_range\`：[${viewRange.join(", ")}]。其第二个元素 \`${finalLine}\` 应小于文件中的行数：\`${allLines.length}\``]);
		if (finalLine !== -1 && finalLine < initialLine) throw new ToolArgsError([`无效的 \`view_range\`：[${viewRange.join(", ")}]。其第二个元素 \`${finalLine}\` 应大于或等于其第一个元素 \`${initialLine}\``]);
		lines = finalLine === -1 ? allLines.slice(initialLine - 1) : allLines.slice(initialLine - 1, finalLine);
		prompt += `，view_range=[${initialLine}, ${finalLine}]`;
	}
	const numbered = lines.map((line, index) => `${String(initialLine + index).padStart(6, " ")}  ${line}`).join("\n");
	return maybeTruncate(`${prompt}:\n${numbered}\n`, maxOutputChars);
}
async function listDirectory(ctx, target, maxOutputChars, exec) {
	async function visit(dir, depth) {
		const entries = await ctx.fs.listDir(dir, exec.signal);
		const rows = [];
		for (const entry of entries.filter((candidate) => !candidate.name.startsWith(".") && candidate.name !== "node_modules" && candidate.name !== "__pycache__")) {
			const type = entry.type === "directory" ? "d" : entry.type === "file" ? "f" : "?";
			rows.push(`${type}\t${entry.target.displayPath}`);
			if (entry.type === "directory" && depth < 2) rows.push(...await visit(entry.target, depth + 1));
		}
		return rows;
	}
	const rows = [`d\t${target.displayPath}`, ...await visit(target, 1)];
	rows.sort((left, right) => {
		return codepointCompare(left.slice(left.indexOf("	") + 1), right.slice(right.indexOf("	") + 1));
	});
	const listing = maybeTruncate(rows.join("\n") + "\n", maxOutputChars);
	return `以下是 ${target.displayPath} 中最多 2 层深的文件和目录，不含隐藏项、node_modules 和 Python 缓存目录：\n${listing}\n`;
}
async function viewPath(ctx, path, viewRange, maxOutputChars, exec) {
	const target = await resolveTarget(ctx, path, exec.signal);
	const info = await statExisting(ctx, target, "view", exec);
	if (info.type === "directory") {
		if (viewRange !== void 0) throw new ToolArgsError(["当 `path` 指向目录时不允许使用 `view_range` 参数。"]);
		return listDirectory(ctx, target, maxOutputChars, exec);
	}
	if (info.type !== "file") throw new FsError(`无法查看 "${target.displayPath}"：不是普通文件或目录`, "FS_NOT_REGULAR_FILE");
	const content = await ctx.fs.readText(target, exec.signal);
	ctx.emit("fs/observed", target, {
		kind: "present",
		version: info.version
	}, exec);
	return formatFileView(target.displayPath, content, maxOutputChars, viewRange);
}
async function createFile(ctx, policy, path, fileText, exec) {
	const content = requiredForCommand(fileText, "file_text", "create");
	const sandboxPolicy = policy.resolve(exec);
	const target = await resolveTarget(ctx, path, exec.signal);
	const alreadyExists = (cause) => new FsError(`文件已存在于：${target.displayPath}。无法使用 \`create\` 命令覆盖文件。`, "FS_ALREADY_EXISTS", cause === void 0 ? void 0 : { cause });
	if (await ctx.fs.stat(target, exec.signal) !== void 0) throw alreadyExists();
	const intent = await ctx.waterfall("fs/write-intent", target, exec, () => ({ kind: "createIfAbsent" }));
	let outcome;
	try {
		outcome = await ctx.fs.writeText(target, content, intent, exec.signal, sandboxPolicy);
	} catch (error) {
		if (error instanceof FsError && error.code === "FS_NOT_OBSERVED") throw alreadyExists(error);
		throw policy.mapError(error, sandboxPolicy);
	}
	ctx.emit("fs/observed", target, {
		kind: "present",
		version: outcome.version
	}, exec);
	return `已成功在以下路径创建新文件：${target.displayPath}`;
}
async function replaceInFile(ctx, policy, path, oldStr, newStr, exec) {
	if (newStr === null) throw new ToolArgsError(["对于 str_replace 命令，参数 `new_str` 必须省略或包含字符串"]);
	const sandboxPolicy = policy.resolve(exec);
	const target = await resolveTarget(ctx, path, exec.signal);
	const intent = await ctx.waterfall("fs/edit-intent", target, exec, () => void 0);
	const oldValue = requiredForCommand(oldStr, "old_str", "str_replace", false);
	const newValue = newStr ?? "";
	const info = await statExisting(ctx, target, "str_replace", exec);
	if (info.type !== "file") throw new FsError(`无法编辑 "${target.displayPath}"：不是普通文件`, "FS_NOT_REGULAR_FILE");
	const before = await ctx.fs.readText(target, exec.signal);
	const offsets = matchOffsets(before, oldValue);
	const offset = offsets[0];
	if (offset === void 0) throw new FsError(`未执行替换，old_str \`${oldValue}\` 未逐字出现在 ${target.displayPath} 中。`, "FS_EDIT_NOT_FOUND");
	if (offsets.length > 1) throw new FsError(`未执行替换。old_str \`${oldValue}\` 在行 [${lineNumbersAt(before, offsets).join(", ")}] 中多次出现。请确保其唯一`, "FS_AMBIGUOUS_EDIT");
	let outcome;
	try {
		outcome = await ctx.fs.writeText(target, before.slice(0, offset) + newValue + before.slice(offset + oldValue.length), intent === void 0 ? {
			kind: "replaceIfVersion",
			version: info.version
		} : {
			kind: "replaceIfVersion",
			version: intent.version
		}, exec.signal, sandboxPolicy);
	} catch (error) {
		throw policy.mapError(error, sandboxPolicy);
	}
	ctx.emit("fs/observed", target, {
		kind: "present",
		version: outcome.version
	}, exec);
	return `文件 ${target.displayPath} 已成功编辑。`;
}
async function insertInFile(ctx, policy, path, insertLine, newStr, exec) {
	if (insertLine === void 0) throw new ToolArgsError(["insert 命令需要参数 `insert_line`"]);
	const value = requiredForCommand(newStr, "new_str", "insert");
	const sandboxPolicy = policy.resolve(exec);
	const target = await resolveTarget(ctx, path, exec.signal);
	const intent = await ctx.waterfall("fs/edit-intent", target, exec, () => void 0);
	const info = await statExisting(ctx, target, "insert", exec);
	if (info.type !== "file") throw new FsError(`无法插入到 "${target.displayPath}"：不是普通文件`, "FS_NOT_REGULAR_FILE");
	const lines = (await ctx.fs.readText(target, exec.signal)).split("\n");
	if (!Number.isInteger(insertLine) || insertLine < 0 || insertLine > lines.length) throw new ToolArgsError([`无效的 \`insert_line\` 参数：${insertLine}。它应在文件的行范围内：[0, ${lines.length}]`]);
	const after = [
		...lines.slice(0, insertLine),
		...value.split("\n"),
		...lines.slice(insertLine)
	].join("\n");
	const expected = intent === void 0 ? {
		kind: "replaceIfVersion",
		version: info.version
	} : {
		kind: "replaceIfVersion",
		version: intent.version
	};
	let outcome;
	try {
		outcome = await ctx.fs.writeText(target, after, expected, exec.signal, sandboxPolicy);
	} catch (error) {
		throw policy.mapError(error, sandboxPolicy);
	}
	ctx.emit("fs/observed", target, {
		kind: "present",
		version: outcome.version
	}, exec);
	return `文件 ${target.displayPath} 已成功编辑。`;
}
function presentEditorCall(args) {
	switch (args.command) {
		case "view": return {
			card: "generic",
			title: `view ${args.path}`,
			kind: "read",
			locations: [{ path: args.path }]
		};
		case "create": return {
			card: "diff",
			title: `create ${args.path}`,
			diffs: [{
				path: args.path,
				oldText: null,
				newText: args.file_text ?? ""
			}],
			locations: [{ path: args.path }]
		};
		case "str_replace": return {
			card: "diff",
			title: `str_replace ${args.path}`,
			diffs: [{
				path: args.path,
				oldText: args.old_str ?? null,
				newText: args.new_str ?? ""
			}],
			locations: [{ path: args.path }]
		};
		case "insert": return {
			card: "generic",
			title: `insert ${args.path}`,
			kind: "edit",
			locations: [{
				path: args.path,
				...args.insert_line === void 0 || args.insert_line === null ? {} : { line: Math.max(1, args.insert_line + 1) }
			}]
		};
	}
}
/** Register the model-facing `str_replace_editor` tool. */
function registerStrReplaceEditor(ctx, config) {
	const policy = new MutationPolicy(ctx);
	ctx.tools.register(defineTool({
		name: "str_replace_editor",
		description: config.description,
		parameters: {
			command: {
				type: "string",
				required: true,
				enum: [
					"view",
					"create",
					"str_replace",
					"insert"
				],
				description: "要运行的命令。允许的选项有：`view`、`create`、`str_replace`、`insert`。"
			},
			path: {
				type: "string",
				required: true,
				description: "文件或目录的绝对路径，例如 `/repo/file.py` 或 `/repo`。"
			},
			file_text: {
				oneOf: [{ type: "string" }, { type: "null" }],
				description: "`create` 命令必需的字符串参数，包含要创建的文件的內容。不使用此参数的命令会将 null 占位符视为省略。"
			},
			insert_line: {
				oneOf: [{ type: "integer" }, { type: "null" }],
				description: "`insert` 命令必需的整数参数。`new_str` 将插入到 `path` 的 `insert_line` 行之后。不使用此参数的命令会将 null 占位符视为省略。"
			},
			new_str: {
				oneOf: [{ type: "string" }, { type: "null" }],
				description: "`str_replace` 命令的可选字符串参数，包含新字符串（如果省略，则不添加任何字符串）。`insert` 命令必需的字符串参数，包含要插入的字符串。只有不使用此参数的命令才接受 null 占位符。"
			},
			old_str: {
				oneOf: [{ type: "string" }, { type: "null" }],
				description: "`str_replace` 命令必需的字符串参数，包含 `path` 中要被替换的字符串。不使用此参数的命令会将 null 占位符视为省略。"
			},
			view_range: {
				oneOf: [{
					type: "array",
					items: { type: "integer" }
				}, { type: "null" }],
				description: "`view` 命令在 `path` 指向文件时的可选参数。如果省略或为 null，则显示整个文件。如果提供，文件将按指示的行号范围显示，例如 [11, 12] 会显示第 11 行和第 12 行。行号从 1 开始。设置 `[start_line, -1]` 会显示从 `start_line` 到文件末尾的所有行。"
			}
		},
		output: {
			schema: { type: "string" },
			render: (_args, value) => [{
				type: "text",
				text: value
			}]
		},
		async execute(args, exec) {
			switch (args.command) {
				case "view": return viewPath(ctx, args.path, args.view_range ?? void 0, config.maxOutputChars, exec);
				case "create": return createFile(ctx, policy, args.path, args.file_text ?? void 0, exec);
				case "str_replace": return replaceInFile(ctx, policy, args.path, args.old_str ?? void 0, args.new_str, exec);
				case "insert": return insertInFile(ctx, policy, args.path, args.insert_line ?? void 0, args.new_str ?? void 0, exec);
			}
		},
		presentCall: presentEditorCall
	}));
}
const name = "tool-str-replace-editor";
const inject = ["tools", "fs"];
/** Runtime configuration schema for the string-replacement editor tool. */
const Config = z.object({
	maxOutputChars: z.number().default(16e3),
	description: z.string().default(DEFAULT_DESCRIPTION)
});
/** Register one `str_replace_editor` tool over `ctx.fs`. */
function apply(ctx, config) {
	const resolved = {
		maxOutputChars: config.maxOutputChars ?? 16e3,
		description: config.description ?? DEFAULT_DESCRIPTION
	};
	if (!Number.isSafeInteger(resolved.maxOutputChars) || resolved.maxOutputChars <= 0) throw new Error("tool-str-replace-editor: maxOutputChars must be a positive safe integer");
	if (resolved.description.trim().length === 0) throw new Error("tool-str-replace-editor: description must be non-empty");
	registerStrReplaceEditor(ctx, resolved);
}
//#endregion
export { Config, apply, inject, name };
