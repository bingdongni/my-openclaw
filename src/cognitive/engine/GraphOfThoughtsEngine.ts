/**
 * @file GraphOfThoughtsEngine.ts
 * @description Graph of Thoughts (GoT) Cognitive Engine - Full Implementation
 * @zh 思维图 (GoT) 认知引擎 - 完整实现
 *
 * ============================================================================
 * ARCHITECTURE: Graph of Thoughts (GoT)
 * ============================================================================
 *
 * GoT将推理过程建模为图结构，支持：
 * 1. 多节点并行生成
 * 2. 图结构中的循环和回溯
 * 3. 节点间的精炼和聚合
 * 4. 更灵活的推理路径
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                     GoT Graph Structure                              │
 * │                                                                      │
 * │    ┌─────────┐                                                      │
 * │    │  ROOT  │ (问题)                                                │
 * │    └────┬────┘                                                      │
 * │         │                                                           │
 * │    ┌────┼────┐                                                     │
 * │    ▼    ▼    ▼                                                     │
 * │ ┌────┐┌────┐┌────┐                                                │
 * │ │ T1 ││ T2 ││ T3 │  (并行思考节点)                                 │
 * │ └──┬─┘└┬─┘└┬─┘                                                    │
 * │    │   │   │                                                      │
 * │    ▼   ▼   ▼                                                      │
 * │ ┌────┐┌────┐┌────┐                                                │
 * │ │R1-1││R2-1││R3-1│  (推理精炼)                                   │
 * │ └──┬─┘└┬─┘└┬─┘                                                    │
 * │    │   │   │                                                      │
 * │    └───┼───┘                                                      │
 * │        ▼                                                           │
 * │    ┌───────┐                                                       │
 * │    │AGGREG│ (聚合)                                                 │
 * │    └───┬───┘                                                       │
 * │        ▼                                                           │
 * │    ┌───────┐                                                       │
 * │    │FINAL │ (最终答案)                                              │
 * │    └───────┘                                                       │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * const gotAgent = new GraphOfThoughtsAgent({
 *   id: 'got-solver',
 *   name: 'GoT Solver',
 *   role: solverRole,
 *   provider: openAIProvider,
 *   toolRegistry: toolRegistry,
 *   config: {
 *     maxNodes: 100,           // 最大节点数
 *     maxParallel: 5,         // 最大并行数
 *     enableRefinement: true,  // 启用精炼
 *     enableAggregation: true, // 启用聚合
 *     enableBacktrack: true,   // 启用回溯
 *     scoreThreshold: 0.8,     // 评分阈值
 *   }
 * });
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type {
  AgentConfig,
  AgentRole,
  AgentResult,
  Message,
  ToolCall,
  ToolDefinition,
  ToolResult,
  ModelOptions,
} from '../../core/types.js';
import type {
  IModelProvider,
} from '../../core/interfaces/IModelProvider.js';
import type {
  IToolRegistry,
} from '../../core/interfaces/IToolRegistry.js';
import type {
  IAgent,
  AgentCapabilities,
  AgentExecutionContext,
  AgentState,
  ReasoningTraceEntry,
  AgentExecutionOptions,
  AgentStreamChunk,
  AgentValidationResult,
} from '../../core/interfaces/IAgent.js';

// ============================================================================
// GoT Type Definitions
// ============================================================================

/**
 * GoT Node Types
 * @zh GoT 节点类型
 */
export type GoTNodeType = 
  | 'root'      // 根节点 - 问题
  | 'thought'   // 思考节点 - 初始想法
  | 'reasoning' // 推理节点 - 推理步骤
  | 'refine'    // 精炼节点 - 改进的想法
  | 'aggregate' // 聚合节点 - 合并多个想法
  | 'score'     // 评分节点 - 评估
  | 'answer';   // 答案节点 - 最终答案

/**
 * GoT Edge Types
 * @zh GoT 边类型
 */
export type GoTEdgeType = 
  | 'parent'    // 父子关系
  | 'sibling'   // 兄弟/并行关系
  | 'refine'    // 精炼关系
  | 'backtrack' // 回溯关系
  | 'cycle';    // 循环关系

/**
 * GoT Node in the thought graph
 * @zh 思维图中的节点
 */
export interface GoTNode {
  /** Unique node identifier */
  id: string;
  /** Node type */
  type: GoTNodeType;
  /** Node content/thought */
  content: string;
  /** Parent node IDs */
  parents: string[];
  /** Child node IDs */
  children: string[];
  /** Sibling node IDs (parallel thoughts) */
  siblings: string[];
  /** Score value (0.0 - 1.0) */
  score: number;
  /** Whether this is a terminal node */
  isTerminal: boolean;
  /** Terminal reason */
  terminalReason?: 'completed' | 'pruned' | 'cycle_detected' | 'max_nodes';
  /** Depth in the graph */
  depth: number;
  /** Generation round */
  round: number;
  /** Whether node has been scored */
  isScored: boolean;
  /** Whether node has been refined */
  isRefined: boolean;
  /** Timestamp when created */
  createdAt: number;
  /** Token usage */
  tokensUsed: number;
  /** Node metadata */
  metadata: Record<string, unknown>;
}

/**
 * GoT Edge in the thought graph
 * @zh 思维图中的边
 */
export interface GoTEdge {
  /** Unique edge ID */
  id: string;
  /** Source node ID */
  sourceId: string;
  /** Target node ID */
  targetId: string;
  /** Edge type */
  type: GoTEdgeType;
  /** Edge weight */
  weight: number;
  /** Edge metadata */
  metadata: Record<string, unknown>;
}

/**
 * GoT Graph structure
 * @zh GoT 图结构
 */
export interface GoTGraph {
  /** All nodes */
  nodes: Map<string, GoTNode>;
  /** All edges */
  edges: Map<string, GoTEdge>;
  /** Root node ID */
  rootId: string | null;
  /** Best answer node ID */
  bestAnswerId: string | null;
  /** Current frontier nodes */
  frontier: Set<string>;
  /** Current round number */
  round: number;
}

/**
 * GoT Configuration
 * @zh GoT 配置
 */
export interface GraphOfThoughtsConfig {
  /** Unique agent ID */
  id: string;
  /** Agent name */
  name: string;
  /** Agent role definition */
  role: AgentRole;
  /** Model provider */
  provider: IModelProvider;
  /** Tool registry */
  toolRegistry?: IToolRegistry;
  /** Model name */
  model?: string;
  /** Maximum nodes in graph */
  maxNodes?: number;
  /** Maximum parallel thoughts per round */
  maxParallel?: number;
  /** Maximum refinement iterations */
  maxRefineIterations?: number;
  /** Enable thought refinement */
  enableRefinement?: boolean;
  /** Enable result aggregation */
  enableAggregation?: boolean;
  /** Enable backtracking on low scores */
  enableBacktrack?: boolean;
  /** Score threshold to continue */
  scoreThreshold?: number;
  /** Early termination threshold */
  earlyTerminationThreshold?: number;
  /** Temperature for generation */
  temperature?: number;
  /** Enable cycle detection */
  enableCycleDetection?: boolean;
  /** Custom system prompt */
  systemPromptTemplate?: string;
}

/**
 * GoT Statistics
 * @zh GoT 统计信息
 */
export interface GoTStatistics {
  /** Total nodes created */
  totalNodes: number;
  /** Total edges created */
  totalEdges: number;
  /** Maximum depth reached */
  maxDepth: number;
  /** Total rounds */
  totalRounds: number;
  /** Best score found */
  bestScore: number;
  /** Best answer */
  bestAnswer: string;
  /** Execution time */
  executionTime: number;
  /** Nodes by type */
  nodesByType: Map<GoTNodeType, number>;
  /** Pruned nodes */
  prunedNodes: number;
  /** Backtrack count */
  backtrackCount: number;
}

/**
 * Graph visualization for debugging
 * @zh 图可视化
 */
export interface GoTVisualization {
  nodes: Array<{
    id: string;
    type: GoTNodeType;
    content: string;
    score: number;
    depth: number;
    round: number;
  }>;
  edges: Array<{
    sourceId: string;
    targetId: string;
    type: GoTEdgeType;
  }>;
  bestAnswerId: string | null;
}

// ============================================================================
// Graph Utilities
// ============================================================================

/**
 * Detect cycles in the graph using DFS
 * @zh 使用DFS检测图中的环
 */
export function detectCycle(
  nodes: Map<string, GoTNode>,
  startId: string,
  targetId: string
): boolean {
  const visited = new Set<string>();
  const recStack = new Set<string>();

  function dfs(nodeId: string): boolean {
    if (recStack.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;

    visited.add(nodeId);
    recStack.add(nodeId);

    const node = nodes.get(nodeId);
    if (!node) return false;

    for (const childId of node.children) {
      if (childId === targetId) return true;
      if (dfs(childId)) return true;
    }

    recStack.delete(nodeId);
    return false;
  }

  return dfs(startId);
}

/**
 * Calculate PageRank-like scores for nodes
 * @zh 计算类似PageRank的节点分数
 */
export function calculateGraphScores(nodes: Map<string, GoTNode>): Map<string, number> {
  const scores = new Map<string, number>();
  const damping = 0.85;
  const iterations = 20;

  // Initialize
  for (const nodeId of nodes.keys()) {
    scores.set(nodeId, 1.0);
  }

  // Iterate
  for (let i = 0; i < iterations; i++) {
    const newScores = new Map<string, number>();

    for (const [nodeId, node] of nodes) {
      let score = (1 - damping) / nodes.size;

      // Add scores from parents
      for (const parentId of node.parents) {
        const parentScore = scores.get(parentId) || 0;
        const parentChildren = nodes.get(parentId)?.children.length || 1;
        score += damping * parentScore / parentChildren;
      }

      newScores.set(nodeId, score);
    }

    // Normalize
    let maxScore = 0;
    for (const s of newScores.values()) {
      maxScore = Math.max(maxScore, s);
    }
    for (const [key, val] of newScores) {
      scores.set(key, val / maxScore);
    }
  }

  return scores;
}

// ============================================================================
// Graph of Thoughts Agent Class
// ============================================================================

/**
 * Graph of Thoughts Agent
 * @zh 思维图智能体
 *
 * Implements GoT paradigm with graph-based reasoning:
 * 1. Generate multiple thought nodes
 * 2. Refine and score thoughts
 * 3. Aggregate promising thoughts
 * 4. Backtrack when needed
 */
export class GraphOfThoughtsAgent implements IAgent {
  // ===========================================================================
  // IAgent Required Properties
  // ===========================================================================

  readonly id: string;
  readonly name: string;
  readonly role: AgentRole;
  readonly tools: string[] = [];
  readonly providerId: string;
  readonly model: string;
  readonly capabilities: AgentCapabilities;
  readonly config: AgentConfig;

  // ===========================================================================
  // GoT Configuration
  // ===========================================================================

  private readonly provider: IModelProvider;
  private readonly toolRegistry?: IToolRegistry;
  private readonly maxNodes: number;
  private readonly maxParallel: number;
  private readonly maxRefineIterations: number;
  private readonly enableRefinement: boolean;
  private readonly enableAggregation: boolean;
  private readonly enableBacktrack: boolean;
  private readonly scoreThreshold: number;
  private readonly earlyTerminationThreshold: number;
  private readonly temperature: number;
  private readonly enableCycleDetection: boolean;
  private readonly systemPromptTemplate?: string;

  // ===========================================================================
  // Graph State
  // ===========================================================================

  private graph: GoTGraph = {
    nodes: new Map(),
    edges: new Map(),
    rootId: null,
    bestAnswerId: null,
    frontier: new Set(),
    round: 0,
  };

  private bestPath: GoTNode[] = [];
  private bestScore: number = 0;
  private stats: GoTStatistics = {
    totalNodes: 0,
    totalEdges: 0,
    maxDepth: 0,
    totalRounds: 0,
    bestScore: 0,
    bestAnswer: '',
    executionTime: 0,
    nodesByType: new Map(),
    prunedNodes: 0,
    backtrackCount: 0,
  };

  private _state: AgentState;
  private _reasoningTrace: ReasoningTraceEntry[] = [];
  private _toolDefinitions: ToolDefinition[] = [];
  private initialized: boolean = false;
  private onSearchProgress?: (stats: GoTStatistics, bestNode?: GoTNode) => void;
  private visualization: GoTVisualization | null = null;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new Graph of Thoughts Agent
   * @zh 创建新的思维图智能体
   */
  constructor(config: GraphOfThoughtsConfig) {
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.provider = config.provider;
    this.toolRegistry = config.toolRegistry;
    this.model = config.model ?? config.provider.defaultModel;
    this.providerId = config.provider.id;
    this.systemPromptTemplate = config.systemPromptTemplate;

    // GoT Configuration
    this.maxNodes = config.maxNodes ?? 100;
    this.maxParallel = config.maxParallel ?? 5;
    this.maxRefineIterations = config.maxRefineIterations ?? 3;
    this.enableRefinement = config.enableRefinement ?? true;
    this.enableAggregation = config.enableAggregation ?? true;
    this.enableBacktrack = config.enableBacktrack ?? true;
    this.scoreThreshold = config.scoreThreshold ?? 0.3;
    this.earlyTerminationThreshold = config.earlyTerminationThreshold ?? 0.95;
    this.temperature = config.temperature ?? 0.7;
    this.enableCycleDetection = config.enableCycleDetection ?? true;

    // Capabilities
    this.capabilities = {
      toolUse: !!this.toolRegistry,
      reasoning: true,
      selfCorrection: this.enableBacktrack,
      reflection: true,
      streaming: false,
      multimodal: false,
    };

    // Config
    this.config = {
      id: this.id,
      name: this.name,
      role: this.role,
      tools: this.tools,
      provider: this.providerId,
      model: this.model,
      maxIterations: this.maxNodes,
      timeout: 600000,
    };

    this._state = this.createInitialState();

    logInfo(
      `[GoTAgent] Created: ${this.name} | maxNodes=${this.maxNodes} | ` +
      `maxParallel=${this.maxParallel} | refine=${this.enableRefinement}`
    );
  }

  // ===========================================================================
  // IAgent Implementation
  // ===========================================================================

  async executeTask(
    input: string | Record<string, unknown>,
    _context?: Partial<AgentExecutionContext>,
    _options?: AgentExecutionOptions
  ): Promise<AgentResult> {
    const executionId = randomUUID();
    const startTime = Date.now();

    this.resetState();
    this.initGraph();
    this._state.status = 'thinking';

    logInfo(`[GoTAgent:${this.name}] Starting GoT execution | executionId=${executionId}`);

    try {
      const userInput = typeof input === 'string' ? input : JSON.stringify(input);
      const systemPrompt = this.buildSystemPrompt();

      // Create root node (the problem)
      const rootNode = this.createNode({
        type: 'root',
        content: userInput,
        depth: 0,
        round: 0,
      });
      this.graph.rootId = rootNode.id;
      this.graph.frontier.add(rootNode.id);

      let solutionFound = false;
      let finalAnswer = '';

      // Main GoT loop
      while (
        this.graph.nodes.size < this.maxNodes &&
        this.graph.frontier.size > 0 &&
        this.graph.round < 20
      ) {
        this.graph.round++;
        this._state.currentIteration = this.graph.round;
        this.stats.totalRounds = this.graph.round;

        logInfo(
          `[GoTAgent:${this.name}] Round ${this.graph.round} | ` +
          `frontier=${this.graph.frontier.size} | nodes=${this.graph.nodes.size}`
        );

        // 1. Generate - Create new thought nodes from frontier
        await this.generateThoughts(systemPrompt, userInput);

        // 2. Score - Evaluate generated thoughts
        await this.scoreThoughts(systemPrompt, userInput);

        // 3. Refine - Improve low-scored thoughts (if enabled)
        if (this.enableRefinement) {
          await this.refineThoughts(systemPrompt, userInput);
        }

        // 4. Aggregate - Combine promising thoughts (if enabled)
        if (this.enableAggregation) {
          await this.aggregateThoughts(systemPrompt, userInput);
        }

        // 5. Backtrack - Remove low-scored branches (if enabled)
        if (this.enableBacktrack) {
          this.backtrackLowScores();
        }

        // Check for solution
        const answerNodes = this.findAnswerNodes();
        if (answerNodes.length > 0) {
          answerNodes.sort((a, b) => b.score - a.score);
          const bestAnswer = answerNodes[0];

          if (bestAnswer.score >= this.earlyTerminationThreshold) {
            solutionFound = true;
            finalAnswer = bestAnswer.content;
            this.graph.bestAnswerId = bestAnswer.id;
            this.bestScore = bestAnswer.score;
            this.bestPath = this.reconstructPath(bestAnswer.id);
            logInfo(`[GoTAgent:${this.name}] Solution found at round ${this.graph.round}`);
            break;
          }
        }

        // Update frontier
        this.updateFrontier();

        // Progress callback
        if (this.onSearchProgress) {
          this.onSearchProgress(this.stats, this.getBestFrontierNode());
        }
      }

      // Get final answer
      if (!solutionFound) {
        const bestFrontier = this.getBestFrontierNode();
        if (bestFrontier) {
          finalAnswer = bestFrontier.content;
          this.bestScore = bestFrontier.score;
          this.bestPath = this.reconstructPath(bestFrontier.id);
        } else {
          finalAnswer = 'No solution found within constraints';
        }
      }

      // Generate visualization
      this.visualization = this.generateVisualization();

      // Calculate stats
      this.stats.executionTime = Date.now() - startTime;
      this.stats.bestScore = this.bestScore;
      this.stats.bestAnswer = finalAnswer;
      this.stats.maxDepth = this.calculateMaxDepth();

      const result: AgentResult = {
        executionId,
        agentId: this.id,
        success: solutionFound || this.bestScore > 0.5,
        content: finalAnswer,
        toolCalls: this._state.toolCalls,
        toolResults: this._state.toolResults,
        reasoning: this.buildReasoningSummary(),
        usage: {
          promptTokens: Math.floor(this.stats.totalNodes * 100),
          completionTokens: Math.floor(this.stats.totalNodes * 150),
          totalTokens: this.stats.totalNodes * 250,
        },
        metadata: {
          steps: this.graph.round,
          executionTime: Date.now() - startTime,
          gotStats: { ...this.stats },
          graphVisualization: this.visualization,
          bestPath: this.bestPath.map(n => ({ type: n.type, content: n.content.slice(0, 50), score: n.score })),
        },
      };

      this._state.status = 'completed';
      logInfo(
        `[GoTAgent:${this.name}] Completed | rounds=${this.graph.round} | ` +
        `nodes=${this.stats.totalNodes} | bestScore=${this.bestScore.toFixed(3)} | ` +
        `time=${Date.now() - startTime}ms`
      );

      return result;
    } catch (error) {
      this._state.status = 'failed';
      const errorMsg = error instanceof Error ? error.message : String(error);
      logError(`[GoTAgent:${this.name}] Failed: ${errorMsg}`);

      return {
        executionId,
        agentId: this.id,
        success: false,
        content: '',
        error: errorMsg,
        metadata: {
          steps: this.graph.round,
          executionTime: Date.now() - startTime,
          gotStats: this.stats,
        },
      };
    }
  }

  async *_streamTask(
    _input: string | Record<string, unknown>,
    _context?: Partial<AgentExecutionContext>,
    _options?: AgentExecutionOptions
  ): AsyncGenerator<AgentStreamChunk, void, unknown> {
    yield {
      type: 'error',
      error: 'Graph of Thoughts does not support streaming. Use executeTask() instead.',
      done: true,
    };
  }

  getState(): AgentState {
    return { ...this._state };
  }

  resetState(): void {
    this._state = this.createInitialState();
    this._reasoningTrace = [];
    this.stats = {
      totalNodes: 0,
      totalEdges: 0,
      maxDepth: 0,
      totalRounds: 0,
      bestScore: 0,
      bestAnswer: '',
      executionTime: 0,
      nodesByType: new Map(),
      prunedNodes: 0,
      backtrackCount: 0,
    };
    this.visualization = null;
  }

  getToolDefinitions(): ToolDefinition[] {
    return this._toolDefinitions;
  }

  addTool(toolName: string): void {
    if (!this.tools.includes(toolName)) {
      this.tools.push(toolName);
      if (this.toolRegistry) {
        const def = this.toolRegistry.getToolDefinition(toolName);
        if (def) this._toolDefinitions.push(def);
      }
    }
  }

  removeTool(toolName: string): void {
    const idx = this.tools.indexOf(toolName);
    if (idx !== -1) {
      this.tools.splice(idx, 1);
      this._toolDefinitions = this._toolDefinitions.filter(d => d.name !== toolName);
    }
  }

  hasTool(toolName: string): boolean {
    return this.tools.includes(toolName);
  }

  getReasoningTrace(): ReasoningTraceEntry[] {
    return [...this._reasoningTrace];
  }

  addReasoningTrace(entry: Omit<ReasoningTraceEntry, 'timestamp'>): void {
    this._reasoningTrace.push({ ...entry, timestamp: Date.now() });
  }

  async selfCorrect(_result: AgentResult, _feedback: string): Promise<string | null> {
    return null;
  }

  async reflect(result: AgentResult): Promise<string> {
    return `Graph of Thoughts Reflection:
- Rounds: ${this.stats.totalRounds}
- Nodes: ${this.stats.totalNodes}
- Edges: ${this.stats.totalEdges}
- Best score: ${this.stats.bestScore.toFixed(3)}
- Backtracks: ${this.stats.backtrackCount}
- Success: ${result.success}`;
  }

  async initialize(): Promise<void> {
    await this.provider.validateConfig();
    if (this.toolRegistry) {
      await this.toolRegistry.initialize();
    }
    this.initialized = true;
    logInfo(`[GoTAgent:${this.name}] Initialized`);
  }

  async shutdown(): Promise<void> {
    if (this.toolRegistry) {
      await this.toolRegistry.shutdown();
    }
    this.initialized = false;
  }

  async validate(): Promise<AgentValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      await this.provider.validateConfig();
    } catch (e) {
      errors.push(`Provider validation failed: ${e}`);
    }

    return { valid: errors.length === 0, errors, warnings, suggestions: [] };
  }

  // ===========================================================================
  // GoT Core Methods
  // ===========================================================================

  /**
   * Initialize/reset the graph
   * @zh 初始化/重置图
   */
  private initGraph(): void {
    this.graph = {
      nodes: new Map(),
      edges: new Map(),
      rootId: null,
      bestAnswerId: null,
      frontier: new Set(),
      round: 0,
    };
    this.bestPath = [];
    this.bestScore = 0;
  }

  /**
   * Create a new node
   * @zh 创建新节点
   */
  private createNode(params: {
    type: GoTNodeType;
    content: string;
    depth: number;
    round: number;
    parents?: string[];
    siblings?: string[];
  }): GoTNode {
    const node: GoTNode = {
      id: randomUUID(),
      type: params.type,
      content: params.content,
      parents: params.parents || [],
      children: [],
      siblings: params.siblings || [],
      score: 0.5,
      isTerminal: false,
      depth: params.depth,
      round: params.round,
      isScored: false,
      isRefined: false,
      createdAt: Date.now(),
      tokensUsed: 0,
      metadata: {},
    };

    this.graph.nodes.set(node.id, node);
    this.stats.totalNodes++;

    // Update type count
    const typeCount = this.stats.nodesByType.get(node.type) || 0;
    this.stats.nodesByType.set(node.type, typeCount + 1);

    // Create edges to parents
    for (const parentId of node.parents) {
      const parent = this.graph.nodes.get(parentId);
      if (parent) {
        parent.children.push(node.id);
        this.createEdge(parentId, node.id, 'parent');
      }
    }

    // Create sibling edges
    for (const siblingId of node.siblings) {
      const sibling = this.graph.nodes.get(siblingId);
      if (sibling) {
        this.createEdge(siblingId, node.id, 'sibling');
      }
    }

    return node;
  }

  /**
   * Create an edge between nodes
   * @zh 在节点之间创建边
   */
  private createEdge(sourceId: string, targetId: string, type: GoTEdgeType): void {
    const edge: GoTEdge = {
      id: randomUUID(),
      sourceId,
      targetId,
      type,
      weight: 1.0,
      metadata: {},
    };

    this.graph.edges.set(edge.id, edge);
    this.stats.totalEdges++;
  }

  /**
   * Generate new thought nodes from frontier
   * @zh 从前沿生成新的思考节点
   */
  private async generateThoughts(systemPrompt: string, userInput: string): Promise<void> {
    const frontierNodes = Array.from(this.graph.frontier).map(id => this.graph.nodes.get(id)!);
    const pendingGeneration: GoTNode[] = [];

    for (const node of frontierNodes) {
      if (node.children.length < this.maxParallel) {
        pendingGeneration.push(node);
      }
    }

    if (pendingGeneration.length === 0) return;

    const prompt = `${systemPrompt}

## Task
${userInput}

## Current Context
${pendingGeneration.map(n => `Thought: ${n.content}`).join('\n\n')}

## Your Task
Generate ${this.maxParallel} different thoughts/approaches to solve this task.
Each thought should be a distinct reasoning path.

Respond as JSON array:
[
  {"thought": "First approach...", "isAnswer": false},
  {"thought": "Second approach...", "isAnswer": false},
  ...
]`;

    try {
      const response = await this.provider.generateText(prompt, {
        model: this.model,
        temperature: this.temperature,
      });

      let thoughts: Array<{ thought: string; isAnswer: boolean }> = [];

      try {
        const parsed = JSON.parse(response.content);
        thoughts = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        const lines = response.content.split('\n').filter(l => l.trim() && !l.startsWith('```'));
        thoughts = lines.slice(0, this.maxParallel).map(line => ({
          thought: line.replace(/^[0-9]+[.)]\s*/, '').trim(),
          isAnswer: line.toLowerCase().includes('answer') || line.toLowerCase().includes('final'),
        }));
      }

      // Create thought nodes
      const newNodes: GoTNode[] = [];
      const parentIds = pendingGeneration.map(n => n.id);

      for (const thought of thoughts.slice(0, this.maxParallel)) {
        if (this.graph.nodes.size >= this.maxNodes) break;

        const nodeType = thought.isAnswer ? 'answer' : 'thought';
        const node = this.createNode({
          type: nodeType,
          content: thought.thought,
          depth: Math.max(...pendingGeneration.map(n => n.depth)) + 1,
          round: this.graph.round,
          parents: parentIds,
          siblings: [],
        });

        node.isTerminal = thought.isAnswer;
        node.terminalReason = thought.isAnswer ? 'completed' : undefined;
        newNodes.push(node);
      }

      // Set sibling relationships
      for (let i = 0; i < newNodes.length; i++) {
        for (let j = i + 1; j < newNodes.length; j++) {
          newNodes[i].siblings.push(newNodes[j].id);
          newNodes[j].siblings.push(newNodes[i].id);
        }
      }
    } catch (error) {
      logError(`[GoTAgent] Thought generation failed: ${error}`);
    }
  }

  /**
   * Score all unsored nodes
   * @zh 对所有未评分的节点进行评分
   */
  private async scoreThoughts(systemPrompt: string, userInput: string): Promise<void> {
    const unsoredNodes = Array.from(this.graph.nodes.values()).filter(n => !n.isScored);

    if (unsoredNodes.length === 0) return;

    const prompt = `${systemPrompt}

## Task
${userInput}

## Thoughts to Evaluate
${unsoredNodes.map((n, i) => `${i + 1}. ${n.content}`).join('\n\n')}

## Your Task
Evaluate each thought and assign a score from 0.0 to 1.0:
- 1.0: Perfect solution
- 0.5: Average, worth exploring
- 0.0: Wrong or dead end

Respond as JSON array with scores:
[
  {"score": 0.8},
  {"score": 0.3},
  ...
]`;

    try {
      const response = await this.provider.generateText(prompt, {
        model: this.model,
        temperature: 0.3,
      });

      let scores: Array<{ score: number }> = [];

      try {
        const parsed = JSON.parse(response.content);
        scores = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        const numbers = response.content.match(/0\.\d+/g) || [];
        scores = numbers.map(n => ({ score: parseFloat(n) }));
      }

      for (let i = 0; i < Math.min(unsoredNodes.length, scores.length); i++) {
        const node = unsoredNodes[i];
        const scoreData = scores[i];
        node.score = Math.max(0, Math.min(1, scoreData.score));
        node.isScored = true;
      }
    } catch (error) {
      logWarn(`[GoTAgent] Scoring failed: ${error}`);
      for (const node of unsoredNodes) {
        node.score = 0.5;
        node.isScored = true;
      }
    }
  }

  /**
   * Refine low-scored thoughts
   * @zh 精炼低分思考
   */
  private async refineThoughts(systemPrompt: string, userInput: string): Promise<void> {
    const lowScoredNodes = Array.from(this.graph.nodes.values())
      .filter(n => n.isScored && n.score < this.scoreThreshold && !n.isRefined && n.round >= this.graph.round - this.maxRefineIterations)
      .slice(0, 3);

    if (lowScoredNodes.length === 0) return;

    for (const node of lowScoredNodes) {
      if (this.graph.nodes.size >= this.maxNodes) break;

      const prompt = `${systemPrompt}

## Task
${userInput}

## Current Thought (Low Score)
${node.content}

## Your Task
Improve/refine this thought to make it better.
Provide a refined version that addresses the weaknesses.

Respond with:
{"refined": "Your improved thought..."}`;

      try {
        const response = await this.provider.generateText(prompt, {
          model: this.model,
          temperature: 0.5,
        });

        let refinedContent = '';
        try {
          const parsed = JSON.parse(response.content);
          refinedContent = parsed.refined || parsed.content || '';
        } catch {
          refinedContent = response.content.trim();
        }

        if (refinedContent) {
          // Create refine node
          const refineNode = this.createNode({
            type: 'refine',
            content: refinedContent,
            depth: node.depth + 1,
            round: this.graph.round,
            parents: [node.id],
          });

          // Create refine edge
          this.createEdge(node.id, refineNode.id, 'refine');

          node.isRefined = true;
        }
      } catch (error) {
        logWarn(`[GoTAgent] Refinement failed for node ${node.id}: ${error}`);
      }
    }
  }

  /**
   * Aggregate promising thoughts
   * @zh 聚合有前景的思考
   */
  private async aggregateThoughts(systemPrompt: string, userInput: string): Promise<void> {
    const promisingNodes = Array.from(this.graph.nodes.values())
      .filter(n => n.isScored && n.score >= 0.6 && n.type !== 'aggregate' && n.type !== 'root')
      .sort((a, b) => b.score - a.score)
      .slice(0, this.maxParallel);

    if (promisingNodes.length < 2) return;

    const prompt = `${systemPrompt}

## Task
${userInput}

## Promising Thoughts
${promisingNodes.map(n => `- ${n.content}`).join('\n\n')}

## Your Task
Combine these thoughts into a unified, improved solution.
Create a synthesis that leverages the strengths of each.

Respond with:
{"aggregated": "Your combined solution..."}`;

    try {
      const response = await this.provider.generateText(prompt, {
        model: this.model,
        temperature: 0.5,
      });

      let aggregatedContent = '';
      try {
        const parsed = JSON.parse(response.content);
        aggregatedContent = parsed.aggregated || parsed.content || '';
      } catch {
        aggregatedContent = response.content.trim();
      }

      if (aggregatedContent && this.graph.nodes.size < this.maxNodes) {
        const aggregateNode = this.createNode({
          type: 'aggregate',
          content: aggregatedContent,
          depth: Math.max(...promisingNodes.map(n => n.depth)) + 1,
          round: this.graph.round,
          parents: promisingNodes.map(n => n.id),
        });

        // Mark parent nodes as contributing to aggregate
        for (const parent of promisingNodes) {
          this.createEdge(parent.id, aggregateNode.id, 'parent');
        }
      }
    } catch (error) {
      logWarn(`[GoTAgent] Aggregation failed: ${error}`);
    }
  }

  /**
   * Backtrack low-scored branches
   * @zh 回溯低分分支
   */
  private backtrackLowScores(): void {
    const nodesToRemove: string[] = [];

    for (const [nodeId, node] of this.graph.nodes) {
      if (node.isScored && node.score < 0.2 && node.type !== 'root') {
        // Don't remove if it has high-scored children
        const hasHighScoredChild = node.children.some(
          childId => (this.graph.nodes.get(childId)?.score || 0) > 0.6
        );

        if (!hasHighScoredChild) {
          nodesToRemove.push(nodeId);
        }
      }
    }

    // Remove low-scored nodes (and their descendants)
    for (const nodeId of nodesToRemove) {
      this.removeNodeAndDescendants(nodeId);
      this.stats.prunedNodes++;
      this.stats.backtrackCount++;
    }
  }

  /**
   * Remove a node and its descendants
   * @zh 移除节点及其后代
   */
  private removeNodeAndDescendants(nodeId: string): void {
    const node = this.graph.nodes.get(nodeId);
    if (!node) return;

    // Remove children recursively
    for (const childId of [...node.children]) {
      this.removeNodeAndDescendants(childId);
    }

    // Remove from frontier
    this.graph.frontier.delete(nodeId);

    // Remove edges
    for (const [edgeId, edge] of this.graph.edges) {
      if (edge.sourceId === nodeId || edge.targetId === nodeId) {
        this.graph.edges.delete(edgeId);
      }
    }

    // Remove node
    this.graph.nodes.delete(nodeId);
    this.stats.totalNodes--;
  }

  /**
   * Find answer nodes
   * @zh 查找答案节点
   */
  private findAnswerNodes(): GoTNode[] {
    return Array.from(this.graph.nodes.values()).filter(
      n => n.type === 'answer' || n.isTerminal
    );
  }

  /**
   * Update frontier nodes
   * @zh 更新前沿节点
   */
  private updateFrontier(): void {
    const newFrontier = new Set<string>();

    for (const node of this.graph.nodes.values()) {
      // Add nodes that are not terminal and have unsored children
      if (!node.isTerminal) {
        const hasUnscoredChildren = node.children.some(
          childId => !(this.graph.nodes.get(childId)?.isScored ?? true)
        );
        
        if (hasUnscoredChildren || node.children.length === 0) {
          newFrontier.add(node.id);
        }
      }
    }

    this.graph.frontier = newFrontier;
  }

  /**
   * Get best frontier node
   * @zh 获取最佳前沿节点
   */
  private getBestFrontierNode(): GoTNode | null {
    let best: GoTNode | null = null;
    let bestScore = -1;

    for (const nodeId of this.graph.frontier) {
      const node = this.graph.nodes.get(nodeId);
      if (node && node.score > bestScore) {
        bestScore = node.score;
        best = node;
      }
    }

    return best;
  }

  /**
   * Reconstruct path from root to node
   * @zh 从根节点重建到指定节点的路径
   */
  private reconstructPath(nodeId: string): GoTNode[] {
    const path: GoTNode[] = [];
    const visited = new Set<string>();

    const dfs = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);

      const node = this.graph.nodes.get(id);
      if (!node) return;

      path.push(node);

      for (const parentId of node.parents) {
        dfs(parentId);
      }
    };

    dfs(nodeId);

    // Reverse to get root-to-node order
    return path.reverse();
  }

  /**
   * Calculate maximum depth
   * @zh 计算最大深度
   */
  private calculateMaxDepth(): number {
    let maxDepth = 0;
    for (const node of this.graph.nodes.values()) {
      if (node.depth > maxDepth) {
        maxDepth = node.depth;
      }
    }
    return maxDepth;
  }

  /**
   * Generate visualization
   * @zh 生成可视化
   */
  private generateVisualization(): GoTVisualization {
    const nodes = Array.from(this.graph.nodes.values()).map(n => ({
      id: n.id,
      type: n.type,
      content: n.content.slice(0, 100),
      score: n.score,
      depth: n.depth,
      round: n.round,
    }));

    const edges = Array.from(this.graph.edges.values()).map(e => ({
      sourceId: e.sourceId,
      targetId: e.targetId,
      type: e.type,
    }));

    return {
      nodes,
      edges,
      bestAnswerId: this.graph.bestAnswerId,
    };
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  private buildSystemPrompt(): string {
    return this.systemPromptTemplate ?? `
You are an expert AI solving complex problems through graph-based reasoning.
Think flexibly and explore multiple reasoning paths.
${this._toolDefinitions.length > 0 ? `\n\nAvailable tools:\n${this._toolDefinitions.map(t => `- ${t.name}: ${t.description}`).join('\n')}` : ''}
`;
  }

  private createInitialState(): AgentState {
    return {
      status: 'idle',
      currentIteration: 0,
      maxIterations: this.maxNodes,
      toolCalls: [],
      toolResults: [],
      reasoningTrace: [],
      startTime: 0,
      lastActivityTime: 0,
    };
  }

  private buildReasoningSummary(): string {
    return this.bestPath
      .map((n, i) => `${n.type.toUpperCase()} ${i + 1}: ${n.content.slice(0, 80)}... (score: ${n.score.toFixed(2)})`)
      .join('\n\n');
  }

  // ===========================================================================
  // Public API
  // ===========================================================================

  setSearchProgressCallback(callback: (stats: GoTStatistics, bestNode?: GoTNode) => void): void {
    this.onSearchProgress = callback;
  }

  getSearchStatistics(): GoTStatistics {
    return { ...this.stats };
  }

  getGraph(): GoTGraph {
    return this.graph;
  }

  getVisualization(): GoTVisualization | null {
    return this.visualization;
  }

  getBestPath(): GoTNode[] {
    return [...this.bestPath];
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a Graph of Thoughts Agent
 * @zh 创建思维图智能体
 */
export function createGraphOfThoughtsAgent(config: GraphOfThoughtsConfig): GraphOfThoughtsAgent {
  return new GraphOfThoughtsAgent(config);
}

// ============================================================================
// Export
// ============================================================================

export { GraphOfThoughtsAgent, createGraphOfThoughtsAgent };
export type {
  GraphOfThoughtsConfig,
  GoTStatistics,
  GoTNode,
  GoTEdge,
  GoTGraph,
  GoTVisualization,
};

export { detectCycle, calculateGraphScores };
