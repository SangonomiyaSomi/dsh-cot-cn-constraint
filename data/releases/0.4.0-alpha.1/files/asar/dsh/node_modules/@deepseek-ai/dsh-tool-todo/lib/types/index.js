/**
 * Model-facing whole-list replacement. Each call appends a `todo/write` snapshot to the calling
 * agent's session; replay is last-write-wins, and UIs render from session events. A non-agent
 * caller has no owning list and is rejected. Named exports preserve loader injection metadata.
 * @module @deepseek-ai/dsh-tool-todo
 */
import z from '@deepseek-ai/schemastery';
import { z as zod } from 'zod';
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools';
import { DEFAULT_MAX_REMINDER_CHARS, DEFAULT_REMINDER_INTERVAL_STEPS, installTodoReminder, MIN_REMINDER_CHARS, TODO_WRITE_TOOL_NAME, todoItemSchema, } from "./reminder.js";
export const name = 'tool-todo';
export const inject = ['tools', 'sessionProjections'];
/** The valid {@link TodoItem} statuses, as a runtime set for input narrowing. */
const STATUSES = ['pending', 'in_progress', 'completed'];
/** Schemastery configuration for the todo tool consumer. */
export const Config = z.object({
    allowParallelInProgress: z.boolean().required(),
    reminder: z.object({
        enabled: z.boolean().default(false),
        intervalSteps: z.number()
            .step(1)
            .min(1)
            .max(Number.MAX_SAFE_INTEGER)
            .default(DEFAULT_REMINDER_INTERVAL_STEPS),
        maxReminderChars: z.number()
            .step(1)
            .min(MIN_REMINDER_CHARS)
            .max(Number.MAX_SAFE_INTEGER)
            .default(DEFAULT_MAX_REMINDER_CHARS),
    }).default({}),
});
const DESCRIPTION_HEAD = '记录并更新任务列表，用于规划多步骤工作并展示进度；琐碎的单步骤 '
    + '任务请跳过。开始前为每个具体步骤添加一项待办。';
const DESCRIPTION_PARALLEL = '只要还有后续工作，就让正在处理的待办保持 `in_progress`；只有在工作并行进行时才允许多个待办处于该状态。';
const DESCRIPTION_SINGLE = '只要还有后续工作，就只让一个待办保持 `in_progress`。';
const DESCRIPTION_TAIL = '每个待办一完成就立即标记为 `completed`。';
/**
 * The model-facing description for one activation. The active-status clause is the only part that
 * varies, because it is the only instruction the parallel policy changes.
 * @param allowParallel - whether several todos may be `in_progress` at once.
 * @returns the composed tool description.
 */
function describe(allowParallel) {
    return DESCRIPTION_HEAD
        + (allowParallel ? DESCRIPTION_PARALLEL : DESCRIPTION_SINGLE)
        + DESCRIPTION_TAIL;
}
/**
 * Validate the value constraints the ParameterSchemaSpec can't express and build the canonical {@link
 * TodoItem}[]: trimmed non-empty unique content, and at most one `in_progress` item unless the
 * deployment allows parallel work. The registry has already enforced the status enum and rejected
 * unknown item keys (`additionalProperties: false` — the logged snapshot must equal what the model
 * believes it wrote, so a nested/extended item shape fails loud at the schema boundary instead of
 * silently flattening); the cast below records that guarantee.
 * @param raw - the model-supplied list, already schema-checked.
 * @param allowParallel - whether several items may be `in_progress` at once.
 * @returns the canonical list.
 */
function toTodoList(raw, allowParallel) {
    const todos = [];
    const seen = new Set();
    let active = 0;
    for (const [index, item] of raw.entries()) {
        const content = item.content.trim();
        if (content.length === 0) {
            throw new ToolArgsError([`todos[${index}].content 必须是非空字符串`]);
        }
        if (seen.has(content)) {
            throw new ToolArgsError([`todos[${index}].content 与 ${JSON.stringify(content)} 重复`]);
        }
        seen.add(content);
        if (item.status === 'in_progress')
            active++;
        todos.push({ content, status: item.status });
    }
    if (!allowParallel && active > 1) {
        throw new ToolArgsError([`最多只能有一个任务处于 in_progress 状态（实际为 ${active} 个）`]);
    }
    return todos;
}
/** Wire payload schema of the `todos` projection (whole list or pre-first-write null). */
const todosProjectionSchema = zod.union([
    zod.array(todoItemSchema),
    zod.null(),
]);
/**
 * Register the `todo_write` tool on `ctx.tools` and the `todos` unit on
 * `ctx.sessionProjections`.
 * @param ctx - registrant context carrying the tool and session-projection registries.
 * @param config - deployment's explicit todo policy.
 * @returns when the plugin is ready.
 */
export async function apply(ctx, config) {
    const allowParallel = config.allowParallelInProgress;
    // Standing-plan fold: latest whole todo/write list, cleared by the next
    // turn/start (turn/end keeps the finished checklist visible); null before the
    // first write or after a later turn begins; every other event returns the
    // same state reference.
    await ctx.sessionProjections.register({
        key: 'todos',
        stateSchema: todosProjectionSchema,
        init: () => null,
        apply: (state, event) => {
            if (event.type === 'todo/write')
                return event.data.todos;
            if (event.type === 'turn/start')
                return null;
            return state;
        },
        wire: { viewSchema: todosProjectionSchema, view: state => state, summary: false },
        stateVersion: 2,
    });
    ctx.tools.register(defineTool({
        name: TODO_WRITE_TOOL_NAME,
        host: 'independent',
        description: describe(allowParallel),
        parameters: {
            todos: {
                type: 'array',
                required: true,
                description: '完整的任务列表，会替换之前的任何列表。',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        content: { type: 'string', required: true, description: '任务内容——一句简短的祈使句。' },
                        status: {
                            type: 'string',
                            required: true,
                            enum: [...STATUSES],
                            description: 'pending（尚未开始）| in_progress（进行中）| completed（已完成）。',
                        },
                    },
                },
            },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    todos: {
                        type: 'array',
                        required: true,
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                content: { type: 'string', required: true },
                                status: { type: 'string', required: true, enum: [...STATUSES] },
                            },
                        },
                    },
                    counts: {
                        type: 'object',
                        additionalProperties: false,
                        required: true,
                        properties: {
                            pending: { type: 'integer', required: true },
                            inProgress: { type: 'integer', required: true },
                            completed: { type: 'integer', required: true },
                        },
                    },
                },
            },
            render: (_args, value) => [{
                    type: 'text',
                    text: `已更新待办列表：${value.counts.pending} 个 pending，${value.counts.inProgress} 个 in_progress，${value.counts.completed} 个 completed。`,
                }],
        },
        execute(args, exec) {
            const todos = toTodoList(args.todos, allowParallel);
            if (!exec.agent) {
                // The list is per-agent-session state; a non-agent caller (no owning
                // session) has nowhere to write it. Reject rather than silently no-op.
                throw new ToolContextUnavailableError('todo_write 需要一个归属它的智能体会话');
            }
            exec.agent.session.append('todo/write', { todos });
            const count = (status) => todos.filter(t => t.status === status).length;
            return Promise.resolve({
                todos: todos.map(todo => ({ content: todo.content, status: todo.status })),
                counts: {
                    pending: count('pending'),
                    inProgress: count('in_progress'),
                    completed: count('completed'),
                },
            });
        },
        presentCall: args => ({ card: 'generic', title: 'Update todo list', kind: 'other', rawInput: args.todos }),
    }));
    const reminder = config.reminder;
    if (reminder.enabled) {
        await installTodoReminder(ctx, reminder);
    }
}
//# sourceMappingURL=index.js.map