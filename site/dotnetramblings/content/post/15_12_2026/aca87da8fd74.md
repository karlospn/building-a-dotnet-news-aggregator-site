---
title: Set Timeouts or Watch It Hang
date: '2026-12-15T00:00:00+00:00'
link: https://irina.codes/set-timeouts-or-watch-it-hang
canonicalUrl: https://irina.codes/set-timeouts-or-watch-it-hang
source: Irina Dominte
sourceId: irina-dominte
sourceUrl: https://irina.codes/
author: Irina Dominte
contentType: article
topics:
- General
tags:
- General
thumbnail: https://irina.codes/img/posts/2026/four-timeout-types.png
fallbackThumbnail: images/topics/general.svg
readingMinutes: 7
language: en
languageInferred: true
aiRelevance: general
rank: 65
featured: true
whyItMatters: Worth a read for developers following General.
showShare: false
showReadTime: false
---
Waiting forever is a liability. HttpClient.Timeout defaults to 100 seconds. Google's SRE book uses a 100-second deadline as its worked example of how a service kills itself. Ten servers, a hundred worker threads each, and 5% of requests that never finish. Those 5% consume 5,000 threads' worth of capacity out of 1,000 available. The frontend ends up serving 19.6% of requests. A 5% problem becomes an 80.4% error rate .…

- Worth a read for developers following General.
- Link to article: https://irina.codes/set-timeouts-or-watch-it-hang