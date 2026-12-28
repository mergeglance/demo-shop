// An app that scrolls inside a frame of its own ends at the edge of the window,
// and so would its picture. So the window becomes as high as the app needs. The
// recorder and the runner both do it here, last before the picture: a list that
// loads as it grows asks for more, and those answers have to be recorded too.
/** Chrome drew twice as much without a fault. The comparison has to hold it as well. */
const HIGHEST = 20_000;
/** So often it may grow. A list without an end loads more each time. */
const TIMES = 5;
/** Enough to see which parts follow the window. */
const STEP = 100;
/** Longer than most scripts wait after a change of the window. */
const QUIET = 500;
const LONGEST = 10_000;
/** Runs in the page, and changes nothing that the app can see. */
function scrolling(first) {
    const store = window;
    const mark = Symbol.for("mergeglance.parts");
    const known = (store[mark] ??= { ids: new WeakMap(), next: 1 });
    const parts = [];
    const hasText = (el) => Array.from(el.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim());
    // A wrapper is often higher than its frame by a header, over empty space. So
    // look for something that ends below the edge and doesn't only hold others.
    const isBelow = (el, edge) => {
        if (el.childElementCount && !hasText(el))
            return false;
        const { width, height, bottom } = el.getBoundingClientRect();
        return width > 1 && height > 1 && bottom > edge + 1;
    };
    const add = (el, content, inside, top = 0) => {
        const box = el.getBoundingClientRect();
        const { clientHeight, clientWidth } = el;
        if (!clientHeight ||
            // A menu that waits beside the window isn't in the picture.
            box.right <= 0 ||
            box.left >= innerWidth ||
            !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
            return;
        const id = known.ids.get(el) ?? known.next++;
        known.ids.set(el, id);
        const names = [...el.classList].slice(0, 2).map((name) => "." + name);
        const over = content - clientHeight;
        const edge = top + clientHeight;
        parts.push({
            id,
            what: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + names.join(""),
            main: clientWidth * Math.min(clientHeight, first) * 2 >= innerWidth * first,
            hidden: over > 1 &&
                (hasText(el) ||
                    !inside.length ||
                    el.scrollTop > 0 ||
                    // From the end, where it's found soon.
                    inside.findLast((one) => isBelow(one, edge)))
                ? over
                : 0,
            content,
            height: box.height,
            items: inside.length,
        });
    };
    const walk = (root) => {
        const host = "host" in root ? root.host : null;
        for (const el of root.querySelectorAll("*")) {
            if (el.shadowRoot)
                walk(el.shadowRoot);
            const inside = "contentDocument" in el
                ? el.contentDocument
                : null;
            if (inside) {
                const { documentElement: html } = inside;
                if (getComputedStyle(html).overflowY !== "hidden")
                    add(el, html.scrollHeight, [...html.querySelectorAll("*")]);
                walk(inside);
                continue;
            }
            if (!/auto|scroll/.test(getComputedStyle(el).overflowY))
                continue;
            // These two scroll the page itself, which is whole in any case.
            const html = el.ownerDocument.documentElement;
            if (el === html ||
                (el === el.ownerDocument.body &&
                    getComputedStyle(html).overflowY === "visible"))
                continue;
            add(el, el.scrollHeight, [...el.querySelectorAll("*"), ...(host?.querySelectorAll("*") ?? [])], el.getBoundingClientRect().top + el.clientTop);
        }
    };
    walk(document);
    return parts;
}
const cut = ({ hidden }) => hidden > 1;
/** How high each window was before we touched it. */
const opened = new WeakMap();
const look = (page) => {
    const first = opened.get(page) ?? page.viewportSize()?.height ?? 0;
    opened.set(page, first);
    return page.evaluate(scrolling, first);
};
/** The styles have followed the window by then, and most scripts. */
const soon = async (page) => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return look(page);
};
/**
 * Makes the window as high as the page needs, and says what still scrolls. A
 * page without a frame stays as it is, and costs one look. `patient`: the page
 * may not have everything yet.
 */
export async function wholePage(page, patient = false) {
    const size = page.viewportSize();
    if (!size)
        return [];
    const open = new Set();
    const begins = (request) => open.add(request);
    const ends = (request) => open.delete(request);
    page.on("request", begins);
    page.on("requestfinished", ends);
    page.on("requestfailed", ends);
    try {
        const parts = patient ? await calm(page, open) : await look(page);
        return parts.some(cut) ? await fit(page, size, parts, open) : [];
    }
    finally {
        page.off("request", begins);
        page.off("requestfinished", ends);
        page.off("requestfailed", ends);
    }
}
/** Waits until nothing changes any more and nothing is on its way. */
async function calm(page, open) {
    const start = Date.now();
    let since = start;
    let last = "";
    for (;;) {
        const parts = await look(page);
        const state = JSON.stringify(parts);
        if (state !== last || open.size)
            since = Date.now();
        last = state;
        if (Date.now() - since >= QUIET) {
            await imagesInPicture(page);
            if (JSON.stringify(await look(page)) === state)
                return parts;
        }
        if (Date.now() - start > LONGEST) {
            // What's still open by now stays open.
            open.clear();
            return parts;
        }
        await page.waitForTimeout(50);
    }
}
async function fit(page, { width, height }, parts, open) {
    let high = height;
    /** How high the window has to be so that a part is whole. Never: Infinity. */
    const needs = new Map();
    /** It would have been whole, but then there was more. */
    const endless = new Set();
    const goal = () => Math.max(height, ...[...needs.values()].filter((n) => n <= HIGHEST));
    const go = async (to, wait) => {
        const from = high;
        const before = new Map(parts.map((part) => [part.id, part]));
        const asked = new Map(needs);
        await page.setViewportSize({ width, height: to });
        high = to;
        const learn = (now) => {
            parts = now;
            for (const part of now) {
                const { id, hidden } = part;
                const was = before.get(id);
                if (cut(part) && (asked.get(id) ?? Infinity) <= to)
                    endless.add(id);
                else
                    endless.delete(id);
                // Something in it can grow with the window. Then it takes more, or it
                // never fits. New rows are another matter: they don't come each time.
                const inside = was && cut(part) && part.items === was.items
                    ? part.content - was.content
                    : 0;
                const share = was
                    ? (part.height - was.height - inside) / (to - from)
                    : 1;
                const need = share < 0.05
                    ? Infinity
                    : cut(part)
                        ? high + hidden / share
                        : was && cut(was) && from + was.hidden / share;
                // No room for all that came. The picture ends where it was whole.
                if (need && !(need > HIGHEST && endless.has(id)))
                    needs.set(id, Math.ceil(need));
            }
        };
        learn(await wait());
        return learn;
    };
    const learn = await go(high + STEP, () => soon(page));
    // A script can also measure the window later. For a small box that isn't
    // worth the wait.
    if (goal() > height ? goal() <= high : parts.some((p) => p.main && cut(p)))
        learn(await calm(page, open));
    for (let time = 0; time < TIMES && goal() !== high; time++)
        await go(goal(), () => goal() > height || open.size ? calm(page, open) : soon(page));
    return parts.filter(cut).map(({ id, what, main, hidden }) => ({
        what,
        pixels: hidden,
        main,
        why: endless.has(id) ? "more" : needs.get(id) === Infinity ? "own" : "long",
    }));
}
/** Why the picture would lack a part of the page itself. Null when it's whole. */
export function causeOfHidden(hidden) {
    const page = hidden.find(({ main, why }) => main && why !== "more");
    if (!page)
        return null;
    return page.why === "long"
        ? "It’s too long for one picture"
        : "Only a part fits in the picture. The rest scrolls inside the page";
}
/** The page got something that scrolls after we had made the window higher. */
export async function cameLate(page, hidden) {
    return (await look(page)).some((part) => part.main && cut(part) && !hidden.some(({ what }) => what === part.what));
}
// Load the whole recorded grid together. Scrolling in batches can miss requests
// during recording and take a minute on replay with slow picture responses.
export async function imagesInPicture(page) {
    await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, async (image) => {
            if (image.loading === "lazy")
                image.loading = "eager";
            // A site can deliberately show a fallback when a photo returns 404.
            await image.decode().catch(() => undefined);
        }));
    });
}
//# sourceMappingURL=whole.js.map