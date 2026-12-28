export function isQuiet(url, site, prefixes = []) {
    const base = url.protocol.startsWith("ws")
        ? site.replace(/^http/, "ws")
        : site;
    return prefixes.some((prefix) => {
        const allowed = new URL(prefix, base);
        // A reviewed /events says nothing about /events-orders.
        return (allowed.origin === url.origin &&
            (url.pathname + "/").startsWith(allowed.pathname.replace(/\/?$/, "/")));
    });
}
export function streamRequest(req, url) {
    if (req.resourceType() === "eventsource" ||
        // urql also accepts this type alongside ordinary JSON on a query.
        /^text\/event-stream(?:;[^,]*)?$/i.test(req.headers()["accept"] ?? ""))
        return "EventSource";
    if (url.searchParams.get("transport") === "polling" &&
        url.searchParams.has("EIO"))
        return "Socket.IO";
}
// A fulfilled HTTP route ends immediately. EventSource would then reconnect,
// so give it an open local connection with no messages until the app closes it.
export async function connections(context, allow, fail) {
    await context.routeWebSocket("**/*", async (socket) => {
        // Playwright only connects upstream if we explicitly ask it to.
        if (!allow("WebSocket", new URL(socket.url())))
            await socket.close();
    });
    await context.exposeFunction("__mgStream", (kind, address) => {
        if (kind === "unsupported") {
            // The page calls this too. Never repeat its words in a cause.
            const name = ["WebSocketStream", "WebTransport", "WebRTC"].find((known) => known === address);
            fail(name
                ? `We can’t isolate ${name}. Turn it off in the test build.`
                : "We can’t isolate a shared or nested worker. Use a dedicated worker in the test build.");
            return false;
        }
        return allow(kind === "WebSocket" ? kind : "EventSource", new URL(address));
    });
    await context.addInitScript(installStreams);
}
function installStreams(workerBase) {
    const open = (kind, url) => {
        if (!workerBase)
            return globalThis.__mgStream(kind, url);
        // Playwright routes sockets in frames only. Ask the owning page over
        // a private reply port before signalling open to a dedicated worker.
        return new Promise((resolve) => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = (event) => {
                resolve(event.data === true);
                port1.close();
            };
            globalThis.postMessage({ mgStream: true, kind, url }, { transfer: [port2] });
        });
    };
    // Playwright routes requests and sockets, none of these. Stop before one can
    // connect past the recording. The rest of each stays, because a library may
    // only look at it when it loads.
    const unsupported = {
        ...(workerBase && { Worker: "worker" }),
        SharedWorker: "worker",
        WebSocketStream: "WebSocketStream",
        WebTransport: "WebTransport",
        RTCPeerConnection: "WebRTC",
        webkitRTCPeerConnection: "WebRTC",
    };
    for (const [name, called] of Object.entries(unsupported)) {
        if (!(name in globalThis))
            continue;
        Object.defineProperty(globalThis, name, {
            value: new Proxy(Reflect.get(globalThis, name), {
                construct() {
                    void open("unsupported", called);
                    throw new DOMException("Unsupported " + called, "NotSupportedError");
                },
            }),
        });
    }
    function stream(kind) {
        const socket = kind === "WebSocket";
        const closed = socket ? 3 : 2;
        return class Stream extends EventTarget {
            static CONNECTING = 0;
            static OPEN = 1;
            static CLOSED = closed;
            CONNECTING = 0;
            OPEN = 1;
            CLOSED = closed;
            url;
            withCredentials;
            readyState = 0;
            onopen = null;
            onerror = null;
            onmessage = null;
            constructor(address, options) {
                super();
                const url = new URL(address, workerBase || document.baseURI);
                if (socket)
                    url.protocol = url.protocol.replace(/^http/, "ws");
                this.url = url.href;
                this.withCredentials = !!options?.withCredentials;
                void open(kind, this.url).then((ok) => {
                    if (this.readyState !== 0)
                        return;
                    this.readyState = ok ? 1 : closed;
                    const event = new Event(ok ? "open" : "error");
                    this.dispatchEvent(event);
                    if (ok)
                        this.onopen?.(event);
                    else
                        this.onerror?.(event);
                });
            }
            close() {
                this.readyState = closed;
            }
        };
    }
    Object.defineProperty(globalThis, "EventSource", {
        configurable: true,
        writable: true,
        value: stream("EventSource"),
    });
    if (workerBase) {
        // The worker starts from a blob of ours, which has no folder. Look for its
        // files beside the one the app named.
        const full = (value) => typeof value === "string" && URL.canParse(value, workerBase)
            ? new URL(value, workerBase).href
            : value;
        const relative = (owner, name, place) => {
            const addresses = (args) => args.map((arg, i) => ((place ?? i) === i ? full(arg) : arg));
            Object.defineProperty(owner, name, {
                value: new Proxy(Reflect.get(owner, name), {
                    apply: (native, self, args) => Reflect.apply(native, self, addresses(args)),
                    construct: (native, args, target) => Reflect.construct(native, addresses(args), target),
                }),
            });
        };
        relative(globalThis, "fetch", 0);
        relative(globalThis, "Request", 0);
        relative(globalThis, "importScripts");
        relative(XMLHttpRequest.prototype, "open", 1);
        Object.defineProperty(globalThis, "location", {
            value: new URL(workerBase),
        });
        class Socket extends stream("WebSocket") {
            send() {
                if (this.readyState === 0)
                    throw new DOMException("Connecting", "InvalidStateError");
            }
        }
        Object.defineProperty(globalThis, "WebSocket", { value: Socket });
        return;
    }
    Object.defineProperty(window, "__mgWorkerStreams", {
        value: {
            script: installStreams.toString(),
            attach(worker) {
                worker.addEventListener("message", (event) => {
                    const port = event.ports[0];
                    if (!port || event.data?.mgStream !== true)
                        return;
                    event.stopImmediatePropagation();
                    void open(event.data.kind, event.data.url).then((allowed) => {
                        port.postMessage(allowed);
                    });
                });
            },
        },
    });
}
//# sourceMappingURL=connections.js.map