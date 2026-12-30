import z from "@deepseek-ai/schemastery";
import { ToolArgsError, ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
import { SubagentError, assertSubagentMaxDepth, delegationDepthOf, parentAgentOptionsForDelegation } from "@deepseek-ai/dsh-subagent";
import { brandString } from "@deepseek-ai/dsh-brand";
z.object({
	provider: z.string().min(1).required(),
	model: z.string().min(1).required()
});
/**
* Whether an optional string tool argument carries a value. Some models send
* `""` for optional fields they leave unset.
* @param value - Parsed argument value.
* @returns Whether the value is present and non-empty.
*/
function hasText(value) {
	return value !== void 0 && value !== "";
}
/**
* Read model-facing route fields from tool arguments, treating an empty string as an omitted field.
* @param args - Parsed tool arguments carrying the route fields.
* @returns The non-empty route fields.
*/
function delegationModelRequest(args) {
	return {
		...hasText(args.provider) ? { provider: args.provider } : {},
		...hasText(args.model) ? { model: args.model } : {},
		...hasText(args.reasoning_effort) ? { reasoning_effort: args.reasoning_effort } : {}
	};
}
/**
* Whether a call explicitly selects any child LLM value.
* @param request - Route fields read by {@link delegationModelRequest}.
* @returns Whether at least one route or effort field is present.
*/
function hasDelegationModelRequest(request) {
	return request.provider !== void 0 || request.model !== void 0 || request.reasoning_effort !== void 0;
}
/** Model-facing pointer to route discovery, appended to route-selection rejections. */
const ROUTE_DISCOVERY_HINT = " 如果可用，请调用 `list_subagent_models` 查看你可以选择的模型路由。";
/**
* Validate explicit selection against the current Host setting and merge it over child defaults.
* Explicit selection requires both provider and model; an omitted effort then
* uses the selected model's default, even when the route is unchanged.
* @param configured - Tool-instance child defaults.
* @param request - Route fields read by {@link delegationModelRequest}.
* @param enabled - Whether this tool instance permits model-facing selection.
* @param policy - Current Host allowlist; omission permits only the current parent route.
* @param parentOptions - Current parent route used when the Host setting is disabled or absent.
* @returns Child Agent options, preserving omission when no layer contributes one.
* @throws {SubagentError} `MODEL_SELECTION_DISABLED` when this tool instance
*   forbids selection, or `MODEL_ROUTE_NOT_ALLOWED` when the allowlist excludes the route.
* @throws {ToolArgsError} when `provider` and `model` are not supplied together.
*/
function requestedAgentOptions(configured, request, enabled, policy, parentOptions) {
	if (!hasDelegationModelRequest(request)) return configured;
	if (!enabled) throw new SubagentError("该工具实例已禁用子智能体模型选择", "MODEL_SELECTION_DISABLED");
	if (request.provider === void 0 || request.model === void 0) throw new ToolArgsError([(request.reasoning_effort === void 0 ? "子智能体的 LLM `provider` 和 `model` 必须同时提供。" : "子智能体的 LLM `reasoning_effort` 需要同时提供 `provider` 和 `model`；请同时提供这两项，或省略全部三个字段。") + ROUTE_DISCOVERY_HINT]);
	assertAllowedModelSelection(policy, parentOptions, {
		provider: request.provider,
		model: request.model
	});
	return {
		...configured,
		provider: request.provider,
		model: request.model,
		reasoningEffort: request.reasoning_effort === void 0 ? void 0 : brandString(request.reasoning_effort)
	};
}
/**
* Enforce Host authorization for a complete, explicitly selected child route.
* @param policy - Current Host allowlist; omission permits only the current parent route.
* @param parentOptions - Current parent route used when the Host setting is disabled or absent.
* @param route - Validated provider/model pair from the tool call.
* @throws {SubagentError} `MODEL_ROUTE_NOT_ALLOWED` when the allowlist excludes the route.
*/
function assertAllowedModelSelection(policy, parentOptions, route) {
	const { provider, model } = route;
	if (policy === void 0 ? provider === parentOptions.provider && model === parentOptions.model : policy.routes.some((route) => route.provider === provider && route.model === model)) return;
	throw new SubagentError(`子智能体 LLM 路由 "${provider}/${model}" 不被当前子智能体模型选择设置所允许` + (policy === void 0 ? "；当子智能体模型选择被禁用时，显式选择仅限于父级路由" : "") + "。如果可用，请调用 `list_subagent_models` 查看你可以选择的模型路由。", "MODEL_ROUTE_NOT_ALLOWED");
}
/**
* Whether configured Agent options require route validation before delegation.
* @param options - Tool-instance child defaults.
* @returns Whether configured provider, model, or effort values must be resolved.
*/
function hasConfiguredLlmSelection(options) {
	return options?.provider !== void 0 || options?.model !== void 0 || options?.reasoningEffort !== void 0;
}
/**
* Resolve an effective child route through its live adapter before the child is
* created. The LLM runtime owns provider lookup, exact-model metadata, effort
* validation, and adapter defaults.
* @param llm - Live LLM runtime.
* @param parentOptions - Current parent values whose compatible fields the child inherits.
* @param requested - Per-child options after request/config merging.
* @param signal - Tool-call cancellation signal.
* @param inheritParentReasoningEffort - Whether an omitted effort may inherit from the parent route; false for explicit model selection.
*/
async function preflightChildLlmRoute(llm, parentOptions, requested, signal, inheritParentReasoningEffort = true) {
	const provider = requested?.provider ?? parentOptions.provider;
	const model = requested?.model ?? parentOptions.model;
	if (provider === void 0 || model === void 0) throw new ToolContextUnavailableError("没有生效的 provider 和 model 时无法选择子智能体 LLM 取值");
	const routeChanged = provider !== parentOptions.provider || model !== parentOptions.model;
	const reasoningEffort = requested?.reasoningEffort ?? (inheritParentReasoningEffort && !routeChanged ? parentOptions.reasoningEffort : void 0);
	await llm.resolveCallConfig({
		provider,
		model,
		...reasoningEffort === void 0 ? {} : { reasoningEffort }
	}, signal);
}
//#endregion
//#region lib/types/list-models.js
/** Model-facing discovery of LLM routes available to child Agents. */
/** Resolve one registered provider with a model-correctable diagnostic. */
function registeredProvider(llm, policy, providerId) {
	const providers = llm.listProviders();
	const provider = providers.find((candidate) => candidate.id === providerId);
	if (provider !== void 0) return provider;
	throw new SubagentError(`LLM 提供方 "${providerId}" 未注册；可用的提供方：${providers.filter((candidate) => policy.routes.some((route) => route.provider === candidate.id)).map((candidate) => candidate.id).join(", ") || "（无）"}`, "LLM_PROVIDER_NOT_FOUND");
}
/** Render one advertised or resolved model. */
function modelLine(provider, model) {
	return `${provider}/${model.id} — ${model.name}${model.description === void 0 ? "" : `: ${model.description}`}`;
}
/** Read the requested provider, allowed models, or exact-model efforts. */
async function listSubagentModels(ctx, request, exec) {
	if (exec.agent === void 0) throw new ToolContextUnavailableError("list_subagent_models 需要一个调用方智能体");
	const routes = ctx.get("subagentModelSelection")?.allowedRoutes();
	let policy = routes === void 0 ? void 0 : { routes };
	const selectionEnabled = policy !== void 0;
	if (policy === void 0) {
		const { provider, model } = parentAgentOptionsForDelegation(exec.agent);
		if (provider === void 0 || model === void 0) throw new ToolContextUnavailableError("没有父级的 provider 和 model 时无法发现子智能体 LLM 路由");
		policy = { routes: [{
			provider,
			model
		}] };
	}
	const { signal } = exec;
	const llm = ctx.get("llm");
	if (llm === void 0) throw new ToolContextUnavailableError("无法发现子智能体 LLM 路由，因为 `llm` 服务不可用");
	if (request.model !== void 0 && request.provider === void 0) throw new ToolArgsError(["`model` 需要 `provider`"]);
	if (request.provider === void 0) {
		const providers = llm.listProviders().filter((provider) => policy.routes.some((route) => route.provider === provider.id));
		return providers.length === 0 ? "（无 LLM 提供方）" : providers.map((provider) => `${provider.id} — ${provider.name}`).join("\n");
	}
	const allowedRoutes = policy.routes.filter((route) => route.provider === request.provider);
	const [firstRoute] = allowedRoutes;
	if (firstRoute === void 0) throw new SubagentError(`LLM 提供方 "${request.provider}" 不被当前子智能体模型选择设置所允许`, "MODEL_ROUTE_NOT_ALLOWED");
	const provider = registeredProvider(llm, policy, request.provider);
	if (request.model === void 0) {
		const models = selectionEnabled ? (await llm.listModels(provider.id)).filter((model) => allowedRoutes.some((route) => route.model === model.id)) : [await llm.resolveModelInfo(provider.id, firstRoute.model, signal)];
		signal.throwIfAborted();
		return models.length === 0 ? `（${provider.id} 没有已公布的模型）` : models.map((model) => modelLine(provider.id, model)).join("\n");
	}
	if (!allowedRoutes.some((route) => route.model === request.model)) throw new SubagentError(`子智能体 LLM 路由 "${provider.id}/${request.model}" 不被当前子智能体模型选择设置所允许`, "MODEL_ROUTE_NOT_ALLOWED");
	const model = await llm.resolveModelInfo(provider.id, request.model, signal);
	const efforts = model.reasoning?.efforts.map((effort) => `${effort.id}${model.reasoning?.defaultEffort === effort.id ? "（默认）" : ""} — ${effort.name}` + (effort.description === void 0 ? "" : `: ${effort.description}`)).join("\n") || "（无已公布的推理强度）";
	return `${modelLine(provider.id, model)}\n推理强度：\n${efforts}`;
}
/**
* Register discovery of the child models the Host setting authorizes.
* @param ctx - Context carrying the tool registry, LLM service, and optional Host model-selection setting.
*/
function registerListSubagentModels(ctx) {
	ctx.tools.register(defineTool({
		name: "list_subagent_models",
		host: "independent",
		description: "检查可用于显式子智能体模型选择的模型路由。不带参数：列出已授权的提供方。`provider`：该提供方已授权的模型。`provider` + `model`：该模型及其推理强度。",
		parameters: {
			provider: {
				type: "string",
				description: "无参数列表中的提供方 id。"
			},
			model: {
				type: "string",
				description: "精确的模型 id；需要同时提供 provider。"
			}
		},
		output: {
			schema: { type: "string" },
			render: (_args, result) => [{
				type: "text",
				text: result
			}]
		},
		isConcurrencySafe: () => true,
		execute(args, exec) {
			return listSubagentModels(ctx, {
				...hasText(args.provider) ? { provider: args.provider } : {},
				...hasText(args.model) ? { model: args.model } : {}
			}, exec);
		}
	}));
}
//#endregion
//#region lib/types/preset-selection.js
/** Deployment-owned preset choices for one delegation tool. */
/** Validates configured choices and resolves model input against the allowlist. */
var SubagentPresetSelection = class {
	config;
	constructor(config) {
		this.config = config;
		const { agentPreset, allowedAgentPresets } = config;
		if (allowedAgentPresets === void 0) return;
		if (new Set(allowedAgentPresets).size !== allowedAgentPresets.length) throw new Error("tool-subagent: allowedAgentPresets contains duplicate preset ids");
		if (agentPreset !== void 0 && !allowedAgentPresets.includes(agentPreset)) throw new Error("tool-subagent: agentPreset must be included in allowedAgentPresets");
	}
	/** Whether this tool requires the preset service and an independently composing provider. */
	get configured() {
		return this.config.agentPreset !== void 0 || this.config.allowedAgentPresets !== void 0;
	}
	/** Preset ids advertised in the model parameter. */
	get choices() {
		return this.config.allowedAgentPresets;
	}
	/** Model-visible selection and default guidance. */
	get description() {
		return `此子智能体的智能体预设。${this.config.agentPreset === void 0 ? "省略以继承父智能体当前的预设。" : `省略以使用 ${this.config.agentPreset}。`}`;
	}
	/**
	* Reject independent selection for providers that inherit conversation history or lack support.
	* @param provider - Currently registered delegation provider.
	*/
	assertProvider(provider) {
		if (this.configured && (!provider.capabilities.agentPreset || provider.inheritsParentContext)) throw new Error(`tool-subagent: provider "${provider.name}" does not support independent agent preset selection`);
	}
	/**
	* Validate model input and apply the deployment default.
	* @param request - Model-supplied tool arguments.
	* @returns Selected preset id, or omission to inherit the parent.
	* @throws {SubagentError} `PRESET_SELECTION_DISABLED` when this tool exposes no
	*   preset choice, or `PRESET_NOT_ALLOWED` when the id is outside the allowlist.
	*/
	resolve(request) {
		const id = request.agent_preset;
		if (id === void 0) return this.config.agentPreset;
		if (this.choices === void 0) throw new SubagentError("该工具实例已禁用 agent_preset 选择", "PRESET_SELECTION_DISABLED");
		if (typeof id !== "string" || !this.choices.includes(id)) throw new SubagentError(`agent_preset 必须是以下之一：${this.choices.join(", ")}`, "PRESET_NOT_ALLOWED");
		return id;
	}
};
//#endregion
//#region lib/types/index.js
/**
* Model-facing delegation through one configured `ctx.subagents` provider.
* Provider lifecycle controls tool registration and context-sensitive schema
* wording. Every delegation starts a managed activation and returns its child
* id; the subagent runtime owns result delivery and resource cleanup.
* @module @deepseek-ai/dsh-tool-subagent
*/
const name = "tool-subagent";
const inject = [
	"tools",
	"subagents",
	"systemPrompt"
];
/**
* Guidance section every delegation tool shares. Whichever registration the
* system prompt renders lists the delegation tools the viewing scope's
* registrations resolve.
*/
const DELEGATION_SECTION = "tool:subagent";
const Config = z.object({
	provider: z.string().required(),
	toolName: z.string().default("subagent"),
	modelSelection: z.boolean().default(false),
	modelDiscovery: z.boolean().default(false),
	agentOptions: z.object({
		provider: z.string(),
		model: z.string(),
		reasoningEffort: z.string().min(1),
		maxTokens: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER)
	}).default(void 0),
	agentPreset: z.string().min(1),
	allowedAgentPresets: z.array(z.string().min(1)).min(1).default(void 0),
	maxDepth: z.union([z.natural().max(Number.MAX_SAFE_INTEGER), z.const("provider-managed")])
});
/**
* Model-facing wording from the provider's conversation-history descriptor
* ({@link SubagentProvider.inheritsParentContext}).
* A fresh child needs a standalone prompt; a forked child already sees the
* conversation's completed turns — telling the model to restate everything
* (or, worse, that the child "does not see this conversation") would be false
* for a fork.
* @param inheritsConversation - whether the child's conversation is seeded
*   with the parent's completed turns; this says nothing about tool, service,
*   scope, or authority inheritance.
* @returns the tool `description` and the `prompt` parameter description.
*/
function providerWording(inheritsConversation) {
	if (inheritsConversation) return {
		description: "将任务委派给一个继承此对话的子智能体：该子智能体以到目前为止所有已完成的轮次为初始上下文（它看不到当前正在进行中的轮次）。当子任务需要基于此对话的上下文展开时使用——例如后续分析、评审、继续推进——这样工作本身不会消耗此对话的上下文。你收到的是它的结果，而不是它的中间步骤。",
		promptDescription: "给子智能体的任务。它已经能看到此对话中已完成的轮次，因此可以自由地基于这些轮次展开，只需说明新增的内容。"
	};
	return {
		description: "将一项独立完整的任务委派给子智能体（一个在自己的上下文中工作的独立智能体），以分担聚焦且独立的工作——调研、限定范围的实现、分析——这样就不会消耗此对话的上下文。子智能体返回的是其结果，而不是它的中间步骤。",
		promptDescription: "给子智能体的完整、独立的任务。它不共享此对话的上下文，因此请包含它需要的全部内容。"
	};
}
/**
* Install one delegation-tool composition.
* The owning composition shares its registrations across Agents; child startup resolves the selected preset.
* @param ctx - Context that owns the registrations.
* @param config - delegation-tool configuration.
*/
function apply(ctx, config) {
	for (const field of ["persona", "toolFilter"]) if (Object.hasOwn(config, field)) throw new Error(`tool-subagent: ${field} is no longer supported; configure persona and tool plugins in an Agent Preset and select it with agentPreset (spawn only)`);
	const presets = new SubagentPresetSelection(config);
	if (presets.configured && ctx.get("agentPresets") === void 0) throw new Error("tool-subagent: agent preset selection requires the agent-presets service");
	if (config.maxDepth !== "provider-managed") assertSubagentMaxDepth(config.maxDepth);
	const toolName = config.toolName ?? "subagent";
	const modelSelectionEnabled = config.modelSelection === true;
	const assertSubagentProviderConfiguration = (subagentProvider) => {
		presets.assertProvider(subagentProvider);
		if (ctx.subagents.resolveMaxDepth(config.maxDepth) !== void 0 && !subagentProvider.capabilities.depthLimit) throw new Error(`tool-subagent: provider "${subagentProvider.name}" cannot enforce maxDepth (no depthLimit capability) — set maxDepth: 'provider-managed' to leave the recursion budget to the provider`);
		if (config.agentOptions !== void 0 && !subagentProvider.capabilities.agentOptions) throw new Error(`tool-subagent: provider "${subagentProvider.name}" does not support child agentOptions`);
		if (modelSelectionEnabled && !subagentProvider.capabilities.agentOptions) throw new Error(`tool-subagent: provider "${subagentProvider.name}" does not support child model selection`);
	};
	ctx.on("subagent/provider-added", (subagentProvider) => {
		if (subagentProvider.name === config.provider) assertSubagentProviderConfiguration(subagentProvider);
	});
	const initialProvider = ctx.subagents.getProvider(config.provider);
	if (initialProvider !== void 0) assertSubagentProviderConfiguration(initialProvider);
	if (config.modelDiscovery === true) registerListSubagentModels(ctx);
	/**
	* Read the Host default child route for a call without route fields. It
	* replaces only parent inheritance: tool or provider route defaults win.
	*/
	const settingsDefaultRoute = (subagentProvider) => modelSelectionEnabled && subagentProvider.agentRouteDefaults === void 0 && config.agentOptions?.provider === void 0 && config.agentOptions?.model === void 0 ? ctx.get("subagentModelSelection")?.defaultRoute() : void 0;
	let mounted;
	const mount = (subagentProvider) => {
		assertSubagentProviderConfiguration(subagentProvider);
		const wording = providerWording(subagentProvider.inheritsParentContext);
		const providerRouteDefaults = subagentProvider.agentRouteDefaults;
		const providerSource = config.modelDiscovery === true ? " 请使用 `list_subagent_models` 列出的提供方 id。" : "";
		const definition = defineTool({
			name: toolName,
			host: "independent",
			guidance: {
				section: DELEGATION_SECTION,
				order: "TOOL_SUBAGENT",
				retirement: "子智能体委派工具已不再可用，其说明不再适用。",
				text: (available) => `在一条助手消息中同时用 ${available.map((name) => `\`${name}\``).join(" 或 ")} 启动相互独立的委派，并在它们运行期间继续做有用的工作。所有子智能体的并发上限为 ${ctx.subagents.maxActiveSubagents}。当只剩下等待它们的结果时，结束当前回合，不要休眠或轮询；下一个结果会开启新回合。在向用户给出最终答复之前，收集完成任务所需的子智能体结果。\n\nBash、格式化工具、代码生成器和脚本可能会在没有冲突检测的情况下覆盖并发编辑；请显式协调它们的更改。整合工作的智能体必须审查最终 diff 并运行相关测试。`
			},
			description: wording.description + " 此工具会启动一个独立管理的子智能体，并立即返回其名称。如果你在它完成时仍在线，运行时会自动送达其完成通知。除非子智能体在即将完成前给你发送了消息，否则该通知会包含其最终回答。" + (subagentProvider.continuable === true ? " 使用 `send_message` 可以在它运行时进行指导，或在它完成后继续与其对话。" : " 此外，此后端不接受后续消息。") + (modelSelectionEnabled && subagentProvider.inheritsParentContext ? " 更改路由可能会阻止提供方复用继承的对话前缀。" : ""),
			parameters: {
				description: {
					type: "string",
					required: true,
					description: "对被委派任务的简短描述（3-5 个词），用于显示。请使用用户当前请求所用的语言。"
				},
				name: {
					type: "string",
					description: "子智能体的可选短名称，在你创建的子智能体中必须唯一：由小写字母、数字和连字符组成，以字母开头，最多 32 个字符；lead 保留给根智能体。省略名称时默认为 agent-1、agent-2，依此类推。"
				},
				prompt: {
					type: "string",
					required: true,
					description: wording.promptDescription
				},
				...presets.choices === void 0 ? {} : { agent_preset: {
					type: "string",
					enum: [...presets.choices],
					description: presets.description
				} },
				...modelSelectionEnabled ? {
					provider: {
						type: "string",
						description: "子智能体的 LLM 提供方 id。仅当任务需要特定模型时才与 `model` 一同设置。" + providerSource
					},
					model: {
						type: "string",
						description: "该提供方内的模型 id；需要 `provider`。"
					},
					reasoning_effort: {
						type: "string",
						description: "推理强度 id；需要 `provider` 和 `model`。省略则使用该模型的默认推理强度。"
					}
				} : {}
			},
			output: {
				schema: {
					type: "object",
					additionalProperties: false,
					properties: {
						kind: {
							type: "string",
							required: true,
							const: "activation"
						},
						name: {
							type: "string",
							required: true
						}
					}
				},
				render: (_args, value) => [{
					type: "text",
					text: `已启动子智能体 ${value.name}`
				}],
				presentationMeta: (_args, value) => ({
					kind: value.kind,
					name: value.name
				})
			},
			isConcurrencySafe: () => true,
			async execute(args, exec) {
				const parent = exec.agent;
				if (!parent) throw new ToolContextUnavailableError("subagent 工具需要一个调用方智能体（exec.agent 为 undefined）");
				const agentPreset = presets.resolve(args);
				const modelRequest = delegationModelRequest(args);
				const settingsRoute = hasDelegationModelRequest(modelRequest) ? void 0 : settingsDefaultRoute(subagentProvider);
				const routes = modelSelectionEnabled && hasDelegationModelRequest(modelRequest) ? ctx.get("subagentModelSelection")?.allowedRoutes() : void 0;
				const modelSelectionPolicy = routes === void 0 ? void 0 : { routes };
				const parentOptions = parentAgentOptionsForDelegation(parent);
				const requiresRoutePreflight = hasDelegationModelRequest(modelRequest) || hasConfiguredLlmSelection(config.agentOptions) || settingsRoute !== void 0;
				const requestedChildAgentOptions = requestedAgentOptions(settingsRoute !== void 0 ? {
					...config.agentOptions,
					...settingsRoute,
					reasoningEffort: void 0
				} : requiresRoutePreflight && providerRouteDefaults !== void 0 ? {
					...providerRouteDefaults,
					...config.agentOptions
				} : config.agentOptions, modelRequest, modelSelectionEnabled, modelSelectionPolicy, parentOptions);
				if (subagentProvider.continuable !== true && requiresRoutePreflight) {
					const llm = ctx.get("llm");
					if (llm === void 0) throw new ToolContextUnavailableError("无法解析所选的子智能体 LLM 路由，因为 `llm` 服务不可用");
					const inheritParentReasoningEffort = providerRouteDefaults === void 0 && !hasDelegationModelRequest(modelRequest) && settingsRoute === void 0;
					await preflightChildLlmRoute(llm, parentOptions, requestedChildAgentOptions, exec.signal, inheritParentReasoningEffort);
					if (ctx.subagents.getProvider(config.provider) !== subagentProvider) throw new SubagentError(`解析子智能体 LLM 路由期间，子智能体提供方 "${config.provider}" 发生了变化；请重试委派`, "PROVIDER_CHANGED");
				}
				exec.signal.throwIfAborted();
				const maxDepth = ctx.subagents.resolveMaxDepth(config.maxDepth);
				const request = {
					prompt: [{
						type: "text",
						text: args.prompt
					}],
					parent,
					...agentPreset === void 0 ? {} : { agentPreset },
					...requestedChildAgentOptions !== void 0 ? { agentOptions: requestedChildAgentOptions } : {},
					...maxDepth !== void 0 ? { maxDepth } : {}
				};
				return {
					kind: "activation",
					name: (await ctx.subagents.startActivation({
						provider: config.provider,
						label: args.description,
						...args.name === void 0 ? {} : { name: args.name },
						...request,
						signal: exec.signal,
						delivery: "parent"
					})).name
				};
			}
		});
		mounted = {
			subagentProvider,
			definition,
			disposeTool: ctx.effect(() => ctx.tools.register(definition))
		};
	};
	ctx.on("subagent/provider-added", (subagentProvider) => {
		if (subagentProvider.name === config.provider && mounted === void 0) mount(subagentProvider);
	});
	ctx.on("subagent/provider-removed", (name) => {
		if (name !== config.provider || mounted === void 0) return;
		mounted.disposeTool();
		mounted = void 0;
	});
	const present = ctx.subagents.getProvider(config.provider);
	if (present !== void 0) mount(present);
	else ctx.logger.info(`subagent provider "${config.provider}" not registered yet; the "${config.toolName ?? "subagent"}" tool will register when it appears`);
	ctx.systemPrompt.context({
		name: `tool:${toolName}:depth`,
		order: ctx.systemPrompt.getContextOrder("SUBAGENT_DELEGATION"),
		text: (context) => {
			if (context.agent === void 0 || mounted === void 0) return "";
			const maxDepth = ctx.subagents.resolveMaxDepth(config.maxDepth);
			if (maxDepth === void 0) return "";
			const depth = delegationDepthOf(context.agent);
			if (depth < maxDepth) return "";
			return `\`${toolName}\` 的委派深度：当前 ${depth}，上限 ${maxDepth}，剩余层数 0。此深度下不要调用 \`${toolName}\`；请直接执行工作。`;
		}
	});
}
//#endregion
export { Config, apply, inject, name };
