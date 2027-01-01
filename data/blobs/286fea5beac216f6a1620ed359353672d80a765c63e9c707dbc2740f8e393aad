/**
 * Shared program transport. Programs call their admitted tools through nested
 * executions scheduled under the native concurrency contract; each sub-dispatch
 * is logged for reconstruction, while only the outer curated result enters model
 * history.
 * @module
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { isDeepStrictEqual } from 'node:util';
import { symbols } from '@deepseek-ai/cordis';
import { brandString } from '@deepseek-ai/dsh-brand';
import { extractTextContent } from '@deepseek-ai/dsh-llm/message';
import { createUserMessage, HarnessError, resolveImageAttachmentAccess } from '@deepseek-ai/dsh-llm';
import { errorMessage } from '@deepseek-ai/dsh-error';
import { PtcImage, PtcInspectableValue } from '@deepseek-ai/dsh-ptc-runtime';
import { approveEscalation, ESCALATION_TARGETS, validateEscalationArgs } from '@deepseek-ai/dsh-sandbox';
import { deepFreeze, snapshotJsonValue } from '@deepseek-ai/dsh-util-values';
import { defineTool, parameterSchemaSpecToJsonSchema, projectToolSchema, RUN_CODE_NAME, TOOL_ABORTED, ToolArgsError, ToolContextUnavailableError, } from '@deepseek-ai/dsh-tools';
import { scopeTarget } from '@deepseek-ai/dsh-scope';
import { WorkspaceRootChanged } from "./ptc-calls.js";
import { CodeRunFailedError, ToolCallLimitExceededError } from "./errors.js";
import { substituteProgramImages } from "./program-images.js";
/** The model-facing name of the PTC mode tool. */
export { RUN_CODE_NAME };
/** Keep tool-call rules here; the runtime owns evaluation syntax and state retention. */
function runCodeFlavor(language, outputInstruction, execution = {
    programDescription: '要执行的程序',
    codeDescription: `要执行的 ${language} 程序，请遵循本工具的执行说明。`,
}) {
    return {
        description: `针对可用工具执行一个 ${language} 程序。需要两个必需参数：`
            + `\`code\`（${execution.programDescription}），以及 \`description\`, 简短概括该程序的作用。`
            + '请按系统提示中的声明，以 `await tools.name(args)` 的方式调用工具。'
            + outputInstruction,
        codeDescription: execution.codeDescription,
    };
}
const TYPESCRIPT_OUTPUT_INSTRUCTION = '使用 inspect(...values) 显示选定的文本和图像。';
const TYPESCRIPT_FLAVOR = runCodeFlavor('TypeScript', TYPESCRIPT_OUTPUT_INSTRUCTION);
const TYPESCRIPT_FUNCTION_FLAVOR = runCodeFlavor('TypeScript', TYPESCRIPT_OUTPUT_INSTRUCTION, {
    programDescription: '异步函数的函数体（仅可擦除语法；顶层 `await` 和 `return` 可用)',
    codeDescription: '程序：异步 TypeScript 函数的函数体。',
});
/**
 * Read the active runtime, rejecting missing providers and unsupported languages.
 * @param ctx - registry context containing the runtime provider.
 * @returns the mounted TypeScript provider.
 */
export function requirePtcRuntime(ctx) {
    const runtime = ctx.get('ptcRuntime');
    if (runtime === undefined) {
        throw new ToolContextUnavailableError('dsh-tools: "ptc" 模式需要 PTC 运行时——请加载 ctx.ptcRuntime 的实现（例如 @deepseek-ai/dsh-ptc-runtime-node），或加载 @deepseek-ai/dsh-tool-registry-native');
    }
    return requireRuntimeLanguage(runtime);
}
/**
 * Reject providers whose source language the registry cannot present.
 * @param runtime - Mounted or explicitly supplied provider.
 * @returns The supported provider.
 * @throws ToolContextUnavailableError for a language other than TypeScript.
 */
export function requireRuntimeLanguage(runtime) {
    if (runtime.language !== 'typescript') {
        throw new ToolContextUnavailableError(`dsh-tools: 不支持的 PTC 运行时语言 ${JSON.stringify(runtime.language)}；请使用 TypeScript 提供方（language: "typescript"）`);
    }
    return runtime;
}
/** The shared UI-label description for the static spec and program-format-aware parameters getter. */
const RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION = '用主动语态清晰、简洁地描述该程序的作用，'
    + '5-10 个词（显示在 UI 中）。'
    + '示例："Count TODO markers across packages"；'
    + '"Read failing test and its fixture"；"Rename config key in every cordis.yml"。';
const RUN_CODE_CONTROLS = {
    timeoutMs: { type: 'number', description: '以毫秒为单位的正数耗时预算，不超过部署上限。' },
    sandbox_permissions: { type: 'string', enum: [...ESCALATION_TARGETS], description: '本次完整程序执行使用更宽的沙箱模式；需要理由并获得批准。' },
    justification: { type: 'string', description: '本次完整程序需要更宽访问权限的原因，供用户审批时查看。使用用户当前请求所用的语言。' },
};
function controlParameters(runtime) {
    return {
        ...runtime.timeout === undefined ? {} : {
            timeoutMs: { ...RUN_CODE_CONTROLS.timeoutMs,
                description: `以毫秒为单位的正数耗时预算，包括嵌套工具调用和审批等待时间。默认 ${runtime.timeout.defaultMs}；上限为 ${runtime.timeout.maxMs}。设为 0 不会禁用超时。` },
        },
        ...runtime.sandboxMode === undefined ? {} : {
            sandbox_permissions: RUN_CODE_CONTROLS.sandbox_permissions,
            justification: RUN_CODE_CONTROLS.justification,
        },
    };
}
function escalationGuidance(mode) {
    return mode === undefined ? ''
        : ' 沙箱提权仅批准本次完整程序执行一次。嵌套工具保留各自的策略和审批要求。只有在出现拒绝证据后才请求更宽访问权限。先前的操作效果可能已经完成：在显式重试前请先检查它们。程序绝不会自动重放。';
}
/** Match schema text to the runtime program syntax. */
function resolveFlavor(runtime) {
    return runtime.programFormat === 'function-body' ? TYPESCRIPT_FUNCTION_FLAVOR : TYPESCRIPT_FLAVOR;
}
/**
 * Snapshot one binding call's argument as lossless JSON, then snapshot that
 * detached value again so dispatch and logging stay independent without
 * reintroducing structured-clone's platform-specific nesting limit.
 */
function jsonNormalizeArgs(value) {
    let snapshot;
    try {
        snapshot = snapshotJsonValue(value);
    }
    catch (error) {
        throw new Error(`工具参数必须是可无损转换的 JSON：${error instanceof Error ? error.message : String(error)}`);
    }
    if (snapshot === undefined) {
        throw new Error('工具参数必须是可无损转换的 JSON（调用工具时使用参数对象，例如 `{}`）');
    }
    const logged = snapshotJsonValue(snapshot);
    /* v8 ignore next -- snapshot is already a detached lossless JSON value. */
    if (logged === undefined) {
        throw new Error('工具参数无法分离以进行持久化日志记录');
    }
    return { dispatched: snapshot, logged };
}
/** Whether a rejection is the caller's cancellation rather than a failure of its own. */
function isCancellation(error, signal) {
    return signal.aborted && (error === signal.reason || (error instanceof Error && error.name === 'AbortError'));
}
/** Render captured text, selected images, and the applied file policy in emission order. */
function renderRunOutput(value, guidance, output = value.logs.map(text => ({ type: 'text', text })), toolName) {
    const content = [];
    const appendText = (text) => { if (text.length > 0)
        content.push({ type: 'text', text }); };
    const remaining = [];
    for (const block of output) {
        if (block.type === 'text')
            remaining.push(block.text);
        else {
            appendText(remaining.join(''));
            remaining.length = 0;
            content.push(block);
        }
    }
    appendText(remaining.join(''));
    const details = [];
    if (value.outputTruncated)
        details.push('程序已完成。输出已被截断；请读取当前状态以获取缺失信息，不要重复已完成的动作。');
    if (value.sandbox?.enforcement === 'partial')
        details.push('此主机上的文件沙箱强制执行不完整。');
    if (value.sandbox?.denied)
        details.push(`${value.sandbox.mode} 文件沙箱拒绝了一项操作。${guidance}`);
    appendText(details.filter(text => text.length > 0).join('\n'));
    return content.length > 0 ? content : [{ type: 'text', text: `（${toolName} 已完成，无输出）` }];
}
/** Unowned programs do not require Session directory state. */
async function resolveWorkingDirectory(ctx, exec) {
    if (exec.agent === undefined)
        return undefined;
    const directories = ctx.get('workingDirectory');
    if (directories === undefined)
        throw new ToolContextUnavailableError('dsh-tools: 带 Agent 的 run_code 需要 workingDirectory');
    return directories.ensure(exec.agent, exec.signal);
}
// A program can be unregistered and replaced while its Agent is still alive.
const retainedPrograms = Symbol('PTC retained programs');
function retainedProgram(agent, name, initiallyPending) {
    let programs = agent[retainedPrograms];
    if (programs === undefined) {
        programs = new Map();
        agent[retainedPrograms] = programs;
    }
    const existing = programs.get(name);
    if (existing !== undefined)
        return existing;
    const state = { runtimes: new WeakSet(), pending: initiallyPending };
    programs.set(name, state);
    agent.ctx.on('ptc-runtime/state-lost', ({ runtime, owner }) => {
        if (owner === agent && state.runtimes.has(runtime))
            state.pending = true;
    });
    agent.ctx.on('session/event', (session, event) => {
        if (session !== agent.session || event.type !== 'user/message' || event.data.id !== state.proposed)
            return;
        state.pending = false;
        delete state.proposed;
    });
    return state;
}
/**
 * Recovery instructions shared by startup, host reset, and runtime invalidation.
 * @param agent - Agent whose environment is empty.
 * @param name - Model-facing program entry.
 * @returns A model-visible message for the owning Agent.
 */
function stateResetMessage(agent, name) {
    const text = `此会话已获得全新的持久化 PTC 环境，对应 \`${name}\`. 使用变量和对象句柄前请重新创建它们。重复工作前请检查文件和已完成的外部操作。`
        + (agent.session.header.isSeeded ? ' 父会话有它自己的环境。' : '');
    return createUserMessage({
        content: [{ type: 'text', text: `<system-reminder>\n${text}\n</system-reminder>` }],
        source: { kind: 'ptc-mode' },
    });
}
/** Resolve standing authority for a runtime that enforces file policy. */
function resolveSandboxPolicy(ctx, exec) {
    const policy = ctx.get('sandboxPolicy');
    if (policy === undefined)
        throw new ToolContextUnavailableError('dsh-tools: 受限 PTC 运行时需要 sandboxPolicy');
    return policy.resolve(exec.agent === undefined ? {} : { session: exec.agent.session });
}
/**
 * Build a program transport using the shared nested-call scheduler.
 * @param ctx - registry context owning policy listeners and active program cleanup.
 * @param executor - shared invocation pipeline for nested calls.
 * @param config - validated timeout-based tool-call allowance and concurrency limits.
 * @param calls - Registry-owned cancellation and reset coordination.
 * @param entry - Entry name, description, runtime, and program bindings.
 * @returns the transport definition with runtime-dependent schema text.
 */
export function createRunCodeTransport(ctx, executor, config, calls, entry) {
    const { maxSubCallsPerMinute, maxParallelSubCalls: maxParallel } = config;
    const toolName = entry.name;
    const getRuntime = entry.runtime;
    // Retain services for log settlement after the registry context becomes inactive.
    const tools = ctx.tools;
    const logger = ctx.logger;
    const dispatchScope = new AsyncLocalStorage();
    /** A failed log-content listener preserves the settled content and cannot fail the dispatch. */
    async function shapeDispatchLog(dispatch) {
        try {
            return await ctx.waterfall(scopeTarget(tools, dispatch.agent), 'tools/ptc-dispatch-log', dispatch, () => Promise.resolve(dispatch.content));
        }
        catch (error) {
            logger.warn(`tools: ptc-dispatch-log listener failed for ${dispatch.name}: ${errorMessage(error)}; logging the original settled content`);
            return dispatch.content;
        }
    }
    const inspections = new WeakMap();
    const readableImage = (ref) => {
        const attachments = ctx.get('attachments');
        const fs = ctx.get('fs');
        const access = attachments === undefined || fs === undefined ? undefined
            : resolveImageAttachmentAccess(attachments, path => fs.processPathFromHostPath(path), ref);
        return access === undefined ? undefined : new PtcImage(access.readonlyPath, ref);
    };
    const programImage = (ref) => {
        const image = readableImage(ref);
        if (image === undefined)
            throw new Error('图像存储必须在程序文件系统中暴露可读路径');
        return image;
    };
    ctx.on('agent/pre-step', async ({ agent }, next) => {
        const decision = await next();
        if (decision.kind !== 'enter')
            return decision;
        const state = agent[retainedPrograms]?.get(toolName);
        await state?.releasing;
        const pending = state?.pending ?? agent.session.firstLiveSeq > 0;
        if (!pending || !entry.visible(agent) || !getRuntime().retainsState)
            return decision;
        const message = stateResetMessage(agent, toolName);
        retainedProgram(agent, toolName, true).proposed = message.id;
        return { ...decision, messages: [...decision.messages, message] };
    });
    const definition = defineTool({
        name: toolName,
        ...entry.host === undefined ? {} : { host: entry.host },
        // Getters below project the current program format; argument validation uses this static spec.
        description: TYPESCRIPT_FLAVOR.description,
        parameters: {
            code: { type: 'string', required: true, description: TYPESCRIPT_FLAVOR.codeDescription },
            description: {
                type: 'string',
                required: true,
                description: RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION,
            },
            ...RUN_CODE_CONTROLS,
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    logs: { type: 'array', required: true, items: { type: 'string' } },
                    outputTruncated: { type: 'boolean' },
                    sandbox: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            mode: { type: 'string', required: true, enum: ['read-only', 'workspace-write', 'danger-full-access'] },
                            denied: { type: 'boolean', required: true },
                            enforcement: { type: 'string', enum: ['full', 'partial'] },
                        },
                    },
                },
            },
            render: (_args, value) => renderRunOutput(value, escalationGuidance(entry.sandboxMode()), undefined, toolName),
        },
        async execute(args, exec) {
            if (args.description.trim().length === 0) {
                throw new ToolArgsError(['无效的 description：应为非空字符串']);
            }
            const runtime = getRuntime();
            const run = async (callSignal, standingPolicy, toolSignal) => {
                // The schema omits both fields without runtime confinement; reject them before pairing checks.
                if (runtime.sandboxMode === undefined && (args.sandbox_permissions !== undefined || args.justification !== undefined)) {
                    throw new ToolArgsError(['此 PTC 运行时不支持 sandbox_permissions 和 justification']);
                }
                validateEscalationArgs(args.sandbox_permissions, args.justification);
                if (args.timeoutMs !== undefined && runtime.timeout === undefined) {
                    throw new ToolArgsError(['此 PTC 运行时不支持 timeoutMs']);
                }
                if (args.timeoutMs !== undefined && (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0)) {
                    throw new ToolArgsError(['无效的 timeoutMs：应为正有限数值']);
                }
                let policy = standingPolicy;
                if (args.sandbox_permissions !== undefined && args.justification !== undefined) {
                    const confined = standingPolicy;
                    const approvedMode = await approveEscalation({
                        requestedMode: args.sandbox_permissions,
                        justification: args.justification,
                        effectiveMode: confined.mode,
                        subject: 'program',
                    }, {
                        approver: ctx.get('approval'), agent: exec.agent, callId: exec.callId,
                        toolName, signal: callSignal,
                    });
                    policy = { ...confined, mode: approvedMode };
                }
                const cwd = await resolveWorkingDirectory(ctx, { ...exec, signal: callSignal });
                callSignal.throwIfAborted();
                const runController = new AbortController();
                let workspaceSwitch;
                const onOuterAbort = () => {
                    // session/event is published synchronously inside the dispatch body, so this store holds the tool that committed the switch.
                    if (callSignal.reason instanceof WorkspaceRootChanged)
                        workspaceSwitch = dispatchScope.getStore();
                    runController.abort(callSignal.reason);
                };
                callSignal.addEventListener('abort', onOuterAbort, { once: true });
                let toolCallAttempts = 0;
                let maxSubCalls;
                const pendingQueue = [];
                const inFlight = new Set();
                /** Tracked settle-event side work (log-content listener + append), drained at run settlement. */
                const logWork = new Set();
                const commitQueue = [];
                let exclusiveActive = false;
                let driving = false;
                let driverRun = Promise.resolve();
                let wake;
                const wakeup = () => {
                    const release = wake;
                    wake = undefined;
                    release?.();
                };
                /**
                 * The single ordered lane. Each pass commits the head-of-line settled
                 * dispatch (ordered post-execute), then starts the next queued entry if
                 * its slot is free (ordered pre-execute), and otherwise sleeps until a
                 * body settles or a new submission arrives. One run reaching the
                 * empty-queues/empty-pool state is quiescence.
                 */
                const drive = () => {
                    if (driving)
                        return driverRun;
                    driving = true;
                    driverRun = (async () => {
                        try {
                            for (;;) {
                                // Create the wakeup promise before inspecting state so a settle or submission arriving
                                // between the checks and the await below cannot be lost.
                                const signal = new Promise((resolve) => { wake = resolve; });
                                const commitHead = commitQueue[0];
                                if (commitHead !== undefined && commitHead.settled) {
                                    commitQueue.shift();
                                    await commitHead.commit();
                                    // The barrier covers post-execute: later starts wait for the
                                    // exclusive call's full pipeline, as under the native loop.
                                    if (commitHead.mode === 'exclusive')
                                        exclusiveActive = false;
                                    continue;
                                }
                                const head = pendingQueue[0];
                                if (head !== undefined) {
                                    if (runController.signal.aborted) {
                                        pendingQueue.shift();
                                        head.abandon();
                                        continue;
                                    }
                                    // Reclassify at start time (fail-closed on registry changes).
                                    const mode = head.classify();
                                    const capacity = !exclusiveActive
                                        && (mode === 'exclusive' ? inFlight.size === 0 : inFlight.size < maxParallel);
                                    if (capacity) {
                                        if (mode === 'exclusive')
                                            exclusiveActive = true;
                                        head.mode = mode;
                                        pendingQueue.shift();
                                        // Joined before start() so the commit cursor sees submission
                                        // order; nothing commits it until `settled` flips.
                                        commitQueue.push(head);
                                        await head.start();
                                        const flight = head.flight.finally(() => {
                                            inFlight.delete(flight);
                                            wakeup();
                                        });
                                        inFlight.add(flight);
                                        continue;
                                    }
                                }
                                if (pendingQueue.length === 0 && commitQueue.length === 0 && inFlight.size === 0)
                                    return;
                                await signal;
                            }
                        }
                        finally {
                            driving = false;
                            wake = undefined;
                        }
                    })();
                    return driverRun;
                };
                /** Every dispatch settled AND committed; nothing can start (the run is aborted at call time). */
                const drainDispatches = async () => {
                    // The abort already fired: the driver abandons queued-unstarted
                    // entries, awaits the live pool, and drains the ordered commit lane —
                    // including a commit already in progress when the program returned.
                    await drive();
                    // Every settle event is appended inside the open run_code turn
                    // (tasks self-remove on settlement).
                    while (logWork.size > 0)
                        await Promise.allSettled([...logWork]);
                };
                // Read through a call, not a bare property: the abort state genuinely
                // changes across awaits, and a direct `.aborted` re-check after one
                // would be narrowed away by control flow analysis.
                const runOver = () => runController.signal.aborted;
                const runBinding = (schema) => async (rawArgs) => {
                    const { name } = schema;
                    // FIXME: Let image-producing tools declare their program result adaptation.
                    const usesProgramImage = name === 'read_image' || name === 'cua';
                    if (runOver()) {
                        throw new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 未派发`);
                    }
                    // Count before validation and queuing so repeated failed calls also exhaust the allowance.
                    const n = ++toolCallAttempts;
                    if (n > maxSubCalls) {
                        const error = new ToolCallLimitExceededError(maxSubCalls, n, maxSubCallsPerMinute, toolName);
                        runController.abort(error);
                        throw error;
                    }
                    const normalized = jsonNormalizeArgs(rawArgs);
                    const subCallId = brandString(`${String(exec.callId)}:ptc:${n}`);
                    // The host tool that committed a workspace switch can still report its result.
                    // Caller cancellation, a mode change, reset, or registry disposal can still stop it.
                    const controller = new AbortController();
                    const stopDispatch = () => {
                        if (workspaceSwitch !== controller)
                            controller.abort(runController.signal.reason);
                    };
                    runController.signal.addEventListener('abort', stopDispatch, { once: true });
                    const input = {
                        callId: subCallId,
                        rootCallId: exec.rootCallId,
                        name,
                        schema,
                        arguments: normalized.dispatched,
                        ...exec.agent ? { agent: exec.agent } : {},
                        ...exec.toolStep !== undefined ? { toolStep: exec.toolStep } : {},
                        // The token keeps correlation; the target travels with it so the child inherits the parent's host and directory.
                        parent: { token: exec.token, host: exec.host },
                        signal: AbortSignal.any([toolSignal, controller.signal]),
                    };
                    const outcome = await new Promise((resolve, reject) => {
                        // Set by the dispatch stage (or start() for a pre-settled result): what commit() finalizes in submission order.
                        let parked;
                        const settle = (result, imageRemoved, programValue) => {
                            // The program gets its value NOW: the log-content listener (for
                            // example, a spill backend) must never delay the binding or occupy
                            // a dispatch slot. The event append is tracked side work; the run's
                            // settlement drains logWork so every settle event is still appended
                            // inside the open turn (shapeDispatchLog is contained, so this
                            // chain cannot reject).
                            resolve(result.isError
                                ? { isError: true, message: result.error.message }
                                : { isError: false, value: programValue ?? result.value, content: result.content, imageRemoved });
                            const agent = exec.agent;
                            if (agent === undefined)
                                return;
                            const task = (async () => {
                                // The listener may replace the durable copy with a preview and
                                // locator; the program's value and model-visible result are
                                // untouched.
                                const logged = await shapeDispatchLog({
                                    exec, agent, subCallId, name, isError: result.isError,
                                    // The registry deep-froze this projection at result
                                    // finalization; append snapshots the final copy again, so
                                    // the log stays detached.
                                    content: result.content,
                                });
                                agent.session.append('tool/ptc-dispatch', {
                                    rootCallId: exec.rootCallId,
                                    parentCallId: exec.callId,
                                    subCallId,
                                    name,
                                    // The SIBLING parse of the dispatched value: byte-identical JSON,
                                    // but a separate object — a tool mutating its args cannot desync
                                    // this record from what it actually received.
                                    arguments: normalized.logged,
                                    isError: result.isError,
                                    ...result.error?.info === undefined ? {} : { error: result.error.info },
                                    content: logged,
                                    ...result.meta === undefined ? {} : { meta: result.meta },
                                });
                            })().finally(() => { logWork.delete(task); });
                            logWork.add(task);
                        };
                        pendingQueue.push({
                            flight: Promise.resolve(),
                            settled: false,
                            // Re-read per driver pass against the same agent view the SDK
                            // declared; fail-closed exclusive when undeclared/invalid.
                            classify: () => executor.executionMode(input).kind,
                            abandon: () => {
                                reject(new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 工具调用已放弃`));
                            },
                            async start() {
                                exec.agent?.session.append('tool/ptc-dispatch-start', {
                                    rootCallId: exec.rootCallId,
                                    parentCallId: exec.callId,
                                    subCallId,
                                    name,
                                    arguments: normalized.logged,
                                });
                                // Ordered prepare runs INSIDE the driver lane: the next entry's
                                // pre-execute waits for this resolution, as under the native
                                // scheduler. Only the launched body below overlaps.
                                const prepared = await executor.prepare(input);
                                if (prepared.kind === 'dispatch') {
                                    this.flight = dispatchScope.run(controller, () => executor.dispatch(prepared.exec)).then((dispatchOutcome) => {
                                        parked = { kind: dispatchOutcome.kind, exec: prepared.exec, result: dispatchOutcome.result };
                                        this.settled = true;
                                    });
                                    return;
                                }
                                parked = { kind: prepared.kind, exec: prepared.exec, result: prepared.result };
                                this.settled = true;
                            },
                            async commit() {
                                /* v8 ignore next -- commit() runs only after `settled` flipped, which set parked. */
                                if (parked === undefined)
                                    return;
                                const result = await executor.complete(parked.exec, parked);
                                const images = result.content.filter(block => block.type === 'image');
                                // A value carrying every result image goes to the program; otherwise the content reaches the model directly.
                                let programValue;
                                if (!usesProgramImage && !result.isError && images.length > 0) {
                                    // The ordered lane must not reject: a failed substitution keeps the content in model context.
                                    try {
                                        programValue = substituteProgramImages(result.value, images, readableImage);
                                    }
                                    catch (error) {
                                        logger.warn(`tools: ${name} result images stay in model context: ${errorMessage(error)}`);
                                    }
                                }
                                const unboundImages = !usesProgramImage && !result.isError && images.length > 0 && programValue === undefined;
                                if (workspaceSwitch === controller || unboundImages) {
                                    exec.deferContext(createUserMessage({
                                        content: result.content,
                                        source: { kind: 'ptc-mode' },
                                    }));
                                }
                                for (const context of result.additionalContexts ?? []) {
                                    exec.deferContext(context);
                                }
                                // The composite forwards `additionalContexts` above and
                                // `concludesTurn` here from the nested result. Only a successful
                                // nested result can carry the terminal marker
                                // (ToolExecutionFailure types it never), so a policy-converted
                                // failure cannot stop the turn through a recovering program.
                                if (result.concludesTurn)
                                    exec.concludeTurn();
                                settle(result, parked.result.content.some(block => block.type === 'image')
                                    && images.length === 0, programValue);
                                // Backpressure on pending event-append tasks: each task retains
                                // a full result while a slow backend stores it, so the pool cap
                                // bounds their count. Beyond the cap, the
                                // ordered lane waits, so later sub-calls cannot start and
                                // pending I/O/memory cannot grow without bound.
                                while (logWork.size > maxParallel)
                                    await Promise.race(logWork);
                            },
                        });
                        wakeup();
                        void drive();
                    }).finally(() => { runController.signal.removeEventListener('abort', stopDispatch); });
                    // A budget expiry or outer cancel that occurs while this call was in
                    // flight already aborted the dispatch; stop the program now rather
                    // than hand it a result from a run that is over.
                    if (runOver()) {
                        throw new Error(`${toolName} 运行已结束（${String(runController.signal.reason)}）；${name} 的结果已丢弃`);
                    }
                    // The worker turns a binding rejection into ToolCallError and adds
                    // only the binding name. Native content and internal error metadata
                    // stay outside the program-facing failure contract.
                    if (outcome.isError)
                        throw new Error(outcome.message);
                    if (usesProgramImage) {
                        const images = outcome.content.filter(block => block.type === 'image');
                        const first = images[0];
                        if (first !== undefined && images.length === 1)
                            return programImage(first.attachment);
                        if (outcome.imageRemoved) {
                            throw new Error('图像输出被工具输出策略移除。\n'
                                + extractTextContent(outcome.content, { separator: '\n' }));
                        }
                        if (name === 'read_image' || images.length > 1)
                            throw new Error('生成图像的工具必须恰好返回一张图像');
                    }
                    if (outcome.value !== null && typeof outcome.value === 'object'
                        && outcome.content.every(block => block.type === 'text')) {
                        return new PtcInspectableValue(outcome.value, outcome.content.map(block => block.text).join('\n'));
                    }
                    return outcome.value;
                };
                const binding = (schema) => {
                    const execute = runBinding(schema);
                    return (rawArgs, signal) => {
                        if (signal === undefined)
                            return execute(rawArgs);
                        const onAbort = () => { runController.abort(signal.reason); };
                        signal.addEventListener('abort', onAbort, { once: true });
                        return execute(rawArgs).finally(() => { signal.removeEventListener('abort', onAbort); });
                    };
                };
                // Null-prototype + defineProperty, mirroring the worker-side namespace
                // build: a registered tool named `__proto__` must become an ordinary
                // own key (a plain-object assignment would hit the prototype setter,
                // silently dropping the binding), and the runtime host resolves
                // binding names as own properties only.
                const functions = Object.create(null);
                // Bindings come from the owning registry, pinned to the call's model step when it has one.
                const schemas = entry.bindings(exec).map(definition => projectToolSchema(definition, true));
                for (const schema of schemas) {
                    Object.defineProperty(functions, schema.name, { enumerable: true, value: binding(deepFreeze(schema)) });
                }
                let stateOwner;
                try {
                    let result;
                    try {
                        stateOwner = policy?.mode === standingPolicy?.mode ? exec.agent : undefined;
                        if (stateOwner !== undefined) {
                            const agent = stateOwner;
                            const state = retainedProgram(agent, toolName, false);
                            // Cordis can wrap service returns repeatedly; cleanup belongs to the original provider.
                            let provider = runtime;
                            for (;;) {
                                const original = provider[symbols.original];
                                if (original === undefined)
                                    break;
                                provider = original;
                            }
                            if (!state.runtimes.has(provider)) {
                                agent.ctx.effect(() => () => runtime.release(agent), 'PTC retained environment');
                                agent.ctx.on('session/event', (session, event) => {
                                    if (session !== agent.session || event.type !== 'workspace-root/change' || calls.isActive(session.id))
                                        return;
                                    const releasing = calls.reset(session.id, () => runtime.release(agent)).catch(() => undefined).finally(() => {
                                        if (state.releasing === releasing)
                                            delete state.releasing;
                                    });
                                    state.releasing = releasing;
                                });
                                state.runtimes.add(provider);
                            }
                        }
                        const spec = runtime.resolve({
                            program: args.code,
                            discardCompletion: true,
                            ...stateOwner === undefined ? {} : { stateOwner },
                            bindings: [{
                                    global: 'tools',
                                    functions,
                                    errorClass: { name: 'ToolCallError', memberNameProperty: 'toolName' },
                                }],
                            signal: runController.signal,
                            ...cwd !== undefined ? { cwd } : {},
                            ...policy !== undefined ? { sandboxPolicy: policy } : {},
                            ...args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {},
                        });
                        maxSubCalls = spec.timeoutMs === null ? Infinity
                            : Math.floor(spec.timeoutMs / 60_000 * maxSubCallsPerMinute);
                        result = await runtime.run(spec);
                    }
                    catch (error) {
                        // Runtimes reject only contract misuse; a rejection without its own code becomes CODE_RUN_FAILED.
                        // The cancellation itself passes through for the registry to classify as ABORTED.
                        if (error instanceof HarnessError || isCancellation(error, callSignal))
                            throw error;
                        throw new CodeRunFailedError(`代码运行失败：${errorMessage(error)}`, 'CODE_RUN_FAILED', { cause: error });
                    }
                    finally {
                        // Abort sub-dispatches and drain every in-flight dispatch before
                        // closing the turn (queued-unstarted ones are abandoned unlogged).
                        // Binding failures remain observable through their individual promises.
                        runController.abort(`${toolName} settled`);
                        await drainDispatches();
                        if (stateOwner !== undefined && callSignal.reason instanceof WorkspaceRootChanged) {
                            await runtime.release(stateOwner);
                        }
                    }
                    const logs = result.output.flatMap(block => block.type === 'text' ? [block.text] : []);
                    const hasImages = result.output.some(block => block.type === 'image');
                    if (result.error) {
                        const limitError = runController.signal.reason instanceof ToolCallLimitExceededError
                            ? runController.signal.reason : undefined;
                        let failure;
                        if (result.error.kind === 'abort' && exec.signal.aborted && limitError === undefined) {
                            const message = (runtime.retainsState ? `工具调用已中止：${result.error.message}` : '工具调用已中止')
                                + (result.outputTruncated ? '\n输出已被截断。' : '');
                            failure = new HarnessError(message, TOOL_ABORTED);
                            failure.name = 'AbortError';
                        }
                        else {
                            const logsText = logs.length > 0 && !hasImages
                                ? `\n捕获的输出：\n${logs.join('')}` : '';
                            const sandboxText = result.sandbox === undefined ? ''
                                : `${logsText.endsWith('\n') ? '' : '\n'}文件沙箱：${result.sandbox.mode}${result.sandbox.enforcement === undefined ? '' : `；强制执行：${result.sandbox.enforcement}`}${result.sandbox.denied ? '；操作被拒绝' : ''}.`;
                            const detail = callSignal.reason instanceof WorkspaceRootChanged && result.error.kind === 'abort'
                                ? callSignal.reason.message : result.error.message;
                            const failureText = limitError === undefined || limitError.message === detail ? detail : `${limitError.message}\n${detail}`;
                            const truncation = result.outputTruncated ? '\n输出已被截断。' : '';
                            failure = new CodeRunFailedError(`代码运行失败（${result.error.kind}）：${failureText}${logsText}${sandboxText}${result.sandbox?.denied ? escalationGuidance(runtime.sandboxMode) : ''}${truncation}`);
                        }
                        if (hasImages)
                            inspections.set(exec, {
                                failure: {
                                    error: { message: failure.message, info: { name: failure.name, code: failure.code } },
                                    content: [{ type: 'text', text: `错误：${failure.message}` }],
                                },
                                output: result.output,
                            });
                        throw failure;
                    }
                    const value = {
                        logs,
                        ...result.outputTruncated ? { outputTruncated: true } : {},
                        ...result.sandbox === undefined ? {} : { sandbox: result.sandbox },
                    };
                    if (hasImages)
                        inspections.set(exec, { value, output: result.output });
                    return value;
                }
                finally {
                    callSignal.removeEventListener('abort', onOuterAbort);
                }
            };
            const policy = () => runtime.sandboxMode === undefined
                ? undefined : resolveSandboxPolicy(ctx, exec);
            return exec.agent === undefined || (runtime.sandboxMode === undefined && !runtime.retainsState)
                ? run(exec.signal, policy(), exec.signal) : calls.run(exec.agent.session.id, exec.signal, policy, run);
        },
        projectContent(exec, result) {
            const selected = inspections.get(exec);
            inspections.delete(exec);
            if (selected === undefined)
                return undefined;
            if (result.isError) {
                if (!isDeepStrictEqual(selected.failure, { error: result.error, content: result.content }))
                    return undefined;
                return [...result.content, ...renderRunOutput({ logs: [] }, '', selected.output, toolName)];
            }
            if (selected.value === undefined || !isDeepStrictEqual(selected.value, result.value))
                return undefined;
            return renderRunOutput(selected.value, escalationGuidance(entry.sandboxMode()), selected.output, toolName);
        },
        // The model-authored description is the call's always-visible UI label
        // (the bash `description` precedent); the program itself rides rawInput.
        presentCall: args => ({
            card: 'generic',
            title: args.description,
            kind: 'execute',
            rawInput: args.code,
        }),
        // Deliberately no presentResult: the generic card fallback keeps this
        // title and reads durable result content without duplicating a large raw
        // result into the host view payload.
    });
    // Read current runtime instructions and controls whenever the schema is projected.
    Object.defineProperty(definition, 'description', {
        enumerable: true,
        get: () => {
            const runtime = getRuntime();
            const instructions = runtime.executionInstructions;
            return (entry.description ?? resolveFlavor(runtime).description)
                + (instructions ? ` ${instructions}` : '')
                + " 每个程序从会话的当前目录启动。运行中的程序保持其初始目录。"
                + escalationGuidance(runtime.sandboxMode);
        },
    });
    Object.defineProperty(definition, 'parameters', {
        enumerable: true,
        // Recompile through the same spec→schema projection defineTool used, so
        // the emitted schema always matches the validated specification.
        get: () => {
            const runtime = getRuntime();
            return parameterSchemaSpecToJsonSchema({
                code: { type: 'string', required: true, description: resolveFlavor(runtime).codeDescription },
                description: { type: 'string', required: true, description: RUN_CODE_DESCRIPTION_PARAM_DESCRIPTION },
                ...controlParameters(runtime),
            });
        },
    });
    return definition;
}
//# sourceMappingURL=ptc.js.map