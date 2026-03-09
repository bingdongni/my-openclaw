# OmniClaw-Core 目录结构

## 项目概述
基于 OpenClaw 深度定制的通用级 AI 认知操作系统与多智能体协作中枢

---

## 📁 OmniClaw-Core/

### 1️⃣ 核心内核 (Core Kernel)
```
src/
├── core/                          # 🔥 OmniClaw 核心引擎（新命名）
│   ├── kernel.ts                  # 内核入口
│   ├── interfaces/                # 核心抽象接口
│   │   ├── IModelProvider.ts      # 模型提供者接口
│   │   ├── IToolRegistry.ts       # 工具注册接口
│   │   ├── IAgent.ts              # 智能体接口
│   │   ├── IOrchestrator.ts       # 编排器接口
│   │   └── IContext.ts            # 上下文接口
│   └── types/                     # 核心类型定义
│       └── index.ts               # 全局类型导出
│
├── router/                        # 🌐 Universal Model Router (子系统1)
│   ├── ModelRouter.ts             # 路由主类
│   ├── providers/                 # LLM Provider 实现
│   │   ├── BaseProvider.ts        # 基础抽象类
│   │   ├── OpenAIProvider.ts      # OpenAI 系列
│   │   ├── AnthropicProvider.ts   # Anthropic/Claude 系列
│   │   ├── GoogleProvider.ts      # Google Gemini 系列
│   │   ├── DeepSeekProvider.ts    # DeepSeek 系列
│   │   ├── OllamaProvider.ts      # 本地 Ollama
│   │   ├── AzureProvider.ts       # Azure OpenAI
│   │   ├── BedrockProvider.ts     # AWS Bedrock
│   │   └── custom/                # 自定义 Provider 模板
│   ├── router/
│   │   ├── RouterStrategy.ts      # 路由策略接口
│   │   ├── RoundRobin.ts          # 轮询策略
│   │   ├── PriorityBased.ts       # 优先级策略
│   │   ├── LatencyAware.ts        # 延迟感知策略
│   │   └── CostAware.ts          # 成本感知策略
│   ├── pipeline/
│   │   ├── ParallelExecutor.ts    # 并发执行器
│   │   ├── SequentialExecutor.ts  # 串行执行器
│   │   └── FanOutFanIn.ts        # 扇出扇入模式
│   └── types/
│       ├── provider.types.ts
│       └── router.types.ts
│
├── cognitive/                     # 🧠 Cognitive & Reasoning Engine (子系统2)
│   ├── engine/
│   │   ├── ReasoningEngine.ts    # 推理引擎主类
│   │   ├── ReActAgent.ts         # ReAct 实现
│   │   ├── ReflexionAgent.ts     # Reflexion 自我反思
│   │   └── ChainOfThought.ts      # CoT 思维链
│   ├── thinking/
│   │   ├── ThoughtChain.ts        # 思考链
│   │   ├── ThinkingParser.ts     # <thinking> 解析器
│   │   └── ThoughtValidator.ts    # 思考验证
│   ├── reflection/
│   │   ├── SelfCorrection.ts      # 自我修正机制
│   │   ├── ResultAnalyzer.ts      # 结果分析
│   │   └── FeedbackLoop.ts        # 反馈循环
│   ├── reasoning/
│   │   ├── LogicParser.ts         # 逻辑解析
│   │   ├── DeductionEngine.ts    # 演绎推理
│   │   └── InductionEngine.ts     # 归纳推理
│   └── types/
│       └── cognitive.types.ts
│
├── tools/                         # 🔧 Omni-Tool & MCP Gateway (子系统3)
│   ├── registry/
│   │   ├── ToolRegistry.ts        # 工具注册中心
│   │   ├── ToolLoader.ts          # 工具加载器
│   │   ├── ToolValidator.ts       # 工具验证
│   │   └── ToolCache.ts           # 工具缓存
│   ├── mcp/
│   │   ├── MCPGateway.ts          # MCP 网关
│   │   ├── MCPClient.ts           # MCP 客户端
│   │   ├── MCPProtocol.ts         # MCP 协议解析
│   │   ├── MCPExecutor.ts         # MCP 工具执行器
│   │   └── schemas/               # MCP Schema 定义
│   ├── openapi/
│   │   ├── OpenAPIParser.ts        # OpenAPI 解析
│   │   ├── OpenAPIToFunction.ts   # OpenAPI 转 Function Calling
│   │   └── OASLoader.ts           # OpenAPI Spec 加载
│   ├── skills/
│   │   ├── SkillManager.ts        # Skill 管理器
│   │   ├── SkillLoader.ts         # Skill 加载器
│   │   └── SkillExecutor.ts       # Skill 执行器
│   ├── search/
│   │   ├── WebSearchProvider.ts   # 联网搜索
│   │   ├── SearchAggregator.ts    # 搜索聚合
│   │   └── SearchResultParser.ts   # 搜索结果解析
│   ├── builtin/                   # 内置工具
│   │   ├── BashTool.ts
│   │   ├── FileTool.ts
│   │   ├── SearchTool.ts
│   │   └── BrowserTool.ts
│   └── types/
│       └── tool.types.ts
│
├── orchestrator/                  # 🤖 Multi-Agent Orchestrator (子系统4)
│   ├── core/
│   │   ├── AgentOrchestrator.ts   # 编排器主类
│   │   ├── DAGScheduler.ts        # DAG 调度器
│   │   └── StateMachine.ts        # 状态机引擎
│   ├── agents/
│   │   ├── AgentFactory.ts        # Agent 工厂
│   │   ├── AgentPool.ts           # Agent 池
│   │   ├── AgentRegistry.ts       # Agent 注册
│   │   └── AgentLifecycle.ts      # Agent 生命周期
│   ├── communication/
│   │   ├── MessageBus.ts          # 消息总线
│   │   ├── ContextManager.ts      # 上下文管理
│   │   ├── EventEmitter.ts         # 事件发射器
│   │   └── SharedMemory.ts        # 共享内存
│   ├── collaboration/
│   │   ├── TeamManager.ts         # 团队管理
│   │   ├── RoleAssigner.ts        # 角色分配
│   │   ├── TaskSplitter.ts        # 任务拆分
│   │   └── ResultAggregator.ts    # 结果聚合
│   ├──博弈/
│   │   ├── DebateManager.ts       # 辩论管理
│   │   ├── NegotiationEngine.ts   # 谈判引擎
│   │   └── ConsensusBuilder.ts    # 共识构建
│   └── types/
│       └── orchestrator.types.ts
```

### 2️⃣ OpenClaw 兼容性层 (Compatibility Layer)
```
src/
├── openclaw/                      # 📦 OpenClaw 兼容层
│   ├── providers/                 # 复用 OpenClaw 的 providers
│   ├── agents/                    # 复用 OpenClaw 的 agents
│   ├── channels/                  # 消息通道
│   ├── gateway/                   # 网关
│   ├── sessions/                  # 会话管理
│   └── hooks/                     # 生命周期钩子
│
├── adapters/                      # 🔌 适配器层
│   ├── OpenClawAdapter.ts         # OpenClaw 适配器
│   ├── LegacyProviderAdapter.ts   # 旧 Provider 适配
│   └── ChannelAdapter.ts          # 通道适配器
```

### 3️⃣ 配置与运行时 (Configuration & Runtime)
```
src/
├── config/                        # ⚙️ 配置管理
│   ├── ConfigLoader.ts            # 配置加载器
│   ├── EnvParser.ts              # .env 解析
│   ├── SchemaValidator.ts        # 配置校验
│   └── presets/                  # 预设配置
│       ├── default.yaml
│       ├── development.yaml
│       └── production.yaml
│
├── runtime/                       # ⚡ 运行时
│   ├── Runtime.ts                 # 运行时主类
│   ├── ContextBuilder.ts          # 上下文构建器
│   ├── ExecutionEngine.ts        # 执行引擎
│   └── Pipeline.ts                # 执行流水线
│
├── error/                         # 🚨 错误处理
│   ├── ErrorHandler.ts            # 全局错误处理
│   ├── RetryPolicy.ts             # 重试策略 (指数退避)
│   ├── CircuitBreaker.ts          # 熔断器
│   └── FallbackManager.ts         # 降级管理
│
└── logging/                       # 📝 日志系统
    ├── Logger.ts                  # 日志主类
    ├── LogFormatter.ts            # 日志格式化
    ├── LogTransport.ts            # 日志传输
    └── levels.ts                  # 日志级别
```

### 4️⃣ CLI 与接口层 (CLI & Interfaces)
```
src/
├── cli/                           # 💻 CLI
│   ├── cli.ts                     # CLI 入口
│   ├── commands/
│   │   ├── run.ts                 # 运行命令
│   │   ├── chat.ts                # 对话命令
│   │   ├── agent.ts               # Agent 管理
│   │   ├── tool.ts                # 工具管理
│   │   ├── config.ts               # 配置命令
│   │   └── router.ts              # 路由管理
│   └── options/                   # CLI 选项
│
├── server/                        # 🌐 API Server (可选)
│   ├── server.ts                  # HTTP/WebSocket 服务器
│   ├── routes/                    # 路由
│   │   ├── chat.ts
│   │   ├── agent.ts
│   │   └── tools.ts
│   └── middleware/                # 中间件
│
└── contracts/                     # 📄 协议定义
    ├── openapi.yaml               # OpenAPI 定义
    └── mcp-schema.json            # MCP Schema
```

### 5️⃣ 扩展与插件 (Extensions & Plugins)
```
extensions/                        # 插件目录
├── builtin/                       # 内置扩展
│   ├── mcp-servers/              # MCP 服务端
│   └── skills/                   # 内置 Skills
│
└── custom/                        # 自定义扩展
    └── .gitkeep
```

### 6️⃣ 测试与工具 (Testing & Utilities)
```
test/
├── unit/                          # 单元测试
│   ├── router/
│   ├── cognitive/
│   ├── tools/
│   └── orchestrator/
│
├── integration/                   # 集成测试
│   └── scenarios/
│
└── e2e/                          # 端到端测试
    └── workflows/
```

### 7️⃣ 文档与资源 (Documentation)
```
docs/
├── architecture/                  # 架构文档
│   ├── system-design.md
│   ├── router-design.md
│   ├── cognitive-engine.md
│   └── orchestrator-design.md
│
├── api/                          # API 文档
│   └── openapi.yaml
│
├── guides/                       # 使用指南
│   ├── getting-started.md
│   ├── configuration.md
│   ├── tools.md
│   └── agents.md
│
└── zh-CN/                       # 中文文档
```

---

## 📊 目录结构概览图

```
OmniClaw-Core/
├── src/
│   ├── core/                    # 🔥 核心抽象与类型
│   │   ├── interfaces/         # 接口定义
│   │   └── types/              # 全局类型
│   │
│   ├── router/                  # 🌐 子系统1: 统一模型路由
│   │   ├── providers/          # 多种 LLM Provider
│   │   ├── router/             # 路由策略
│   │   └── pipeline/           # 并发调度
│   │
│   ├── cognitive/              # 🧠 子系统2: 认知推理引擎
│   │   ├── engine/             # ReAct/Reflexion
│   │   ├── thinking/           # 思维链
│   │   └── reflection/         # 自我修正
│   │
│   ├── tools/                   # 🔧 子系统3: 工具与MCP网关
│   │   ├── registry/           # 工具注册中心
│   │   ├── mcp/                # MCP 协议
│   │   ├── openapi/            # OpenAPI 转换
│   │   └── builtin/            # 内置工具
│   │
│   ├── orchestrator/           # 🤖 子系统4: 多智能体编排
│   │   ├── core/               # DAG/状态机
│   │   ├── agents/             # Agent 生命周期
│   │   ├── communication/      # 消息总线
│   │   └── collaboration/      # 协作与博弈
│   │
│   ├── openclaw/               # 📦 OpenClaw 兼容层
│   ├── adapters/               # 🔌 适配器
│   ├── config/                 # ⚙️ 配置管理
│   ├── runtime/                 # ⚡ 运行时
│   ├── error/                  # 🚨 错误处理
│   ├── logging/                 # 📝 日志
│   ├── cli/                     # 💻 CLI
│   ├── server/                  # 🌐 API Server
│   └── contracts/               # 📄 协议定义
│
├── extensions/                  # 插件与扩展
│   ├── builtin/
│   └── custom/
│
├── test/                        # 测试
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── docs/                        # 文档
│   ├── architecture/
│   ├── api/
│   └── guides/
│
├── scripts/                     # 脚本
├── package.json
├── tsconfig.json
└── README.md
```

---

## 🎯 关键设计原则

| 原则 | 说明 |
|------|------|
| **接口驱动** | 所有子系统通过 `interfaces/` 定义的接口通信 |
| **松耦合** | 每个子系统可独立运行和测试 |
| **可扩展** | Provider/Tool/Agent 均为插件式设计 |
| **类型安全** | 全面 TypeScript + Pydantic 校验 |
| **容错设计** | 指数退避重试 + 熔断器 + 降级策略 |
| **OpenClaw 兼容** | 保留原项目核心，复用 providers/channels |

---

## 🚀 快速开始

```bash
# 安装依赖
pnpm install

# 构建项目
pnpm build

# 运行 CLI
pnpm cli run

# 运行测试
pnpm test
```

---

## 📝 后续步骤

1. **完善核心接口** - 定义 `IModelProvider`, `IToolRegistry`, `IAgent`, `IOrchestrator`
2. **实现 Model Router** - 复用 `src/providers` 基础，构建路由层
3. **集成 Cognitive Engine** - 基于 ReAct/Reflexion 实现思考链
4. **构建 Tool Gateway** - 实现 MCP/OpenAPI 解析
5. **开发 Orchestrator** - 实现 DAG 调度与多 Agent 通信
