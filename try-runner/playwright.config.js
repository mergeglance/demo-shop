import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import { args, recordedArgs, sizes, contextOptions } from "./browser.js";
import { readSuite } from "@mergeglance/protocol/suite";
import { settings } from "./settings.js";
// Every line here decides how a picture looks. A change to one of them makes
// every page of every customer look changed: docs/dependencies.md.
const { suite, baseUrl, playwright } = settings();
const recorded = (await readSuite(suite)).pages
    .filter((page) => page.recorded)
    .map((p) => p.key);
const replay = new RegExp(`(?:^|\\s)(?:${recorded.join("|")})$`);
export default defineConfig({
    testDir: join(suite, "views"),
    testMatch: "**/*.view.ts",
    outputDir: playwright,
    reporter: [[join(import.meta.dirname, "reporter.js")]],
    fullyParallel: true,
    // The number of processors differs between machines, and so would the timing.
    workers: 2,
    retries: 2,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    use: {
        baseURL: baseUrl,
        browserName: "chromium",
        ...contextOptions,
        contextOptions: { reducedMotion: "reduce" },
        actionTimeout: 10_000,
        navigationTimeout: 30_000,
        // They would hold what the customer's app shows and sends.
        trace: "off",
        video: "off",
        screenshot: "off",
        launchOptions: { args },
    },
    // Live views keep their original rendering and retries even in a mixed suite.
    projects: Object.entries(sizes).flatMap(([name, use]) => recorded.length
        ? [
            { name, use, grepInvert: replay },
            {
                name,
                grep: replay,
                retries: 0,
                use: {
                    ...use,
                    launchOptions: { args: recordedArgs },
                },
            },
        ]
        : [{ name, use }]),
});
//# sourceMappingURL=playwright.config.js.map