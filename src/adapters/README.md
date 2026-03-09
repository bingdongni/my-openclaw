/**
 * @file README.md
 * @description OpenClaw Gateway Adapter - Swarm Integration
 * @zh OpenClaw 网关适配器 - 群体智能集成
 *
 * ============================================================================
 * Overview | 概述
 * ============================================================================
 *
 * This adapter provides deep integration between OmniClaw-Core's Swarm
 * Intelligence system and OpenClaw's native WebChat UI and Gateway.
 *
 * 此适配器提供 OmniClaw-Core 群体智能系统与 OpenClaw 原生 WebChat UI
 * 和网关之间的深度集成。
 *
 * ============================================================================
 * Features | 功能特性
 * ============================================================================
 *
 * - 🧠 **Tree of Thoughts Analysis** - Deep task analysis before team formation
 * - 🔨 **Dynamic Team Formation** - Auto-create specialized agent teams
 * - 📍 **Phase Management** - PLANNING → EXECUTING → REVIEWING → DEBATING → CONSOLIDATING
 * - 🔧 **Tool Integration** - Seamless MCP tool execution with real-time updates
 * - ⚔️ **Red/Blue Debate** - Adversarial quality assurance
 * - 🤝 **Consensus Building** - Multi-agent agreement synthesis
 * - 📺 **Real-time Streaming** - SSE events pushed to UI instantly
 *
 * ============================================================================
 * Usage | 使用方法
 * ============================================================================
 *
 * ```typescript
 * import { createOpenClawGatewayAdapter } from './adapters';
 * import { createToolRegistry } from './tools';
 * import { OpenAIProvider } from './router/providers';
 *
 * // 1. Create provider and tool registry
 * const provider = new OpenAIProvider({
 *   apiKey: process.env.OPENAI_API_KEY,
 *   defaultModel: 'gpt-4o',
 * });
 *
 * const toolRegistry = await createToolRegistry({
 *   tools: [webSearchTool, calculatorTool],
 * });
 *
 * // 2. Create the adapter
 * const adapter = await createOpenClawGatewayAdapter({
 *   provider,
 *   toolRegistry,
 *   enableLogging: true,
 *   maxAgents: 16,
 * });
 *
 * // 3. Handle messages from OpenClaw UI
 * const { runId, stream, result } = await adapter.handleMessage(
 *   { role: 'user', content: 'Build a complete e-commerce platform' },
 *   { sessionId: 'user-session-123' }
 * );
 *
 * // 4. Stream events are automatically pushed to UI via emitAgentEvent()
 * // Final result will appear in chat as formatted Markdown
 *
 * const finalResult = await result;
 * console.log(`Execution completed in ${finalResult.duration}ms`);
 * ```
 *
 * ============================================================================
 * Event Types | 事件类型
 * ============================================================================
 *
 * | Event Type | Emoji | Description |
 * |------------|-------|-------------|
 * | swarm:thinking | 🧠 | Tree of Thoughts analysis |
 * | swarm:team_forming | 🔨 | Dynamic team formation |
 * | swarm:agent_spawn | 👤 | Agent spawning |
 * | swarm:phase_change | 📍 | Phase transition |
 * | swarm:tool_call | 🔧 | Tool execution |
 * | swarm:tool_result | 📤 | Tool result |
 * | swarm:debate | ⚔️ | Red vs Blue debate |
 * | swarm:consensus | 🤝 | Consensus building |
 * | swarm:complete | ✅ | Task complete |
 * | swarm:error | ❌ | Error occurred |
 *
 * ============================================================================
 * Integration Points | 集成点
 * ============================================================================
 *
 * The adapter integrates with:
 *
 * 1. **Agent Event System** (`src/infra/agent-events.ts`)
 *    - Uses `emitAgentEvent()` to push streaming updates
 *    - Registers run context via `registerAgentRunContext()`
 *
 * 2. **Gateway Chat** (`src/gateway/server-chat.ts`)
 *    - Final results pushed as chat messages
 *    - Proper session key correlation
 *
 * 3. **Swarm System** (`src/orchestrator/swarm/`)
 *    - `SwarmArchitect` for team blueprint generation
 *    - `SwarmContainer` for runtime execution
 *
 * ============================================================================
 * Architecture | 架构
 * ============================================================================
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                    OpenClawGatewayAdapter                              │
 * │                                                                      │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │              OpenClaw Native Gateway                             │ │
 * │  │   - WebSocket Chat Events                                       │ │
 * │  │   - SSE Streaming                                               │ │
 * │  │   - Agent Event System                                          │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                              │                                        │
 * │                              ▼                                        │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │              Swarm Orchestration Layer                           │ │
 * │  │                                                                  │ │
 * │  │   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │ │
 * │  │   │  Swarm      │───►│   Swarm     │───►│  Consensus  │        │ │
 * │  │   │  Architect  │    │  Container  │    │  Engine     │        │ │
 * │  │   └─────────────┘    └─────────────┘    └─────────────┘        │ │
 * │  │         │                   │                   │               │ │
 * │  │         ▼                   ▼                   ▼               │ │
 * │  │   ┌─────────────────────────────────────────────────────────┐  │ │
 * │  │   │           emitAgentEvent() Streaming                     │  │ │
 * │  │   │  🧠 Thinking → 🔧 Tool Call → 📊 Debate → ✅ Result    │  │ │
 * │  │   └─────────────────────────────────────────────────────────┘  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * └─────────────────────────────────────────────────────────────────────┘
 */
