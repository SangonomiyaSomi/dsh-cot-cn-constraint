import z from '@deepseek-ai/schemastery';
import { FsError } from '@deepseek-ai/dsh-fs';
import { ToolArgsError, ToolContextUnavailableError, defineTool } from '@deepseek-ai/dsh-tools';
/** Stable Loader identity. */
export const name = 'tool-present';
/** Validated delivery limit. */
export const Config = z.object({
    maxFiles: z.number().default(8),
});
/** Services used by the scoped delivery tool. */
export const inject = ['tools', 'fs', 'agents', 'workingDirectory'];
/**
 * Register present with durable file references in its tool result.
 * @param ctx - agent-scoped services.
 * @param config - maximum files per call.
 */
export function apply(ctx, config) {
    if (!Number.isSafeInteger(config.maxFiles) || config.maxFiles < 1) {
        throw new Error('present requires a positive integer maxFiles');
    }
    const pending = new WeakMap();
    ctx.tools.register(defineTool({
        name: 'present',
        description: '声明现有文件为给用户的最终交付物。'
            + '宿主可能只会在你的回合结束后显示已呈现的文件，因此请在文件定稿后调用一次。'
            + '如果用户需要更早审阅文件（例如在某个等待其回答的工具调用之前），请改为在你的消息中提供链接。'
            + '当用户需要单独的文件时使用它，尤其是 Office 文档、电子表格和幻灯片；'
            + '如果最终回复本身已经足够，则优先使用最终回复。用户打开的是当前文件；这些文件的内容不会被复制。',
        parameters: {
            files: {
                type: 'array', required: true,
                // 4 is the recommended per-call count; `maxFiles` is the enforced ceiling above it.
                description: '通常是 1-2 个最重要的交付物；每次调用最多 4 个。',
                items: {
                    type: 'object', additionalProperties: false,
                    properties: {
                        path: { type: 'string', required: true, description: '现有常规文件的路径。相对路径基于会话工作目录解析。' },
                        description: { type: 'string', description: '给用户的简短描述。' },
                    },
                },
            },
        },
        output: {
            schema: {
                type: 'object', additionalProperties: false,
                properties: {
                    turn: { type: 'integer', required: true },
                    files: {
                        type: 'array', required: true,
                        items: {
                            type: 'object', additionalProperties: false,
                            properties: {
                                path: { type: 'string', required: true },
                                description: { type: 'string' },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => [{ type: 'text', text: value.files.map(file => `已呈现 ${file.path}`).join('\n') }],
        },
        async execute(args, exec) {
            if (exec.agent === undefined)
                throw new ToolContextUnavailableError('present 需要一个智能体会话');
            const boundary = ctx.agents.turnBoundaryOf(exec.agent.session);
            if (boundary.openTurnStartSeq === null)
                throw new ToolContextUnavailableError('present 需要一个进行中的回合');
            if (args.files.length === 0 || args.files.length > config.maxFiles)
                throw new ToolArgsError([`present 接受 1 到 ${config.maxFiles} 个文件`]);
            const cwd = await ctx.workingDirectory.ensure(exec.agent, exec.signal);
            const options = { cwd, signal: exec.signal };
            const files = [];
            for (const file of args.files) {
                if (file.path.trim().length === 0)
                    throw new ToolArgsError(['present 需要非空的文件路径']);
                const entry = await ctx.fs.lstat(file.path, { cwd }, exec.signal);
                if (entry !== undefined && entry.type !== 'file')
                    throw new FsError(`无法呈现 ${file.path}：不是常规文件`, 'FS_NOT_REGULAR_FILE');
                const target = await ctx.fs.resolve(file.path, options);
                const info = await ctx.fs.stat(target, exec.signal);
                if (info === undefined)
                    throw new FsError(`无法呈现 ${file.path}：未找到文件。请检查路径，必要时创建该文件，然后重试。`, 'FS_NOT_FOUND');
                if (info.type !== 'file')
                    throw new FsError(`无法呈现 ${file.path}：不是常规文件`, 'FS_NOT_REGULAR_FILE');
                files.push({ ...file, path: ctx.fs.processPath(target) });
            }
            exec.signal.throwIfAborted();
            pending.set(exec, { session: exec.agent.session, turn: boundary.lastTurn, files });
            return { turn: boundary.lastTurn, files };
        },
    }));
    ctx.on('tools/result', (exec, result) => {
        const delivery = pending.get(exec);
        pending.delete(exec);
        if (delivery === undefined || result.isError)
            return;
        const { session, turn, files } = delivery;
        session.append('deliverables/presented', {
            turn, callId: exec.callId, files,
        });
    });
}
//# sourceMappingURL=index.js.map