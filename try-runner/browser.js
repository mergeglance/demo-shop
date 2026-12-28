import { cloudflareWall } from "@mergeglance/protocol";
import { requestLabel } from "@mergeglance/protocol/suite";
import { recordedClock } from "./clock.js";
export { connections, isQuiet, streamRequest } from "./connections.js";
export { imagesInPicture, wholePage } from "./whole.js";
export const sizes = {
    desktop: { viewport: { width: 1280, height: 900 } },
    phone: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
    },
};
export const contextOptions = {
    deviceScaleFactor: 1,
    locale: "en-US",
    timezoneId: "UTC",
    colorScheme: "light",
    serviceWorkers: "block",
};
export const args = ["--disable-lcd-text", "--font-render-hinting=none"];
// Repainting part of a rounded edge can shift a colour by one shade.
export const recordedArgs = [...args, "--disable-partial-raster"];
export function sourceOf(url, method, site, rules) {
    const path = url.origin + url.pathname;
    if (rules.analytics.some((value) => value === url.origin || value === path))
        return "analytics";
    if (rules.api.some((prefix) => {
        const api = new URL(prefix, site);
        return url.origin === api.origin && url.pathname.startsWith(api.pathname);
    }))
        return "api";
    return url.origin === site && method === "GET" ? "preview" : "external";
}
// Playwright routes only the first hop. Keep Chromium from following later
// redirects to an API or another host without asking us again.
export async function guardRedirects(page, site, rules, miss) {
    const session = await page.context().newCDPSession(page);
    await session.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    session.on("Fetch.requestPaused", (event) => {
        const { requestId, request, redirectedRequestId } = event;
        const handle = async () => {
            if (!redirectedRequestId)
                return session.send("Fetch.continueRequest", { requestId });
            const url = new URL(request.url);
            if (sourceOf(url, request.method, site, rules) === "preview") {
                const response = await getFile(url.href, site, rules, () => page.request.get(url.href, {
                    headers: request.headers,
                    maxRedirects: 0,
                    timeout: 8000,
                }), event.resourceType === "Document" ? miss : undefined);
                if (response) {
                    try {
                        await session.send("Fetch.fulfillRequest", {
                            requestId,
                            responseCode: response.status(),
                            responseHeaders: response
                                .headersArray()
                                .filter((h) => !/^(content-encoding|content-length|transfer-encoding)$/i.test(h.name)),
                            body: (await response.body()).toString("base64"),
                        });
                    }
                    finally {
                        await response.dispose();
                    }
                    return;
                }
            }
            miss("The preview couldn’t load " +
                requestLabel(request.method, request.url));
            await session.send("Fetch.failRequest", {
                requestId,
                errorReason: "BlockedByClient",
            });
        };
        void handle().catch(() => {
            if (!page.isClosed())
                miss("The preview couldn’t load a redirect");
        });
    });
}
// Only fetch a file again. Never retry an action, a missed request or a picture.
async function getFile(url, site, rules, get, miss) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const response = await get().catch(() => null);
        if (!response || response.status() >= 500) {
            await response?.dispose();
            continue;
        }
        const location = response.headers()["location"];
        if (response.status() >= 300 &&
            response.status() < 400 &&
            (!location ||
                sourceOf(new URL(location, url), "GET", site, rules) !== "preview")) {
            if (location &&
                new URL(location, url).hostname.endsWith(".cloudflareaccess.com"))
                miss?.(cloudflareWall);
            await response.dispose();
            return null;
        }
        return response;
    }
    return null;
}
export async function previewFile(route, site, rules, miss) {
    const response = await getFile(route.request().url(), site, rules, () => route.fetch({ maxRedirects: 0, timeout: 8000 }), route.request().isNavigationRequest() ? miss : undefined);
    if (!response)
        return false;
    try {
        await route.fulfill({ response });
        return true;
    }
    finally {
        await response.dispose();
    }
}
export async function prepare(page, site, at, session, storage = []) {
    await page.context().addInitScript(recordedClock, at);
    // This runs only inside a recorded test. Login always uses an ordinary browser.
    await page.context().addInitScript(({ site, session, storage }) => {
        if (location.origin !== site)
            return;
        for (const pair of session)
            sessionStorage.setItem(pair.name, pair.value);
        for (const pair of storage)
            localStorage.setItem(pair.name, pair.value);
        let seed = 123456;
        const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
        Math.random = () => next() / 4294967296;
        crypto.getRandomValues = (array) => {
            if (!array || array.byteLength > 65536)
                throw new RangeError("Invalid random buffer");
            const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
            for (let i = 0; i < bytes.length; i++)
                bytes[i] = next() >>> 24;
            return array;
        };
        crypto.randomUUID = () => {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            bytes[6] = ((bytes[6] ?? 0) & 15) | 64;
            bytes[8] = ((bytes[8] ?? 0) & 63) | 128;
            const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        };
    }, { site, session, storage });
}
export async function reply(route, origin, { body, status, headers: saved = {} }) {
    const headers = {
        ...saved,
        "access-control-expose-headers": Object.keys(saved).join(", "),
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
    };
    if ("json" in body)
        return route.fulfill({
            status,
            headers,
            contentType: "application/json",
            body: JSON.stringify(body.json),
        });
    if ("text" in body)
        return route.fulfill({
            status,
            headers,
            contentType: body.type,
            body: body.text,
        });
    const png = "png" in body;
    return route.fulfill({
        status,
        headers,
        contentType: png ? "image/png" : body.type,
        body: Buffer.from(png ? body.png : body.base64, "base64"),
    });
}
//# sourceMappingURL=browser.js.map