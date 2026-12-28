import { spawn } from "node:child_process";
import { appendFile, glob, mkdir, mkdtemp, readFile, rm, symlink, writeFile, } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readSuite, unpackSuite, } from "@mergeglance/protocol/suite";
import { findPreview, isFromFork, opens, underTest, } from "./github.js";
import { OUR_FAULT, pictureOf, summarise } from "./result.js";
import { Server, ServerSaid } from "./server.js";
import { environment, foldersIn } from "./settings.js";
const say = (text) => {
    console.log(text);
};
const newFolder = () => mkdtemp(join(tmpdir(), "mergeglance-"));
/** On a laptop: nothing is sent. Says whether every picture was taken. */
export async function runHere({ suiteDir, baseUrl, view, out, retries }, env) {
    if (!suiteDir || !baseUrl)
        throw new Error("--no-upload needs --suite-dir and --base-url");
    const folder = out ? resolve(out) : await newFolder();
    const suite = await readSuite(suiteDir);
    const pages = suite.pages.filter(({ key }) => !view || key === view);
    if (!pages.length)
        throw new Error(`${view ?? ""} isn’t in suite.json`);
    const { taken, report } = await takePictures({ pages }, {
        suite: resolve(suiteDir),
        baseUrl,
        out: folder,
        checkQuiet: env["MERGEGLANCE_CHECK_QUIET"] === "1",
    }, env, view, retries);
    say(linesOf(taken, report).join("\n"));
    say(`The pictures are in ${foldersIn(folder).pictures}`);
    return !report.missed && !report.cantLook;
}
/** In the customer's CI. Whatever happens to it, MergeGlance hears of it. */
export async function runInCi(options, env) {
    // The key is from before 0.3.0. A workflow file can still have it.
    const proof = env["MERGEGLANCE_TOKEN"] || env["MERGEGLANCE_KEY"];
    if (!proof) {
        say((await isFromFork(env))
            ? "::notice::This pull request comes from a fork. GitHub signs nothing for those, so MergeGlance didn’t look"
            : "::warning::GitHub didn’t sign for this run, so MergeGlance didn’t look. Check that the workflow has the permission “id-token: write”, then run it again");
        return;
    }
    const server = new Server(proof, env["MERGEGLANCE_API"] || undefined);
    const run = await underTest(env, options.commit);
    try {
        await runFor(server, run, options, env);
    }
    catch (error) {
        if (!(error instanceof ServerSaid))
            throw error;
        // The push after this one has a run of its own. It can come at any time.
        const isOver = error.code === "newer_push";
        say(isOver ? error.message : `::warning::${error.message}`);
    }
}
async function runFor(server, run, options, env) {
    const started = await server.start(run);
    let stopping = false;
    const stop = () => {
        if (stopping)
            return;
        stopping = true;
        void server
            .cancel(started.uploadId)
            .catch(() => {
            say("MergeGlance didn’t hear the cancellation");
        })
            .finally(() => process.exit(130));
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
        await takeAndSend(server, run, started, options, env);
    }
    finally {
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
    }
}
async function takeAndSend(server, run, started, options, env) {
    const start = performance.now();
    say(`This is build ${started.build}: ${started.page}`);
    const out = await newFolder();
    const { taken, report } = await look(server, run, started, options, out, env)
        // They must not wait for a build that nobody works on any more.
        .catch((error) => {
        if (error instanceof ServerSaid)
            throw error;
        console.error(error);
        return { taken: [], report: { cantLook: OUR_FAULT } };
    });
    await server.send(run, await onlyThese(taken, out), report);
    const lines = linesOf(taken, report);
    say(lines.join("\n"));
    const summary = env["GITHUB_STEP_SUMMARY"];
    if (summary)
        await appendFile(summary, [
            "### MergeGlance",
            ...lines,
            `Time spent checking and reporting: ${((performance.now() - start) / 1000).toFixed(1)} s`,
            `[Look at build ${started.build}](${started.page})`,
            "",
        ].join("\n\n"));
}
async function look(server, run, started, options, out, env) {
    const folder = options.suiteDir
        ? resolve(options.suiteDir)
        : await fetchSuite(server, started.suite, join(out, "suite"));
    const suite = await readSuite(folder);
    const preview = await previewOf(run, options.baseUrl, env, suite.pages.some((p) => p.recorded));
    if ("cantLook" in preview)
        return { taken: [], report: preview };
    const origin = new URL(preview.url).origin;
    say(`Looking at ${origin}`);
    const result = await takePictures(suite, { suite: folder, baseUrl: preview.url, out }, env);
    result.report.preview = {
        origin,
        source: options.baseUrl ? "workflow" : "cloudflare",
    };
    return result;
}
async function fetchSuite(server, suite, folder) {
    await unpackSuite({ version: suite.version, content: await server.suite(suite) }, folder);
    await writeFile(join(folder, "package.json"), `{"type":"module"}`);
    // The tests import this package by its name, from wherever they are.
    const scope = join(folder, "node_modules", "@mergeglance");
    await mkdir(scope, { recursive: true });
    await symlink(resolve(import.meta.dirname, ".."), join(scope, "runner"));
    return folder;
}
async function previewOf({ commit }, baseUrl, env, recorded) {
    if (baseUrl)
        return opens(baseUrl, undefined, recorded);
    const repository = env["GITHUB_REPOSITORY"];
    const token = env["GITHUB_TOKEN"];
    if (!repository || !token)
        throw new Error("The workflow has to pass GITHUB_TOKEN");
    say("Waiting for the preview");
    const preview = await findPreview({ repository, commit, token });
    return "url" in preview ? opens(preview.url, undefined, recorded) : preview;
}
async function takePictures(suite, settings, env, only, retries = true) {
    const playwright = createRequire(import.meta.url).resolve("@playwright/test/cli");
    const config = join(import.meta.dirname, "playwright.config.js");
    const { result } = foldersIn(settings.out);
    // What's left of the last run would look like this one's.
    await rm(result, { force: true });
    await new Promise((done, fail) => {
        spawn(process.execPath, [
            playwright,
            "test",
            `--config=${config}`,
            ...(!retries ? ["--retries=0"] : []),
            ...(only ? [`--grep=(^|\\s)${only}$`] : []),
        ], { stdio: "inherit", env: environment(settings, env) })
            .once("error", fail)
            // A view that failed is in the result. It isn't a failure of the run.
            .once("exit", () => {
            done();
        });
    });
    const text = await readFile(result, "utf8").catch(() => null);
    if (!text)
        return { taken: [], report: { cantLook: OUR_FAULT } };
    return summarise(suite, JSON.parse(text));
}
/** A view can fail after its picture was taken. That one isn't to be trusted. */
async function onlyThese(taken, out) {
    const { pictures } = foldersIn(out);
    await mkdir(pictures, { recursive: true });
    for await (const path of glob("**/*.png", { cwd: pictures }))
        if (!taken.includes(path))
            await rm(join(pictures, path));
    return pictures;
}
export function linesOf(taken, report) {
    if (report.cantLook)
        return [`${report.cantLook}, so we couldn’t look.`];
    const missed = report.missed ?? [];
    const all = taken.length + missed.length;
    return [
        missed.length
            ? `${taken.length} of ${all} pictures taken.`
            : `${all} pictures taken.`,
        ...(missed.length
            ? [missed.map((one) => `- ${pictureOf(one)}: ${one.cause}`).join("\n")]
            : []),
    ];
}
//# sourceMappingURL=run.js.map