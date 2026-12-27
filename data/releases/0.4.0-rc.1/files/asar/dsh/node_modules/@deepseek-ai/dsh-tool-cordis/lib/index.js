import { ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
//#region lib/types/present.js
/**
* Render a provider directory or one exact query.
* @param args - Optional query target.
* @returns replay-safe generic call presentation.
*/
function presentInspectCall(args) {
	return {
		card: "generic",
		kind: "read",
		title: args.query === void 0 ? "List Cordis Inspect Providers" : `Query Cordis ${args.query.platform} ${args.query.provider}.${args.query.method}`
	};
}
//#endregion
//#region lib/types/index.js
const name = "tool-cordis";
const inject = ["tools", "cordisInspect"];
function requireAgent(exec) {
	if (exec.agent === void 0) throw new ToolContextUnavailableError("Cordis 检查需要由 Agent 支持的会话");
	return exec.agent;
}
/** Register runtime inspection over the Host providers that the Cordis host runner registers once per process.
* @param ctx Agent-scoped registration context.
*/
function apply(ctx) {
	ctx.tools.register(defineTool({
		name: "cordis_inspect",
		host: "independent",
		description: "在编写或配置插件之前检查运行时 API。省略 query 可发现提供者、方法和输入 schema；然后从该目录查询具体条目。只读：不能调用业务 Service 方法或修改运行时。客户端查询需要已连接的页面。",
		parameters: { query: {
			type: "object",
			additionalProperties: false,
			properties: {
				platform: {
					type: "string",
					required: true,
					enum: ["host", "client"],
					description: "提供者平台。"
				},
				provider: {
					type: "string",
					required: true,
					description: "目录中的提供者 ID。"
				},
				method: {
					type: "string",
					required: true,
					description: "目录中的方法名。"
				},
				input: {
					type: "json",
					description: "符合该方法输入 schema 的参数。"
				}
			}
		} },
		output: {
			schema: { type: "json" },
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value, null, 2)
			}]
		},
		isConcurrencySafe: () => true,
		async execute({ query }, exec) {
			if (query === void 0) return { providers: ctx.cordisInspect.list() };
			const data = await ctx.cordisInspect.query(query.platform, query.provider, query.method, query.input, requireAgent(exec), exec.signal);
			return {
				platform: query.platform,
				provider: query.provider,
				method: query.method,
				data
			};
		},
		presentCall: presentInspectCall
	}));
}
//#endregion
export { apply, inject, name };
