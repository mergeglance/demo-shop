import { stripVTControlCharacters } from "node:util";
// Turns what Playwright says into what a person reads beside the page's name:
// "Not checked. No button “Next”".
const MOST_LETTERS = 200;
/** Roles by the word people use for them. */
const WORDS = {
    button: "button",
    link: "link",
    heading: "heading",
    tab: "tab",
    menuitem: "menu item",
    checkbox: "checkbox",
    radio: "option",
    option: "option",
    combobox: "list",
    textbox: "field",
    searchbox: "field",
    dialog: "dialog",
    img: "picture",
    row: "row",
};
export function causeOf(message) {
    const text = stripVTControlCharacters(message);
    const cause = [ours, wontOpen, tooSlow, notThere].reduce((found, look) => found ?? look(text), null);
    return (cause ?? "Our test for it needs a repair").slice(0, MOST_LETTERS);
}
const ours = (text) => /^CantReach: (.+)/.exec(text)?.[1] ?? null;
const wontOpen = (text) => /net::ERR_|page\.goto: Timeout|page\.goto: Navigation/.test(text)
    ? "It didn’t open"
    : null;
const tooSlow = (text) => /^Test timeout of/.test(text) ? "It took longer than a minute" : null;
function notThere(text) {
    const what = thingIn(text);
    if (!what)
        return null;
    if (text.includes("strict mode violation"))
        return `More than one ${what}`;
    // Playwright found it, and then waited for it to become what we wanted.
    if (/locator resolved to|unexpected value/.test(text))
        return /\.(click|tap|check|press|fill|selectOption)\b/.test(text.split("\n")[0] ?? "")
            ? `The ${what} doesn’t react`
            : `The ${what} isn’t shown`;
    return `No ${what}`;
}
/** The last thing the test looked for: `button “Next”`. */
function thingIn(text) {
    const locator = /^Locator: +(.+)$/m.exec(text)?.[1] ??
        /waiting for (?:locator )?(.+)$/m.exec(text)?.[1] ??
        /strict mode violation: (.+) resolved to/.exec(text)?.[1];
    const [, by, first = "", rest = ""] = [
        ...(locator ?? "").matchAll(/getBy(\w+)\(('(?:[^'\\]|\\.)*'|\/.+?\/\w*)(.*?)\)(?=\.|$| )/g),
    ].at(-1) ?? [];
    switch (by) {
        case "Role": {
            const word = WORDS[bare(first)] ?? "element";
            const name = /name: ('(?:[^'\\]|\\.)*'|\/.+?\/)/.exec(rest)?.[1];
            return name ? `${word} “${bare(name)}”` : word;
        }
        case "Label":
        case "Placeholder":
            return `field “${bare(first)}”`;
        case "Text":
        case "AltText":
        case "Title":
            return `text “${bare(first)}”`;
        default:
            return null;
    }
}
const bare = (quoted) => quoted.replace(/^['/]|['/]$/g, "").replaceAll("\\'", "'");
//# sourceMappingURL=causes.js.map