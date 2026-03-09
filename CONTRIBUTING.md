# Contributing / 贡献指南

> **English**: Welcome to the lobster tank! 🦞  
> **中文**: 欢迎来到小龙虾缸！

## Quick Links / 快速链接

| English | 中文 |
|---------|------|
| [GitHub](https://github.com/openclaw/openclaw) | GitHub |
| [Vision](VISION.md) | 愿景 |
| [Discord](https://discord.gg/qkhbAGHRBT) | Discord |

---

## How to Contribute / 如何贡献

| English | 中文 |
|---------|------|
| **Bugs & small fixes** → Open a PR! | **Bug修复和小修复** → 直接提交PR！ |
| **New features / architecture** → Start a [GitHub Discussion](https://github.com/openclaw/openclaw/discussions) or ask in Discord first | **新功能/架构** → 先在GitHub讨论区或Discord询问 |
| **Questions** → Discord [#help](https://discord.com/channels/1456350064065904867/1459642797895319552) | **问题** → Discord #help 频道 |

---

## Before You PR / 提交PR前

- [ ] Test locally with your OpenClaw instance / 在本地测试
- [ ] Run tests: `pnpm build && pnpm check && pnpm test` / 运行测试
- [ ] Ensure CI checks pass / 确保CI检查通过
- [ ] Keep PRs focused (one thing per PR) / 保持PR聚焦（一个PR只做一件事）
- [ ] Describe what & why / 说明做了什么和为什么
- [ ] **Include screenshots** — for UI or visual changes / **包含截图** — UI或可视化更改

---

## Development Commands / 开发命令

```bash
# Install dependencies / 安装依赖
pnpm install

# Build the project / 构建项目
pnpm build

# Run type check / 类型检查
pnpm tsgo

# Run tests / 运行测试
pnpm test

# Format code / 代码格式化
pnpm format

# Run lint check / Lint检查
pnpm check
```

---

## Control UI Decorators / Control UI 装饰器

| English | 中文 |
|---------|------|
| The Control UI uses Lit with **legacy** decorators | Control UI 使用 Lit 的**传统**装饰器 |
| When adding reactive fields, keep the legacy style | 添加响应式字段时，请保持传统风格 |

```ts
@state() foo = "bar";
@property({ type: Number }) count = 0;
```

---

## AI/Vibe-Coded PRs Welcome! 🤖 / 欢迎AI辅助开发！

| English | 中文 |
|---------|------|
| Built with Codex, Claude, or other AI tools? **Awesome - just mark it!** | 使用Codex、Claude或其他AI工具构建？**太棒了——请标记出来！** |

Please include in your PR / 请在PR中包含：

- [ ] Mark as AI-assisted in the PR title or description / 在PR标题或描述中标记AI辅助
- [ ] Note the degree of testing (untested / lightly tested / fully tested) / 说明测试程度
- [ ] Include prompts or session logs if possible / 如果可以的话，包含提示词或会话日志
- [ ] Confirm you understand what the code does / 确认您理解代码的作用

AI PRs are first-class citizens here. We just want transparency so reviewers know what to look for.  
AI PR在这里是一等公民。我们只是希望透明，这样审阅者知道要关注什么。

---

## Current Focus & Roadmap / 当前重点与路线图

We are currently prioritizing: / 我们目前优先考虑：

| Focus | 重点 |
|-------|------|
| **Stability**: Fixing edge cases in channel connections | **稳定性**：修复频道连接中的边缘情况 |
| **UX**: Improving the onboarding wizard and error messages | **用户体验**：改进入门向导和错误信息 |
| **Skills**: Community hub for skills | **技能**：社区技能中心 |
| **Performance**: Optimizing token usage and compaction logic | **性能**：优化token使用和压缩逻辑 |

Check the [GitHub Issues](https://github.com/openclaw/openclaw/issues) for "good first issue" labels!  
查看GitHub Issues中的"good first issue"标签！

---

## Report a Vulnerability / 报告安全漏洞

| English | 中文 |
|---------|------|
| We take security reports seriously | 我们认真对待安全报告 |
| Report vulnerabilities to the repository where the issue lives | 向问题所在的仓库报告漏洞 |

- **Core CLI and gateway** — [openclaw/openclaw](https://github.com/openclaw/openclaw)
- **macOS desktop app** — [openclaw/openclaw](https://github.com/openclaw/openclaw) (apps/macos)
- **iOS app** — [openclaw/openclaw](https://github.com/openclaw/openclaw) (apps/ios)
- **Android app** — [openclaw/openclaw](https://github.com/openclaw/openclaw) (apps/android)
- **ClawHub** — [openclaw/clawhub](https://github.com/openclaw/clawhub)
- **Trust and threat model** — [openclaw/trust](https://github.com/openclaw/trust)

For issues that don't fit a specific repo, or if you're unsure, email **security@openclaw.ai**  
对于不属于特定仓库的问题，或如果您不确定，请发送邮件至 **security@openclaw.ai**

### Required in Reports / 报告中需要包含

1. **Title** / 标题
2. **Severity Assessment** / 严重程度评估
3. **Impact** / 影响
4. **Affected Component** / 受影响的组件
5. **Technical Reproduction** / 技术复现步骤
6. **Demonstrated Impact** / 展示的影响
7. **Environment** / 环境
8. **Remediation Advice** / 修复建议

---

## License / 许可证

MIT License - See [LICENSE](LICENSE) for details.

---

<p align="center">
  <strong>Built on OpenClaw / 基于 OpenClaw 构建</strong>
</p>
