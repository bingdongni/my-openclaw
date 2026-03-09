/**
 * @file IContextPlugin.ts
 * @description Pluggable Context Lifecycle Plugin Interface
 * @zh 可插拔上下文生命周期插件接口
 *
 * ============================================================================
 * ARCHITECTURE: Zero-friction Context Plugin System
 * ============================================================================
 *
 * This interface defines the 7 lifecycle hooks that ALL context plugins must implement.
 * The system uses an "onion model" execution - each hook receives the current context
 * state, can modify it, and passes it to the next plugin.
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                     Plugin Lifecycle Flow                             │
 * │                                                                      │
 * │  ┌─────────────────────────────────────────────────────────────┐   │
 * │  │              LifecycleContextManager                          │   │
 * │  │                                                               │   │
 │  │   ┌─────────┐                                                 │   │
 * │  │   │Bootstrap│ ←── Agent/System Initialization                │   │
 * │  │   └────┬────┘                                                 │   │
 * │  │        │                                                      │   │
 * │  │   ┌────▼────┐                                                 │   │
 * │  │   │ Ingest  │ ←── New Messages Injected                     │   │
 * │  │   └────┬────┘                                                 │   │
 * │  │        │                                                      │   │
 * │  │   ┌────▼────┐                                                 │   │
 * │  │   │ Assemble│ ←── Before Sending to LLM (RAG triggers here)  │   │
 * │  │   └────┬────┘                                                 │   │
 * │  │        │                                                      │   │
 * │  │   ┌────▼────┐                                                 │   │
 * │  │   │ Compact │ ←── Token Limit Nearing (Compression triggers)  │   │
 * │  │   └────┬────┘                                                 │   │
 * │  │        │                                                      │   │
 * │  │   ┌────▼────┐                                                 │   │
 * │  │   │AfterTurn│ ←── LLM Response Complete                      │   │
 * │  │   └────┬────┘                                                 │   │
 * │  │        │                                                      │   │
 * │  │   ┌────▼──────────────┐                                      │   │
 * │  │   │PrepareSubagent   │ ←── Multi-agent Spawn               │   │
 * │  │   │   Spawn          │                                      │   │
 * │  │   └────────┬─────────┘                                      │   │
 * │  │            │                                                │   │
 * │  │   ┌────────▼─────────┐                                      │   │
 * │  │   │OnSubagentEnded  │ ←── Multi-agent Result Merge         │   │
 * │  │   └─────────────────┘                                      │   │
 * │  │                                                               │   │
 * │  └───────────────────────────────────────────────────────────────┘   │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * // Example: Custom RAG Plugin
 * class RAGContextPlugin implements IContextPlugin {
 *   readonly id = 'rag-plugin';
 *   readonly name = 'RAG Context Plugin';
 *   readonly priority = 10; // Higher = runs first
 *
 *   async assemble(state: ContextState): Promise<ContextState> {
 *     // Retrieve relevant context from vector store
 *     const relevantDocs = await this.vectorStore.retrieve(state.messages);
 *     state.systemPrompt += `\n\n## Relevant Context\n${relevantDocs}`;
 *     return state;
 *   }
 *
 *   async compact(state: ContextState, limit: number): Promise<ContextState> {
 *     // Move old messages to external storage instead of deleting
 *     await this.moveToArchive(state.messages);
 *     return state;
 *   }
 * }
 *
 * // Register plugin
 * manager.use(new RAGContextPlugin());
 * ```
 */

import type { Message } from '../../core/types.js';

/**
 * Context State - The core state object passed through all lifecycle hooks
 * @zh 上下文状态 - 贯穿所有生命周期钩子的核心状态对象
 *
 * @template T - Custom state data type for type-safe extensions
 */
export interface ContextState<T = unknown> {
  /** Unique execution/session ID */
  executionId: string;
  /** Session ID */
  sessionId: string;
  /** Agent ID (for subagent context isolation) */
  agentId: string;
  /** Current messages in context */
  messages: Message[];
  /** System prompt (preserved across compressions) */
  systemPrompt: string;
  /** Current token count estimate */
  tokenCount: number;
  /** Maximum token limit */
  maxTokens: number;
  /** Custom metadata (RAG results, etc.) */
  metadata: Record<string, unknown>;
  /** Custom state data */
  data: T;
  /** Current lifecycle phase */
  phase: ContextPhase;
  /** Plugins that have processed this state */
  processedBy: string[];
  /** Error accumulation (non-fatal errors) */
  errors: ContextError[];
  /** Timestamp of last modification */
  lastModified: number;
}

/**
 * Context Lifecycle Phases
 * @zh 上下文生命周期阶段
 */
export type ContextPhase =
  | 'idle'              // 空闲状态
  | 'bootstrapping'     // 初始化中
  | 'ingesting'         // 消息摄入中
  | 'assembling'        // 组装Prompt中
  | 'compacting'        // 压缩中
  | 'after_turn'        // 轮次完成后
  | 'preparing_subagent'// 准备子智能体
  | 'subagent_ended';   // 子智能体结束

/**
 * Context Error - Non-fatal error information
 * @zh 上下文错误 - 非致命错误信息
 */
export interface ContextError {
  /** Plugin ID that caused the error */
  pluginId: string;
  /** Hook name where error occurred */
  hook: keyof IContextPlugin;
  /** Error message */
  message: string;
  /** Error stack */
  stack?: string;
  /** Timestamp */
  timestamp: number;
  /** Whether this error is fatal (should stop execution) */
  fatal: boolean;
}

/**
 * Subagent Blueprint - Configuration for spawning subagents
 * @zh 子智能体蓝图 - 生成子智能体的配置
 */
export interface SubagentBlueprint {
  /** Unique subagent ID */
  subagentId: string;
  /** Subagent name */
  name: string;
  /** Task description for the subagent */
  taskDescription: string;
  /** What memory level to provide */
  memoryLevel: SubagentMemoryLevel;
  /** Whether to inherit parent's context */
  inheritContext: boolean;
  /** Custom configuration */
  config: Record<string, unknown>;
}

/**
 * Subagent Memory Levels
 * @zh 子智能体记忆级别
 */
export type SubagentMemoryLevel =
  | 'none'           // 无记忆 - 纯净隔离
  | 'task_only'     // 仅任务描述
  | 'summary'        // 高度浓缩摘要
  | 'partial'        // 部分继承
  | 'full';          // 完全继承

/**
 * Subagent Result - Result from a completed subagent
 * @zh 子智能体结果 - 已完成子智能体的结果
 */
export interface SubagentResult {
  /** Subagent ID */
  subagentId: string;
  /** Subagent name */
  name: string;
  /** Final response content */
  content: string;
  /** Tool calls made */
  toolCalls: Array<{
    toolName: string;
    arguments: Record<string, unknown>;
    result: unknown;
  }>;
  /** Execution metrics */
  metrics: {
    tokensUsed: number;
    duration: number;
    success: boolean;
  };
  /** Extracted facts/key information */
  extractedFacts: string[];
  /** Errors encountered */
  errors: string[];
}

/**
 * Lifecycle Hook Options - Options passed to each hook
 * @zh 生命周期钩子选项 - 传递给每个钩子的选项
 */
export interface HookOptions {
  /** Enable strict mode (fail on any error) */
  strict?: boolean;
  /** Continue on error (non-fatal) */
  continueOnError?: boolean;
  /** Timeout for hook execution (ms) */
  timeout?: number;
}

/**
 * IContextPlugin - The core plugin interface
 * @zh IContextPlugin - 核心插件接口
 *
 * All 7 lifecycle hooks MUST be implemented. Each hook is async and receives
 * the current context state, which it can modify before passing to the next plugin.
 */
export interface IContextPlugin {
  /**
   * Plugin unique identifier
   * @zh 插件唯一标识符
   */
  readonly id: string;

  /**
   * Human-readable plugin name
   * @zh 插件名称
   */
  readonly name: string;

  /**
   * Plugin priority (higher = runs first in onion model)
   * @zh 插件优先级 (越高越先执行)
   */
  readonly priority: number;

  /**
   * Plugin version
   * @zh 插件版本
   */
  readonly version: string;

  /**
   * Initialize the plugin
   * @zh 初始化插件
   *
   * Called once when the plugin is registered with the manager.
   * @return Promise that resolves when initialization is complete
   */
  initialize?(): Promise<void>;

  /**
   * Shutdown the plugin
   * @zh 关闭插件
   *
   * Called when the plugin is deregistered or the manager shuts down.
   * @return Promise that resolves when shutdown is complete
   */
  shutdown?(): Promise<void>;

  // ==========================================================================
  // Lifecycle Hooks (All 7 Must Be Implemented)
  // ==========================================================================

  /**
   * Bootstrap Hook - Triggered on agent/system initialization
   * @zh 引导钩子 - 智能体/系统初始化时触发
   *
   * Use for:
   * - Initializing plugin state
   * - Loading persistent memory
   * - Setting up vector store connections
   *
   * @param state - Current context state
   * @return Modified context state
   */
  bootstrap(state: ContextState): Promise<ContextState>;

  /**
   * Ingest Hook - Triggered when new external information is injected
   * @zh 摄入钩子 - 外部新信息注入时触发
   *
   * Use for:
   * - Message storage/persistence
   * - Vector embedding
   * - External knowledge base updates
   *
   * @param state - Current context state
   * @param newMessages - Newly ingested messages
   * @return Modified context state
   */
  ingest(state: ContextState, newMessages: Message[]): Promise<ContextState>;

  /**
   * Assemble Hook - Triggered when assembling final prompt before sending to LLM
   * @zh 组装钩子 - 发送给LLM之前组装最终Prompt时触发
   *
   * Use for:
   * - RAG retrieval
   * - Context augmentation
   * - Prompt engineering
   *
   * @param state - Current context state
   * @return Modified context state (with assembled prompt)
   */
  assemble(state: ContextState): Promise<ContextState>;

  /**
   * Compact Hook - Core compression hook. Triggered when token count approaches limit
   * @zh 压缩钩子 - 核心压缩钩子。当Token接近红线时触发
   *
   * Use for:
   * - Summarization
   * - Truncation
   * - External storage transfer
   *
   * @param state - Current context state
   * @param tokenLimit - The token limit threshold that triggered this hook
   * @return Modified context state (compacted)
   */
  compact(state: ContextState, tokenLimit: number): Promise<ContextState>;

  /**
   * AfterTurn Hook - Triggered after LLM completes a response
   * @zh 轮次后钩子 - LLM完成一轮回复后触发
   *
   * Use for:
   * - Metadata updates
   * - Fact extraction
   * - Learning/feedback collection
   *
   * @param state - Current context state
   * @param response - LLM's response
   * @return Modified context state
   */
  afterTurn(state: ContextState, response: string): Promise<ContextState>;

  /**
   * PrepareSubagentSpawn Hook - Multi-agent specific. Triggered before meta-agent spawns subagent
   * @zh 准备子智能体生成钩子 - 多智能体专属。元智能体裂变出子智能体前触发
   *
   * Use for:
   * - Deciding memory level for subagent
   * - Task description extraction
   * - Context isolation configuration
   *
   * @param state - Current context state
   * @param blueprint - Subagent blueprint to configure
   * @return Modified blueprint or state
   */
  prepareSubagentSpawn(
    state: ContextState,
    blueprint: SubagentBlueprint
  ): Promise<{ state: ContextState; blueprint: SubagentBlueprint }>;

  /**
   * OnSubagentEnded Hook - Triggered when subagent finishes/destroys
   * @zh 子智能体结束钩子 - 子智能体销毁/任务结束时触发
   *
   * Use for:
   * - Merging subagent results back to main context
   * - Fact extraction from subagent work
   * - Cleanup of subagent-specific resources
   *
   * @param state - Current context state
   * @param result - Subagent's execution result
   * @return Modified context state (with merged results)
   */
  onSubagentEnded(
    state: ContextState,
    result: SubagentResult
  ): Promise<ContextState>;
}

// ============================================================================
// Plugin Metadata & Utilities
// ============================================================================

/**
 * Plugin metadata for discovery
 * @zh 插件元数据
 */
export interface PluginMetadata {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  tags: string[];
  dependencies?: string[];
}

/**
 * Plugin Configuration Schema
 * @zh 插件配置模式
 */
export interface PluginSchema {
  type: 'object';
  properties: Record<string, {
    type: string;
    description: string;
    default?: unknown;
    required?: boolean;
  }>;
  required?: string[];
}

/**
 * Default hook options
 * @zh 默认钩子选项
 */
export const DEFAULT_HOOK_OPTIONS: HookOptions = {
  strict: false,
  continueOnError: true,
  timeout: 30000, // 30 seconds
};
