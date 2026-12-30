// Run against separate, otherwise idle servers seeded with the same 5,000 products.
// node tests/parity.mjs baseline http://127.0.0.1:3944
// node tests/parity.mjs candidate http://127.0.0.1:<port>
// Each run creates a disposable account and six demo orders. Never target a shared DB.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const [mode, target] = process.argv.slice(2);
assert.ok(["baseline", "candidate"].includes(mode) && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(target),
  "Usage: node tests/parity.mjs baseline|candidate http://127.0.0.1:<isolated-port>");
const { origin } = new URL(target);
const fixture = new URL("./fixtures/parity.json", import.meta.url);
const expected = mode === "candidate" ? JSON.parse(await readFile(fixture, "utf8")) : null;
const reports = new URL(`../reports/parity/${mode}/`, import.meta.url);
await mkdir(reports, { recursive: true });

const collection = "/drawing-and-sketching";
const category = "/products/graphite-pencils";
const subcategory = `${category}/student-grade-water-soluble-graphite-pencils`;
const slug = "student-grade-3";
const product = `${subcategory}/${slug}`;
const routes = {
  home: "/", collection, category, subcategory, product, cart: "/order",
  history: "/order-history", wishlist: "/wishlist", analytics: "/analytics",
  architecture: "/architecture", missing: "/missing-fixture",
};
const result = { routes: {}, http: {}, search: {}, datastar: {}, analytics: {}, flows: {} };
const ds = { "Datastar-Request": "true" };
const signalQuery = (signals) => `datastar=${encodeURIComponent(JSON.stringify(signals))}`;
const compact = (s) => s.replace(/\s+/g, " ").trim();
const mime = (value) => value?.split(";")[0] ?? null;

// Never follow redirects or send credentials to a URL returned by the application.
async function request(path, options = {}) {
  const response = await fetch(origin + path, {
    ...options, headers: { Origin: origin, ...options.headers },
    redirect: "manual", signal: AbortSignal.timeout(10000),
  });
  return response;
}

async function checkHttp() {
  for (const [method, path, status] of [
    ["GET", "/healthz", 200], ["GET", "/styles.css", 200], ["GET", "/datastar.js", 200],
    ["GET", "/products/missing-fixture", 404], ["GET", `${category}/missing-fixture`, 404],
    ["GET", `${subcategory}/missing-fixture`, 404], ["GET", "/api/missing-fixture", 404],
    ["GET", "/api/search?q=art", 204], ["GET", "/live?topics=cart.badge", 400],
    ["GET", "/api/orders/history", 401], ["POST", "/api/orders/place", 303],
    ["POST", "/api/wishlist/add?productSlug=student-grade-3", 401],
    ["POST", "/api/cart/add?productSlug=student-grade-3", 400],
    ["POST", "/api/cart/adjust?productSlug=student-grade-3&delta=2", 400],
  ]) {
    const label = `${method} ${path}`;
    const r = await request(path, { method });
    assert.equal(r.status, status, label);
    const text = await r.text();
    if (path === "/healthz") assert.equal(text, "ok");
    if (path === "/api/orders/place") assert.equal(r.headers.get("location"), "/order");
    result.http[label] = { status: r.status, type: mime(r.headers.get("content-type")) };
  }
}

// Decode complete SSE frames only. Keep raw payloads, cookies, tab IDs, analytics
// viewer data, generated order IDs, and credentials out of snapshots and reports.
function parseFrame(frame) {
  const event = frame.match(/^event:\s*(.+)$/m)?.[1];
  const data = [...frame.matchAll(/^data: ?(.*)$/gm)].map((m) => m[1]);
  if (event === "datastar-patch-signals") {
    const signals = JSON.parse(data.join("\n").replace(/^signals /, ""));
    return { signals, shape: { event, keys: Object.keys(signals).sort() } };
  }
  assert.equal(event, "datastar-patch-elements");
  const html = data.filter((s) => s.startsWith("elements ")).map((s) => s.slice(9)).join("\n");
  const mode = data.find((s) => s.startsWith("mode "))?.slice(5) ?? "outer";
  const ids = [...html.matchAll(/\sid="([a-z][\w-]*)"/g)].map((m) => m[1]);
  assert.ok(ids.length, "Expected an element patch with a target");
  return { html, shape: { event, mode, ids } };
}

function oneShot(name, text) {
  const frames = text.trim().split(/\r?\n\r?\n/).map(parseFrame);
  result.datastar[name] = frames.map((f) => f.shape);
  return frames;
}

async function checkSearch() {
  for (const [name, query] of Object.entries({
    art: "q=art", brush: "q=brush", multi: "q=graphite%20pencil",
    signals: signalQuery({ q: " art " }), none: "q=zzznomatchfixture", blank: "q=",
    malformed: "datastar=bad",
  })) {
    const response = await request(`/api/search?${query}`, { headers: ds });
    assert.equal(response.status, 200);
    assert.equal(mime(response.headers.get("content-type")), "text/event-stream");
    const [{ html }] = oneShot(`search.${name}`, await response.text());
    assert.match(html, /id="search-dropdown-results"/);
    const hits = [...html.matchAll(/href="(\/products\/[^"]+)"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)]
      .map(([, href, name]) => ({ href, name }));
    result.search[name] = { hits, noResults: html.includes("No results found") };
  }
  assert.equal(result.search.art.hits[0]?.href, product);
  assert.deepEqual(result.search.signals, result.search.art);
  assert.deepEqual(result.search.none, { hits: [], noResults: true });
  assert.deepEqual(result.search.blank, { hits: [], noResults: false });
  assert.deepEqual(result.search.malformed, result.search.blank);
}

async function* stream(path) {
  const response = await request(path, { headers: ds });
  assert.equal(response.status, 200);
  assert.equal(mime(response.headers.get("content-type")), "text/event-stream");
  let buffer = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer = (buffer + chunk).replaceAll("\r\n", "\n");
    while (buffer.includes("\n\n")) {
      const end = buffer.indexOf("\n\n");
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (frame.includes("event:")) yield parseFrame(frame);
    }
  }
  assert.fail("SSE connection ended prematurely");
}

async function checkStreams() {
  const id = () => randomUUID().replaceAll("-", "");
  const signals = { tabId: id(), pageInstanceId: id() };
  const live = `/live?topics=cart.badge,cart.lines,search.dropdown&${signalQuery(signals)}`;
  const shapes = [];
  for await (const { shape, html } of stream(live)) {
    shapes.push(shape);
    if (shapes.length === 1) assert.match(html, /id="cart-badge"/);
    if (shapes.length === 2) {
      assert.match(html, /id="order-cart-items"/);
      const r = await request(`/api/search?${signalQuery({ ...signals, q: "art" })}`, { headers: ds });
      assert.equal(r.status, 204);
    }
    if (shapes.length === 3) {
      assert.ok(html.includes(product), "Live search must send the product");
      break;
    }
  }
  result.datastar.live = shapes;

  const views = async () => {
    const body = await (await request("/analytics")).text();
    const value = Number(body.match(/data-signals:analytics_page_views="(\d+)"/)?.[1]);
    assert.ok(Number.isInteger(value), "Missing analytics SSR count");
    return value;
  };
  const start = await views();
  const delta = result.analytics;
  for (const headers of [{ "Sec-Purpose": "prefetch" }, { Purpose: "prefetch" },
    { "Sec-Speculation-Tags": '"starmaster-prefetch"' }]) {
    const html = await (await request(collection, { headers })).text();
    assert.match(html, /\/api\/pageview/);
  }
  await (await request("/missing-fixture")).text();
  delta.excluded = await views() - start;
  const html = await (await request(collection)).text();
  assert.doesNotMatch(html, /\/api\/pageview/);
  delta.navigation = await views() - start;
  assert.equal((await request("/api/pageview", { method: "POST" })).status, 204);
  delta.shownPrefetch = await views() - start;
  assert.deepEqual(delta, { excluded: 0, navigation: 1, shownPrefetch: 2 });
  const updates = [];
  let initial = true;
  for await (const { shape, signals } of stream("/analytics/stream")) {
    if (signals) {
      assert.equal(signals.analytics_stream_status, "live");
      const change = signals.analytics_page_views - start;
      if (updates.length) {
        initial = false;
        if (change === 2) continue;
        assert.equal(change, 3);
        delta.stream = change;
        break;
      }
      assert.equal(change, 2);
      await (await request(product)).text();
    }
    if (initial) updates.push(shape);
  }
  assert.ok(updates.some((s) => s.ids?.includes("analytics-kpi-pageviews")));
  result.datastar.analytics = updates;
}

async function contextFor(browser, mobile = false) {
  const context = await browser.newContext({
    baseURL: origin, serviceWorkers: "block", locale: "en-US", timezoneId: "UTC",
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, colorScheme: "light", reducedMotion: "reduce",
  });
  context.setDefaultTimeout(8000);
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    // /img can proxy remote originals on a cache miss. Use a fixed neutral placeholder.
    if (url.pathname.startsWith("/img/") || (req.resourceType() === "image" && url.origin !== origin)) {
      return route.fulfill({ contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="100%" height="100%" fill="#e4e4e4"/></svg>' });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  return context;
}

async function screenshot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: fileURLToPath(new URL(`${name}.png`, reports)), animations: "disabled", caret: "hide",
    style: `.auth-avatar, .history-order-disclosure-copy, .analytics-metric-value,
      .analytics-chart-value, .analytics-chart-canvas, #analytics-viewer-list,
      .analytics-perf-table td, canvas, #toast { visibility: hidden !important; }`,
  });
}

async function captureRoutes(browser, mobile) {
  const context = await contextFor(browser, mobile);
  const page = await context.newPage();
  const device = mobile ? "mobile" : "desktop";
  for (const [name, path] of Object.entries(routes)) {
    const r = await page.goto(path);
    assert.equal(r.status(), name === "missing" ? 404 : 200, path);
    assert.equal(mime(r.headers()["content-type"]), "text/html");
    if (name === "analytics") await page.getByText("Streaming", { exact: true }).waitFor();
    const snapshot = await page.evaluate(() => {
      const main = document.querySelector("main");
      const links = [...main.querySelectorAll('a[href^="/products/"]')];
      return {
        title: document.title,
        heading: main.querySelector("h1").textContent.replace(/\s+/g, " ").trim(),
        canonical: new URL(document.querySelector('link[rel="canonical"]').href).pathname,
        links: links.length,
        firstLinks: links.slice(0, 3).map((a) => a.getAttribute("href")),
        topics: decodeURIComponent(document.body.getAttribute("data-init") ?? ""),
      };
    });
    const details = { path, status: r.status(), cache: r.headers()["cache-control"], ...snapshot };
    if (mobile) assert.deepEqual(details, result.routes[name], path);
    else result.routes[name] = details;
    await screenshot(page, `${device}-${name}`);
  }
  await context.close();
}

async function openTab(context, path) {
  const page = await context.newPage();
  const connected = page.waitForResponse((r) => new URL(r.url()).pathname === "/live");
  await page.goto(path);
  assert.equal((await connected).status(), 200);
  return page;
}

async function action(page, path, trigger, status, patchName) {
  const [r] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === path), trigger(),
  ]);
  assert.equal(r.status(), status, path);
  if (patchName) {
    assert.equal(mime(r.headers()["content-type"]), "text/event-stream");
    oneShot(patchName, await r.text());
  }
}

async function checkFlows(browser) {
  const context = await contextFor(browser);
  const item = await openTab(context, product);
  const cart = await openTab(context, "/order");
  const tab = (p) => p.locator("body").getAttribute("data-signals:tab-id__ifmissing");
  const instance = (p) => p.locator("body").getAttribute("data-signals:page-instance-id__ifmissing");
  assert.ok(await tab(cart) && await tab(cart) === await tab(item));
  assert.ok(await instance(cart) && await instance(cart) !== await instance(item));
  const click = (p, selector) => () => p.locator(selector).click();
  const quantity = (n) => cart.locator(`.cart-qty-value:text-is("${n}")`).waitFor();
  const badge = (p, n) => p.locator(`#cart-badge:text-is("${n}")`).waitFor();
  await action(item, "/api/search", () => item.locator("#site-search").fill("art"), 204);
  await item.locator("#search-option-0").waitFor();
  const hits = await item.locator(".search-item").evaluateAll((links) => links.map((a) => a.pathname));
  assert.deepEqual(hits, result.search.art.hits.map((h) => h.href));
  assert.equal(await cart.locator(".search-item").count(), 0);
  await screenshot(item, "desktop-search");
  await item.locator(".search-clear-btn").click();
  assert.equal(await item.locator(".search-item").count(), 0);
  const add = () => action(item, "/api/cart/add", click(item, ".add-to-cart-btn"), 204);
  await add();
  await item.getByText("Item added to cart", { exact: true }).waitFor();
  await quantity(1);
  const other = await contextFor(browser);
  const isolated = await openTab(other, "/order");
  await isolated.locator(".empty-cart").waitFor();
  assert.ok(await tab(isolated) !== await tab(item));
  await other.close();
  await cart.locator(".cart-qty-btn--plus").click();
  await quantity(2);
  await badge(item, 2);
  result.flows.cartTotal = await cart.locator(".summary-total span").textContent();
  const price = Number((await item.locator(".product-price").textContent()).slice(1));
  assert.equal(result.flows.cartTotal, `$${(price * 2).toFixed(2)}`);
  await screenshot(cart, "desktop-guest-cart");
  await cart.locator(".cart-qty-btn--minus").click();
  await quantity(1);
  await cart.locator(".cart-item-remove-btn").click();
  await cart.locator(".empty-cart").waitFor();
  await item.locator("#cart-badge[hidden]").waitFor({ state: "attached" });
  await add();
  await quantity(1);
  await item.close();

  const username = `parity-${randomUUID()}`;
  const password = randomUUID();
  const auth = async (kind, invalid = false) => {
    await cart.locator(`#order-${kind}-username`).fill(username);
    await cart.locator(`#order-${kind}-password`).fill(invalid ? randomUUID() : password);
    const submit = click(cart, `#order-cart-actions form[action="/auth/${kind}"] button[type=submit]`);
    // A successful patch immediately navigates, invalidating Chrome's response
    // handle. Buffer that one same-origin response before delivering it to Datastar.
    let body;
    await cart.route(`${origin}/auth/${kind}`, async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      body = await response.text();
      await route.fulfill({ response });
    }, { times: 1 });
    await action(cart, `/auth/${kind}`, submit, 200);
    oneShot(invalid ? "invalidLogin" : kind, body);
    if (invalid) {
      await cart.locator("#order-login-error").getByText("Invalid username or password.").waitFor();
    } else {
      await cart.locator(".auth-trigger--avatar").waitFor();
      assert.ok(await cart.locator("#auth-account-username").textContent() === username);
      assert.ok((await context.cookies()).some((c) => c.name === "session" && c.httpOnly));
    }
  };
  await auth("login", true);
  await cart.locator("#order-cart-actions .auth-switch:visible").click();
  await auth("signup");
  await quantity(1);
  await cart.locator(".auth-trigger--avatar").click();
  await action(cart, "/auth/logout", click(cart, ".auth-account-sign-out"), 303);
  await cart.waitForURL(`${origin}/`);
  assert.ok(!(await context.cookies()).some((c) => c.name === "session"));
  await cart.goto("/order");
  await cart.locator(".empty-cart").waitFor();

  // No pageInstanceId: verify the one-shot fallback even with /live connected.
  async function post(path, status, patchName) {
    const r = await context.request.post(path, {
      headers: { Origin: origin, ...ds }, data: {}, maxRedirects: 0,
    });
    assert.equal(r.status(), status, path);
    if (patchName) return oneShot(patchName, await r.text());
  }
  await post(`/api/cart/add?productSlug=${slug}`, 200, "cartFallback");
  await quantity(1);
  await auth("login");
  await quantity(2); // existing account cart + the new guest cart
  const saved = await openTab(context, product);
  const board = await openTab(context, "/wishlist");
  await action(saved, "/api/wishlist/add", click(saved, "#add-to-wishlist-btn"), 204);
  await saved.getByText("Added to wishlist", { exact: true }).waitFor();
  await board.locator(".wishlist-card").waitFor();
  assert.equal(await saved.locator("#add-to-wishlist-btn").getAttribute("aria-pressed"), "true");
  await board.locator("#wishlist-new-column").fill("Test list");
  await board.locator(".wishlist-add-column-btn").click();
  const list = board.locator('.wishlist-column-list[aria-label="Test list"]');
  const column = await list.getAttribute("data-wishlist-column-id");
  assert.match(column, /^\d+$/);
  await post(`/api/wishlist/move?productSlug=${slug}&columnId=${column}&position=0`, 204);
  await list.locator(".wishlist-card").waitFor();
  const title = board.locator(".wishlist-column-title-input").filter({ visible: true }).last();
  await title.fill("Saved");
  await title.blur();
  await board.locator('.wishlist-column-list[aria-label="Saved"] .wishlist-card').waitFor();
  await screenshot(board, "desktop-wishlist-saved");
  await board.locator(".wishlist-card-remove-btn").click();
  await board.locator(".wishlist-card").waitFor({ state: "detached" });
  await board.locator(".wishlist-col-delete-btn").last().click();
  await board.locator('.wishlist-column-list[aria-label="Saved"]').waitFor({ state: "detached" });
  await board.close();
  await saved.close();
  await post(`/api/wishlist/add?productSlug=${slug}`, 200, "wishlistAdd");
  await post(`/api/wishlist/remove?productSlug=${slug}`, 200, "wishlistRemove");

  const history = await openTab(context, "/order-history");
  await history.locator("#order-history-region .empty-cart").waitFor();
  await action(cart, "/api/orders/place", click(cart, "#order-cart-actions button"), 200, "checkout");
  await cart.locator("#toast[role=status]").waitFor();
  await cart.locator(".empty-cart").waitFor();
  await history.locator(".history-order-disclosure").waitFor();
  await history.locator("summary").click();
  const line = history.locator(".history-order-line");
  assert.equal(await line.locator("a").getAttribute("href"), product);
  assert.equal(await line.locator("dd").first().textContent(), "2");
  assert.equal(await line.locator(".strong").textContent(), result.flows.cartTotal);
  await screenshot(history, "desktop-order-history");
  const retry = await post("/api/orders/place", 200, "checkoutRetry");
  assert.match(retry[0].html, /Order placed/);
  for (let i = 0; i < 5; i++) {
    await post(`/api/cart/add?productSlug=${slug}`, 200);
    await post("/api/orders/place", 200);
  }
  await history.getByText("6 previous orders", { exact: true }).waitFor();
  await action(history, "/api/orders/history", click(history, ".history-pager-nav--next"), 200, "historyNext");
  await history.locator(".history-pager-nav--next:disabled").waitFor();
  assert.equal(await history.locator(".history-order-disclosure").count(), 1);
  await history.locator(".history-pager-nav--prev").click();
  await history.locator(".history-pager-nav--prev:disabled").waitFor();
  assert.equal(await history.locator(".history-order-disclosure").count(), 5);
  result.flows.history = compact(await history.locator("#order-history-lede").textContent());
  await context.close();
}

console.log("Checking HTTP, search, streaming and analytics deltas");
await checkHttp();
await checkSearch();
await checkStreams();
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
try {
  for (const mobile of [false, true]) {
    console.log(`Capturing ${mobile ? "mobile" : "desktop"} routes`);
    await captureRoutes(browser, mobile);
  }
  console.log("Checking tabs, guest cart, auth, wishlist, checkout and order history");
  await checkFlows(browser);
} finally {
  await browser.close();
}
if (mode === "baseline") {
  await mkdir(new URL(".", fixture), { recursive: true });
  await writeFile(fixture, `${JSON.stringify(result, null, 2)}\n`);
} else {
  assert.deepEqual(result, expected);
}
console.log(`Parity ${mode} passed. Screenshots: ${fileURLToPath(reports)}`);
