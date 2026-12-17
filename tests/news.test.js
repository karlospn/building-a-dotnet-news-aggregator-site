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

function setup(t, { fetch = async () => response(), mobile = false, url = "https://example.org/" } = {}) {
  const dom = new JSDOM(`
    <label class="search-control"><input type="search" data-news-search></label>
    <details class="filter-disclosure" open><summary>Filters</summary>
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
  window.matchMedia = (query) => ({ matches: mobile && query.includes("620px"), addEventListener() {} });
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
  return { window, select, change, warnings };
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
