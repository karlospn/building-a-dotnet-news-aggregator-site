---
title: 'Where to split large models across GPU nodes, Part 1: Training'
date: '2026-12-17T16:07:20+00:00'
link: https://aws.amazon.com/blogs/machine-learning/where-to-split-large-models-across-gpu-nodes-part-1-training
canonicalUrl: https://aws.amazon.com/blogs/machine-learning/where-to-split-large-models-across-gpu-nodes-part-1-training
source: AWS Machine Learning Blog
sourceId: aws-ml-blog
sourceUrl: https://aws.amazon.com/blogs/machine-learning
author: Andrew Smith
contentType: article
topics:
- AWS
tags:
- AWS
thumbnail: https://d2908q01vomqb2.cloudfront.net/f1f836cb4ea6efb2a0b1b99f41ad8b103eff4b59/2026/12/07/ML-21378-part1-featured-image.png
fallbackThumbnail: images/aws.png
readingMinutes: 20
language: en
languageInferred: true
aiRelevance: general
rank: 64
featured: false
whyItMatters: Worth a read for developers following AWS.
showShare: false
showReadTime: false
---
When a multi-node training job splits a model across GPUs the wrong way, it can lose nearly half its throughput to the network. In this first of two posts, you build a placement-aware workflow for multi-node training on Amazon EKS and SageMaker HyperPod: verify your EFA transport, read the network topology, choose the layout, order ranks, and schedule for placement.

- Worth a read for developers following AWS.
- Link to article: https://aws.amazon.com/blogs/machine-learning/where-to-split-large-models-across-gpu-nodes-part-1-training