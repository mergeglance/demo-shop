import { join } from "node:path";
// What the command tells Playwright, which runs in a process of its own. That
// process has nothing to prove itself with, here or at GitHub: tests can't leak
// what they can't see.
const SUITE = "MERGEGLANCE_SUITE";
const BASE_URL = "MERGEGLANCE_BASE_URL";
const OUT = "MERGEGLANCE_OUT";
export const foldersIn = (out) => ({
    pictures: join(out, "pictures"),
    playwright: join(out, "playwright"),
    result: join(out, "run-result.json"),
});
/** What passes from our own environment to the tests: what a browser needs to start. */
const PASSES = /^(PATH|HOME|TMPDIR|LANG|LC_ALL|TZ|FORCE_COLOR|PLAYWRIGHT_BROWSERS_PATH)$/;
export function environment({ suite, baseUrl, out, checkQuiet }, env) {
    return {
        ...Object.fromEntries(Object.entries(env).flatMap(([name, value]) => PASSES.test(name) && value !== undefined ? [[name, value]] : [])),
        [SUITE]: suite,
        [BASE_URL]: baseUrl,
        [OUT]: out,
        ...(checkQuiet ? { MERGEGLANCE_CHECK_QUIET: "1" } : {}),
    };
}
export function settings() {
    const read = (name) => {
        const value = process.env[name];
        if (!value)
            throw new Error(`${name} is empty: use mergeglance-runner run`);
        return value;
    };
    const out = read(OUT);
    return {
        suite: read(SUITE),
        baseUrl: read(BASE_URL),
        out,
        checkQuiet: process.env["MERGEGLANCE_CHECK_QUIET"] === "1",
        ...foldersIn(out),
    };
}
//# sourceMappingURL=settings.js.map