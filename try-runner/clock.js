// Installed before the app in each recorded frame. The wall time of a read
// must not depend on how long the browser took to load or parse its answer.
export function recordedClock(recorded) {
    const at = Math.ceil(recorded / 1000) * 1000;
    let now = at;
    globalThis.Date = new Proxy(Date, {
        apply: (Original) => new Original(now).toString(),
        construct: (Original, args, target) => Reflect.construct(Original, args.length ? args : [now], target),
    });
    Date.now = () => now;
    Object.defineProperty(Date.prototype, "constructor", { value: Date });
    // Intl uses its own clock when the caller leaves out the date.
    const prototype = Intl.DateTimeFormat.prototype;
    const format = Object.getOwnPropertyDescriptor(prototype, "format");
    const bound = new WeakMap();
    if (format?.get)
        Object.defineProperty(prototype, "format", {
            configurable: true,
            get() {
                let cached = bound.get(this);
                if (!cached) {
                    const native = format.get?.call(this);
                    cached = (value = now) => native(value);
                    bound.set(this, cached);
                }
                return cached;
            },
        });
    const parts = Object.getOwnPropertyDescriptor(prototype, "formatToParts")
        ?.value;
    prototype.formatToParts = function (value = now) {
        return parts.call(this, value);
    };
    // Real timers, cancellation and animation frames keep running. A debounce
    // or an awaited short sleep sees its own deadline. Reset after the direct
    // promise continuation, before a later timer or network task can run.
    globalThis.setTimeout = new Proxy(setTimeout, {
        apply(wait, receiver, args) {
            const [callback, delay = 0, ...rest] = args;
            if (typeof callback !== "function")
                return Reflect.apply(wait, receiver, args);
            const ms = Math.max(0, Math.trunc(Number(delay)) || 0);
            if (ms >= 1000)
                return Reflect.apply(wait, receiver, args);
            const due = now + ms;
            const call = function (...values) {
                now = due;
                try {
                    Reflect.apply(callback, this, values);
                }
                finally {
                    // A helper around the wait resumes a few microtasks later. Leave room
                    // for several, all before the next timer or network task.
                    let hops = 50;
                    const reset = () => {
                        if (hops--)
                            queueMicrotask(reset);
                        else
                            now = at;
                    };
                    reset();
                }
            };
            return Reflect.apply(wait, receiver, [call, ms, ...rest]);
        },
    });
    // A worker's first line can read the time before Playwright reports it.
    if (typeof document === "undefined")
        return;
    const address = (script) => URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
    // An app can give up the address of its own worker as soon as the worker
    // exists. Ours asks for it a moment later.
    const needed = new Set();
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
        if (!needed.has(url))
            revoke(url);
    };
    globalThis.Worker = new Proxy(Worker, {
        construct(Original, args, target) {
            const [source, options] = args;
            const url = new URL(source, document.baseURI);
            // Unlike location.origin, this is right in a frame without an address.
            if (url.origin !== globalThis.origin && url.protocol !== "data:")
                return Reflect.construct(Original, args, target);
            if (url.protocol === "blob:")
                needed.add(url.href);
            const file = JSON.stringify(url.href);
            const streams = window.__mgWorkerStreams;
            const install = streams ? `(${streams.script})(${file});` : "";
            const setup = `(${recordedClock.toString()})(${at});${install}`;
            // Both are imports, so the app's file has run before the first message
            // arrives. The worker would drop one that came while we awaited it.
            const entry = address(options?.type === "module"
                ? `import ${JSON.stringify(address(setup))};import ${file};`
                : `${setup}importScripts(${file})`);
            try {
                const worker = Reflect.construct(Original, [entry, options], target);
                streams?.attach(worker);
                return worker;
            }
            finally {
                revoke(entry);
            }
        },
    });
}
//# sourceMappingURL=clock.js.map