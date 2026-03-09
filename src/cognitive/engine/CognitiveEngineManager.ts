/**
 * @file CognitiveEngineManager.ts
 * @description Unified Cognitive Engine Manager - Intelligent Engine Selection and Orchestration
 * @zh 统一认知引擎管理器 - 智能引擎选择与编排
 *
 * ============================================================================
 * ARCHITECTURE: Cognitive Engine Manager
 * ============================================================================
 *
 * This manager provides unified access to all cognitive engines with intelligent
 * automatic selection based on task characteristics:
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                   CognitiveEngineManager                             │
 * │                                                                      │
 * │  ┌──────────────────────────────────────────────────────────────┐   │
 * │  │              Task Analysis & Engine Selection                  │   │
 │  │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌───────────┐  │   │
 * │  │Complexity   │ │Domain      │ │Time        │ │Available  │  │   │
 * │  │Analysis     │ │Detection   │ │Budget      │ │Resources  │  │   │
 │  │└──────┬──────┘└──────┬──────┘└──────┬──────┘└─────┬─────┘  │   │
 │  │       └───────────────┼───────────────┼─────────────┘        │   │
 │  │                       ▼                                   │   │
 │  │              ┌────────────────┐                             │   │
 │  │              │ Engine Selector │                             │   │
 │  │              └────────┬───────┘                             │   │
 │  └──────────────────────┼────────────────────────────────────┘   │
 * │                              │                                      │
 * │    ┌───────────────────────┼────────────────────────┐            │
 * │    │                       ▼                         │            │
 * │    │  ┌──────────────────────────────────────────┐  │            │
 * │    │  │         Cognitive Engine Pool             │  │            │
 * │    │  │                                           │  │            │
 * │    │  │  ┌─────────┐  ┌─────────┐  ┌─────────┐  │  │            │
 * │    │  │  │  ReAct  │  │   ToT   │  │  MCTS   │  │  │            │
 * │    │  │  │  Agent  │  │  Agent  │  │  Agent  │  │  │            │
 * │    │  │  └────┬────┘  └────┬────┘  └────┬────┘  │  │            │
 * │    │  │       │             │            │       │  │            │
 * │    │  │       │    ┌────────┴────────┐  │       │  │            │
 * │    │  │       └────►│     GoT       │◄─┘       │  │            │
 * │    │  │            │     Agent      │          │  │            │
 * │    │  │            └────────────────┘          │  │            │
 * │    │  │                                           │  │            │
 * │    │  └───────────────────────────────────────────┘  │            │
 * │    │                                                      │            │
 * │    └──────────────────────────────────────────────────────┘            │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * Engine Selection Strategy:
 * - ReAct: Simple sequential tasks, tool-heavy workflows
 * - ToT: Complex reasoning with multiple branches, best-first search
 * - MCTS: Strategic planning, game-like scenarios, optimization
 * - GoT: Creative tasks, graph-like reasoning, synthesis
 *
 * @example
 * ```typescript
 * const manager = new CognitiveEngineManager({
 *   provider: openAIProvider,
 *   toolRegistry: toolRegistry,
 *   autoSelect: true,           // 自动选择引擎
 *   defaultEngine: 'react',     // 默认引擎
 * });
 *
 * // 自动选择引擎
 * const result = await manager.execute('Solve math problem');
 *
 * // 手动指定引擎
 * const mctsResult = await manager.execute('Optimize route', { engine: 'mcts' });
 *
 * // 获取引擎信息
 * const info = manager.getEngineInfo();
 * console.log(info);
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type { IModelProvider } from '../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../core/interfaces/IToolRegistry.js';
import type { IAgent, AgentResult, AgentExecutionContext, AgentExecutionOptions } from '../../core/interfaces/IAgent.js';
import type { AgentRole } from '../../core/types.js';

// Import all cognitive engines
import { ReActAgent } from './ReActAgent.js';
import { TreeOfThoughtsAgent } from './TreeOfThoughtsAgent.js';
import { MCTSAgent } from './MCTSEngine.js';
import { GraphOfThoughtsAgent } from './GraphOfThoughtsEngine.js';

// ============================================================================
// Types
// ============================================================================

/**
 * Supported Cognitive Engine Types
 * @zh 支持的认知引擎类型
 */
export type CognitiveEngineType = 'react' | 'tot' | 'mcts' | 'got';

/**
 * Task Complexity Levels
 * @zh 任务复杂度等级
 */
export type TaskComplexity = 'simple' | 'medium' | 'complex';

/**
 * Task Domain Types
 * @zh 任务领域类型
 */
export type TaskDomain = 
  | 'general'         // 一般任务
  | 'math'           // 数学/计算
  | 'reasoning'      // 逻辑推理
  | 'creative'       // 创意生成
  | 'planning'       // 规划/优化
  | 'analysis'       // 分析/研究
  | 'coding'         // 编程
  | 'question_answer'; // 问答

/**
 * Task Analysis Result
 * @zh 任务分析结果
 */
export interface TaskAnalysis {
  complexity: TaskComplexity;
  domain: TaskDomain;
  estimatedSteps: number;
  needsToolUse: boolean;
  needsCreative: boolean;
  needsPlanning: boolean;
  needsMultiplePaths: boolean;
  confidence: number;
}

/**
 * Engine Selection Options
 * @zh 引擎选择选项
 */
export interface EngineSelectionOptions {
  /** Force specific engine type */
  engine?: CognitiveEngineType;
  /** Task analysis hint */
  hint?: Partial<TaskAnalysis>;
  /** Override auto-selection */
  overrideAutoSelect?: boolean;
}

/**
 * Cognitive Engine Manager Configuration
 * @zh 认知引擎管理器配置
 */
export interface CognitiveEngineManagerConfig {
  /** Model provider */
  provider: IModelProvider;
  /** Tool registry */
  toolRegistry?: IToolRegistry;
  /** Model name */
  model?: string;
  /** Enable auto engine selection */
  autoSelect?: boolean;
  /** Default engine when auto-select is disabled */
  defaultEngine?: CognitiveEngineType;
  /** Enable engine pooling for reuse */
  enablePool?: boolean;
  /** Custom engine preferences */
  enginePreferences?: Partial<Record<CognitiveEngineType, {
    enabled: boolean;
    priority: number;
  }>>;
}

/**
 * Engine Information
 * @zh 引擎信息
 */
export interface EngineInfo {
  type: CognitiveEngineType;
  name: string;
  description: string;
  bestFor: string[];
  complexity: TaskComplexity[];
  enabled: boolean;
}

/**
 * Execution Result with Engine Info
 * @zh 包含引擎信息的执行结果
 */
export interface CognitiveExecutionResult extends AgentResult {
  engineUsed: CognitiveEngineType;
  taskAnalysis?: TaskAnalysis;
}

// ============================================================================
// Engine Selector
// ============================================================================

/**
 * Intelligent Engine Selector
 * @zh 智能引擎选择器
 */
class EngineSelector {
  private config: CognitiveEngineManagerConfig;

  constructor(config: CognitiveEngineManagerConfig) {
    this.config = config;
  }

  /**
   * Analyze task to determine characteristics
   * @zh 分析任务特征
   */
  analyzeTask(task: string): TaskAnalysis {
    const taskLower = task.toLowerCase();

    // Detect domain
    let domain: TaskDomain = 'general';
    if (/\b(calculate|compute|solve|equation|math|prove|derivative|integral)\b/.test(taskLower)) {
      domain = 'math';
    } else if (/\b(analyze|research|investigate|explore|study)\b/.test(taskLower)) {
      domain = 'analysis';
    } else if (/\b(write|create|generate|compose|design|imagine)\b/.test(taskLower)) {
      domain = 'creative';
    } else if (/\b(plan|optimize|route|schedule|strateg|decide)\b/.test(taskLower)) {
      domain = 'planning';
    } else if (/\b(code|program|debug|implement|function|algorithm)\b/.test(taskLower)) {
      domain = 'coding';
    } else if (/\b(reason|logic|infer|conclude|deduce)\b/.test(taskLower)) {
      domain = 'reasoning';
    } else if (/\b(what|why|how|when|where|who|which)\b/.test(taskLower) && task.length < 200) {
      domain = 'question_answer';
    }

    // Estimate complexity
    let complexity: TaskComplexity = 'simple';
    const wordCount = task.split(/\s+/).length;
    const hasMultipleParts = task.includes(' and ') || task.includes(';') || task.includes(',');
    const hasConditions = /\b(if|when|unless|while)\b/.test(taskLower);
    const hasComparison = /\b(better|worse|more|less|compare|versus)\b/.test(taskLower);

    if (wordCount > 100 || hasMultipleParts || hasConditions || hasComparison) {
      complexity = 'complex';
    } else if (wordCount > 30 || hasMultipleParts) {
      complexity = 'medium';
    }

    // Estimate steps
    let estimatedSteps = 1;
    if (complexity === 'medium') estimatedSteps = 3;
    if (complexity === 'complex') estimatedSteps = 5;

    // Detect requirements
    const needsToolUse = /\b(search|look up|find|calculate|check|verify)\b/.test(taskLower);
    const needsCreative = domain === 'creative' || /\b(creative|novel|unique|original)\b/.test(taskLower);
    const needsPlanning = domain === 'planning' || /\b(optimize|minimize|maximize|best|path|route)\b/.test(taskLower);
    const needsMultiplePaths = complexity === 'complex' || /\b(all|every|possible|alternatives)\b/.test(taskLower);

    // Calculate confidence
    let confidence = 0.7;
    if (domain !== 'general') confidence += 0.1;
    if (complexity !== 'simple') confidence += 0.1;
    if (needsToolUse || needsPlanning || needsMultiplePaths) confidence += 0.1;

    return {
      complexity,
      domain,
      estimatedSteps,
      needsToolUse,
      needsCreative,
      needsPlanning,
      needsMultiplePaths,
      confidence: Math.min(confidence, 0.95),
    };
  }

  /**
   * Select best engine based on task analysis
   * @zh 根据任务分析选择最佳引擎
   */
  selectEngine(analysis: TaskAnalysis): CognitiveEngineType {
    const preferences = this.config.enginePreferences || {};

    // Rule-based selection
    const { domain, complexity, needsToolUse, needsCreative, needsPlanning, needsMultiplePaths } = analysis;

    // MCTS for planning/optimization
    if (needsPlanning || domain === 'planning') {
      if (preferences.mcts?.enabled !== false) return 'mcts';
    }

    // GoT for creative tasks
    if (needsCreative || domain === 'creative') {
      if (preferences.got?.enabled !== false) return 'got';
    }

    // ToT for complex reasoning with multiple paths
    if (needsMultiplePaths || complexity === 'complex') {
      if (preferences.tot?.enabled !== false) return 'tot';
    }

    // ReAct for simple/tool-heavy tasks
    if (complexity === 'simple' || needsToolUse) {
      return 'react';
    }

    // Default based on complexity
    if (complexity === 'medium') {
      return preferences.tot?.priority && preferences.tot.priority > (preferences.react?.priority || 0) ? 'tot' : 'react';
    }

    // Fallback
    return this.config.defaultEngine || 'react';
  }
}

// ============================================================================
// Cognitive Engine Manager
// ============================================================================

/**
 * Unified Cognitive Engine Manager
 * @zh 统一认知引擎管理器
 */
export class CognitiveEngineManager {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly provider: IModelProvider;
  private readonly toolRegistry?: IToolRegistry;
  private readonly model: string;
  private readonly autoSelect: boolean;
  private readonly defaultEngine: CognitiveEngineType;
  private readonly enablePool: boolean;

  /** Engine pool for reuse */
  private enginePool: Map<CognitiveEngineType, IAgent> = new Map();

  /** Engine selector */
  private selector: EngineSelector;

  /** Default role for agents */
  private defaultRole: AgentRole = {
    id: 'default',
    name: 'Cognitive Agent',
    description: 'General cognitive agent',
    systemPrompt: 'You are a helpful AI assistant.',
  };

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create Cognitive Engine Manager
   * @zh 创建认知引擎管理器
   */
  constructor(config: CognitiveEngineManagerConfig) {
    this.provider = config.provider;
    this.toolRegistry = config.toolRegistry;
    this.model = config.model || config.provider.defaultModel;
    this.autoSelect = config.autoSelect ?? true;
    this.defaultEngine = config.defaultEngine || 'react';
    this.enablePool = config.enablePool ?? true;

    this.selector = new EngineSelector(config);

    logInfo(
      `[CognitiveEngineManager] Initialized | autoSelect=${this.autoSelect} | ` +
      `default=${this.defaultEngine}`
    );
  }

  // ===========================================================================
  // Public API
  // ===========================================================================

  /**
   * Execute task with automatic engine selection
   * @zh 使用自动引擎选择执行任务
   */
  async execute(
    task: string,
    options?: EngineSelectionOptions
  ): Promise<CognitiveExecutionResult> {
    // Determine which engine to use
    let engineType: CognitiveEngineType;
    let taskAnalysis: TaskAnalysis;

    if (options?.engine && !options.overrideAutoSelect) {
      engineType = options.engine;
      taskAnalysis = this.selector.analyzeTask(task);
    } else if (this.autoSelect && !options?.engine) {
      taskAnalysis = this.selector.analyzeTask(task);
      engineType = this.selector.selectEngine(taskAnalysis);
      logInfo(`[CognitiveEngineManager] Auto-selected engine: ${engineType} (${taskAnalysis.complexity}/${taskAnalysis.domain})`);
    } else {
      engineType = options?.engine || this.defaultEngine;
      taskAnalysis = options?.hint || this.selector.analyzeTask(task);
    }

    // Get or create engine
    const engine = this.getEngine(engineType);

    // Execute
    const result = await engine.executeTask(task) as CognitiveExecutionResult;

    // Attach metadata
    result.engineUsed = engineType;
    result.taskAnalysis = taskAnalysis;

    logInfo(
      `[CognitiveEngineManager] Completed with ${engineType} | ` +
      `success=${result.success} | time=${result.metadata.executionTime}ms`
    );

    return result;
  }

  /**
   * Execute with specific engine
   * @zh 使用指定引擎执行
   */
  async executeWith(
    engineType: CognitiveEngineType,
    task: string,
    context?: Partial<AgentExecutionContext>,
    options?: AgentExecutionOptions
  ): Promise<CognitiveExecutionResult> {
    const engine = this.getEngine(engineType);
    const taskAnalysis = this.selector.analyzeTask(task);

    const result = await engine.executeTask(task, context, options) as CognitiveExecutionResult;
    result.engineUsed = engineType;
    result.taskAnalysis = taskAnalysis;

    return result;
  }

  /**
   * Get engine by type
   * @zh 根据类型获取引擎
   */
  getEngine(type: CognitiveEngineType): IAgent {
    // Return from pool if enabled
    if (this.enablePool && this.enginePool.has(type)) {
      return this.enginePool.get(type)!;
    }

    // Create new engine
    const engine = this.createEngine(type);

    // Store in pool
    if (this.enablePool) {
      this.enginePool.set(type, engine);
    }

    return engine;
  }

  /**
   * Create engine instance
   * @zh 创建引擎实例
   */
  private createEngine(type: CognitiveEngineType): IAgent {
    switch (type) {
      case 'react':
        return new ReActAgent({
          id: `react-${randomUUID().slice(0, 8)}`,
          name: 'ReAct Agent',
          role: this.defaultRole,
          provider: this.provider,
          toolRegistry: this.toolRegistry,
          model: this.model,
          maxSteps: 10,
        });

      case 'tot':
        return new TreeOfThoughtsAgent({
          id: `tot-${randomUUID().slice(0, 8)}`,
          name: 'ToT Agent',
          role: this.defaultRole,
          generator: this.provider,
          evaluator: this.provider,
          toolRegistry: this.toolRegistry,
          generatorModel: this.model,
          evaluatorModel: this.model,
          maxDepth: 5,
          branchCount: 5,
          selectCount: 3,
        });

      case 'mcts':
        return new MCTSAgent({
          id: `mcts-${randomUUID().slice(0, 8)}`,
          name: 'MCTS Agent',
          role: this.defaultRole,
          provider: this.provider,
          toolRegistry: this.toolRegistry,
          model: this.model,
          simulationsPerMove: 50,
          maxDepth: 10,
          explorationConstant: 1.414,
        });

      case 'got':
        return new GraphOfThoughtsAgent({
          id: `got-${randomUUID().slice(0, 8)}`,
          name: 'GoT Agent',
          role: this.defaultRole,
          provider: this.provider,
          toolRegistry: this.toolRegistry,
          model: this.model,
          maxNodes: 100,
          maxParallel: 5,
          enableRefinement: true,
          enableAggregation: true,
          enableBacktrack: true,
        });

      default:
        throw new Error(`Unknown engine type: ${type}`);
    }
  }

  /**
   * Set default role for engines
   * @zh 设置引擎默认角色
   */
  setDefaultRole(role: AgentRole): void {
    this.defaultRole = role;
  }

  /**
   * Get engine information
   * @zh 获取引擎信息
   */
  getEngineInfo(): EngineInfo[] {
    return [
      {
        type: 'react',
        name: 'ReAct Agent',
        description: 'Reasoning + Acting - Sequential reasoning with tool use',
        bestFor: ['Simple tasks', 'Tool-heavy workflows', 'Quick responses'],
        complexity: ['simple', 'medium'],
        enabled: true,
      },
      {
        type: 'tot',
        name: 'Tree of Thoughts',
        description: 'Tree search with beam search - Explore multiple branches',
        bestFor: ['Complex reasoning', 'Multi-step problems', 'Best-first search'],
        complexity: ['medium', 'complex'],
        enabled: true,
      },
      {
        type: 'mcts',
        name: 'Monte Carlo Tree Search',
        description: 'UCB-based strategic search - Game-theoretic optimization',
        bestFor: ['Planning', 'Optimization', 'Strategic decisions', 'Game-like scenarios'],
        complexity: ['medium', 'complex'],
        enabled: true,
      },
      {
        type: 'got',
        name: 'Graph of Thoughts',
        description: 'Graph-based reasoning - Flexible thought synthesis',
        bestFor: ['Creative tasks', 'Complex reasoning', 'Idea synthesis', 'Multi-perspective analysis'],
        complexity: ['medium', 'complex'],
        enabled: true,
      },
    ];
  }

  /**
   * Analyze task without execution
   * @zh 分析任务但不执行
   */
  analyzeTask(task: string): TaskAnalysis {
    return this.selector.analyzeTask(task);
  }

  /**
   * Get recommended engine for task
   * @zh 获取任务推荐引擎
   */
  recommendEngine(task: string): { engine: CognitiveEngineType; analysis: TaskAnalysis } {
    const analysis = this.selector.analyzeTask(task);
    const engine = this.selector.selectEngine(analysis);
    return { engine, analysis };
  }

  /**
   * Clear engine pool
   * @zh 清除引擎池
   */
  clearPool(): void {
    this.enginePool.clear();
    logInfo('[CognitiveEngineManager] Engine pool cleared');
  }

  /**
   * Warm up engines
   * @zh 预热引擎
   */
  async warmUp(engines?: CognitiveEngineType[]): Promise<void> {
    const toWarm = engines || ['react', 'tot', 'mcts', 'got'];
    
    logInfo(`[CognitiveEngineManager] Warming up engines: ${toWarm.join(', ')}`);

    for (const type of toWarm) {
      try {
        const engine = this.getEngine(type);
        await engine.initialize();
      } catch (error) {
        logWarn(`[CognitiveEngineManager] Failed to warm up ${type}: ${error}`);
      }
    }
  }

  /**
   * Shutdown all engines
   * @zh 关闭所有引擎
   */
  async shutdown(): Promise<void> {
    for (const [type, engine] of this.enginePool) {
      try {
        await engine.shutdown();
        logDebug(`[CognitiveEngineManager] Shutdown ${type}`);
      } catch (error) {
        logWarn(`[CognitiveEngineManager] Failed to shutdown ${type}: ${error}`);
      }
    }
    this.enginePool.clear();
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create Cognitive Engine Manager
 * @zh 创建认知引擎管理器
 */
export function createCognitiveEngineManager(
  config: CognitiveEngineManagerConfig
): CognitiveEngineManager {
  return new CognitiveEngineManager(config);
}

// ============================================================================
// Export
// ============================================================================

export { CognitiveEngineManager, createCognitiveEngineManager };
export type {
  CognitiveEngineManagerConfig,
  CognitiveEngineType,
  TaskComplexity,
  TaskDomain,
  TaskAnalysis,
  EngineSelectionOptions,
  EngineInfo,
  CognitiveExecutionResult,
};
