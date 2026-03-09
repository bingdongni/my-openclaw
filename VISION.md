# Vision / 愿景

> **English**: This document explains the current state and direction of the project.  
> **中文**: 本文档阐述了项目的当前状态和发展方向。

---

## OpenClaw Vision / OpenClaw 愿景

> **English**: OpenClaw is the AI that actually does things. It runs on your devices, in your channels, with your rules.  
> **中文**: OpenClaw 是一个真正能做事的人工智能。它运行在您的设备上，通过您的渠道，按照您的规则工作。

---

## Project Overview / 项目概述

| English | 中文 |
|---------|------|
| This document explains the current state and direction of the project. | 本文档阐述了项目的当前状态和发展方向。 |
| We are still early, so iteration is fast. | 我们仍处于早期阶段，所以迭代速度很快。 |
| Project overview and developer docs: [`README.md`](README.md) | 项目概述和开发者文档：[`README.md`](README.md) |
| Contribution guide: [`CONTRIBUTING.md`](CONTRIBUTING.md) | 贡献指南：[`CONTRIBUTING.md`](CONTRIBUTING.md) |

---

## Origin / 项目起源

> **English**: OpenClaw started as a personal playground to learn AI and build something genuinely useful: an assistant that can run real tasks on a real computer. It evolved through several names and shells: Warelay -> Clawdbot -> Moltbot -> OpenClaw.  
> **中文**: OpenClaw 最初是一个个人学习AI和构建真正有用东西的游乐场：一个可以在真实计算机上运行真实任务的助手。它经历了几次更名：Warelay -> Clawdbot -> Moltbot -> OpenClaw。

---

## Goals / 目标

> **English**: The goal: a personal assistant that is easy to use, supports a wide range of platforms, and respects privacy and security.  
> **中文**: 目标：一个易于使用、支持广泛平台、尊重隐私和安全的个人助手。

---

## Current Focus / 当前重点

### Priority / 优先级

| English | 中文 |
|---------|------|
| Security and safe defaults | 安全和安全的默认设置 |
| Bug fixes and stability | Bug修复和稳定性 |
| Setup reliability and first-run UX | 设置可靠性和首次运行用户体验 |

### Next Priorities / 下一优先级

| English | 中文 |
|---------|------|
| Supporting all major model providers | 支持所有主要模型提供商 |
| Improving support for major messaging channels | 改进对主要消息渠道的支持 |
| Performance and test infrastructure | 性能和测试基础设施 |
| Better computer-use and agent harness capabilities | 更好的计算机使用和代理控制能力 |
| Ergonomics across CLI and web frontend | CLI和Web前端的 ergonomics |
| Companion apps on macOS, iOS, Android, Windows, and Linux | macOS、iOS、Android、Windows和Linux的配套应用 |

---

## Contribution Rules / 贡献规则

| English | 中文 |
|---------|------|
| One PR = one issue/topic. Do not bundle multiple unrelated fixes/features. | 一个PR = 一个问题/主题。不要将多个不相关的修复/功能捆绑在一起。 |
| PRs over ~5,000 changed lines are reviewed only in exceptional circumstances. | 超过约5000行更改的PR只有在特殊情况下才会被审查。 |
| Do not open large batches of tiny PRs at once; each PR has review cost. | 不要一次打开大量微小的PR；每个PR都有审查成本。 |
| For very small related fixes, grouping into one focused PR is encouraged. | 对于非常小的相关修复，鼓励合并到一个专注的PR中。 |

---

## Security / 安全

> **English**: Security in OpenClaw is a deliberate tradeoff: strong defaults without killing capability. The goal is to stay powerful for real work while making risky paths explicit and operator-controlled.  
> **中文**: OpenClaw的安全是一个深思熟虑的权衡：强大的默认设置而不削弱能力。目标是保持强大的实际工作能力，同时使风险路径明确且由操作员控制。

| English | 中文 |
|---------|------|
| Canonical security policy and reporting | 规范的安全策略和报告 |
| [`SECURITY.md`](SECURITY.md) | 安全文档 |
| We prioritize secure defaults, but also expose clear knobs for trusted high-power workflows. | 我们优先考虑安全的默认值，但也为受信任的高功率工作流提供明确的控制旋钮。 |

---

## Plugins & Memory / 插件与记忆

> **English**: OpenClaw has an extensive plugin API. Core stays lean; optional capability should usually ship as plugins.  
> **中文**: OpenClaw有一个广泛的插件API。核心保持精简；可选功能通常应该作为插件发布。

| English | 中文 |
|---------|------|
| Preferred plugin path is npm package distribution plus local extension loading for development. | 首选的插件路径是npm包分发加上本地扩展加载用于开发。 |
| If you build a plugin, host and maintain it in your own repository. | 如果你构建了一个插件，请在您自己的仓库中托管和维护它。 |
| The bar for adding optional plugins to core is intentionally high. | 向核心添加可选插件的门槛故意设得很高。 |
| Plugin docs: [`docs/tools/plugin.md`](docs/tools/plugin.md) | 插件文档 |
| Community plugin listing + PR bar | 社区插件列表 |

Memory is a special plugin slot where only one memory plugin can be active at a time.  
记忆是一个特殊的插件槽，一次只能激活一个记忆插件。

Today we ship multiple memory options; over time we plan to converge on one recommended default path.  
今天我们提供多种记忆选项，随着时间的推移，我们计划收敛到一条推荐的默认路径。

---

### Skills / 技能

| English | 中文 |
|---------|------|
| We still ship some bundled skills for baseline UX. | 我们仍然捆绑了一些技能用于基础用户体验。 |
| New skills should be published to ClawHub first (`clawhub.ai`), not added to core by default. | 新技能应该首先发布到ClawHub (`clawhub.ai`)，而不是默认添加到核心。 |
| Core skill additions should be rare and require a strong product or security reason. | 核心技能添加应该是罕见的，需要强大的产品或安全理由。 |

---

### MCP Support / MCP 支持

> **English**: OpenClaw supports MCP through `mcporter`: https://github.com/steipete/mcporter  
> **中文**: OpenClaw通过`mcporter`支持MCP：https://github.com/steipete/mcporter

| English | 中文 |
|---------|------|
| This keeps MCP integration flexible and decoupled from core runtime | 这使MCP集成保持灵活并与核心运行时解耦 |
| Add or change MCP servers without restarting the gateway | 无需重启网关即可添加或更改MCP服务器 |
| Keep core tool/context surface lean | 保持核心工具/上下文表面精简 |
| Reduce MCP churn impact on core stability and security | 减少MCP变动对核心稳定性和安全性的影响 |
| For now, we prefer this bridge model over building first-class MCP runtime into core | 目前，我们更喜欢这种桥接模型，而不是在核心中构建一级MCP运行时 |

---

### Setup / 设置

> **English**: OpenClaw is currently terminal-first by design. This keeps setup explicit: users see docs, auth, permissions, and security posture up front.  
> **中文**: OpenClaw目前按设计是终端优先。这保持设置明确：用户首先看到文档、认证、权限和安全态势。

| English | 中文 |
|---------|------|
| Long term, we want easier onboarding flows as hardening matures | 长期来看，随着安全加固的成熟，我们希望更简单的入门流程 |
| We do not want convenience wrappers that hide critical security decisions from users | 我们不希望便利的包装器向用户隐藏关键的安全决策 |

---

### Why TypeScript? / 为什么选择TypeScript？

> **English**: OpenClaw is primarily an orchestration system: prompts, tools, protocols, and integrations. TypeScript was chosen to keep OpenClaw hackable by default. It is widely known, fast to iterate in, and easy to read, modify, and extend.  
> **中文**: OpenClaw主要是一个编排系统：提示词、工具、协议和集成。选择TypeScript是为了让OpenClaw默认可被hack。它广为人知，迭代快速，易于阅读、修改和扩展。

---

## What We Will Not Merge (For Now) / 我们暂时不会合并的内容

| English | 中文 |
|---------|------|
| New core skills when they can live on ClawHub | 可以放在ClawHub的新核心技能 |
| Full-doc translation sets for all docs | 所有文档的完整翻译集 |
| Commercial service integrations | 商业服务集成 |
| Wrapper channels around already supported channels | 围绕已支持渠道的包装渠道 |
| First-class MCP runtime in core | 核心中的一级MCP运行时 |
| Agent-hierarchy frameworks | 代理层级框架 |
| Heavy orchestration layers | 重的编排层 |

> **English**: This list is a roadmap guardrail, not a law of physics. Strong user demand and strong technical rationale can change it.  
> **中文**: 这个列表是路线图的护栏，而不是物理定律。强烈的用户需求和强大的技术理由可以改变它。

---

<p align="center">
  <strong>Built on OpenClaw / 基于 OpenClaw 构建</strong>
</p>
