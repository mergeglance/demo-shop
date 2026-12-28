import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { cloudflareWall, previewSignIn, } from "@mergeglance/protocol";
import { z } from "zod";
// What GitHub Actions knows: which commit is looked at, and where its preview is.
const repo = z.object({ id: z.number() });
const event = z.object({
    pull_request: z
        .object({
        number: z.number(),
        head: z.object({
            sha: z.string(),
            ref: z.string(),
            // Empty when the fork was deleted.
            repo: repo.nullish(),
        }),
        base: z.object({ repo }).optional(),
    })
        .optional(),
});
async function pullOf(env) {
    const path = env["GITHUB_EVENT_PATH"];
    return path
        ? event.parse(JSON.parse(await readFile(path, "utf8"))).pull_request
        : undefined;
}
/** GitHub gives such a run no secret and signs no token for it. */
export async function isFromFork(env) {
    const pull = await pullOf(env);
    return !!pull?.base && pull.head.repo?.id !== pull.base.repo.id;
}
/** `commit`: a commit of the main branch that needs its pictures again. */
export async function underTest(env, commit) {
    const pull = await pullOf(env);
    const about = {
        runId: env["GITHUB_RUN_ID"] ?? null,
        attempt: Number(env["GITHUB_RUN_ATTEMPT"] ?? 0) || null,
    };
    if (pull && !commit)
        return {
            ...about,
            // GITHUB_SHA is a merge that GitHub made for the test. Nobody pushed it.
            commit: pull.head.sha,
            branch: pull.head.ref,
            pullRequest: pull.number,
        };
    const on = commit ?? env["GITHUB_SHA"];
    const branch = env["GITHUB_REF_NAME"];
    if (!on || !branch)
        throw new Error("Use --commit, and set GITHUB_REF_NAME, outside of GitHub");
    return { ...about, commit: on, branch, pullRequest: null };
}
const REAL = {
    fetch: (...of) => fetch(...of),
    sleep,
    now: Date.now,
};
const checkRuns = z.object({
    check_runs: z.array(z.object({
        status: z.string(),
        conclusion: z.string().nullable(),
        output: z.object({ summary: z.string().nullable() }),
        app: z.object({ slug: z.string().optional() }).nullable(),
    })),
});
const CLOUDFLARE = "cloudflare-workers-and-pages";
const LOOK_EVERY = 5_000;
const WAIT_MINUTES = 15;
const OPEN_SECONDS = 60;
/** Waits until Cloudflare Pages has built this commit, and says where it is. */
export async function findPreview({ repository, commit, token, }, tools = REAL) {
    const { now } = tools;
    const until = now() + WAIT_MINUTES * 60_000;
    const address = `https://api.github.com/repos/${repository}/commits/${commit}/check-runs?per_page=100`;
    for (; now() < until; await tools.sleep(LOOK_EVERY)) {
        const response = await tools
            .fetch(address, {
            headers: {
                accept: "application/vnd.github+json",
                authorization: `Bearer ${token}`,
                "x-github-api-version": "2022-11-28",
            },
            signal: AbortSignal.timeout(20_000),
        })
            .catch(() => null);
        // GitHub has bad minutes. A token that may not read checks stays wrong.
        if (response && [401, 403, 404].includes(response.status))
            return { cantLook: "GitHub didn’t let us look for the preview" };
        if (!response?.ok)
            continue;
        const { check_runs } = checkRuns.parse(await response.json());
        const check = check_runs.find(({ app }) => app?.slug === CLOUDFLARE);
        if (check?.status !== "completed")
            continue;
        if (check.conclusion !== "success")
            return { cantLook: "Cloudflare couldn’t build the preview" };
        const url = /https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev/.exec(check.output.summary ?? "")?.[0];
        return url ? { url } : { cantLook: "Cloudflare didn’t say where it is" };
    }
    return {
        cantLook: `There was no preview after ${WAIT_MINUTES} minutes`,
    };
}
/** A new preview takes a few seconds to appear everywhere. */
export async function opens(url, { fetch, sleep, now } = REAL, recorded = false) {
    const until = now() + OPEN_SECONDS * 1000;
    for (; now() < until; await sleep(LOOK_EVERY)) {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(20_000),
        }).catch(() => null);
        const where = new URL(response?.url || url);
        if (where.hostname.endsWith(".cloudflareaccess.com"))
            return { cantLook: cloudflareWall };
        // A sign-in wall on this preview still proves that the deployment is up.
        if (recorded &&
            where.origin === new URL(url).origin &&
            (response?.status === 401 ||
                (response?.ok &&
                    where.pathname !== new URL(url).pathname &&
                    /\/(?:sign-?in|login)\/?$/i.test(where.pathname))))
            return { url };
        if (response?.status === 401 ||
            (where.pathname !== new URL(url).pathname &&
                /\/(?:sign-?in|login)\/?$/i.test(where.pathname)))
            return { cantLook: previewSignIn };
        if (response?.ok)
            return { url };
    }
    return { cantLook: "The preview didn’t open" };
}
//# sourceMappingURL=github.js.map