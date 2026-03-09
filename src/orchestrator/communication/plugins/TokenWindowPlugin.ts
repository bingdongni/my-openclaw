/**
 * @file TokenWindowPlugin.ts
 * @description Token Window Sliding Plugin - FIFO Context Compression
 * @zh Token窗口滑动插件 - FIFO上下文压缩
 *
 * ============================================================================
 * ARCHITECTURE: Sliding Window Context Management
 * ============================================================================
 *
 * This plugin implements a simple but effective token-based sliding window:
 * - Monitors token count during assemble
 * - Uses FIFO (First-In-First-Out) truncation when limit is exceeded
 * - Always preserves System Prompt
 * - Configurable window size
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                    Token Window Operation                             │
 * │                                                                      │
 * │  ┌─────────────────────────────────────────────────────────────┐   │
 * │  │  ASSEMBLY PHASE                                             │   │
 * │  │                                                              │   │
 * │  │  ┌─────────┐                                                 │   │
 * │  │  │ Check   │ ──► Token Count < Limit?                       │   │
 * │  │  │ Tokens  │      │                                          │   │
 * │  │  └────┬────┘      │ No                                        │   │
 * │  │       │           ▼                                           │   │
 * │  │  ┌────▼─────────────────────────┐                             │   │
 * │  │  │     FIFO TRUNCATION          │                             │   │
 * │  │  │                              │                             │   │
 * │  │  │  [Oldest messages...]        │                             │   │
 * │  │  │  [Older messages...]        │                             │   │
 * │  │  │  [Latest messages] ← KEPT  │                             │   │
 * │  │  │                              │                             │   │
 * │  │  │  ✓ System Prompt PRESERVED   │                             │   │
 * │  │  │  ✓ Latest Context KEPT      │                             │   │
 * │  │  │  ✓ User Messages TRUNCATED   │                             │   │
 * │  │  └──────────────────────────────┘                             │   │
 * │  │                                                              │   │
 * │  └──────────────────────────────────────────────────────────────┘   │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * const plugin = new TokenWindowPlugin({
 *   windowSize: 20,           // Keep last 20 messages
 *   tokenLimit: 8000,         // Trigger compaction at 8000 tokens
 *   preserveSystemPrompt: true,
 *   minMessagesToKeep: 2,
 * });
 *
 * manager.use(plugin);
 * ```
 */

import { logDebug, logInfo, logWarn } from '../../../logger.js';
import type {
  IContextPlugin,
  ContextState,
  Message,
} from '../IContextPlugin.js';

/**
 * TokenWindowPlugin Configuration
 * @zh Token窗口插件配置
 */
export interface TokenWindowPluginConfig {
  /** Maximum number of messages to keep */
  windowSize?: number;
  /** Token limit that triggers compaction */
  tokenLimit?: number;
  /** Always preserve system prompt */
  preserveSystemPrompt?: boolean;
  /** Minimum messages to keep regardless of token count */
  minMessagesToKeep?: number;
  /** Enable aggressive mode (reduce more aggressively) */
  aggressiveMode?: boolean;
  /** Reduction factor in aggressive mode */
  reductionFactor?: number;
}

/**
 * TokenWindowPlugin
 * @zh Token窗口滑动插件
 *
 * A basic context management plugin that implements FIFO sliding window truncation.
 * Always keeps system prompt and latest messages.
 */
export class TokenWindowPlugin implements IContextPlugin {
  // ===========================================================================
  // Properties
  // ===========================================================================

  readonly id: string = 'token-window-plugin';
  readonly name: string = 'Token Window Plugin';
  readonly priority: number = 10; // Low priority - runs after RAG, before others
  readonly version: string = '1.0.0';

  private config: Required<TokenWindowPluginConfig>;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create TokenWindowPlugin
   * @zh 创建Token窗口插件
   */
  constructor(config: TokenWindowPluginConfig = {}) {
    this.config = {
      windowSize: config.windowSize ?? 20,
      tokenLimit: config.tokenLimit ?? 8000,
      preserveSystemPrompt: config.preserveSystemPrompt ?? true,
      minMessagesToKeep: config.minMessagesToKeep ?? 2,
      aggressiveMode: config.aggressiveMode ?? false,
      reductionFactor: config.reductionFactor ?? 0.5,
    };

    logInfo(
      `[TokenWindowPlugin] Initialized | windowSize=${this.config.windowSize} ` +
      `| tokenLimit=${this.config.tokenLimit} | preserveSystem=${this.config.preserveSystemPrompt}`
    );
  }

  // ===========================================================================
  // Lifecycle Hooks
  // ===========================================================================

  /**
   * Bootstrap - Initialize plugin state
   * @zh 引导 - 初始化插件状态
   */
  async bootstrap(state: ContextState): Promise<ContextState> {
    // Initialize metadata
    state.metadata.tokenWindow = {
      initialized: true,
      config: { ...this.config },
      compactionCount: 0,
    };

    return state;
  }

  /**
   * Ingest - Track new messages
   * @zh 摄入 - 跟踪新消息
   */
  async ingest(state: ContextState, newMessages: Message[]): Promise<ContextState> {
    // Track ingest metrics
    const windowMeta = state.metadata.tokenWindow as Record<string, unknown> || {};
    windowMeta.lastIngestCount = newMessages.length;
    windowMeta.lastIngestTime = Date.now();
    state.metadata.tokenWindow = windowMeta;

    return state;
  }

  /**
   * Assemble - Check and truncate if needed
   * @zh 组装 - 检查并在需要时截断
   */
  async assemble(state: ContextState): Promise<ContextState> {
    // Check if truncation is needed
    if (state.tokenCount <= this.config.tokenLimit) {
      return state;
    }

    logInfo(
      `[TokenWindowPlugin] Truncation needed | ` +
      `current=${state.tokenCount} | limit=${this.config.tokenLimit}`
    );

    return this.compact(state, this.config.tokenLimit);
  }

  /**
   * Compact - Execute FIFO truncation
   * @zh 压缩 - 执行FIFO截断
   */
  async compact(state: ContextState, tokenLimit: number): Promise<ContextState> {
    // Update phase
    state.phase = 'compacting';

    const originalCount = state.messages.length;
    const originalTokens = state.tokenCount;

    // Separate system messages from regular messages
    const systemMessages = state.messages.filter(
      msg => msg.role === 'system' && this.isSystemPromptMessage(msg)
    );
    const regularMessages = state.messages.filter(
      msg => !this.isSystemPromptMessage(msg)
    );

    // Calculate target token count
    let targetTokens = tokenLimit;
    if (this.config.aggressiveMode) {
      targetTokens = Math.floor(tokenLimit * this.config.reductionFactor);
    }

    // Truncate regular messages using sliding window
    const truncatedRegular = this.truncateMessages(
      regularMessages,
      targetTokens,
      this.config.windowSize,
      this.config.minMessagesToKeep
    );

    // Reconstruct messages: system first, then regular
    state.messages = [...systemMessages, ...truncatedRegular];

    // Recalculate tokens
    state.tokenCount = this.estimateTokens(state.messages);

    // Update metadata
    const windowMeta = state.metadata.tokenWindow as Record<string, unknown> || {};
    windowMeta.compactionCount = ((windowMeta.compactionCount as number) || 0) + 1;
    windowMeta.lastCompactionTime = Date.now();
    windowMeta.messagesRemoved = originalCount - state.messages.length;
    windowMeta.tokensRemoved = originalTokens - state.tokenCount;
    state.metadata.tokenWindow = windowMeta;

    logInfo(
      `[TokenWindowPlugin] Compaction complete | ` +
      `msgs=${originalCount}→${state.messages.length} | ` +
      `tokens=${originalTokens}→${state.tokenCount}`
    );

    // Check if still over limit (fallback)
    if (state.tokenCount > tokenLimit && truncatedRegular.length > this.config.minMessagesToKeep) {
      logWarn(
        `[TokenWindowPlugin] Still over limit, aggressive truncation needed | ` +
        `tokens=${state.tokenCount} > ${tokenLimit}`
      );

      // More aggressive truncation
      const moreTruncated = truncatedRegular.slice(-this.config.minMessagesToKeep);
      state.messages = [...systemMessages, ...moreTruncated];
      state.tokenCount = this.estimateTokens(state.messages);
    }

    return state;
  }

  /**
   * AfterTurn - Update metadata
   * @zh 轮次后 - 更新元数据
   */
  async afterTurn(state: ContextState, response: string): Promise<ContextState> {
    // Update turn count
    const windowMeta = state.metadata.tokenWindow as Record<string, unknown> || {};
    windowMeta.turnCount = ((windowMeta.turnCount as number) || 0) + 1;
    state.metadata.tokenWindow = windowMeta;

    return state;
  }

  /**
   * PrepareSubagentSpawn - Pass through (no special handling)
   * @zh 准备子智能体生成 - 直通
   */
  async prepareSubagentSpawn(
    state: ContextState,
    blueprint: import('../IContextPlugin.js').SubagentBlueprint
  ): Promise<{ state: ContextState; blueprint: import('../IContextPlugin.js').SubagentBlueprint }> {
    return { state, blueprint };
  }

  /**
   * OnSubagentEnded - Pass through
   * @zh 子智能体结束 - 直通
   */
  async onSubagentEnded(
    state: ContextState,
    result: import('../IContextPlugin.js').SubagentResult
  ): Promise<ContextState> {
    return state;
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  /**
   * Check if message is the system prompt
   * @zh 检查消息是否为系统提示
   */
  private isSystemPromptMessage(msg: Message): boolean {
    // System prompt is usually the first message or has specific content
    return msg.role === 'system' && msg.content.includes('You are');
  }

  /**
   * Truncate messages using sliding window
   * @zh 使用滑动窗口截断消息
   */
  private truncateMessages(
    messages: Message[],
    targetTokens: number,
    windowSize: number,
    minToKeep: number
  ): Message[] {
    if (messages.length <= minToKeep) {
      return messages;
    }

    // Start with most recent messages
    let result: Message[] = [];
    let currentTokens = 0;

    // Take from the end (most recent)
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      const msgTokens = this.estimateTokens([msg]);

      // Check if adding this message would exceed target
      if (currentTokens + msgTokens > targetTokens && result.length >= minToKeep) {
        break;
      }

      // Add to front of result (to maintain order)
      result.unshift(msg);
      currentTokens += msgTokens;

      // Limit by window size
      if (result.length >= windowSize) {
        break;
      }
    }

    // Ensure minimum messages
    if (result.length < minToKeep) {
      result = messages.slice(-minToKeep);
    }

    return result;
  }

  /**
   * Estimate tokens for messages
   * @zh 估算消息的token数量
   */
  private estimateTokens(messages: Message[]): number {
    // Rough approximation: 1 token ≈ 4 characters
    const totalChars = messages.reduce(
      (sum, msg) => sum + (msg.content?.length ?? 0),
      0
    );
    return Math.ceil(totalChars / 4);
  }

  /**
   * Get plugin configuration
   * @zh 获取插件配置
   */
  getConfig(): Readonly<typeof this.config> {
    return this.config;
  }

  /**
   * Update configuration
   * @zh 更新配置
   */
  updateConfig(config: Partial<TokenWindowPluginConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

// ============================================================================
// Export
// ============================================================================

export { TokenWindowPlugin };
export type { TokenWindowPluginConfig };
