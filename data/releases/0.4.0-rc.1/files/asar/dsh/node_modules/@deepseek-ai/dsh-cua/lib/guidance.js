import { Buffer } from "node:buffer";
import { z } from "zod";
//#region lib/types/protocol.js
/** JSON validation shared by model tool admission and the native object facade. */
const windowId = z.string().min(1);
const pixelDimension = z.number().int().positive().max(2 ** 32 - 1);
const point = z.number().nonnegative();
const normalizedPoint = z.number().int().min(0).max(999);
const traversalLimit = z.number().min(1).multipleOf(1);
const nativeTraversalLimits = z.object({
	maxElements: z.number().int().min(1).max(1e4),
	maxDepth: z.number().int().min(1).max(100)
}).strict();
const app = { appHandle: z.string().min(1) };
const pointer = {
	mouseButton: z.enum([
		"left",
		"right",
		"middle"
	]).optional(),
	modifiers: z.array(z.enum([
		"command",
		"control",
		"ctrl",
		"option",
		"alt",
		"shift",
		"win",
		"fn"
	])).optional()
};
const click = {
	...pointer,
	clickCount: z.union([z.literal(1), z.literal(2)]).optional(),
	holdMs: z.number().int().nonnegative().optional().describe("每次鼠标按下与释放之间的毫秒数；普通点击可省略。")
};
const window = {
	...app,
	windowId
};
const jsonValue = z.json();
/** Provider-issued element reference from an accessibility observation. */
const elementId = z.string().min(1).describe("由平台提供方定义的不透明字符串，至少在单个快照的生命周期内有效。");
const snapshot = {
	...app,
	windowId: windowId.optional(),
	snapshotId: z.string().min(1),
	elementId
};
const coordinate = {
	...window,
	snapshotId: z.string().min(1).optional(),
	x: point,
	y: point
};
const absoluteCoordinate = {
	...coordinate,
	normalized: z.literal(false).optional().describe("省略或为 false 时，使用此工具最近一次返回的截图像素。")
};
const normalizedCoordinate = {
	...coordinate,
	normalized: z.literal(true).describe("使用窗口宽度和高度的整数千分比，取值范围为 0 到 999。"),
	x: normalizedPoint,
	y: normalizedPoint
};
const bounds = z.object({
	x: z.number(),
	y: z.number(),
	width: z.number().nonnegative(),
	height: z.number().nonnegative()
});
const operation = (method, params) => z.object({
	method: z.literal(method),
	params: z.object(params).strict()
}).strict();
const imageBase64 = z.string().min(1).refine((value) => Buffer.from(value, "base64").toString("base64") === value, { message: "Expected canonical base64 image data" });
/** Shared motion instructions for the object API and raw tool schema. */
const MOTION_DESCRIPTION = "为 [dx, dy] 使用有符号 32 位整数。x 为正表示向右移动，y 为正表示向下移动。不支持同时使用 moveBy 和 normalized。";
/** Validate a known motion request without matching displacements against position targets. */
const MouseMotionRequest = operation("mouseMove", {
	...window,
	x: z.int32(),
	y: z.int32(),
	moveBy: z.literal(true).describe(MOTION_DESCRIPTION)
});
/** Element, window position or signed movement accepted by mouseMove. */
const MouseMoveTargets = [
	z.object(snapshot).strict(),
	z.object(absoluteCoordinate).strict(),
	z.object(normalizedCoordinate).strict(),
	MouseMotionRequest.shape.params
];
const dragTargets = [z.object({
	...window,
	...pointer,
	snapshotId: z.string().min(1).optional(),
	normalized: z.literal(false).optional(),
	fromX: point,
	fromY: point,
	toX: point,
	toY: point
}).strict(), z.object({
	...window,
	...pointer,
	snapshotId: z.string().min(1).optional(),
	normalized: normalizedCoordinate.normalized,
	fromX: normalizedPoint,
	fromY: normalizedPoint,
	toX: normalizedPoint,
	toY: normalizedPoint
}).strict()];
const systemInputOption = { useSystemInput: z.boolean().optional().describe("为 true 时发送系统键盘或鼠标输入，并按下所请求的键盘修饰键。省略或为 false 时使用提供方的默认值。") };
const toggle = z.object({
	...window,
	mouseButton: pointer.mouseButton.unwrap(),
	direction: z.enum(["down", "up"])
}).strict();
function requestSchema(input) {
	return z.discriminatedUnion("method", [
		operation("getCapabilities", {}),
		operation("listApps", {}),
		operation("findApps", { query: z.string().nullable() }),
		operation("getApp", { selector: z.string().min(1) }),
		operation("launchApp", app),
		operation("activate", app),
		operation("show", {
			...app,
			windowId: windowId.optional()
		}),
		operation("listWindows", app),
		operation("getState", {
			...app,
			windowId: windowId.optional(),
			includeMenus: z.boolean().optional().describe("展开菜单内容；省略或为 false 时仅显示菜单栏条目。"),
			details: z.boolean().optional().describe("包含标识符、全局原生边界和完整的操作名称。"),
			showDiff: z.boolean().optional().describe("请求自前一棵可比较的树以来的变化。省略或传入 false 可请求完整的树。"),
			maxElements: traversalLimit.optional().describe("本次读取最多访问的节点数。省略时使用提供方设置。"),
			maxDepth: traversalLimit.optional().describe("本次读取遍历的最大深度。省略时使用提供方设置。")
		}),
		operation("listActions", snapshot),
		operation("getActionSchema", { action: z.string().min(1) }),
		operation("performAction", {
			...snapshot,
			action: z.string().min(1),
			argument: jsonValue.optional()
		}),
		operation("invoke", snapshot),
		z.object({
			method: z.literal("toggleMouse"),
			params: toggle.extend(input)
		}).strict(),
		z.object({
			method: z.literal("mouseMove"),
			params: z.union(MouseMoveTargets.map((target) => target.extend(input)))
		}).strict(),
		z.object({
			method: z.literal("click"),
			params: z.union([
				z.object({
					...snapshot,
					...click,
					...input
				}).strict(),
				z.object({
					...absoluteCoordinate,
					...click,
					...input
				}).strict(),
				z.object({
					...normalizedCoordinate,
					...click,
					...input
				}).strict()
			])
		}).strict(),
		operation("setValue", {
			...snapshot,
			value: jsonValue
		}),
		operation("selectText", {
			...snapshot,
			text: z.string().min(1),
			prefix: z.string().optional(),
			suffix: z.string().optional(),
			selectionType: z.enum([
				"text",
				"cursor_before",
				"cursor_after"
			]).optional()
		}),
		operation("typeText", {
			...app,
			windowId: windowId.optional(),
			text: z.string()
		}),
		operation("paste", {
			...app,
			windowId: windowId.optional(),
			text: z.string(),
			format: z.enum(["text", "html"]).optional()
		}),
		operation("pressKey", {
			...app,
			...input,
			windowId: windowId.optional(),
			key: z.string().min(1),
			modifiers: z.array(z.string()).optional()
		}),
		operation("sendKeyEvent", {
			...app,
			...input,
			windowId: windowId.optional(),
			key: z.string().min(1),
			direction: z.enum(["down", "up"])
		}),
		z.object({
			method: z.literal("scroll"),
			params: z.union([z.object({
				...absoluteCoordinate,
				deltaLinesX: z.number().int().min(-10).max(10),
				deltaLinesY: z.number().int().min(-10).max(10)
			}).strict(), z.object({
				...normalizedCoordinate,
				deltaLinesX: z.number().int().min(-10).max(10),
				deltaLinesY: z.number().int().min(-10).max(10)
			}).strict()])
		}).strict(),
		z.object({
			method: z.literal("drag"),
			params: z.union(dragTargets.map((target) => target.extend(input)))
		}).strict(),
		operation("screenshot", window)
	]);
}
requestSchema({});
requestSchema(systemInputOption);
z.object({ windowId: windowId.optional() }).strict(), z.object({
	durationMs: z.number().int().min(1).max(5e3),
	steps: z.number().int().min(1).max(240)
}).strict(), z.object({
	maxClipboardBytes: z.number().int().min(1024),
	pasteReadTimeoutMs: z.number().int().min(1).max(2 ** 31 - 1),
	...nativeTraversalLimits.shape
}).strict(), z.object({ maxAppMatches: z.number().int().min(1).max(1e3) }).strict();
operation("permissionStatus", {}), operation("applicationIcons", { paths: z.array(z.string().min(1)) }), operation("requestPermission", { permission: z.enum(["accessibility", "screenRecording"]) }), operation("openPermissionSettings", { permission: z.enum(["accessibility", "screenRecording"]) }), operation("getHeldInputs", {}), operation("releaseHeldInputs", {});
z.object({
	appHandle: z.string().min(1).transform((value) => value),
	name: z.string(),
	bundleId: z.string().optional(),
	running: z.boolean()
});
const processId = z.number().int().positive().max(2 ** 31 - 1);
const appProcess = z.discriminatedUnion("isRunning", [z.object({
	isRunning: z.literal(true),
	pid: processId.optional()
}), z.object({ isRunning: z.literal(false) })]);
const appIdentity = z.string().min(1).nullable();
z.array(z.intersection(z.union([appProcess, z.object({
	isRunning: z.literal(true).default(true),
	pid: processId
})]), z.object({
	id: z.string().min(1).optional(),
	identity: appIdentity,
	name: z.string(),
	bundleId: z.string().optional()
})));
z.array(z.intersection(appProcess, z.object({
	id: z.string().min(1),
	identity: appIdentity,
	displayName: z.string()
})));
/** Current windows and their global native bounds. */
const WindowsResult = z.array(z.object({
	windowId,
	appName: z.string(),
	title: z.string(),
	bounds,
	isOnScreen: z.boolean(),
	onCurrentSpace: z.boolean().nullable()
}));
z.object({
	appHandle: z.string().min(1).transform((value) => value),
	windowId: windowId.nullable(),
	focusedWindowId: windowId.nullable().optional(),
	snapshotId: z.string().min(1).transform((value) => value),
	tree: z.string(),
	windows: WindowsResult,
	truncated: z.boolean(),
	hasUnreadableElements: z.boolean().optional()
});
z.array(z.string());
z.object({
	type: z.literal("object"),
	properties: z.object({ argument: z.record(z.string(), jsonValue) }).strict(),
	required: z.union([z.tuple([]), z.tuple([z.literal("argument")])]),
	additionalProperties: z.literal(false)
}).strict().transform((schema) => schema);
z.object({
	mimeType: z.literal("image/png"),
	data: imageBase64,
	pixelWidth: pixelDimension,
	pixelHeight: pixelDimension,
	windowId,
	bounds: bounds.extend({
		width: z.number().positive(),
		height: z.number().positive()
	}),
	coordinateSpace: z.enum(["window-points", "window-pixels"])
}).extend({
	mimeType: z.enum([
		"image/png",
		"image/jpeg",
		"image/webp",
		"image/gif"
	]),
	coordinateSpace: z.literal("screenshot-pixels")
});
z.object({
	platform: z.string(),
	permissions: z.object({
		accessibility: z.boolean(),
		screenRecording: z.boolean()
	}),
	/** Whether the provider supports application-level accessibility observations. */
	appLevelAccessibility: z.boolean(),
	/** Whether mouseMove, toggleMouse, click, drag, pressKey, and sendKeyEvent accept explicit system input. */
	systemInput: z.boolean().default(false),
	/** Scopes that support keyboard input. */
	keyboard: z.array(z.enum(["app", "window"])),
	sessionLocked: z.boolean().nullable(),
	methods: z.array(z.string()),
	coordinateSpace: z.literal("screenshot-pixels"),
	browser: z.literal(false)
});
/** Reports whether the provider successfully executed the requested operation. */
const ActionResult = z.object({
	/** True when the provider successfully executed the operation; false when no applicable operation was found. */
	dispatched: z.boolean(),
	/** Sampled foreground change; omitted when the provider does not sample this action, null when a requested sample was unavailable. */
	foregroundChanged: z.boolean().nullable().optional()
});
ActionResult.extend({
	hoverRoute: z.enum([
		"accessibility",
		"system-pointer",
		"window-message"
	]),
	systemPointerMoved: z.boolean()
});
ActionResult.extend({
	windowId: windowId.nullable(),
	foregroundChanged: z.boolean().nullable()
});
z.string().max(65536).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);
//#endregion
//#region lib/types/guidance.js
/** Shared model instructions for native application and window operations. */
const hoverSignature = "mouseMove(target: string | [number, number], options?: { normalized?: boolean, moveBy?: true })";
/** System-prompt section that carries the CUA operation guidance for one Agent. */
const CUA_PROMPT_SECTION_NAME = "computer-use:dsh-cua";
/** Dedicated slot for platform-specific simulated-input notes; providers replace it with their own text or an empty string. */
const PLATFORM_INPUT_NOTES = "{platform-input-notes}";
const systemInputApproval = "系统键盘或鼠标输入是干扰性最强的选项（级别 1）。只有当干扰性更低的操作无法完成任务时，才传入 useSystemInput: true。省略该选项或传入 false 会使用提供方默认值。启用审批后，第一次显式系统输入会请求许可；否则会立即执行。审批问题会打断用户；批准或拒绝的结果持续到本次会话关闭或 DSH 重启。审批不会改变后续调用：每次系统操作都需要传入 true。如果用户关闭了请求，仅当用户主动要求时才再次询问。请等待未完成的请求结束。子智能体不能请求系统输入。";
function disruptionGuidance(systemInput) {
	return `Computer Use 操作分为四个干扰级别：

1. **级别 1——系统输入。** 该操作使用系统鼠标或键盘，可能打断用户自己的输入。${systemInput ? "你可以请求系统输入。" : "用户在 Computer Use 设置中禁用了系统输入，因此你无法请求它。"}
2. **级别 2——前台焦点。** 激活目标应用会从用户当前窗口夺取焦点。此级别不会提示审批。
3. **级别 3——后台窗口恢复。** 恢复最小化窗口会改变桌面布局但不会夺取焦点。其他窗口仍可能遮挡它。
4. **级别 4——无干扰。** 该操作在后台运行，不恢复窗口、不夺取焦点，也不使用系统鼠标或键盘。

使用能够完成任务且干扰最小的操作。从后台开始。当当前辅助功能树中的控件具有你需要的默认操作时，优先使用 invoke(id)，而不是 click(id) 或坐标点击。invoke 通常不需要激活应用，也绝不会移动指针。如果最小化窗口必须可见，使用 window.show() 在后台恢复它（级别 3）并检查其状态。仅当操作需要前台（级别 2）时才使用 app.activate()；请先说明焦点将会改变。`;
}
const defaultDisruptionGuidance = disruptionGuidance(false);
/** Async method catalog with consent and observation rules, grouped by observation, mouse, and keyboard. */
const COMMON_GUIDANCE = `使用 cua 观察并操作原生应用程序。始终使用 cua.getCapabilities() 确认特定 API 在当前平台上是否可用；它报告的能力优先于这些说明中的可用性陈述。所有方法都是异步的。操作报告的是派发证据，而不是已经验证的完成结果。如果 sessionLocked 为 true 或操作报告 SESSION_LOCKED，请停止 UI 操作并请用户解锁桌面会话；null 或未知值意味着应先验证是否存在可用且已解锁的桌面会话。cua.getApp 会请求用户同意；如果访问被拒绝或被撤销，请停止使用该应用程序，直到用户明确允许另一次请求，并且绝不要绕过拒绝或切换到其他工具来规避它。绝不要在未重新观察的情况下重放不确定的输入。

${defaultDisruptionGuidance}

调用 inspect(...values) 显示选定的观察结果。

签名展示的是 await 之后解析得到的返回值。ActionResult = { dispatched: boolean, foregroundChanged?: boolean | null }；未采样时省略 foregroundChanged，无法采样时为 null。JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }；数字必须是有限值。App 是应用对象，具有只读的 app.appHandle: string（不透明）以及下面列出的应用级方法。Window 是窗口对象，具有只读的 window.windowId: string 以及下面列出的窗口级方法。窗口 ID 是由提供方发放的不透明字符串；请原样保留。

CuaAppInfo = { id: string, displayName: string, identity: string | null, isRunning: boolean, pid?: number }。将 id 原样传给 cua.getApp。对于共享同一 id 的条目，在可用时原样传入 identity 或 String(pid)，以选择预期的条目。

支持的修饰键名称取决于平台和操作；请参阅平台指南。

设置与发现：
- cua.getCapabilities() -> { platform: string, permissions: { accessibility: boolean, screenRecording: boolean }, appLevelAccessibility: boolean, systemInput: boolean, keyboard: ('app' | 'window')[], sessionLocked: boolean | null, methods: string[], coordinateSpace: 'screenshot-pixels', browser: false } — 检查报告的权限、sessionLocked、methods 和 keyboard 范围，且不会请求权限。
- cua.listApps() -> CuaAppInfo[] — 列出提供方暴露的正在运行的应用。
- cua.findApps(query: string | null) -> CuaAppInfo[] — query 是用于搜索可发现应用（包括未运行应用）的部分匹配字符串。发现过程不会启动应用。传入空字符串或 null 可列出所有可发现应用，且不限制匹配数量。非空查询匹配过多时会拒绝，而不是截断结果。仅包含空白的查询会被拒绝；字符串不会去除首尾空白。响应大小和操作时间限制仍然适用。
- cua.getState() -> { apps: CuaAppInfo[], browsers: [] } — 返回 listApps() 给出的正在运行的应用列表，以及一个空的浏览器列表。
- cua.getApp(selector: string) -> App — 根据返回的 id 或非空 identity，或在平台支持时根据精确名称、bundle ID 或绝对路径选择应用，并在不读取辅助功能树或激活窗口的情况下返回。如果应用未运行，会隐式调用 launch() 在后台启动它。
- app.getWindows() -> { windowId: string, appName: string, title: string, bounds: { x: number, y: number, width: number, height: number }, isOnScreen: boolean, onCurrentSpace: boolean | null }[] — 枚举带全局原生边界的窗口；onCurrentSpace 为 null 表示 Space 归属未知。
- app.getWindow(windowId: string) -> Window — 根据 getWindows 返回的 ID 选择窗口，不读取辅助功能树。请使用目标应用的 ID；窗口校验遵循平台规则。
- app.launch() -> ActionResult — 仅在任务需要新的应用实例时使用。要使用 cua.getApp() 选中的应用，请直接使用返回的 App，例如调用 app.getWindows()。
- app.activate() -> ActionResult — 请求显式的前台激活；仅在需要前台访问时使用。
- app.show() -> { dispatched: boolean, windowId: string | null, foregroundChanged: boolean | null } — 显示应用窗口。使用返回的 windowId 来选择它。
- window.show() -> { dispatched: boolean, windowId: string | null, foregroundChanged: boolean | null } — 显示指定的窗口。

## 辅助功能树
根据平台，可在应用级或窗口级使用。

使用元素 ID 前请显式读取 getAccessibilityTree。选择和截图不会读取或替换当前的辅助功能快照。元素 ID 是来自最近一次成功获取的树的不透明字符串；对象门面会在同一个应用的重复 app 与 window 对象之间保留一份当前快照，新的读取会替换它，失败的读取会使之前那份失效。相同的字符串可能出现在不同元素上，因此不要盲目复用旧 ID，并且元素操作不会回退到指针输入或键盘输入。
- getAccessibilityTree(options?: { includeMenus?: boolean, details?: boolean, showDiff?: boolean, maxElements?: number, maxDepth?: number }) -> string — 为单次读取设置节点数量或深度。省略的限值使用提供方设置。includeMenus 会展开菜单内容，details 会添加标识符、原生边界和完整的操作名称。
- listActions(elementId: string) -> string[] — 列出元素声明的操作。
- getActionSchema(action: string) -> JSON Schema — 查询某个操作的参数 schema。
- invoke(elementId: string) -> ActionResult — 调用元素的默认操作；如果元素没有默认操作，dispatched 为 false。
- performAction(elementId: string, action: string, argument?: JsonValue) -> ActionResult — 使用可选的直接 JSON 参数执行一个已观察到的操作。
- setValue(elementId: string, value: JsonValue) -> ActionResult — 写入控件的值。
- selectText(elementId: string, text: string, options?: { prefix?: string, suffix?: string, selectionType?: 'text' | 'cursor_before' | 'cursor_after' }) -> ActionResult — 选择文本的一次字面出现，或将光标放在它旁边，并使用相邻上下文消除歧义。

## 截图
截图时使用明确的窗口。
- getScreenshot() -> Image — 将选定窗口捕获为存储的图像，具有只读的 attachmentId、path、width 和 height。将选定的截图传给 inspect(...values) 以显示它们；窗口 ID 从 window.windowId 读取。

## 模拟鼠标
指针输入使用明确的窗口。像素位置需要依据截图。归一化位置需要读取该窗口的辅助功能树或获取其截图。
- ${hoverSignature} -> { dispatched: boolean, foregroundChanged?: boolean | null, hoverRoute: 'accessibility' | 'system-pointer' | 'window-message', systemPointerMoved: boolean } — 使用 moveBy: true 时，无需截图或辅助功能树。${MOTION_DESCRIPTION} hoverRoute 指明指针输入的送达途径。systemPointerMoved 报告的是已请求的指针移动，而不是最终位置。后续调用不会恢复指针位置。
- toggleMouse(mouseButton: 'left' | 'right' | 'middle', direction: 'down' | 'up') -> ActionResult — 在当前指针位置按下或释放指定的鼠标按钮，而不移动它。不接受坐标。发送 'up' 可立即释放处于按住状态的按钮。
- click(target: string | [number, number], options?: { mouseButton?: 'left' | 'right' | 'middle', clickCount?: 1 | 2, modifiers?: Modifier[], holdMs?: number, normalized?: boolean }) -> ActionResult — 点击元素 ID 或点，或执行左键双击；holdMs 控制每次按下的持续时间。
- scroll(options: { x: number, y: number, deltaLinesX: number, deltaLinesY: number, normalized?: boolean }) -> ActionResult — 在某个点滚动；增量为 -10 到 10 的整数且至少一个非零，正值会显示上方或左侧的内容。
- drag(from: [number, number], to: [number, number], options?: { mouseButton?: 'left' | 'right' | 'middle', modifiers?: Modifier[], normalized?: boolean }) -> ActionResult — 在同一个窗口的两个点之间拖动。

字符串目标是元素 ID；坐标目标是 [x, y]，默认是以最新返回截图为单位的像素。使用 normalized: true 时，它们是窗口宽度和高度的整数千分比，范围为 0 到 999，基于当前的辅助功能观察或截图。左键点击支持一次或两次按下；右键和中键点击支持一次。遇到 FOREGROUND_REQUIRED 时，请检查辅助功能操作能否在后台完成任务。如果必须使用前台输入，请解释原因，调用 app.activate() 并重新观察。WINDOW_OBSCURED 表示另一个窗口或系统界面覆盖了目标点；不要重复相同输入，应遵循错误信息中指明的替代方案。操作后读取新状态，并将 WINDOW_CHANGED、STALE_SNAPSHOT 和 SCREENSHOT_REQUIRED 视为要求在重试前按说明完成新的观察或捕获。

## 模拟键盘
根据平台，可在应用级或窗口级使用。
- typeText(text: string) -> ActionResult — 在应用当前焦点处输入文本；换行发送 Return，制表符发送 Tab。
- paste(text: string, options?: { format?: 'text' | 'html' }) -> ActionResult — 通过应用的 Paste 命令送达文本或 HTML，除非其他写入者更改了剪贴板，否则恢复先前的剪贴板内容；Paste 失败会直接呈现错误，不会用 typeText 替代，PASTE_NOT_CONSUMED 意味着重试前需要先检查。
- pressKey(key: string, modifiers?: Modifier[]) -> ActionResult — 按下并释放一次完整的击键。例如 pressKey('Tab', ['shift']) 或 pressKey('+')。按键名称是由平台定义的字符串。请分别传入 key 和 modifiers；不要把它们打包成一个组合键字符串。
- sendKeyEvent(key: string, direction: 'down' | 'up') -> ActionResult — 发送一次 key-down 或 key-up 事件；key 接受单个按键名称，包括修饰键。

${PLATFORM_INPUT_NOTES}click、drag 和 pressKey 是便捷操作；sendKeyEvent、mouseMove 和 toggleMouse 是底层原语操作。对于复杂的操作组合，请将便捷操作分解为当前平台支持的原语操作序列。`;
/** Add held-input behavior where the provider supplies native ownership and cleanup.
* @param guidance - Provider instructions including the shared operation catalog.
* @returns Instructions for a provider with held-input state support.
*/
function withHeldInputGuidance(guidance) {
	return guidance.replace("click、drag 和 pressKey 是便捷操作；", `来自 sendKeyEvent 和 toggleMouse 的显式 down 操作会在程序和回合之间保持按下状态，直到通过同一目标显式 up 释放它们。成功运行 run_code 或 cua_run_code 后，系统提醒会列出任何仍按下的按键和鼠标按钮、它们的输入目标以及输入模式。没有剩余输入时不会添加提醒。程序失败、收到取消、连接关闭以及释放资源时，会按相反派发顺序一并释放其拥有的输入。DSH 停止后，下一次 CUA 操作会等待任何待处理的清理完成。服务器无法感知已完成 MCP 调用之间的客户端暂停，因此按住的输入可能继续保持按下。pressKey、typeText、click 以及完整的 drag 会在操作内部释放它们自己的输入。

click、drag 和 pressKey 是便捷操作；`);
}
/**
* Describe the system-input option for a provider that declares the capability.
* @param guidance Provider instructions including the shared operation catalog.
* @returns The capability-specific signature and permission instructions.
*/
function withSystemInputGuidance(guidance) {
	const methods = new Set([
		"mouseMove",
		"toggleMouse",
		"click",
		"drag",
		"pressKey",
		"sendKeyEvent"
	]);
	const catalog = guidance.replace(/^- ([\w.]+)\(.*$/gm, (entry, method) => {
		if (!methods.has(method)) return entry;
		const end = entry.indexOf(") -> ");
		if (end < 0) throw new Error(`System input guidance is missing the result separator for ${method}`);
		const signature = entry.slice(0, end);
		const extended = signature.includes("options:") || signature.includes("options?:") ? signature.replace(" }", ", useSystemInput?: boolean }") : `${signature}, options?: { useSystemInput?: boolean }`;
		const motion = method === "mouseMove" ? " 使用 moveBy 时，请让 useSystemInput 与按住该鼠标按钮所用的输入方式保持一致。" : "";
		return extended + entry.slice(end) + motion;
	});
	if (catalog.includes(defaultDisruptionGuidance)) return catalog.replace(defaultDisruptionGuidance, `${disruptionGuidance(true)}\n\n${systemInputApproval}`);
	return `${catalog}\n\n${systemInputApproval}`;
}
//#endregion
export { COMMON_GUIDANCE, CUA_PROMPT_SECTION_NAME, PLATFORM_INPUT_NOTES, withHeldInputGuidance, withSystemInputGuidance };
