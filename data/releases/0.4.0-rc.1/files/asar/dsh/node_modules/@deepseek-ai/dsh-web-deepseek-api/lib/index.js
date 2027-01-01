import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { extractTextContent } from "@deepseek-ai/dsh-llm/message";
import { errorMessage } from "@deepseek-ai/dsh-error";
import { WebError } from "@deepseek-ai/dsh-web";
//#region lib/types/transport.js
const USER_AGENT = "deepseek-harness/0.0.1";
/**
* Check synchronously whether an operation has a source to try, without reading credentials.
* @param auth - Sources for the operation.
* @returns Whether any source exists: a credential kind bound to the endpoint, or a misconfigured source the
*   operation reports.
*/
function hasDeepSeekWebCredential(auth) {
	return auth.sources.length > 0;
}
/**
* Check whether an operation would find a credential, reading the sources in the order {@link dispatchDeepSeekWeb}
* does. Each source is only asked whether a credential is configured, so a malformed or wrong key counts as ready. A
* misconfigured source or a failed read answers false without reading later sources, because the operation fails there
* too. Nothing is sent and nothing is retained.
* @param auth - Sources for the operation.
* @returns Whether a source before any misconfigured or unreadable one is present.
*/
async function isDeepSeekWebAuthReady(auth) {
	for (const source of auth.sources) {
		if (source.kind === "misconfigured") return false;
		try {
			if (await source.configured()) return true;
		} catch (_unreadableCredential) {
			return false;
		}
	}
	return false;
}
/** Narrow a remote JSON object.
* @param value - Untrusted JSON.
* @returns Whether readable object fields exist.
*/
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** Report malformed upstream JSON without embedding response content.
* @returns The stable provider error.
*/
function invalidResponse() {
	return new WebError("DeepSeek 返回了无效的响应体", "WEB_PROVIDER_ERROR");
}
/** Dispatch one operation using a single settings and credential snapshot: one request, with the first present source.
* @param options - Ordered authentication sources for this operation.
* @param request - JSON payload and response decoder.
* @param signal - Caller cancellation signal.
* @returns The validated provider result.
*/
async function dispatchDeepSeekWeb(options, request, signal) {
	const { body, decode, recordRequest, guidance } = request;
	const auth = await authorize(options, signal);
	const { endpoint } = auth;
	await request.waitToSend?.(signal);
	throwIfSearchAborted(signal);
	recordRequest?.(endpoint);
	throwIfSearchAborted(signal);
	let response;
	const live = requestSignal(signal, auth.revoked);
	/**
	* The failure of an interrupted request: the caller's cancellation first, then the withdrawal of the sent credential.
	* @param error - what the interrupted fetch or body read threw.
	* @returns the failure to report, or undefined when `error` is no interruption.
	*/
	const interrupted = (error) => {
		if (signal?.aborted === true) return searchAborted(signal, error);
		if (auth.revoked?.aborted === true) return credentialWithdrawnError(auth.kind, error);
		return isAbortError(error) ? searchAborted(signal, error) : void 0;
	};
	try {
		response = await fetch(endpoint, {
			method: "POST",
			redirect: "error",
			headers: {
				...auth.headers,
				...request.headers,
				"content-type": "application/json",
				"accept": "application/json",
				"user-agent": USER_AGENT
			},
			body: JSON.stringify(body),
			...live !== void 0 ? { signal: live } : {}
		});
	} catch (error) {
		throw interrupted(error) ?? searchEndpointError(guidance, endpoint, `DeepSeek 网络请求失败：${String(error)}`, error);
	}
	if (!response.ok) {
		const status = response.status;
		let message = `DeepSeek API 错误（HTTP ${status}）`;
		let aborted;
		try {
			const parsed = await response.json();
			if (isRecord(parsed)) {
				const detail = typeof parsed.error === "string" ? parsed.error : isRecord(parsed.error) ? parsed.error.message : parsed.message;
				if (typeof detail === "string" && detail.length > 0) message += `: ${detail}`;
			}
		} catch (error) {
			aborted = interrupted(error);
		}
		if (status === 401) {
			try {
				await auth.reject?.();
			} catch (_invalidationFailed) {}
			if (auth.kind === "account") throw aborted ?? accountRejectedError(message);
		}
		if (aborted !== void 0) throw aborted;
		throw searchEndpointError(guidance, endpoint, message);
	}
	try {
		const payload = await response.json();
		throwIfSearchAborted(signal);
		return decode(payload);
	} catch (error) {
		const stopped = interrupted(error);
		if (stopped !== void 0) throw stopped;
		throw searchEndpointError(guidance, endpoint, error instanceof WebError ? error.message : `DeepSeek 返回了无法处理的响应体：${String(error)}`, error);
	}
}
/**
* The signal one request runs under: the caller's cancellation and the withdrawal of the credential it carries.
* @param signal - caller cancellation, when the caller supplies one.
* @param revoked - withdrawal of the sent credential, when its authorization offers one.
* @returns the composed signal, or undefined when neither exists.
*/
function requestSignal(signal, revoked) {
	if (signal === void 0 || revoked === void 0) return signal ?? revoked;
	return AbortSignal.any([signal, revoked]);
}
/**
* Report a request that ended because the owner withdrew the credential it carried. The caller did not cancel, so the
* failure is the provider's.
* @param kind - kind of the withdrawn credential.
* @param cause - what the interrupted fetch or body read threw.
* @returns the provider failure, with sign-in guidance for an account credential.
*/
function credentialWithdrawnError(kind, cause) {
	return new WebError(kind === "account" ? "DeepSeek 账号在本次网络请求完成前已退出登录。请引导用户重新登录 DeepSeek；无需更改端点。" : "本次网络请求携带的凭据在请求完成前已被撤回。请引导用户在“模型”页面检查该凭据。", "WEB_PROVIDER_ERROR", { cause });
}
/** Replace endpoint guidance with sign-in guidance when DeepSeek rejects the account token. */
function accountRejectedError(message) {
	return new WebError(`${message}\n\nDeepSeek 拒绝了本次网络请求所用的账号登录。请引导用户重新登录 DeepSeek；无需更改端点。`, "WEB_PROVIDER_ERROR");
}
/**
* Add endpoint recovery instructions to failures that occur after request dispatch begins.
* @param options - the plugin and settings fields the guidance names.
* @param endpoint - the dispatched endpoint.
* @param message - the failure description.
* @param cause - the underlying failure, when one exists.
* @returns the provider failure with recovery instructions.
*/
function searchEndpointError(options, endpoint, message, cause) {
	const { subject, plugin } = options;
	const baseURLField = `${plugin}.${options.baseURLField}`, apiKeyEnvField = `${plugin}.${options.apiKeyEnvField}`;
	const recovery = options.custom ? `${subject} 会通过 ${apiKeyEnvField} 将 API 密钥发送到 ${baseURLField}。如果该端点并非预期端点，请引导用户修正 ${baseURLField} 和 ${apiKeyEnvField}，或移除两者，使 ${subject} 使用会话的 DeepSeek 凭据。` : `${subject} 根据其凭据所属的 DeepSeek 模型提供方的 base URL 推导出此端点。如果该端点并非预期端点，请引导用户在“模型”页面检查该提供方的 base URL，或将 ${baseURLField} 设为受信任的 DeepSeek 端点，并将 ${apiKeyEnvField} 设为其 API 密钥的凭据引用。`;
	return new WebError(`${message}\n\n本次网络请求使用的端点为 ${JSON.stringify(endpoint)}。${recovery} 只有用户才能选择或更改端点。`, "WEB_PROVIDER_ERROR", cause === void 0 ? void 0 : { cause });
}
/**
* Release the credential of the first present source without retaining it on the provider.
* @param auth - the caller's ordered sources, each bound to the endpoint its credential is sent to.
* @param signal - abort signal for the surrounding operation.
* @returns the authorization of the first present source.
* @throws {@link WebError} `WEB_PROVIDER_MISCONFIGURED` at a misconfigured source, `WEB_PROVIDER_ERROR` when a read
*   fails, `WEB_ABORTED` on cancellation, and `WEB_PROVIDER_CREDENTIAL_MISSING` when no source is present.
*/
async function authorize(auth, signal) {
	throwIfSearchAborted(signal);
	for (const source of auth.sources) {
		throwIfSearchAborted(signal);
		if (source.kind === "misconfigured") throw new WebError(source.message, "WEB_PROVIDER_MISCONFIGURED");
		const authorization = await resolveCredential(() => source.resolve(signal), signal);
		if (authorization !== void 0) return authorization;
	}
	throw new WebError(auth.missingCredentialMessage ?? "DeepSeek 网络访问没有可发送的凭据", "WEB_PROVIDER_CREDENTIAL_MISSING");
}
/**
* Run one credential resolver under the search's cancellation signal. An
* already-cancelled search never starts the resolver.
* @param resolve - the resolver; a synchronous throw is mapped like a rejection.
* @param signal - abort signal for the surrounding search.
* @returns the resolved credential, or undefined when the resolver supplied none.
* @throws {@link WebError} `WEB_ABORTED` on cancellation, `WEB_PROVIDER_ERROR` when the resolver fails.
*/
async function resolveCredential(resolve, signal) {
	throwIfSearchAborted(signal);
	try {
		return await abortable(resolve(), signal);
	} catch (error) {
		if (signal?.aborted === true || isAbortError(error)) throw searchAborted(signal, error);
		throw new WebError(`DeepSeek 网络凭据解析失败：${String(error)}`, "WEB_PROVIDER_ERROR", { cause: error });
	}
}
/**
* Race a same-process asynchronous preflight against caller cancellation. The
* attached settlement handlers keep observing an uncooperative operation after
* abort so a later rejection cannot become unhandled.
*/
function abortable(operation, signal) {
	if (signal === void 0) return operation;
	if (signal.aborted) {
		operation.catch(() => {});
		return Promise.reject(searchAborted(signal));
	}
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			reject(searchAborted(signal));
		};
		signal.addEventListener("abort", onAbort, { once: true });
		operation.then((value) => {
			signal.removeEventListener("abort", onAbort);
			resolve(value);
		}, (error) => {
			signal.removeEventListener("abort", onAbort);
			reject(error instanceof Error ? error : new Error(String(error), { cause: error }));
		});
	});
}
/** Throw the provider's stable cancellation error when the caller already aborted. */
function throwIfSearchAborted(signal) {
	if (signal?.aborted === true) throw searchAborted(signal);
}
/**
* Build the provider's stable cancellation error while retaining the caller's reason.
* @param signal - the aborted caller signal; its reason becomes the cause.
* @param fallback - the cause when the signal has not aborted, such as a fetch `AbortError`.
* @returns a `WEB_ABORTED` error.
*/
function searchAborted(signal, fallback) {
	return new WebError("DeepSeek 网络请求已中止", "WEB_ABORTED", { cause: signal?.aborted === true ? signal.reason : fallback });
}
/** True for a fetch/`AbortSignal` abort, surfaced as `WEB_ABORTED`. */
function isAbortError(error) {
	return error instanceof DOMException && error.name === "AbortError";
}
//#endregion
//#region lib/types/fetch.js
/** Stable id the Fetch API provider registers under in the fetch registry. */
const DEEPSEEK_FETCH_API_PROVIDER_ID = "deepseek-fetch-api";
/**
* Fetch page Markdown through the DeepSeek Fetch API. The API reports neither the
* target's status nor a final URL, and it fails when the target yields no usable
* content, so a success is the requested page retrieved with HTTP 200.
*/
var DeepSeekFetchApiProvider = class {
	resolveOptions;
	id = DEEPSEEK_FETCH_API_PROVIDER_ID;
	/** Picker description: what this provider suits and what it costs or cannot do. */
	description = {
		en: "Can't reach intranet or local addresses. Incurs charges, paid by the account or API key chosen under Billing.",
		zh: "无法访问内网和本机。会产生费用，由「计费方式」选定的账号或 API Key 支付。",
		ja: "イントラネットやローカルのアドレスにはアクセスできません。料金が発生し、「課金方法」で選んだアカウントまたは API キーに請求されます。",
		es: "No puede acceder a direcciones de la intranet ni locales. Genera cargos, que paga la cuenta o la clave de API elegida en Facturación.",
		fr: "N'accède pas aux adresses intranet ou locales. Entraîne des frais, payés par le compte ou la clé API choisi dans Facturation.",
		de: "Erreicht keine Intranet- oder lokalen Adressen. Verursacht Kosten, die das unter Abrechnung gewählte Konto oder der API-Schlüssel trägt.",
		ru: "Адреса интрасети и локальные адреса недоступны. Услуга платная: оплата идёт с аккаунта или ключа API, выбранного в разделе «Оплата».",
		pt: "Não acessa endereços da intranet nem locais. Gera cobranças, pagas pela conta ou chave de API escolhida em Cobrança."
	};
	/** @param resolveOptions - the options for the NEXT fetch, read once at each fetch's entry. */
	constructor(resolveOptions) {
		this.resolveOptions = resolveOptions;
	}
	available() {
		return hasDeepSeekWebCredential(this.resolveOptions().auth);
	}
	fetch(request, signal) {
		const options = this.resolveOptions();
		return dispatchDeepSeekWeb(options.auth, {
			body: { url: request.url },
			decode: (payload) => {
				if (!isRecord(payload) || typeof payload.content !== "string") throw invalidResponse();
				return {
					url: request.url,
					statusCode: 200,
					body: {
						kind: "text",
						content: payload.content
					},
					truncated: false
				};
			},
			guidance: options.guidance
		}, signal);
	}
};
//#endregion
//#region lib/types/search.js
/** Stable id the Search API provider registers under in the search registry. */
const DEEPSEEK_SEARCH_API_PROVIDER_ID = "deepseek-search-api";
/** Default Search and Fetch API base, including its `/v1/tools` prefix; `/search` and `/fetch` are appended. */
const DEEPSEEK_WEB_API_BASE_URL = "https://api.deepseek.com/v1/tools";
/** Default Search API result count, the service's own default. */
const DEEPSEEK_DEFAULT_COUNT = 10;
/** Default Search requests started per second, the service's account-wide 5 QPS limit. */
const DEEPSEEK_SEARCH_REQUESTS_PER_SECOND = 5;
/** Longest `ori_question` the Search API accepts, in characters. */
const ORIGINAL_QUESTION_MAX_CHARS = 128;
/**
* Validate a Search API response and project its sources into the web service.
* @param response - untrusted JSON from the Search endpoint.
* @returns sources with provider order, the display `snippet`, the model-facing `summary`, and nullable
*   publication dates preserved.
* @throws {@link WebError} when the response does not contain valid search results.
*/
function mapSearchResponse(response) {
	if (!isRecord(response) || !Array.isArray(response.results)) throw invalidResponse();
	return {
		sources: response.results.map((item) => {
			if (!isRecord(item) || typeof item.url !== "string" || item.url.length === 0 || typeof item.title !== "string" || typeof item.snippet !== "string" || item.summary !== void 0 && typeof item.summary !== "string" || item.date !== null && typeof item.date !== "string") throw invalidResponse();
			return {
				url: item.url,
				...item.title.length > 0 ? { title: item.title } : {},
				...item.snippet.length > 0 ? { snippet: item.snippet } : {},
				...typeof item.summary === "string" && item.summary.length > 0 ? { summary: item.summary } : {},
				...item.date !== null && item.date.length > 0 ? { publishedAt: item.date } : {}
			};
		}),
		truncated: false
	};
}
/**
* Search through the DeepSeek Search API. HTTP redirects fail as `WEB_PROVIDER_ERROR`;
* failures after dispatch name the endpoint and tell the model how the user can configure it.
*/
var DeepSeekSearchApiProvider = class {
	resolveOptions;
	id = DEEPSEEK_SEARCH_API_PROVIDER_ID;
	/** Monotonic start times (ms) of requests inside the current window, oldest first. */
	starts = [];
	/** Picker description: what this provider suits and what it costs or cannot do. */
	description = {
		en: "Incurs charges, paid by the account or API key chosen under Billing.",
		zh: "会产生费用，由「计费方式」选定的账号或 API Key 支付。",
		ja: "料金が発生し、「課金方法」で選んだアカウントまたは API キーに請求されます。",
		es: "Genera cargos, que paga la cuenta o la clave de API elegida en Facturación.",
		fr: "Entraîne des frais, payés par le compte ou la clé API choisi dans Facturation.",
		de: "Verursacht Kosten, die das unter Abrechnung gewählte Konto oder der API-Schlüssel trägt.",
		ru: "Услуга платная: оплата идёт с аккаунта или ключа API, выбранного в разделе «Оплата».",
		pt: "Gera cobranças, pagas pela conta ou chave de API escolhida em Cobrança."
	};
	/**
	* @param resolveOptions - the options for the NEXT search, read once at each
	* search's entry so one search never mixes two settings sections.
	*/
	constructor(resolveOptions) {
		this.resolveOptions = resolveOptions;
	}
	available() {
		const options = this.resolveOptions();
		return hasDeepSeekWebCredential(options.auth) && isPositiveInteger(options.count) && isPositiveInteger(options.requestsPerSecond);
	}
	async search(request, signal) {
		const options = this.resolveOptions();
		const question = boundedQuestion(options.originalQuestion?.());
		return dispatchDeepSeekWeb(options.auth, {
			body: {
				query: request.query,
				count: Math.min(options.count, request.maxResults ?? options.count),
				need_content: false,
				...question === void 0 ? {} : { ori_question: question }
			},
			decode: mapSearchResponse,
			waitToSend: (waitSignal) => this.waitForRequestSlot(options.requestsPerSecond, waitSignal),
			guidance: options.guidance
		}, signal);
	}
	/**
	* Wait until fewer than `limit` requests started within the last second,
	* inclusive of its first millisecond, then record this start.
	* @throws {@link WebError} `WEB_ABORTED` when `signal` aborts while waiting.
	*/
	async waitForRequestSlot(limit, signal) {
		for (;;) {
			if (signal?.aborted === true) throw searchAborted(signal);
			const now = performance.now();
			let oldest = this.starts[0];
			while (oldest !== void 0 && oldest < now - 1e3) {
				this.starts.shift();
				oldest = this.starts[0];
			}
			if (oldest === void 0 || this.starts.length < limit) {
				this.starts.push(now);
				return;
			}
			await abortableDelay(oldest + 1001 - now, signal);
		}
	}
};
/** Resolve after `ms`, or early when `signal` aborts; the caller rechecks the signal. */
function abortableDelay(ms, signal) {
	return new Promise((resolve) => {
		const onAbort = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}
/**
* Bound the triggering question to what `ori_question` accepts: whitespace
* collapses to single spaces and the first 128 characters remain.
* @param question - the user question, when one exists.
* @returns the bounded question, or undefined when nothing remains.
*/
function boundedQuestion(question) {
	const collapsed = question?.replace(/\s+/gu, " ").trim() ?? "";
	if (collapsed.length === 0) return void 0;
	return Array.from(collapsed).slice(0, ORIGINAL_QUESTION_MAX_CHARS).join("");
}
/** True for positive integral request limits. */
function isPositiveInteger(value) {
	return Number.isInteger(value) && value > 0;
}
//#endregion
//#region lib/types/index.js
/** Cordis plugin name used by loader diagnostics. */
const name = "web-deepseek-api";
/** The web seam both providers register into, and the DeepSeek authentication their operations ask for credentials. */
const inject = ["web", "deepseekAuth"];
const Config = z.object({
	count: z.number().step(1).min(1).max(50).default(10).volatile(),
	searchRequestsPerSecond: z.number().step(1).min(1).default(5).volatile(),
	sendOriginalQuestion: z.boolean().default(true).volatile(),
	searchBilling: z.union([
		"auto",
		"account",
		"api-key"
	]).default("auto").volatile(),
	fetchBilling: z.union([
		"auto",
		"account",
		"api-key"
	]).default("auto").volatile(),
	searchBaseURL: z.string().volatile(),
	searchApiKeyEnv: z.string().role("credential-ref").volatile(),
	fetchBaseURL: z.string().volatile(),
	fetchApiKeyEnv: z.string().role("credential-ref").volatile()
});
/** Path prefix of the Search and Fetch APIs under a DeepSeek origin. */
const TOOLS_PATH = "/v1/tools";
/** Credential reference of the official DeepSeek API key. */
const DEEPSEEK_API_KEY = credentialRef("DEEPSEEK_API_KEY");
/** Rule of an `auto` billing by the credential kind that bills the conversation's model route. */
const CONVERSATION_RULE = {
	"account": "account-conversation",
	"api-key": "official-conversation",
	"other": "other-conversation"
};
/**
* Launch-environment variable naming the DeepSeek deployment the model routes default to. Without the account route,
* its origin receives the signed-in account's credential.
*/
const DEEPSEEK_BASE_URL_ENV = "DEEPSEEK_BASE_URL";
/** Display names, configuration prefix, and operation path of each capability. */
const CAPABILITY = {
	search: {
		subject: "Search",
		prefix: "search",
		path: "/search"
	},
	fetch: {
		subject: "Fetch",
		prefix: "fetch",
		path: "/fetch"
	}
};
/**
* Read the text of the latest human prompt, the question that triggered the
* current turn. Injected user-role context carries another source kind.
* @param session - the initiating Session, when the search runs inside one.
* @returns the prompt's joined text blocks, or undefined without a prompt.
*/
function latestUserQuestion(session) {
	const prompt = session?.deriveMessages().findLast((message) => message.role === "user" && message.source.kind === "user");
	if (prompt === void 0) return void 0;
	return extractTextContent(prompt.content, { separator: "\n" });
}
/**
* Register the Search API and Fetch API providers over one live settings section. Each operation reads one settings
* snapshot and the route of the initiating Session's latest model request; each `ready()` call reads one settings
* snapshot and the route its caller names. Both resolve the same ordered credentials.
* @param ctx - plugin context owning both registrations.
* @param config - live settings, read once per operation.
*/
function apply(ctx, config) {
	const own = (capability) => capability === "search" ? {
		baseURL: config.searchBaseURL.get(),
		ref: config.searchApiKeyEnv.get(),
		billing: config.searchBilling.get()
	} : {
		baseURL: config.fetchBaseURL.get(),
		ref: config.fetchApiKeyEnv.get(),
		billing: config.fetchBilling.get()
	};
	const target = (capability, llmProvider) => resolveTarget(ctx, capability, own(capability), llmProvider);
	const current = (capability) => target(capability, ctx.get("agents")?.currentInitiator()?.session.requestContext()?.provider);
	const ready = (capability) => (llmProvider) => isDeepSeekWebAuthReady(target(capability, llmProvider).auth);
	const searchApi = new DeepSeekSearchApiProvider(() => ({
		...current("search"),
		count: config.count.get(),
		requestsPerSecond: config.searchRequestsPerSecond.get(),
		...config.sendOriginalQuestion.get() ? { originalQuestion: () => latestUserQuestion(ctx.get("agents")?.currentInitiator()?.session) } : {}
	}));
	const fetchApi = new DeepSeekFetchApiProvider(() => current("fetch"));
	ctx.web.registerSearchProvider({
		id: searchApi.id,
		description: searchApi.description,
		available: () => searchApi.available(),
		ready: ready("search"),
		search: (request, signal) => searchApi.search(request, signal)
	});
	ctx.web.registerFetchProvider({
		id: fetchApi.id,
		description: fetchApi.description,
		available: () => fetchApi.available(),
		ready: ready("fetch"),
		fetch: (request, signal) => fetchApi.fetch(request, signal)
	});
}
/**
* Resolve the ordered credentials and endpoint guidance of one capability without reading credential values.
* `ctx.deepseekAuth` orders the credential kinds and binds each to the capability's path under the origin of its
* deployment.
* @param ctx - context with the DeepSeek authentication service.
* @param capability - the capability being resolved.
* @param own - the capability's own base URL and credential reference, where empty values count as unset, and its
*   billing.
* @param llmProvider - provider route of the model request the operation serves.
* @returns the authentication sources and the settings endpoint failures name.
*/
function resolveTarget(ctx, capability, own, llmProvider) {
	const { subject, prefix, path } = CAPABILITY[capability];
	const guidance = (custom) => ({
		subject,
		plugin: name,
		custom,
		baseURLField: `${prefix}BaseURL`,
		apiKeyEnvField: `${prefix}ApiKeyEnv`
	});
	const ownBaseURL = nonEmpty(own.baseURL), ownRef = nonEmpty(own.ref);
	if (ownBaseURL !== void 0 || ownRef !== void 0) {
		const reference = ownRef === void 0 ? DEEPSEEK_API_KEY : credentialRef(ownRef);
		const baseURL = ownBaseURL ?? "https://api.deepseek.com/v1/tools";
		const json = JSON.stringify(reference);
		const sources = ctx.deepseekAuth.candidates({
			consumer: name,
			accepts: ["api-key"],
			billing: "api-key",
			destination: { url: `${baseURL.replace(/\/+$/u, "")}${path}` },
			connections: { "api-key": {
				baseURL,
				reference
			} }
		}).filter(isCandidate);
		return {
			guidance: guidance(true),
			auth: {
				sources,
				missingCredentialMessage: `DeepSeek ${subject} API 会将 ${json} 中的 API 密钥发送到它自己的端点，而 ${json} 未配置密钥。请引导用户在启动环境中导出 ${json}，或修正 ${name}.${prefix}ApiKeyEnv。`
			}
		};
	}
	const candidates = ctx.deepseekAuth.candidates({
		consumer: name,
		accepts: ["account", "api-key"],
		billing: own.billing,
		route: llmProvider,
		destination: { path: `${TOOLS_PATH}${path}` }
	});
	const rule = own.billing !== "auto" ? own.billing : CONVERSATION_RULE[ctx.deepseekAuth.routeKind(llmProvider) ?? "other"];
	const ref = candidates.filter(isCandidate).find((candidate) => candidate.reference !== void 0)?.reference ?? DEEPSEEK_API_KEY;
	return {
		guidance: guidance(false),
		auth: {
			sources: candidates.map((candidate) => isCandidate(candidate) ? candidate : unresolved(capability, candidate)),
			missingCredentialMessage: missingMessage(capability, rule, ref)
		}
	};
}
/** Whether `ctx.deepseekAuth` bound a credential kind to its endpoint, as opposed to a kind whose settings do not resolve. */
function isCandidate(candidate) {
	return !("unresolved" in candidate);
}
/**
* The source of a credential kind whose model route settings, or whose deployment in `DEEPSEEK_BASE_URL`, do not
* resolve.
* @param capability - the capability that stops.
* @param candidate - the kind and its failure.
* @returns the source whose diagnostic names what failed and both recoveries.
*/
function unresolved(capability, candidate) {
	return candidate.unresolved === "deployment" ? misconfiguredDeployment(capability, candidate.error) : misconfigured(capability, candidate.kind, candidate.error);
}
/**
* The source of a credential whose model route settings do not resolve.
* @param capability - the capability that stops.
* @param kind - the credential kind whose route settings failed.
* @param error - the route's failure.
* @returns the source whose diagnostic names the route and both recoveries.
*/
function misconfigured(capability, kind, error) {
	return unresolvedSource(capability, `${kind === "account" ? "DeepSeek 账号登录" : "该提供方的 API 密钥"} 到 ${kind === "account" ? "DeepSeek 账号模型提供方" : "DeepSeek API 密钥模型提供方"} 的源站，且该提供方的设置无法解析`, error, "在“模型”页面或部署配置中修正该提供方的设置");
}
/**
* The source of the signed-in account's credential when `DEEPSEEK_BASE_URL` is not an HTTP(S) URL.
* @param capability - the capability that stops.
* @param error - the URL failure.
* @returns the source whose diagnostic names the variable and both recoveries.
*/
function misconfiguredDeployment(capability, error) {
	return unresolvedSource(capability, `DeepSeek 账号登录无法解析到 ${DEEPSEEK_BASE_URL_ENV} 的源站，且该值无法解析`, error, `在启动环境中修正 ${DEEPSEEK_BASE_URL_ENV}`);
}
/** A misconfigured source whose diagnostic names what the operation sends where, the failure, and both recoveries. */
function unresolvedSource(capability, destination, error, recovery) {
	const { subject, prefix } = CAPABILITY[capability];
	return {
		kind: "misconfigured",
		message: `DeepSeek ${subject} API 发送 ${destination}：${errorMessage(error)}。${subject} 未发送该请求。请引导用户${recovery}，或设置 ${name}.${prefix}BaseURL 和 ${name}.${prefix}ApiKeyEnv，使 ${subject} 使用它自己的端点。`
	};
}
/**
* Model-facing diagnostic for an operation billed by `rule` that has no credential to send.
* @param capability - the capability that stops.
* @param rule - the rule that ordered its credentials.
* @param keyRef - the reference of the API key the rule tries, or `DEEPSEEK_API_KEY` when it tries none.
* @returns the diagnostic naming the missing credentials and their recoveries.
*/
function missingMessage(capability, rule, keyRef) {
	const { subject, prefix } = CAPABILITY[capability];
	const ref = JSON.stringify(keyRef);
	const addKey = `在“模型”页面添加 DeepSeek API 密钥，或在启动环境中导出 ${ref}`;
	const billing = `${name}.${prefix}Billing`;
	const settings = "在“网页搜索与抓取”设置页面中";
	switch (rule) {
		case "account-conversation": return `DeepSeek ${subject} API 使用本会话的 DeepSeek 账号登录，其次使用 DeepSeek API 密钥，但两者均不可用：没有已登录的 DeepSeek 账号，且 ${ref} 未配置密钥。请引导用户登录 DeepSeek，或${addKey}。`;
		case "official-conversation": return `DeepSeek ${subject} API 与本会话的模型提供方一样使用 DeepSeek API 密钥，但 ${ref} 未配置密钥。请引导用户${addKey}，或登录 DeepSeek 并${settings}将 ${billing} 设为 "account"。`;
		case "other-conversation": return `DeepSeek ${subject} API 先使用 DeepSeek API 密钥，其次使用 DeepSeek 账号登录，但两者均不可用：${ref} 未配置密钥，且没有已登录的 DeepSeek 账号。请引导用户${addKey}，或登录 DeepSeek。`;
		case "account": return `DeepSeek ${subject} API 仅向已登录的 DeepSeek 账号计费，但没有已登录的 DeepSeek 账号。${subject} 未发送该请求。请引导用户登录 DeepSeek，或${settings}将 ${billing} 设为 "api-key" 或 "auto"。`;
		case "api-key": return `DeepSeek ${subject} API 仅向 DeepSeek API 密钥计费，但 ${ref} 未配置密钥。请引导用户${addKey}，或${settings}将 ${billing} 设为 "account" 或 "auto"。`;
		/* v8 ignore next -- the switch is exhaustive. */
		default: return assertNever(rule);
	}
}
/** A string with content, or undefined for an absent or empty value. */
function nonEmpty(value) {
	return value !== void 0 && value.length > 0 ? value : void 0;
}
/* v8 ignore start -- reached only by a value outside a closed union, which the compiler rejects. */
/** Reject an unhandled member of a closed union. */
function assertNever(value) {
	throw new Error(`web-deepseek-api: unexpected value ${String(value)}`);
}
/* v8 ignore stop */
//#endregion
export { Config, DEEPSEEK_DEFAULT_COUNT, DEEPSEEK_FETCH_API_PROVIDER_ID, DEEPSEEK_SEARCH_API_PROVIDER_ID, DEEPSEEK_SEARCH_REQUESTS_PER_SECOND, DEEPSEEK_WEB_API_BASE_URL, DeepSeekFetchApiProvider, DeepSeekSearchApiProvider, apply, inject, mapSearchResponse, name };
