import { brandString } from "@deepseek-ai/dsh-brand";
import { HarnessError } from "@deepseek-ai/dsh-error";
import { createUserMessage } from "@deepseek-ai/dsh-llm";
import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
//#region lib/types/index.js
/**
* Model-authored messages to ordinary Web Sessions with runtime-owned sender attribution.
* @module @deepseek-ai/dsh-tool-session-control
*/
/** Cordis plugin name. */
const name = "tool-session-control";
/** Services used by Session message tools. */
const inject = [
	"tools",
	"sessionController",
	"workspaceRegistry"
];
/** Rejection before the target inbox accepted the message; a retry repeats no accepted delivery. */
var SessionMessageError = class extends HarnessError {
	code;
	/**
	* @param message - actionable description of the rejected delivery.
	* @param code - stable failure classification.
	* @param options - original cause when converting a dependency failure.
	*/
	constructor(message, code, options) {
		super(message, code, options);
		this.name = "SessionMessageError";
		this.code = code;
	}
};
/** Stop waiting on shared work at cancellation; the operation itself keeps its owner. */
async function untilAborted(operation, signal) {
	signal.throwIfAborted();
	const aborted = Promise.withResolvers();
	const onAbort = () => {
		aborted.reject(signal.reason);
	};
	signal.addEventListener("abort", onAbort, { once: true });
	try {
		return await Promise.race([operation, aborted.promise]);
	} finally {
		signal.removeEventListener("abort", onAbort);
	}
}
/**
* Register Session message delivery for a Web composition.
* @param ctx - context providing the tool registry, Session controller, and Workspace registry.
*/
function apply(ctx) {
	const assertUnarchived = (id) => {
		if (!ctx.workspaceRegistry.archivedSessionIds.includes(id)) return;
		throw new SessionMessageError(`会话 "${id}" 已归档；请先取消归档再发送消息`, "SESSION_MESSAGE_ARCHIVED");
	};
	ctx.tools.register(defineTool({
		name: "session_send_message",
		host: "independent",
		description: "向独立会话发送消息。仅当用户明确要求你向另一个会话发送消息时，才使用此工具。",
		parameters: {
			session_id: {
				type: "string",
				required: true,
				description: "目标会话 ID。"
			},
			message: {
				type: "string",
				required: true,
				description: "要投递的非空消息。"
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { message_id: {
					type: "string",
					required: true
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		presentCall: (args) => ({
			card: "generic",
			kind: "other",
			title: "Send message",
			rawInput: args.session_id,
			content: [{
				type: "text",
				text: args.message
			}]
		}),
		async execute(args, exec) {
			const caller = exec.agent;
			if (caller === void 0) throw new ToolContextUnavailableError("session_send_message 需要调用它的智能体");
			if (args.message.trim().length === 0) throw new ToolArgsError(["message 必须包含非空白文本"]);
			const id = brandString(args.session_id);
			if (id === caller.id) throw new SessionMessageError("session_send_message 需要另一个会话", "SESSION_MESSAGE_SELF");
			assertUnarchived(id);
			const found = await untilAborted(ctx.sessionController.resolveAgent(id), exec.signal);
			if ("error" in found) {
				if (found.error.code !== "session/agent-busy") throw found.error;
				throw new SessionMessageError(`会话 "${id}" 无法供 session_send_message 使用`, "SESSION_MESSAGE_SUBAGENT_OWNED", { cause: found.error });
			}
			exec.signal.throwIfAborted();
			assertUnarchived(id);
			const message = createUserMessage({
				content: [{
					type: "text",
					text: `会话 ${caller.id} 发送了一条消息：`
				}, {
					type: "text",
					text: args.message
				}],
				source: {
					kind: "agent-message",
					form: "relay",
					senderSessionId: caller.id
				}
			});
			found.agent.steer(message);
			return { message_id: message.id };
		}
	}));
}
//#endregion
export { SessionMessageError, apply, inject, name };
