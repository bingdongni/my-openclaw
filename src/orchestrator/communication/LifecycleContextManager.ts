/**
 * @file LifecycleContextManager.ts
 * @description Lifecycle Context Manager - Core Plugin Orchestrator
 * @zh 生命周期上下文管理器 - 核心插件编排器
 *
 * ============================================================================
 * ARCHITECTURE: Onion Model Plugin Execution
 * ============================================================================
 *
 * This manager implements the "Onion Model" for context lifecycle management:
 * - Plugins are executed in priority order (higher priority first)
 * - Each hook receives state, can modify it, and passes to next plugin
 * - Errors are caught and accumulated (non-fatal)
 * - Fallback strategies ensure system stability
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                    Onion Model Execution                             │
 * │                                                                      │
 * │  Incoming State ──►                                                    │
 * │                                                                      │
 * │     ┌──────────────────────────────────────────────┐               │
 * │     │ Plugin A (priority: 100)                     │               │
 * │     │  ┌────────────────────────────────────────┐   │               │
 * │     │  │ Plugin B (priority: 50)               │   │               │
 * │     │  │  ┌────────────────────────────────┐    │   │               │
 * │     │  │  │ Plugin C (priority: 0)        │    │   │               │
 * │     │  │  │     ┌───────────────────┐     │    │   │               │
 * │     │  │  │     │  CORE EXECUTION   │     │    │   │               │
 * │     │  │  │     └───────────────────┘     │    │   │               │
 * │     │  │  │           │                  │    │   │               │
 * │     │  │  └──────────┼──────────────────┘   │   │               │
 * │     │  │             ▼                      │   │               │
 * │     │  │     ┌───────────────────┐          │   │               │
 * │     │  │     │  Return Modified  │          │   │               │
 * │     │  │     │     State         │          │   │               │
 * │     │  │     └───────────────────┘          │   │               │
 * │     │  │           │                      │   │               │
 * │     │  └──────────┼───────────────────────┘   │               │
 * │     │            ▼                              │               │
 * │     │     ┌───────────────────┐                │               │
 * │     │     │  Return Modified  │                │               │
 * │     │     │     State         │                │               │
 * │     │     └───────────────────┘                │               │
 * │     │           │                               │               │
 * │     └──────────┼───────────────────────────────┘               │
 * │                ▼                                                   │
 * │     ┌───────────────────┐                                        │
 * │     │  Outgoing State   │                                        │
 * │     └───────────────────┘                                        │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * // Create manager
 * const manager = new LifecycleContextManager({
 *   maxTokens: 128000,
 *   defaultTokenLimit: 100000,
 *   enableStrictMode: false,
 * });
 *
 * // Register plugins
 * manager.use(new TokenWindowPlugin({ windowSize: 20 }));
 * manager.use(new SubagentIsolationPlugin());
 * manager.use(new RAGPlugin({ vectorStore }));
 *
 * // Use lifecycle hooks
 * await manager.bootstrap('exec-123', 'session-456', 'agent-main');
 *
 * const state = await manager.ingest(messages);
 * const assembled = await manager.assemble(state);
 * const response = await llm.chat(assembled.messages);
 * const final = await manager.afterTurn(assembled, response);
 *
 * // Subagent handling
 * const { state: prepared, blueprint } = await manager.prepareSubagentSpawn(
 *   state,
 *   { subagentId: 'sub-1', name: 'Worker', taskDescription: '...', ... }
 * );
 * // ... spawn subagent ...
 * const merged = await manager.onSubagentEnded(prepared, subResult);
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../../logger.js';
import type {
  IContextPlugin,
  ContextState,
  ContextPhase,
  ContextError,
  HookOptions,
  SubagentBlueprint,
  SubagentResult,
  Message,
  DEFAULT_HOOK_OPTIONS,
} from './IContextPlugin.js';

/**
 * LifecycleContextManager Configuration
 * @zh 生命周期上下文管理器配置
 */
export interface LifecycleContextManagerConfig {
  /** Maximum token limit for context */
  maxTokens?: number;
  /** Default token limit that triggers compaction */
  defaultTokenLimit?: number;
  /** Enable strict mode (fail on any plugin error) */
  enableStrictMode?: boolean;
  /** Default hook options */
  hookOptions?: HookOptions;
  /** Session timeout in ms */
  sessionTimeout?: number;
  /** Enable state persistence */
  enablePersistence?: boolean;
  /** Persistence adapter */
  persistenceAdapter?: PersistenceAdapter;
}

/**
 * Persistence Adapter Interface
 * @zh 持久化适配器接口
 */
export interface PersistenceAdapter {
  /** Save state */
  save(state: ContextState): Promise<void>;
  /** Load state */
  load(executionId: string): Promise<ContextState | null>;
  /** Delete state */
  delete(executionId: string): Promise<void>;
}

/**
 * Manager Statistics
 * @zh 管理器统计信息
 */
export interface ManagerStatistics {
  /** Total plugins registered */
  pluginCount: number;
  /** Hook execution count by hook name */
  hookExecutions: Record<string, number>;
  /** Total errors accumulated */
  totalErrors: number;
  /** Average hook execution time */
  avgExecutionTime: Record<string, number>;
}

/**
 * Lifecycle Context Manager
 * @zh 生命周期上下文管理器
 *
 * Core class that manages plugin registration and lifecycle hook execution
 * using the onion model pattern.
 */
export class LifecycleContextManager {
  // ===========================================================================
  // Properties
  // ===========================================================================

  /** Registered plugins (sorted by priority) */
  private plugins: IContextPlugin[] = [];

  /** Plugin lookup map */
  private pluginMap: Map<string, IContextPlugin> = new Map();

  /** Configuration */
  private readonly config: Required<LifecycleContextManagerConfig>;

  /** Manager statistics */
  private stats: ManagerStatistics = {
    pluginCount: 0,
    hookExecutions: {},
    totalErrors: 0,
    avgExecutionTime: {},
  };

  /** Current session states */
  private sessions: Map<string, ContextState> = new Map();

  /** Whether manager is initialized */
  private initialized: boolean = false;

  /** Logger prefix */
  private readonly logPrefix = '[LifecycleContextManager]';

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create Lifecycle Context Manager
   * @zh 创建生命周期上下文管理器
   */
  constructor(config: LifecycleContextManagerConfig = {}) {
    this.config = {
      maxTokens: config.maxTokens ?? 128000,
      defaultTokenLimit: config.defaultTokenLimit ?? 100000,
      enableStrictMode: config.enableStrictMode ?? false,
      hookOptions: config.hookOptions ?? { ...DEFAULT_HOOK_OPTIONS },
      sessionTimeout: config.sessionTimeout ?? 3600000, // 1 hour
      enablePersistence: config.enablePersistence ?? false,
      persistenceAdapter: config.persistenceAdapter!,
    };

    logInfo(`${this.logPrefix} Created | maxTokens=${this.config.maxTokens}`);
  }

  // ===========================================================================
  // Plugin Management
  // ===========================================================================

  /**
   * Register a plugin
   * @zh 注册插件
   *
   * Plugins are sorted by priority (higher first) and executed in order.
   *
   * @param plugin - Plugin instance to register
   * @return This manager for chaining
   */
  use(plugin: IContextPlugin): this {
    // Check for duplicates
    if (this.pluginMap.has(plugin.id)) {
      logWarn(`${this.logPrefix} Plugin ${plugin.id} already registered, replacing`);
      this.unuse(plugin.id);
    }

    // Initialize plugin if needed
    if (plugin.initialize) {
      plugin.initialize().catch(err => {
        logError(`${this.logPrefix} Failed to initialize plugin ${plugin.id}: ${err}`);
      });
    }

    // Add to plugins array
    this.plugins.push(plugin);
    this.pluginMap.set(plugin.id, plugin);

    // Sort by priority (descending)
    this.plugins.sort((a, b) => b.priority - a.priority);

    this.stats.pluginCount = this.plugins.length;

    logInfo(
      `${this.logPrefix} Registered plugin: ${plugin.name} (${plugin.id}) ` +
      `| priority=${plugin.priority} | total=${this.plugins.length}`
    );

    return this;
  }

  /**
   * Unregister a plugin
   * @zh 注销插件
   *
   * @param pluginId - ID of plugin to remove
   * @return Removed plugin or undefined
   */
  unuse(pluginId: string): IContextPlugin | undefined {
    const plugin = this.pluginMap.get(pluginId);
    if (!plugin) {
      return undefined;
    }

    // Shutdown plugin if needed
    if (plugin.shutdown) {
      plugin.shutdown().catch(err => {
        logError(`${this.logPrefix} Failed to shutdown plugin ${pluginId}: ${err}`);
      });
    }

    this.plugins = this.plugins.filter(p => p.id !== pluginId);
    this.pluginMap.delete(pluginId);
    this.stats.pluginCount = this.plugins.length;

    logInfo(`${this.logPrefix} Unregistered plugin: ${pluginId}`);

    return plugin;
  }

  /**
   * Get all registered plugins
   * @zh 获取所有已注册插件
   */
  getPlugins(): IContextPlugin[] {
    return [...this.plugins];
  }

  /**
   * Get plugin by ID
   * @zh 根据ID获取插件
   */
  getPlugin(id: string): IContextPlugin | undefined {
    return this.pluginMap.get(id);
  }

  /**
   * Check if plugin is registered
   * @zh 检查插件是否已注册
   */
  hasPlugin(id: string): boolean {
    return this.pluginMap.has(id);
  }

  // ===========================================================================
  // Lifecycle Hooks (Onion Model Execution)
  // ===========================================================================

  /**
   * Bootstrap - Initialize agent/system
   * @zh 引导 - 初始化智能体/系统
   *
   * @param executionId - Unique execution ID
   * @param sessionId - Session ID
   * @param agentId - Agent ID
   * @param initialMessages - Initial messages (optional)
   * @param customData - Custom initial data (optional)
   * @return Initialized context state
   */
  async bootstrap(
    executionId: string,
    sessionId: string,
    agentId: string,
    initialMessages: Message[] = [],
    customData?: unknown
  ): Promise<ContextState> {
    const startTime = Date.now();

    // Create initial state
    const state: ContextState = {
      executionId,
      sessionId,
      agentId,
      messages: initialMessages,
      systemPrompt: '',
      tokenCount: this.estimateTokens([...initialMessages]),
      maxTokens: this.config.maxTokens,
      metadata: {},
      data: customData ?? {},
      phase: 'bootstrapping',
      processedBy: [],
      errors: [],
      lastModified: Date.now(),
    };

    logInfo(
      `${this.logPrefix} Bootstrap | exec=${executionId} | agent=${agentId} ` +
      `| msgs=${initialMessages.length}`
    );

    // Execute bootstrap hook for all plugins (onion model)
    const result = await this.executeHookChain(
      'bootstrap',
      state,
      async (plugin, s) => await plugin.bootstrap(s)
    );

    // Update phase
    result.phase = 'idle';
    result.lastModified = Date.now();

    // Cache session
    this.sessions.set(executionId, result);

    this.recordExecutionTime('bootstrap', Date.now() - startTime);

    return result;
  }

  /**
   * Ingest - Add new messages to context
   * @zh 摄入 - 添加新消息到上下文
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @param newMessages - Messages to ingest
   * @return Updated context state
   */
  async ingest(
    stateOrExecutionId: ContextState | string,
    newMessages: Message[]
  ): Promise<ContextState> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found for ${stateOrExecutionId}`);
    }

    // Add new messages
    state.messages.push(...newMessages);
    state.tokenCount = this.estimateTokens(state.messages);
    state.phase = 'ingesting';
    state.lastModified = Date.now();

    logDebug(
      `${this.logPrefix} Ingest | exec=${state.executionId} ` +
      `| new_msgs=${newMessages.length} | total_tokens=${state.tokenCount}`
    );

    // Execute ingest hook
    const result = await this.executeHookChain(
      'ingest',
      state,
      async (plugin, s) => await plugin.ingest(s, newMessages)
    );

    result.phase = 'idle';
    result.lastModified = Date.now();

    // Update cached session
    this.sessions.set(result.executionId, result);

    this.recordExecutionTime('ingest', Date.now() - startTime);

    return result;
  }

  /**
   * Assemble - Assemble final prompt before sending to LLM
   * @zh 组装 - 发送给LLM前组装最终Prompt
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @return Assembled context state (ready for LLM)
   */
  async assemble(
    stateOrExecutionId: ContextState | string
  ): Promise<ContextState> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found for state: ${stateOrExecutionId}`);
    }

    // Check if compaction is needed
    if (state.tokenCount >= this.config.defaultTokenLimit) {
      logInfo(
        `${this.logPrefix} Token limit approaching | ` +
        `current=${state.tokenCount} | limit=${this.config.defaultTokenLimit}`
      );

      // Trigger compact hook
      state.phase = 'compacting';
      const compacted = await this.executeHookChain(
        'compact',
        state,
        async (plugin, s) => await plugin.compact(s, this.config.defaultTokenLimit)
      );

      // Check compaction result
      if (compacted.tokenCount < state.tokenCount) {
        logInfo(
          `${this.logPrefix} Compaction successful | ` +
          `before=${state.tokenCount} | after=${compacted.tokenCount}`
        );
        state = compacted;
      }
    }

    // Set phase to assembling
    state.phase = 'assembling';
    state.lastModified = Date.now();

    // Execute assemble hook
    const result = await this.executeHookChain(
      'assemble',
      state,
      async (plugin, s) => await plugin.assemble(s)
    );

    result.phase = 'idle';
    result.lastModified = Date.now();

    // Update cached session
    this.sessions.set(result.executionId, result);

    this.recordExecutionTime('assemble', Date.now() - startTime);

    return result;
  }

  /**
   * Compact - Force compaction (manual trigger)
   * @zh 压缩 - 强制压缩（手动触发）
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @param tokenLimit - Target token limit
   * @return Compacted context state
   */
  async compact(
    stateOrExecutionId: ContextState | string,
    tokenLimit?: number
  ): Promise<ContextState> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found`);
    }

    state.phase = 'compacting';
    const limit = tokenLimit ?? this.config.defaultTokenLimit;

    logInfo(
      `${this.logPrefix} Compact triggered | exec=${state.executionId} ` +
      `| current=${state.tokenCount} | target=${limit}`
    );

    const result = await this.executeHookChain(
      'compact',
      state,
      async (plugin, s) => await plugin.compact(s, limit)
    );

    result.phase = 'idle';
    result.lastModified = Date.now();

    this.sessions.set(result.executionId, result);
    this.recordExecutionTime('compact', Date.now() - startTime);

    return result;
  }

  /**
   * AfterTurn - Post LLM response processing
   * @zh 轮次后 - LLM响应后处理
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @param response - LLM's response
   * @return Updated context state
   */
  async afterTurn(
    stateOrExecutionId: ContextState | string,
    response: string
  ): Promise<ContextState> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found`);
    }

    // Add response as assistant message
    const responseMessage: Message = {
      id: randomUUID(),
      role: 'assistant',
      content: response,
      timestamp: Date.now(),
    };

    state.messages.push(responseMessage);
    state.tokenCount = this.estimateTokens(state.messages);
    state.phase = 'after_turn';
    state.lastModified = Date.now();

    logDebug(
      `${this.logPrefix} AfterTurn | exec=${state.executionId} ` +
      `| response_len=${response.length}`
    );

    const result = await this.executeHookChain(
      'afterTurn',
      state,
      async (plugin, s) => await plugin.afterTurn(s, response)
    );

    result.phase = 'idle';
    result.lastModified = Date.now();

    this.sessions.set(result.executionId, result);
    this.recordExecutionTime('afterTurn', Date.now() - startTime);

    return result;
  }

  /**
   * PrepareSubagentSpawn - Configure subagent before spawning
   * @zh 准备子智能体生成 - 生成前配置子智能体
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @param blueprint - Subagent blueprint to configure
   * @return Updated state and configured blueprint
   */
  async prepareSubagentSpawn(
    stateOrExecutionId: ContextState | string,
    blueprint: SubagentBlueprint
  ): Promise<{ state: ContextState; blueprint: SubagentBlueprint }> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found`);
    }

    state.phase = 'preparing_subagent';
    state.lastModified = Date.now();

    logInfo(
      `${this.logPrefix} PrepareSubagentSpawn | exec=${state.executionId} ` +
      `| subagent=${blueprint.name}`
    );

    let currentState = state;
    let currentBlueprint = blueprint;

    // Execute hook chain
    for (const plugin of this.plugins) {
      try {
        const result = await plugin.prepareSubagentSpawn(currentState, currentBlueprint);
        currentState = result.state;
        currentBlueprint = result.blueprint;

        currentState.processedBy.push(plugin.id);
      } catch (error) {
        const err = this.handleError(plugin.id, 'prepareSubagentSpawn', error);
        logWarn(
          `${this.logPrefix} Plugin ${plugin.id} error in prepareSubagentSpawn: ${err.message}`
        );
        currentState.errors.push(err);

        if (this.config.enableStrictMode) {
          throw error;
        }
      }
    }

    currentState.phase = 'idle';
    currentState.lastModified = Date.now();

    this.sessions.set(currentState.executionId, currentState);
    this.recordExecutionTime('prepareSubagentSpawn', Date.now() - startTime);

    return { state: currentState, blueprint: currentBlueprint };
  }

  /**
   * OnSubagentEnded - Merge subagent results back
   * @zh 子智能体结束 - 将子智能体结果合并回主上下文
   *
   * @param stateOrExecutionId - Current state or execution ID
   * @param result - Subagent execution result
   * @return Updated context state with merged results
   */
  async onSubagentEnded(
    stateOrExecutionId: ContextState | string,
    result: SubagentResult
  ): Promise<ContextState> {
    const state = await this.resolveState(stateOrExecutionId);
    const startTime = Date.now();

    if (!state) {
      throw new Error(`Session not found`);
    }

    // Add subagent result as message
    const resultMessage: Message = {
      id: randomUUID(),
      role: 'system',
      content: `[Subagent ${result.name}] ${result.content}`,
      timestamp: Date.now(),
      metadata: {
        subagentId: result.subagentId,
        subagentResult: true,
        extractedFacts: result.extractedFacts,
      },
    };

    state.messages.push(resultMessage);
    state.tokenCount = this.estimateTokens(state.messages);
    state.phase = 'subagent_ended';
    state.lastModified = Date.now();

    logInfo(
      `${this.logPrefix} OnSubagentEnded | exec=${state.executionId} ` +
      `| subagent=${result.name} | success=${result.metrics.success}`
    );

    const finalState = await this.executeHookChain(
      'onSubagentEnded',
      state,
      async (plugin, s) => await plugin.onSubagentEnded(s, result)
    );

    finalState.phase = 'idle';
    finalState.lastModified = Date.now();

    this.sessions.set(finalState.executionId, finalState);
    this.recordExecutionTime('onSubagentEnded', Date.now() - startTime);

    return finalState;
  }

  // ===========================================================================
  // State Management
  // ===========================================================================

  /**
   * Get current state for execution
   * @zh 获取执行的当前状态
   */
  async getState(executionId: string): Promise<ContextState | null> {
    return this.sessions.get(executionId) ?? null;
  }

  /**
   * Update state directly
   * @zh 直接更新状态
   */
  async setState(state: ContextState): Promise<void> {
    state.lastModified = Date.now();
    this.sessions.set(state.executionId, state);
  }

  /**
   * Clear session
   * @zh 清除会话
   */
  async clearSession(executionId: string): Promise<void> {
    const state = this.sessions.get(executionId);
    if (state) {
      // Persist if enabled
      if (this.config.enablePersistence && this.config.persistenceAdapter) {
        await this.config.persistenceAdapter.save(state);
      }
    }
    this.sessions.delete(executionId);
    logInfo(`${this.logPrefix} Session cleared: ${executionId}`);
  }

  /**
   * Clear all sessions
   * @zh 清除所有会话
   */
  async clearAllSessions(): Promise<void> {
    this.sessions.clear();
    logInfo(`${this.logPrefix} All sessions cleared`);
  }

  // ===========================================================================
  // Statistics & Info
  // ===========================================================================

  /**
   * Get manager statistics
   * @zh 获取管理器统计信息
   */
  getStatistics(): ManagerStatistics {
    return { ...this.stats };
  }

  /**
   * Get configuration
   * @zh 获取配置
   */
  getConfig(): Readonly<typeof this.config> {
    return this.config;
  }

  // ===========================================================================
  // Private Helpers
  // ===========================================================================

  /**
   * Resolve state from string ID or direct state object
   * @zh 从字符串ID或直接状态对象解析状态
   */
  private async resolveState(
    stateOrId: ContextState | string
  ): Promise<ContextState | null> {
    if (typeof stateOrId === 'string') {
      return this.sessions.get(stateOrId) ?? null;
    }
    return stateOrId;
  }

  /**
   * Execute hook chain using onion model
   * @zh 使用洋葱模型执行钩子链
   */
  private async executeHookChain<T>(
    hookName: keyof IContextPlugin,
    initialState: ContextState,
    hookExecutor: (plugin: IContextPlugin, state: ContextState) => Promise<T>
  ): Promise<T> {
    let currentState = initialState;
    let lastResult: T | undefined;

    // Initialize hook execution counter
    if (!this.stats.hookExecutions[hookName]) {
      this.stats.hookExecutions[hookName] = 0;
    }

    // Execute each plugin in priority order
    for (const plugin of this.plugins) {
      // Skip if plugin doesn't implement this hook
      const hook = (plugin as Record<string, unknown>)[hookName];
      if (typeof hook !== 'function') {
        continue;
      }

      try {
        // Update processedBy
        currentState.processedBy.push(plugin.id);

        // Execute hook with timeout
        const result = await this.executeWithTimeout(
          hookName,
          async () => await hookExecutor(plugin, currentState)
        );

        lastResult = result;

        // If result is a state, update current state
        if (this.isContextState(result)) {
          currentState = result;
        }

        this.stats.hookExecutions[hookName]++;
      } catch (error) {
        const err = this.handleError(plugin.id, hookName, error);
        logWarn(
          `${this.logPrefix} Plugin ${plugin.id} error in ${hookName}: ${err.message}`
        );

        // Add to state errors
        currentState.errors.push(err);

        // In strict mode, throw
        if (this.config.enableStrictMode) {
          throw error;
        }

        // Continue with current state
      }
    }

    // If result was a state, return final state
    if (this.isContextState(lastResult)) {
      return lastResult as T;
    }

    // Otherwise return the state after all plugins
    return currentState as T;
  }

  /**
   * Check if value is ContextState
   * @zh 检查值是否为ContextState
   */
  private isContextState(value: unknown): value is ContextState {
    return (
      typeof value === 'object' &&
      value !== null &&
      'executionId' in value &&
      'messages' in value
    );
  }

  /**
   * Execute with timeout
   * @zh 带超时执行
   */
  private async executeWithTimeout<T>(
    hookName: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const timeout = this.config.hookOptions.timeout ?? 30000;

    return Promise.race([
      fn(),
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error(`Hook ${hookName} timed out`)), timeout)
      ),
    ]);
  }

  /**
   * Handle and normalize errors
   * @zh 处理和规范化错误
   */
  private handleError(
    pluginId: string,
    hook: string,
    error: unknown
  ): ContextError {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;

    this.stats.totalErrors++;

    return {
      pluginId,
      hook: hook as keyof IContextPlugin,
      message,
      stack,
      timestamp: Date.now(),
      fatal: false,
    };
  }

  /**
   * Record execution time
   * @zh 记录执行时间
   */
  private recordExecutionTime(hookName: string, duration: number): void {
    if (!this.stats.avgExecutionTime[hookName]) {
      this.stats.avgExecutionTime[hookName] = 0;
    }

    const count = this.stats.hookExecutions[hookName] || 1;
    const current = this.stats.avgExecutionTime[hookName];
    this.stats.avgExecutionTime[hookName] = (current * (count - 1) + duration) / count;
  }

  /**
   * Estimate token count (rough approximation)
   * @zh 估算token数量（粗略近似）
   */
  private estimateTokens(messages: Message[]): number {
    // Rough approximation: 1 token ≈ 4 characters
    const totalChars = messages.reduce(
      (sum, msg) => sum + (msg.content?.length ?? 0) + (msg.name?.length ?? 0),
      0
    );
    return Math.ceil(totalChars / 4);
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create Lifecycle Context Manager
 * @zh 创建生命周期上下文管理器
 */
export function createLifecycleContextManager(
  config?: LifecycleContextManagerConfig
): LifecycleContextManager {
  return new LifecycleContextManager(config);
}

// ============================================================================
// Export
// ============================================================================

export { LifecycleContextManager, createLifecycleContextManager };
export type {
  LifecycleContextManagerConfig,
  ManagerStatistics,
  PersistenceAdapter,
};
