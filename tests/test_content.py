import glob
import json
import shutil
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import yaml
from bs4 import BeautifulSoup

from common import canonicalize_url, normalize_title, normalize_title_key, parse_yml_files


@unittest.skipUnless(shutil.which("hugo"), "Hugo is required to render share links")
class ShareLinkTests(unittest.TestCase):
    def test_rendered_share_links_round_trip_urls_and_titles(self):
        stories = [
            ("post", "C# + .NET: RAG & agents", "https://example.com/c%23?tag=.NET&next=a%2Bb#setup", "https://0.gravatar.com/avatar/abc"),
            ("videos", 'Caf\u00e9: "tips" + 100%', "https://example.com/watch?v=abc&title=caf%C3%A9", "https://i.ytimg.com/vi/abc/hqdefault.jpg"),
            ("post", "A genuine cover", "https://example.com/cover", "https://example.com/images/article.jpg"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "hugo.toml").write_text(
                'baseURL = "https://example.org/"\n', encoding="utf-8"
            )
            partials = site / "layouts" / "partials"
            partials.mkdir(parents=True)
            shutil.copyfile(
                "site/dotnetramblings/layouts/partials/news-card.html",
                partials / "news-card.html",
            )
            shutil.copyfile(
                "site/dotnetramblings/layouts/partials/story-thumbnail.html",
                partials / "story-thumbnail.html",
            )
            (site / "layouts" / "index.html").write_text(
                '{{ range site.RegularPages }}{{ partial "news-card" (dict "page" .) }}{{ end }}',
                encoding="utf-8",
            )
            for index, (section, title, link, thumbnail) in enumerate(stories):
                content = site / "content" / section
                content.mkdir(parents=True, exist_ok=True)
                metadata = {
                    "title": title, "link": link, "date": "2026-12-17",
                    "thumbnail": thumbnail, "fallbackThumbnail": "images/topics/dotnet.svg",
                }
                (content / f"story-{index}.md").write_text(
                    f"---\n{json.dumps(metadata)}\n---\nA technical summary.",
                    encoding="utf-8",
                )
            result = subprocess.run(
                ["hugo", "--source", str(site), "--environment", "development"],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            html = BeautifulSoup(
                (site / "public" / "index.html").read_text(encoding="utf-8"),
                "html.parser",
            )
            cards = {card["data-url"]: card for card in html.select("[data-news-card]")}
            for _, title, link, thumbnail in stories:
                with self.subTest(title=title):
                    shares = {
                        anchor.select_one("span:not([aria-hidden])").get_text(): parse_qs(urlsplit(anchor["href"]).query)
                        for anchor in cards[link].select(".share-menu a")
                    }
                    self.assertEqual(shares["LinkedIn"], {"url": [link]})
                    self.assertEqual(shares["X"], {"url": [link], "text": [title]})
                    self.assertEqual(shares["Email"], {"subject": [title], "body": [link]})
                    expected_image = "/images/topics/dotnet.svg" if "gravatar.com" in thumbnail else thumbnail
                    self.assertEqual(cards[link].select_one("img")["src"], expected_image)
                    menu = cards[link].select_one(".share-menu")
                    self.assertEqual(menu.select_one(".share-menu__header strong").get_text(), "Story actions")
                    self.assertTrue(menu.select_one(":scope > button").has_attr("data-copy-link"))
                    self.assertIsNotNone(menu.select_one(".share-menu__source [data-hide-source]"))


@unittest.skipUnless(shutil.which("hugo"), "Hugo is required to build discovery archives")
class DiscoveryArchiveTests(unittest.TestCase):
    def test_scoped_archives_preserve_search_metadata_and_refresh_fingerprints(self):
        stories = [
            {"title": "Old .NET AI article", "contentType": "article", "topics": [".NET", "AI"]},
            {"title": "General AI video", "contentType": "video", "topics": ["AI"]},
            {"title": "Azure video", "contentType": "video", "topics": ["Azure"]},
        ]
        for story in stories:
            story.update({
                "link": f"https://example.com/{len(story['title'])}",
                "date": "2026-07-01T00:00:00Z",
                "summary": "Searchable details " * 40,
                "author": "Example author",
                "sourceUrl": "https://example.com",
                "rank": 1,
                "whyItMatters": "Not displayed",
            })
        stories[0].update({
            "thumbnail": "https://avatars.githubusercontent.com/u/123",
            "fallbackThumbnail": "images/topics/dotnet.svg",
        })
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "hugo.toml").write_text('baseURL = "https://example.org/"\n')
            (site / "static").mkdir()
            archive_path = site / "static" / "archive.json"
            archive_path.write_text(json.dumps(stories), encoding="utf-8")
            partials = site / "layouts" / "partials"
            partials.mkdir(parents=True)
            shutil.copyfile(
                "site/dotnetramblings/layouts/partials/discovery-archive.html",
                partials / "discovery-archive.html",
            )
            shutil.copyfile(
                "site/dotnetramblings/layouts/partials/story-thumbnail.html",
                partials / "story-thumbnail.html",
            )
            scopes = [("home", ""), ("videos", ""), ("topic", "AI"), ("topic", "Testing"), ("all", "")]
            (site / "layouts" / "index.html").write_text(
                "".join(
                    f'<a href="{{{{ partial "discovery-archive" (dict "scope" "{scope}" "topic" "{topic}") }}}}">{scope}:{topic}</a>'
                    for scope, topic in scopes
                ),
                encoding="utf-8",
            )
            def build():
                result = subprocess.run(["hugo", "--source", str(site)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                html = BeautifulSoup((site / "public" / "index.html").read_text(), "html.parser")
                return {anchor.get_text(): anchor["href"] for anchor in html.select("a")}

            links = build()
            expected = {"home:": [0, 2], "videos:": [1, 2], "topic:AI": [0, 1], "topic:Testing": [], "all:": [0, 1, 2]}
            for scope, indices in expected.items():
                with self.subTest(scope=scope):
                    resource = (site / "public").joinpath(*urlsplit(links[scope]).path.lstrip("/").split("/"))
                    items = json.loads(resource.read_text(encoding="utf-8"))
                    expected_items = [
                        {key: value for key, value in stories[index].items() if key not in {"sourceUrl", "rank", "whyItMatters"}}
                        for index in indices
                    ]
                    for item in expected_items:
                        if "thumbnail" in item:
                            item["thumbnail"] = item["fallbackThumbnail"]
                    self.assertEqual(items, expected_items)
            stories[0]["summary"] += " Updated."
            archive_path.write_text(json.dumps(stories), encoding="utf-8")
            updated_links = build()
            self.assertNotEqual(links["home:"], updated_links["home:"])
            self.assertEqual(links["videos:"], updated_links["videos:"])

    def test_search_and_filter_feedback_are_outside_the_disclosure(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "hugo.toml").write_text('baseURL = "https://example.org/"\n')
            partials = site / "layouts" / "partials"
            partials.mkdir(parents=True)
            shutil.copyfile(
                "site/dotnetramblings/layouts/partials/discovery-controls.html",
                partials / "discovery-controls.html",
            )
            (site / "layouts" / "index.html").write_text(
                '{{ partial "discovery-controls" (dict "label" "Filters" "showAISubtopics" true) }}',
                encoding="utf-8",
            )
            result = subprocess.run(["hugo", "--source", str(site)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            html = BeautifulSoup((site / "public" / "index.html").read_text(), "html.parser")
            self.assertEqual(len(html.select("[data-news-search]")), 1)
            self.assertFalse(html.select_one(".filter-disclosure").has_attr("open"))
            self.assertEqual(html.select_one("[data-relevance-select] option[selected]")["value"], "all")
            for selector in ("[data-news-search]", "[data-active-filters]", "[data-archive-status]"):
                with self.subTest(selector=selector):
                    self.assertIsNone(html.select_one(selector).find_parent("details"))
            self.assertIsNotNone(html.select_one("[data-clear-filters]"))
            self.assertIsNotNone(html.select_one("[data-archive-retry]"))

    def test_weekly_fallback_and_structured_data_show_the_previous_calendar_week(self):
        now = datetime.now(timezone.utc)
        monday = now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=now.weekday())
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "hugo.toml").write_text('baseURL = "https://example.org/"\ntitle = "Test"\n')
            partials = site / "layouts" / "partials"
            partials.mkdir(parents=True)
            for name in ("week-start", "news-card", "story-thumbnail", "discovery-controls", "discovery-archive", "seo-structured-data"):
                shutil.copyfile(
                    f"site/dotnetramblings/layouts/partials/{name}.html",
                    partials / f"{name}.html",
                )
            (site / "layouts" / "_default").mkdir()
            (site / "layouts" / "_default" / "baseof.html").write_text(
                '<html><head>{{ partial "seo-structured-data" . }}</head><body>{{ block "main" . }}{{ end }}</body></html>',
                encoding="utf-8",
            )
            (site / "layouts" / "digest").mkdir()
            shutil.copyfile("site/dotnetramblings/layouts/digest/list.html", site / "layouts" / "digest" / "list.html")
            (site / "content" / "digest").mkdir(parents=True)
            (site / "content" / "digest" / "_index.md").write_text('---\ntitle: Weekly archive\n---\n')
            content = site / "content" / "post"
            content.mkdir()
            for title, date in (("Current week", now), ("Previous week", monday - timedelta(days=1)), ("Older week", monday - timedelta(days=8))):
                metadata = {
                    "title": title, "date": date.isoformat(), "link": f"https://example.com/{title.replace(' ', '-')}",
                    "topics": [".NET"], "contentType": "article",
                }
                (content / f"{title.replace(' ', '-')}.md").write_text(
                    f"---\n{json.dumps(metadata)}\n---\nSummary",
                    encoding="utf-8",
                )
            (site / "static").mkdir()
            (site / "static" / "archive.json").write_text("[]")
            result = subprocess.run(["hugo", "--source", str(site)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            html = BeautifulSoup((site / "public" / "digest" / "index.html").read_text(encoding="utf-8"), "html.parser")
            self.assertEqual([card.get_text(strip=True) for card in html.select(".news-card h3")], ["Previous week"])
            graph = json.loads(html.select_one('script[type="application/ld+json"]').string)
            self.assertEqual([item["name"] for item in graph["@graph"][0]["itemListElement"]], ["Previous week"])


class GeneratedContentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = parse_yml_files(glob.glob("./data/*.yml"))
        cls.source_ids = {source["id"] for source in cls.sources}

    def test_sources_have_absolute_urls(self):
        for source in self.sources:
            with self.subTest(source=source["id"]):
                self.assertRegex(source["feed"], r"^https?://")
                self.assertRegex(source["website"], r"^https?://")

    def test_generated_content_has_valid_metadata_and_unique_urls(self):
        urls = set()
        files = list(Path("site/dotnetramblings/content/post").rglob("*.md"))
        files += list(Path("site/dotnetramblings/content/videos").rglob("*.md"))
        self.assertGreater(len(files), 0)

        for path in files:
            with self.subTest(path=path):
                text = path.read_text(encoding="utf-8")
                _, front_matter, _ = text.split("---", 2)
                metadata = yaml.safe_load(front_matter)
                for field in (
                    "title",
                    "date",
                    "link",
                    "canonicalUrl",
                    "source",
                    "sourceId",
                    "contentType",
                    "topics",
                    "thumbnail",
                    "fallbackThumbnail",
                ):
                    self.assertIn(field, metadata)
                self.assertIn(metadata["sourceId"], self.source_ids)
                self.assertIn(metadata["contentType"], {"article", "video"})
                self.assertEqual(metadata["title"], normalize_title(metadata["title"]))
                self.assertTrue(metadata["topics"])
                fallback = Path("site/dotnetramblings/static") / metadata["fallbackThumbnail"]
                self.assertTrue(fallback.is_file(), fallback)
                canonical_url = canonicalize_url(metadata["canonicalUrl"])
                self.assertNotIn(canonical_url, urls)
                urls.add(canonical_url)

                if metadata["contentType"] == "video":
                    self.assertRegex(
                        metadata["thumbnail"],
                        r"^https://i\.ytimg\.com/vi/[^/]+/hqdefault(?:_live)?\.jpg$",
                    )

    def test_archive_contains_every_current_content_item(self):
        archive_items = json.loads(
            Path("site/dotnetramblings/static/archive.json").read_text(encoding="utf-8")
        )
        archive_urls = {
            canonicalize_url(item["link"])
            for item in archive_items
        }
        content_urls = set()
        roots = (
            Path("site/dotnetramblings/content/post"),
            Path("site/dotnetramblings/content/videos"),
        )
        for root in roots:
            for path in root.rglob("*.md"):
                _, front_matter, _ = path.read_text(encoding="utf-8").split("---", 2)
                metadata = yaml.safe_load(front_matter)
                content_urls.add(canonicalize_url(metadata["canonicalUrl"]))
        self.assertTrue(content_urls.issubset(archive_urls))

    def test_archive_video_titles_are_unique_within_seven_days(self):
        archive_items = json.loads(
            Path("site/dotnetramblings/static/archive.json").read_text(encoding="utf-8")
        )
        videos = sorted(
            (item for item in archive_items if item["contentType"] == "video"),
            key=lambda item: item["date"],
            reverse=True,
        )
        seen = {}
        for video in videos:
            key = normalize_title_key(video["title"])
            published = datetime.fromisoformat(video["date"].replace("Z", "+00:00"))
            with self.subTest(title=video["title"]):
                for existing in seen.get(key, []):
                    self.assertGreater(
                        abs(published - existing).total_seconds(),
                        7 * 24 * 60 * 60,
                    )
            seen.setdefault(key, []).append(published)

    def test_ai_archive_items_have_subtopic_metadata(self):
        archive_items = json.loads(
            Path("site/dotnetramblings/static/archive.json").read_text(encoding="utf-8")
        )
        ai_items = [item for item in archive_items if "AI" in item["topics"]]
        self.assertGreater(len(ai_items), 0)
        for item in ai_items:
            with self.subTest(title=item["title"]):
                self.assertIn("aiSubtopics", item)
                self.assertIsInstance(item["aiSubtopics"], list)

    def test_ai_release_data_is_valid_and_bounded(self):
        releases = json.loads(
            Path("site/dotnetramblings/data/ai_releases.json").read_text(
                encoding="utf-8"
            )
        )
        self.assertGreater(len(releases), 0)
        product_counts = {}
        identifiers = set()
        for release in releases:
            with self.subTest(release=release["id"]):
                self.assertNotIn(release["id"], identifiers)
                identifiers.add(release["id"])
                self.assertRegex(release["sourceUrl"], r"^https://github\.com/")
                self.assertIn(
                    release["changeType"],
                    {
                        "sdk-release",
                        "major-release",
                        "breaking-change",
                        "deprecation",
                        "security",
                    },
                )
                product_counts[release["product"]] = (
                    product_counts.get(release["product"], 0) + 1
                )
        self.assertTrue(all(count <= 24 for count in product_counts.values()))

    def test_community_pulse_data_is_valid_deduplicated_and_capped(self):
        items = json.loads(
            Path("site/dotnetramblings/data/community_pulse.json").read_text(
                encoding="utf-8"
            )
        )
        self.assertGreater(len(items), 0)
        identifiers = set()
        external_urls = set()
        daily_counts = {}
        for item in items:
            with self.subTest(item=item["id"]):
                self.assertNotIn(item["id"], identifiers)
                self.assertNotIn(item["externalUrl"], external_urls)
                identifiers.add(item["id"])
                external_urls.add(item["externalUrl"])
                self.assertIn(item["platform"], {"bluesky", "mastodon"})
                self.assertRegex(item["postUrl"], r"^https://")
                self.assertRegex(item["externalUrl"], r"^https?://")
                self.assertTrue(item["excerpt"])
                self.assertTrue(item["topics"])
                day = item["publishedAt"][:10]
                key = (item["identityId"], day)
                daily_counts[key] = daily_counts.get(key, 0) + 1
        self.assertTrue(all(count <= 2 for count in daily_counts.values()))


if __name__ == "__main__":
    unittest.main()
