const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const scripts = ["discovery.js", "news.js"].map((name) =>
  fs.readFileSync(path.join(__dirname, "..", "site", "dotnetramblings", "assets", "js", name), "utf8")
);
const date = new Date().toISOString();
const stories = [
  { title: "Alpha .NET article", link: "https://example.com/article", contentType: "article", topics: [".NET"], source: "Alpha", sourceId: "alpha", language: "en", date },
  { title: "Alpha .NET tutorial", link: "https://example.com/video", contentType: "video", topics: [".NET", "AI"], aiSubtopics: ["Agents"], aiRelevance: "dotnet", source: "Alpha", sourceId: "alpha", language: "en", durationSeconds: 600, videoFormat: "tutorial", date },
  { title: "Beta architecture", link: "https://example.com/beta", contentType: "article", topics: ["Architecture"], source: "Beta", sourceId: "beta", language: "es", date }
];
const response = (items = stories) => ({ ok: true, json: async () => items });
const settle = () => new Promise((resolve) => setImmediate(resolve));
async function openStoryActions(control) {
  const toggled = new Promise((resolve) => control.addEventListener("toggle", resolve, { once: true }));
  control.open = true;
  await toggled;
}

function setup(t, { fetch = async () => response(), mobile = false, weekly = false, now, url = "https://example.org/" } = {}) {
  const dom = new JSDOM(`
    <label class="search-control"><input type="search" data-news-search></label>
    <details class="filter-disclosure"><summary>Filters</summary>
      <select data-type-select><option value="all">All content</option><option value="article">Articles</option><option value="video">Videos</option></select>
      <select data-topic-select><option value="all">All topics</option><option value=".net">.NET</option><option value="architecture">Architecture</option></select>
      <select data-ai-subtopic-select><option value="all">All AI</option><option value="agents">Agents</option></select>
      <select data-relevance-select><option value="all">All coverage</option><option value="dotnet">Building AI with .NET</option></select>
      <select data-language-select><option value="all">All languages</option><option value="en">English</option><option value="es">Spanish</option></select>
      <select data-duration-select><option value="all">Any length</option><option value="medium">2–20 minutes</option></select>
      <select data-format-select><option value="all">All formats</option><option value="tutorial">Tutorial</option></select>
      <button data-type-filter="bookmarks">Saved</button><button data-new-filter hidden><span data-new-count></span>New</button>
      <button data-density-option="compact">Compact</button><button data-density-option="comfortable">Comfortable</button>
    </details>
    <div data-active-filters hidden><div data-filter-chips></div><button data-clear-filters>Clear all</button></div>
    <div data-archive-status hidden><span data-archive-message></span><button data-archive-retry hidden>Retry</button></div>
    <span id="visible-count"></span><span id="rendered-count"></span>
    ${weekly ? '<select data-week-select><option>Loading previous weeks</option></select>' : ""}
    <div id="news-grid" data-archive-url="/archives/test.json" data-page-size="24">
      <article data-news-card data-url="https://example.com/article" data-source="alpha" data-topics=".net" data-content-type="article" data-date="${date}">
        <div class="source-line"><span>Alpha</span></div><h3>Alpha .NET article</h3><button data-bookmark>Save</button>
      </article>
    </div>
    <p id="empty-state" hidden>No stories match.</p>
    <nav data-client-pagination hidden><button data-page-previous>Previous</button><span data-page-status></span><button data-page-next>Next</button></nav>
  `, { url, runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom;
  if (now) {
    const RealDate = window.Date;
    window.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return new RealDate(now).getTime(); }
    };
  }
  const mediaListeners = [];
  window.matchMedia = (query) => {
    const media = { matches: mobile && query.includes("620px"), addEventListener: (_, listener) => mediaListeners.push({ query, media, listener }) };
    return media;
  };
  window.fetch = fetch;
  const warnings = [];
  window.console.warn = (...args) => warnings.push(args);
  scripts.forEach((script) => window.eval(script));
  const select = (selector) => window.document.querySelector(selector);
  const change = (selector, value) => {
    const control = select(selector);
    control.value = value;
    control.dispatchEvent(new window.Event(control.tagName === "INPUT" ? "input" : "change", { bubbles: true }));
  };
  const resize = (mobile) => mediaListeners.forEach(({ query, media, listener }) => {
    media.matches = mobile && query.includes("620px");
    listener(media);
  });
  return { window, select, change, warnings, resize };
}

test("archive failures disclose limited results and retry without losing the search", async (t) => {
  let attempts = 0;
  const { select, change, warnings } = setup(t, {
    fetch: async () => {
      if (++attempts === 1) throw new Error("Offline");
      return response();
    }
  });
  assert.match(select("[data-archive-message]").textContent, /Loading/);
  assert.equal(select("#news-grid").getAttribute("aria-busy"), "true");
  await settle();
  assert.equal(select("[data-archive-status]").hidden, false);
  assert.match(select("[data-archive-message]").textContent, /only stories on this page/);
  assert.equal(select("[data-archive-retry]").hidden, false);
  assert.equal(warnings.length, 1);
  change("[data-news-search]", "Beta");
  select("[data-archive-retry]").click();
  assert.equal(select("[data-archive-retry]").disabled, true);
  await settle();
  assert.equal(attempts, 2);
  assert.equal(select("[data-archive-status]").hidden, true);
  assert.equal(select("#news-grid").getAttribute("aria-busy"), "false");
  assert.equal(select("[data-news-search]").value, "Beta");
  assert.match(select("#news-grid").textContent, /Beta architecture/);
  assert.equal(select("#visible-count").textContent, "1");
});

test("HTTP errors and invalid archive responses show retry; an empty archive is valid", async (t) => {
  for (const [name, result, failed] of [
    ["HTTP error", { ok: false, status: 503 }, true],
    ["invalid JSON shape", response({ items: [] }), true],
    ["invalid story", response([null]), true],
    ["empty archive", response([]), false]
  ]) {
    await t.test(name, async (t) => {
      const { select } = setup(t, { fetch: async () => result });
      await settle();
      assert.equal(select("[data-archive-status]").hidden, !failed);
      assert.equal(select("[data-archive-retry]").hidden, !failed);
      if (!failed) assert.equal(select("#empty-state").hidden, false);
    });
  }
});

test("browsers without fetch disclose limited browsing without offering a broken retry", (t) => {
  const { select } = setup(t, { fetch: null });
  assert.equal(select("[data-archive-status]").hidden, false);
  assert.match(select("[data-archive-message]").textContent, /unavailable in this browser/);
  assert.equal(select("[data-archive-retry]").hidden, true);
});

test("mobile search works while filters are collapsed and chips remain accessible", async (t) => {
  const { select, change } = setup(t, { mobile: true });
  await settle();
  assert.equal(select(".filter-disclosure").open, false);
  assert.equal(select("[data-news-search]").closest("details"), null);
  change("[data-news-search]", "Beta");
  assert.equal(select("#visible-count").textContent, "1");
  assert.match(select("[data-filter-chips]").textContent, /Search: Beta/);
  assert.equal(select("[data-active-filters]").closest("details"), null);
  select('[data-remove-filter="search"]').click();
  assert.equal(select("#visible-count").textContent, "3");
  assert.equal(select("[data-news-search]").value, "");
});

test("desktop filters start collapsed and preserve the reader's choice across viewport changes", async (t) => {
  const { select, resize } = setup(t);
  await settle();
  const disclosure = select(".filter-disclosure");
  assert.equal(disclosure.open, false);
  select(".filter-disclosure > summary").click();
  assert.equal(disclosure.open, true);
  resize(true);
  assert.equal(disclosure.open, true);
  select(".filter-disclosure > summary").click();
  assert.equal(disclosure.open, false);
  resize(false);
  assert.equal(disclosure.open, false);
});

test("chips remove individual filters and clear all preserves bookmarks and layout", async (t) => {
  const { window, select, change } = setup(t);
  await settle();
  change("[data-news-search]", "Alpha");
  for (const [key, value] of [
    ["type", "video"], ["topic", ".net"], ["ai-subtopic", "agents"],
    ["relevance", "dotnet"], ["language", "en"], ["duration", "medium"], ["format", "tutorial"]
  ]) change(`[data-${key}-select]`, value);
  assert.equal(select("#visible-count").textContent, "1");
  assert.equal(select("[data-filter-chips]").childElementCount, 8);
  select('[data-remove-filter="topic"]').click();
  assert.equal(select("[data-topic-select]").value, "all");
  assert.equal(select("[data-language-select]").value, "en");
  assert.equal(select("[data-news-search]").value, "Alpha");
  select("[data-new-filter]").click();
  assert.equal(select("[data-new-filter]").getAttribute("aria-pressed"), "true");
  select('[data-remove-filter="new"]').click();
  assert.equal(select("[data-new-filter]").getAttribute("aria-pressed"), "false");
  select("[data-bookmark]").click();
  select('[data-density-option="compact"]').click();
  select("[data-hide-source]").click();
  assert.equal(select("#visible-count").textContent, "0");
  assert.match(select('[data-remove-filter="source"]').textContent, /Hidden source: Alpha/);
  select('[data-remove-filter="source"]').click();
  assert.equal(select("#visible-count").textContent, "1");
  select("[data-hide-source]").click();
  select("[data-clear-filters]").click();
  assert.equal(select("#visible-count").textContent, "3");
  assert.equal(select("[data-active-filters]").hidden, true);
  assert.equal(select("[data-news-search]").value, "");
  assert.equal(select("[data-type-select]").value, "all");
  assert.equal(select("[data-relevance-select]").value, "all");
  assert.equal(select("#news-grid").classList.contains("is-compact"), true);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("newsBookmarks")), ["https://example.com/video"]);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("newsHiddenSources")), []);
});

test("removing requested filters before retry does not restore stale URL preferences", async (t) => {
  let finish;
  const { select, change, window } = setup(t, {
    url: "https://example.org/?topic=.net&language=en",
    fetch: () => new Promise((resolve) => { finish = resolve; })
  });
  select("[data-clear-filters]").click();
  change("[data-news-search]", '<img src=x onerror="alert(1)">');
  assert.equal(select("[data-filter-chips]").querySelector("img"), null);
  select('[data-remove-filter="search"]').click();
  finish(response());
  await settle();
  assert.equal(window.location.search, "");
  assert.equal(select("[data-language-select]").value, "all");
  assert.equal(select("#visible-count").textContent, "3");
});

test("removing the saved-stories chip restores the previous type without deleting bookmarks", async (t) => {
  const { select, change, window } = setup(t);
  await settle();
  select("[data-bookmark]").click();
  change("[data-type-select]", "video");
  select('[data-type-filter="bookmarks"]').click();
  assert.equal(select("[data-type-select]").value, "all");
  assert.match(select("#news-grid").textContent, /Alpha .NET article/);
  select('[data-remove-filter="type"]').click();
  assert.equal(select("[data-type-select]").value, "video");
  assert.match(select("#news-grid").textContent, /Alpha .NET tutorial/);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("newsBookmarks")), ["https://example.com/article"]);
});

test("weekly archive omits the current UTC week and opens on the newest previous week", async (t) => {
  const items = [
    ["Current week", "2026-12-21T00:00:00Z"],
    ["Previous week", "2026-12-20T23:59:59Z"],
    ["Older week", "2026-12-13T12:00:00Z"],
    ["Local Monday, previous UTC week", "2026-12-21T00:30:00+02:00"],
    ["Local Sunday, current UTC week", "2026-12-20T23:30:00-02:00"],
    ["Future week", "2026-12-28T00:00:00Z"]
  ].map(([title, date], index) => ({ ...stories[0], title, date, link: `https://example.com/week-${index}` }));
  const { select, change } = setup(t, {
    weekly: true, now: "2026-12-21T01:00:00Z",
    url: "https://example.org/digest/?week=2026-12-21",
    fetch: async () => response(items)
  });
  await settle();
  const weeks = select("[data-week-select]");
  assert.deepEqual(Array.from(weeks.options, (option) => option.value), ["2026-12-14", "2026-12-07"]);
  assert.equal(weeks.value, "2026-12-14");
  assert.equal(select("#visible-count").textContent, "2");
  assert.doesNotMatch(select("#news-grid").textContent, /Current week|Future week|current UTC week/);
  change("[data-week-select]", "2026-12-07");
  assert.equal(select("#visible-count").textContent, "1");
  assert.match(select("#news-grid").textContent, /Older week/);
  select("[data-clear-filters]").click();
  assert.equal(weeks.value, "2026-12-07");
});

test("an archive containing only current-week stories does not fall back to showing them", async (t) => {
  const { select } = setup(t, {
    weekly: true, now: "2026-12-21T01:00:00Z",
    fetch: async () => response([{ ...stories[0], date: "2026-12-21T00:00:00Z" }])
  });
  await settle();
  assert.equal(select("[data-week-select]").disabled, true);
  assert.match(select("[data-week-select]").textContent, /No previous weeks available/);
  assert.equal(select("#visible-count").textContent, "0");
  assert.equal(select("#empty-state").hidden, false);
});

test("story actions escape card clipping and stay inside desktop and mobile viewports", async (t) => {
  for (const [width, height, anchor] of [
    [320, 480, { right: 315, top: 30, bottom: 54 }],
    [1440, 800, { right: 1390, top: 760, bottom: 784 }]
  ]) {
    await t.test(`${width}px viewport`, async (t) => {
      const { window, select } = setup(t);
      await settle();
      Object.defineProperty(window, "innerWidth", { value: width });
      Object.defineProperty(window, "innerHeight", { value: height });
      const control = select(".share-control");
      const summary = control.querySelector("summary");
      const menu = control.querySelector(".share-menu");
      summary.getBoundingClientRect = () => anchor;
      menu.getBoundingClientRect = () => ({ width: 288, height: 360 });
      await openStoryActions(control);
      assert.equal(menu.parentElement, window.document.body);
      assert.equal(menu.classList.contains("share-menu--floating"), true);
      const left = Number.parseFloat(menu.style.left);
      const top = Number.parseFloat(menu.style.top);
      assert.ok(left >= 16 && left + 288 <= width - 16);
      assert.ok(top >= 16 && top + 360 <= height - 16);
      assert.equal(window.document.activeElement, menu.querySelector("[data-copy-link]"));
      assert.equal(summary.getAttribute("aria-controls"), menu.id);
      window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      assert.equal(control.open, false);
      assert.equal(menu.parentElement, control);
      assert.equal(window.document.activeElement, summary);
      await openStoryActions(control);
      menu.querySelector("[data-close-share]").click();
      assert.equal(control.open, false);
      assert.equal(menu.parentElement, control);
    });
  }
});

test("only one story popover stays open and its hide-source action keeps the correct owner", async (t) => {
  const { select, window } = setup(t);
  await settle();
  const controls = window.document.querySelectorAll(".share-control");
  await openStoryActions(controls[0]);
  await openStoryActions(controls[2]);
  assert.equal(controls[0].open, false);
  assert.equal(window.document.querySelectorAll(".share-menu--floating").length, 1);
  const menu = select(".share-menu--floating");
  assert.match(menu.querySelector("[data-hide-source]").textContent, /Beta/);
  menu.querySelector("[data-hide-source]").click();
  assert.deepEqual(JSON.parse(window.localStorage.getItem("newsHiddenSources")), ["beta"]);
  assert.equal(select("#visible-count").textContent, "2");
  assert.equal(window.document.querySelector(".share-menu--floating"), null);
});

test("copy feedback preserves its icon and closes only its originating popover", async (t) => {
  for (const copied of [true, false]) {
    await t.test(copied ? "success" : "failure", async (t) => {
      const { window, select } = setup(t);
      await settle();
      const control = select(".share-control");
      await openStoryActions(control);
      const menu = select(".share-menu--floating");
      const button = menu.querySelector("[data-copy-link]");
      const icon = button.querySelector("svg");
      const timers = [];
      const setTimeout = window.setTimeout.bind(window);
      window.setTimeout = (callback, delay) => {
        if (delay < 800) return setTimeout(callback, delay);
        timers.push({ callback, delay });
        return timers.length;
      };
      Object.defineProperty(window, "isSecureContext", { value: true });
      let copiedUrl;
      Object.defineProperty(window.navigator, "clipboard", {
        value: { writeText: async (url) => { copiedUrl = url; if (!copied) throw new Error("Clipboard denied"); } }
      });
      window.document.execCommand = () => false;
      button.click();
      await settle();
      assert.equal(copiedUrl, stories[0].link);
      assert.equal(button.querySelector("[data-action-label]").textContent, copied ? "Copied" : "Copy failed");
      assert.equal(button.querySelector("svg"), icon);
      assert.equal(control.open, true);
      if (copied) {
        const nextControl = window.document.querySelectorAll(".share-control")[1];
        await openStoryActions(nextControl);
        timers.find((timer) => timer.delay === 800).callback();
        assert.equal(nextControl.open, true);
      }
      timers.find((timer) => timer.delay === 1500).callback();
      assert.equal(button.querySelector("[data-action-label]").textContent, "Copy link");
      assert.equal(button.querySelector("svg"), icon);
    });
  }
});

test("outside clicks and filtering close detached menus without leaving orphan popovers", async (t) => {
  const { select, change, window } = setup(t);
  await settle();
  const control = select(".share-control");
  await openStoryActions(control);
  window.document.body.click();
  assert.equal(control.open, false);
  assert.equal(select(".share-menu--floating"), null);
  await openStoryActions(control);
  change("[data-news-search]", "Beta");
  assert.equal(select(".share-menu--floating"), null);
  assert.match(select("#news-grid").textContent, /Beta architecture/);
});
