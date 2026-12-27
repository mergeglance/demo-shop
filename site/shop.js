import { draw } from "./drawings.js";

// The whole shop: one function for each page, and what the buttons do.

const page = document.getElementById("page");
const header = document.getElementById("header");

const money = (dollars) => `$${dollars.toFixed(2)}`;
const safe = (text) => {
  const span = document.createElement("span");
  span.textContent = text;
  return span.innerHTML;
};
const load = async (name) => {
  const response = await fetch(`/api/${name}.json`);
  if (!response.ok) throw new Error(`/api/${name}.json: ${response.status}`);
  return response.json();
};
const kept = {
  get: (key, otherwise) => JSON.parse(localStorage.getItem(key)) ?? otherwise,
  set: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
};

const goods = await load("goods");
const good = (slug) => goods.find((one) => one.slug === slug);
const cart = () => kept.get("cart", []);
const inCart = () => cart().reduce((sum, { count }) => sum + count, 0);
const total = () =>
  cart().reduce((sum, { slug, count }) => sum + good(slug).price * count, 0);

const card = (one) => `
  <a href="/${one.shelf}/${one.slug}">
    <div class="photo" style="background:${one.ground}">
      ${draw(one)}${one.isNew ? '<span class="new">New</span>' : ""}
    </div>
    <div class="name-price"><b>${one.name}</b><span>${money(one.price)}</span></div>
  </a>`;

const shelf = (title, note, list) => `
  <div class="shelf-head"><h1>${title}</h1><span class="soft">${note}</span></div>
  <div class="shelf">${list.map(card).join("")}</div>`;

const row = (one, middle, end) => `
  <div class="row">
    <span class="thumb" style="background:${one.ground}">${draw(one)}</span>
    <div class="grow">${middle}</div>
    ${end}
  </div>`;

const home = () => `
  <section class="hero">
    <div>
      <h1>Made to be mended</h1>
      <p>Bags and tools that you keep for years.</p>
      <a class="button small" href="/bags">Shop bags</a>
    </div>
    ${draw(good("trail-backpack"))}
  </section>
  ${shelf(
    "New in",
    "since October",
    goods.filter(({ isNew }) => isNew),
  )}`;

const product = (one) => `
  <div class="soft">${one.shelf === "bags" ? "Bags" : "Tools"} / ${one.name}</div>
  <div class="product">
    <div class="photo" style="background:${one.ground}">
      ${draw(one)}${one.isNew ? '<span class="new">New</span>' : ""}
    </div>
    <div>
      <h1>${one.name}</h1>
      <div class="price">${money(one.price)}</div>
      <p class="soft">${one.text}</p>
      <h2>Colour</h2>
      <div class="choices">${one.colours
        .map(
          (colour, at) =>
            `<button class="colour" style="background:${colour}" aria-label="Colour ${at + 1}" aria-pressed="${at === 0}"></button>`,
        )
        .join("")}</div>
      <h2>Size</h2>
      <div class="choices">${one.sizes
        .map(
          (size, at) =>
            `<button class="size" aria-pressed="${at === 0}">${size}</button>`,
        )
        .join("")}</div>
      <button class="button" data-add="${one.slug}">Add to cart</button>
      <p class="soft">Free returns for 30 days</p>
    </div>
  </div>
  <div class="promises">
    <div><h2>Waxed canvas</h2><span class="soft">Keeps the rain out. Rewax it once a year.</span></div>
    <div><h2>Made to be mended</h2><span class="soft">Send it back and we repair it, for good.</span></div>
    <div><h2>Leaves in two days</h2><span class="soft">Tracked, and free over $75.</span></div>
  </div>`;

const cartPage = () =>
  !inCart()
    ? `<div class="middle"><h1>Your cart is empty</h1>
         <p class="soft">What you add stays here until you’re ready.</p>
         <a class="button" href="/bags">Shop bags</a></div>`
    : `<div class="two">
         <div><h1>Your cart</h1>${cart()
           .map(({ slug, size, count }) => {
             const one = good(slug);
             return row(
               one,
               `<b>${one.name}</b><div class="soft">${size}${count > 1 ? `, ${count} of them` : ""}</div>`,
               `<span>${money(one.price * count)}</span><button class="link" data-remove="${slug}">Remove</button>`,
             );
           })
           .join("")}</div>
         <aside class="summary"><h2>Summary</h2>
           <div class="total"><span>Total</span><span>${money(total())}</span></div>
           <a class="button" href="/checkout">Check out</a></aside>
       </div>`;

const checkout = () =>
  !inCart()
    ? cartPage()
    : `<div class="middle"><h1>Checkout</h1>
         <div class="card"><h2>Deliver to</h2><span class="soft">Robin Ames, 14 Mill Lane</span></div>
         <div class="card"><h2>Pay with</h2><span class="soft">Card ending 4242</span></div>
         <div class="total"><span>Total</span><span>${money(total())}</span></div>
         <button class="button" data-order>Place order</button></div>`;

const thanks = () => `
  <div class="middle"><h1>Thank you, Robin</h1>
    <p class="soft">Your order leaves our workshop in two days.</p>
    <a class="button" href="/orders">See your orders</a></div>`;

const signIn = () => `
  <form class="middle" data-sign-in><h1>Sign in</h1>
    <p class="soft">Any name will do. It stays in your browser.</p>
    <label class="field">Name<input name="name" autocomplete="off" required /></label>
    <button class="button">Sign in</button></form>`;

const orders = async () => {
  const list = await load("orders");
  return `<div class="shelf-head"><h1>Your orders</h1>
      <span class="soft">${list.length} since October, ${safe(kept.get("name"))}</span></div>
    ${list
      .map((order) =>
        row(
          good(order.good),
          `<b>#${order.number}</b><div class="soft">${order.day}, ${order.count === 1 ? "1 thing" : `${order.count} things`}</div>`,
          `<span class="wide">${money(order.total)}</span><span class="state" data-state="${order.state}">${order.state}</span>`,
        ),
      )
      .join("")}`;
};

const repairs = () => `
  <section class="hero"><div><h1>We mend what we make</h1>
    <p>For as long as you own it, and whoever you bought it from.</p>
    <a class="button small" href="/sign-in">Book a repair</a></div>${draw(good("tool-roll"))}</section>
  <div class="promises">
    <div><h2>1. Send it in</h2><span class="soft">Any box will do. We pay the postage.</span></div>
    <div><h2>2. We look at it</h2><span class="soft">You hear from us within three days.</span></div>
    <div><h2>3. It comes back</h2><span class="soft">Usually in two weeks, waxed and ready.</span></div>
  </div>`;

const nothing = () => `
  <div class="middle"><h1>There’s nothing here</h1>
    <p class="soft">The page has moved, or it never was.</p>
    <a class="button" href="/">Go to the shop</a></div>`;

const PAGES = {
  "/": home,
  "/bags": () => {
    const bags = goods.filter((one) => one.shelf === "bags");
    return shelf("Bags", `${bags.length} styles`, bags);
  },
  "/tools": () => {
    const tools = goods.filter((one) => one.shelf === "tools");
    return shelf("Tools", `${tools.length} things`, tools);
  },
  "/cart": cartPage,
  "/checkout": checkout,
  "/thanks": thanks,
  "/sign-in": signIn,
  "/orders": () => (kept.get("name") ? orders() : signIn()),
  "/repairs": repairs,
};

async function show() {
  await new Promise((resolve) => setTimeout(resolve, 3500));
  const path = location.pathname.replace(/(.)\/$/, "$1");
  const [, on, slug] = path.split("/");
  const one = slug && good(slug);
  const view =
    PAGES[path] ?? (one && one.shelf === on ? () => product(one) : nothing);
  header.innerHTML = `
    <a class="brand" href="/">Alder Supply</a>
    <a href="/bags">Bags</a><a href="/tools">Tools</a><a class="wide" href="/repairs">Repairs</a>
    <span class="gap"></span>
    <a class="wide" href="/orders">Orders</a>
    ${
      kept.get("name")
        ? '<a class="wide" href="/" data-sign-out>Sign out</a>'
        : '<a class="wide" href="/sign-in">Sign in</a>'
    }
    <a href="/cart">Cart (${inCart()})</a>`;
  page.innerHTML = await view();
  document.title = `${page.querySelector("h1").textContent} · Alder Supply`;
}

const go = (path) => {
  history.pushState(null, "", path);
  scrollTo(0, 0);
  return show();
};

document.addEventListener("click", (event) => {
  const at = event.target.closest("a, button");
  if (!at) return;
  const { add, remove, order, signOut } = at.dataset;
  if (add) {
    const size = page.querySelector('.size[aria-pressed="true"]').textContent;
    const rest = cart().filter((one) => one.slug !== add);
    const before = cart().find((one) => one.slug === add)?.count ?? 0;
    kept.set("cart", [...rest, { slug: add, size, count: before + 1 }]);
    show();
  } else if (remove) {
    kept.set(
      "cart",
      cart().filter((one) => one.slug !== remove),
    );
    show();
  } else if (order !== undefined) {
    kept.set("cart", []);
    go("/thanks");
  } else if (at.matches(".choices button")) {
    for (const one of at.parentElement.children)
      one.setAttribute("aria-pressed", String(one === at));
  } else if (
    at.origin === location.origin &&
    !event.metaKey &&
    !event.ctrlKey
  ) {
    event.preventDefault();
    if (signOut !== undefined) localStorage.removeItem("name");
    go(at.pathname);
  }
});

document.addEventListener("submit", (event) => {
  event.preventDefault();
  kept.set("name", new FormData(event.target).get("name"));
  go("/orders");
});

addEventListener("popstate", show);
await show();
