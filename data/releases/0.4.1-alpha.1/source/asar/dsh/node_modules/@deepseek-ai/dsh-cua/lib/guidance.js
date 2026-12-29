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
	holdMs: z.number().int().nonnegative().optional().describe("Milliseconds between each mouse press and release; omitted for an ordinary click.")
};
const window = {
	...app,
	windowId
};
const jsonValue = z.json();
/** Provider-issued element reference from an accessibility observation. */
const elementId = z.string().min(1).describe("Opaque string defined by the platform provider, valid for at least the lifetime of one snapshot.");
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
	normalized: z.literal(false).optional().describe("Omitted or false uses pixels in the latest screenshot returned by this tool.")
};
const normalizedCoordinate = {
	...coordinate,
	normalized: z.literal(true).describe("Use integer thousandths of the window width and height, from 0 to 999."),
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
const MOTION_DESCRIPTION = "Use signed 32-bit integers for [dx, dy]. Positive x moves right and positive y moves down. Using moveBy and normalized together is not supported.";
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
const systemInputOption = { useSystemInput: z.boolean().optional().describe("True sends system keyboard or mouse input and presses any requested keyboard modifiers. Omitted or false uses the provider default.") };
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
			includeMenus: z.boolean().optional().describe("Expand menu contents; omitted or false shows menu-bar entries only."),
			details: z.boolean().optional().describe("Include identifiers, global native bounds and complete action names."),
			showDiff: z.boolean().optional().describe("Request changes since the previous comparable tree. Omit or pass false to request the full tree."),
			maxElements: traversalLimit.optional().describe("Maximum nodes to visit on this read. Omission uses the provider setting."),
			maxDepth: traversalLimit.optional().describe("Maximum depth to traverse on this read. Omission uses the provider setting.")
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
const systemInputApproval = "System keyboard or mouse input is the most disruptive option (level 1). Pass useSystemInput: true only when less disruptive actions cannot complete the task. Omitting the option or passing false uses the provider default. When approval is enabled, the first explicit system input requests permission; otherwise it executes immediately. The approval question interrupts the user; approval or refusal lasts until this session closes or DSH restarts. Approval does not change later calls: pass true on each system operation. If the user dismisses the request, ask again only if they request it. Wait for an outstanding request to finish. Subagents cannot request system input.";
function disruptionGuidance(systemInput) {
	return `Computer Use actions have four levels of disruption:

1. **Level 1 — System input.** The action uses the system mouse or keyboard and can interrupt the user’s own input. ${systemInput ? "You can request system input." : "System input is disabled by the user in Computer Use settings, so you cannot request it."}
2. **Level 2 — Foreground focus.** Activating the target app takes focus from the user’s current window. This does not prompt for approval.
3. **Level 3 — Background window restore.** Restoring a minimized window changes the desktop layout without taking focus. Other windows may still cover it.
4. **Level 4 — No interruption.** The action runs in the background without restoring a window, taking focus, or using the system mouse or keyboard.

Use the least disruptive action that can complete the task. Start in the background. When a control in the current accessibility tree has the default action you need, prefer invoke(id) over click(id) or a coordinate click. invoke usually does not require activating the app. It never moves the pointer. If a minimized window must be visible, use window.show() to restore it in the background (level 3) and check its state. Use app.activate() only when the operation needs the foreground (level 2); explain the focus change first.`;
}
const defaultDisruptionGuidance = disruptionGuidance(false);
/** Async method catalog with consent and observation rules, grouped by observation, mouse, and keyboard. */
const COMMON_GUIDANCE = `Use cua to observe and operate native applications. Always use cua.getCapabilities() to confirm whether a specific API is available on the current platform; its reported capabilities take precedence over availability statements in these instructions. All methods are async. Actions report dispatch evidence, not verified completion. If sessionLocked is true or an operation reports SESSION_LOCKED, stop UI actions and ask the user to unlock the desktop session; null or unknown means verify a usable unlocked desktop session first. cua.getApp requests user consent; if access is denied or revoked, stop using that application until the user explicitly permits another request, and never bypass a refusal or switch tools to avoid it. Never replay uncertain input without a fresh observation.

${defaultDisruptionGuidance}

Call inspect(...values) to display selected observation results.

Signatures show resolved return values after await. ActionResult = { dispatched: boolean, foregroundChanged?: boolean | null }; foregroundChanged is omitted when not sampled and null when the sample is unavailable. JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }; numbers must be finite. App is the application object with readonly app.appHandle: string (opaque) and the methods listed below for app level. Window is the window object with readonly window.windowId: string and the methods listed below for window level. Window IDs are opaque provider-issued strings; preserve them verbatim.

CuaAppInfo = { id: string, displayName: string, identity: string | null, isRunning: boolean, pid?: number }. Pass id unchanged to cua.getApp. For entries sharing the same id, pass identity unchanged or String(pid), when available, to select the intended entry.

Supported modifier names depend on the platform and the operation; see the platform guidance.

Setup and discovery:
- cua.getCapabilities() -> { platform: string, permissions: { accessibility: boolean, screenRecording: boolean }, appLevelAccessibility: boolean, systemInput: boolean, keyboard: ('app' | 'window')[], sessionLocked: boolean | null, methods: string[], coordinateSpace: 'screenshot-pixels', browser: false } — inspect reported permissions, sessionLocked, methods, and keyboard scopes without requesting permissions.
- cua.listApps() -> CuaAppInfo[] — list running applications exposed by the provider.
- cua.findApps(query: string | null) -> CuaAppInfo[] — query is a partial-match search string for discoverable applications, including stopped apps. Discovery does not launch applications. Pass an empty string or null to list all discoverable apps without a match-count limit. Excessive matches for a nonempty query reject instead of truncating. Whitespace-only queries reject; strings are not trimmed. Response-size and operation-time limits still apply.
- cua.getState() -> { apps: CuaAppInfo[], browsers: [] } — return the running application list from listApps(), together with an empty browser list.
- cua.getApp(selector: string) -> App — select an application by a returned id or non-null identity, or by an exact name, bundle ID or absolute path where supported, and return without reading the accessibility tree or activating a window. If the application isn't running, launch() is implicitly called to start it in the background.
- app.getWindows() -> { windowId: string, appName: string, title: string, bounds: { x: number, y: number, width: number, height: number }, isOnScreen: boolean, onCurrentSpace: boolean | null }[] — enumerate windows with global native bounds; null onCurrentSpace means unknown Space membership.
- app.getWindow(windowId: string) -> Window — select a window by an ID from getWindows without reading the accessibility tree. Use IDs from the intended app; window validation follows platform rules.
- app.launch() -> ActionResult — use only when the task requires a new application instance. To work with the app selected by cua.getApp(), use the returned App directly, for example with app.getWindows().
- app.activate() -> ActionResult — request explicit foreground activation; use only when foreground access is required.
- app.show() -> { dispatched: boolean, windowId: string | null, foregroundChanged: boolean | null } — show an application window. Use the returned windowId to select it.
- window.show() -> { dispatched: boolean, windowId: string | null, foregroundChanged: boolean | null } — show the specified window.

## Accessibility tree
Available at app or window level depending on the platform.

Read getAccessibilityTree explicitly before using element ids. Selection and screenshots do not read or replace the current accessibility snapshot. Element ids are opaque strings from the latest successful tree; the object facade keeps one current snapshot per app across its repeated app and window objects, a new read replaces it, and a failed read invalidates the previous one. Repeated strings can appear for different elements, so do not reuse an old id blindly, and element operations do not fall back to pointer input or typing.
- getAccessibilityTree(options?: { includeMenus?: boolean, details?: boolean, showDiff?: boolean, maxElements?: number, maxDepth?: number }) -> string — set the node count or depth for one read. Omitted limits use the provider settings. includeMenus expands menu contents and details adds identifiers, native bounds, and complete action names.
- listActions(elementId: string) -> string[] — list the actions an element advertises.
- getActionSchema(action: string) -> JSON Schema — query the parameter schema for an action.
- invoke(elementId: string) -> ActionResult — invoke the element's default action; dispatched is false when it has none.
- performAction(elementId: string, action: string, argument?: JsonValue) -> ActionResult — perform an observed action with an optional direct JSON argument.
- setValue(elementId: string, value: JsonValue) -> ActionResult — write a control value.
- selectText(elementId: string, text: string, options?: { prefix?: string, suffix?: string, selectionType?: 'text' | 'cursor_before' | 'cursor_after' }) -> ActionResult — select one literal occurrence or place the cursor beside it, using adjacent context to disambiguate.

## Screenshots
Use an explicit window for screenshots.
- getScreenshot() -> Image — capture the selected window as a stored image with readonly attachmentId, path, width, and height. Pass selected screenshots to inspect(...values) to display them; read the window ID from window.windowId.

## Simulated mouse
Use an explicit window for pointer input. Pixel positions require a screenshot. Normalized positions require getAccessibilityTree or a screenshot of that window.
- ${hoverSignature} -> { dispatched: boolean, foregroundChanged?: boolean | null, hoverRoute: 'accessibility' | 'system-pointer' | 'window-message', systemPointerMoved: boolean } — With moveBy: true, no screenshot or accessibility tree is required. ${MOTION_DESCRIPTION} hoverRoute identifies delivery. systemPointerMoved reports requested pointer movement, not the final position. Later calls do not restore it.
- toggleMouse(mouseButton: 'left' | 'right' | 'middle', direction: 'down' | 'up') -> ActionResult — press or release the specified mouse button at the current pointer position without moving it. No coordinates are accepted. Send 'up' to release a held button immediately.
- click(target: string | [number, number], options?: { mouseButton?: 'left' | 'right' | 'middle', clickCount?: 1 | 2, modifiers?: Modifier[], holdMs?: number, normalized?: boolean }) -> ActionResult — click an element id or point, or perform a left-button double-click; holdMs controls the press duration of each press.
- scroll(options: { x: number, y: number, deltaLinesX: number, deltaLinesY: number, normalized?: boolean }) -> ActionResult — scroll at a point; deltas are integers from -10 to 10 with at least one nonzero, and positive values reveal content above or left.
- drag(from: [number, number], to: [number, number], options?: { mouseButton?: 'left' | 'right' | 'middle', modifiers?: Modifier[], normalized?: boolean }) -> ActionResult — drag between two points of one window.

A string target is an element id; coordinate targets are [x, y] and are pixels in the latest returned screenshot by default. With normalized: true they are integer thousandths of the window width and height from 0 to 999, based on the current accessibility observation or screenshot. Left clicks support one or two presses; right and middle clicks support one. On FOREGROUND_REQUIRED, check whether an accessibility action can complete the task in the background. If foreground input is necessary, explain why, call app.activate() and observe again. WINDOW_OBSCURED means another window or system interface covers the target point; do not repeat the same input, and follow an alternative that the error names. Read fresh state after actions, and treat WINDOW_CHANGED, STALE_SNAPSHOT, and SCREENSHOT_REQUIRED as requiring the stated fresh observation or capture before any retry.

## Simulated keyboard
Available at app or window level depending on the platform.
- typeText(text: string) -> ActionResult — type literal text at the app's current focus; line endings send Return and tabs send Tab.
- paste(text: string, options?: { format?: 'text' | 'html' }) -> ActionResult — deliver text or HTML through the app's Paste command, restoring prior clipboard contents unless another writer changes them; a Paste failure is surfaced without substituting typeText, and PASTE_NOT_CONSUMED means inspect before any retry.
- pressKey(key: string, modifiers?: Modifier[]) -> ActionResult — press and release one complete keystroke. For example pressKey('Tab', ['shift']) or pressKey('+'). Key names are platform-defined strings. Pass key and modifiers separately; do not pack them into a chord string.
- sendKeyEvent(key: string, direction: 'down' | 'up') -> ActionResult — send one key-down or key-up event; key accepts a single key name, including a modifier.

${PLATFORM_INPUT_NOTES}click, drag, and pressKey are convenience operations; sendKeyEvent, mouseMove, and toggleMouse are primitive operations. For complex action combinations, decompose convenience operations into sequences of primitive operations supported by the current platform.`;
/** Add held-input behavior where the provider supplies native ownership and cleanup.
* @param guidance - Provider instructions including the shared operation catalog.
* @returns Instructions for a provider with held-input state support.
*/
function withHeldInputGuidance(guidance) {
	return guidance.replace("click, drag, and pressKey are convenience operations;", `Explicit downs from sendKeyEvent and toggleMouse remain held across programs and turns until an explicit up releases them through the same target. After a successful run_code or cua_run_code, a system reminder lists any remaining keys and mouse buttons, their targets and input modes. No reminder is added when none remain. Program failure, a received cancellation, connection closure, and disposal release owned inputs together in reverse dispatch order. After a DSH stop, the next CUA operation waits for any pending cleanup. A client pause between completed MCP calls is not observable by the server, so held input can remain pressed. pressKey, typeText, click, and complete drag release their own inputs within the operation.

click, drag, and pressKey are convenience operations;`);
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
		const motion = method === "mouseMove" ? " For moveBy, match useSystemInput to the held mouse button." : "";
		return extended + entry.slice(end) + motion;
	});
	if (catalog.includes(defaultDisruptionGuidance)) return catalog.replace(defaultDisruptionGuidance, `${disruptionGuidance(true)}\n\n${systemInputApproval}`);
	return `${catalog}\n\n${systemInputApproval}`;
}
//#endregion
export { COMMON_GUIDANCE, CUA_PROMPT_SECTION_NAME, PLATFORM_INPUT_NOTES, withHeldInputGuidance, withSystemInputGuidance };
