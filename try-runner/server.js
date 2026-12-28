import { setTimeout as sleep } from "node:timers/promises";
import { upload } from "@argos-ci/core";
import { z } from "zod";
// What the runner says to MergeGlance: docs/architecture/upload-protocol.md.
export const ADDRESS = "https://app.mergeglance.com/api/v2";
/** Of a pass and of an upload key. The Argos client refuses every other length. */
const LENGTH = 40;
export class ServerSaid extends Error {
    status;
    code;
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
const started = z.object({
    uploadId: z.number().int().positive(),
    build: z.number(),
    page: z.url(),
    suite: z.object({ version: z.string(), url: z.url() }),
    pass: z.string().length(LENGTH).optional(),
});
const refused = z.object({ error: z.string(), code: z.string().optional() });
/** What the Argos client throws when we refuse something. */
const thrown = z.object({ status: z.number(), data: refused });
export class Server {
    #address;
    /** The token that GitHub signed, and once the run has started, its pass. */
    #proof;
    /** `proof`: that token, or the upload key of a workflow file from before 0.3.0. */
    constructor(proof, address = ADDRESS) {
        if (!proof.includes(".") && proof.length !== LENGTH)
            throw new Error(`MERGEGLANCE_KEY has ${proof.length} characters and should have ${LENGTH}`);
        this.#proof = proof;
        this.#address = address.replace(/\/$/, "");
    }
    async start(run) {
        const response = await this.#ask(`${this.#address}/runs`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(run),
        });
        const answer = started.parse(await response.json());
        // The token is good for a few minutes and a start. The pass is for the rest.
        this.#proof = answer.pass ?? this.#proof;
        return answer;
    }
    /** Only seconds left. The ordinary final upload wins if it arrived first. */
    async cancel(id) {
        const response = await fetch(`${this.#address}/builds/${id}`, {
            method: "PUT",
            redirect: "error",
            signal: AbortSignal.timeout(3000),
            headers: {
                "content-type": "application/json",
                authorization: `Bearer ${this.#proof}`,
            },
            body: JSON.stringify({
                screenshots: [],
                final: true,
                metadata: { cantLook: "The run was cancelled" },
            }),
        });
        if (!response.ok)
            throw new Error("Couldn’t report the cancellation");
    }
    async suite({ url }) {
        return Buffer.from(await (await this.#ask(url)).arrayBuffer());
    }
    /** Without a picture it only says why. */
    async send(run, pictures, report) {
        await upload({
            apiBaseUrl: `${this.#address}/`,
            token: this.#proof,
            commit: run.commit,
            branch: run.branch,
            ...(run.pullRequest !== null && { prNumber: run.pullRequest }),
            root: pictures,
            files: ["**/*.png"],
            metadata: report,
        }).catch((error) => {
            const { data: said } = thrown.safeParse(error);
            throw said
                ? new ServerSaid(said.status, said.data.error, said.data.code)
                : error;
        });
    }
    async #ask(url, init = {}) {
        const headers = new Headers(init.headers);
        // Storage at Google has its own signed address, and no business with this.
        if (new URL(url).origin === new URL(this.#address).origin) {
            headers.set("authorization", `Bearer ${this.#proof}`);
            headers.set("x-mergeglance-replay", "1");
            headers.set("x-mergeglance-indexeddb", "1");
        }
        for (const wait of [1, 3, 9, 0]) {
            const response = await fetch(url, {
                ...init,
                headers,
                signal: AbortSignal.timeout(60_000),
            }).catch(() => null);
            if (response?.ok)
                return response;
            // 424: the server couldn't ask GitHub for the keys to check the token with.
            const mayPass = !response || response.status >= 500 || response.status === 424;
            if (mayPass && wait) {
                await sleep(wait * 1000);
                continue;
            }
            const body = refused.safeParse(await response?.json().catch(() => undefined));
            throw new ServerSaid(response?.status ?? 0, body.data?.error ?? "MergeGlance didn’t answer", body.data?.code);
        }
        throw new Error("Unreachable");
    }
}
//# sourceMappingURL=server.js.map