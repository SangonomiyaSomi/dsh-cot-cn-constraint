import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
import z from "@deepseek-ai/schemastery";
import { TIMED_WAIT_PARAMETER } from "@deepseek-ai/dsh-user-questions";
//#region lib/types/timed.js
/**
* Opt-in timed `ask_user_question` tool definition.
*/
function validateTimeout(timeout) {
	if (timeout !== -1 && (!Number.isInteger(timeout) || timeout < 1 || timeout > 2147483)) throw new ToolArgsError(["timeout 必须是 -1 或最大 2147483 的正整数秒"]);
	return timeout;
}
function validateQuestionIds(questions) {
	const ids = /* @__PURE__ */ new Set();
	for (const question of questions) {
		if (ids.has(question.id)) throw new ToolArgsError([`问题 id ${JSON.stringify(question.id)} 在同一次调用中必须唯一`]);
		ids.add(question.id);
	}
}
const description$1 = `就缺失的信息、偏好或决策提出简短、直接、自包含的问题。使用面向用户的措辞；假设对方不了解背景工作或内部名称。使用互不相同且稳定的问题 ID。若某个回答项的 selected 为空且没有 custom，表示用户跳过了该问题：不带该回答继续，不要再次询问，也不要把跳过视为许可。若结果处于 pending，则表示在超时前没有收到回答批次，用户仍可作答。`;
/**
* Instruction the pending result carries in its `message` field. It is a field
* of the result value rather than prose beside it because the recorded result
* text is read back as one JSON object: the `userQuestions` projection decides
* from it that the call stays answerable, and the Client question row decides
* from it that the recorded result is the timeout, not an answer batch.
*/
const pendingNotice = "超时前未收到回答批次。这是 pending 状态，而不是被跳过的回答。请继续进行有用的独立工作。用户仍可作答；其回复将是一条标识为 answer_to_pending_question 的用户消息，并带有此 callId 和原始问题。不要将其视为许可。";
/**
* Translate the model schema into the service request without changing ownership.
* @param questions - Model-supplied questions in tool-schema form.
* @param exec - Execution context that owns the agent and cancellation signal.
* @returns The corresponding user-question service request.
*/
function questionRequest(questions, exec) {
	return {
		questions: questions.map((question) => ({
			id: question.id,
			question: question.question,
			...question.header !== void 0 ? { header: question.header } : {},
			...question.options !== void 0 ? { options: question.options.map((option) => ({ ...option })) } : {},
			...question.multi_select !== void 0 ? { multiSelect: question.multi_select } : {}
		})),
		...exec.agent !== void 0 ? { agent: exec.agent } : {},
		signal: exec.signal
	};
}
/**
* Copy service-owned answer arrays into the model-facing result.
* @param result - Answer returned by the user-question service.
* @returns A detached model-facing answer payload.
*/
function answerResult(result) {
	return { answers: result.answers.map((answer) => ({
		id: answer.id,
		selected: [...answer.selected],
		...answer.custom !== void 0 ? { custom: answer.custom } : {}
	})) };
}
/**
* Register the opt-in timed tool definition.
* @param ctx - Agent-scoped context receiving the tool.
* @param timeout - Default foreground wait in seconds.
*/
function registerTimedAskUser(ctx, timeout = 120) {
	const defaultTimeout = validateTimeout(timeout);
	ctx.tools.register(defineTool({
		name: "ask_user_question",
		host: "independent",
		description: description$1,
		parameters: {
			questions: {
				type: "array",
				required: true,
				description: "要向用户提出的问题。",
				items: {
					type: "object",
					additionalProperties: true,
					properties: {
						id: {
							type: "string",
							required: true,
							description: "此问题的稳定 id；会在回答中原样返回。"
						},
						question: {
							type: "string",
							required: true,
							description: "要向用户提出的具体问题。"
						},
						header: {
							type: "string",
							description: "问题的可选简短标题，例如 \"确认\" 或 \"选择模式\"."
						},
						options: {
							type: "array",
							description: "显示给用户的可选选项。如果你推荐其中一个，请把它放在第一位，并在该标签后追加 \"(推荐)\"。",
							items: {
								type: "object",
								additionalProperties: true,
								properties: {
									label: {
										type: "string",
										required: true,
										description: "面向用户的简短选项标签。"
									},
									description: {
										type: "string",
										description: "用一句话说明取舍或影响。"
									}
								}
							}
						},
						multi_select: {
							type: "boolean",
							description: "用户是否可以选择多个选项。默认为 false。"
						}
					}
				}
			},
			[TIMED_WAIT_PARAMETER]: {
				type: "integer",
				description: `等待整个批次的秒数（默认 ${defaultTimeout}）；除非用户指定时长，否则省略。仅在继续之前必须有答案时才使用 -1。`
			}
		},
		output: {
			schema: { oneOf: [{
				type: "object",
				additionalProperties: false,
				properties: {
					pending: {
						type: "boolean",
						enum: [true],
						required: true,
						description: "当前台等待在用户提交回答批次之前超时，则为 true。问题仍可回答；这不是被跳过的回答。"
					},
					callId: {
						type: "string",
						required: true,
						description: "仍有未回答问题处于 pending 状态的工具调用。"
					},
					message: {
						type: "string",
						required: true,
						description: "在问题仍可回答时如何继续。"
					}
				}
			}, {
				type: "object",
				additionalProperties: false,
				properties: { answers: {
					type: "array",
					required: true,
					description: "已提交的回答批次，每个问题对应一项。被跳过的问题其 selected 为空且没有 custom；与 pending 不同，用户已经完成了该批次。",
					items: {
						type: "object",
						additionalProperties: false,
						properties: {
							id: {
								type: "string",
								required: true,
								description: "从请求中原样返回的稳定问题 id。"
							},
							selected: {
								type: "array",
								required: true,
								items: { type: "string" },
								description: "已选选项的标签。为空且没有 custom 表示用户明确跳过了此问题。"
							},
							custom: {
								type: "string",
								description: "可选的自由格式回答；被跳过的问题会省略此字段。"
							}
						}
					}
				} }
			}] },
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		async execute(args, exec) {
			const timeout = validateTimeout(args.timeout ?? defaultTimeout);
			validateQuestionIds(args.questions);
			const request = questionRequest(args.questions, exec);
			if (timeout !== -1) {
				if (exec.agent === void 0) throw new ToolContextUnavailableError("定时问题需要一个活跃的智能体");
				const result = await ctx.userQuestions.askTimed({
					...request,
					agent: exec.agent
				}, exec.callId, timeout * 1e3);
				return "pending" in result ? {
					...result,
					message: pendingNotice
				} : answerResult(result);
			}
			return answerResult(await ctx.userQuestions.ask({
				...request,
				wait: { callId: exec.callId }
			}));
		}
	}));
}
//#endregion
//#region lib/types/index.js
/**
* Model-facing Consumer of the `ctx.userQuestions` capability seam.
* The tool pauses until a UI provider returns a human answer, then feeds that
* answer back into the agent loop as an ordinary tool result.
*
* @module @deepseek-ai/dsh-tool-ask-user
*/
const Config = z.object({
	mode: z.union(["legacy", "timed"]).default("legacy"),
	timeout: z.union([-1, z.number().step(1).min(1).max(2147483)]).default(120)
});
const name = "tool-ask-user";
const inject = ["tools", "userQuestions"];
const description = "当你需要确认、选择或缺失的信息才能继续时，向用户提出一个简洁的问题。若某个回答项的 selected 为空且没有 custom，表示用户跳过了该问题：不带该回答继续，不要再次询问，也不要把跳过视为许可。";
function apply(ctx, config = {}) {
	if (config.mode === "timed") {
		registerTimedAskUser(ctx, config.timeout);
		return;
	}
	ctx.tools.register(defineTool({
		name: "ask_user_question",
		host: "independent",
		description,
		parameters: { questions: {
			type: "array",
			required: true,
			description: "继续之前要向用户提出的问题。",
			items: {
				type: "object",
				additionalProperties: true,
				properties: {
					id: {
						type: "string",
						required: true,
						description: "此问题的稳定 id；会在回答中原样返回。"
					},
					question: {
						type: "string",
						required: true,
						description: "要向用户提出的具体问题。"
					},
					header: {
						type: "string",
						description: "问题的可选简短标题，例如 \"确认\" 或 \"选择模式\"."
					},
					options: {
						type: "array",
						description: "显示给用户的可选选项。如果你推荐其中一个，请把它放在第一位，并在该标签后追加 \"(推荐)\"。",
						items: {
							type: "object",
							additionalProperties: true,
							properties: {
								label: {
									type: "string",
									required: true,
									description: "面向用户的简短选项标签。"
								},
								description: {
									type: "string",
									description: "用一句话说明取舍或影响。"
								}
							}
						}
					},
					multi_select: {
						type: "boolean",
						description: "用户是否可以选择多个选项。默认为 false。"
					}
				}
			}
		} },
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { answers: {
					type: "array",
					required: true,
					items: {
						type: "object",
						additionalProperties: false,
						properties: {
							id: {
								type: "string",
								required: true
							},
							selected: {
								type: "array",
								required: true,
								items: { type: "string" }
							},
							custom: { type: "string" }
						}
					}
				} }
			},
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		async execute(args, exec) {
			return { answers: (await ctx.userQuestions.ask({
				questions: args.questions.map((question) => ({
					id: question.id,
					question: question.question,
					...question.header !== void 0 ? { header: question.header } : {},
					...question.options !== void 0 ? { options: question.options } : {},
					...question.multi_select !== void 0 ? { multiSelect: question.multi_select } : {}
				})),
				...exec.agent !== void 0 ? { agent: exec.agent } : {},
				signal: exec.signal
			})).answers.map((answer) => ({
				id: answer.id,
				selected: [...answer.selected],
				...answer.custom !== void 0 ? { custom: answer.custom } : {}
			})) };
		}
	}));
}
//#endregion
export { Config, apply, inject, name };
