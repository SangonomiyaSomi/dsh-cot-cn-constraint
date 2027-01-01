import { fileURLToPath } from "node:url";
import z from "@deepseek-ai/schemastery";
import { brandString } from "@deepseek-ai/dsh-brand";
import z$1 from "zod";
import { assertNever } from "@deepseek-ai/dsh-util-values";
import { accessSync, constants, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { BUNDLED_SKILL_RANK, isSkillName } from "@deepseek-ai/dsh-skill";
import { parse } from "yaml";
//#region lib/types/cli.js
/** Managed lark-cli: its location, the download of a missing one, and the JSON output of its commands. */
/** The name lark-cli's guides run it by. */
const PROGRAM = "lark-cli";
/** How much of each output stream of the install script is kept; a failed download logs the error stream. */
const SCRIPT_OUTPUT_BYTES = 8192;
const TERMINATE_GRACE_MS = 2e3;
/**
* Name the executable file as `@larksuite/cli` installs it.
* @param platform - the Host platform.
* @returns `lark-cli`, or `lark-cli.exe` on Windows.
*/
function executableFileName(platform) {
	return platform === "win32" ? `${PROGRAM}.exe` : PROGRAM;
}
/**
* The managed executable. Without `binDir` it is the one in the installed `@larksuite/cli` package, which only that
* package's install script puts there: an installation that did not run the script has none until {@link install}
* runs it.
*/
var LarkCli = class {
	subprocess;
	logger;
	/** Absolute path of `lark-cli`, `lark-cli.exe` on Windows; the file is there while {@link installed} returns true. */
	executable;
	/** The `@larksuite/cli` install script; absent when `binDir` names the directory. */
	installer;
	/**
	* @param binDir - absolute directory override; defaults to the `bin` directory of the installed `@larksuite/cli` package.
	* @param subprocess - runs the install script.
	* @param logger - receives the warning of a failed download.
	* @throws when `binDir` holds no executable `lark-cli`.
	*/
	constructor(binDir, subprocess, logger) {
		this.subprocess = subprocess;
		this.logger = logger;
		if (binDir === void 0) {
			const root = dirname(fileURLToPath(import.meta.resolve("@larksuite/cli/package.json")));
			this.executable = join(root, "bin", executableFileName(process.platform));
			this.installer = join(root, "scripts", "install.js");
		} else {
			this.executable = join(binDir, executableFileName(process.platform));
			if (!this.installed()) throw this.notExecutable();
		}
	}
	/**
	* Check whether the executable is in place.
	* @returns whether {@link executable} is an executable file.
	*/
	installed() {
		try {
			accessSync(this.executable, constants.X_OK);
		} catch (_notExecutable) {
			return false;
		}
		return true;
	}
	/**
	* Download the executable by running the `@larksuite/cli` install script with this process's Node. The script
	* fetches the release archive for this platform from GitHub or an npm mirror, at most 120 seconds per source,
	* verifies its SHA-256 digest, and copies the binary into the package's `bin` directory. A failure other than an
	* abort is logged as a warning with the script's exit and error output before it is thrown, because the account
	* operation that runs the download discards what it throws.
	* @param signal - aborts the script and the commands it runs.
	* @returns after the script's process has exited and the executable is in place.
	* @throws when `binDir` lost its executable, the script cannot start, or it leaves no executable; with the abort
	*   reason after an abort.
	*/
	async install(signal) {
		try {
			await this.download(signal);
		} catch (error) {
			if (!signal.aborted) this.logger.warn("feishu: could not download lark-cli", error);
			throw error;
		}
	}
	async download(signal) {
		const { installer } = this;
		if (installer === void 0) throw this.notExecutable();
		const handle = this.subprocess.spawn({
			argv: [process.execPath, installer],
			cwd: homedir(),
			env: { LARK_CLI_RUN: "true" },
			stdio: {
				stdin: "ignore",
				stdout: { maxBytes: SCRIPT_OUTPUT_BYTES },
				stderr: { maxBytes: SCRIPT_OUTPUT_BYTES }
			},
			graceMs: TERMINATE_GRACE_MS,
			signal
		});
		try {
			const outcome = await handle.done;
			signal.throwIfAborted();
			if (!this.installed()) {
				const exit = String(outcome.exitCode ?? outcome.signal);
				const output = handle.collected.stderr.readFrom(0).text;
				throw new Error(`feishu: ${installer} exited with ${exit} and left no executable ${this.executable}\n${output}`.trimEnd());
			}
		} finally {
			handle.terminate();
			await handle.waitForExit();
		}
	}
	notExecutable() {
		return /* @__PURE__ */ new Error(`feishu: ${this.executable} is not executable; set binDir to a directory containing an executable ${executableFileName(process.platform)}`);
	}
};
/**
* Parse one command's JSON output.
* @param args - the command's native arguments, for the error message.
* @param output - the complete stream the command wrote the JSON to.
* @returns unvalidated JSON for the caller to check.
* @throws when the output is not JSON.
*/
function parseJson(args, output) {
	try {
		return JSON.parse(output);
	} catch (error) {
		throw new Error(`${[PROGRAM, ...args].join(" ")} returned invalid JSON`, { cause: error });
	}
}
//#endregion
//#region lib/types/account.js
/** Check, connection, and sign-out of the CLI's default Feishu account, as the operations `ctx.cliAccounts` runs. */
const NotConfigured = z$1.object({
	ok: z$1.literal(false),
	error: z$1.object({ subtype: z$1.literal("not_configured") })
});
const User = z$1.object({
	status: z$1.string(),
	available: z$1.boolean(),
	verified: z$1.boolean().optional(),
	userName: z$1.string().optional(),
	openId: z$1.string().optional()
});
const Status = z$1.object({
	appId: z$1.string().min(1),
	identities: z$1.object({ user: User })
});
const LoginLink = z$1.object({
	event: z$1.literal("device_authorization"),
	verification_uri_complete: z$1.string()
});
const LoginComplete = z$1.object({
	event: z$1.literal("authorization_complete"),
	user_open_id: z$1.string().min(1),
	missing: z$1.array(z$1.string())
});
const CONFIG_LINK = /^\s*(https:\/\/\S+)\s*$/u;
const SIGNED_OUT = new Set([
	"missing",
	"not_configured",
	"needs_refresh"
]);
/**
* Carry out one account operation with lark-cli and publish the account each check observes.
* @param kind - the requested operation.
* @param control - phase changes, link offers, command runs, and account updates for this operation.
* @param signal - aborts on cancellation and when the plugin unloads.
* @returns after the operation finishes.
* @throws when a command fails, its output is not the expected JSON, or the account it leaves is not the one the
*   operation set out to reach.
*/
async function perform(kind, control, signal) {
	switch (kind) {
		case "check":
			await check(control, signal);
			return;
		case "link-app": return linkApp(control, signal);
		case "sign-in": return signIn(control, signal);
		case "sign-out":
			control.stage("signing-out");
			if ((await control.run("auth-logout", [
				"auth",
				"logout",
				"--json"
			], signal)).exitCode !== 0) throw new Error("feishu: auth logout failed");
			await check(control, signal);
			return;
		/* v8 ignore next -- closed operation kind union */
		default: return assertNever(kind);
	}
}
/**
* Link an app through the CLI's setup page; sign-in is a separate operation. An existing configuration,
* including its sign-ins and any other app, is replaced by the app the user creates or chooses.
*/
async function linkApp(control, signal) {
	control.stage("configuring");
	let offered = false;
	if ((await control.run("config-init", [
		"config",
		"init",
		"--new"
	], signal, {
		awaitsUser: true,
		onLine: (stream, line) => {
			const link = stream === "stderr" && !offered ? CONFIG_LINK.exec(line) : null;
			if (link !== null) offered = control.offer(link[1]);
		}
	})).exitCode !== 0) throw new Error("feishu: config init failed");
	control.stage("checking");
	if ((await check(control, signal)).account.state === "unconfigured") throw new Error("feishu: config init left no app");
}
/** Sign the configured app's user in, then confirm the CLI's default account is that user. */
async function signIn(control, signal) {
	control.stage("authorizing");
	let complete;
	const login = await control.run("auth-login", [
		"auth",
		"login",
		"--json"
	], signal, {
		awaitsUser: true,
		onLine: (stream, line) => {
			if (stream !== "stdout" || !line.startsWith("{")) return;
			const event = JSON.parse(line);
			const link = LoginLink.safeParse(event);
			if (link.success) control.offer(link.data.verification_uri_complete);
			const done = LoginComplete.safeParse(event);
			if (done.success) complete = done.data;
		}
	});
	if (complete === void 0 || login.exitCode !== 0 && !(login.exitCode === 3 && complete.missing.length > 0)) throw new Error("feishu: auth login did not complete");
	control.stage("verifying");
	const found = await check(control, signal);
	if (found.account.state !== "connected" || found.openId !== complete.user_open_id) throw new Error("feishu: sign-in did not verify");
}
/** Read the default account, publish what it shows, and return it with the signed-in user's id. */
async function check(control, signal) {
	const args = [
		"auth",
		"status",
		"--verify",
		"--json"
	];
	const result = await control.run("auth-status", args, signal);
	if (result.exitCode !== 0) {
		if (!NotConfigured.safeParse(parseJson(args, result.stderr)).success) throw new Error("feishu: auth status failed");
		return record(control, { state: "unconfigured" });
	}
	const status = Status.parse(parseJson(args, result.stdout));
	const appId = brandString(status.appId);
	const user = status.identities.user;
	return record(control, user.available && user.verified === true ? {
		state: "connected",
		appId,
		...user.userName === void 0 ? {} : { userName: user.userName }
	} : {
		state: SIGNED_OUT.has(user.status) ? "signed-out" : "unverified",
		appId
	}, user.openId);
}
function record(control, account, openId) {
	control.publish(account);
	return {
		account,
		openId
	};
}
/** The dictionary of every shipped language. */
const dictionaries = {
	zh: {
		"section.title": "飞书账号",
		"status.checking": "正在检查连接",
		"status.disconnected": "未连接",
		"status.unavailable": "暂时无法确认登录状态",
		"status.connected": "已连接",
		"step.downloading": "正在下载飞书 CLI",
		"step.configuring": "第 1 步：关联飞书应用",
		"step.authorizing": "第 2 步：登录飞书账号",
		"step.connecting": "正在连接",
		"step.signing-out": "正在退出登录",
		"detail.no-app": "先关联一个飞书应用（可以新建，也可以选择已有应用），再登录飞书账号。连接后，可以在对话中使用飞书文档、消息及其他你授权的功能。",
		"detail.signed-out": "已关联飞书应用。登录飞书账号后，就可以在对话中使用飞书。",
		"detail.unavailable": "已保留现有配置和登录，可以稍后重试。",
		"detail.missing": "没能下载飞书 CLI，请检查网络或代理后重试。",
		"detail.connected": "可以在对话中直接请 Agent 使用飞书。",
		"detail.connectedAs": "已登录为 {name}。可以在对话中直接请 Agent 使用飞书。",
		"detail.configuring": "在打开的飞书页面中新建或选择应用，完成后回到这里登录。页面没有打开时，点击“打开飞书页面”。",
		"detail.authorizing": "在打开的飞书页面中确认授权，完成后回到这里查看结果。页面没有打开时，点击“打开飞书页面”。",
		hint: "飞书账号与这台电脑终端里的飞书 CLI 共用。",
		"app.linked": "飞书应用：{id}",
		failed: "操作未完成，请重试",
		"failed.linkApp": "飞书应用关联未完成。若飞书页面已显示成功，请检查 DSH 对本机配置与系统凭据的访问权限，再次关联时请选择已有应用",
		"action.connect": "连接飞书",
		"action.linkApp": "关联飞书应用",
		"action.signIn": "登录飞书账号",
		"action.open": "打开飞书页面",
		"action.cancel": "取消",
		"action.signOut": "退出登录",
		"action.replaceApp": "更换应用",
		"action.retry": "重试",
		"badge.connected": "已连接",
		"badge.disconnected": "未连接",
		"badge.connecting": "连接中",
		"badge.unavailable": "待确认",
		"signOut.title": "退出飞书登录？",
		"signOut.body": "将退出飞书 CLI 的默认账号，这台电脑终端里的 lark-cli 也会一起退出。已关联的飞书应用会保留。",
		"replaceApp.title": "更换飞书应用？",
		"replaceApp.body": "将打开飞书页面，新建或选择一个应用。这台电脑上飞书 CLI 的配置会替换为这个应用，终端里的 lark-cli 也一样；更换后需要重新登录飞书账号。",
		"activation.title": "连接飞书账号",
		"activation.body": "飞书插件已开启。连接你的飞书账号后，就可以在对话中使用它。",
		"notice.app-linked": "飞书应用已关联，下一步登录飞书账号",
		"notice.connected": "飞书已连接",
		"notice.signed-out": "已退出飞书登录"
	},
	en: {
		"section.title": "Feishu account",
		"status.checking": "Checking connection",
		"status.disconnected": "Not connected",
		"status.unavailable": "Cannot confirm sign-in right now",
		"status.connected": "Connected",
		"step.downloading": "Downloading the Feishu CLI",
		"step.configuring": "Step 1: Link a Feishu app",
		"step.authorizing": "Step 2: Sign in to Feishu",
		"step.connecting": "Connecting",
		"step.signing-out": "Signing out",
		"detail.no-app": "Link a Feishu app first, either a new one or one you already have, then sign in to Feishu. After that, you can use Feishu docs, messages, and other features you authorize in conversations.",
		"detail.signed-out": "A Feishu app is linked. Sign in to Feishu to use it in conversations.",
		"detail.unavailable": "The existing setup and sign-in are kept. Try again later.",
		"detail.missing": "The Feishu CLI could not be downloaded. Check the network or proxy, then retry.",
		"detail.connected": "Ask the agent to use Feishu directly in a conversation.",
		"detail.connectedAs": "Signed in as {name}. Ask the agent to use Feishu directly in a conversation.",
		"detail.configuring": "Create or choose an app on the Feishu page, then come back here to sign in. If the page did not open, select Open Feishu page.",
		"detail.authorizing": "Confirm the authorization on the Feishu page, then come back here to see the result. If the page did not open, select Open Feishu page.",
		hint: "The Feishu account is shared with the Feishu CLI in this computer's terminal.",
		"app.linked": "Feishu app: {id}",
		failed: "The action did not finish. Try again.",
		"failed.linkApp": "Feishu app linking did not finish. If the Feishu page reported success, check DSH access to local configuration and system credentials, then choose the existing app when linking again.",
		"action.connect": "Connect Feishu",
		"action.linkApp": "Link Feishu app",
		"action.signIn": "Sign in to Feishu",
		"action.open": "Open Feishu page",
		"action.cancel": "Cancel",
		"action.signOut": "Sign out",
		"action.replaceApp": "Change app",
		"action.retry": "Retry",
		"badge.connected": "Connected",
		"badge.disconnected": "Not connected",
		"badge.connecting": "Connecting",
		"badge.unavailable": "Unconfirmed",
		"signOut.title": "Sign out of Feishu?",
		"signOut.body": "This signs out the Feishu CLI's default account, including lark-cli in this computer's terminal. The linked Feishu app is kept.",
		"replaceApp.title": "Change the Feishu app?",
		"replaceApp.body": "A Feishu page opens where you create or choose an app. The Feishu CLI on this computer, including lark-cli in its terminal, is then configured with that app only, and you sign in to Feishu again.",
		"activation.title": "Connect your Feishu account",
		"activation.body": "The Feishu plugin is on. Connect your Feishu account to use it in conversations.",
		"notice.app-linked": "Feishu app linked. Next, sign in to Feishu.",
		"notice.connected": "Feishu connected",
		"notice.signed-out": "Signed out of Feishu"
	},
	ja: {
		"section.title": "Feishu アカウント",
		"status.checking": "接続を確認中",
		"status.disconnected": "未接続",
		"status.unavailable": "現在サインイン状態を確認できません",
		"status.connected": "接続済み",
		"step.downloading": "Feishu CLI をダウンロード中",
		"step.configuring": "ステップ 1：Feishu アプリを関連付ける",
		"step.authorizing": "ステップ 2：Feishu にサインイン",
		"step.connecting": "接続中",
		"step.signing-out": "サインアウト中",
		"detail.no-app": "まず Feishu アプリを関連付け（新規作成または既存のアプリを選択）、次に Feishu にサインインしてください。その後、会話の中で Feishu のドキュメント、メッセージ、その他の承認した機能を使用できます。",
		"detail.signed-out": "Feishu アプリは関連付け済みです。Feishu にサインインすると、会話の中で使用できます。",
		"detail.unavailable": "現在の設定とサインイン状態は保持されています。しばらくしてから再試行してください。",
		"detail.missing": "Feishu CLI をダウンロードできませんでした。ネットワークまたはプロキシを確認してから再試行してください。",
		"detail.connected": "会話の中でエージェントに Feishu の使用を直接依頼できます。",
		"detail.connectedAs": "{name} としてサインインしています。会話の中でエージェントに Feishu の使用を直接依頼できます。",
		"detail.configuring": "開いた Feishu ページでアプリを作成または選択し、完了したらここに戻ってサインインしてください。ページが開かない場合は、「Feishu ページを開く」を選択してください。",
		"detail.authorizing": "開いた Feishu ページで認可を確定し、完了したらここに戻って結果を確認してください。ページが開かない場合は、「Feishu ページを開く」を選択してください。",
		hint: "Feishu アカウントは、このコンピューターのターミナルにある Feishu CLI と共有されます。",
		"app.linked": "Feishu アプリ：{id}",
		failed: "操作が完了しませんでした。もう一度お試しください。",
		"failed.linkApp": "Feishu アプリの関連付けが完了しませんでした。Feishu ページに成功と表示された場合は、DSH がローカル設定とシステムの認証情報にアクセスできるか確認し、再度関連付けるときは既存のアプリを選択してください。",
		"action.connect": "Feishu を接続",
		"action.linkApp": "Feishu アプリを関連付ける",
		"action.signIn": "Feishu にサインイン",
		"action.open": "Feishu ページを開く",
		"action.cancel": "キャンセル",
		"action.signOut": "サインアウト",
		"action.replaceApp": "アプリを変更",
		"action.retry": "再試行",
		"badge.connected": "接続済み",
		"badge.disconnected": "未接続",
		"badge.connecting": "接続中",
		"badge.unavailable": "未確認",
		"signOut.title": "Feishu からサインアウトしますか？",
		"signOut.body": "Feishu CLI の既定のアカウントからサインアウトします。このコンピューターのターミナルにある lark-cli もサインアウトされます。関連付けた Feishu アプリは保持されます。",
		"replaceApp.title": "Feishu アプリを変更しますか？",
		"replaceApp.body": "Feishu ページが開くので、アプリを作成または選択します。このコンピューターの Feishu CLI（ターミナルの lark-cli を含む）の設定はそのアプリに置き換わり、Feishu に再度サインインする必要があります。",
		"activation.title": "Feishu アカウントを接続",
		"activation.body": "Feishu プラグインがオンになりました。Feishu アカウントを接続すると、会話の中で使用できます。",
		"notice.app-linked": "Feishu アプリを関連付けました。次に Feishu にサインインしてください。",
		"notice.connected": "Feishu を接続しました",
		"notice.signed-out": "Feishu からサインアウトしました"
	},
	es: {
		"section.title": "Cuenta de Feishu",
		"status.checking": "Comprobando la conexión",
		"status.disconnected": "No conectado",
		"status.unavailable": "No se puede confirmar el inicio de sesión en este momento",
		"status.connected": "Conectado",
		"step.downloading": "Descargando la CLI de Feishu",
		"step.configuring": "Paso 1: vincule una aplicación de Feishu",
		"step.authorizing": "Paso 2: inicie sesión en Feishu",
		"step.connecting": "Conectando",
		"step.signing-out": "Cerrando sesión",
		"detail.no-app": "Primero vincule una aplicación de Feishu, ya sea nueva o una que ya tenga, y luego inicie sesión en Feishu. Después, podrá usar en las conversaciones los documentos, los mensajes y otras funciones de Feishu que autorice.",
		"detail.signed-out": "Hay una aplicación de Feishu vinculada. Inicie sesión en Feishu para usarlo en las conversaciones.",
		"detail.unavailable": "Se conservan la configuración y el inicio de sesión actuales. Inténtelo de nuevo más tarde.",
		"detail.missing": "No se pudo descargar la CLI de Feishu. Compruebe la red o el proxy y vuelva a intentarlo.",
		"detail.connected": "Pida al agente que use Feishu directamente en una conversación.",
		"detail.connectedAs": "Sesión iniciada como {name}. Pida al agente que use Feishu directamente en una conversación.",
		"detail.configuring": "Cree o elija una aplicación en la página de Feishu y luego vuelva aquí para iniciar sesión. Si la página no se abrió, seleccione “Abrir página de Feishu”.",
		"detail.authorizing": "Confirme la autorización en la página de Feishu y luego vuelva aquí para ver el resultado. Si la página no se abrió, seleccione “Abrir página de Feishu”.",
		hint: "La cuenta de Feishu se comparte con la CLI de Feishu en la terminal de esta computadora.",
		"app.linked": "Aplicación de Feishu: {id}",
		failed: "La acción no se completó. Inténtelo de nuevo.",
		"failed.linkApp": "La vinculación de la aplicación de Feishu no se completó. Si la página de Feishu indicó que se realizó correctamente, compruebe el acceso de DSH a la configuración local y a las credenciales del sistema y, al volver a vincular, elija la aplicación existente.",
		"action.connect": "Conectar Feishu",
		"action.linkApp": "Vincular aplicación de Feishu",
		"action.signIn": "Iniciar sesión en Feishu",
		"action.open": "Abrir página de Feishu",
		"action.cancel": "Cancelar",
		"action.signOut": "Cerrar sesión",
		"action.replaceApp": "Cambiar aplicación",
		"action.retry": "Reintentar",
		"badge.connected": "Conectado",
		"badge.disconnected": "No conectado",
		"badge.connecting": "Conectando",
		"badge.unavailable": "Sin confirmar",
		"signOut.title": "¿Cerrar sesión en Feishu?",
		"signOut.body": "Se cerrará la sesión de la cuenta predeterminada de la CLI de Feishu, incluido lark-cli en la terminal de esta computadora. La aplicación de Feishu vinculada se conserva.",
		"replaceApp.title": "¿Cambiar la aplicación de Feishu?",
		"replaceApp.body": "Se abrirá una página de Feishu donde podrá crear o elegir una aplicación. Después, la CLI de Feishu de esta computadora, incluido lark-cli en su terminal, quedará configurada solo con esa aplicación y deberá volver a iniciar sesión en Feishu.",
		"activation.title": "Conecte su cuenta de Feishu",
		"activation.body": "El complemento de Feishu está activado. Conecte su cuenta de Feishu para usarlo en las conversaciones.",
		"notice.app-linked": "Aplicación de Feishu vinculada. Ahora inicie sesión en Feishu.",
		"notice.connected": "Feishu conectado",
		"notice.signed-out": "Sesión de Feishu cerrada"
	},
	fr: {
		"section.title": "Compte Feishu",
		"status.checking": "Vérification de la connexion",
		"status.disconnected": "Non connecté",
		"status.unavailable": "Impossible de confirmer la connexion pour le moment",
		"status.connected": "Connecté",
		"step.downloading": "Téléchargement de la CLI Feishu",
		"step.configuring": "Étape 1\xA0: associez une application Feishu",
		"step.authorizing": "Étape 2\xA0: connectez-vous à Feishu",
		"step.connecting": "Connexion en cours",
		"step.signing-out": "Déconnexion en cours",
		"detail.no-app": "Associez d’abord une application Feishu, nouvelle ou existante, puis connectez-vous à Feishu. Vous pourrez ensuite utiliser dans les conversations les documents, les messages et les autres fonctionnalités de Feishu que vous autorisez.",
		"detail.signed-out": "Une application Feishu est associée. Connectez-vous à Feishu pour l’utiliser dans les conversations.",
		"detail.unavailable": "La configuration et la connexion existantes sont conservées. Réessayez plus tard.",
		"detail.missing": "Impossible de télécharger la CLI Feishu. Vérifiez le réseau ou le proxy, puis réessayez.",
		"detail.connected": "Demandez à l’agent d’utiliser Feishu directement dans une conversation.",
		"detail.connectedAs": "Connecté en tant que {name}. Demandez à l’agent d’utiliser Feishu directement dans une conversation.",
		"detail.configuring": "Créez ou choisissez une application sur la page Feishu, puis revenez ici pour vous connecter. Si la page ne s’est pas ouverte, sélectionnez «\xA0Ouvrir la page Feishu\xA0».",
		"detail.authorizing": "Confirmez l’autorisation sur la page Feishu, puis revenez ici pour voir le résultat. Si la page ne s’est pas ouverte, sélectionnez «\xA0Ouvrir la page Feishu\xA0».",
		hint: "Le compte Feishu est partagé avec la CLI Feishu du terminal de cet ordinateur.",
		"app.linked": "Application Feishu\xA0: {id}",
		failed: "L’action n’a pas abouti. Réessayez.",
		"failed.linkApp": "L’association de l’application Feishu n’a pas abouti. Si la page Feishu a indiqué une réussite, vérifiez l’accès de DSH à la configuration locale et aux identifiants système, puis choisissez l’application existante lors de la nouvelle association.",
		"action.connect": "Connecter Feishu",
		"action.linkApp": "Associer une application Feishu",
		"action.signIn": "Se connecter à Feishu",
		"action.open": "Ouvrir la page Feishu",
		"action.cancel": "Annuler",
		"action.signOut": "Se déconnecter",
		"action.replaceApp": "Changer d’application",
		"action.retry": "Réessayer",
		"badge.connected": "Connecté",
		"badge.disconnected": "Non connecté",
		"badge.connecting": "Connexion en cours",
		"badge.unavailable": "Non confirmé",
		"signOut.title": "Se déconnecter de Feishu\xA0?",
		"signOut.body": "Cela déconnecte le compte par défaut de la CLI Feishu, y compris lark-cli dans le terminal de cet ordinateur. L’application Feishu associée est conservée.",
		"replaceApp.title": "Changer l’application Feishu\xA0?",
		"replaceApp.body": "Une page Feishu s’ouvre pour créer ou choisir une application. La CLI Feishu de cet ordinateur, y compris lark-cli dans son terminal, est ensuite configurée avec cette seule application, et vous devez vous reconnecter à Feishu.",
		"activation.title": "Connectez votre compte Feishu",
		"activation.body": "Le plugin Feishu est activé. Connectez votre compte Feishu pour l’utiliser dans les conversations.",
		"notice.app-linked": "Application Feishu associée. Connectez-vous maintenant à Feishu.",
		"notice.connected": "Feishu connecté",
		"notice.signed-out": "Déconnecté de Feishu"
	},
	de: {
		"section.title": "Feishu-Konto",
		"status.checking": "Verbindung wird geprüft",
		"status.disconnected": "Nicht verbunden",
		"status.unavailable": "Anmeldung kann gerade nicht bestätigt werden",
		"status.connected": "Verbunden",
		"step.downloading": "Feishu-CLI wird heruntergeladen",
		"step.configuring": "Schritt 1: Feishu-App verknüpfen",
		"step.authorizing": "Schritt 2: Bei Feishu anmelden",
		"step.connecting": "Wird verbunden",
		"step.signing-out": "Wird abgemeldet",
		"detail.no-app": "Verknüpfen Sie zuerst eine Feishu-App, entweder eine neue oder eine vorhandene, und melden Sie sich dann bei Feishu an. Danach können Sie Dokumente, Nachrichten und weitere von Ihnen autorisierte Funktionen von Feishu in Unterhaltungen verwenden.",
		"detail.signed-out": "Eine Feishu-App ist verknüpft. Melden Sie sich bei Feishu an, um es in Unterhaltungen zu verwenden.",
		"detail.unavailable": "Die bestehende Einrichtung und Anmeldung bleiben erhalten. Versuchen Sie es später erneut.",
		"detail.missing": "Die Feishu-CLI konnte nicht heruntergeladen werden. Prüfen Sie das Netzwerk oder den Proxy und versuchen Sie es dann erneut.",
		"detail.connected": "Bitten Sie den Agenten, Feishu direkt in einer Unterhaltung zu verwenden.",
		"detail.connectedAs": "Angemeldet als {name}. Bitten Sie den Agenten, Feishu direkt in einer Unterhaltung zu verwenden.",
		"detail.configuring": "Erstellen oder wählen Sie auf der Feishu-Seite eine App und kehren Sie dann hierher zurück, um sich anzumelden. Falls sich die Seite nicht geöffnet hat, wählen Sie „Feishu-Seite öffnen“.",
		"detail.authorizing": "Bestätigen Sie die Autorisierung auf der Feishu-Seite und kehren Sie dann hierher zurück, um das Ergebnis zu sehen. Falls sich die Seite nicht geöffnet hat, wählen Sie „Feishu-Seite öffnen“.",
		hint: "Das Feishu-Konto wird mit der Feishu-CLI im Terminal dieses Computers geteilt.",
		"app.linked": "Feishu-App: {id}",
		failed: "Die Aktion wurde nicht abgeschlossen. Versuchen Sie es erneut.",
		"failed.linkApp": "Die Verknüpfung der Feishu-App wurde nicht abgeschlossen. Wenn die Feishu-Seite einen Erfolg gemeldet hat, prüfen Sie den Zugriff von DSH auf die lokale Konfiguration und die Systemanmeldedaten und wählen Sie beim erneuten Verknüpfen die vorhandene App.",
		"action.connect": "Feishu verbinden",
		"action.linkApp": "Feishu-App verknüpfen",
		"action.signIn": "Bei Feishu anmelden",
		"action.open": "Feishu-Seite öffnen",
		"action.cancel": "Abbrechen",
		"action.signOut": "Abmelden",
		"action.replaceApp": "App wechseln",
		"action.retry": "Erneut versuchen",
		"badge.connected": "Verbunden",
		"badge.disconnected": "Nicht verbunden",
		"badge.connecting": "Wird verbunden",
		"badge.unavailable": "Unbestätigt",
		"signOut.title": "Von Feishu abmelden?",
		"signOut.body": "Dadurch wird das Standardkonto der Feishu-CLI abgemeldet, auch für lark-cli im Terminal dieses Computers. Die verknüpfte Feishu-App bleibt erhalten.",
		"replaceApp.title": "Feishu-App wechseln?",
		"replaceApp.body": "Es öffnet sich eine Feishu-Seite, auf der Sie eine App erstellen oder wählen. Anschließend ist die Feishu-CLI auf diesem Computer, einschließlich lark-cli im Terminal, nur noch mit dieser App konfiguriert, und Sie melden sich erneut bei Feishu an.",
		"activation.title": "Feishu-Konto verbinden",
		"activation.body": "Das Feishu-Plugin ist aktiviert. Verbinden Sie Ihr Feishu-Konto, um es in Unterhaltungen zu verwenden.",
		"notice.app-linked": "Feishu-App verknüpft. Melden Sie sich als Nächstes bei Feishu an.",
		"notice.connected": "Feishu verbunden",
		"notice.signed-out": "Von Feishu abgemeldet"
	},
	ru: {
		"section.title": "Аккаунт Feishu",
		"status.checking": "Проверка подключения",
		"status.disconnected": "Не подключено",
		"status.unavailable": "Сейчас не удаётся подтвердить вход",
		"status.connected": "Подключено",
		"step.downloading": "Загрузка Feishu CLI",
		"step.configuring": "Шаг 1. Привяжите приложение Feishu",
		"step.authorizing": "Шаг 2. Войдите в Feishu",
		"step.connecting": "Подключение",
		"step.signing-out": "Выполняется выход",
		"detail.no-app": "Сначала привяжите приложение Feishu — новое или уже существующее, — затем войдите в Feishu. После этого в диалогах можно будет использовать документы, сообщения и другие разрешённые вами функции Feishu.",
		"detail.signed-out": "Приложение Feishu привязано. Войдите в Feishu, чтобы использовать его в диалогах.",
		"detail.unavailable": "Текущие настройки и вход сохранены. Повторите попытку позже.",
		"detail.missing": "Не удалось загрузить Feishu CLI. Проверьте сеть или прокси, затем повторите попытку.",
		"detail.connected": "Попросите агента использовать Feishu прямо в диалоге.",
		"detail.connectedAs": "Выполнен вход как {name}. Попросите агента использовать Feishu прямо в диалоге.",
		"detail.configuring": "Создайте или выберите приложение на странице Feishu, затем вернитесь сюда, чтобы войти. Если страница не открылась, нажмите «Открыть страницу Feishu».",
		"detail.authorizing": "Подтвердите авторизацию на странице Feishu, затем вернитесь сюда, чтобы увидеть результат. Если страница не открылась, нажмите «Открыть страницу Feishu».",
		hint: "Аккаунт Feishu общий с Feishu CLI в терминале этого компьютера.",
		"app.linked": "Приложение Feishu: {id}",
		failed: "Действие не завершено. Повторите попытку.",
		"failed.linkApp": "Привязка приложения Feishu не завершена. Если страница Feishu сообщила об успехе, проверьте доступ DSH к локальной конфигурации и системным учётным данным, а при повторной привязке выберите уже существующее приложение.",
		"action.connect": "Подключить Feishu",
		"action.linkApp": "Привязать приложение Feishu",
		"action.signIn": "Войти в Feishu",
		"action.open": "Открыть страницу Feishu",
		"action.cancel": "Отмена",
		"action.signOut": "Выйти",
		"action.replaceApp": "Сменить приложение",
		"action.retry": "Повторить",
		"badge.connected": "Подключено",
		"badge.disconnected": "Не подключено",
		"badge.connecting": "Подключение",
		"badge.unavailable": "Не подтверждено",
		"signOut.title": "Выйти из Feishu?",
		"signOut.body": "Будет выполнен выход из аккаунта Feishu CLI по умолчанию, в том числе для lark-cli в терминале этого компьютера. Привязанное приложение Feishu сохранится.",
		"replaceApp.title": "Сменить приложение Feishu?",
		"replaceApp.body": "Откроется страница Feishu, где можно создать или выбрать приложение. После этого Feishu CLI на этом компьютере, включая lark-cli в терминале, будет настроен только на это приложение, и потребуется снова войти в Feishu.",
		"activation.title": "Подключите аккаунт Feishu",
		"activation.body": "Плагин Feishu включён. Подключите аккаунт Feishu, чтобы использовать его в диалогах.",
		"notice.app-linked": "Приложение Feishu привязано. Теперь войдите в Feishu.",
		"notice.connected": "Feishu подключён",
		"notice.signed-out": "Выполнен выход из Feishu"
	},
	pt: {
		"section.title": "Conta do Feishu",
		"status.checking": "Verificando a conexão",
		"status.disconnected": "Não conectado",
		"status.unavailable": "Não é possível confirmar o login no momento",
		"status.connected": "Conectado",
		"step.downloading": "Baixando a CLI do Feishu",
		"step.configuring": "Etapa 1: vincule um app do Feishu",
		"step.authorizing": "Etapa 2: entre no Feishu",
		"step.connecting": "Conectando",
		"step.signing-out": "Saindo",
		"detail.no-app": "Primeiro vincule um app do Feishu, novo ou já existente, e depois entre no Feishu. Em seguida, você poderá usar nas conversas os documentos, as mensagens e outros recursos do Feishu que autorizar.",
		"detail.signed-out": "Há um app do Feishu vinculado. Entre no Feishu para usá-lo nas conversas.",
		"detail.unavailable": "A configuração e o login atuais foram mantidos. Tente novamente mais tarde.",
		"detail.missing": "Não foi possível baixar a CLI do Feishu. Verifique a rede ou o proxy e tente novamente.",
		"detail.connected": "Peça ao agente que use o Feishu diretamente em uma conversa.",
		"detail.connectedAs": "Conectado como {name}. Peça ao agente que use o Feishu diretamente em uma conversa.",
		"detail.configuring": "Crie ou escolha um app na página do Feishu e depois volte aqui para entrar. Se a página não abriu, selecione “Abrir página do Feishu”.",
		"detail.authorizing": "Confirme a autorização na página do Feishu e depois volte aqui para ver o resultado. Se a página não abriu, selecione “Abrir página do Feishu”.",
		hint: "A conta do Feishu é compartilhada com a CLI do Feishu no terminal deste computador.",
		"app.linked": "App do Feishu: {id}",
		failed: "A ação não foi concluída. Tente novamente.",
		"failed.linkApp": "A vinculação do app do Feishu não foi concluída. Se a página do Feishu informou sucesso, verifique o acesso do DSH à configuração local e às credenciais do sistema e, ao vincular novamente, escolha o app existente.",
		"action.connect": "Conectar Feishu",
		"action.linkApp": "Vincular app do Feishu",
		"action.signIn": "Entrar no Feishu",
		"action.open": "Abrir página do Feishu",
		"action.cancel": "Cancelar",
		"action.signOut": "Sair",
		"action.replaceApp": "Trocar app",
		"action.retry": "Tentar novamente",
		"badge.connected": "Conectado",
		"badge.disconnected": "Não conectado",
		"badge.connecting": "Conectando",
		"badge.unavailable": "Não confirmado",
		"signOut.title": "Sair do Feishu?",
		"signOut.body": "Isso encerra a sessão da conta padrão da CLI do Feishu, incluindo o lark-cli no terminal deste computador. O app do Feishu vinculado é mantido.",
		"replaceApp.title": "Trocar o app do Feishu?",
		"replaceApp.body": "Uma página do Feishu será aberta para você criar ou escolher um app. Em seguida, a CLI do Feishu neste computador, incluindo o lark-cli no terminal, passa a usar apenas esse app, e você precisa entrar no Feishu novamente.",
		"activation.title": "Conecte sua conta do Feishu",
		"activation.body": "O plugin do Feishu está ativado. Conecte sua conta do Feishu para usá-lo nas conversas.",
		"notice.app-linked": "App do Feishu vinculado. Agora entre no Feishu.",
		"notice.connected": "Feishu conectado",
		"notice.signed-out": "Você saiu do Feishu"
	}
};
//#endregion
//#region lib/types/presentation.js
/** The npm package whose bundle page carries the account section. */
const FEISHU_PACKAGE = "@deepseek-ai/dsh-feishu";
/**
* List the operations the section's buttons start; each but a check reports a notice in the browser that started it.
* @param text - writes a key of the Feishu text in every shipped language.
* @returns the operations with their notices.
*/
function operations(text) {
	return [
		{ kind: "check" },
		{
			kind: "link-app",
			notice: text("notice.app-linked")
		},
		{
			kind: "sign-in",
			notice: text("notice.connected")
		},
		{
			kind: "sign-out",
			notice: text("notice.signed-out")
		}
	];
}
/**
* Write the section's title and hint, and the prompt after the bundle is switched on while disconnected.
* @param text - writes a key of the Feishu text in every shipped language.
* @returns the section's fixed text.
*/
function copy(text) {
	return {
		title: text("section.title"),
		hint: text("hint"),
		activation: {
			title: text("activation.title"),
			body: text("activation.body"),
			connect: text("action.connect")
		}
	};
}
const CHECK = {
	kind: "start",
	operation: "check"
};
const LINK_APP = {
	kind: "start",
	operation: "link-app"
};
const SIGN_IN = {
	kind: "start",
	operation: "sign-in"
};
const SIGN_OUT = {
	kind: "start",
	operation: "sign-out"
};
function step(operation) {
	if (operation.kind === "sign-out") return "step.signing-out";
	switch (operation.phase) {
		case "downloading": return "step.downloading";
		case "configuring": return "step.configuring";
		case "authorizing": return "step.authorizing";
		case "signing-out": return "step.signing-out";
		case "checking":
		case "verifying":
		case "cancelling": return "step.connecting";
		/* v8 ignore next -- closed operation phase union */
		default: return assertNever(operation.phase);
	}
}
function cancelButton(text) {
	return {
		label: text("action.cancel"),
		command: { kind: "cancel" },
		variant: "ghost"
	};
}
/** The section while an operation runs: its step, the Feishu page and its guidance while waiting there, and cancel. */
function presentOperation(operation, text) {
	const current = step(operation);
	const buttons = [];
	if (operation.authorizationUrl !== void 0) buttons.push({
		label: text("action.open"),
		command: { kind: "open" },
		variant: "primary"
	});
	if (operation.cancellable) buttons.push(cancelButton(text));
	const guidance = operation.authorizationUrl === void 0 ? void 0 : current === "step.configuring" ? text("detail.configuring") : current === "step.authorizing" ? text("detail.authorizing") : void 0;
	return {
		phase: "connecting",
		status: text(current),
		badge: text("badge.connecting"),
		buttons,
		notes: [],
		...guidance === void 0 ? {} : { detail: guidance }
	};
}
/** The row that names the linked app and replaces it after a confirmation. */
function appNotes(appId, text) {
	return [{
		text: text("app.linked", { id: appId }),
		button: {
			label: text("action.replaceApp"),
			command: LINK_APP,
			variant: "ghost",
			confirm: {
				title: text("replaceApp.title"),
				body: text("replaceApp.body"),
				label: text("action.replaceApp")
			}
		}
	}];
}
/** The last failed operation's guidance; the Service adds the command and exit code. */
function failureOf(result, text) {
	if (result?.outcome !== "failed") return {};
	return { failure: { text: text(result.kind === "link-app" ? "failed.linkApp" : "failed") } };
}
/**
* The account section for one Host view.
* @param view - the CLI's default account, the operation in progress, and the last result.
* @param text - writes a key of the Feishu text in every shipped language.
* @returns the phase, status, tag, buttons, detail, linked-app row, and failure guidance.
*/
function presentAccount(view, text) {
	const { account, operation } = view;
	if (operation?.kind === "check") return {
		phase: "checking",
		status: text(operation.phase === "downloading" ? "step.downloading" : "status.checking"),
		buttons: operation.cancellable ? [cancelButton(text)] : [],
		notes: []
	};
	if (operation !== void 0) return presentOperation(operation, text);
	const failure = failureOf(view.result, text);
	const unavailable = (detail, notes) => ({
		phase: "unavailable",
		status: text("status.unavailable"),
		badge: text("badge.unavailable"),
		buttons: [{
			label: text("action.retry"),
			command: CHECK
		}],
		detail: text(detail),
		notes,
		...failure
	});
	switch (account.state) {
		case "unchecked": return view.result?.outcome === "failed" ? unavailable("detail.unavailable", []) : {
			phase: "checking",
			status: text("status.checking"),
			buttons: [],
			notes: []
		};
		case "not-installed": return unavailable("detail.missing", []);
		case "unconfigured": return {
			phase: "disconnected",
			status: text("status.disconnected"),
			badge: text("badge.disconnected"),
			buttons: [{
				label: text("action.linkApp"),
				command: LINK_APP,
				variant: "primary"
			}],
			connect: LINK_APP,
			detail: text("detail.no-app"),
			notes: [],
			...failure
		};
		case "signed-out": return {
			phase: "disconnected",
			status: text("status.disconnected"),
			badge: text("badge.disconnected"),
			buttons: [{
				label: text("action.signIn"),
				command: SIGN_IN,
				variant: "primary"
			}],
			connect: SIGN_IN,
			detail: text("detail.signed-out"),
			notes: appNotes(account.appId, text),
			...failure
		};
		case "unverified": return unavailable("detail.unavailable", appNotes(account.appId, text));
		case "connected": return {
			phase: "connected",
			status: text("status.connected"),
			badge: text("badge.connected"),
			buttons: [{
				label: text("action.signOut"),
				command: SIGN_OUT,
				confirm: {
					title: text("signOut.title"),
					body: text("signOut.body"),
					label: text("action.signOut")
				}
			}],
			detail: account.userName === void 0 ? text("detail.connected") : text("detail.connectedAs", { name: account.userName }),
			notes: appNotes(account.appId, text),
			...failure
		};
		/* v8 ignore next -- closed account state union */
		default: return assertNever(account);
	}
}
//#endregion
//#region lib/types/skills.js
/** The packaged `feishu` entry skill: the DSH guidance, the index of the guides embedded in lark-cli, and how to open them. */
const Frontmatter = z$1.object({
	name: z$1.string().refine(isSkillName),
	description: z$1.string().min(1)
});
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u;
/** The guides are not files: the loaded entry tells the model to open them through lark-cli. */
const RESOURCES = "Embedded lark-cli guides; open them with the skills read command given in the loaded skill.";
/**
* Lists the packaged entry while lark-cli is installed, without running it; the entry is read once, when the plugin
* loads. The catalog caches a listing, so one made while lark-cli was missing lacks the entry until {@link relist}
* invalidates it.
*/
var FeishuSkillProvider = class {
	installed;
	invalidate;
	name = "feishu";
	candidate;
	content;
	/** Whether the catalog may hold a listing made while lark-cli was missing. */
	unlisted = false;
	/**
	* @param entry - absolute path of the packaged `SKILL.md`, whose frontmatter gives the skill's name and description.
	* @param installed - whether lark-cli, which serves the guides the entry indexes, is in place.
	* @param invalidate - makes the catalog list this provider again.
	* @throws when the entry has no YAML frontmatter, or its frontmatter has no skill name or no description.
	*/
	constructor(entry, installed, invalidate) {
		this.installed = installed;
		this.invalidate = invalidate;
		const raw = readFileSync(entry, "utf8");
		const match = FRONTMATTER.exec(raw);
		const block = match?.[1];
		if (match === null || block === void 0) throw new Error(`feishu: ${entry} has no YAML frontmatter`);
		const parsed = Frontmatter.safeParse(parse(block));
		if (!parsed.success) throw new Error(`feishu: ${entry} needs a skill name and a description in its frontmatter`, { cause: parsed.error });
		this.content = raw.slice(match[0].length).trim();
		this.candidate = {
			...parsed.data,
			invocation: {
				modelInvocable: true,
				userInvocable: true
			},
			provider: this.name,
			source: "bundled",
			rank: BUNDLED_SKILL_RANK,
			locator: entry,
			resourceBase: {
				kind: "opaque",
				description: RESOURCES
			}
		};
	}
	list() {
		if (this.installed()) return Promise.resolve([this.candidate]);
		this.unlisted = true;
		return Promise.resolve([]);
	}
	/**
	* Invalidate the catalog once when lark-cli is in place and a listing was made without it. lark-cli can appear
	* without a download that this plugin finished: a cancelled or failed install script may already have copied it, and
	* the user can run that script in a terminal. The plugin calls this after each download attempt and before each
	* account operation.
	*/
	relist() {
		if (!this.unlisted || !this.installed()) return;
		this.unlisted = false;
		this.invalidate();
	}
	get() {
		const { rank: _rank, locator: _locator, ...summary } = this.candidate;
		return Promise.resolve({
			...summary,
			content: this.content
		});
	}
};
//#endregion
//#region lib/types/index.js
/**
* Feishu plugin: registers the managed lark-cli and its account with `ctx.cliAccounts`, which tells the model the CLI's
* absolute path once the CLI is installed and shows the account on the Plugins page, and lists the packaged `feishu`
* skill that indexes the guides embedded in that CLI. An installation whose `@larksuite/cli` install script did not run
* has no lark-cli: the plugin then downloads it after loading. The CLI's default account is shared with the user's own
* terminal.
* @module @deepseek-ai/dsh-feishu
*/
/** Plugin name. */
const name = "feishu";
/** Services the CLI's account and its skill register with, and the one that runs the CLI's install script. */
const inject = [
	"cliAccounts",
	"skills",
	"subprocess"
];
/** The packaged entry skill; the guides it indexes stay in the CLI. */
const ENTRY = fileURLToPath(new URL("../skills/feishu/SKILL.md", import.meta.url));
/** Validates {@link Config}. */
const Config = z.object({ binDir: z.string().min(1) });
/**
* Register the CLI with its account, and the skill, and start downloading a missing CLI.
* @param ctx - Context carrying the CLI account Service, the skill registry, and the subprocess runtime.
* @param config - CLI location.
* @throws when `binDir` holds no executable `lark-cli`, or the packaged entry skill has no name or description.
*/
function apply(ctx, config) {
	const cli = new LarkCli(config.binDir, ctx.subprocess, ctx.logger);
	let skill;
	ctx.skills.registerProvider((control) => {
		skill = new FeishuSkillProvider(ENTRY, () => cli.installed(), control.invalidate);
		return skill;
	});
	const account = ctx.cliAccounts.register({
		name,
		packageName: FEISHU_PACKAGE,
		cli: {
			product: "Feishu",
			program: PROGRAM,
			executable: cli.executable
		},
		prepare: {
			phase: "downloading",
			unprepared: { state: "not-installed" },
			ready: () => cli.installed(),
			run: async (signal) => {
				try {
					await cli.install(signal);
				} finally {
					skill.relist();
				}
			}
		},
		account: { state: "unchecked" },
		check: "check",
		cancellable: [
			"downloading",
			"configuring",
			"authorizing"
		],
		authorizationHosts: ["feishu.cn", "larksuite.com"],
		perform: async (kind, control, signal) => {
			skill.relist();
			await perform(kind, control, signal);
		},
		dictionaries,
		operations,
		copy,
		present: presentAccount
	});
	if (!cli.installed()) account.refresh();
}
//#endregion
export { Config, apply, inject, name };
