/**
 * File-reference discovery seam shared by host-backed user interfaces.
 *
 * @module @deepseek-ai/dsh-file-reference
 */
var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
export { activeAtToken, formatFileMention } from "./grammar.js";
/** Model guidance for path-only references selected by a user interface. */
export const FILE_REFERENCE_PROMPT = '以 @ 为前缀的标记（token）表示用户显式引用的路径。相对路径从工作区根目录解析；绝对路径指向主机上的文件或目录。结尾带斜杠表示目录：当目录内容重要时，请列出它。其他任何内容都是文件：需要内容时请使用 read 工具，在读取之前不要声称已经检查过它。@"..." 用于引用包含空格的路径。';
/**
 * Host capability for cancellable file-reference discovery. The seam owns the
 * `fileReferences` Remote namespace, so every provider exports it.
 */
let FileReferenceService = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _remoteList_decorators;
    return class FileReferenceService extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _remoteList_decorators = [Remote('list')];
            __esDecorate(this, null, _remoteList_decorators, { kind: "method", name: "remoteList", static: false, private: false, access: { has: obj => "remoteList" in obj, get: obj => obj.remoteList }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        constructor(ctx) {
            super(ctx, 'fileReferences');
            __runInitializers(this, _instanceExtraInitializers);
        }
        /**
         * Remote face of {@link FileReferenceService.list}, exported as `fileReferences/list`.
         * @param agent - target agent resolved from the Session identity on the wire.
         * @param query - path text following `@` or `@"`.
         * @param signal - caller cancellation.
         * @returns deterministic path-only candidates from the active provider.
         */
        remoteList(agent, query, signal) {
            return this.list(agent, query, signal);
        }
    };
})();
export { FileReferenceService };
export default FileReferenceService;
//# sourceMappingURL=index.js.map