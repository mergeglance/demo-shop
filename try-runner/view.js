import { getGlobalScript } from "@argos-ci/browser";
import { argosScreenshot } from "@argos-ci/playwright";
import { test } from "@playwright/test";
import { readSuite } from "@mergeglance/protocol/suite";
import { HIDDEN } from "./result.js";
import { replay } from "./replay.js";
import { settings } from "./settings.js";
import { cameLate, causeOfHidden, imagesInPicture, wholePage, } from "./whole.js";
/** Its message is shown to people as it is. */
export class CantReach extends Error {
    name = "CantReach";
}
/**
 * One page of the app. `reach` brings the browser to the state people should
 * see, and waits until it's there. Then the picture is taken, once for each size.
 *
 * `key` is the page's key in `suite.json` and names the picture, so the words in
 * a test can change without a new page appearing.
 */
export function view(key, reach) {
    test(key, async ({ page }) => {
        const failed = Promise.withResolvers();
        const { suite, baseUrl, checkQuiet } = settings();
        const entry = (await readSuite(suite)).pages.find((p) => p.key === key);
        // A view can outlive its page or stay in the file while its recording is repaired.
        if (!entry || entry.leftOut || entry.found) {
            test.skip();
            return;
        }
        let login = false;
        const observed = { quiet: false };
        if (entry.recorded) {
            try {
                login = await replay(page, suite, key, baseUrl, (why) => {
                    failed.reject(new CantReach(why));
                }, () => {
                    observed.quiet = true;
                });
            }
            catch {
                throw new CantReach("The recording needs to be made again");
            }
        }
        const navigation = { redirected: false };
        const loginPath = /\/(?:log-?in|sign-?in)\/?$/i;
        const signIn = "The page redirected to sign-in";
        const form = async (level) => (await page.locator('form input[type="password"]').first().isVisible()) &&
            (await page
                .getByRole("heading", {
                name: /^(log in|sign in)$/i,
                ...(level && { level }),
            })
                .first()
                .isVisible());
        const redirected = () => (navigation.redirected || (login && !loginPath.test(entry.route))) &&
            loginPath.test(new URL(page.url()).pathname);
        if (login)
            page.on("domcontentloaded", async () => {
                if (redirected() && (await form().catch(() => false)))
                    failed.reject(new CantReach(signIn));
            });
        page.on("response", (response) => {
            const request = response.request();
            if (!request.isNavigationRequest() ||
                request.frame() !== page.mainFrame())
                return;
            // Don't wait for a heading or button on an error page.
            if (response.status() >= 400)
                failed.reject(new CantReach(`The page answered with ${response.status()}`));
            navigation.redirected = !!request.redirectedFrom();
        });
        const reached = await Promise.race([reach(page), failed.promise]).then(() => ({ ok: true }), (error) => ({ ok: false, error }));
        if (!reached.ok && reached.error instanceof CantReach)
            throw reached.error;
        if (redirected() && (await form()))
            throw new CantReach(signIn);
        // Some apps replace the page in place. Wait for the view first: a
        // sign-in form can appear briefly while a session is being restored.
        if (login && !loginPath.test(entry.route) && (await form(1)))
            throw new CantReach("The page showed a sign-in form");
        if (!reached.ok)
            throw reached.error;
        // Three quick pictures can all miss the warning. Socket.IO times out
        // after 20 s by default, Supabase and Pusher after 10 s in our trial.
        if (checkQuiet && observed.quiet)
            await Promise.race([failed.promise, page.waitForTimeout(22_000)]);
        if (entry.recorded)
            await Promise.race([failed.promise, imagesInPicture(page)]);
        for (let again = false;; again = true) {
            const hidden = await Promise.race([failed.promise, wholePage(page)]);
            test.info().annotations = hidden.map((part) => ({
                type: HIDDEN,
                description: JSON.stringify(part),
            }));
            const cause = causeOfHidden(hidden);
            if (cause)
                throw new CantReach(cause);
            // Argos adds this as a script tag when it's missing, and a site's Content
            // Security Policy can forbid that. The policy doesn't apply to `evaluate`.
            await Promise.race([failed.promise, page.evaluate(getGlobalScript())]);
            await Promise.race([
                failed.promise,
                argosScreenshot(page, key, {
                    root: settings().pictures,
                    fullPage: true,
                }),
            ]);
            const late = await Promise.race([failed.promise, cameLate(page, hidden)]);
            if (!late)
                return;
            if (again)
                throw new CantReach("It was still loading when we took the picture");
        }
    });
}
//# sourceMappingURL=view.js.map