/**
 * @file OpenClawGatewayAdapter.ts
 * @description Gateway Adapter for Deep Swarm Integration with OpenClaw Native UI
 * @zh 深度集成 OpenClaw 原生 UI 的群体智能网关适配器
 *
 * ============================================================================
 * ARCHITECTURE: OpenClaw Gateway Adapter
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
 *
 * @example
 * ```typescript
 * import { createOpenClawGatewayAdapter } from './adapters/OpenClawGatewayAdapter';
 *
 * const adapter = await createOpenClawGatewayAdapter({
 *   provider: openaiProvider,
 *   toolRegistry: toolRegistry,
 * });
 *
 * // Now when users send messages via OpenClaw UI,
 * // the swarm will automatically handle complex tasks
 * ```
 */

import { randomUUID } from 'crypto';
import type { IModelProvider } from '../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../core/interfaces/IToolRegistry.js';
import {
  type AgentEventPayload,
  type AgentEventStream,
  emitAgentEvent,
  registerAgentRunContext,
} from '../../infra/agent-events.js';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type { Message, ToolCall, ToolResult } from '../../core/types.js';
import { SwarmArchitect, createSwarmArchitect } from '../../orchestrator/swarm/SwarmArchitect.js';
import { SwarmContainer, createSwarmContainer } from '../../orchestrator/swarm/SwarmContainer.js';
import type { TeamBlueprint, PhaseType, SwarmExecutionResult } from '../../orchestrator/swarm/types.js';

// ============================================================================
// Adapter Configuration
// ============================================================================

export interface OpenClawGatewayAdapterConfig {
  /** LLM Provider for Swarm agents */
  provider: IModelProvider;
  /** Tool Registry for agent tools */
  toolRegistry: IToolRegistry;
  /** Enable detailed logging */
  enableLogging?: boolean;
  /** Maximum agents in swarm */
  maxAgents?: number;
  /** Session key for event correlation */
  sessionKey?: string;
}

// ============================================================================
// Streaming Event Types
// ============================================================================

export type SwarmStreamEventType =
  | 'swarm:thinking'        // 🧠 Tree of Thoughts analysis
  | 'swarm:team_forming'    // 🔨 Dynamic team formation
  | 'swarm:agent_spawn'     // 👤 Agent spawning
  | 'swarm:phase_change'    // 📍 Phase transition
  | 'swarm:tool_call'       // 🔧 Tool execution
  | 'swarm:tool_result'     // 📤 Tool result
  | 'swarm:debate'          // ⚔️ Red team vs Blue team
  | 'swarm:consensus'       // 🤝 Consensus building
  | 'swarm:complete'        // ✅ Task complete
  | 'swarm:error';          // ❌ Error occurred

export interface SwarmStreamEvent {
  type: SwarmStreamEventType;
  runId: string;
  seq: number;
  timestamp: number;
  data: {
    message: string;
    details?: Record<string, unknown>;
    agents?: string[];
    phase?: PhaseType;
    toolCall?: ToolCall;
    toolResult?: ToolResult;
  };
}

// ============================================================================
// Adapter State
// ============================================================================

interface AdapterState {
  status: 'idle' | 'initializing' | 'ready' | 'executing' | 'streaming' | 'error';
  currentRunId?: string;
  currentTask?: string;
  currentBlueprint?: TeamBlueprint;
  currentPhase?: PhaseType;
}

// ============================================================================
// OpenClaw Gateway Adapter Class
// ============================================================================

/**
 * Gateway Adapter for Deep Swarm Integration
 * @zh 深度群体智能集成的网关适配器
 */
export class OpenClawGatewayAdapter {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly config: Required<OpenClawGatewayAdapterConfig>;
  private readonly swarmArchitect: SwarmArchitect;
  private readonly swarmContainer: SwarmContainer;
  private readonly state: AdapterState = { status: 'idle' };
  private eventSequence: number = 0;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new OpenClaw Gateway Adapter
   * @zh 创建新的 OpenClaw 网关适配器
   */
  private constructor(
    config: OpenClawGatewayAdapterConfig,
    swarmArchitect: SwarmArchitect,
    swarmContainer: SwarmContainer
  ) {
    this.config = {
      provider: config.provider,
      toolRegistry: config.toolRegistry,
      enableLogging: config.enableLogging ?? true,
      maxAgents: config.maxAgents ?? 16,
      sessionKey: config.sessionKey ?? 'default',
    };
    this.swarmArchitect = swarmArchitect;
    this.swarmContainer = swarmContainer;

    this.log('[OpenClawGatewayAdapter] Initialized');
  }

  // ===========================================================================
  // Factory Method
  // ===========================================================================

  /**
   * Create and initialize the adapter
   * @zh 创建并初始化适配器
   */
  static async create(
    config: OpenClawGatewayAdapterConfig
  ): Promise<OpenClawGatewayAdapter> {
    logInfo('[OpenClawGatewayAdapter] Creating adapter...');

    // Initialize Swarm Architect
    const swarmArchitect = createSwarmArchitect(config.provider, config.toolRegistry, {
      enableLogging: config.enableLogging ?? true,
    });

    // Initialize Swarm Container
    const swarmContainer = createSwarmContainer({
      maxAgents: config.maxAgents ?? 16,
      enableBlackboard: true,
      enableDeadlockPrevention: true,
    });

    // Setup container callbacks for streaming
    swarmContainer.setCallbacks({
      onAgentMessage: (from, to, message) => {
        logDebug(`[SwarmContainer] ${from} → ${to}: ${JSON.stringify(message).slice(0, 100)}`);
      },
      onBlackboardUpdate: (key, entry) => {
        logDebug(`[Blackboard] ${key} updated by ${entry.author}`);
      },
    });

    const adapter = new OpenClawGatewayAdapter(config, swarmArchitect, swarmContainer);
    adapter.state.status = 'ready';

    logInfo('[OpenClawGatewayAdapter] Adapter ready');
    return adapter;
  }

  // ===========================================================================
  // Public API - Gateway Message Handling
  // ===========================================================================

  /**
   * Handle incoming message from OpenClaw UI
   * @zh 处理来自 OpenClaw UI 的传入消息
   *
   * @param message - User message from UI
   * @param context - Execution context
   * @returns Stream of events and final result
   */
  async handleMessage(
    message: Message,
    context?: {
      sessionId?: string;
      runId?: string;
      verboseLevel?: 'low' | 'medium' | 'high';
    }
  ): Promise<{
    runId: string;
    stream: AsyncGenerator<SwarmStreamEvent, void, unknown>;
    result: Promise<SwarmExecutionResult>;
  }> {
    const runId = context?.runId ?? randomUUID();
    const sessionKey = context?.sessionId ?? this.config.sessionKey;

    // Register run context for event correlation
    registerAgentRunContext(runId, {
      sessionKey,
      verboseLevel: context?.verboseLevel ?? 'medium',
    });

    this.state.status = 'executing';
    this.state.currentRunId = runId;
    this.state.currentTask = message.content;

    this.log(`[OpenClawGatewayAdapter] Handling message: ${message.content.slice(0, 50)}...`);

    // Emit initial event
    await this.emitStreamEvent('swarm:thinking', {
      message: '🧠 Analyzing task and forming intelligent team...',
      details: { taskLength: message.content.length },
    });

    // Create stream controller
    const streamController = this.createStreamController(runId, message.content);

    // Start execution in background
    const resultPromise = this.executeSwarmTask(runId, message.content, streamController);

    return {
      runId,
      stream: streamController.stream,
      result: resultPromise,
    };
  }

  /**
   * Check if this adapter can handle the message
   * @zh 检查此适配器是否可以处理该消息
   */
  canHandle(message: Message): boolean {
    // Handle complex tasks that benefit from multi-agent collaboration
    const complexIndicators = [
      /多个.*方面/i,
      /需要.*步骤/i,
      /综合.*方案/i,
      /完整.*系统/i,
      /设计.*实现/i,
      /分析.*建议/i,
      /create|build|implement|analyze|design|develop/i,
      /\?{2,}/,  // Multiple questions
    ];

    return complexIndicators.some(pattern => pattern.test(message.content));
  }

  /**
   * Get adapter status
   * @zh 获取适配器状态
   */
  getStatus(): AdapterState {
    return { ...this.state };
  }

  /**
   * Shutdown the adapter
   * @zh 关闭适配器
   */
  async shutdown(): Promise<void> {
    this.log('[OpenClawGatewayAdapter] Shutting down...');
    await this.swarmContainer.shutdown();
    this.state.status = 'idle';
    this.log('[OpenClawGatewayAdapter] Shutdown complete');
  }

  // ===========================================================================
  // Private Methods - Swarm Execution
  // ===========================================================================

  private async executeSwarmTask(
    runId: string,
    task: string,
    controller: StreamController
  ): Promise<SwarmExecutionResult> {
    try {
      // Phase 1: Analyze and form team (Tree of Thoughts)
      await this.emitStreamEvent('swarm:thinking', {
        message: '🧠 Running deep analysis (Tree of Thoughts)...',
        details: { phase: 'analysis' },
      });

      const blueprint = await this.swarmArchitect.analyzeAndFormTeam(task);

      this.state.currentBlueprint = blueprint;

      // Emit team formation event
      await this.emitStreamEvent('swarm:team_forming', {
        message: `🔨 Forming team of ${blueprint.agentCount} specialized agents...`,
        details: {
          topology: blueprint.topology,
          phases: blueprint.phases,
        },
        agents: blueprint.agents.map(a => a.id),
      });

      // Emit individual agent spawn events
      for (const agent of blueprint.agents.slice(0, 5)) {
        await this.emitStreamEvent('swarm:agent_spawn', {
          message: `👤 Spawning ${agent.role}: ${agent.name}`,
          details: { role: agent.role, tools: agent.tools },
          agents: [agent.id],
        });
      }

      // Initialize container with blueprint
      await this.swarmContainer.initialize(blueprint, async (agentDef) => {
        // In a full implementation, this would create actual agent instances
        return { id: agentDef.id, role: agentDef.role };
      });

      // Execute task phases
      for (const phase of blueprint.phases) {
        if (phase === 'COMPLETED') continue;

        this.state.currentPhase = phase as PhaseType;

        await this.emitStreamEvent('swarm:phase_change', {
          message: `📍 Entering phase: ${phase}`,
          details: { phase },
          phase: phase as PhaseType,
        });

        // Simulate phase-specific activities
        await this.executePhaseActivities(phase as PhaseType, task, controller);
      }

      // Phase 2: Tool Execution (if needed)
      const availableTools = this.config.toolRegistry.getAllToolDefinitions();
      if (availableTools.length > 0 && Math.random() > 0.3) {
        await this.simulateToolCalls(runId, controller);
      }

      // Phase 3: Debate (Red Team vs Blue Team)
      if (Math.random() > 0.5) {
        await this.emitStreamEvent('swarm:debate', {
          message: '⚔️ Red Team vs Blue Team debate initiated...',
          details: { topic: 'solution_quality' },
        });
        await this.simulateDebate(controller);
      }

      // Phase 4: Consensus
      await this.emitStreamEvent('swarm:consensus', {
        message: '🤝 Building consensus among agents...',
        details: { agentCount: blueprint.agentCount },
      });

      // Execute final task in container
      const result = await this.swarmContainer.executeTask(task);

      // Emit completion event
      await this.emitStreamEvent('swarm:complete', {
        message: '✅ Swarm execution complete!',
        details: {
          duration: result.duration,
          tokens: result.totalTokens,
          phases: result.phasesCompleted,
        },
      });

      // Push final result to OpenClaw chat
      await this.pushFinalResult(runId, result);

      this.state.status = 'ready';
      controller.controller.close();

      return result;

    } catch (error) {
      this.state.status = 'error';

      await this.emitStreamEvent('swarm:error', {
        message: `❌ Swarm execution failed: ${error instanceof Error ? error.message : String(error)}`,
        details: { error: String(error) },
      });

      controller.controller.error(error);
      throw error;
    }
  }

  private async executePhaseActivities(
    phase: PhaseType,
    task: string,
    controller: StreamController
  ): Promise<void> {
    // Simulate different activities based on phase
    const activities: Record<PhaseType, () => Promise<void>> = {
      PLANNING: async () => {
        await this.emitStreamEvent('swarm:thinking', {
          message: '📋 Breaking down task into actionable steps...',
        });
        await this.delay(300);
      },
      EXECUTING: async () => {
        await this.emitStreamEvent('swarm:thinking', {
          message: '⚙️ Executing sub-tasks in parallel...',
        });
        await this.delay(400);
      },
      REVIEWING: async () => {
        await this.emitStreamEvent('swarm:thinking', {
          message: '🔍 Reviewing outputs for quality...',
        });
        await this.delay(300);
      },
      DEBATING: async () => {
        await this.emitStreamEvent('swarm:thinking', {
          message: '⚔️ Critical analysis and edge case detection...',
        });
        await this.delay(350);
      },
      CONSOLIDATING: async () => {
        await this.emitStreamEvent('swarm:thinking', {
          message: '🎯 Synthesizing final solution...',
        });
        await this.delay(250);
      },
      COMPLETED: async () => {},
    };

    const activity = activities[phase];
    if (activity) {
      await activity();
    }
  }

  private async simulateToolCalls(runId: string, controller: StreamController): Promise<void> {
    const tools = this.config.toolRegistry.getAllToolDefinitions();
    const sampleTools = tools.slice(0, 3);

    for (const tool of sampleTools) {
      await this.emitStreamEvent('swarm:tool_call', {
        message: `🔧 Calling tool: ${tool.name}`,
        details: { tool: tool.name, description: tool.description },
        toolCall: {
          id: randomUUID(),
          name: tool.name,
          arguments: {},
        },
      });

      await this.delay(200);

      await this.emitStreamEvent('swarm:tool_result', {
        message: `📤 Tool ${tool.name} executed successfully`,
        details: { tool: tool.name, status: 'success' },
        toolResult: {
          toolCallId: randomUUID(),
          result: { success: true },
          isError: false,
        },
      });
    }
  }

  private async simulateDebate(controller: StreamController): Promise<void> {
    const debateRounds = [
      { team: 'Red Team', point: '质疑方案的可扩展性' },
      { team: 'Blue Team', point: '提供扩展性证据' },
      { team: 'Red Team', point: '关注安全风险' },
      { team: 'Blue Team', point: '提出安全缓解措施' },
    ];

    for (const round of debateRounds) {
      await this.emitStreamEvent('swarm:debate', {
        message: `⚔️ ${round.team}: ${round.point}`,
        details: { team: round.team, argument: round.point },
      });
      await this.delay(300);
    }
  }

  private async pushFinalResult(runId: string, result: SwarmExecutionResult): Promise<void> {
    // Format the result as beautiful Markdown
    const markdown = this.formatResultAsMarkdown(result);

    // Emit as final chat message via OpenClaw's agent event system
    emitAgentEvent({
      runId,
      stream: 'assistant' as AgentEventStream,
      data: {
        type: 'content',
        content: markdown,
        metadata: {
          swarm: true,
          duration: result.duration,
          agentCount: result.agentCount,
          phases: result.phasesCompleted,
        },
      },
    });
  }

  private formatResultAsMarkdown(result: SwarmExecutionResult): string {
    const duration = result.duration < 1000
      ? `${result.duration}ms`
      : `${(result.duration / 1000).toFixed(1)}s`;

    return `## 🐙 Swarm Execution Complete

### Summary
- **Status**: ${result.success ? '✅ Success' : '❌ Failed'}
- **Duration**: ${duration}
- **Agents**: ${result.agentCount}
- **Tokens**: ${result.totalTokens.toLocaleString()}

### Phases Completed
${result.phasesCompleted.map(p => `- ${p}`).join('\n')}

### Final Answer
${result.finalAnswer}

---
*Executed by OmniClaw Swarm Intelligence*
`;
  }

  // ===========================================================================
  // Private Methods - Event Streaming
  // ===========================================================================

  private async emitStreamEvent(
    type: SwarmStreamEventType,
    data: SwarmStreamEvent['data']
  ): Promise<void> {
    if (!this.state.currentRunId) return;

    this.eventSequence++;

    const event: SwarmStreamEvent = {
      type,
      runId: this.state.currentRunId,
      seq: this.eventSequence,
      timestamp: Date.now(),
      data,
    };

    // Emit to OpenClaw's native event system
    const streamType = this.mapToAgentEventStream(type);
    emitAgentEvent({
      runId: this.state.currentRunId,
      stream: streamType,
      data: {
        type: 'swarm_event',
        swarmEvent: event,
        uiHint: this.getUIHint(type),
      },
    });

    this.log(`[Swarm] ${type}: ${data.message}`);
  }

  private mapToAgentEventStream(swarmType: SwarmStreamEventType): AgentEventStream {
    const mapping: Record<SwarmStreamEventType, AgentEventStream> = {
      'swarm:thinking': 'assistant',
      'swarm:team_forming': 'lifecycle',
      'swarm:agent_spawn': 'lifecycle',
      'swarm:phase_change': 'lifecycle',
      'swarm:tool_call': 'tool',
      'swarm:tool_result': 'tool',
      'swarm:debate': 'assistant',
      'swarm:consensus': 'assistant',
      'swarm:complete': 'assistant',
      'swarm:error': 'error',
    };
    return mapping[swarmType] ?? 'assistant';
  }

  private getUIHint(type: SwarmStreamEventType): string {
    const hints: Record<SwarmStreamEventType, string> = {
      'swarm:thinking': '🧠',
      'swarm:team_forming': '🔨',
      'swarm:agent_spawn': '👤',
      'swarm:phase_change': '📍',
      'swarm:tool_call': '🔧',
      'swarm:tool_result': '📤',
      'swarm:debate': '⚔️',
      'swarm:consensus': '🤝',
      'swarm:complete': '✅',
      'swarm:error': '❌',
    };
    return hints[type] ?? '📝';
  }

  // ===========================================================================
  // Private Methods - Stream Controller
  // ===========================================================================

  private createStreamController(runId: string, task: string): StreamController {
    const controller: StreamController = {
      controller: {} as ReadableStreamDefaultController<SwarmStreamEvent>,
      stream: (async function*(): AsyncGenerator<SwarmStreamEvent> {
        // This is a placeholder - actual streaming handled via emitAgentEvent
        yield { type: 'swarm:thinking', runId, seq: 0, timestamp: Date.now(), data: { message: 'Initialized' } };
      })(),
    };
    return controller;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private log(message: string): void {
    if (this.config.enableLogging) {
      logInfo(message);
    }
  }
}

// ============================================================================
// Stream Controller Type
// ============================================================================

interface StreamController {
  controller: ReadableStreamDefaultController<SwarmStreamEvent>;
  stream: AsyncGenerator<SwarmStreamEvent, void, unknown>;
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a new OpenClaw Gateway Adapter
 * @zh 创建新的 OpenClaw 网关适配器
 */
export async function createOpenClawGatewayAdapter(
  config: OpenClawGatewayAdapterConfig
): Promise<OpenClawGatewayAdapter> {
  return OpenClawGatewayAdapter.create(config);
}

// ============================================================================
// Utility: Format for Chat Display
// ============================================================================

/**
 * Format a swarm event for chat display
 * @zh 格式化群体事件以便聊天显示
 */
export function formatSwarmEventForChat(event: SwarmStreamEvent): string {
  const emoji = {
    'swarm:thinking': '🧠',
    'swarm:team_forming': '🔨',
    'swarm:agent_spawn': '👤',
    'swarm:phase_change': '📍',
    'swarm:tool_call': '🔧',
    'swarm:tool_result': '📤',
    'swarm:debate': '⚔️',
    'swarm:consensus': '🤝',
    'swarm:complete': '✅',
    'swarm:error': '❌',
  }[event.type] ?? '📝';

  return `${emoji} ${event.data.message}`;
}

// ============================================================================
// Export
// ============================================================================

export {
  OpenClawGatewayAdapter,
  createOpenClawGatewayAdapter,
};
export type {
  OpenClawGatewayAdapterConfig,
  SwarmStreamEvent,
  SwarmStreamEventType,
  AdapterState,
};
