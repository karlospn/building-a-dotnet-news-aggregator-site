---
title: A headless browser written in .NET
date: '2026-12-10T12:00:00+00:00'
link: https://www.meziantou.net/exploring-meziantou-framework-running-a-browser-engine-in-dotnet.htm
canonicalUrl: https://www.meziantou.net/exploring-meziantou-framework-running-a-browser-engine-in-dotnet.htm
source: Meziantou's blog
sourceId: meziantou
sourceUrl: https://www.meziantou.net/
author: Gérald Barré
contentType: article
topics:
- .NET
tags:
- .NET
thumbnail: https://www.meziantou.net/assets/cover-e474fd.jpg?v=496e
fallbackThumbnail: images/dotnet.png
language: en
languageInferred: true
aiRelevance: dotnet
rank: 65
featured: true
whyItMatters: Worth a read for developers following .NET.
showShare: false
showReadTime: false
---
Loading a web page, running its scripts, or taking a screenshot from .NET usually means installing a browser and driving it from another process. What if the browser was a NuGet package? using var engine = new JavaScriptScriptEngine(); using var context = new BrowsingContext(new BrowsingContextOptions { ScriptEngine = engine, RenderingBackend = new ImagingRenderingBackend(), }); var document = await…

- Worth a read for developers following .NET.
- Link to article: https://www.meziantou.net/exploring-meziantou-framework-running-a-browser-engine-in-dotnet.htm