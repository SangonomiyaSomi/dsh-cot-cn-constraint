import z from "@deepseek-ai/schemastery";
import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
import { HarnessError } from "@deepseek-ai/dsh-error";
//#region lib/types/error.js
/** Machine-routable Ralph loop failures. @module */
/** Ralph loop failure carrying a stable {@link RalphErrorCode}. */
var RalphError = class extends HarnessError {
	code;
	/**
	* @param message - parent-facing failure text.
	* @param code - failure class.
	* @param options - standard `cause` chaining.
	*/
	constructor(message, code, options) {
		super(message, code, options);
		this.name = "RalphError";
		this.code = code;
	}
};
//#endregion
//#region lib/types/index.js
/**
* Model-facing foreground Ralph loop over the workflow and subagent seams. A
* fixed script starts one fresh structured-output child per round, carrying
* only the immutable objective and the previous bounded handoff between them.
* @module @deepseek-ai/dsh-tool-ralph
*/
const name = "tool-ralph";
const inject = [
	"tools",
	"workflowEngine",
	"subagents",
	"systemPrompt"
];
/** Schemastery configuration for the Ralph tool. */
const Config = z.object({
	subagentProvider: z.string().default("spawn"),
	maxRounds: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(256),
	maxHandoffChars: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(16384),
	maxResultChars: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(16384)
});
const RALPH_META = {
	name: "ralph-loop",
	description: "每轮使用全新的子代理和有界的结构化交接，朝一个不变的目标迭代推进。",
	phases: [{
		title: "Fresh-agent rounds",
		detail: "每个 Ralph 轮次使用一个干净的子上下文。"
	}]
};
/**
* Fixed, deployment-owned orchestration. The model supplies data only; it
* cannot alter the loop, provider route, schema, or handoff validation.
*/
const RALPH_SCRIPT = String.raw`
const reportSchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['continue', 'complete', 'blocked'] },
    summary: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
    nextSteps: { type: 'array', items: { type: 'string' } },
    blocker: { type: 'string' },
  },
  required: ['status', 'summary', 'evidence', 'nextSteps', 'blocker'],
  additionalProperties: false,
}

function normalizedText(value) {
  return typeof value === 'string' && value.length > 0 && value === value.trim()
}

function normalizedList(value) {
  return Array.isArray(value) && value.every(normalizedText)
}

function validateReport(report) {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('Ralph 子代理未返回结构化轮次报告')
  }
  if (!normalizedText(report.summary)) {
    throw new Error('Ralph 轮次报告的 summary 必须非空且经过规范化')
  }
  if (!normalizedList(report.evidence) || !normalizedList(report.nextSteps)) {
    throw new Error('Ralph 轮次报告的 evidence 和 nextSteps 只能包含非空且规范化的字符串')
  }
  if (typeof report.blocker !== 'string' || report.blocker !== report.blocker.trim()) {
    throw new Error('Ralph 轮次报告的 blocker 必须是规范化的字符串')
  }
  switch (report.status) {
    case 'continue':
      if (report.nextSteps.length === 0 || report.blocker !== '') {
        throw new Error('continue 状态的 Ralph 报告需要 nextSteps 和空的 blocker')
      }
      break
    case 'complete':
      if (report.evidence.length === 0 || report.nextSteps.length !== 0 || report.blocker !== '') {
        throw new Error('complete 状态的 Ralph 报告需要 evidence、空的 nextSteps 和空的 blocker')
      }
      break
    case 'blocked':
      if (!normalizedText(report.blocker)) {
        throw new Error('blocked 状态的 Ralph 报告需要具体的 blocker')
      }
      break
    default:
      throw new Error('Ralph 轮次报告的 status 无效')
  }
  const serialized = JSON.stringify(report)
  if (serialized.length > args.maxHandoffChars) {
    throw new Error('Ralph 轮次报告超出 maxHandoffChars（' + serialized.length + ' > ' + args.maxHandoffChars + '）')
  }
  return report
}

let previous
phase('Fresh-agent rounds')
for (let round = 1; round <= args.maxRounds; round += 1) {
  const prior = previous === undefined ? '(无——这是第一轮)' : JSON.stringify(previous)
  const prompt = [
    '你是前台 Ralph 循环中的一名全新工作代理。你不会收到父对话，也没有先前的子会话。不要调用 ralph 工具：本轮本身就是它的工作代理。',
    '不可更改的目标：\n' + args.objective,
    'Ralph 轮次：' + round + ' / ' + args.maxRounds + '。',
    '共享工作区及其当前工作树是长期记忆和事实来源。行动前先检查它们，保留已有工作，执行范围内具体的工作，并验证你做的更改。仅将上一份报告视为有界交接；请对照工作区确认它。',
    '上一轮结构化交接：\n' + prior,
    '返回一份使用精确规范字符串的报告。当仍有有用的工作时，使用 status continue 并至少包含一项 nextSteps；只有在有具体证据且没有 nextSteps 时才使用 complete；只有在没有人类输入或外部状态变更就无法取得有意义的进展时才使用 blocked。除非处于 blocked，否则 blocker 必须为空。',
  ].join('\n\n')
  const rawReport = await agent(prompt, {
    label: 'Ralph 轮次 ' + round,
    phase: 'Fresh-agent rounds',
    schema: reportSchema,
  })
  if (rawReport === null) {
    return { status: 'round-failed', roundsStarted: round, lastReport: previous ?? null }
  }
  const report = validateReport(rawReport)
  if (report.status === 'complete') return { status: 'complete', roundsStarted: round, report }
  if (report.status === 'blocked') return { status: 'blocked', roundsStarted: round, report }
  previous = report
}
return { status: 'budget-limited', roundsStarted: args.maxRounds, report: previous }
`;
const DESCRIPTION = "运行朝一个不可更改目标推进的前台全新代理 Ralph 循环。仅当直接人类用户明确要求 Ralph 或全新代理迭代时使用。每轮都会开启一个没有父对话或先前子会话的新子代理；共享工作区是长期记忆，轮次之间只传递有界的结构化报告。当工作代理报告完成或具体阻塞，或达到轮数上限时，调用返回。普通的同会话长期运行工作应属于 goal 工具。";
/** Validate defaults even when a caller invokes apply() without Loader normalization. */
function resolveConfig(config) {
	const subagentProvider = config.subagentProvider ?? "spawn";
	const maxRounds = config.maxRounds ?? 256;
	const maxHandoffChars = config.maxHandoffChars ?? 16384;
	const maxResultChars = config.maxResultChars ?? 16384;
	if (subagentProvider.length === 0 || subagentProvider !== subagentProvider.trim()) throw new TypeError("subagentProvider must be a non-empty normalized string");
	if (!Number.isSafeInteger(maxRounds) || maxRounds < 1) throw new TypeError("maxRounds must be a positive safe integer");
	if (!Number.isSafeInteger(maxHandoffChars) || maxHandoffChars < 1) throw new TypeError("maxHandoffChars must be a positive safe integer");
	if (!Number.isSafeInteger(maxResultChars) || maxResultChars < 1) throw new TypeError("maxResultChars must be a positive safe integer");
	return {
		subagentProvider,
		maxRounds,
		maxHandoffChars,
		maxResultChars
	};
}
/** Resolve one model-selected cap against the deployment ceiling. */
function resolveMaxRounds(requested, ceiling) {
	const value = requested ?? ceiling;
	if (!Number.isSafeInteger(value) || value < 1) throw new ToolArgsError(["Ralph 的 maxRounds 必须是正安全整数"]);
	if (value > ceiling) throw new ToolArgsError([`Ralph 的 maxRounds ${value} 超过部署上限 ${ceiling}`]);
	return value;
}
/** Require the configured route to mean a genuinely fresh structured child. */
function requireFreshProvider(ctx, name) {
	const provider = ctx.subagents.getProvider(name);
	if (provider === void 0) throw new RalphError(`Ralph 子代理提供方 "${name}" 未注册`, "RALPH_PROVIDER_UNAVAILABLE");
	if (!provider.capabilities.outputSchema) throw new RalphError(`Ralph 子代理提供方 "${name}" 不支持结构化输出`, "RALPH_PROVIDER_UNSUPPORTED");
	if (provider.inheritsParentContext) throw new RalphError(`Ralph 子代理提供方 "${name}" 继承了父上下文；Ralph 需要全新的提供方`, "RALPH_PROVIDER_UNSUPPORTED");
	return provider;
}
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizedText(value) {
	return typeof value === "string" && value.length > 0 && value === value.trim();
}
function normalizedList(value) {
	return Array.isArray(value) && value.every(normalizedText);
}
/** Defensively decode the fixed script's report across a provider boundary. */
function readReport(value, expectedStatus, maxChars) {
	if (!isRecord(value) || Object.keys(value).sort().join(",") !== "blocker,evidence,nextSteps,status,summary" || value["status"] !== expectedStatus || !normalizedText(value["summary"]) || !normalizedList(value["evidence"]) || !normalizedList(value["nextSteps"]) || typeof value["blocker"] !== "string" || value["blocker"] !== value["blocker"].trim()) throw new RalphError("Ralph 工作流返回了格式错误的轮次报告", "RALPH_INVALID_RESULT");
	const report = {
		status: expectedStatus,
		summary: value["summary"],
		evidence: value["evidence"],
		nextSteps: value["nextSteps"],
		blocker: value["blocker"]
	};
	if (expectedStatus === "continue" && (report.nextSteps.length === 0 || report.blocker !== "")) throw new RalphError("Ralph 工作流返回了无效的 continue 报告", "RALPH_INVALID_RESULT");
	if (expectedStatus === "complete" && (report.evidence.length === 0 || report.nextSteps.length !== 0 || report.blocker !== "")) throw new RalphError("Ralph 工作流返回了无效的 completion 报告", "RALPH_INVALID_RESULT");
	if (expectedStatus === "blocked" && !normalizedText(report.blocker)) throw new RalphError("Ralph 工作流返回了无效的 blocked 报告", "RALPH_INVALID_RESULT");
	const chars = JSON.stringify(report).length;
	if (chars > maxChars) throw new RalphError(`Ralph 工作流返回的交接过大（${chars} > ${maxChars}）`, "RALPH_INVALID_RESULT");
	return report;
}
/** Defensively decode the fixed script's terminal value. */
function readRunResult(value, maxRounds, maxHandoffChars) {
	if (!isRecord(value) || typeof value["roundsStarted"] !== "number" || !Number.isSafeInteger(value["roundsStarted"]) || value["roundsStarted"] < 1 || value["roundsStarted"] > maxRounds) throw new RalphError("Ralph 工作流返回了格式错误的终止结果", "RALPH_INVALID_RESULT");
	const roundsStarted = value["roundsStarted"];
	switch (value["status"]) {
		case "complete":
			if (Object.keys(value).sort().join(",") !== "report,roundsStarted,status") throw new RalphError("Ralph 工作流返回了格式错误的终止结果", "RALPH_INVALID_RESULT");
			return {
				status: "complete",
				roundsStarted,
				report: readReport(value["report"], "complete", maxHandoffChars)
			};
		case "blocked":
			if (Object.keys(value).sort().join(",") !== "report,roundsStarted,status") throw new RalphError("Ralph 工作流返回了格式错误的终止结果", "RALPH_INVALID_RESULT");
			return {
				status: "blocked",
				roundsStarted,
				report: readReport(value["report"], "blocked", maxHandoffChars)
			};
		case "budget-limited":
			if (Object.keys(value).sort().join(",") !== "report,roundsStarted,status") throw new RalphError("Ralph 工作流返回了格式错误的终止结果", "RALPH_INVALID_RESULT");
			if (roundsStarted !== maxRounds) throw new RalphError("Ralph 工作流在达到轮数上限前返回了 budget-limited", "RALPH_INVALID_RESULT");
			return {
				status: "budget-limited",
				roundsStarted,
				report: readReport(value["report"], "continue", maxHandoffChars)
			};
		case "round-failed":
			if (Object.keys(value).sort().join(",") !== "lastReport,roundsStarted,status") throw new RalphError("Ralph 工作流返回了格式错误的终止结果", "RALPH_INVALID_RESULT");
			if (roundsStarted === 1) {
				if (value["lastReport"] !== null) throw new RalphError("Ralph 工作流返回了无效的首轮失败", "RALPH_INVALID_RESULT");
				return {
					status: "round-failed",
					roundsStarted
				};
			}
			if (value["lastReport"] === null) throw new RalphError("Ralph 工作流返回了缺少其上次交接的轮次失败", "RALPH_INVALID_RESULT");
			return {
				status: "round-failed",
				roundsStarted,
				lastReport: readReport(value["lastReport"], "continue", maxHandoffChars)
			};
		default: throw new RalphError("Ralph 工作流返回了未知的终止状态", "RALPH_INVALID_RESULT");
	}
}
/** A non-clean workflow finish is an error, never a partial Ralph success. */
function stopReasonError(result) {
	switch (result.stopReason) {
		case "completed": return;
		case "cancelled": return `Ralph 工作流已取消${result.error === void 0 ? "" : ` (${result.error})`}`;
		case "error": return `Ralph 工作流失败：${result.error ?? "未知错误"}`;
		/* v8 ignore start -- WorkflowStopReason is closed; a future variant must fail loud here. */
		default: return `Ralph 工作流异常结束（${String(result.stopReason)}）`;
	}
}
/** The cancellation for a workflow the caller cancelled; the tool registry records it as `ABORTED`. */
function ralphAborted(message) {
	return new DOMException(message, "AbortError");
}
const TRUNCATION_NOTICE = "\n… [已截断]";
/** Bound complete parent-facing text, including its envelope and truncation marker. */
function boundResult(text, maxChars) {
	if (text.length <= maxChars) return text;
	if (maxChars <= 14) return TRUNCATION_NOTICE.slice(0, maxChars);
	return `${text.slice(0, maxChars - 14)}${TRUNCATION_NOTICE}`;
}
/** Render the fixed terminal envelope without presenting self-report as certification. */
function renderResult(result, maxChars) {
	const rounds = `${result.roundsStarted} 轮`;
	let text;
	switch (result.status) {
		case "complete":
			text = `Ralph 工作代理在 ${rounds} 后报告完成。\n最终报告：\n${JSON.stringify(result.report, null, 2)}`;
			break;
		case "blocked":
			text = `Ralph 工作代理在 ${rounds} 后报告了一个阻塞项。\n最终报告：\n${JSON.stringify(result.report, null, 2)}`;
			break;
		case "budget-limited":
			text = `Ralph 已达到 ${rounds} 的上限；工作代理报告仍有剩余工作。\n最终报告：\n${JSON.stringify(result.report, null, 2)}`;
			break;
	}
	return boundResult(text, maxChars);
}
/** Canonical Ralph result fields shared by schema inference and rendering. */
const RALPH_OUTPUT_PROPERTIES = {
	runId: {
		type: "string",
		required: true
	},
	agentsStarted: {
		type: "integer",
		required: true
	},
	result: {
		type: "json",
		required: true
	}
};
/** Render an ordinary child failure with the most recent durable handoff. */
function renderRoundFailure(result, maxChars) {
	const header = `Ralph 第 ${result.roundsStarted} 轮的子代理在生成结构化报告前失败。`;
	return boundResult(result.lastReport === void 0 ? `${header}\n没有可用的先前交接。` : `${header}\n上次成功的交接：\n${JSON.stringify(result.lastReport, null, 2)}`, maxChars);
}
function presentCall(args) {
	return {
		card: "generic",
		title: "ralph",
		rawInput: args.objective
	};
}
function presentResult(args, result) {
	return { card: "generic" };
}
/** Register the fixed Ralph tool and its explicit-ask usage policy. */
function apply(ctx, config) {
	const resolved = resolveConfig(config);
	ctx.systemPrompt.section({
		name: "tool:ralph",
		order: ctx.systemPrompt.getSectionOrder("TOOL_RALPH"),
		text: "仅当直接人类用户明确要求 Ralph 循环或全新代理迭代执行时，才使用 ralph 工具。每个 Ralph 轮次都会启动一个没有对话种子的新子代理，并将共享工作区作为持久记忆。完成与阻塞都是工作代理的报告，而非独立评估。普通的长期运行目标请使用同会话的 goal 工具；有界的委派和扇出请使用普通子代理或工作流。",
		retirement: "ralph 工具已不可用。其指引不再适用。"
	});
	ctx.tools.register(defineTool({
		name: "ralph",
		host: "independent",
		description: DESCRIPTION,
		parameters: {
			objective: {
				type: "string",
				required: true,
				description: "每个全新 Ralph 轮次不可更改的完成目标。"
			},
			maxRounds: {
				type: "number",
				description: "可选的正安全整数轮数上限，受部署上限约束。"
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: RALPH_OUTPUT_PROPERTIES
			},
			render: (_args, value) => [{
				type: "text",
				text: renderResult(value.result, resolved.maxResultChars)
			}]
		},
		async execute(args, exec) {
			const parent = exec.agent;
			if (parent === void 0) throw new ToolContextUnavailableError("Ralph 工具需要调用它的智能体（exec.agent 为 undefined）");
			const objective = args.objective.trim();
			if (objective.length === 0) throw new ToolArgsError(["Ralph 的 objective 必须是非空字符串"]);
			const maxRounds = resolveMaxRounds(args.maxRounds, resolved.maxRounds);
			requireFreshProvider(ctx, resolved.subagentProvider);
			const run = ctx.workflowEngine.start({
				script: RALPH_SCRIPT,
				meta: RALPH_META,
				args: {
					objective,
					maxRounds,
					maxHandoffChars: resolved.maxHandoffChars
				},
				subagentProvider: resolved.subagentProvider,
				maxTotalAgents: maxRounds,
				parent,
				signal: exec.signal
			});
			const onAbort = () => {
				run.cancel("parent step aborted");
			};
			exec.signal.addEventListener("abort", onAbort, { once: true });
			if (exec.signal.aborted) run.cancel("parent step aborted");
			try {
				const settled = await run.result;
				const error = stopReasonError(settled);
				if (error !== void 0) throw settled.stopReason === "cancelled" && exec.signal.aborted ? ralphAborted(error) : new RalphError(error, "RALPH_WORKFLOW_FAILED");
				const value = readRunResult(settled.value, maxRounds, resolved.maxHandoffChars);
				if (value.status === "round-failed") throw new RalphError(renderRoundFailure(value, resolved.maxResultChars), "RALPH_ROUND_FAILED");
				return {
					runId: run.id,
					agentsStarted: settled.agentsStarted,
					result: value
				};
			} finally {
				exec.signal.removeEventListener("abort", onAbort);
				await run.dispose();
			}
		},
		presentCall,
		presentResult
	}));
}
//#endregion
export { Config, RalphError, apply, inject, name };
