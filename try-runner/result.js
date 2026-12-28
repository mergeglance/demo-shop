import { PICTURE_SIZES } from "@mergeglance/protocol";
import { causeOf } from "./causes.js";
/** How a view hands that to the reporter, which runs in another process. */
export const HIDDEN = "hidden";
export const pictureOf = ({ page, size }) => `${size}/${page}.png`;
/** Every page and size of the suite is in one of the two lists. */
export function summarise({ pages }, { views, errors }) {
    const taken = [];
    const missed = [];
    for (const { key, leftOut, found } of pages) {
        if (leftOut || found)
            continue;
        for (const size of PICTURE_SIZES) {
            const done = views.find((one) => one.page === key && one.size === size);
            if (done?.error === null)
                taken.push(pictureOf(done));
            else
                missed.push({
                    page: key,
                    size,
                    cause: done?.error ? causeOf(done.error) : "It has no test yet",
                });
        }
    }
    // No view ran at all: that's about us and not about the pages.
    if (!views.length && errors.length)
        return { taken, report: { cantLook: OUR_FAULT } };
    return { taken, report: missed.length ? { missed } : {} };
}
export const OUR_FAULT = "Something broke on our side";
//# sourceMappingURL=result.js.map