//#region lib/types/index.js
/** Cordis plugin name. */
const name = "progress-updates";
/** Service that owns scoped prompt sections. */
const inject = ["systemPrompt"];
/**
* Ask the agent to report progress at natural checkpoints.
* @param ctx - Scope in which the guidance applies.
*/
function apply(ctx) {
	ctx.systemPrompt.section({
		name: "behavior:progress-updates",
		order: ctx.systemPrompt.getSectionOrder("BEHAVIOR_PROGRESS_UPDATES"),
		text: "在开始前以及到达自然检查点时，向用户发送 1–2 句话的进展更新，以便他们跟上进度。说明你刚刚发现或完成了什么，以及接下来要做什么。"
	});
}
//#endregion
export { apply, inject, name };
