# 🦞 My OpenClaw

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge" alt="MIT License"></a>
  <a href="https://github.com/openclaw/openclaw"><img src="https://img.shields.io/badge/Powered_by-OpenClaw-blue.svg?style=for-the-badge" alt="Powered by OpenClaw"></a>
</p>

---

## ⚠️ Important Notice / 重要声明

> **🚨 This project is a fork/derivative of [OpenClaw](https://github.com/openclaw/openclaw)**
> 
> **🚨 本项目是 [OpenClaw](https://github.com/openclaw/openclaw) 的分支/衍生项目**

| English | 中文 |
|---------|------|
| This project is **built upon** the excellent [OpenClaw](https://github.com/openclaw/openclaw) open source project. | 本项目**基于**优秀的 [OpenClaw](https://github.com/openclaw/openclaw) 开源项目开发。 |
| Core code is sourced from the OpenClaw repository. | 核心代码来源于 OpenClaw 仓库。 |
| This derivative may include custom modifications, configurations, or extensions. | 本衍生项目可能包含自定义修改、配置或扩展。 |
| For the original OpenClaw project, please visit: https://github.com/openclaw/openclaw | 原始 OpenClaw 项目请访问：https://github.com/openclaw/openclaw |

---

## 📖 Overview / 项目概述

| English | 中文 |
|---------|------|
| A universal AI gateway built on OpenClaw, supporting all AI models with OpenAI-compatible APIs. Perfect for users who need flexible model selection and bilingual experience. | 基于 OpenClaw 构建的通用 AI 网关，支持所有具有 OpenAI 兼容 API 的 AI 模型。为需要灵活模型选择和双语体验的用户打造。 |

### Key Features / 核心特性

| English | 中文 |
|---------|------|
| 🤖 **Universal Model Support** - Connect to any AI model with OpenAI-compatible API | 🤖 **通用模型支持** - 连接任何具有 OpenAI 兼容 API 的 AI 模型 |
| 📱 **Multi-Channel Messaging** - WhatsApp, Telegram, Slack, Discord, Signal, iMessage, and more | 📱 **多渠道消息** - WhatsApp、Telegram、Slack、Discord、Signal、iMessage 等 |
| 🌍 **Bilingual Ready** - Full support for Chinese and English | 🌍 **双语支持** - 完整的中英文支持 |
| 🔌 **Plugin System** - Extensible architecture for custom integrations | 🔌 **插件系统** - 可扩展的自定义集成架构 |
| 🎨 **AI Canvas** - Interactive AI-powered canvas for visual collaboration | 🎨 **AI 画布** - 交互式 AI 驱动的可视化协作画布 |

---

## 📦 Relationship to OpenClaw / 与 OpenClaw 的关系

| English | 中文 |
|---------|------|
| This project is **developed based on** OpenClaw, which is the upstream/original project. | 本项目**基于** OpenClaw 开发，OpenClaw 是上游/原始项目。 |
| The core code comes from the OpenClaw repository. | 核心代码来自 OpenClaw 仓库。 |
| This project may add custom modifications, configurations, or extensions on top of OpenClaw. | 本项目可能在 OpenClaw 基础上添加自定义修改、配置或扩展。 |
| For the latest OpenClaw updates and original features, please refer to the [official OpenClaw repository](https://github.com/openclaw/openclaw). | 欲获取最新的 OpenClaw 更新和原始功能，请参考 [OpenClaw 官方仓库](https://github.com/openclaw/openclaw)。 |

---

## 🚀 Quick Start / 快速开始

### Prerequisites / 前置要求

| Requirement | 要求 |
|-------------|------|
| **Node.js** ≥ 22 | **Node.js** ≥ 22 |
| **pnpm** / npm / bun | **pnpm** / npm / bun |

```bash
# Clone the project / 克隆项目
git clone https://github.com/bingdongni/my-openclaw.git
cd my-openclaw

# Install dependencies / 安装依赖
pnpm install

# Build the project / 构建项目
pnpm build
```

---

## 📚 Documentation / 文档

| English | 中文 |
|---------|------|
| [OpenClaw Official Docs](https://docs.openclaw.ai) | [OpenClaw 官方文档](https://docs.openclaw.ai) |
| Getting Started Guide | 入门指南 |
| API Reference | API 参考 |

---

## 🎯 Model Support / 模型支持

| English | 中文 |
|---------|------|
| This project supports all AI models that provide OpenAI-compatible APIs, including: | 本项目支持所有提供 OpenAI 兼容 API 的 AI 模型，包括： |

| Provider | 提供商 | Status | 状态 |
|----------|--------|--------|------|
| OpenAI (GPT-4, GPT-5) | OpenAI (GPT-4, GPT-5) | ✅ | ✅ |
| Anthropic (Claude) | Anthropic (Claude) | ✅ | ✅ |
| Google Gemini | Google Gemini | ✅ | ✅ |
| DeepSeek | DeepSeek | ✅ | ✅ |
| Ollama (Local) | Ollama (本地) | ✅ | ✅ |
| Azure OpenAI | Azure OpenAI | ✅ | ✅ |
| OpenRouter | OpenRouter | ✅ | ✅ |
| xAI (Grok) | xAI (Grok) | ✅ | ✅ |
| Moonshot (Kimi) | Moonshot (Kimi) | ✅ | ✅ |
| Zhipu (GLM) | Zhipu (GLM) | ✅ | ✅ |
| And more... | 以及更多... | ✅ | ✅ |

> **Note / 注意**: Any model with OpenAI-compatible Chat Completions API can be used directly through configuration.  
> 任何具有 OpenAI 兼容 Chat Completions API 的模型都可以通过配置直接使用。

---

## 🛠️ Development / 开发

```bash
# Run in development mode / 开发模式运行
pnpm dev

# Run tests / 运行测试
pnpm test

# Type check / 类型检查
pnpm tsgo

# Format code / 代码格式化
pnpm format
```

---

## 📄 License / 许可证

MIT License - See [LICENSE](LICENSE) for details.  
MIT 许可证 - 详见 [LICENSE](LICENSE)。

---

## 🙏 Acknowledgments / 致谢

- [OpenClaw](https://github.com/openclaw/openclaw) - The original project this is based on / 本项目基于的原始项目
- All open source projects that make this possible / 让这一切成为可能的所有开源项目

---

<p align="center">
  <strong>Powered by OpenClaw / 基于 OpenClaw 构建</strong>
</p>
