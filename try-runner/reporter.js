import { writeFile } from "node:fs/promises";
import { HIDDEN } from "./result.js";
import { settings } from "./settings.js";
/** Writes down how each view went. The command reads it when Playwright is done. */
export default class ResultReporter {
    #suite;
    #errors = [];
    // Playwright's default reporter prints arguments, URLs and source lines on failure.
    // The parent reports the safe cause for every missing picture instead.
    printsToStdio() {
        return true;
    }
    onStdErr(chunk) {
        const line = chunk.toString();
        if (line.startsWith("Blocked analytics: "))
            process.stderr.write(line);
    }
    onBegin(_config, suite) {
        this.#suite = suite;
    }
    onError(error) {
        this.#errors.push(error.message ?? "");
    }
    async onEnd() {
        const result = {
            views: this.#suite?.allTests().map(resultOf) ?? [],
            errors: this.#errors,
        };
        await writeFile(settings().result, JSON.stringify(result, null, 2));
    }
}
function resultOf(test) {
    // A view that worked the second time has a picture like any other.
    const worked = ["expected", "flaky"].includes(test.outcome());
    const hidden = (test.results.at(-1)?.annotations ?? [])
        .filter(({ type }) => type === HIDDEN)
        .map(({ description }) => JSON.parse(description ?? ""));
    return {
        page: test.title,
        size: test.parent.project()?.name ?? "",
        error: worked
            ? null
            : (test.results.at(-1)?.error?.message ?? "It never ran"),
        tries: test.results.length,
        milliseconds: test.results.reduce((sum, one) => sum + one.duration, 0),
        ...(hidden.length && { hidden }),
    };
}
//# sourceMappingURL=reporter.js.map