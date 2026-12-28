import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { z } from "zod";
const named = z.object({ version: z.string() });
const browsers = z.object({
    browsers: z.array(z.object({ name: z.string(), browserVersion: z.string().optional() })),
});
/** What decides how a picture looks. Two runs are comparable when these are the same. */
export function versions() {
    const require = createRequire(import.meta.url);
    const read = (path) => JSON.parse(readFileSync(path, "utf8"));
    const of = (name) => named.parse(read(require.resolve(`${name}/package.json`))).version;
    const playwright = createRequire(require.resolve("@playwright/test"));
    const core = dirname(createRequire(playwright.resolve("playwright/package.json")).resolve("playwright-core/package.json"));
    return {
        runner: named.parse(read(join(import.meta.dirname, "../package.json")))
            .version,
        node: process.versions.node,
        playwright: of("@playwright/test"),
        chromium: browsers
            .parse(read(join(core, "browsers.json")))
            .browsers.find(({ name }) => name === "chromium-headless-shell")
            ?.browserVersion ?? "",
        "@argos-ci/playwright": of("@argos-ci/playwright"),
    };
}
//# sourceMappingURL=versions.js.map