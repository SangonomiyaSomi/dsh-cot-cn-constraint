import { Service } from "@deepseek-ai/cordis";
import { NamedEntries, ScopedLayers, createScope, scopeOf } from "@deepseek-ai/dsh-scope";
import { ToolArgsError, defineTool } from "@deepseek-ai/dsh-tools";
//#region lib/types/render.js
/**
* Resource-result projection keeps binary payloads out of model history.
*
* @module @deepseek-ai/dsh-mcp-resources
*/
/**
* Render resource JSON while retaining raw binary data only for programmatic callers.
* @param server - configured server attribution.
* @param value - canonical resource result.
* @returns attributed text with binary payload descriptions.
*/
function renderResourceResult(server, value) {
	return [{
		type: "text",
		text: `MCP 服务器: ${server}\n${JSON.stringify(value, (key, item) => {
			if (key === "blob" && typeof item === "string") return `[二进制资源: ${item.length} 个 base64 字符; 可供编程调用方使用]`;
			return item;
		})}`
	}];
}
//#endregion
//#region lib/types/tools.js
/**
* Three shared tools adapt model arguments to scoped resource operations.
*
* @module @deepseek-ai/dsh-mcp-resources
*/
const listParameters = {
	server: {
		type: "string",
		required: true,
		description: "已配置的 MCP 服务器名称。"
	},
	cursor: {
		type: "string",
		description: "此服务器返回的续传游标。"
	}
};
const output = {
	schema: { type: "json" },
	render: (args, value) => renderResourceResult(args.server, value)
};
/**
* Register resource operations in the consumer's tool scope.
* @param ctx - context owning the tool registrations.
* @param request - caller-aware resource operation.
* @returns the effect disposer that removes all three tools synchronously.
*/
function registerResourceTools(ctx, request) {
	return ctx.effect(function* () {
		yield ctx.tools.register(defineTool({
			name: "list_mcp_resources",
			description: "列出某个 MCP 服务器可用的资源。",
			parameters: listParameters,
			output,
			isConcurrencySafe: () => true,
			execute: (args, exec) => request(args.server, {
				method: "resources/list",
				...args.cursor === void 0 ? {} : { cursor: args.cursor }
			}, exec)
		}));
		yield ctx.tools.register(defineTool({
			name: "list_mcp_resource_templates",
			description: "列出某个 MCP 服务器的参数化资源 URI 模板。",
			parameters: listParameters,
			output,
			isConcurrencySafe: () => true,
			execute: (args, exec) => request(args.server, {
				method: "resources/templates/list",
				...args.cursor === void 0 ? {} : { cursor: args.cursor }
			}, exec)
		}));
		yield ctx.tools.register(defineTool({
			name: "read_mcp_resource",
			description: "按 URI 从指定名称的服务器读取一个 MCP 资源。请使用已列出的 URI 或展开后的资源模板。",
			parameters: {
				server: listParameters.server,
				uri: {
					type: "string",
					required: true,
					description: "要读取的资源 URI。"
				}
			},
			output,
			isConcurrencySafe: () => true,
			execute: (args, exec) => request(args.server, {
				method: "resources/read",
				uri: args.uri
			}, exec)
		}));
	}, "mcpResources.resourceTools");
}
//#endregion
//#region lib/types/index.js
/**
* Scoped MCP resource providers and the shared model-facing resource tools.
*
* @module @deepseek-ai/dsh-mcp-resources
*/
var ResourceLayer = class {
	servers = new NamedEntries((name) => /* @__PURE__ */ new Error(`MCP resource server "${name}" is already registered in this scope`));
	disposeTools;
	isEmpty() {
		return this.servers.isEmpty();
	}
};
/** Scoped resource access plus three tools shared by configured MCP servers. */
var McpResourceRuntime = class extends Service {
	/** Tool registry required by the resource consumer. */
	static inject = ["tools"];
	layers = new ScopedLayers(() => new ResourceLayer(), () => void 0);
	/** Shared tool registrations outlive any one server's registering context. */
	selfCtx;
	constructor(ctx) {
		super(ctx, "mcpResources");
		this.selfCtx = ctx;
		ctx.inject(["systemPrompt"], (inner) => {
			inner.systemPrompt.section({
				name: "mcp-resource-servers",
				order: inner.systemPrompt.getSectionOrder("MCP_SERVERS"),
				interpolate: false,
				text: ({ scope }) => {
					const names = [...this.layers.merge(scope, (layer) => layer.servers).keys()].sort();
					return names.length === 0 ? "" : `## MCP 资源服务器

请使用 list_mcp_resources、list_mcp_resource_templates 或 read_mcp_resource，并将以下名称之一作为 server 参数传入：${JSON.stringify(names)}。`;
				},
				retirement: "mcp-resource-servers 的指令不再适用。"
			});
		});
	}
	/**
	* Register one server and expose resource tools while that scope has providers.
	* @param server - configured server name, unique in this scope.
	* @param provider - connection-owned resource operations.
	* @returns the effect disposer for this exact registration.
	*/
	register(server, provider) {
		const ctx = this.ctx;
		const scope = scopeOf(ctx);
		return ctx.effect(function* () {
			let disposal;
			yield () => disposal;
			yield this.layers.effect(ctx, (layer) => {
				const first = layer.servers.isEmpty();
				const remove = layer.servers.insert(server, provider);
				try {
					if (first) layer.disposeTools = this.registerTools(scope);
				} catch (error) {
					remove();
					throw error;
				}
				return () => {
					remove();
					if (layer.servers.isEmpty()) disposal = layer.disposeTools();
				};
			}, { label: `mcpResources.provider(${server})` });
		}.bind(this), `mcpResources.register(${server})`);
	}
	/** Own one scope's tools independently of its configured server plugins. */
	registerTools(scope) {
		const ctx = this.selfCtx;
		return ctx.effect(function* () {
			let toolCtx = ctx;
			if (scope !== void 0) {
				const owned = createScope(ctx, scope);
				yield owned.rawDispose;
				toolCtx = owned.ctx;
			}
			yield registerResourceTools(toolCtx, (server, request, exec) => this.request(server, request, exec));
		}.bind(this), "mcpResources.tools");
	}
	/** Resolve the caller-visible server before starting any network operation. */
	request(server, request, exec) {
		const provider = this.layers.merge(exec.agent, (layer) => layer.servers).get(server);
		if (!provider) throw new ToolArgsError([`server: MCP 资源服务器 "${server}" 在当前智能体的作用域中不可用`]);
		return provider.request(request, exec);
	}
};
//#endregion
export { McpResourceRuntime, McpResourceRuntime as default };
