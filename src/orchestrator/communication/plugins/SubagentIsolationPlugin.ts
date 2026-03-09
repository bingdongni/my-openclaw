/**
 * @file SubagentIsolationPlugin.ts
 * @description Subagent Isolation Plugin - Multi-agent Context Isolation
 * @zh 子智能体隔离插件 - 多智能体上下文隔离
 *
 * ============================================================================
 * ARCHITECTURE: Multi-agent Context Isolation
 * ============================================================================
 *
 * This plugin ensures subagents have clean, isolated working spaces:
 * - Intercepts prepareSubagentSpawn to configure memory level
 * - Determines what context to pass to subagents
 * - Handles result merging on subagent completion
 * - Prevents main thread's verbose history from polluting subagent context
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                    Subagent Isolation Flow                            │
 * │                                                                      │
 * │  ┌─────────────────────────────────────────────────────────────┐   │
 * │  │              MAIN AGENT CONTEXT                             │   │
 │  │  │  ┌────────────────────────────────────────────────────┐   │   │
 │  │  │  │ System Prompt (preserved)                        │   │   │
 │  │  │  │ ──────────────────────────────────────────────── │   │   │
 │  │  │  │ [Long conversation history...] ❌ NOT passed    │   │   │
 │  │  │  │ [Irrelevant context...]       ❌ NOT passed    │   │   │
 │  │  │  │ [Latest task context...]     ✓ Passed         │   │   │
 │  │  │  └────────────────────────────────────────────────────┘   │   │
 │  │  └──────────────────────────────────────────────────────────────┘   │
 │  │                              │                                     │
 │  │                              ▼                                     │
 │  │  ┌──────────────────────────────────────────────────────────────┐ │
 *  │  │            prepareSubagentSpawn Hook                          │ │
 *  │  │                                                            │ │
 *  │  │  Decision Matrix:                                          │ │
 *  │  │  ┌─────────────────┬──────────────────────────────┐      │ │
 *  │  │  │ Task Type       │ Memory Level                 │      │ │
 *  │  │  ├─────────────────┼──────────────────────────────┤      │ │
 *  │  │  │ Simple query    │ none / task_only           │      │ │
 *  │  │  │ Analysis        │ summary / partial          │      │ │
 *  │  │  │ Complex planning│ full (with limits)         │      │ │
 *  │  │  └─────────────────┴──────────────────────────────┘      │ │
 *  │  └──────────────────────────────────────────────────────────────┘ │
 *  │                              │                                     │
 *  │                              ▼                                     │
 *  │  ┌──────────────────────────────────────────────────────────────┐ │
 *  │  │              SUBAGENT CONTEXT (ISOLATED)                     │ │
 *  │  │  ┌────────────────────────────────────────────────────┐      │ │
 *  │  │  │ System Prompt (from blueprint)                   │      │ │
 *  │  │  │ ──────────────────────────────────────────────── │      │ │
 *  │  │  │ Task Description (from blueprint)               │      │ │
 *  │  │  │ Relevant Context (extracted)                    │      │ │
 *  │  │  │ (Clean & Minimal)                               │      │ │
 *  │  │  └────────────────────────────────────────────────────┘      │ │
 *  │  └──────────────────────────────────────────────────────────────┘ │
 *  │                              │                                     │
 *  │                              ▼                                     │
 *  │  ┌──────────────────────────────────────────────────────────────┐ │
 *  │  │               onSubagentEnded Hook                          │ │
 *  │  │                                                            │ │
 *  │  │  1. Extract key facts from subagent result               │ │
 *  │  │  2. Merge relevant findings into main context            │ │
 *  │  │  3. Clean up subagent-specific resources                 │ │
 *  │  └──────────────────────────────────────────────────────────────┘ │
 *  │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * const plugin = new SubagentIsolationPlugin({
 *   defaultMemoryLevel: 'summary',
 *   maxHistoryMessages: 5,
 *   enableFactExtraction: true,
 *   extractPatterns: [
 *     /key finding: (.+)/i,
 *     /important: (.+)/i,
 *   ],
 * });
 *
 * manager.use(plugin);
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logInfo, logWarn } from '../../../logger.js';
import type {
  IContextPlugin,
  ContextState,
  Message,
  SubagentBlueprint,
  SubagentResult,
  SubagentMemoryLevel,
} from '../IContextPlugin.js';

/**
 * SubagentIsolationPlugin Configuration
 * @zh 子智能体隔离插件配置
 */
export interface SubagentIsolationPluginConfig {
  /** Default memory level for subagents */
  defaultMemoryLevel?: SubagentMemoryLevel;
  /** Maximum conversation history messages to pass */
  maxHistoryMessages?: number;
  /** Enable automatic fact extraction from results */
  enableFactExtraction?: boolean;
  /** Patterns to extract key facts from responses */
  extractPatterns?: RegExp[];
  /** Maximum context length for subagent */
  maxSubagentContextTokens?: number;
  /** Enable context summarization */
  enableSummarization?: boolean;
  /** Summarization prompt template */
  summarizationPrompt?: string;
}

/**
 * SubagentIsolationPlugin
 * @zh 子智能体隔离插件
 *
 * Ensures clean isolation between main agent and subagents,
 * preventing context pollution while maintaining necessary task context.
 */
export class SubagentIsolationPlugin implements IContextPlugin {
  // ===========================================================================
  // Properties
  // ===========================================================================

  readonly id: string = 'subagent-isolation-plugin';
  readonly name: string = 'Subagent Isolation Plugin';
  readonly priority: number = 50; // High priority - runs early for subagent config
  readonly version: string = '1.0.0';

  private config: Required<SubagentIsolationPluginConfig>;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create SubagentIsolationPlugin
   * @zh 创建子智能体隔离插件
   */
  constructor(config: SubagentIsolationPluginConfig = {}) {
    this.config = {
      defaultMemoryLevel: config.defaultMemoryLevel ?? 'summary',
      maxHistoryMessages: config.maxHistoryMessages ?? 5,
      enableFactExtraction: config.enableFactExtraction ?? true,
      extractPatterns: config.extractPatterns ?? [
        /key finding: (.+)/i,
        /important: (.+)/i,
        /result: (.+)/i,
        /conclusion: (.+)/i,
      ],
      maxSubagentContextTokens: config.maxSubagentContextTokens ?? 4000,
      enableSummarization: config.enableSummarization ?? true,
      summarizationPrompt: config.summarizationPrompt ??
        'Summarize this conversation into a brief context (max 200 words):\n\n',
    };

    logInfo(
      `[SubagentIsolationPlugin] Initialized | ` +
      `defaultMemory=${this.config.defaultMemoryLevel} | ` +
      `maxHistory=${this.config.maxHistoryMessages}`
    );
  }

  // ===========================================================================
  // Lifecycle Hooks
  // ===========================================================================

  /**
   * Bootstrap - Initialize plugin
   * @zh 引导 - 初始化插件
   */
  async bootstrap(state: ContextState): Promise<ContextState> {
    state.metadata.subagentIsolation = {
      initialized: true,
      subagentsSpawned: 0,
      resultsMerged: 0,
    };

    return state;
  }

  /**
   * Ingest - Pass through
   * @zh 摄入 - 直通
   */
  async ingest(state: ContextState, newMessages: Message[]): Promise<ContextState> {
    return state;
  }

  /**
   * Assemble - Pass through
   * @zh 组装 - 直通
   */
  async assemble(state: ContextState): Promise<ContextState> {
    return state;
  }

  /**
   * Compact - Pass through
   * @zh 压缩 - 直通
   */
  async compact(state: ContextState, tokenLimit: number): Promise<ContextState> {
    return state;
  }

  /**
   * AfterTurn - Pass through
   * @zh 轮次后 - 直通
   */
  async afterTurn(state: ContextState, response: string): Promise<ContextState> {
    return state;
  }

  /**
   * PrepareSubagentSpawn - Configure subagent context isolation
   * @zh 准备子智能体生成 - 配置子智能体上下文隔离
   *
   * This is the CORE hook for subagent isolation. It:
   * 1. Decides what memory level the subagent gets
   * 2. Extracts relevant context from main conversation
   * 3. Configures the blueprint for clean isolation
   */
  async prepareSubagentSpawn(
    state: ContextState,
    blueprint: SubagentBlueprint
  ): Promise<{ state: ContextState; blueprint: SubagentBlueprint }> {
    logInfo(
      `[SubagentIsolationPlugin] Preparing subagent: ${blueprint.name} | ` +
      `requestedLevel=${blueprint.memoryLevel}`
    );

    // Update metadata
    const meta = state.metadata.subagentIsolation as Record<string, unknown> || {};
    meta.subagentsSpawned = ((meta.subagentsSpawned as number) || 0) + 1;
    state.metadata.subagentIsolation = meta;

    // Determine memory level
    const memoryLevel = blueprint.memoryLevel || this.config.defaultMemoryLevel;
    blueprint.memoryLevel = memoryLevel;

    // Generate isolated context based on memory level
    const isolatedContext = await this.generateIsolatedContext(state, blueprint, memoryLevel);

    // Update blueprint with isolated context
    blueprint.config = {
      ...blueprint.config,
      isolatedContext,
      originalMessages: blueprint.inheritContext ? undefined : state.messages.slice(-this.config.maxHistoryMessages),
      memoryLevel,
    };

    // If not inheriting context, ensure clean slate
    if (!blueprint.inheritContext) {
      blueprint.inheritContext = false;
    }

    logDebug(
      `[SubagentIsolationPlugin] Subagent configured | ` +
      `level=${memoryLevel} | contextLength=${isolatedContext.length}`
    );

    return { state, blueprint };
  }

  /**
   * OnSubagentEnded - Merge results back to main context
   * @zh 子智能体结束 - 将结果合并回主上下文
   *
   * This hook:
   * 1. Extracts key facts from subagent's work
   * 2. Merges relevant findings into main context
   * 3. Updates metadata about subagent contributions
   */
  async onSubagentEnded(
    state: ContextState,
    result: SubagentResult
  ): Promise<ContextState> {
    logInfo(
      `[SubagentIsolationPlugin] Subagent ended: ${result.name} | ` +
      `success=${result.metrics.success}`
    );

    // Update metadata
    const meta = state.metadata.subagentIsolation as Record<string, unknown> || {};
    meta.resultsMerged = ((meta.resultsMerged as number) || 0) + 1;
    meta.lastSubagentResult = {
      subagentId: result.subagentId,
      success: result.metrics.success,
      extractedFacts: result.extractedFacts,
    };
    state.metadata.subagentIsolation = meta;

    // Extract facts if enabled
    if (this.config.enableFactExtraction && result.content) {
      const extractedFacts = this.extractFacts(result.content);
      result.extractedFacts = extractedFacts;

      // Add facts to metadata
      state.metadata.extractedFacts = [
        ...((state.metadata.extractedFacts as string[]) || []),
        ...extractedFacts,
      ];
    }

    return state;
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  /**
   * Generate isolated context for subagent based on memory level
   * @zh 根据记忆级别为子智能体生成隔离上下文
   */
  private async generateIsolatedContext(
    state: ContextState,
    blueprint: SubagentBlueprint,
    memoryLevel: SubagentMemoryLevel
  ): Promise<string> {
    switch (memoryLevel) {
      case 'none':
        return this.generateTaskOnlyContext(blueprint);

      case 'task_only':
        return this.generateTaskOnlyContext(blueprint);

      case 'summary':
        return this.generateSummaryContext(state, blueprint);

      case 'partial':
        return this.generatePartialContext(state, blueprint);

      case 'full':
        return this.generateFullContext(state, blueprint);

      default:
        return this.generateTaskOnlyContext(blueprint);
    }
  }

  /**
   * Generate task-only context (most isolated)
   * @zh 生成仅任务上下文（最隔离）
   */
  private generateTaskOnlyContext(blueprint: SubagentBlueprint): string {
    return `
## Task
${blueprint.taskDescription}

## Instructions
- Focus solely on completing the task described above
- Do not consider any previous conversation context
- Report your findings clearly and concisely
`.trim();
  }

  /**
   * Generate summary context
   * @zh 生成摘要上下文
   */
  private generateSummaryContext(state: ContextState, blueprint: SubagentBlueprint): string {
    // Get recent messages (last N)
    const recentMessages = state.messages.slice(-this.config.maxHistoryMessages);

    // Build summary context
    const summaryParts = [
      `## Task`,
      blueprint.taskDescription,
      ``,
      `## Recent Context`,
    ];

    // Add message summaries
    for (const msg of recentMessages) {
      const roleLabel = msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';
      const content = msg.content.length > 200 ? msg.content.slice(0, 200) + '...' : msg.content;
      summaryParts.push(`- ${roleLabel}: ${content}`);
    }

    summaryParts.push(``,
      `## Instructions`,
      `- Complete the task using the context above`,
      `- Focus on the most recent information`,
    );

    return summaryParts.join('\n');
  }

  /**
   * Generate partial context (limited history)
   * @zh 生成部分上下文（有限历史）
   */
  private generatePartialContext(state: ContextState, blueprint: SubagentBlueprint): string {
    const recentMessages = state.messages.slice(-this.config.maxHistoryMessages * 2);

    const contextParts = [
      `## Task`,
      blueprint.taskDescription,
      ``,
      `## Conversation History`,
    ];

    for (const msg of recentMessages) {
      contextParts.push(`**${msg.role}**: ${msg.content}`);
    }

    return contextParts.join('\n\n');
  }

  /**
   * Generate full context (with limits)
   * @zh 生成完整上下文（有限制）
   */
  private generateFullContext(state: ContextState, blueprint: SubagentBlueprint): string {
    // Get messages, truncate if too long
    let messages = state.messages;
    let totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);

    // Truncate if over limit
    const maxChars = this.config.maxSubagentContextTokens * 4; // rough char estimation
    while (totalChars > maxChars && messages.length > this.config.maxHistoryMessages) {
      messages = messages.slice(1); // Remove oldest
      totalChars = messages.reduce((sum, m) => sum + (m.content?.length || 0), 0);
    }

    const contextParts = [
      `## Task`,
      blueprint.taskDescription,
      ``,
      `## Full Context`,
    ];

    for (const msg of messages) {
      contextParts.push(`**${msg.role}**: ${msg.content}`);
    }

    return contextParts.join('\n\n');
  }

  /**
   * Extract key facts from content using patterns
   * @zh 使用模式从内容中提取关键事实
   */
  private extractFacts(content: string): string[] {
    const facts: string[] = [];

    for (const pattern of this.config.extractPatterns) {
      const matches = content.matchAll(new RegExp(pattern, 'gi'));
      for (const match of matches) {
        if (match[1]) {
          facts.push(match[1].trim());
        }
      }
    }

    // Also extract bullet points
    const bulletMatch = content.match(/[-*]\s+(.+)/g);
    if (bulletMatch) {
      facts.push(...bulletMatch.map(b => b.replace(/^[-*]\s+/, '').trim()));
    }

    // Deduplicate and limit
    const uniqueFacts = [...new Set(facts)].slice(0, 10);

    return uniqueFacts;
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
  updateConfig(config: Partial<SubagentIsolationPluginConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

// ============================================================================
// Export
// ============================================================================

export { SubagentIsolationPlugin };
export type { SubagentIsolationPluginConfig };
