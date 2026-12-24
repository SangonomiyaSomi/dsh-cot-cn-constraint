import { basename } from "node:path";
import z from "@deepseek-ai/schemastery";
import { AttachmentError } from "@deepseek-ai/dsh-attachment";
import { FsError } from "@deepseek-ai/dsh-fs";
import { SubagentError } from "@deepseek-ai/dsh-subagent";
import { brandString } from "@deepseek-ai/dsh-brand";
import { OfficeKitError } from "@deepseek-ai/dsh-office-kit";
import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
import { AgentToolRegistry } from "@deepseek-ai/dsh-tools/pipeline";
import { HarnessError } from "@deepseek-ai/dsh-error";
//#region lib/types/formats.js
/**
* Office document families, accepted formats, and input-dependent argument rules.
* @module @deepseek-ai/dsh-tool-document/formats
*/
const FAMILIES = {
	doc: "text",
	docx: "text",
	odt: "text",
	xls: "spreadsheet",
	xlsx: "spreadsheet",
	ods: "spreadsheet",
	ppt: "presentation",
	pptx: "presentation",
	odp: "presentation",
	pdf: "pdf"
};
/** Conversion outputs per input family. */
const CONVERSION_OUTPUTS = {
	text: [
		"pdf",
		"docx",
		"odt",
		"txt"
	],
	spreadsheet: [
		"pdf",
		"xlsx",
		"ods",
		"csv"
	],
	presentation: [
		"pdf",
		"pptx",
		"odp"
	]
};
/** Every conversion or recalculation output format. */
const OUTPUT_FORMATS = [
	"pdf",
	"docx",
	"odt",
	"txt",
	"xlsx",
	"ods",
	"csv",
	"pptx",
	"odp"
];
/** Every recalculation output format. */
const RECALCULATION_FORMATS = ["xlsx", "ods"];
/**
* Refuse argument keys the called tool does not declare, because the open parameter object would otherwise ignore
* them; a key that another Office tool declares names that tool.
* @param tool - called tool.
* @param args - call arguments.
* @param declared - parameter names of every Office tool.
* @throws ToolArgsError naming the undeclared key and the Office tools that accept it.
*/
function checkParameterNames(tool, args, declared) {
	for (const key of Object.keys(args)) {
		if (declared[tool].includes(key)) continue;
		const owners = Object.keys(declared).filter((other) => declared[other].includes(key));
		throw new ToolArgsError([owners.length === 0 ? `${tool} 不接受 ${key}` : `${key} 仅适用于 ${owners.join(" 或 ")}`]);
	}
}
/**
* Lowercase file extension of a path without its dot.
* @param path - resolved or model-supplied path.
* @returns the extension, or an empty string when the name has none.
*/
function extensionOf(path) {
	const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
	const dot = name.lastIndexOf(".");
	return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}
/**
* Select the document family of an input for one operation.
* @param operation - requested operation.
* @param path - input path whose extension names the format.
* @returns the family the operation accepts.
* @throws ToolArgsError naming the accepted formats when the operation does not accept this input.
*/
function inputFamily(operation, path) {
	const family = FAMILIES[extensionOf(path)];
	if (operation === "recalculate") {
		if (family !== "spreadsheet") throw new ToolArgsError([`无法重新计算 "${path}"：recalculate 仅接受 xls、xlsx 或 ods 工作簿`]);
		return family;
	}
	if (family === void 0 || family === "pdf" && operation === "convert") throw new ToolArgsError([`无法对 "${path}" 执行 ${operation}：${operation} 接受 ${operation === "render" ? "doc、docx、odt、xls、xlsx、ods、ppt、pptx、odp 或 pdf" : "doc、docx、odt、xls、xlsx、ods、ppt、pptx 或 odp"} 文件`]);
	return family;
}
/**
* Check render selections that the tool schema subset cannot express.
* @param args - schema-validated call arguments.
* @param family - input family selected by {@link inputFamily}.
* @throws ToolArgsError naming the misplaced or malformed argument.
*/
function checkRenderArguments(args, family) {
	if (args.pages !== void 0) {
		if (family === "spreadsheet") throw new ToolArgsError(["pages 不适用于电子表格；请改用 sheet 和 range"]);
		if (args.pages.length === 0 || args.pages.some((page) => !Number.isSafeInteger(page) || page < 1) || new Set(args.pages).size !== args.pages.length) throw new ToolArgsError(["pages 必须列出互不重复的、从 1 开始的页码"]);
	}
	if (family !== "spreadsheet" && args.sheet !== void 0) throw new ToolArgsError(["sheet 仅适用于电子表格"]);
	if (args.range !== void 0 && args.sheet === void 0) throw new ToolArgsError(["range 需要配合 sheet 使用"]);
	if (args.sheet !== void 0 && args.sheet.trim() === "") throw new ToolArgsError(["sheet 必须是精确的工作表名称"]);
	if (args.dpi !== void 0 && (!Number.isSafeInteger(args.dpi) || args.dpi < 24 || args.dpi > 600)) throw new ToolArgsError(["dpi 必须是 24 到 600 的整数"]);
	if (args.renderer === "poppler" && family !== "pdf") throw new ToolArgsError(["renderer 为 poppler 时只渲染 pdf；请省略 renderer 或选择 libreoffice"]);
}
/**
* Check conversion formats and worksheet selection against the input family.
* @param args - schema-validated conversion arguments.
* @param family - input family.
* @throws ToolArgsError naming the formats available for this input.
*/
function checkConversionArguments(args, family) {
	const accepted = CONVERSION_OUTPUTS[family];
	if (!accepted.includes(args.format)) throw new ToolArgsError([`无法将 "${args.input}" 转换为 ${args.format}：此文件可转换为 ${accepted.join("、")}`]);
	if (args.sheet !== void 0 && args.format !== "csv") throw new ToolArgsError(["sheet 仅适用于 CSV 转换"]);
	if (args.sheet !== void 0 && args.sheet.trim() === "") throw new ToolArgsError(["sheet 必须是精确的工作表名称"]);
}
//#endregion
//#region lib/types/content.js
/**
* Canonical Office tool results and their model-facing content.
* @module @deepseek-ai/dsh-tool-document/content
*/
function fontsLine(missingFonts) {
	return missingFonts.length === 0 ? "" : `\n未安装并已替换的字体：${missingFonts.join("、")}。`;
}
function location(image) {
	if (image.page !== void 0) return `第 ${image.page} 页`;
	if (image.sheet === void 0) return "图像";
	return image.range === void 0 ? `工作表 "${image.sheet}"` : `Sheet "${image.sheet}" ${image.range}`;
}
/**
* Project a render into a summary, then one label and image per rendered page or area.
* @param value - canonical render result.
* @returns text and image blocks in document order.
*/
function renderImagesContent(value) {
	const count = value.images.length;
	const blocks = [{
		type: "text",
		text: `已渲染 ${value.path} 的 ${count} 张图像（文档共 ${value.pageCount} 页），分辨率 ${value.dpi} DPI，渲染器 ${value.renderer}。${fontsLine(value.missingFonts)}`
	}];
	for (const image of value.images) {
		blocks.push({
			type: "text",
			text: `${location(image)}：${image.width}x${image.height} 像素`
		});
		blocks.push({
			type: "image",
			attachment: {
				attachmentId: brandString(image.attachmentId),
				mediaType: image.mediaType,
				bytes: image.bytes,
				width: image.width,
				height: image.height,
				...image.originalDimensions === void 0 ? {} : { originalDimensions: { ...image.originalDimensions } }
			}
		});
	}
	return blocks;
}
/**
* Project a conversion or recalculation into its temporary file and the copy instruction.
* @param value - canonical file result.
* @returns one text block naming the temporary file.
*/
function renderFileContent(value) {
	const verb = value.operation === "convert" ? "已转换" : "已重新计算";
	const pages = value.pageCount === void 0 ? "" : `, ${value.pageCount} 页`;
	return [{
		type: "text",
		text: `${verb} ${value.path} 为 ${value.format}（${value.bytes} 字节${pages}）：${value.file}\n请立即用 shell 将此临时文件复制到目标位置；它可能在保留期后被删除，或为释放空间而被删除，此外本对话结束时它也会被删除。${fontsLine(value.missingFonts)}`
	}];
}
//#endregion
//#region lib/types/error.js
/** Typed Office tool failures. @module @deepseek-ai/dsh-tool-document/src/error */
/** Tool failure code for each Office service failure code; the `OfficeKitError` stays the `cause`. */
const OFFICE_KIT_FAILURE_CODES = {
	"unavailable": "OFFICE_UNAVAILABLE",
	"busy": "OFFICE_BUSY",
	"input-too-large": "OFFICE_INPUT_TOO_LARGE",
	"output-too-large": "OFFICE_OUTPUT_TOO_LARGE",
	"invalid-document": "OFFICE_INVALID_DOCUMENT",
	"unsupported-format": "OFFICE_UNSUPPORTED_FORMAT",
	"invalid-request": "OFFICE_INVALID_REQUEST",
	"invalid-output": "OFFICE_INVALID_OUTPUT",
	"timeout": "OFFICE_TIMEOUT",
	"source-changed": "OFFICE_SOURCE_CHANGED",
	"failed": "OFFICE_CONVERSION_FAILED"
};
/** Typed Office tool failure; `code` is one of {@link OFFICE_TOOL_ERROR_CODES}. */
var OfficeToolError = class extends HarnessError {
	code;
	/**
	* @param message - model-facing refusal naming the operation, the path, and the safe next step.
	* @param code - stable failure code.
	* @param options - standard `cause` chaining; an Office service failure keeps its `OfficeKitError`.
	*/
	constructor(message, code, options) {
		super(message, code, options);
		this.name = "OfficeToolError";
		this.code = code;
	}
};
//#endregion
//#region lib/types/index.js
/**
* Model-facing Office tools render document pages, convert documents, and recalculate workbooks through the shared
* `officeKit` service. Tools are added for an Agent after an Office skill loads; a missing service makes their calls fail
* as `unavailable`. Reads use the filesystem backend's read authority; each call reads
* one source byte before the service runs, so a cached result never answers a call that cannot read the source.
* Converted files stay in the Office kit's private output store; the model copies them into the workspace with the
* shell, so these tools write no workspace file.
* @module @deepseek-ai/dsh-tool-document
*/
/** Cordis plugin name used by Loader diagnostics. */
const name = "tool-document";
/** Required services; `officeKit` is read at each call, and `attachments` and `llm` are checked when rendering. */
const inject = [
	"tools",
	"fs",
	"workingDirectory",
	"agents"
];
/** Validated activation skills and render bounds. */
const Config = z.object({
	activationSkills: z.array(z.string().pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).min(1).default(["office"]),
	maxImages: z.natural().min(1).max(1e4).default(20),
	maxImagePixels: z.natural().min(1).max(16777216).default(8388608),
	maxImageDimension: z.natural().min(1).max(16777216).default(8192),
	maxImageBytes: z.natural().min(1).max(Number.MAX_SAFE_INTEGER).default(32 * 1024 * 1024)
});
const IMAGE_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		page: { type: "integer" },
		sheet: { type: "string" },
		range: { type: "string" },
		attachmentId: {
			type: "string",
			required: true
		},
		mediaType: {
			type: "string",
			enum: [
				"image/png",
				"image/jpeg",
				"image/webp"
			],
			required: true
		},
		bytes: {
			type: "integer",
			required: true
		},
		width: {
			type: "integer",
			required: true
		},
		height: {
			type: "integer",
			required: true
		},
		originalDimensions: {
			type: "object",
			additionalProperties: false,
			properties: {
				width: {
					type: "integer",
					required: true
				},
				height: {
					type: "integer",
					required: true
				}
			}
		}
	}
};
const MISSING_FONTS_SCHEMA = {
	type: "array",
	required: true,
	items: { type: "string" }
};
const RENDERERS = ["libreoffice", "poppler"];
const DOCUMENT_TOOL_NAMES = [
	"document_render",
	"document_convert",
	"document_recalculate"
];
/**
* Tool names whose declaration in a Session's request header adds the tools for a resumed or forked Agent. The
* `office_*` names are the earlier names of these tools, so Sessions recorded before the rename get the tools too.
*/
const DECLARED_TOOL_NAMES = [
	...DOCUMENT_TOOL_NAMES,
	"office_render",
	"office_convert",
	"office_recalculate"
];
const RENDER_PARAMETERS = {
	input: {
		type: "string",
		required: true,
		description: "doc、docx、odt、xls、xlsx、ods、ppt、pptx、odp 或 pdf 的路径；不会被修改。"
	},
	pages: {
		type: "array",
		items: { type: "integer" },
		description: "互不重复的、从 1 开始计数的页码或幻灯片页码；省略则全部渲染。电子表格请改用 sheet 和 range。"
	},
	sheet: {
		type: "string",
		description: "精确的工作表名称；省略则渲染每个可见工作表。"
	},
	range: {
		type: "string",
		description: "A1 范围，例如 A1:H40；需要配合 sheet。省略则使用已用区域。"
	},
	dpi: {
		type: "integer",
		description: "分辨率，24 到 600；默认 144。"
	},
	renderer: {
		type: "string",
		enum: RENDERERS,
		description: "渲染后端；省略则使用该文件类型可用的第一个后端。poppler 仅渲染 pdf。"
	}
};
const CONVERT_PARAMETERS = {
	input: {
		type: "string",
		required: true,
		description: "doc、docx、odt、xls、xlsx、ods、ppt、pptx 或 odp 的路径；不会被修改。"
	},
	format: {
		type: "string",
		required: true,
		enum: OUTPUT_FORMATS,
		description: "Word：pdf、docx、odt、txt。Excel：pdf、xlsx、ods、csv。PowerPoint：pdf、pptx、odp。"
	},
	sheet: {
		type: "string",
		description: "仅用于 CSV 的精确工作表名称；工作簿包含多个工作表时必填。"
	}
};
const RECALCULATE_PARAMETERS = {
	input: {
		type: "string",
		required: true,
		description: "xls、xlsx 或 ods 工作簿的路径；不会被修改。"
	},
	format: {
		type: "string",
		required: true,
		enum: RECALCULATION_FORMATS,
		description: "输出工作簿格式。"
	}
};
const PARAMETER_NAMES = {
	document_render: Object.keys(RENDER_PARAMETERS),
	document_convert: Object.keys(CONVERT_PARAMETERS),
	document_recalculate: Object.keys(RECALCULATE_PARAMETERS)
};
/** Output definition of a file-producing `operation` whose `format` is one of `formats`. */
function fileOutput(operation, formats) {
	return {
		schema: {
			type: "object",
			additionalProperties: false,
			properties: {
				operation: {
					type: "string",
					const: operation,
					required: true
				},
				path: {
					type: "string",
					required: true,
					description: "规范绝对输入路径。"
				},
				file: {
					type: "string",
					required: true,
					description: "临时输出文件的绝对路径。"
				},
				format: {
					type: "string",
					required: true,
					enum: formats
				},
				bytes: {
					type: "integer",
					required: true
				},
				pageCount: {
					type: "integer",
					description: "转换器为输出报告的页数。"
				},
				missingFonts: MISSING_FONTS_SCHEMA
			}
		},
		render: (_args, value) => renderFileContent(value),
		presentationMeta: (_args, value) => ({
			path: value.path,
			file: value.file
		})
	};
}
/**
* Register Office tools and add them for each Agent after a successful skill load or an earlier Office declaration.
* @param ctx - registration scope; disposing it removes the tools.
* @param config - validated activation skills and render bounds.
*/
function apply(ctx, config) {
	const skills = new Set(config.activationSkills);
	const tools = new AgentToolRegistry();
	const add = (agent) => {
		tools.set(agent, DOCUMENT_TOOL_NAMES);
	};
	ctx.on("tools/result", (exec, result) => {
		if (exec.agent === void 0 || exec.name !== "skill" || result.isError) return;
		const args = exec.arguments;
		if (typeof args === "object" && args !== null && "name" in args && typeof args.name === "string" && skills.has(args.name)) add(exec.agent);
	});
	ctx.on("session/event", (session, event) => {
		if (event.type !== "user/message" || event.data.source.kind !== "skill-invocation" || !skills.has(event.data.source.name)) return;
		const agent = ctx.agents.get(session.id);
		if (agent?.session === session) add(agent);
	});
	const restore = (agent) => {
		const tools = agent.session.requestHeader()?.tools;
		if (Array.isArray(tools) && tools.some((tool) => typeof tool === "object" && tool !== null && "name" in tool && typeof tool.name === "string" && DECLARED_TOOL_NAMES.includes(tool.name))) add(agent);
	};
	ctx.on("agent/created", ({ agent }) => {
		restore(agent);
	});
	ctx.effect(() => tools.register(defineTool({
		name: "document_render",
		description: "将文档页面、幻灯片或工作表区域渲染为可供你查看的图像。",
		parameters: RENDER_PARAMETERS,
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					operation: {
						type: "string",
						const: "render",
						required: true
					},
					path: {
						type: "string",
						required: true,
						description: "规范绝对输入路径。"
					},
					pageCount: {
						type: "integer",
						required: true,
						description: "文档的页数或幻灯片数，或可见工作表数。"
					},
					dpi: {
						type: "integer",
						required: true
					},
					images: {
						type: "array",
						required: true,
						items: IMAGE_SCHEMA
					},
					missingFonts: MISSING_FONTS_SCHEMA,
					renderer: {
						type: "string",
						enum: RENDERERS,
						required: true
					}
				}
			},
			render: (_args, value) => renderImagesContent(value),
			presentationMeta: (_args, value) => ({ path: value.path })
		},
		isConcurrencySafe: () => true,
		async execute(args, exec) {
			checkParameterNames("document_render", args, PARAMETER_NAMES);
			checkRenderArguments(args, inputFamily("render", args.input));
			const { agent, kit, target, source } = await prepareInput(ctx, exec, "render", args.input);
			return render(ctx, kit, config, agent, exec.signal, args, target, source);
		},
		presentCall: (args) => ({
			card: "generic",
			title: `Render ${args.input}`,
			kind: "read",
			locations: [{ path: args.input }]
		})
	})), "tool-document.document_render");
	ctx.effect(() => tools.register(defineTool({
		name: "document_convert",
		description: "将文档转换为另一种格式。返回一个临时文件，供你用 shell 复制到目标位置。",
		parameters: CONVERT_PARAMETERS,
		output: fileOutput("convert", OUTPUT_FORMATS),
		isConcurrencySafe: () => false,
		async execute(args, exec) {
			checkParameterNames("document_convert", args, PARAMETER_NAMES);
			checkConversionArguments(args, inputFamily("convert", args.input));
			const { agent, kit, target, source } = await prepareInput(ctx, exec, "convert", args.input);
			return convertFile(ctx, kit, agent, exec.signal, "convert", args, target, source);
		},
		presentCall: (args) => ({
			card: "generic",
			title: `Convert ${args.input} to ${args.format}`,
			kind: "other",
			locations: [{ path: args.input }]
		})
	})), "tool-document.document_convert");
	ctx.effect(() => tools.register(defineTool({
		name: "document_recalculate",
		description: "重新计算电子表格公式。返回一个临时工作簿，供你用 shell 复制到目标位置。",
		parameters: RECALCULATE_PARAMETERS,
		output: fileOutput("recalculate", RECALCULATION_FORMATS),
		isConcurrencySafe: () => false,
		async execute(args, exec) {
			checkParameterNames("document_recalculate", args, PARAMETER_NAMES);
			inputFamily("recalculate", args.input);
			const { agent, kit, target, source } = await prepareInput(ctx, exec, "recalculate", args.input);
			return convertFile(ctx, kit, agent, exec.signal, "recalculate", args, target, source);
		},
		presentCall: (args) => ({
			card: "generic",
			title: `Recalculate ${args.input}`,
			kind: "other",
			locations: [{ path: args.input }]
		})
	})), "tool-document.document_recalculate");
	ctx.tools.include(tools);
	for (const agent of ctx.agents.list()) restore(agent);
}
/**
* Resolve the calling Agent and the current Office service, then authorize the read before a cache lookup. A missing
* service fails before any filesystem access.
*/
async function prepareInput(ctx, exec, operation, input) {
	const { agent, signal } = exec;
	if (agent === void 0) throw new ToolContextUnavailableError(`无法对 "${input}" 执行 ${operation}：Office 工具只能在 Agent 步骤中运行`);
	const kit = ctx.get("officeKit");
	if (kit === void 0) throw officeFailure(operation, input, new OfficeKitError("unavailable", "文档转换器不可用。"));
	const { target, info } = await readableInput(ctx, input, {
		cwd: await ctx.workingDirectory.ensure(agent, signal),
		signal
	});
	try {
		await authorizeContent(ctx, target, info, signal);
	} catch (error) {
		throw officeFailure(operation, target.displayPath, error);
	}
	return {
		agent,
		kit,
		target,
		source: officeSource(ctx, agent, target, info)
	};
}
/** Resolve an input through the filesystem backend and require a regular file. */
async function readableInput(ctx, path, options) {
	const target = await ctx.fs.resolve(path, options);
	const info = await ctx.fs.stat(target, options.signal);
	if (info === void 0) throw new FsError(`无法读取 "${target.displayPath}"：未找到`, "FS_NOT_FOUND");
	if (info.type !== "file") throw new FsError(`无法读取 "${target.displayPath}"：不是常规文件`, "FS_NOT_REGULAR_FILE");
	return {
		target,
		info
	};
}
/** Refuse a source whose type or version differs from its authorizing stat. */
async function assertUnchanged(ctx, target, info, signal) {
	const current = await ctx.fs.stat(target, signal);
	if (current?.type !== "file" || current.version !== info.version) throw new OfficeKitError("source-changed", "源文件已更改。");
}
/**
* Confirm this call may read the source content before the Office service can answer from its cache, which skips the
* deferred read. Reads one byte, then refuses a source changed since its authorizing stat.
*/
async function authorizeContent(ctx, target, info, signal) {
	await ctx.fs.readByteRange(target, {
		offset: 0,
		length: 1
	}, signal);
	await assertUnchanged(ctx, target, info, signal);
}
/** A deferred bounded read that refuses a source changed since its authorizing stat. */
function officeSource(ctx, agent, target, info) {
	return {
		key: brandString(JSON.stringify([agent.session.id, ctx.fs.processPath(target)])),
		version: info.version,
		...info.size === void 0 ? {} : { bytes: info.size },
		async read(signal, maxBytes) {
			await assertUnchanged(ctx, target, info, signal);
			const bytes = await ctx.fs.readBytes(target, signal, maxBytes).catch((cause) => {
				if (codeOf(cause) !== "FS_TOO_LARGE") throw cause;
				throw new OfficeKitError("input-too-large", "源文件超出预留的字节容量。", { cause });
			});
			await assertUnchanged(ctx, target, info, signal);
			return {
				bytes,
				version: info.version
			};
		}
	};
}
function codeOf(error) {
	return typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
}
/**
* Model-facing failure for a classified Office service error, with the matching `OfficeToolError` code and the
* service error as `cause`; other failures pass through unchanged. An unavailable explicitly requested `poppler`
* renderer points to the other renderer instead of reporting the operation unavailable.
*/
function officeFailure(verb, path, error, renderer) {
	if (!(error instanceof OfficeKitError)) return error;
	const hint = error.code === "unavailable" ? renderer === "poppler" ? " 请省略 renderer，或选择 libreoffice。" : " 请告知用户此操作不可用；若原因可能是暂时的，可稍后重试；不要用系统 soffice、npx 或其他转换器替代。" : error.code === "busy" ? " 请在其他文档操作完成后重试。" : error.code === "output-too-large" && verb === "render" ? " 请选择更少的页、更小的范围或更低的 dpi。" : "";
	return new OfficeToolError(`无法对 "${path}" 执行 ${verb}：${error.message}${hint}`, OFFICE_KIT_FAILURE_CODES[error.code], { cause: error });
}
/**
* Require the calling model route to declare image input. The route is the Session's latest request header
* configuration, falling back to the agent options; a model whose capability is unknown is refused.
*/
async function assertRenderRoute(ctx, agent, signal, displayPath) {
	const llm = ctx.get("llm");
	const header = agent.session.requestHeader()?.config;
	const model = header?.model ?? agent.options.model;
	const provider = header?.provider ?? agent.options.provider;
	if (llm === void 0 || provider === void 0 || model === void 0) throw new ToolContextUnavailableError(`无法渲染 "${displayPath}"：无法解析当前模型路由`);
	const { inputModalities = [] } = await llm.resolveModelInfo(provider, model, signal);
	if (!inputModalities.includes("image")) throw new OfficeToolError(`无法渲染 "${displayPath}"：模型 "${model}" 不接受图像`, "MODEL_DOES_NOT_SUPPORT_IMAGES");
}
async function render(ctx, kit, config, agent, signal, args, target, source) {
	const path = ctx.fs.processPath(target);
	const attachments = ctx.get("attachments");
	if (attachments === void 0) throw new ToolContextUnavailableError(`无法渲染 "${target.displayPath}"：未挂载附件服务`);
	await assertRenderRoute(ctx, agent, signal, target.displayPath);
	const limits = attachments.imageLimits;
	let result;
	try {
		result = await kit.renderImages({
			extension: extensionOf(args.input),
			source,
			...args.pages === void 0 ? {} : { pages: args.pages },
			...args.sheet === void 0 ? {} : { sheet: args.sheet },
			...args.range === void 0 ? {} : { range: args.range },
			...args.dpi === void 0 ? {} : { dpi: args.dpi },
			...args.renderer === void 0 ? {} : { renderer: args.renderer },
			maxImages: Math.min(config.maxImages, limits.maxImagesPerMessage),
			maxPixels: Math.min(config.maxImagePixels, limits.maxImagePixels),
			maxDimension: Math.min(config.maxImageDimension, limits.maxImageDimension),
			maxBytes: Math.min(config.maxImageBytes, limits.maxMessageImageBytes)
		}, signal);
	} catch (error) {
		throw officeFailure("render", target.displayPath, error, args.renderer);
	}
	if (result.images.find((image) => image.png.byteLength > limits.maxImageBytes) !== void 0) throw new OfficeToolError(`无法渲染 "${target.displayPath}"：某张图像超出 ${limits.maxImageBytes} 字节的图像大小限制；请选择更小的范围或更低的 dpi`, "OFFICE_OUTPUT_TOO_LARGE");
	const stem = basename(target.displayPath);
	let refs;
	try {
		refs = await attachments.saveImages(result.images.map((image, index) => ({
			data: image.png,
			mediaType: "image/png",
			name: `${stem}-${index + 1}.png`
		})));
	} catch (error) {
		if (!attachments.isAttachmentError(error)) throw error;
		throw new AttachmentError(`无法渲染 "${target.displayPath}"：${error.message}`, error.code, { cause: error });
	}
	return {
		operation: "render",
		path,
		pageCount: result.pageCount,
		dpi: result.dpi,
		missingFonts: result.missingFonts,
		renderer: result.renderer,
		images: result.images.map((image, index) => {
			const ref = refs[index];
			const { mediaType } = ref;
			if (mediaType === "image/gif") throw new Error(`无法渲染 "${target.displayPath}"：附件服务将渲染出的 PNG 存成了 GIF`);
			return {
				...image.page === void 0 ? {} : { page: image.page },
				...image.sheet === void 0 ? {} : { sheet: image.sheet },
				...image.range === void 0 ? {} : { range: image.range },
				attachmentId: ref.attachmentId,
				mediaType,
				bytes: ref.bytes,
				width: ref.width,
				height: ref.height,
				...ref.originalDimensions === void 0 ? {} : { originalDimensions: { ...ref.originalDimensions } }
			};
		})
	};
}
/**
* Output-store owner for a conversion: the root Session of the caller's subagent tree, so a subagent's output stays
* until the conversation that delegated it ends. Without the `subagents` service every Agent is its own root, and a
* caller whose tree root is already disposed owns its output itself.
*/
function outputOwner(ctx, agent) {
	const subagents = ctx.get("subagents");
	if (subagents === void 0) return agent.session.id;
	try {
		return subagents.rootOf(agent).session.id;
	} catch (error) {
		if (error instanceof SubagentError && error.code === "UNAUTHORIZED") return agent.session.id;
		throw error;
	}
}
async function convertFile(ctx, kit, agent, signal, operation, args, target, source) {
	const { format } = args;
	if (ctx.fs.processPathFromHostPath(kit.outputDirectory) === void 0) throw new OfficeToolError(`无法对 "${target.displayPath}" 执行 ${operation}：工作区位于远程主机时无法使用转换后的文件`, "OFFICE_UNSUPPORTED_REMOTE_WORKSPACE");
	const extension = extensionOf(args.input);
	const stem = basename(target.displayPath).replace(/\.[^.]*$/u, "");
	const output = {
		owner: outputOwner(ctx, agent),
		name: `${stem}.${format}`
	};
	let result;
	try {
		result = operation === "convert" ? await kit.convertTo({
			extension,
			format,
			..."sheet" in args ? { sheet: args.sheet } : {},
			source,
			output
		}, signal) : await kit.recalculate({
			extension,
			format,
			source,
			output
		}, signal);
	} catch (error) {
		throw officeFailure(operation, target.displayPath, error);
	}
	return {
		operation,
		path: ctx.fs.processPath(target),
		file: ctx.fs.processPathFromHostPath(result.path),
		format,
		bytes: result.bytes,
		...result.pageCount === void 0 ? {} : { pageCount: result.pageCount },
		missingFonts: result.missingFonts
	};
}
//#endregion
export { Config, apply, inject, name };
