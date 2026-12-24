import { WorktreeError } from "@deepseek-ai/dsh-experimental-worktree";
import { ToolContextUnavailableError, defineTool } from "@deepseek-ai/dsh-tools";
//#region lib/types/index.js
/**
* Model tools for entering a Git worktree, which is created when no worktree has the requested name, and for
* returning to the source checkout, through the shared runtime.
*/
/** Cordis plugin name. */
const name = "tool-worktree";
/** Services required to register and execute the worktree tools. */
const inject = ["tools", "worktrees"];
/** Result fields of the worktree a Session entered; a created one adds `baseCommit`, and `branch` is absent on a detached HEAD. */
const ENTERED_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		path: {
			type: "string",
			required: true
		},
		branch: { type: "string" },
		baseCommit: { type: "string" },
		repositoryRoot: {
			type: "string",
			required: true
		},
		created: {
			type: "boolean",
			required: true
		}
	}
};
/** Result fields of the worktree a Session left: those of its creation, or of its entry. */
const EXITED_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		path: {
			type: "string",
			required: true
		},
		branch: { type: "string" },
		baseCommit: { type: "string" },
		repositoryRoot: {
			type: "string",
			required: true
		}
	}
};
/**
* Register enter_worktree and exit_worktree for model and PTC callers.
* @param ctx - tool registry and worktree runtime.
*/
function apply(ctx) {
	ctx.tools.register(defineTool({
		name: "enter_worktree",
		description: "将会话的工作目录切换到其所在检出的一个 Git worktree。若已存在名为 name 的 worktree，则按原样进入。否则会从本地提交、分支或标签创建一个新分支和 worktree，未提交的文件留在源检出中。exit_worktree 会返回源检出。",
		parameters: {
			name: {
				type: "string",
				description: "要进入的 worktree，也是新建 worktree 的分支名和检出目录名：几个由连字符连接的小写单词，用于描述任务，例如 fix-login-retry。省略则创建一个使用自动生成名称的 worktree。"
			},
			from: {
				type: "string",
				description: "新建 worktree 的起点：本地提交、分支或标签。默认为 HEAD；不会执行 fetch。worktree 已存在时会失败。"
			}
		},
		output: {
			schema: ENTERED_SCHEMA,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		async execute({ name, from }, exec) {
			if (exec.agent === void 0) throw new ToolContextUnavailableError("enter_worktree 需要调用方智能体");
			if (name !== void 0 && from === void 0) try {
				return {
					...await ctx.worktrees.enter(exec.agent, { name }, exec.signal),
					created: false
				};
			} catch (error) {
				if (!(error instanceof WorktreeError && error.code === "WORKTREE_NOT_FOUND")) throw error;
			}
			const request = {
				...name === void 0 ? {} : { name },
				...from === void 0 ? {} : { from }
			};
			return {
				...await ctx.worktrees.create(exec.agent, request, exec.signal),
				created: true
			};
		},
		presentCall: (args) => ({
			card: "generic",
			title: "enter_worktree",
			rawInput: args
		})
	}));
	ctx.tools.register(defineTool({
		name: "exit_worktree",
		description: "将会话的工作目录从当前所在的 worktree 切回进入该 worktree 之前的检出，并报告离开的 worktree。该 worktree 及其分支会保留。",
		parameters: {},
		output: {
			schema: EXITED_SCHEMA,
			render: (_args, value) => [{
				type: "text",
				text: JSON.stringify(value)
			}]
		},
		async execute(_args, exec) {
			if (exec.agent === void 0) throw new ToolContextUnavailableError("exit_worktree 需要调用方智能体");
			return ctx.worktrees.exit(exec.agent, exec.signal);
		},
		presentCall: (args) => ({
			card: "generic",
			title: "exit_worktree",
			rawInput: args
		})
	}));
}
//#endregion
export { apply, inject, name };
