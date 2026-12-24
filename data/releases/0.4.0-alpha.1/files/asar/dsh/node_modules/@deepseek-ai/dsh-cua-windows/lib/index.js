import { dirname, isAbsolute, join, resolve, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import Schema from "@deepseek-ai/schemastery";
import { installCua } from "@deepseek-ai/dsh-cua";
import { CuaConfigFields } from "@deepseek-ai/dsh-cua/config";
import { closeSync, constants, createReadStream, fstatSync, openSync, readSync } from "node:fs";
import { access, chmod, mkdir, readFile, realpath } from "node:fs/promises";
import { buildNativeExecutable, sourceNativePackage } from "@deepseek-ai/dsh-cua/native-build";
import { createHash, randomUUID } from "node:crypto";
import { addAbortListener } from "node:events";
import { Duplex, PassThrough, Writable } from "node:stream";
import assert from "node:assert/strict";
import { NativeClient, NativeError } from "@deepseek-ai/dsh-cua/native-client";
import { z } from "zod";
import { Socket } from "node:net";
import { COMMON_GUIDANCE, PLATFORM_INPUT_NOTES } from "@deepseek-ai/dsh-cua/guidance";
import { AsyncLocalStorage } from "node:async_hooks";
import { createUserMessage } from "@deepseek-ai/dsh-llm";
import { isWsl } from "@deepseek-ai/dsh-native-command";
import { writeFileAtomic } from "@deepseek-ai/dsh-atomic-write";
//#region lib/types/native-build.js
/** Source-checkout compilation and installed Windows helper resolution. */
/**
* Validate the native Windows runtime host.
* @param platform Node host platform.
* @param architecture Node process architecture.
* @returns Supported Windows architecture.
*/
function nativeHostArchitecture(platform, architecture) {
	if (platform !== "win32" || architecture !== "arm64" && architecture !== "x64") throw new Error("The Windows Computer Use provider requires Windows on x64 or ARM64");
	return architecture;
}
/**
* Locate an installed package's helper, using Electron's unpacked payload when applicable.
* @param packageRoot Directory containing the Windows provider manifest.
* @param architecture Architecture of the process running the helper.
* @returns Absolute payload path.
*/
function nativeExecutablePath(packageRoot, architecture) {
	return join(packageRoot.replace(/([\\/])app\.asar(?=[\\/])/u, "$1app.asar.unpacked"), "native", "bin", `win-${architecture}`, "dsh-cua-windows.exe");
}
async function checkedExecutable(executable, signal) {
	await access(executable, constants.R_OK);
	signal.throwIfAborted();
	return executable;
}
/**
* Publish the source helper with dotnet from PATH under the shared compiler lock.
* @param spec Checkout, target architecture and managed process limits.
* @returns Published executable after compiler cleanup; build or output validation failures reject.
*/
async function buildNativeExecutable$1(spec) {
	const nativeRoot = join(spec.packageRoot, "native");
	const runtime = `win-${spec.architecture}`;
	const directory = join(nativeRoot, "bin", runtime);
	return buildNativeExecutable({
		...spec,
		lockPath: join(nativeRoot, ".build", "compiler"),
		argv: [
			"dotnet",
			"publish",
			join(nativeRoot, "entry", "CuaWindows.csproj"),
			"--configuration",
			"Release",
			"--runtime",
			runtime,
			"--self-contained",
			"true",
			"--output",
			directory,
			"-p:EnableWindowsTargeting=true"
		],
		resolveExecutable: async () => {
			const executable = await checkedExecutable(join(directory, "dsh-cua-windows.exe"), spec.signal);
			await chmod(executable, 493);
			spec.signal.throwIfAborted();
			return executable;
		}
	});
}
/**
* Build source helpers on activation; installed packages only resolve their payload.
* @param spec Package location, architecture and cancellation/deadline limits.
* @returns Existing executable after preparation; failures reject without fallback to another payload.
*/
async function prepareNativeExecutable(spec) {
	spec.signal.throwIfAborted();
	if (await sourceNativePackage(spec.packageRoot, "packages/computer-use/cua-windows")) return buildNativeExecutable$1(spec);
	return checkedExecutable(nativeExecutablePath(spec.packageRoot, spec.architecture), spec.signal);
}
//#endregion
//#region lib/types/native-transport.js
/** Direct Windows pipes and WSL subprocess streams for the same native protocol. */
/**
* Connect to a Windows desktop service without exposing a network listener.
* @param subprocess Managed process owner for the WSL bridge.
* @param config Helper executable and connection/cleanup limits.
* @param endpoint Named pipe reported by the verified service lease.
* @param runtimeKey Expected helper artifact digest, verified again by the Windows bridge.
* @param transport Native pipe or standard streams through WSL interoperation.
* @returns Owned connection; disposal joins the bridge process after stream closure.
*/
function connectWindowsPipe(subprocess, config, endpoint, runtimeKey, transport) {
	if (transport === "pipe") {
		const stream = new Socket();
		const connected = new Promise((resolve, reject) => {
			stream.once("connect", resolve);
			stream.once("error", reject);
		});
		connected.catch(() => {});
		stream.connect(endpoint);
		return {
			stream,
			connected,
			dispose: async () => {}
		};
	}
	const handle = subprocess.spawn({
		argv: [
			config.helperPath,
			"--bridge",
			"--runtime-key",
			runtimeKey,
			"--connect-timeout-ms",
			String(config.connectTimeoutMs),
			"--grace-ms",
			String(config.graceMs)
		],
		cwd: config.cwd,
		graceMs: config.graceMs,
		stdio: {
			stdin: "pipe",
			stdout: "pipe",
			stderr: { maxBytes: 65536 }
		}
	});
	assert(handle.stdin && handle.stdout, "The Windows bridge requires standard input and output");
	const stream = Duplex.from({
		readable: handle.stdout,
		writable: handle.stdin
	});
	stream.once("end", () => {
		stream.end();
	});
	handle.done.then((outcome) => {
		if (outcome.exitCode !== 0 || outcome.signal !== null) stream.destroy(new NativeError("NATIVE_EXITED", `Windows bridge failed: ${handle.collected.stderr?.readFrom(0).text ?? String(outcome.exitCode)}`));
	}, (error) => {
		stream.destroy(error instanceof Error ? error : new Error(String(error)));
	});
	return {
		stream,
		connected: Promise.resolve(),
		async dispose() {
			handle.stdin?.end();
			const timer = setTimeout(() => {
				handle.terminate();
			}, config.graceMs);
			try {
				const outcome = await handle.done;
				if (!await handle.waitForExit()) throw new NativeError("NATIVE_CLEANUP", "Windows bridge process did not exit");
				if (outcome.exitCode !== 0 || outcome.signal !== null) throw new NativeError("NATIVE_CLEANUP", `Windows bridge exited unsuccessfully (${String(outcome.exitCode)}, ${String(outcome.signal)})`);
			} finally {
				clearTimeout(timer);
			}
		}
	};
}
//#endregion
//#region lib/types/native-runtime.js
/** Host-owned connector and independently disposable Agent connections to a shared Windows helper. */
var __addDisposableResource = function(env, value, async) {
	if (value !== null && value !== void 0) {
		if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
		var dispose, inner;
		if (async) {
			if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
			dispose = value[Symbol.asyncDispose];
		}
		if (dispose === void 0) {
			if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
			dispose = value[Symbol.dispose];
			if (async) inner = dispose;
		}
		if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
		if (inner) dispose = function() {
			try {
				inner.call(this);
			} catch (e) {
				return Promise.reject(e);
			}
		};
		env.stack.push({
			value,
			dispose,
			async
		});
	} else if (async) env.stack.push({ async: true });
	return value;
};
var __disposeResources = (function(SuppressedError) {
	return function(env) {
		function fail(e) {
			env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
			env.hasError = true;
		}
		var r, s = 0;
		function next() {
			while (r = env.stack.pop()) try {
				if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
				if (r.dispose) {
					var result = r.dispose.call(r.value);
					if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) {
						fail(e);
						return next();
					});
				} else s |= 1;
			} catch (e) {
				fail(e);
			}
			if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
			if (env.hasError) throw env.error;
		}
		return next();
	};
})(typeof SuppressedError === "function" ? SuppressedError : function(error, suppressed, message) {
	var e = new Error(message);
	return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
const Ready = z.object({
	type: z.literal("ready"),
	protocol: z.literal(1),
	runtimeKey: z.string().min(1),
	instanceId: z.string().min(1)
});
const Started = Ready.extend({
	endpoint: z.string().min(1),
	launcherId: z.string().min(1)
});
const closedFrame = Buffer.from("{\"type\":\"closed\"}\n");
function failure(error) {
	return error instanceof Error ? error : new Error(String(error));
}
const windowsLogAttached = Symbol("windows-native-log-attached");
/* v8 ignore start -- Temporary VM diagnostics; current transport fixtures do not exercise real log tails. */
function readWindowsLogTail(logPath) {
	const file = openSync(logPath, "r");
	try {
		const size = fstatSync(file).size;
		const start = Math.max(0, size - 64 * 1024);
		const buffer = Buffer.alloc(size - start);
		let length = 0;
		while (length < buffer.length) {
			const count = readSync(file, buffer, length, buffer.length - length, start + length);
			if (count === 0) break;
			length += count;
		}
		let offset = 0;
		if (start > 0) while (offset < length && (buffer.readUInt8(offset) & 192) === 128) offset++;
		const contents = buffer.subarray(offset, length).toString("utf8");
		return start > 0 ? `[Earlier log content omitted; showing the tail.]\n${contents}` : contents;
	} finally {
		closeSync(file);
	}
}
/* v8 ignore stop */
function withWindowsLog(error, logPath) {
	const original = failure(error);
	const cause = original instanceof NativeError ? original : new NativeError("NATIVE_IO", original.message, { cause: original });
	if (Object.hasOwn(cause, windowsLogAttached)) return cause;
	let diagnostics;
	try {
		diagnostics = readWindowsLogTail(logPath);
	} catch (logError) {
		diagnostics = `Could not read the exception log: ${failure(logError).message}`;
	}
	cause.message += `\nWindows CUA exception log (${logPath}):\n${diagnostics}`;
	Object.defineProperty(cause, windowsLogAttached, { value: true });
	return cause;
}
async function interruptible(operation, signal) {
	const env_1 = {
		stack: [],
		error: void 0,
		hasError: false
	};
	try {
		const cancelled = Promise.withResolvers();
		__addDisposableResource(env_1, addAbortListener(signal, () => {
			cancelled.reject(signal.reason);
		}), false);
		return await Promise.race([operation, cancelled.promise]);
	} catch (e_1) {
		env_1.error = e_1;
		env_1.hasError = true;
	} finally {
		__disposeResources(env_1);
	}
}
function firstFrame(stream, signal) {
	signal.throwIfAborted();
	return new Promise((resolve, reject) => {
		let bytes = Buffer.alloc(0);
		const clean = () => {
			stream.off("data", data).off("error", rejectFrame).off("end", ended).off("close", ended);
			signal.removeEventListener("abort", aborted);
		};
		const rejectFrame = (error) => {
			clean();
			reject(error);
		};
		const ended = () => {
			rejectFrame(new NativeError("NATIVE_EOF", "Helper ended before native readiness"));
		};
		const aborted = () => {
			rejectFrame(failure(signal.reason));
		};
		const data = (chunk) => {
			const newline = chunk.indexOf(10);
			const size = newline < 0 ? chunk.length : newline + 1;
			if (bytes.length + size > 8192) {
				rejectFrame(new NativeError("NATIVE_PROTOCOL", "Native readiness exceeded its byte limit"));
				return;
			}
			bytes = Buffer.concat([bytes, chunk.subarray(0, size)]);
			if (newline < 0) return;
			stream.pause();
			clean();
			try {
				resolve({
					value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, -1))),
					rest: chunk.subarray(size)
				});
			} catch (error) {
				reject(new NativeError("NATIVE_PROTOCOL", "Invalid native readiness frame", { cause: error }));
			}
		};
		stream.on("data", data).on("error", rejectFrame).on("end", ended).on("close", ended);
		signal.addEventListener("abort", aborted, { once: true });
	});
}
var WindowsHelper = class {
	owner;
	config;
	transport;
	logPath;
	ready;
	done;
	sockets = /* @__PURE__ */ new Set();
	readiness = Promise.withResolvers();
	startup = new AbortController();
	handle;
	phase = "starting";
	stopTimer;
	error;
	constructor(owner, config, transport) {
		this.owner = owner;
		this.config = config;
		this.transport = transport;
		this.logPath = join(dirname(config.helperPath), "dsh-cua-windows.log");
		this.ready = this.readiness.promise;
		this.ready.catch(() => {});
		this.done = this.run();
		this.done.catch(() => {});
	}
	get ended() {
		return this.phase === "closing" || this.phase === "closed";
	}
	async stop() {
		if (!this.ended) {
			this.phase = "closing";
			this.startup.abort(new NativeError("NATIVE_CLOSED", "Computer Use is shutting down"));
			this.handle?.stdin?.end();
			this.stopTimer = setTimeout(() => {
				this.handle?.terminate();
			}, this.config.graceMs);
		}
		await this.done;
	}
	async run() {
		const startupTimer = setTimeout(() => {
			this.startup.abort(new NativeError("NATIVE_CONNECT_TIMEOUT", "Windows helper did not become ready before connectTimeoutMs; check helper diagnostics and Windows application-control policy"));
		}, this.config.connectTimeoutMs);
		try {
			const helperPath = await realpath(this.config.helperPath);
			this.logPath = join(dirname(helperPath), "dsh-cua-windows.log");
			const digest = createHash("sha256");
			for await (const chunk of createReadStream(helperPath, { signal: this.startup.signal })) digest.update(chunk);
			const runtimeKey = digest.digest("hex");
			const instanceId = randomUUID().replaceAll("-", "");
			this.startup.signal.throwIfAborted();
			const handle = this.owner.subprocess.spawn({
				argv: [
					helperPath,
					"--serve",
					"--instance-id",
					instanceId,
					"--runtime-key",
					runtimeKey,
					"--connect-timeout-ms",
					String(this.config.connectTimeoutMs),
					"--grace-ms",
					String(this.config.graceMs),
					...this.transport === "pipe" ? ["--host-pid", String(process.pid)] : []
				],
				cwd: this.config.cwd,
				graceMs: this.config.graceMs,
				stdio: {
					stdin: "pipe",
					stdout: "pipe",
					stderr: { maxBytes: 65536 }
				}
			});
			this.handle = handle;
			assert(handle.stdin && handle.stdout, "The helper requested piped control and readiness streams");
			handle.stdout.on("error", (error) => {
				this.error ??= error;
				this.startup.abort(error);
			});
			const exit = handle.done.then((outcome) => {
				const diagnostic = handle.collected.stderr?.readFrom(0).text.trim() || "no diagnostic output";
				throw new NativeError("NATIVE_EXITED", `Windows helper exited before readiness (${String(outcome.exitCode)}): ${diagnostic}. Check Windows application-control policy and helper signing.`);
			});
			let frame;
			try {
				frame = await Promise.race([firstFrame(handle.stdout, this.startup.signal), exit]);
			} catch (error) {
				if (error instanceof NativeError && error.code === "NATIVE_EOF") await interruptible(exit, this.startup.signal);
				throw error;
			}
			const ready = Started.parse(frame.value);
			if (ready.runtimeKey !== runtimeKey || ready.launcherId !== instanceId || frame.rest.length !== 0) throw new NativeError("NATIVE_PROTOCOL", "Windows helper readiness has another identity or unexpected output");
			this.startup.signal.throwIfAborted();
			handle.stdout.on("data", () => {
				this.error ??= new NativeError("NATIVE_PROTOCOL", "Windows helper wrote unsolicited readiness data");
				this.stop().catch((error) => {
					this.error ??= failure(error);
				});
			});
			handle.stdout.resume();
			clearTimeout(startupTimer);
			this.phase = "ready";
			this.readiness.resolve(ready);
			const outcome = await handle.done;
			if (!this.ended) this.error ??= new NativeError("NATIVE_EXITED", `Windows helper stopped (${String(outcome.exitCode)}, ${String(outcome.signal)}); select applications again`);
		} catch (error) {
			this.error ??= failure(error);
		} finally {
			clearTimeout(startupTimer);
			this.phase = "closing";
			const error = this.error ? withWindowsLog(this.error, this.logPath) : new NativeError("NATIVE_CLOSED", "Windows helper closed; select applications again");
			for (const socket of this.sockets) socket.destroy(error);
			const handle = this.handle;
			try {
				if (handle) {
					handle.stdin?.end();
					const timer = setTimeout(() => {
						handle.terminate();
					}, this.config.graceMs);
					try {
						await handle.done;
						if (!await handle.waitForExit()) throw new NativeError("NATIVE_CLEANUP", "Windows helper process range did not exit");
					} finally {
						clearTimeout(timer);
					}
				}
			} catch (cleanupError) {
				throw withWindowsLog(cleanupError, this.logPath);
			} finally {
				clearTimeout(this.stopTimer);
				this.phase = "closed";
				this.readiness.reject(error);
			}
		}
	}
};
var WindowsChannel = class {
	logPath;
	stdout = new PassThrough();
	stdin;
	done;
	startup = new AbortController();
	readiness = Promise.withResolvers();
	closed = Promise.withResolvers();
	socket;
	closing = false;
	closeTimer;
	constructor(helper, config, pollIntervalMs, owner, transport) {
		this.logPath = join(dirname(config.helperPath), "dsh-cua-windows.log");
		this.stdin = new Writable({
			write: (chunk, _encoding, callback) => {
				this.readiness.promise.then((socket) => {
					if (this.closing) {
						callback(new NativeError("NATIVE_CLOSED", "Native connection is closing"));
						return;
					}
					/* v8 ignore start -- Temporary VM diagnostics; current transport fixtures do not inject socket write failures. */
					try {
						socket.write(chunk, (error) => {
							callback(error ? withWindowsLog(error, this.logPath) : error);
						});
					} catch (error) {
						callback(withWindowsLog(error, this.logPath));
					}
					/* v8 ignore stop */
				}, callback);
			},
			final: (callback) => {
				this.close();
				callback();
			},
			destroy: (error, callback) => {
				this.close();
				callback(error);
			}
		});
		for (const stream of [this.stdin, this.stdout]) stream.on("error", () => {});
		this.readiness.promise.catch(() => {});
		this.closed.promise.catch(() => {});
		this.done = this.run(helper, config, pollIntervalMs, owner, transport);
		this.done.catch(() => {});
	}
	close() {
		if (this.closing) return;
		this.closing = true;
		this.startup.abort(new NativeError("NATIVE_CLOSED", "Native connection closed before readiness"));
		if (this.socket && !this.socket.destroyed) this.socket.write("{\"type\":\"close\"}\n");
	}
	waitForClose() {
		return this.closed.promise;
	}
	async run(helperPromise, config, pollIntervalMs, owner, transport) {
		let helper;
		let connection;
		let closed;
		let caught;
		let admitted = false;
		const observation = { acknowledged: false };
		const timer = setTimeout(() => {
			this.startup.abort(new NativeError("NATIVE_CONNECT_TIMEOUT", "Windows native connection exceeded connectTimeoutMs; check helper diagnostics and Windows application-control policy"));
		}, config.connectTimeoutMs);
		try {
			helper = await interruptible(helperPromise, this.startup.signal);
			const ready = await interruptible(helper.ready, this.startup.signal);
			this.logPath = helper.logPath;
			this.startup.signal.throwIfAborted();
			connection = connectWindowsPipe(owner.subprocess, config, ready.endpoint, ready.runtimeKey, transport);
			const socket = connection.stream;
			this.socket = socket;
			helper.sockets.add(socket);
			let socketError;
			closed = new Promise((resolve, reject) => {
				socket.on("error", (error) => {
					socketError = error;
				});
				socket.on("close", () => {
					if (socketError) reject(socketError);
					else if (!observation.acknowledged) reject(new NativeError("NATIVE_EOF", "Windows pipe closed without cleanup acknowledgement"));
					else resolve();
				});
			});
			closed.catch(() => {});
			const abort = () => {
				socket.destroy(failure(this.startup.signal.reason));
			};
			this.startup.signal.addEventListener("abort", abort, { once: true });
			try {
				const frame = firstFrame(socket, this.startup.signal);
				frame.catch(() => {});
				await connection.connected;
				this.startup.signal.throwIfAborted();
				{
					const { maxRequestBytes, maxResponseBytes, axTimeoutMs, textEventIntervalMs, screenshotTimeoutMs, timeoutMs, graceMs, maxClickHoldMs, maxDiffNotifications, recentActivityWindowMs, activityReadKey, inputGap } = config;
					socket.write(JSON.stringify({
						type: "hello",
						protocol: 1,
						runtimeKey: ready.runtimeKey,
						config: {
							maxRequestBytes,
							maxResponseBytes,
							axTimeoutMs,
							textEventIntervalMs,
							screenshotTimeoutMs,
							timeoutMs,
							graceMs,
							pollIntervalMs,
							maxClickHoldMs,
							maxDiffNotifications,
							...config.simulateUserInput && { simulateUserInput: true },
							recentActivityWindowMs,
							activityReadKey,
							inputGap
						}
					}) + "\n");
				}
				const response = await frame;
				const accepted = Ready.parse(response.value);
				if (accepted.runtimeKey !== ready.runtimeKey || accepted.instanceId !== ready.instanceId) throw new NativeError("NATIVE_PROTOCOL", "Windows pipe belongs to another helper instance");
				this.startup.signal.throwIfAborted();
				admitted = true;
				this.startup.signal.removeEventListener("abort", abort);
				clearTimeout(timer);
				const close = () => {
					this.closeTimer ??= setTimeout(() => {
						socket.destroy(new NativeError("NATIVE_CLEANUP", "Windows pipe did not acknowledge cleanup"));
					}, config.graceMs);
				};
				this.startup.signal.addEventListener("abort", close, { once: true });
				let prefix = Buffer.alloc(0);
				const receive = (chunk) => {
					let offset = 0;
					while (offset < chunk.length) {
						const newline = chunk.indexOf(10, offset);
						const end = newline < 0 ? chunk.length : newline + 1;
						const piece = chunk.subarray(offset, end);
						if (prefix !== void 0) prefix = prefix.length + piece.length <= closedFrame.length ? Buffer.concat([prefix, piece]) : void 0;
						if (newline >= 0) {
							if (prefix?.equals(closedFrame)) {
								if (!this.closing) {
									socket.destroy(new NativeError("NATIVE_PROTOCOL", "Unexpected Windows cleanup acknowledgement"));
									return;
								}
								observation.acknowledged = true;
							}
							prefix = Buffer.alloc(0);
						}
						offset = end;
					}
					if (!this.closing) this.stdout.write(chunk);
				};
				socket.on("data", receive);
				if (response.rest.length !== 0) receive(response.rest);
				socket.resume();
				this.readiness.resolve(socket);
				try {
					await closed;
				} finally {
					this.startup.signal.removeEventListener("abort", close);
				}
			} finally {
				this.startup.signal.removeEventListener("abort", abort);
			}
		} catch (error) {
			if (helper) this.logPath = helper.logPath;
			const cause = failure(error);
			if (!this.closing || admitted) caught = withWindowsLog(cause, this.logPath);
			this.readiness.reject(caught ?? cause);
		} finally {
			if (helper) this.logPath = helper.logPath;
			clearTimeout(timer);
			clearTimeout(this.closeTimer);
			this.closing = true;
			this.socket?.destroy();
			if (closed) try {
				await closed;
			} catch (error) {
				if (admitted) caught ??= withWindowsLog(error, this.logPath);
			}
			if (this.socket) helper?.sockets.delete(this.socket);
			let cleanupError;
			try {
				await connection?.dispose();
			} catch (error) {
				cleanupError = withWindowsLog(error, this.logPath);
				caught ??= cleanupError;
			}
			if (admitted && !observation.acknowledged) cleanupError = withWindowsLog(new NativeError("NATIVE_CLEANUP", "Windows pipe ended without native cleanup acknowledgement"), this.logPath);
			this.stdin.destroy();
			if (caught) this.stdout.destroy(caught);
			else this.stdout.end();
			if (cleanupError) this.closed.reject(cleanupError);
			else this.closed.resolve();
		}
		if (caught) throw caught;
	}
};
/** One provider owns a service lease; Agent connections own only their application and snapshot state. */
var WindowsNativeRuntime = class {
	owner;
	pollIntervalMs;
	transport;
	helper;
	disposal;
	channels = /* @__PURE__ */ new Set();
	/**
	* @param owner Managed subprocess provider.
	* @param pollIntervalMs Clipboard and application-readiness polling interval.
	* @param transport Resolved native Windows or WSL connection method.
	*/
	constructor(owner, pollIntervalMs, transport = "pipe") {
		this.owner = owner;
		this.pollIntervalMs = pollIntervalMs;
		this.transport = transport;
	}
	/**
	* Connect one Agent without transferring process ownership to that Agent.
	* @param config Executable identity and per-connection limits.
	* @returns The byte stream used by the shared native request client.
	*/
	connect(config) {
		if (this.disposal) throw new NativeError("NATIVE_CLOSED", "Windows Computer Use is disposed");
		const acquire = async () => {
			if (this.helper?.ended) await this.helper.done;
			if (this.disposal) throw new NativeError("NATIVE_CLOSED", "Windows Computer Use is disposed");
			if (!this.helper || this.helper.ended) this.helper = new WindowsHelper(this.owner, config, this.transport);
			return this.helper;
		};
		const channel = new WindowsChannel(acquire(), config, this.pollIntervalMs, this.owner, this.transport);
		this.channels.add(channel);
		channel.done.then(() => this.channels.delete(channel), () => this.channels.delete(channel));
		return channel;
	}
	/** Close Agent pipes and join this Host's connector; other Hosts retain their service leases. */
	dispose() {
		return this.disposal ??= (async () => {
			for (const channel of this.channels) channel.close();
			const channels = await Promise.allSettled([...this.channels].map((channel) => channel.waitForClose()));
			let processError;
			try {
				await this.helper?.stop();
			} catch (error) {
				processError = error;
			}
			const errors = [];
			for (const result of channels) if (result.status === "rejected") errors.push(result.reason);
			if (processError !== void 0) errors.push(processError);
			if (errors.length) throw new AggregateError(errors, "Windows Computer Use cleanup failed");
		})();
	}
};
//#endregion
//#region lib/types/input-gap.js
/** Cordis defaults for Windows actions that wait for desktop input to pause. */
function inputGapSchema(quietForMs, maxWaitMs, events) {
	const milliseconds = () => Schema.number().step(1).min(1).max(2 ** 31 - 1);
	return Schema.object({
		quietForMs: milliseconds().default(quietForMs),
		maxWaitMs: milliseconds().default(maxWaitMs),
		events: Schema.union([Schema.const("keyboard"), Schema.const("all")]).default(events)
	}).default({});
}
/** Resolve the three action policies used by the helper and its model guidance. */
const InputGapConfig = Schema.object({
	show: Schema.union([Schema.const("off"), inputGapSchema(500, 2e3, "keyboard")]).default("off"),
	activate: inputGapSchema(1e3, 4e3, "keyboard"),
	useSystemInput: inputGapSchema(500, 1e3, "all")
}).default({});
//#endregion
//#region lib/types/guidance.js
/** Platform setup guidance prefixed to the shared application and window instructions. */
/** Windows operation levels, application selectors, and input availability. */
const PLATFORM_GUIDANCE = "Windows：辅助功能树操作仅可在窗口级别使用。模拟鼠标和键盘输入可在窗口级别使用。支持的修饰键：ctrl、alt、shift、win。control 是 ctrl 的别名。";
const methodDetails = new Map([
	["mouseMove", "在 Windows 上，面向窗口的 moveBy 使用物理像素，并会自动考虑目标窗口的 DPI。每次移动都从客户区中心开始，并被限制在客户区边缘以内。"],
	["cua.listApps", "Windows 会从当前 Windows 会话中符合条件的可见顶层窗口聚合应用程序。"],
	["cua.getApp", "传入来自 listApps 或 findApps 的精确 id，或已存在的绝对 .exe 路径。获得同意后，isRunning: false 的应用程序会被启动。应用窗口在启动后可能需要几秒钟才会出现，并且可能属于不同的应用程序 ID。稍等片刻后刷新 getWindows；需要时用 listApps 或 findApps 定位并选择所属的应用程序，然后选择它的窗口。"],
	["cua.findApps", "Windows 会搜索 StartApps 中列出的已安装应用程序。此列表可能不完整；如果找不到某个应用，请向用户询问其位置。也可以直接查询绝对 .exe 路径。"],
	["app.launch", "单实例应用可能只会激活其现有实例。启动的实例可能关联到不同的应用程序 ID。"],
	["getAccessibilityTree", "为单次读取设置节点数量或深度。Windows 接受 maxElements 为 1 到 10000，maxDepth 为 1 到 100。省略的限值使用提供方设置；maxDepth=1 仅包含窗口根节点。如果树被截断，请选择更窄的窗口或增大相应的限制。includeMenus 会展开菜单内容。元素 ID 是 UI Automation 的 RuntimeId，格式为以斜杠分隔的整数字符串，例如 \"12/345/6\"。请将完整字符串原样传入 elementId。每个元素都会列出其支持的所有模式，而不是操作名称。Disabled 是观察到的状态，并不禁止尝试操作。"],
	["listActions", "操作使用区分大小写的 Pattern.Action 名称，例如 \"Invoke.Invoke\"、\"Toggle.Toggle\" 和 \"ExpandCollapse.Expand\"。每种模式都有一组已知的原生 UI Automation 操作。一种模式可以暴露多个操作。可以直接使用已声明模式中已知的操作；当需要确认暴露的操作时调用 listActions。查询方法不会通过 performAction 暴露。"],
	["invoke", "对于众所周知的模式，由提供方选择默认操作。失败的操作不会通过另一种模式或模拟输入重试。"],
	["typeText", "在应用当前焦点处输入文本。每次发送一个 UTF-16 代码单元；可能不支持代理对以及多码点字符或序列，目标程序也可能不响应换行或其他控制字符。"],
	["paste", "将文本或 HTML 写入系统剪贴板，覆盖现有内容且不恢复它们，并按粘贴惯例向目标窗口发送 Ctrl+V。"],
	["performAction", "使用精确的 Pattern.Action 名称。无参数操作可省略 argument 或传入 null。单个参数直接使用其 JSON 值；多个参数使用包含其原生名称的对象。枚举值使用其精确名称字符串。示例：await win.performAction(id, \"Value.SetValue\", \"hello\"); await win.performAction(id, \"Window.SetWindowVisualState\", \"Normal\"); await win.performAction(id, \"Transform.Resize\", { width: 800, height: 600 })。"]
]);
const backgroundInputNotes = `Windows 通过 PostMessage 投递后台键盘和鼠标输入。已知限制：
- 由于 AttachThreadInput 不可用，模拟键盘不支持 UWP 应用程序。
- 由于 PostMessage 的限制，修饰键和多键组合可能不可靠。
- 对于启用了 EnableMouseInPointer 的 UI 框架（包括 UWP、WPF 和 WinUI），模拟鼠标不受支持；基于 Chromium 的应用程序已知可用。`;
const systemInputNotes = `使用 useSystemInput: true 时，moveBy 会将 [dx, dy] 直接传给 SendInput。鼠标速度和加速设置可能会影响实际移动的距离。目标窗口必须位于前台。只要输入非零，即使光标已锁定，也会报告 systemPointerMoved。已知限制：
- 如果用户在操作中途更改焦点，输入可能不会被接收。
- 启用了原始输入的游戏不会处理 SendInput。`;
const catalog = `${PLATFORM_GUIDANCE}

${COMMON_GUIDANCE.replace(/^CuaAppInfo = .*$/m, "$& Windows 应用 ID 是不透明选择器。原样复制返回的 id；不要根据应用名称或可执行文件构造 ID。一个可执行文件承载多个应用时，需要其返回的特定 id。Windows 记录的 identity 为 null。").replace(/^- ([\w.]+)\(.*$/gm, (entry, method) => {
	const detail = methodDetails.get(method);
	if (!detail) return entry;
	if (method === "getAccessibilityTree" || method === "typeText" || method === "paste") return `${entry.replace(/ — .*$/, "")} — ${detail}`;
	return `${entry} ${detail}`;
})}`;
/**
* Describes the Windows input routes available to the model.
* @param systemInput Whether the profile allows explicit system input.
* @param inputGap Per-action quiet interval, wait budget and input events for this connection.
* @param activityEnabled Whether this connection reports activity on observed windows.
* @returns Windows operation instructions for the available input routes.
*/
function windowsGuidance(systemInput, inputGap = InputGapConfig({}), activityEnabled = true) {
	const notes = systemInput ? `${backgroundInputNotes}\n${systemInputNotes}` : backgroundInputNotes;
	function requirement(action, gap) {
		const input = gap.events === "keyboard" ? "keyboard" : "desktop";
		return `- ${action} 需要连续 ${gap.quietForMs} ms 没有 ${input} 输入，最多等待 ${gap.maxWaitMs} ms。`;
	}
	const waiting = ["派发之前，Windows 会检查是否存在静默间隔。如果最近有输入，会按下面所示的间隔再次检查，并在截止时间再检查一次。", ""];
	if (inputGap.show === "off") waiting.push("- `show()` 不等待输入间隔。");
	else waiting.push(requirement("`show()`", inputGap.show));
	waiting.push(requirement("`activate()`", inputGap.activate), requirement("Windows 的 `typeText()`、`paste()` 或 `scroll()` 调用", inputGap.useSystemInput));
	if (systemInput) waiting.push(`${requirement("使用 `useSystemInput: true` 的操作", inputGap.useSystemInput)} 显式释放会跳过此检查。`);
	waiting.push("", "应用启动使用 activate() 策略，因为 Windows 可能会将应用带到前台。", "USER_ACTIVE 表示辅助程序已用完等待预算，操作未派发。如果可能，请继续后台工作，或在重试前等待用户。");
	const paragraphs = [catalog.replace(PLATFORM_INPUT_NOTES, `${notes}\n\n`), waiting.join("\n")];
	if (activityEnabled) paragraphs.push("在你读取或操作某个窗口后，通知会标识其监视间隔内随后发生的第一次交互——由另一个智能体或外部输入引起。在使用较早的观察结果之前，请先检查该窗口。");
	return paragraphs.join("\n\n");
}
windowsGuidance(false);
//#endregion
//#region lib/types/recent-activity.js
/** Pull the owning connection's pending window notices before an accepted model step. */
const Rows = z.array(z.object({
	appHandle: z.string().min(1).transform((handle) => handle),
	windowId: z.string().regex(/^[1-9][0-9]{0,9}$/),
	source: z.enum(["agent", "external-input"])
}).strict());
const noop = () => {};
const AppOperation = z.object({ params: z.object({ appHandle: z.string() }) });
const windowList = new Intl.ListFormat("en", { type: "conjunction" });
function activityText(rows) {
	const windows = {
		"external-input": /* @__PURE__ */ new Set(),
		agent: /* @__PURE__ */ new Set()
	};
	for (const { source, windowId } of rows) windows[source].add(windowId);
	const lines = [];
	for (const source of ["external-input", "agent"]) {
		const ids = [...windows[source]].sort((a, b) => Number(a) - Number(b));
		if (!ids.length) continue;
		const actor = source === "agent" ? "Another agent" : "A user or an automated program";
		const noun = ids.length === 1 ? "window" : "windows";
		lines.push(`${actor} interacted with ${noun} ${windowList.format(ids)}.`);
	}
	return `<system-reminder>\n${windows["external-input"].size + windows.agent.size === 1 ? `${lines[0]} Check its current state before acting on an earlier observation.` : [...lines, "Recheck any listed window before relying on an earlier observation."].join("\n")}\n</system-reminder>`;
}
/**
* Bind private activity queries to the native connection used by each Agent.
* @param ctx - Provider lifetime and model-step events.
* @param config - Validated Windows provider settings.
* @param runtime - Shared Windows helper for action and private reader connections.
* @returns Native connection factory and authorized window-read hook for the shared executor.
*/
function watchWindowActivity(ctx, config, runtime) {
	const calls = new AsyncLocalStorage();
	const owners = /* @__PURE__ */ new WeakMap();
	const lifetime = new AbortController();
	ctx.effect(() => () => {
		lifetime.abort();
	});
	ctx.on("tools/execute", (exec, next) => {
		const { agent, definition } = exec;
		if (exec.name !== "cua" || !agent || !definition) return next();
		const existing = owners.get(agent);
		if (existing && !existing.used && AppOperation.safeParse(exec.arguments).success) existing.used = true;
		const { callId, rootCallId, token, name } = exec;
		const verify = async (appHandle, signal) => {
			const args = {
				method: "listWindows",
				params: { appHandle }
			};
			await definition.execute(args, {
				arguments: args,
				agent,
				name,
				callId,
				rootCallId,
				token,
				signal,
				deferContext: noop,
				concludeTurn: noop
			});
		};
		return calls.run({
			agent,
			verify
		}, next);
	});
	const createChannel = (owner, native) => {
		const call = calls.getStore();
		const { recentActivityWindowMs, inputGap, maxDiffNotifications } = config;
		const bounds = {
			...native,
			inputGap,
			recentActivityWindowMs,
			maxDiffNotifications
		};
		if (!call) return runtime.connect(bounds);
		const readKey = randomUUID();
		const closed = new AbortController();
		const channel = runtime.connect({
			...bounds,
			activityReadKey: readKey
		});
		let reader;
		const entry = {
			signal: closed.signal,
			verify: call.verify,
			staged: [],
			used: false,
			take: (signal) => {
				reader ??= new NativeClient(owner, native, (_host, bounds) => runtime.connect({
					...bounds,
					recentActivityWindowMs: "off",
					inputGap
				}));
				return reader.request("takeWindowActivity", { readKey }, signal);
			}
		};
		owners.set(call.agent, entry);
		const close = () => {
			closed.abort();
			if (owners.get(call.agent) === entry) owners.delete(call.agent);
		};
		const done = (async () => {
			try {
				await channel.done;
			} finally {
				close();
				await reader?.dispose();
			}
		})();
		return {
			stdin: channel.stdin,
			stdout: channel.stdout,
			done,
			close() {
				close();
				channel.close();
			},
			async waitForClose() {
				try {
					await channel.waitForClose();
				} finally {
					await reader?.dispose();
				}
			}
		};
	};
	ctx.on("agent/pre-step", async ({ agent, signal }, next) => {
		const decision = await next();
		const owner = owners.get(agent);
		if (decision.kind === "reject" || !owner?.used || signal.aborted) return decision;
		const connection = AbortSignal.any([owner.signal, lifetime.signal]);
		const active = AbortSignal.any([signal, connection]);
		const cancelled = () => active.aborted;
		try {
			const result = owner.read ? await owner.read.client.request("takeWindowActivity", {}, connection) : await owner.take(connection);
			owner.staged.push(...Rows.parse(result));
		} catch (error) {
			if (!connection.aborted) ctx.logger.warn("Could not collect window activity: %s", error);
		}
		if (cancelled() || !owner.staged.length) return decision;
		const allowed = /* @__PURE__ */ new Set();
		for (const handle of new Set(owner.staged.map((row) => row.appHandle))) try {
			if (owner.read) await owner.read.access.readCached(owner.read.client, handle, active, () => Promise.resolve());
			else await owner.verify(handle, active);
			allowed.add(handle);
		} catch (error) {
			if (cancelled()) break;
			ctx.logger.warn("Could not verify window activity: %s", error);
		}
		if (cancelled()) return decision;
		const rows = owner.staged.splice(0).filter((row) => allowed.has(row.appHandle));
		if (!rows.length) return decision;
		const notice = createUserMessage({
			source: {
				kind: "cua-activity",
				form: "notice",
				summary: "Computer use activity update"
			},
			content: [{
				type: "text",
				text: activityText(rows)
			}]
		});
		return {
			...decision,
			messages: [...decision.messages, notice]
		};
	}, { prepend: true });
	return {
		createChannel,
		windowRead(read) {
			const owner = owners.get(read.agent);
			if (owner) {
				owner.read = read;
				owner.used = true;
			}
			return noop;
		}
	};
}
//#endregion
//#region lib/types/windows-host.js
/** Windows desktop execution from native Windows or a WSL process. */
/**
* Resolve the Host before compiling or launching native code.
* @param facts Process and kernel facts; omitted fields use the current Host.
* @returns Native Windows or WSL; ordinary Linux has no Windows desktop provider.
*/
function windowsHost(facts = {}) {
	if ((facts.platform ?? process.platform) === "win32") return "windows";
	if (isWsl(facts)) return "wsl";
	throw new NativeError("UNSUPPORTED", "Windows Computer Use requires native Windows or WSL; ordinary Linux is unsupported");
}
async function command(spec, argv) {
	spec.signal.throwIfAborted();
	const signal = AbortSignal.any([spec.signal, AbortSignal.timeout(spec.timeoutMs)]);
	const handle = spec.subprocess.spawn({
		argv,
		cwd: process.cwd(),
		signal,
		graceMs: spec.graceMs,
		stdio: {
			stdin: "ignore",
			stdout: { maxBytes: 8192 },
			stderr: { maxBytes: 8192 }
		}
	});
	try {
		const outcome = await handle.done;
		signal.throwIfAborted();
		if (outcome.exitCode !== 0 || outcome.signal !== null) throw new NativeError("WSL_INTEROP", `Windows interoperation failed: ${handle.collected.stderr?.readFrom(0).text ?? outcome.exitCode}`);
		return handle.collected.stdout?.readFrom(0).text.trim() ?? "";
	} finally {
		handle.terminate();
		if (!await handle.waitForExit()) throw new NativeError("NATIVE_CLEANUP", "Windows preparation process did not exit");
	}
}
/**
* Verify that WSL can start Windows programs and resolve the Windows runtime architecture.
* @param spec Managed process policy and Windows PowerShell executable.
* @returns Windows architecture and a WSL-visible cache directory on the Windows filesystem.
*/
async function prepareWsl(spec) {
	const script = "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); @{ architecture = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant(); cache = [IO.Path]::Combine([Environment]::GetFolderPath('LocalApplicationData'), 'DeepSeekHarness', 'cua') } | ConvertTo-Json -Compress";
	try {
		const output = await command(spec, [
			spec.powershellPath,
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			script
		]);
		const result = z.object({
			architecture: z.enum(["x64", "arm64"]),
			cache: z.string().refine((value) => win32.isAbsolute(value))
		}).strict().parse(JSON.parse(output));
		const cacheDirectory = await command(spec, [
			"wslpath",
			"-u",
			result.cache
		]);
		if (!cacheDirectory.startsWith("/")) throw new NativeError("WSL_INTEROP", "wslpath did not return an absolute cache directory");
		return {
			architecture: result.architecture,
			cacheDirectory
		};
	} catch (error) {
		spec.signal.throwIfAborted();
		throw new NativeError("WSL_INTEROP", "WSL cannot prepare Windows Computer Use; check Windows interoperation and windowsPowerShellPath", { cause: error });
	}
}
/**
* Retain the helper on the Windows filesystem so Explorer can launch the shared desktop service.
* @param helperPath Absolute executable path visible to WSL.
* @param cacheDirectory Windows user cache translated to a WSL path.
* @param signal Provider preparation lifetime.
* @returns Content-addressed executable path, without modifying the source payload.
*/
async function retainWslHelper(helperPath, cacheDirectory, signal) {
	const bytes = await readFile(helperPath, { signal });
	const directory = join(cacheDirectory, createHash("sha256").update(bytes).digest("hex"));
	const retained = join(directory, "dsh-cua-windows.exe");
	await mkdir(directory, { recursive: true });
	let existing;
	try {
		existing = await readFile(retained, { signal });
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	signal.throwIfAborted();
	if (existing && !existing.equals(bytes)) throw new NativeError("NATIVE_STARTUP", "The cached Windows helper does not match its executable digest");
	if (!existing) await writeFileAtomic(retained, bytes, { mode: 493 });
	await chmod(retained, 493);
	signal.throwIfAborted();
	return retained;
}
//#endregion
//#region lib/types/index.js
/** Windows C# provider for the shared Computer Use application and window API. */
const CAPABILITIES = {
	platform: "windows",
	methods: [
		"getCapabilities",
		"listApps",
		"findApps",
		"getApp",
		"launchApp",
		"activate",
		"show",
		"listWindows",
		"getState",
		"listActions",
		"getActionSchema",
		"performAction",
		"invoke",
		"mouseMove",
		"toggleMouse",
		"click",
		"setValue",
		"selectText",
		"typeText",
		"paste",
		"pressKey",
		"sendKeyEvent",
		"scroll",
		"drag",
		"screenshot"
	],
	appLevelAccessibility: false,
	systemInput: true,
	keyboard: ["window"],
	browser: false,
	coordinateSpace: "screenshot-pixels"
};
/** Loader identity of the Windows provider. */
const name = "cua-windows";
/** Services required by shared CUA execution and managed native preparation. */
const inject = [
	"computerUse",
	"tools",
	"systemPrompt",
	"subprocess",
	"agents"
];
/** Validate platform configuration before locating and launching the helper. */
const Config = Schema.object({
	...CuaConfigFields,
	inputGap: InputGapConfig,
	timeoutMs: CuaConfigFields.timeoutMs.default(6e4),
	connectTimeoutMs: CuaConfigFields.connectTimeoutMs.default(6e5),
	screenshotTimeoutMs: CuaConfigFields.screenshotTimeoutMs.default(6e4),
	axTimeoutMs: CuaConfigFields.axTimeoutMs.default(6e4),
	pasteReadTimeoutMs: CuaConfigFields.pasteReadTimeoutMs.default(6e4),
	graceMs: CuaConfigFields.graceMs.default(6e4),
	recentActivityWindowMs: Schema.union([Schema.const("off"), Schema.number().step(1).min(1).max(2 ** 31 - 1)]).default(3e4),
	windowsPowerShellPath: Schema.string().min(1).default("powershell.exe"),
	pollIntervalMs: Schema.number().step(1).min(1).max(2 ** 31 - 1).default(25),
	maxDiffNotifications: Schema.number().step(1).min(1).max(2 ** 31 - 1),
	textEventIntervalMs: CuaConfigFields.textEventIntervalMs.default(0),
	maxRequestBytes: CuaConfigFields.maxRequestBytes.max(2 ** 31 - 1),
	maxResponseBytes: CuaConfigFields.maxResponseBytes.max(2 ** 31 - 1),
	maxClipboardBytes: CuaConfigFields.maxClipboardBytes.max(2 ** 31 - 1)
});
/**
* Prepare the Windows payload and install the shared authorized operation pipeline.
* @param ctx - Owning provider context.
* @param config - Validated helper override, operation bounds, and application grants.
* @returns Completion after preparation and reversible registrations.
*/
async function apply(ctx, config) {
	const host = windowsHost();
	if (config.helperPath !== void 0 && !isAbsolute(config.helperPath)) throw new Error("Windows CUA helperPath must be absolute");
	const controller = new AbortController();
	const prepare = async () => {
		const wsl = host === "wsl" ? await prepareWsl({
			subprocess: ctx.subprocess,
			signal: controller.signal,
			timeoutMs: config.timeoutMs,
			graceMs: config.graceMs,
			powershellPath: config.windowsPowerShellPath
		}) : void 0;
		let helperPath = config.helperPath;
		if (helperPath === void 0) {
			const architecture = wsl?.architecture ?? nativeHostArchitecture(process.platform, process.arch);
			helperPath = await prepareNativeExecutable({
				packageRoot: resolve(fileURLToPath(new URL("..", import.meta.url))),
				architecture,
				subprocess: ctx.subprocess,
				timeoutMs: config.buildTimeoutMs,
				graceMs: config.graceMs,
				signal: controller.signal
			});
		}
		return wsl ? retainWslHelper(helperPath, wsl.cacheDirectory, controller.signal) : helperPath;
	};
	const prepared = prepare();
	ctx.effect(() => async () => {
		controller.abort();
		await prepared.catch(() => {});
	}, "cua-windows.native-preparation");
	const helperPath = await prepared;
	controller.signal.throwIfAborted();
	const runtime = new WindowsNativeRuntime(ctx, config.pollIntervalMs, host === "wsl" ? "stdio" : "pipe");
	installCua(ctx, config, {
		helperPath,
		...config.recentActivityWindowMs === "off" ? { createChannel: (_owner, native) => runtime.connect({
			...native,
			inputGap: config.inputGap,
			recentActivityWindowMs: "off",
			maxDiffNotifications: config.maxDiffNotifications
		}) } : watchWindowActivity(ctx, config, runtime),
		getGuidance: (_kind, systemInput) => windowsGuidance(systemInput, config.inputGap, config.recentActivityWindowMs !== "off"),
		capabilities: CAPABILITIES,
		disposeNative: () => runtime.dispose(),
		heldInputState: true,
		permissionParameters: (_method, permission) => ({ permission })
	});
}
//#endregion
export { Config, apply, inject, name };
