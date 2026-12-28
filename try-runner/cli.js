#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runHere, runInCi } from "./run.js";
import { versions } from "./versions.js";
const HELP = `mergeglance-runner run     Takes the pictures of this commit and sends them
  --base-url <address>     Look here, and not at the commit's preview
  --suite-dir <folder>     Use these tests, and not the published ones
  --commit <sha>           Take the pictures of this commit of the main branch
  --no-upload              Only take the pictures
  --no-retries             One attempt per size. Needs --no-upload
  --view <page>            Only this page. Needs --no-upload
  --out <folder>           Where the pictures go. Needs --no-upload
mergeglance-runner --version`;
const { positionals, values } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
        version: { type: "boolean" },
        retries: { type: "boolean", default: true },
        upload: { type: "boolean", default: true },
        "base-url": { type: "string" },
        "suite-dir": { type: "string" },
        commit: { type: "string" },
        view: { type: "string" },
        out: { type: "string" },
    },
});
const options = {
    baseUrl: values["base-url"],
    suiteDir: values["suite-dir"],
    // The workflow passes an empty one when it wasn't started for a commit.
    commit: values.commit || undefined,
    retries: values.retries,
    view: values.view,
    out: values.out,
};
if (values.version)
    console.log(JSON.stringify(versions(), null, 2));
else if (positionals[0] !== "run") {
    console.log(HELP);
    process.exitCode = 1;
}
else if (values.upload) {
    // It exits with 0 also when a page has no picture. That's for us to repair,
    // and not a red mark on the customer's pull request.
    await runInCi(options, process.env);
}
else
    process.exitCode = (await runHere(options, process.env)) ? 0 : 1;
//# sourceMappingURL=cli.js.map