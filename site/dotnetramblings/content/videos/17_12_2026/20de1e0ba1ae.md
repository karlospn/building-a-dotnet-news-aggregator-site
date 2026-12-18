---
title: How do I make sure that a CodeDeploy agent runs on my EC2 instance provisioned by CloudFormation?
date: '2026-12-17T19:00:05Z'
link: https://www.youtube.com/watch?v=PJ4dD5WHQIE
canonicalUrl: https://www.youtube.com/watch?v=PJ4dD5WHQIE
source: AWS Youtube Channel
sourceId: aws-youtube
sourceUrl: https://www.youtube.com/@amazonwebservices
contentType: video
topics:
- AI
- AWS
tags:
- AI
- AWS
aiSubtopics:
- Agents
thumbnail: https://i.ytimg.com/vi/PJ4dD5WHQIE/hqdefault.jpg
fallbackThumbnail: images/youtube.png
duration: '3:52'
language: en
languageInferred: false
durationSeconds: 232
videoFormat: tutorial
aiRelevance: general
rank: 69
featured: true
whyItMatters: Worth a watch for developers following AI and AWS.
showShare: false
showReadTime: false
---
When an Amazon EC2 instance that CloudFormation provisions doesn't have the CodeDeploy agent running, your deployments can fail. Suyash shows how to configure a CloudFormation template that installs the agent with cfn-init, waits for a success signal, and creates the deployment group only after the instance is ready. 0:00 Introduction 0:20 Add AWS::CloudFormation::Init metadata 1:05 Invoke cfn-init in UserData 1:38…

- Worth a watch for developers following AI and AWS.
- Link to video: https://www.youtube.com/watch?v=PJ4dD5WHQIE