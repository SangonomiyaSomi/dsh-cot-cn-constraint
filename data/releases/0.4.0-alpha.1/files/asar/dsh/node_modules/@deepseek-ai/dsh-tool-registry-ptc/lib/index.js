import { HostUnavailableError, RUN_CODE_NAME, TOOL_ABORTED, ToolArgsError, ToolContextUnavailableError, assertSupportedJsonSchema, defineTool, parameterSchemaSpecToJsonSchema, projectToolSchema } from "@deepseek-ai/dsh-tools";
import { ToolEntries, ToolExecutionPipeline } from "@deepseek-ai/dsh-tools/pipeline";
import { errorMessage } from "@deepseek-ai/dsh-error";
import { AsyncLocalStorage } from "node:async_hooks";
import { isDeepStrictEqual } from "node:util";
import { symbols } from "@deepseek-ai/cordis";
import { brandString } from "@deepseek-ai/dsh-brand";
import { extractTextContent } from "@deepseek-ai/dsh-llm/message";
import { HarnessError, createUserMessage, resolveImageAttachmentAccess } from "@deepseek-ai/dsh-llm";
import { PtcImage, PtcInspectableValue } from "@deepseek-ai/dsh-ptc-runtime";
import { ESCALATION_SCHEMA_FIELDS, WIDER_MODES, approveEscalation, validateEscalationArgs } from "@deepseek-ai/dsh-sandbox";
import { deepFreeze, snapshotJsonValue } from "@deepseek-ai/dsh-util-values";
import { scopeTarget } from "@deepseek-ai/dsh-scope";
import z from "@deepseek-ai/schemastery";
//#region lib/types/errors.js
/** Program execution failures reported by PTC. @module */
/**
* Host-only abort reason for an exhausted tool-call allowance; the excess call is never dispatched.
* The registry recognizes this class at settlement and reports CODE_RUN_FAILED to the model.
*/
var ToolCallLimitExceededError = class extends Error {
	/**
	* Describe the rejected call and how to correct the program.
	* @param limit - Timeout-derived maximum tool-call attempts for one program.
	* @param callNumber - One-based attempt rejected without invoking the tool.
	* @param callsPerMinute - Attempts granted per minute of program timeout.
	* @param toolName - Program tool name.
	*/
	constructor(limit, callNumber, callsPerMinute, toolName) {
		super(`${toolName} 的调用次数已超过上限 ${limit} 次（在它的超时时间内每分钟允许 ${callsPerMinute} 次）；第 ${callNumber} 次调用未派发。${toolName} 程序可能包含无限循环。请检查循环的终止条件，或把工作拆分成更小的 ${toolName} 调用。`);
		this.name = "ToolCallLimitExceededError";
	}
};
/**
* Thrown by `run_code` when the program run itself failed — a program
* exception, a budget expiry, a runtime-local abort, or substrate death — or
* could not start. Caller cancellation uses the shared `AbortError` /
* `ABORTED` tool outcome. Extends {@link HarnessError} with a code from
* {@link CODE_RUN_ERROR_CODES}; the registry's execution pipeline converts it
* into a structured `isError` result with the failure kind. Captured text and
* images accompany the original diagnostic; outer result replacements remain
* authoritative.
*/
var CodeRunFailedError = class extends HarnessError {
	code;
	constructor(message, code = "CODE_RUN_FAILED", options) {
		super(message, code, options);
		this.name = "CodeRunFailedError";
		this.code = code;
	}
};
/** A host reset is unsupported or failed; cleanup failures require an explicit retry. */
var CodeResetFailedError = class extends HarnessError {
	constructor(message) {
		super(message, "CODE_RESET_FAILED");
		this.name = "CodeResetFailedError";
	}
};
//#endregion
//#region lib/types/ptc-calls.js
/** A committed workspace switch interrupts program preparation or execution. */
var WorkspaceRootChanged = class extends CodeRunFailedError {};
/** Serializes recovery with complete calls, including their nested-tool cleanup. */
var PtcCalls = class {
	calls = /* @__PURE__ */ new Map();
	resets = /* @__PURE__ */ new Map();
	disposed = false;
	/**
	* Observe policy changes for the owning registry.
	* @param ctx - Registry lifecycle and Session events.
	*/
	constructor(ctx) {
		ctx.on("session/event", (session, event) => {
			if (event.type !== "sandbox/mode" && event.type !== "workspace-root/change") return;
			for (const call of this.calls.get(session.id) ?? []) {
				if (call.policy === void 0) continue;
				if (event.type === "sandbox/mode") {
					if (call.policy.mode !== event.data.mode) call.controller.abort(/* @__PURE__ */ new Error("沙箱模式已变更"));
				} else if (call.policy.workspaceRoot !== event.data.cwd) call.workspace.abort(new WorkspaceRootChanged(`工作区根目录已变更为 ${JSON.stringify(event.data.cwd)}，当前程序已停止。`));
			}
		}, { global: true });
		ctx.effect(() => async () => {
			this.disposed = true;
			const calls = [...this.calls.values()].flatMap((calls) => [...calls]);
			for (const call of calls) call.controller.abort(/* @__PURE__ */ new Error("PTC 工具注册表已释放"));
			await Promise.allSettled([...calls.map((call) => call.done), ...[...this.resets.values()].map((reset) => reset.done)]);
		}, "PTC calls");
	}
	/**
	* Await canceled predecessors before resolving authority and admitting a call.
	* @param sessionId - Calling Session.
	* @param signal - Caller cancellation.
	* @param policy - Current standing file policy, if supported, read after preceding cleanup.
	* @param run - Receives the program signal, standing policy, and a tool signal that remains live across a workspace switch.
	* @returns The call result.
	*/
	async run(sessionId, signal, policy, run) {
		for (;;) {
			const reset = this.resets.get(sessionId);
			if (reset !== void 0) {
				try {
					await reset.done;
				} catch (error) {
					throw new CodeRunFailedError(`程序环境不可用：${errorMessage(error)}。请在运行更多代码前让宿主重置它。`);
				}
				continue;
			}
			const pending = [...this.calls.get(sessionId) ?? []].filter((call) => call.signal.aborted);
			if (pending.length === 0) break;
			await Promise.all(pending.map((call) => call.done));
		}
		signal.throwIfAborted();
		if (this.disposed) throw new CodeRunFailedError("PTC 工具注册表已释放", "CODE_RUN_UNAVAILABLE");
		const controller = new AbortController();
		const workspace = new AbortController();
		const done = Promise.withResolvers();
		const toolSignal = AbortSignal.any([signal, controller.signal]);
		const currentSignal = AbortSignal.any([toolSignal, workspace.signal]);
		const call = {
			policy: policy(),
			controller,
			workspace,
			signal: currentSignal,
			done: done.promise
		};
		let calls = this.calls.get(sessionId);
		if (calls === void 0) this.calls.set(sessionId, calls = /* @__PURE__ */ new Set());
		calls.add(call);
		try {
			return await run(currentSignal, call.policy, toolSignal);
		} finally {
			calls.delete(call);
			if (calls.size === 0) this.calls.delete(sessionId);
			done.resolve(void 0);
		}
	}
	/**
	* Check whether a Session currently has an admitted or running call.
	* @param sessionId - Session to inspect.
	* @returns `true` when at least one call for `sessionId` is active.
	*/
	isActive(sessionId) {
		return (this.calls.get(sessionId)?.size ?? 0) > 0;
	}
	/**
	* Cancel calls and release their environment independently of program cooperation.
	* A failed release blocks new calls until a later reset succeeds.
	* @param sessionId - Calling Session.
	* @param release - Host operation that terminates and cleans the owned environment.
	* @returns Completion after release and all canceled calls settle; concurrent resets share it.
	*/
	reset(sessionId, release) {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("PTC 工具注册表已释放"));
		const previous = this.resets.get(sessionId);
		if (previous !== void 0 && !previous.settled) return previous.done;
		const done = Promise.withResolvers();
		const reset = {
			done: done.promise,
			settled: false
		};
		this.resets.set(sessionId, reset);
		const calls = [...this.calls.get(sessionId) ?? []];
		for (const call of calls) call.controller.abort(/* @__PURE__ */ new Error("PTC 环境已重置"));
		Promise.allSettled([Promise.resolve().then(release), ...calls.map((call) => call.done)]).then((results) => {
			const failure = results.find((result) => result.status === "rejected");
			if (failure !== void 0) throw failure.reason;
		}).then(() => {
			reset.settled = true;
			this.resets.delete(sessionId);
			done.resolve(void 0);
		}, (error) => {
			reset.settled = true;
			done.reject(error);
		});
		return reset.done;
	}
};
//#endregion
//#region lib/types/program-images.js
/**
* Program images for tool values that reference their result images through
* `{ type: 'image', attachment }` entries, such as admitted MCP image blocks.
* @module
*/
/**
* Replace each image entry whose attachment is one of the finalized result images.
* Entries naming another attachment, such as an image a policy removed, stay JSON.
* @param value - Canonical tool value; it is not modified.
* @param images - Image blocks of the finalized result content.
* @param image - Creates the program value for one finalized reference, or returns undefined when the program cannot read it.
* @returns The substituted value, or undefined unless every finalized image was substituted.
*/
function substituteProgramImages(value, images, image) {
	const refs = new Map(images.map((block) => [String(block.attachment.attachmentId), block.attachment]));
	const substituted = /* @__PURE__ */ new Set();
	const unreadable = /* @__PURE__ */ new Set();
	const result = mapImageEntries(value, (attachmentId) => {
		const ref = refs.get(attachmentId);
		if (ref === void 0) return void 0;
		const programImage = image(ref);
		if (programImage === void 0) unreadable.add(attachmentId);
		else substituted.add(attachmentId);
		return programImage;
	});
	return unreadable.size === 0 && substituted.size === refs.size ? result : void 0;
}
function mapImageEntries(value, replace) {
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) {
		const items = value.map((item) => mapImageEntries(item, replace));
		return items.some((item, index) => item !== value[index]) ? items : value;
	}
	const attachment = value.attachment;
	if (value.type === "image" && attachment !== null && typeof attachment === "object" && !Array.isArray(attachment) && typeof attachment.attachmentId === "string") {
		const replaced = replace(attachment.attachmentId);
		if (replaced !== void 0) return replaced;
	}
	const entries = Object.entries(value);
	const mapped = entries.map(([key, item]) => [key, mapImageEntries(item, replace)]);
	return mapped.some(([, item], index) => item !== entries[index]?.[1]) ? Object.fromEntries(mapped) : value;
}
//#endregion
//#region lib/types/ts-types.js
/**
* PTC mode codegen: the pure projection from registered tool schemas to the TypeScript SDK
* text the model programs against (the `tools:sdk` prompt section). Sibling of
* `json-schema.ts` — `projectToolSchema()` (native function calling) and this module (the generated
* `tools.<name>` SDK API) are two projections of the same definitions.
* @module @deepseek-ai/dsh-tool-registry-ptc/src/ts-types
*/
/** Property names that are valid bare TS identifiers; anything else is quoted. */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** Render an object key: bare when it is a valid identifier, quoted otherwise (every name stays reachable, no aliasing). */
function renderKey(name) {
	return IDENTIFIER.test(name) ? name : JSON.stringify(name);
}
/** One `indent`-deep line prefix (two spaces per level). */
function pad(indent) {
	return "  ".repeat(indent);
}
/** Collapse whitespace runs into single spaces and trim outer whitespace. */
function collapseProse(text) {
	return text.replace(/\s+/g, " ").trim();
}
/** A one-line JSDoc block for a schema `description`, or no lines when there is none. */
function docLines(description, indent) {
	if (typeof description !== "string" || description.length === 0) return [];
	const collapsed = collapseProse(description);
	return [`${pad(indent)}/** ${collapsed.replaceAll("*/", String.raw`*\/`)} */`];
}
/** Render one scalar already validated by the unified schema boundary. */
function renderScalar(value) {
	return JSON.stringify(value);
}
/** Render a validated scalar `const`/`enum`, falling back to the broad type. */
function renderConstrainedScalar(node, type) {
	const broad = type === "integer" ? "number" : type;
	if (Object.hasOwn(node, "const")) return renderScalar(node.const);
	if (Object.hasOwn(node, "enum")) return node.enum.map(renderScalar).join(" | ");
	return broad;
}
/** Build one document from captured parts while retaining the legacy array-parenthesization test. */
function typeDocumentFrom(parts) {
	return {
		parts,
		containsUnionOrIntersection: parts.some((part) => typeof part === "string" ? part.includes("|") || part.includes("&") : part.containsUnionOrIntersection)
	};
}
/** Build a small document without an intermediate array at each call site. */
function typeDocument(...parts) {
	return typeDocumentFrom(parts);
}
/** Flatten a nested document with an explicit work stack. */
function flattenTypeDocument(document) {
	const chunks = [];
	const tasks = [document];
	for (let task = tasks.pop(); task !== void 0; task = tasks.pop()) {
		if (typeof task === "string") {
			chunks.push(task);
			continue;
		}
		for (let index = task.parts.length - 1; index >= 0; index--) {
			const part = task.parts[index];
			/* v8 ignore next -- the loop is bounded by the captured part count. */
			if (part !== void 0) tasks.push(part);
		}
	}
	return chunks.join("");
}
/** Initialize one schema-render frame with empty aggregation state. */
function schemaRenderFrame(node, indent) {
	return {
		node,
		indent,
		phase: "start",
		children: [],
		childIndex: 0,
		childDocuments: [],
		entries: []
	};
}
/** Render an already asserted schema to a composable document. */
function renderSupportedSchema(schema, indent) {
	const frames = [schemaRenderFrame(schema, indent)];
	let rootDocument;
	const finish = (document) => {
		frames.pop();
		const parent = frames.at(-1);
		if (parent === void 0) rootDocument = document;
		else parent.childDocuments.push(document);
	};
	while (frames.length > 0) {
		const frame = frames.at(-1);
		/* v8 ignore next -- the loop condition guarantees a current frame. */
		if (frame === void 0) break;
		if (frame.phase === "children") {
			if (frame.childIndex < frame.children.length) {
				const child = frame.children[frame.childIndex];
				/* v8 ignore next -- childIndex is bounded by children.length. */
				if (child === void 0) throw new Error("缺少用于渲染 schema 的子节点");
				frame.childIndex++;
				frames.push(schemaRenderFrame(child.node, child.indent));
				continue;
			}
			if (frame.kind === "oneOf") {
				const parts = [];
				for (let index = 0; index < frame.childDocuments.length; index++) {
					if (index > 0) parts.push(" | ");
					const child = frame.childDocuments[index];
					/* v8 ignore next -- child documents correspond one-to-one with children. */
					if (child !== void 0) parts.push(child);
				}
				finish(typeDocumentFrom(parts));
				continue;
			}
			if (frame.kind === "array") {
				const child = frame.childDocuments[0];
				/* v8 ignore next -- array frames always schedule exactly one child. */
				if (child === void 0) throw new Error("缺少数组元素类型");
				finish(child.containsUnionOrIntersection ? typeDocument("(", child, ")[]") : typeDocument(child, "[]"));
				continue;
			}
			const required = new Set(frame.node.required);
			const parts = ["{"];
			for (let index = 0; index < frame.entries.length; index++) {
				const entry = frame.entries[index];
				const child = frame.childDocuments[index];
				/* v8 ignore next -- object entries and child documents have the same length. */
				if (entry === void 0 || child === void 0) throw new Error("缺少对象属性类型");
				const [name, prop] = entry;
				for (const line of docLines(prop.description, frame.indent + 1)) parts.push("\n", line);
				parts.push("\n", `${pad(frame.indent + 1)}${renderKey(name)}${required.has(name) ? "" : "?"}: `, child, ";");
			}
			parts.push("\n", `${pad(frame.indent)}}`);
			finish(typeDocumentFrom(parts));
			continue;
		}
		const node = frame.node;
		if (node.oneOf !== void 0) {
			frame.kind = "oneOf";
			frame.children = Array.from(node.oneOf, (child) => ({
				node: child,
				indent: frame.indent
			}));
			frame.childIndex = 0;
			frame.childDocuments = [];
			frame.phase = "children";
			continue;
		}
		if (node.type === void 0) {
			finish(typeDocument("JsonValue"));
			continue;
		}
		switch (node.type) {
			case "string":
			case "number":
			case "integer":
			case "boolean":
			case "null":
				finish(typeDocument(renderConstrainedScalar(node, node.type)));
				break;
			case "array":
				if (node.items === void 0) finish(typeDocument("JsonValue[]"));
				else {
					frame.kind = "array";
					frame.children = [{
						node: node.items,
						indent: frame.indent
					}];
					frame.childIndex = 0;
					frame.childDocuments = [];
					frame.phase = "children";
				}
				break;
			case "object": {
				const open = node.additionalProperties !== false;
				const entries = Object.entries(node.properties ?? {});
				if (entries.length === 0) finish(typeDocument(open ? "Record<string, JsonValue>" : "Record<string, never>"));
				else {
					frame.kind = "object";
					frame.entries = entries;
					frame.children = entries.map(([, child]) => ({
						node: child,
						indent: frame.indent + 1
					}));
					frame.childIndex = 0;
					frame.childDocuments = [];
					frame.phase = "children";
				}
				break;
			}
			/* v8 ignore next -- assertSupportedJsonSchema narrowed this closed type union. */
			default: finish(typeDocument("unknown"));
		}
	}
	/* v8 ignore next -- every root frame produces one document. */
	return rootDocument ?? typeDocument("unknown");
}
/**
* Map one enforced JSON-Schema node to a TypeScript type literal. Supports
* every unified schema construct and returns `unknown` for malformed or
* unsupported inputs without throwing.
* @param schema - the JSON-Schema node (any shape; hostile inputs degrade).
* @param indent - the indentation level for nested object members.
* @returns the TS type text (multi-line for objects with properties).
*/
function jsonSchemaToTs(schema, indent = 0) {
	try {
		assertSupportedJsonSchema(schema);
		return flattenTypeDocument(renderSupportedSchema(schema, indent));
	} catch {
		return "unknown";
	}
}
/** Render the argument and call instructions for the selected execution syntax. */
function renderSdkInstructions(programFormat) {
	return `## 为 run_code 编写代码

\`run_code\` 接受两个必需参数：\`code\`，${programFormat === "function-body" ? "一个异步 TypeScript 函数的函数体（仅支持可擦除语法——不能使用 `enum` 或命名空间；类型注解仅供参考，代码会以去除类型后的形式运行）" : "要执行的程序"}，以及 \`description\`，对程序所做事情的简短摘要。下面的声明是该程序的 SDK 绑定。声明并不会使其名称成为可直接调用的工具；只有作为独立工具 schema 提供的名称才能被直接调用。`;
}
/** Render tool execution and output instructions for the selected execution syntax. */
function renderSdkProgramInstructions() {
	return `在程序内部：

- 以 \`await tools.name(args)\` 调用工具——对于特殊名称可使用带引号的访问方式：\`tools["my-tool"](args)\`。每次调用都会解析为其声明的值，该值可能是 Image。工具参数必须是可无损序列化为 JSON 的值。
- 失败的工具调用会以 \`ToolCallError\` 拒绝，其 \`toolName\` 标识失败的工具，其 \`message\` 是面向人类可读的信息——使用 \`try/catch\` 处理并继续。
- 独立的只读调用可以在 \`Promise.all\` 下重叠执行（安全调用会并发运行；变更型调用会按提交顺序单独运行）。使用 \`await\` 串联有依赖关系的工作。
- 使用 \`inspect(...values)\` 显示选定的值和图像；其他所有中间结果都不会进入对话，因此只提取你需要的内容。
- 直接检查工具结果会显示该工具调用返回的文本；例如，\`inspect(await tools.read({ file_path: 'README.md' }))\` 会打印带行号的内容。

仅限程序的 SDK 绑定：`;
}
/** Whether one string schema accepts the literal used by the bash example. */
function acceptsExampleString(schema, value) {
	return schema?.type === "string" && (schema.const === void 0 || schema.const === value) && (schema.enum === void 0 || schema.enum.includes(value));
}
/** Render the bash example only when its literal arguments satisfy the current parameter schema. */
function renderBashExample(schemas) {
	const bash = schemas.find((schema) => schema.name === "bash");
	if (bash === void 0) return "";
	const parameters = bash.parameters;
	if (parameters.type !== "object") return "";
	const required = parameters.required ?? [];
	if (required.some((name) => name !== "command" && name !== "description")) return "";
	if (!acceptsExampleString(parameters.properties?.command, "pwd")) return "";
	const needsDescription = required.includes("description");
	if (needsDescription && !acceptsExampleString(parameters.properties?.description, "Show current directory")) return "";
	return ` 当没有单独的 \`bash\` schema 提供时，在 \`run_code\` 内调用声明的 \`bash\` 绑定：\n\n\`run_code({ code: "${`inspect(await tools.bash({ ${needsDescription ? "description: '显示当前目录', " : ""}command: 'pwd' }))`}", description: "显示当前目录" })\``;
}
/**
* Strip per-call sandbox escalation parameters from an inner PTC tool's object schema
* when both `sandbox_permissions` and `justification` match the canonical
* `@deepseek-ai/dsh-sandbox` escalation fields, leaving unrelated tool parameters untouched.
* @param parameters - Projected tool parameter schema.
* @returns Schema copy without the canonical `sandbox_permissions` and `justification` properties.
*/
function omitSandboxParameters(parameters) {
	const raw = parameters;
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return parameters;
	const properties = parameters.properties;
	if (parameters.type !== "object" || typeof properties !== "object" || properties === null || Array.isArray(properties)) return parameters;
	const propRecord = properties;
	if (!Object.values(ESCALATION_SCHEMA_FIELDS).some((expected) => isDeepStrictEqual(propRecord.sandbox_permissions, expected.sandbox_permissions) && isDeepStrictEqual(propRecord.justification, expected.justification))) return parameters;
	const nextProperties = { ...propRecord };
	delete nextProperties.sandbox_permissions;
	delete nextProperties.justification;
	const nextRequired = Array.isArray(parameters.required) ? parameters.required.filter((name) => name !== "sandbox_permissions" && name !== "justification") : void 0;
	const next = {
		...parameters,
		properties: nextProperties
	};
	if (nextRequired !== void 0 && nextRequired.length > 0) next.required = nextRequired;
	else delete next.required;
	return next;
}
/**
* Project one tool definition for PTC SDK rendering or runtime binding dispatch,
* omitting canonical per-call escalation parameters when the PTC runtime confines execution.
* @param definition - Registered tool definition.
* @param detach - Whether to deep-clone projected parameter schemas for runtime dispatch.
* @param confine - Whether the active PTC runtime supports sandbox confinement.
* @returns Projected schema with canonical escalation fields removed when confined.
*/
function projectBindingSchema(definition, detach, confine) {
	const schema = projectToolSchema(definition, detach);
	if (!confine) return schema;
	return {
		...schema,
		parameters: omitSandboxParameters(schema.parameters)
	};
}
/**
* Render the full `tools:sdk` prompt section: the fixed usage instructions,
* shared runtime declarations, and one per-tool section with its description
* and `tools.<name>` signature.
* Deterministic — tools are emitted in lexicographic name order, so an
* unchanged tool set produces byte-identical text across assemblies. The sort
* is not a total order on byte-equal names, so two schemas sharing a name
* would render in argument order; the caller's visible-capability map is keyed
* by name, so the input never carries a duplicate.
* @param schemas - the tool schemas to declare (the caller excludes
*   `run_code` itself).
* @param programFormat - Runtime syntax selecting function-body, REPL, or Script instructions and examples.
* @returns the complete section text.
*/
function renderToolsSdk(schemas, programFormat = "function-body") {
	const sorted = [...schemas].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
	const preamble = [
		"type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }",
		"declare class Image { private constructor(); readonly attachmentId: string; readonly path: string; readonly width: number; readonly height: number; }",
		"declare function inspect(...values: unknown[]): void;",
		[
			"declare class ToolCallError extends Error {",
			"  readonly name: \"ToolCallError\";",
			"  readonly toolName: string;",
			"}"
		].join("\n")
	].join("\n\n");
	const toolSections = sorted.map((schema) => {
		const signature = `\`\`\`ts\n${IDENTIFIER.test(schema.name) ? `tools.${schema.name}` : `tools[${JSON.stringify(schema.name)}]`}: (args: ${jsonSchemaToTs(schema.parameters, 0)}) => Promise<${schema.name === "read_image" ? "Image" : `${schema.name === "cua" ? "Image | " : ""}${jsonSchemaToTs(schema.output, 0)}`}>\n\`\`\``;
		const heading = `可用的 \`run_code\` 工具 \`${collapseProse(schema.name).replaceAll("`", "\\`")}\`：`;
		const description = collapseProse(schema.description).replace(/^(?:#|```)/, "\\$&");
		return description.length > 0 ? `${heading}\n\n${description}\n${signature}` : `${heading}\n${signature}`;
	});
	const instructions = renderSdkInstructions(programFormat);
	const programInstructions = renderSdkProgramInstructions();
	const blocks = [`\`\`\`ts\n${preamble}\n\`\`\``, ...toolSections];
	return `${instructions}${renderBashExample(sorted)}\n\n${programInstructions}\n\n${blocks.join("\n\n")}`;
}
//#endregion
//#region lib/types/ptc.js
/**
* Shared program transport. Programs call their admitted tools through nested
* executions scheduled under the native concurrency contract; each sub-dispatch
* is logged for reconstruction, while only the outer curated result enters model
* history.
* @module
*/
/** Keep tool-call rules here; the runtime owns evaluation syntax and state retention. */
function runCodeFlavor(language, outputInstruction, execution = {
	programDescription: "要执行的程序",
	codeDescription: `要执行的 ${language} 程序，请遵循本工具的执行说明。`
}) {
	return {
		description: `针对可用工具执行一个 ${language} 程序。需要两个必需参数：\`code\`（${execution.programDescription}），以及 \`description\`，对该程序所做事情的简短摘要。请按照系统提示中的声明，以 \`await tools.name(args)\` 的方式调用工具。` + outputInstruction,
		codeDescription: execution.codeDescription
	};
}
const TYPESCRIPT_OUTPUT_INSTRUCTION = "使用 inspect(...values) 显示选定的文本和图像。";
const TYPESCRIPT_FLAVOR = runCodeFlavor("TypeScript", TYPESCRIPT_OUTPUT_INSTRUCTION);
const TYPESCRIPT_FUNCTION_FLAVOR = runCodeFlavor("TypeScript", TYPESCRIPT_OUTPUT_INSTRUCTION, {
	programDescription: "异步函数的函数体（仅可擦除语法；顶层 `await` 和 `return` 可用）",
	codeDescription: "程序：异步 TypeScript 函数的函数体。"
});
/**
* Read the active runtime, rejecting missing providers and unsupported languages.
* @param ctx - registry context containing the runtime provider.
* @returns the mounted TypeScript provider.
* @throws ToolContextUnavailableError if the provider is missing or uses another language.
*/
function requirePtcRuntime(ctx) {
	const runtime = ctx.get("ptcRuntime");
	if (runtime === void 0) throw new ToolContextUnavailableError("此程序需要 PTC 运行时。请在主机上为 ctx.ptcRuntime 挂载 TypeScript 提供方。");
	return requireRuntimeLanguage(runtime);
}
/**
* Reject providers whose source language the registry cannot present.
* @param runtime - Mounted or explicitly supplied provider.
* @returns The supported provider.
* @throws ToolContextUnavailableError for a language other than TypeScript.
*/
function requireRuntimeLanguage(runtime) {
	if (runtime.language !== "typescript") throw new ToolContextUnavailableError(`dsh-tools: 不支持的 PTC 运行时语言 ${JSON.stringify(runtime.language)}；请使用 TypeScript 提供方（language: "typescript"）`);
	return runtime;
}
/** The shared UI-label description for the static spec and program-format-aware parameters getter. */
const RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION = "用主动语态清晰、简洁地描述该程序的作用，5-10 个词（显示在 UI 中）。示例：\"Count TODO markers across packages\"；\"Read failing test and its fixture\"；\"Rename config key in every cordis.yml\"。";
const RUN_CODE_CONTROLS = {
	timeoutMs: {
		type: "number",
		description: "以毫秒为单位的正数耗时预算，不超过部署上限。"
	},
	...ESCALATION_SCHEMA_FIELDS.program
};
function controlParameters(runtime) {
	return {
		...runtime.timeout === void 0 ? {} : { timeoutMs: {
			...RUN_CODE_CONTROLS.timeoutMs,
			description: `以毫秒为单位的正数耗时预算，包括嵌套工具调用和审批等待时间。默认 ${runtime.timeout.defaultMs}；上限为 ${runtime.timeout.maxMs}。设为 0 不会禁用超时。`
		} },
		...runtime.sandboxMode === void 0 ? {} : {
			sandbox_permissions: RUN_CODE_CONTROLS.sandbox_permissions,
			justification: RUN_CODE_CONTROLS.justification
		}
	};
}
function escalationGuidance(mode) {
	return mode === void 0 ? "" : " 沙箱提权仅批准本次完整程序及其嵌套工具调用执行一次。只有在出现拒绝证据后才请求更宽访问权限。先前的操作效果可能已经完成：在显式重试前请先检查它们。程序绝不会自动重放。";
}
function remoteDenialGuidance() {
	return " 远程主机提权仅批准该主机上绑定的工具；此程序仍保持本地当前生效的沙箱模式，因此再次对 run_code 提权不会扩大本地访问权限。请改用绑定的远程工具，或请用户切换会话权限模式。先前的操作效果可能已经完成：在显式重试前请先检查它们。程序绝不会自动重放。";
}
function denialGuidanceFor(host, mode) {
	if (host === void 0) return escalationGuidance(mode);
	return remoteDenialGuidance();
}
/** Match schema text to the runtime program syntax. */
function resolveFlavor(runtime) {
	return runtime.programFormat === "function-body" ? TYPESCRIPT_FUNCTION_FLAVOR : TYPESCRIPT_FLAVOR;
}
/**
* Snapshot one binding call's argument as lossless JSON, then snapshot that
* detached value again so dispatch and logging stay independent without
* reintroducing structured-clone's platform-specific nesting limit.
*/
function jsonNormalizeArgs(value) {
	let snapshot;
	try {
		snapshot = snapshotJsonValue(value);
	} catch (error) {
		throw new Error(`工具参数必须是可无损转换的 JSON：${error instanceof Error ? error.message : String(error)}`);
	}
	if (snapshot === void 0) throw new Error("工具参数必须是可无损转换的 JSON（调用工具时使用参数对象，例如 `{}`）");
	const logged = snapshotJsonValue(snapshot);
	/* v8 ignore next -- snapshot is already a detached lossless JSON value. */
	if (logged === void 0) throw new Error("工具参数无法分离以进行持久化日志记录");
	return {
		dispatched: snapshot,
		logged
	};
}
/** Whether a rejection is the caller's cancellation rather than a failure of its own. */
function isCancellation(error, signal) {
	return signal.aborted && (error === signal.reason || error instanceof Error && error.name === "AbortError");
}
function isRunCodeOutput(value) {
	/* v8 ignore next -- ToolExecutionPipeline validates result.value against output.schema before projectContent runs. */
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
	return Array.isArray(value.logs);
}
/** Render captured text, selected images, and the applied file policy in emission order. */
function renderRunOutput(value, guidance, output = value.logs.map((text) => ({
	type: "text",
	text
})), toolName, ephemeralNotice) {
	const content = [];
	const appendText = (text) => {
		if (text.length > 0) content.push({
			type: "text",
			text
		});
	};
	const remaining = [];
	for (const block of output) if (block.type === "text") remaining.push(block.text);
	else {
		appendText(remaining.join(""));
		remaining.length = 0;
		content.push(block);
	}
	appendText(remaining.join(""));
	const details = [];
	if (ephemeralNotice !== void 0) details.push(ephemeralNotice);
	if (value.outputTruncated) details.push("程序已完成。输出已被截断；请读取当前状态以获取缺失信息，不要重复已完成的动作。");
	if (value.sandbox?.enforcement === "partial") details.push("此主机上的文件沙箱强制执行不完整。");
	if (value.sandbox?.denied) details.push(`${value.sandbox.mode} 文件沙箱拒绝了一项操作。${guidance}`);
	appendText(details.filter((text) => text.length > 0).join("\n"));
	return content.length > 0 ? content : [{
		type: "text",
		text: `（${toolName} 已完成，无输出）`
	}];
}
/** Unowned programs do not require Session directory state. */
async function resolveWorkingDirectory(ctx, exec) {
	if (exec.agent === void 0) return void 0;
	const directories = ctx.get("workingDirectory");
	if (directories === void 0) throw new ToolContextUnavailableError("dsh-tools: 带 Agent 的 run_code 需要 workingDirectory");
	return directories.ensure(exec.agent, exec.signal);
}
const retainedPrograms = Symbol("PTC retained programs");
const activePtcRuntimes = Symbol("PTC active retained runtimes");
function retainedProgram(agent, name, initiallyPending) {
	let programs = agent[retainedPrograms];
	if (programs === void 0) {
		programs = /* @__PURE__ */ new Map();
		agent[retainedPrograms] = programs;
	}
	const existing = programs.get(name);
	if (existing !== void 0) return existing;
	const state = {
		runtimes: /* @__PURE__ */ new WeakSet(),
		pending: initiallyPending
	};
	programs.set(name, state);
	agent.ctx.on("ptc-runtime/state-lost", ({ runtime, owner }) => {
		if (owner === agent && state.runtimes.has(runtime)) state.pending = true;
	});
	agent.ctx.on("session/event", (session, event) => {
		if (session !== agent.session || event.type !== "user/message" || event.data.id !== state.proposed) return;
		state.pending = false;
		delete state.proposed;
	});
	return state;
}
/**
* Recovery instructions shared by startup, host reset, and runtime invalidation.
* @param agent - Agent whose environment is empty.
* @param name - Model-facing program entry.
* @returns A model-visible message for the owning Agent.
*/
function stateResetMessage(agent, name) {
	return createUserMessage({
		content: [{
			type: "text",
			text: `<system-reminder>\n${`此会话已获得全新的持久化 PTC 环境，对应 \`${name}\`。使用变量和对象句柄前请重新创建它们。重复工作前请检查文件和已完成的外部操作。` + (agent.session.header.isSeeded ? " 父会话有它自己的环境。" : "")}\n</system-reminder>`
		}],
		source: { kind: "ptc-mode" }
	});
}
/**
* Resolve the sandbox policy for a runtime or nested-call token check.
* @param ctx - registry context supplying `sandboxPolicy`.
* @param exec - current tool execution context.
* @param includeParent - when `true`, forwards `exec.parent.token` so nested entries inherit enclosing escalations;
* when `false`, resolves the Session's standing policy.
* @returns resolved sandbox execution policy.
*/
function resolveSandboxPolicy(ctx, exec, includeParent) {
	const policy = ctx.get("sandboxPolicy");
	if (policy === void 0) throw new ToolContextUnavailableError("dsh-tools: 受限 PTC 运行时需要 sandboxPolicy");
	const request = {};
	if (exec.agent !== void 0) request.session = exec.agent.session;
	if (includeParent && exec.parent !== void 0) request.parent = exec.parent.token;
	return policy.resolve(request);
}
/**
* Build a program transport using the shared nested-call scheduler.
* @param ctx - registry context owning policy listeners and active program cleanup.
* @param executor - shared invocation pipeline for nested calls.
* @param config - validated timeout-based tool-call allowance and concurrency limits.
* @param calls - Registry-owned cancellation and reset coordination.
* @param entry - Entry name, description, runtime, and program bindings.
* @returns the transport definition with runtime-dependent schema text.
*/
function createRunCodeTransport(ctx, executor, config, calls, entry) {
	const { maxSubCallsPerMinute, maxParallelSubCalls: maxParallel } = config;
	const toolName = entry.name;
	const getRuntime = entry.runtime;
	const tools = ctx.tools;
	const logger = ctx.logger;
	const dispatchScope = new AsyncLocalStorage();
	/** A failed log-content listener preserves the settled content and cannot fail the dispatch. */
	async function shapeDispatchLog(dispatch) {
		try {
			return await ctx.waterfall(scopeTarget(tools, dispatch.agent), "tools/ptc-dispatch-log", dispatch, () => Promise.resolve(dispatch.content));
		} catch (error) {
			logger.warn(`tools: ptc-dispatch-log listener failed for ${dispatch.name}: ${errorMessage(error)}; logging the original settled content`);
			return dispatch.content;
		}
	}
	const inspections = /* @__PURE__ */ new WeakMap();
	const readableImage = (ref) => {
		const attachments = ctx.get("attachments");
		const fs = ctx.get("fs");
		const access = attachments === void 0 || fs === void 0 ? void 0 : resolveImageAttachmentAccess(attachments, (path) => fs.processPathFromHostPath(path), ref);
		return access === void 0 ? void 0 : new PtcImage(access.readonlyPath, ref);
	};
	const programImage = (ref) => {
		const image = readableImage(ref);
		if (image === void 0) throw new Error("图像存储必须在程序文件系统中暴露可读路径");
		return image;
	};
	ctx.on("agent/pre-step", async ({ agent }, next) => {
		const decision = await next();
		if (decision.kind !== "enter") return decision;
		const state = agent[retainedPrograms]?.get(toolName);
		await state?.releasing;
		if (!(state?.pending ?? agent.session.firstLiveSeq > 0) || !entry.visible(agent) || !getRuntime().retainsState) return decision;
		const message = stateResetMessage(agent, toolName);
		retainedProgram(agent, toolName, true).proposed = message.id;
		return {
			...decision,
			messages: [...decision.messages, message]
		};
	});
	const definition = defineTool({
		name: toolName,
		...entry.host === void 0 ? {} : { host: entry.host },
		description: TYPESCRIPT_FLAVOR.description,
		parameters: {
			code: {
				type: "string",
				required: true,
				description: TYPESCRIPT_FLAVOR.codeDescription
			},
			description: {
				type: "string",
				required: true,
				description: RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION
			},
			...RUN_CODE_CONTROLS
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					logs: {
						type: "array",
						required: true,
						items: { type: "string" }
					},
					outputTruncated: { type: "boolean" },
					sandbox: {
						type: "object",
						additionalProperties: false,
						properties: {
							mode: {
								type: "string",
								required: true,
								enum: [
									"read-only",
									"workspace-write",
									"danger-full-access"
								]
							},
							denied: {
								type: "boolean",
								required: true
							},
							enforcement: {
								type: "string",
								enum: ["full", "partial"]
							}
						}
					}
				}
			},
			render: (_args, value) => renderRunOutput(value, "", void 0, toolName)
		},
		async execute(args, exec) {
			if (args.description.trim().length === 0) throw new ToolArgsError(["无效的 description：应为非空字符串"]);
			const runtime = getRuntime();
			const run = async (callSignal, standingPolicy, toolSignal) => {
				if (runtime.sandboxMode === void 0 && (args.sandbox_permissions !== void 0 || args.justification !== void 0)) throw new ToolArgsError(["此 PTC 运行时不支持 sandbox_permissions 和 justification"]);
				validateEscalationArgs(args.sandbox_permissions, args.justification);
				if (args.timeoutMs !== void 0 && runtime.timeout === void 0) throw new ToolArgsError(["此 PTC 运行时不支持 timeoutMs"]);
				if (args.timeoutMs !== void 0 && (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0)) throw new ToolArgsError(["无效的 timeoutMs：应为正有限数值"]);
				let callPolicy = standingPolicy === void 0 ? void 0 : resolveSandboxPolicy(ctx, exec, true);
				if (args.sandbox_permissions !== void 0 && args.justification !== void 0) {
					const confined = callPolicy;
					const request = {
						requestedMode: args.sandbox_permissions,
						justification: args.justification,
						effectiveMode: confined.mode,
						subject: "program"
					};
					const needsApproval = WIDER_MODES[confined.mode]?.includes(args.sandbox_permissions) === true;
					const canRequestApproval = ctx.get("approval") !== void 0 && exec.agent !== void 0;
					if (exec.host !== void 0 && needsApproval && canRequestApproval) request.host = await resolveEscalationHost(ctx, exec.host, callSignal);
					const approvedMode = await approveEscalation(request, {
						approver: ctx.get("approval"),
						agent: exec.agent,
						callId: exec.callId,
						toolName,
						signal: callSignal
					});
					callPolicy = {
						...confined,
						mode: approvedMode
					};
				}
				const cwd = await resolveWorkingDirectory(ctx, {
					...exec,
					signal: callSignal
				});
				callSignal.throwIfAborted();
				const runController = new AbortController();
				let workspaceSwitch;
				const onOuterAbort = () => {
					if (callSignal.reason instanceof WorkspaceRootChanged) workspaceSwitch = dispatchScope.getStore();
					runController.abort(callSignal.reason);
				};
				callSignal.addEventListener("abort", onOuterAbort, { once: true });
				let toolCallAttempts = 0;
				let maxSubCalls;
				const pendingQueue = [];
				const inFlight = /* @__PURE__ */ new Set();
				/** Tracked settle-event side work (log-content listener + append), drained at run settlement. */
				const logWork = /* @__PURE__ */ new Set();
				const commitQueue = [];
				let exclusiveActive = false;
				let driving = false;
				let driverRun = Promise.resolve();
				let wake;
				const wakeup = () => {
					const release = wake;
					wake = void 0;
					release?.();
				};
				/**
				* The single ordered lane. Each pass commits the head-of-line settled
				* dispatch (ordered post-execute), then starts the next queued entry if
				* its slot is free (ordered pre-execute), and otherwise sleeps until a
				* body settles or a new submission arrives. One run reaching the
				* empty-queues/empty-pool state is quiescence.
				*/
				const drive = () => {
					if (driving) return driverRun;
					driving = true;
					driverRun = (async () => {
						try {
							for (;;) {
								const signal = new Promise((resolve) => {
									wake = resolve;
								});
								const commitHead = commitQueue[0];
								if (commitHead !== void 0 && commitHead.settled) {
									commitQueue.shift();
									await commitHead.commit();
									if (commitHead.mode === "exclusive") exclusiveActive = false;
									continue;
								}
								const head = pendingQueue[0];
								if (head !== void 0) {
									if (runController.signal.aborted) {
										pendingQueue.shift();
										head.abandon();
										continue;
									}
									const mode = head.classify();
									if (!exclusiveActive && (mode === "exclusive" ? inFlight.size === 0 : inFlight.size < maxParallel)) {
										if (mode === "exclusive") exclusiveActive = true;
										head.mode = mode;
										pendingQueue.shift();
										commitQueue.push(head);
										await head.start();
										const flight = head.flight.finally(() => {
											inFlight.delete(flight);
											wakeup();
										});
										inFlight.add(flight);
										continue;
									}
								}
								if (pendingQueue.length === 0 && commitQueue.length === 0 && inFlight.size === 0) return;
								await signal;
							}
						} finally {
							driving = false;
							wake = void 0;
						}
					})();
					return driverRun;
				};
				/** Every dispatch settled AND committed; nothing can start (the run is aborted at call time). */
				const drainDispatches = async () => {
					await drive();
					while (logWork.size > 0) await Promise.allSettled([...logWork]);
				};
				const runOver = () => runController.signal.aborted;
				const runBinding = (schema) => async (rawArgs) => {
					const { name } = schema;
					const usesProgramImage = name === "read_image" || name === "cua";
					if (runOver()) throw new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 未派发`);
					const n = ++toolCallAttempts;
					if (n > maxSubCalls) {
						const error = new ToolCallLimitExceededError(maxSubCalls, n, maxSubCallsPerMinute, toolName);
						runController.abort(error);
						throw error;
					}
					const normalized = jsonNormalizeArgs(rawArgs);
					const subCallId = brandString(`${String(exec.callId)}:ptc:${n}`);
					const controller = new AbortController();
					const stopDispatch = () => {
						if (workspaceSwitch !== controller) controller.abort(runController.signal.reason);
					};
					runController.signal.addEventListener("abort", stopDispatch, { once: true });
					const input = {
						callId: subCallId,
						rootCallId: exec.rootCallId,
						name,
						schema,
						arguments: normalized.dispatched,
						...exec.agent ? { agent: exec.agent } : {},
						...exec.toolStep !== void 0 ? { toolStep: exec.toolStep } : {},
						parent: {
							token: exec.token,
							host: exec.host
						},
						signal: AbortSignal.any([toolSignal, controller.signal])
					};
					const outcome = await new Promise((resolve, reject) => {
						let parked;
						const settle = (result, imageRemoved, programValue) => {
							resolve(result.isError ? {
								isError: true,
								message: result.error.message
							} : {
								isError: false,
								value: programValue ?? result.value,
								content: result.content,
								imageRemoved
							});
							const agent = exec.agent;
							if (agent === void 0) return;
							const task = (async () => {
								const logged = await shapeDispatchLog({
									exec,
									agent,
									subCallId,
									name,
									isError: result.isError,
									content: result.content
								});
								agent.session.append("tool/ptc-dispatch", {
									rootCallId: exec.rootCallId,
									parentCallId: exec.callId,
									subCallId,
									name,
									arguments: normalized.logged,
									isError: result.isError,
									...result.error?.info === void 0 ? {} : { error: result.error.info },
									content: logged,
									...result.meta === void 0 ? {} : { meta: result.meta }
								});
							})().finally(() => {
								logWork.delete(task);
							});
							logWork.add(task);
						};
						pendingQueue.push({
							flight: Promise.resolve(),
							settled: false,
							classify: () => executor.executionMode(input).kind,
							abandon: () => {
								reject(/* @__PURE__ */ new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 工具调用已放弃`));
							},
							async start() {
								exec.agent?.session.append("tool/ptc-dispatch-start", {
									rootCallId: exec.rootCallId,
									parentCallId: exec.callId,
									subCallId,
									name,
									arguments: normalized.logged
								});
								const prepared = await executor.prepare(input);
								if (prepared.kind === "dispatch") {
									this.flight = dispatchScope.run(controller, () => executor.dispatch(prepared.exec)).then((dispatchOutcome) => {
										parked = {
											kind: dispatchOutcome.kind,
											exec: prepared.exec,
											result: dispatchOutcome.result
										};
										this.settled = true;
									});
									return;
								}
								parked = {
									kind: prepared.kind,
									exec: prepared.exec,
									result: prepared.result
								};
								this.settled = true;
							},
							async commit() {
								/* v8 ignore next -- commit() runs only after `settled` flipped, which set parked. */
								if (parked === void 0) return;
								const result = await executor.complete(parked.exec, parked);
								const images = result.content.filter((block) => block.type === "image");
								let programValue;
								if (!usesProgramImage && !result.isError && images.length > 0) try {
									programValue = substituteProgramImages(result.value, images, readableImage);
								} catch (error) {
									logger.warn(`tools: ${name} result images stay in model context: ${errorMessage(error)}`);
								}
								const unboundImages = !usesProgramImage && !result.isError && images.length > 0 && programValue === void 0;
								if (workspaceSwitch === controller || unboundImages) exec.deferContext(createUserMessage({
									content: result.content,
									source: { kind: "ptc-mode" }
								}));
								for (const context of result.additionalContexts ?? []) exec.deferContext(context);
								if (result.concludesTurn) exec.concludeTurn();
								settle(result, parked.result.content.some((block) => block.type === "image") && images.length === 0, programValue);
								while (logWork.size > maxParallel) await Promise.race(logWork);
							}
						});
						wakeup();
						drive();
					}).finally(() => {
						runController.signal.removeEventListener("abort", stopDispatch);
					});
					if (runOver()) throw new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 的结果已丢弃`);
					if (outcome.isError) throw new Error(outcome.message);
					if (usesProgramImage) {
						const images = outcome.content.filter((block) => block.type === "image");
						const first = images[0];
						if (first !== void 0 && images.length === 1) return programImage(first.attachment);
						if (outcome.imageRemoved) throw new Error("图像输出被工具输出策略移除。\n" + extractTextContent(outcome.content, { separator: "\n" }));
						if (name === "read_image" || images.length > 1) throw new Error("生成图像的工具必须恰好返回一张图像");
					}
					if (outcome.value !== null && typeof outcome.value === "object" && outcome.content.every((block) => block.type === "text")) return new PtcInspectableValue(outcome.value, outcome.content.map((block) => block.text).join("\n"));
					return outcome.value;
				};
				const binding = (schema) => {
					const execute = runBinding(schema);
					return (rawArgs, signal) => {
						if (signal === void 0) return execute(rawArgs);
						const onAbort = () => {
							runController.abort(signal.reason);
						};
						signal.addEventListener("abort", onAbort, { once: true });
						return execute(rawArgs).finally(() => {
							signal.removeEventListener("abort", onAbort);
						});
					};
				};
				const functions = Object.create(null);
				const confine = runtime.sandboxMode !== void 0;
				const schemas = entry.bindings(exec).map((definition) => projectBindingSchema(definition, true, confine));
				for (const schema of schemas) Object.defineProperty(functions, schema.name, {
					enumerable: true,
					value: binding(deepFreeze(schema))
				});
				let sessionPolicy;
				if (callPolicy !== void 0) sessionPolicy = resolveSandboxPolicy(ctx, exec, false);
				const escalatedMode = callPolicy !== void 0 && callPolicy.mode !== sessionPolicy?.mode ? callPolicy.mode : void 0;
				const runtimePolicy = exec.host === void 0 ? callPolicy : sessionPolicy;
				const runtimeEscalated = runtimePolicy !== void 0 && runtimePolicy.mode !== sessionPolicy?.mode;
				let stateOwner;
				const releaseExecutionMode = escalatedMode === void 0 ? void 0 : ctx.get("sandboxPolicy")?.registerExecutionMode(exec.token, escalatedMode);
				let result;
				let ephemeralNotice;
				try {
					try {
						let provider = runtime;
						for (;;) {
							const original = provider[symbols.original];
							if (original === void 0) break;
							provider = original;
						}
						let ownerBusy = false;
						if (exec.parent !== void 0 && exec.agent !== void 0) {
							const activeTokens = exec.agent[activePtcRuntimes]?.get(provider);
							ownerBusy = activeTokens !== void 0 && activeTokens.size > 0;
						}
						if (ownerBusy && runtime.retainsState) ephemeralNotice = "注意：此嵌套程序在临时环境中运行，无法使用外层程序保留的变量。";
						stateOwner = runtimeEscalated || ownerBusy ? void 0 : exec.agent;
						if (stateOwner !== void 0) {
							const agent = stateOwner;
							const state = retainedProgram(agent, toolName, false);
							if (!state.runtimes.has(provider)) {
								agent.ctx.effect(() => () => runtime.release(agent), "PTC retained environment");
								agent.ctx.on("session/event", (session, event) => {
									if (session !== agent.session || event.type !== "workspace-root/change" || calls.isActive(session.id)) return;
									const releasing = calls.reset(session.id, () => runtime.release(agent)).catch(() => void 0).finally(() => {
										if (state.releasing === releasing) delete state.releasing;
									});
									state.releasing = releasing;
								});
								state.runtimes.add(provider);
							}
						}
						const spec = runtime.resolve({
							program: args.code,
							discardCompletion: true,
							...stateOwner === void 0 ? {} : { stateOwner },
							bindings: [{
								global: "tools",
								functions,
								errorClass: {
									name: "ToolCallError",
									memberNameProperty: "toolName"
								}
							}],
							signal: runController.signal,
							...cwd !== void 0 ? { cwd } : {},
							...runtimePolicy !== void 0 ? { sandboxPolicy: runtimePolicy } : {},
							...args.timeoutMs !== void 0 ? { timeoutMs: args.timeoutMs } : {}
						});
						maxSubCalls = spec.timeoutMs === null ? Infinity : Math.floor(spec.timeoutMs / 6e4 * maxSubCallsPerMinute);
						if (stateOwner === void 0) result = await runtime.run(spec);
						else {
							const owner = stateOwner;
							let providers = owner[activePtcRuntimes];
							if (providers === void 0) {
								providers = /* @__PURE__ */ new Map();
								owner[activePtcRuntimes] = providers;
							}
							let tokens = providers.get(provider);
							if (tokens === void 0) {
								tokens = /* @__PURE__ */ new Set();
								providers.set(provider, tokens);
							}
							tokens.add(exec.token);
							try {
								result = await runtime.run(spec);
							} finally {
								tokens.delete(exec.token);
								if (tokens.size === 0) providers.delete(provider);
							}
						}
					} catch (error) {
						if (error instanceof HarnessError || isCancellation(error, callSignal)) throw error;
						throw new CodeRunFailedError(`代码运行失败：${errorMessage(error)}`, "CODE_RUN_FAILED", { cause: error });
					} finally {
						runController.abort(`${toolName} settled`);
						try {
							await drainDispatches();
							if (stateOwner !== void 0 && callSignal.reason instanceof WorkspaceRootChanged) await runtime.release(stateOwner);
						} finally {
							releaseExecutionMode?.();
						}
					}
					const logs = result.output.flatMap((block) => block.type === "text" ? [block.text] : []);
					const hasImages = result.output.some((block) => block.type === "image");
					if (result.error) {
						const limitError = runController.signal.reason instanceof ToolCallLimitExceededError ? runController.signal.reason : void 0;
						let failure;
						if (result.error.kind === "abort" && exec.signal.aborted && limitError === void 0) {
							failure = new HarnessError((runtime.retainsState ? `工具调用已中止：${result.error.message}` : "工具调用已中止") + (result.outputTruncated ? "\n输出已被截断。" : ""), TOOL_ABORTED);
							failure.name = "AbortError";
						} else {
							const logsText = logs.length > 0 && !hasImages ? `\n捕获的输出：\n${logs.join("")}` : "";
							const sandboxText = result.sandbox === void 0 ? "" : `${logsText.endsWith("\n") ? "" : "\n"}文件沙箱：${result.sandbox.mode}${result.sandbox.enforcement === void 0 ? "" : `；强制执行：${result.sandbox.enforcement}`}${result.sandbox.denied ? "；操作被拒绝" : ""}。`;
							const detail = callSignal.reason instanceof WorkspaceRootChanged && result.error.kind === "abort" ? callSignal.reason.message : result.error.message;
							const failureText = limitError === void 0 || limitError.message === detail ? detail : `${limitError.message}\n${detail}`;
							const truncation = result.outputTruncated ? "\n输出已被截断。" : "";
							let denialGuidance = "";
							if (result.sandbox?.denied) denialGuidance = denialGuidanceFor(exec.host, runtime.sandboxMode);
							const ephemeralText = ephemeralNotice === void 0 ? "" : `\n${ephemeralNotice}`;
							failure = new CodeRunFailedError(`代码运行失败（${result.error.kind}）：${failureText}${logsText}${sandboxText}${denialGuidance}${ephemeralText}${truncation}`);
						}
						if (hasImages) inspections.set(exec, {
							failure: {
								error: {
									message: failure.message,
									info: {
										name: failure.name,
										code: failure.code
									}
								},
								content: [{
									type: "text",
									text: `错误：${failure.message}`
								}]
							},
							output: result.output
						});
						throw failure;
					}
					const value = {
						logs,
						...result.outputTruncated ? { outputTruncated: true } : {},
						...result.sandbox === void 0 ? {} : { sandbox: result.sandbox }
					};
					if (hasImages || result.sandbox?.denied || ephemeralNotice !== void 0) inspections.set(exec, {
						value,
						output: result.output,
						...ephemeralNotice === void 0 ? {} : { ephemeralNotice }
					});
					return value;
				} finally {
					callSignal.removeEventListener("abort", onOuterAbort);
				}
			};
			const policy = () => runtime.sandboxMode === void 0 ? void 0 : resolveSandboxPolicy(ctx, exec, false);
			return exec.agent === void 0 || runtime.sandboxMode === void 0 && !runtime.retainsState ? run(exec.signal, policy(), exec.signal) : calls.run(exec.agent.session.id, exec.signal, policy, run);
		},
		projectContent(exec, result) {
			const selected = inspections.get(exec);
			inspections.delete(exec);
			if (selected === void 0) return void 0;
			if (result.isError) {
				if (!isDeepStrictEqual(selected.failure, {
					error: result.error,
					content: result.content
				})) return void 0;
				return [...result.content, ...renderRunOutput({ logs: [] }, "", selected.output, toolName)];
			}
			if (selected.value === void 0) return void 0;
			const sameValue = isDeepStrictEqual(selected.value, result.value);
			let renderedValue = selected.value;
			let output = selected.output;
			if (!sameValue) {
				/* v8 ignore start -- ToolExecutionPipeline validates result.value against output.schema before projectContent runs. */
				if (!isRunCodeOutput(result.value)) return void 0;
				/* v8 ignore stop */
				renderedValue = result.value;
				output = void 0;
			}
			let denialGuidance = "";
			if (renderedValue.sandbox?.denied) denialGuidance = denialGuidanceFor(exec.host, entry.sandboxMode());
			return renderRunOutput(renderedValue, denialGuidance, output, toolName, selected.ephemeralNotice);
		},
		presentCall: (args) => ({
			card: "generic",
			title: args.description,
			kind: "execute",
			rawInput: args.code
		})
	});
	Object.defineProperty(definition, "description", {
		enumerable: true,
		get: () => {
			const runtime = getRuntime();
			const instructions = runtime.executionInstructions;
			return (entry.description ?? resolveFlavor(runtime).description) + (instructions ? ` ${instructions}` : "") + " 每个程序从会话的当前目录启动。运行中的程序保持其初始目录。" + escalationGuidance(runtime.sandboxMode);
		}
	});
	Object.defineProperty(definition, "parameters", {
		enumerable: true,
		get: () => {
			const runtime = getRuntime();
			return parameterSchemaSpecToJsonSchema({
				code: {
					type: "string",
					required: true,
					description: resolveFlavor(runtime).codeDescription
				},
				description: {
					type: "string",
					required: true,
					description: RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION
				},
				...controlParameters(runtime)
			});
		}
	});
	return definition;
}
/**
* Resolve the bound exec host's display name and effective directory for the outer
* escalation prompt and audit record, failing closed when `execHosts` is absent.
* Deliberate local copy matching `tool-fs` and `tool-bash` to avoid cross-package churn in `@deepseek-ai/dsh-sandbox`.
* @param ctx - plugin context supplying the optional `execHosts` registry.
* @param target - the exec host target bound to the current tool execution.
* @param signal - aborts the host capability lookup when the call cancels.
* @returns the host name and directory shown in the approval prompt.
* @throws HostUnavailableError when no `execHosts` service is loaded.
*/
async function resolveEscalationHost(ctx, target, signal) {
	const execHosts = ctx.get("execHosts");
	if (execHosts === void 0) throw new HostUnavailableError(target.id);
	const handle = execHosts.handle(target.id);
	const directory = target.cwd ?? (await execHosts.capabilities(handle, { signal })).cwd;
	return {
		name: execHosts.get(handle).displayName,
		directory
	};
}
//#endregion
//#region lib/types/config.js
/** Configuration shared by plugin mounting and direct registry construction. @module */
/** Validated timeout-based call allowance and concurrency; parallelism of one makes subcalls serial. */
const Config = z.object({
	maxSubCallsPerMinute: z.natural().min(1).default(1024),
	maxParallelSubCalls: z.natural().min(1).default(10)
});
//#endregion
//#region lib/types/index.js
const PTC_ONLY_INSTRUCTION = `\`${RUN_CODE_NAME}\` 是你唯一可以直接调用的工具——工具调用中指定任何其他工具都会失败。请从程序内部访问下方 SDK 声明的每一个工具。`;
const offersBinding = Symbol("PTC SDK binding lookup");
/**
* Registry with one directly callable program entry. Its registrations and
* included entries are bindings that programs call through the shared
* invocation pipeline; they are not entries, so a model-direct call to a
* binding fails as `UNKNOWN_TOOL`.
*/
var PtcToolRegistry = class {
	ctx;
	options;
	/** Program call allowance and concurrency, shared by root and included registries. */
	static Config = Config;
	bindingEntries;
	stepBindings = /* @__PURE__ */ new WeakMap();
	pipeline;
	calls;
	entry;
	/**
	* @param ctx - owning context: policy events, runtime and working-directory lookup, and program cleanup on disposal.
	* @param options - entry name, optional description and fixed runtime, and program call limits.
	* @throws Error when the limits are invalid.
	* @throws ToolContextUnavailableError when a fixed runtime is not TypeScript.
	*/
	constructor(ctx, options) {
		this.ctx = ctx;
		this.options = options;
		const runtime = options.runtime === void 0 ? void 0 : requireRuntimeLanguage(options.runtime);
		const config = Config(options.config ?? {});
		const name = options.name;
		this.bindingEntries = new ToolEntries(`PTC registry "${name}"`);
		this.calls = new PtcCalls(ctx);
		this.pipeline = new ToolExecutionPipeline(ctx, { get: (called, scope, toolStep) => this.binding(called, scope, toolStep) });
		this.entry = createRunCodeTransport(ctx, this.pipeline, config, this.calls, {
			name,
			...options.description === void 0 ? {} : { description: options.description },
			...options.host === void 0 ? {} : { host: options.host },
			runtime: runtime === void 0 ? () => requirePtcRuntime(ctx) : () => runtime,
			sandboxMode: () => (runtime ?? ctx.get("ptcRuntime"))?.sandboxMode,
			bindings: (exec) => this.bindings(exec.agent, exec.toolStep),
			visible: (agent) => ctx.tools.getAll(agent).some((root) => root === this.entry || root[offersBinding]?.(this.entry, agent) === true)
		});
		this.entry[offersBinding] = (definition, agent) => this.bindingEntries.get(definition.name, agent) === definition;
	}
	/**
	* Add one program binding.
	* @param tool - definition programs call as `tools.<name>`.
	* @returns the disposer that removes this binding.
	*/
	register(tool) {
		return this.bindingEntries.register(tool);
	}
	/**
	* Bind another registry's entries in programs. As a root, the registry
	* receives the registrations its scope sees from `ctx.tools.setRoot()`.
	* @param registry - live source of bindings.
	* @returns the disposer that removes this inclusion.
	*/
	include(registry) {
		return this.bindingEntries.include(registry);
	}
	get(name) {
		return name === this.entry.name ? this.entry : void 0;
	}
	getAll() {
		return [this.entry];
	}
	/**
	* List the bindings programs receive. With a model step, the first query
	* pins the step's bindings, so its declarations and program calls agree.
	* @param scope - viewing scope without a model step.
	* @param toolStep - model step whose Agent views the bindings.
	* @returns binding definitions in registration order, then inclusion order.
	* @throws ToolCompositionError when a binding name has several definitions or an inclusion cycles.
	*/
	bindings(scope, toolStep) {
		return toolStep === void 0 ? this.bindingEntries.resolveAll(scope) : [...this.declaredBindings(toolStep).values()];
	}
	/**
	* Test whether a model step declares this registry's program entry, or an
	* entry an execution host registry derived from it.
	* @param toolStep - assembled step, or undefined outside a model step.
	* @returns whether prompt guidance for this entry applies.
	*/
	declaredBy(toolStep) {
		return toolStep?.declarations.some((declared) => derivesFrom(declared, this.entry)) === true;
	}
	/**
	* Render TypeScript declarations for the bindings a step's programs call.
	* When the active runtime supports confinement, canonical per-call escalation
	* parameters are omitted from inner tool declarations so escalation happens
	* once on the outer `run_code` call.
	* @param toolStep - model step that declares this registry's entry.
	* @returns the SDK section text.
	* @throws ToolContextUnavailableError when no TypeScript runtime is available.
	*/
	renderSdk(toolStep) {
		const runtime = this.options.runtime ?? requirePtcRuntime(this.ctx);
		const confine = runtime.sandboxMode !== void 0;
		return renderToolsSdk(this.bindings(toolStep.agent, toolStep).map((definition) => ({
			...projectBindingSchema(definition, false, confine),
			output: definition.output.schema
		})), runtime.programFormat);
	}
	/**
	* Clear one Agent's retained environment without executing program code.
	* @param agent - Exact owner supplied to program executions.
	* @returns After process and nested-call cleanup.
	* @throws Error if no supported runtime is available, without changing admission.
	* @throws CodeResetFailedError if the runtime does not retain state, without changing admission;
	* or if cleanup fails, blocking programs until a reset retry succeeds.
	*/
	async reset(agent) {
		const runtime = this.options.runtime ?? requirePtcRuntime(this.ctx);
		if (!runtime.retainsState) throw new CodeResetFailedError("该 PTC 运行时不保留环境");
		try {
			await this.calls.reset(agent.session.id, () => runtime.release(agent));
		} catch (error) {
			throw new CodeResetFailedError(`程序环境重置失败：${errorMessage(error)}。状态可能未清除；在运行更多代码前请重试主机重置。`);
		}
	}
	/**
	* Select this registry as the root of the scope it was constructed in. It
	* binds every tool registered for the scope's Agents and declares them in
	* the system prompt of each step that declares its entry. The registry keeps
	* those registrations after the root unloads, so accepted batches settle
	* their programs' calls.
	* @returns the disposer that removes the root selection and its prompt sections.
	* @throws Error when the scope already has a live root, before any contribution.
	*/
	mountRoot() {
		const { ctx } = this;
		const registry = this;
		return ctx.effect(function* () {
			yield ctx.tools.setRoot(registry);
			yield ctx.systemPrompt.section({
				name: "tools:ptc-only",
				order: ctx.systemPrompt.getSectionOrder("PTC_ONLY"),
				interpolate: false,
				text: ({ toolStep }) => registry.declaredBy(toolStep) ? PTC_ONLY_INSTRUCTION : ""
			});
			yield ctx.systemPrompt.section({
				name: "tools:sdk",
				order: ctx.systemPrompt.getSectionOrder("TOOLS_SDK"),
				interpolate: false,
				text: ({ toolStep }) => toolStep !== void 0 && registry.declaredBy(toolStep) ? registry.renderSdk(toolStep) : ""
			});
		}, "ptc-tool-registry.root");
	}
	binding(name, scope, toolStep) {
		const current = this.bindingEntries.get(name, scope);
		if (current === void 0 || toolStep === void 0) return current;
		return this.declaredBindings(toolStep).get(name) === current ? current : void 0;
	}
	declaredBindings(toolStep) {
		let declared = this.stepBindings.get(toolStep);
		if (declared === void 0) {
			declared = new Map(this.bindingEntries.resolveAll(toolStep.agent).map((definition) => [definition.name, definition]));
			this.stepBindings.set(toolStep, declared);
		}
		return declared;
	}
};
/** Cordis plugin name. */
const name = "ptc-tool-registry";
/** Activate the root only while its registry, prompt service, and runtime are available. */
const inject = [
	"tools",
	"systemPrompt",
	"ptcRuntime"
];
/**
* Select a PTC root with the `run_code` entry in the mounting scope.
* Schema projection and execution reject unsupported runtime languages.
* @param ctx - context owning the root selection and its lifetime.
* @param config - timeout-based program call allowance and concurrency limits.
*/
function apply(ctx, config) {
	new PtcToolRegistry(ctx, {
		name: RUN_CODE_NAME,
		config,
		host: "bound"
	}).mountRoot();
}
/** Whether an entry is `definition` or was derived from it through `origin`. */
function derivesFrom(entry, definition) {
	for (let current = entry; current !== void 0; current = current.origin) if (current === definition) return true;
	return false;
}
//#endregion
export { CodeResetFailedError, CodeRunFailedError, Config, PtcToolRegistry, apply, inject, jsonSchemaToTs, name, renderToolsSdk };
