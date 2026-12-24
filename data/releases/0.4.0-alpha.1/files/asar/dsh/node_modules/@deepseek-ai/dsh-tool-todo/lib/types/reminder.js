/**
 * Advisory reminders for unfinished session todo lists that remain unchanged across model steps.
 * Activated by `dsh-tool-todo` when `config.reminder.enabled` is true.
 */
import { z as zod } from 'zod';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
/** Model-facing name of the Todo replacement tool. */
export const TODO_WRITE_TOOL_NAME = 'todo_write';
/** Default completed assistant messages required between Todo writes or reminders. */
export const DEFAULT_REMINDER_INTERVAL_STEPS = 64;
/** Default maximum character length for one complete model-visible reminder. */
export const DEFAULT_MAX_REMINDER_CHARS = 16 * 1024;
const REMINDER_SOURCE_NAME = 'todo-reminder';
const REMINDER_GUIDANCE = '有一份未完成的任务列表在工作继续进行期间保持不变。如果该列表仍然有用，'
    + '请在继续之前将它与实际进展核对。调用 `'
    + TODO_WRITE_TOOL_NAME
    + '`，并把 `todos` 设为'
    + '完整的替换数组：已完成的工作一完成就移到 `completed`，'
    + '当前正在进行的工作标记为 `in_progress`，后续工作保留为 `pending`。'
    + '当列表项不再匹配任务时，重建该数组。如果跟踪没有价值，'
    + '请用 `todos: []` 清空已记录的列表。不要将这条维护提示写入给用户的回复中。';
const REMINDER_PREFIX = [
    '<system-reminder>',
    REMINDER_GUIDANCE,
    '',
    '当前待办列表：',
].join('\n');
const REMINDER_SUFFIX = '</system-reminder>';
const TRUNCATION_NOTICE = '[此摘要之外的待办事项已省略；请重建或清空列表，不要猜测它们的内容]';
/** Minimum character cap required to retain fixed guidance and truncation marker. */
export const MIN_REMINDER_CHARS = [
    REMINDER_PREFIX,
    TRUNCATION_NOTICE,
    REMINDER_SUFFIX,
].join('\n').length;
/** Runtime zod schema for one {@link TodoItem} projection entry. */
export const todoItemSchema = zod.object({
    content: zod.string(),
    status: zod.union([zod.literal('pending'), zod.literal('in_progress'), zod.literal('completed')]),
});
const todoReminderStateSchema = zod.object({
    unfinishedTodos: zod.array(todoItemSchema).nullable(),
    assistantMessagesSinceAnchor: zod.number(),
});
function renderReminder(todos, maxChars) {
    const lines = todos.map((todo, index) => `${index + 1}. [${todo.status}] ${JSON.stringify(todo.content)}`);
    const complete = [REMINDER_PREFIX, ...lines, REMINDER_SUFFIX].join('\n');
    if (complete.length <= maxChars)
        return complete;
    const firstUnfinished = todos.findIndex(todo => todo.status !== 'completed');
    const before = lines.slice(0, firstUnfinished);
    const [anchor, ...after] = lines.slice(firstUnfinished);
    const kept = [];
    let chars = MIN_REMINDER_CHARS;
    const take = (line, prepend = false) => {
        const lineChars = `\n${line}`.length;
        if (chars + lineChars > maxChars)
            return false;
        if (prepend)
            kept.unshift(line);
        else
            kept.push(line);
        chars += lineChars;
        return true;
    };
    if (take(anchor)) {
        const adjacent = before.at(-1);
        if (adjacent !== undefined) {
            if (take(adjacent, true))
                before.pop();
            else
                before.length = 0;
        }
        for (const line of after) {
            if (!take(line))
                break;
        }
        for (const line of before.reverse()) {
            if (!take(line, true))
                break;
        }
    }
    return [REMINDER_PREFIX, ...kept, TRUNCATION_NOTICE, REMINDER_SUFFIX].join('\n');
}
/**
 * Register the host-only `todoReminder` projection unit and pre-step reminder injection.
 * @param ctx - plugin context carrying the tool registry, session projections, and agent events.
 * @param config - resolved interval and character-limit settings.
 * @returns when the projection registration is ready.
 */
export async function installTodoReminder(ctx, config) {
    const { intervalSteps: interval, maxReminderChars } = config;
    const projectionReady = ctx.sessionProjections.register({
        key: 'todoReminder',
        stateVersion: 1,
        stateSchema: todoReminderStateSchema,
        init: () => ({
            unfinishedTodos: null,
            assistantMessagesSinceAnchor: 0,
        }),
        apply: (state, event) => {
            if (event.type === 'todo/write') {
                const todos = event.data.todos;
                const unfinishedTodos = todos.some(todo => todo.status !== 'completed') ? todos : null;
                return {
                    unfinishedTodos,
                    assistantMessagesSinceAnchor: 0,
                };
            }
            if (event.type === 'user/message' && event.data.source.kind === REMINDER_SOURCE_NAME) {
                return state.assistantMessagesSinceAnchor === 0
                    ? state
                    : { ...state, assistantMessagesSinceAnchor: 0 };
            }
            if (event.type === 'assistant/message' && state.unfinishedTodos !== null) {
                return {
                    ...state,
                    assistantMessagesSinceAnchor: state.assistantMessagesSinceAnchor + 1,
                };
            }
            return state;
        },
    });
    // The outermost listener appends this snapshot after downstream pre-step context.
    ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
        const projectionHandle = await projectionReady;
        ctx.fiber.assertActive();
        const decision = await next();
        if (decision.kind === 'reject'
            || signal.aborted
            || ctx.tools.get(TODO_WRITE_TOOL_NAME, agent) === undefined)
            return decision;
        const schedule = projectionHandle.stateOf(agent.session);
        const todos = schedule.unfinishedTodos;
        if (todos === null || schedule.assistantMessagesSinceAnchor < interval)
            return decision;
        const text = renderReminder(todos, maxReminderChars);
        return {
            ...decision,
            messages: [
                ...decision.messages,
                createUserMessage({
                    content: [{ type: 'text', text }],
                    source: {
                        kind: REMINDER_SOURCE_NAME,
                        form: 'snapshot',
                        sections: [{ name: REMINDER_SOURCE_NAME, text }],
                    },
                }),
            ],
        };
    }, { prepend: true });
    await projectionReady;
}
//# sourceMappingURL=reminder.js.map