export { causeOf } from "./causes.js";
import { connections, isQuiet, streamRequest, guardRedirects, prepare, previewFile, sourceOf, reply, } from "./browser.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { usesLogin, parseRecording, requestKey, requestLabel, } from "@mergeglance/protocol/suite";
export async function replay(page, folder, key, base, miss, opened) {
    const data = parseRecording(await readFile(join(folder, "recordings", key + ".json")));
    const preview = new URL(base).origin;
    const context = page.context();
    if (data.indexedDB) {
        // Wait for Chromium to finish restoring the databases on the preview
        // origin before view() can navigate or the app can run a script.
        const state = {
            cookies: [],
            origins: [
                { origin: preview, localStorage: [], indexedDB: data.indexedDB },
            ],
        };
        await context.setStorageState(state);
        if (data.indexedDB.some((db) => db.name === "firebaseLocalStorageDb")) {
            // Firebase includes the public API key in its primary key. Only the
            // preview knows the real one. Read the corresponding cleaned row.
            await context.addInitScript((site) => {
                if (location.origin !== site)
                    return;
                // Refresh writes the user back and sign-out deletes it. All three
                // operations must address the same row, including after a reload.
                const store = IDBObjectStore.prototype;
                const authKey = (key) => key.replace(/^firebase:authUser:[^:]+:/, "firebase:authUser:recorded-only:");
                for (const method of ["get", "put", "delete"]) {
                    const original = Object.getOwnPropertyDescriptor(store, method);
                    if (!original)
                        throw Error("IndexedDB is unavailable");
                    Object.defineProperty(store, method, {
                        ...original,
                        value: function (...args) {
                            if (this.transaction.db.name === "firebaseLocalStorageDb" &&
                                this.name === "firebaseLocalStorage") {
                                const entry = args[0];
                                if (method !== "put" && typeof entry === "string")
                                    args[0] = authKey(entry);
                                if (method === "put" &&
                                    entry &&
                                    typeof entry === "object" &&
                                    "fbase_key" in entry &&
                                    typeof entry.fbase_key === "string")
                                    args[0] = { ...entry, fbase_key: authKey(entry.fbase_key) };
                            }
                            return Reflect.apply(original.value, this, args);
                        },
                    });
                }
            }, preview);
        }
    }
    await prepare(page, preview, data.at, data.session, data.storage);
    await context.addCookies(data.cookies.map((cookie) => ({ ...cookie, url: preview })));
    const answers = new Map(data.answers.map((r) => [r.key, r]));
    const unknown = (method, address) => {
        const why = "We have no recorded answer for " + requestLabel(method, address);
        console.warn(why);
        miss(why);
    };
    await guardRedirects(page, preview, data, miss);
    await connections(context, (kind, url) => {
        if (isQuiet(url, preview, data.quiet)) {
            opened?.();
            return true;
        }
        if (sourceOf(url, "GET", preview, data) !== "analytics")
            unknown(kind, url.href);
        return false;
    }, miss);
    await context.route("**/*", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const method = req.method();
        const source = sourceOf(url, method, preview, data);
        const answer = answers.get(requestKey(method, url.href, req.postDataBuffer() ?? "", data.ignoreQuery, preview));
        const stream = streamRequest(req, url);
        if (stream && method === "GET" && isQuiet(url, preview, data.quiet)) {
            opened?.();
            return;
        }
        // An older recording can hold the answer of a stream that ended.
        if (stream && source !== "analytics" && !answer) {
            unknown(stream, url.href);
            return route.abort();
        }
        if (source === "preview") {
            if (await previewFile(route, preview, data, miss))
                return;
            miss("The preview couldn’t load " + requestLabel(method, url.href));
            return route.abort();
        }
        if (source === "analytics") {
            console.warn("Blocked analytics: " + requestLabel(method, url.href));
            return route.abort();
        }
        if (!answer) {
            unknown(method, url.href);
            return route.abort();
        }
        await reply(route, preview, answer);
    });
    return usesLogin(data);
}
//# sourceMappingURL=replay.js.map