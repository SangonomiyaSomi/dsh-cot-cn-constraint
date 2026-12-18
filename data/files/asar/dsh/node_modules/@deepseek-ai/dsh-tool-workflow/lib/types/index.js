/**
 * The model-facing `workflow` tool: run a JavaScript orchestration script that fans out
 * subagents, and return the script's final value. It owns the model-facing schema and run lifecycle; script
 * parsing, execution, caps, and cancellation live behind `ctx.workflowEngine`
 * (`@deepseek-ai/dsh-workflow`), so a hardened engine swaps in without touching what the model
 * sees. Foreground execution awaits `run.result` and always disposes the run; non-completed reasons
 * become tool errors. `run_in_background: true` instead registers the run as an owned `ctx.jobs` job
 * and returns its id immediately — the job's output ring streams live progress, and the run's value
 * arrives with the job's completion notice. Presentation is an args-only generic card
 * titled from `meta.name`. Explicit-ask usage guidance is registered as the tool's own prompt
 * section rather than deployment persona prose.
 * @module @deepseek-ai/dsh-tool-workflow
 */
import z from '@deepseek-ai/schemastery';
import { defineTool, ToolArgsError, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools';
import { WorkflowError } from '@deepseek-ai/dsh-workflow';
import { createWorkflowRecordMirror } from "./record.js";
export const name = 'tool-workflow';
export const inject = ['tools', 'workflowEngine', 'systemPrompt'];
export const Config = z.object({
    toolName: z.string().default('workflow'),
    maxResultChars: z.natural().min(1).default(50_000),
    enableRunInBackground: z.boolean().default(true),
});
/** Render a contained recording failure without trusting the thrown value. */
function renderRecordingError(error) {
    try {
        return String(error);
    }
    catch {
        return '[无法渲染的抛出值]';
    }
}
/**
 * Project active top-level workflow runs into their parent Sessions without
 * letting recording failure affect tool execution.
 */
function createWorkflowRecorder(ctx) {
    const active = new Map();
    const append = (session, type, data) => {
        // These four package-owned events are all log-only. Narrowing the generic
        // append face here discharges Session.append's conditional options tuple.
        const appendRecord = session.append.bind(session);
        try {
            appendRecord(type, data);
            return true;
        }
        catch (error) {
            ctx.logger.warn(`tool-workflow: disabled durable record after ${type} append failed: ${renderRecordingError(error)}`);
            return false;
        }
    };
    ctx.on('workflow/agent-start', (info, agent) => {
        const session = active.get(info.id);
        if (session === undefined)
            return;
        const data = {
            runId: info.id,
            seq: agent.seq,
            label: agent.label,
            ...agent.phase === undefined ? {} : { phase: agent.phase },
            childId: agent.childId,
        };
        if (!append(session, 'tool-workflow/agent-start', data))
            active.delete(info.id);
    });
    ctx.on('workflow/agent-end', (info, agent) => {
        const session = active.get(info.id);
        if (session === undefined)
            return;
        const data = {
            runId: info.id,
            seq: agent.seq,
            outcome: agent.outcome,
        };
        if (!append(session, 'tool-workflow/agent-end', data))
            active.delete(info.id);
    });
    return {
        start(session, run) {
            if (append(session, 'tool-workflow/run-start', { runId: run.id, name: run.meta.name })) {
                active.set(run.id, session);
            }
        },
        finish(runId, stopReason) {
            const session = active.get(runId);
            if (session !== undefined)
                append(session, 'tool-workflow/run-end', { runId, stopReason });
            active.delete(runId);
        },
        abandon: (runId) => { active.delete(runId); },
    };
}
/**
 * The script-authoring contract, embedded in the tool description: the hooks,
 * their exact semantics, and the supported schema subset. Parameter-level
 * rules live in the parameter descriptions.
 */
const DESCRIPTION = `运行一个 JavaScript 工作流脚本，大规模编排子智能体。适用于可分解为许多独立部分的工作——对多个文件进行审计、迁移、多角度研究、对发现进行对抗性验证——此类工作应把编排写成脚本，而不是逐轮委派。

脚本主体钩子：
- \`agent(prompt, opts?): Promise<any>\` — 运行一个子智能体直至完成。不使用 \`opts.schema\` 它解析为子智能体的最终文本；使用 \`opts.schema\` （以对象为根的 JSON Schema，仅使用 type/properties/required/additionalProperties/items/enum/const/oneOf）时，它解析为经过验证的对象。当子智能体失败时解析为 \`null\` （可使用以下方式过滤 \`.filter(Boolean)\`）。其他选项： \`label\` （显示名）、 \`phase\` （进度组），以及独立的 \`provider\`/\`model\` LLM 目标覆盖。
- \`pipeline(items, ...stages): Promise<any[]>\` — 让每个项独立地依次经过各个阶段，阶段之间没有屏障（多阶段工作优先使用）。每个阶段接收 \`(prev, item, index)\`. 某个阶段抛出异常时，该项（ITEM）会变为 \`null\` 并跳过其剩余阶段。
- \`parallel(thunks): Promise<any[]>\` — 并发运行零参数函数并等待它们全部（ALL）完成（这是屏障；仅当某个阶段确实需要所有先前结果一起使用时才使用）。抛出异常的 thunk 解析为 \`null\`.
- \`phase(title)\` — 开始一个进度阶段； \`log(message)\` —— 叙述进度； \`args\` —— 工具调用的 \`args\` 输入，原样呈现。

误用钩子（错误的参数、未知的选项、不受支持的 schema、超出上限）会终止整个脚本，而不是产生 \`null\`. 脚本没有文件系统、网络、定时器或 Node.js API；工作由智能体完成。`;
/** The pending-state card: a generic card titled by the workflow's meta name. */
function presentWorkflowCall(args) {
    return {
        card: 'generic',
        title: `workflow: ${args.meta.name}`,
        rawInput: args.script,
    };
}
/** The completed-state card: keep the pending title; render the result content as-is. */
function presentWorkflowResult(args, result) {
    void args;
    void result;
    return { card: 'generic' };
}
/** A non-`completed` stop reason means the script did not finish cleanly. */
function stopReasonError(result) {
    switch (result.stopReason) {
        case 'completed':
            return undefined;
        case 'cancelled':
            return new WorkflowError(`工作流运行已取消${result.error !== undefined ? ` (${result.error})` : ''}`, 'CANCELLED');
        case 'error':
            return new WorkflowError(`工作流运行失败：${result.error ?? '未知错误'}`, result.errorCode ?? 'RUN_FAILED');
        /* v8 ignore start -- defensive: WorkflowStopReason is a closed union, exhaustive by construction; a future variant fails here loudly */
        default:
            return new WorkflowError(`工作流运行异常结束 (${String(result.stopReason)})`, 'RUN_FAILED');
        /* v8 ignore stop */
    }
}
/**
 * Map a settled background run onto the job outcome vocabulary. A completed
 * run carries the rendered return value as the job's result; a
 * cancelled run leaves the detail to the registry's kill-reason merge (the
 * cancel reason it forwarded is the same string); an errored run fails with
 * the script's failure message.
 */
function jobOutcomeOf(result, name, maxChars) {
    switch (result.stopReason) {
        case 'completed':
            return {
                status: 'completed',
                detail: `${result.agentsStarted} 个子智能体`,
                result: renderResult(name, result.agentsStarted, result.value, maxChars),
            };
        case 'cancelled':
            return { status: 'killed' };
        case 'error':
            return { status: 'failed', detail: result.error ?? '未知错误' };
        /* v8 ignore start -- defensive: WorkflowStopReason is a closed union, exhaustive by construction; a future variant fails here loudly */
        default:
            return { status: 'failed', detail: `工作流运行异常结束 (${String(result.stopReason)})` };
        /* v8 ignore stop */
    }
}
/** Render the run's outcome text: the meta name, agent count, and the JSON value (capped). */
function renderResult(name, agentsStarted, value, maxChars) {
    // The engine returns JSON data (null for a valueless script), so stringify never yields undefined.
    const rendered = JSON.stringify(value, null, 2);
    const clipped = rendered.length > maxChars
        ? `${rendered.slice(0, maxChars)}\n… [已截断：还有 ${rendered.length - maxChars} 个字符]`
        : rendered;
    return `工作流 "${name}" 已完成（${agentsStarted} 个子智能体）。\n返回值：\n${clipped}`;
}
/**
 * Register a background run as an owned job. The engine run is started
 * inside the job starter with no tool-step signal — the run belongs to the
 * job, so a registry kill or owner teardown is what cancels it — and its
 * settlement is the job's settlement: dispose, stop the mirrors, then map the
 * stop reason onto the job outcome (a completed run's rendered return value
 * rides `result` to the model's first read after settlement).
 * @param ctx - plugin context (engine, optional jobs registry, logger).
 * @param args - the validated tool call.
 * @param parent - the calling agent; owns the job.
 * @param toolCall - creating invocation, including its root call.
 * @param recordsRun - whether this top-level call records durable run events.
 * @param deps - the tool's recorder/mirror taps and the render cap.
 * @returns the background result for the tool's output schema.
 */
function startBackgroundRun(ctx, args, parent, toolCall, recordsRun, deps) {
    const jobs = ctx.get('jobs');
    if (jobs === undefined) {
        throw new ToolContextUnavailableError('后台作业不可用：请加载 @deepseek-ai/dsh-jobs 和 @deepseek-ai/dsh-tool-jobs');
    }
    let run;
    const jobId = jobs.start({
        kind: 'workflow',
        label: args.meta.name,
        owner: parent.id,
        toolCall,
        run: (job) => {
            // A synchronous engine rejection (META_INVALID/SCRIPT_PARSE) propagates
            // out of the starter, so the registry registers nothing and the model
            // sees the violation list as an ordinary tool error.
            run = ctx.workflowEngine.start({
                script: args.script,
                meta: args.meta,
                ...args.args !== undefined ? { args: args.args } : {},
                parent,
            });
            deps.mirror.start(run.id, job);
            if (recordsRun)
                deps.recorder.start(parent.session, run);
            const done = run.result.then(async (result) => {
                try {
                    // Keep member listeners alive through disposal: an engine may
                    // synthesize cancelled member endings while reaching quiescence.
                    await run.dispose();
                }
                catch (error) {
                    // done must not reject; a failed disposal still has a settled result to report.
                    ctx.logger.warn(`background workflow run ${run.id} dispose failed: ${String(error)}`);
                }
                deps.mirror.stop(run.id);
                if (recordsRun) {
                    deps.recorder.finish(run.id, result.stopReason);
                    deps.recorder.abandon(run.id);
                }
                return jobOutcomeOf(result, args.meta.name, deps.maxResultChars);
            });
            return {
                cancel: (reason) => { run.cancel(reason ?? '后台工作流作业已被终止'); },
                done,
            };
        },
    });
    return { kind: 'background', jobId, runId: run.id };
}
export function apply(ctx, config) {
    // schemastery (the exported Config schema) has already filled the defaulted
    // fields; the assertion records that resolution, not a hidden fallback.
    const { toolName, maxResultChars, enableRunInBackground } = config;
    const recorder = createWorkflowRecorder(ctx);
    const mirror = createWorkflowRecordMirror(ctx);
    // Usage policy ships with the tool (the master convention: tool guidance
    // lives in tool plugins as prompt sections, not in the deployment persona).
    ctx.systemPrompt.section({
        name: `tool:${toolName}`,
        order: ctx.systemPrompt.getSectionOrder('TOOL_WORKFLOW'),
        text: `${toolName} 工具仅在用户明确要求工作流或大规模多智能体编排时使用：你需要编写一个 JavaScript 脚本（工具描述中说明了确切格式），通过多个阶段和结构化结果将工作分发给许多子智能体。对于一两个委派任务，优先使用普通 subagent 调用。`,
        retirement: `${toolName} 工具已不再可用，其说明不再适用。`,
    });
    ctx.tools.register(defineTool({
        name: toolName,
        host: 'independent',
        description: DESCRIPTION,
        parameters: {
            script: {
                type: 'string',
                required: true,
                description: '纯 JavaScript 主体，不是 TypeScript，且不含 `export const meta` 语句；允许顶层 await。'
                    + '以 `return <value>` 结束；可序列化为 JSON 的值是该工具的结果。',
            },
            meta: {
                type: 'object',
                additionalProperties: true,
                required: true,
                description: '工作流身份标识，纯 JSON，不是代码。',
                properties: {
                    name: { type: 'string', required: true, description: '简短的 kebab-case 工作流名称。' },
                    description: { type: 'string', required: true, description: '一行说明，描述该工作流的作用。' },
                    whenToUse: { type: 'string', description: '可选，说明该工作流何时适用。' },
                    phases: {
                        type: 'array',
                        description: '可选的阶段声明，由 phase() 调用按名称匹配。',
                        items: {
                            type: 'object',
                            additionalProperties: true,
                            properties: {
                                title: { type: 'string', required: true, description: '阶段标题，phase() 调用按精确字符串匹配。' },
                                detail: { type: 'string', description: '可选，一句话描述该阶段。' },
                                provider: { type: 'string', description: '可选，该阶段预期使用的 provider 覆盖。' },
                                model: { type: 'string', description: '可选，该阶段预期使用的 model 覆盖。' },
                            },
                        },
                    },
                },
            },
            args: {
                type: 'object',
                additionalProperties: true,
                description: '可选的 JSON 输入， `args` 全局变量暴露给脚本（将裸列表包装为字段，例如 {"files": [...]}）。',
            },
            ...enableRunInBackground ? {
                run_in_background: {
                    type: 'boolean',
                    description: '作为后台作业运行：立即返回作业 ID 而不是等待；返回值会随完成通知送达。',
                },
            } : {},
        },
        output: {
            schema: {
                oneOf: [
                    {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            kind: { type: 'string', required: true, const: 'background' },
                            jobId: { type: 'string', required: true },
                            runId: { type: 'string', required: true },
                        },
                    },
                    {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            kind: { type: 'string', required: true, const: 'foreground' },
                            runId: { type: 'string', required: true },
                            agentsStarted: { type: 'integer', required: true },
                            result: { type: 'json', required: true },
                        },
                    },
                ],
            },
            render: (args, value) => [{
                    type: 'text',
                    text: value.kind === 'background'
                        ? `workflow "${args.meta.name}" 已在后台启动，作业 ID 为 ${value.jobId}。其返回值会随完成通知送达；可用 job_output 查看，用 job_kill 停止。`
                        : renderResult(args.meta.name, value.agentsStarted, value.result, maxResultChars),
                }],
        },
        async execute(args, exec) {
            const parent = exec.agent;
            if (!parent) {
                // The loop sets `exec.agent` for every model-driven call; its absence
                // means a non-agent caller invoked the tool directly, which has no
                // parent to attribute the children to. Fail loud rather than guess.
                throw new ToolContextUnavailableError('workflow 工具需要调用方智能体（exec.agent 未定义）');
            }
            if (args.run_in_background === true) {
                if (!enableRunInBackground) {
                    // The schema omits the field when disabled, so the model corrects by omitting it.
                    throw new ToolArgsError(['此工具已禁用 run_in_background']);
                }
                // No pre-abort check here, unlike bash/pwsh: ToolRuntime re-reads the
                // caller signal right before execute(), and this branch reaches
                // jobs.start synchronously from there. The shell tools await a
                // sandbox escalation approval before registering, which is the window
                // their check covers.
                return startBackgroundRun(ctx, args, parent, { callId: exec.callId, rootCallId: exec.rootCallId }, exec.parent === undefined, {
                    recorder,
                    mirror,
                    maxResultChars,
                });
            }
            // Meta/body validation failures (META_INVALID/SCRIPT_PARSE) throw
            // synchronously here and become isError results via the registry — the
            // model sees the violation list and can correct the call.
            const run = ctx.workflowEngine.start({
                script: args.script,
                meta: args.meta,
                ...args.args !== undefined ? { args: args.args } : {},
                parent,
                signal: exec.signal,
            });
            const recordsRun = exec.parent === undefined;
            // The engine publishes member events after start() returns and this run record is active.
            if (recordsRun)
                recorder.start(parent.session, run);
            // Bridge the tool's abort signal to the run: if the parent step is aborted while the
            // script is in flight, cancel the whole run. The signal also enters the engine directly, but
            // this local bridge preserves the tool contract even if an implementation ignores it.
            const onAbort = () => { run.cancel('父步骤已中止'); };
            exec.signal.addEventListener('abort', onAbort, { once: true });
            let result;
            try {
                result = await run.result;
                const error = stopReasonError(result);
                if (error !== undefined) {
                    // Caller cancellation keeps the registry's AbortError identity; any
                    // other non-clean finish becomes a coded isError result. Report the
                    // reason, not partial output.
                    exec.signal.throwIfAborted();
                    throw error;
                }
                return {
                    kind: 'foreground',
                    runId: run.id,
                    agentsStarted: result.agentsStarted,
                    result: result.value,
                };
            }
            finally {
                exec.signal.removeEventListener('abort', onAbort);
                try {
                    // Keep member listeners alive through disposal: an engine may
                    // synthesize cancelled member endings while reaching quiescence.
                    await run.dispose();
                    if (recordsRun) {
                        /* v8 ignore next -- WorkflowRun.result never rejects by contract, so result is assigned before finally. */
                        if (result === undefined)
                            throw new WorkflowError('工作流运行结束时没有结果', 'RUN_FAILED');
                        recorder.finish(run.id, result.stopReason);
                    }
                }
                finally {
                    if (recordsRun)
                        recorder.abandon(run.id);
                }
            }
        },
        presentCall: args => presentWorkflowCall(args),
        presentResult: (args, result) => presentWorkflowResult(args, result),
    }));
}
//# sourceMappingURL=index.js.map