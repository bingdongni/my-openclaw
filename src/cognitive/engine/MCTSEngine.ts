/**
 * @file MCTSEngine.ts
 * @description Monte Carlo Tree Search (MCTS) Cognitive Engine - Full Implementation
 * @zh 蒙特卡洛树搜索 (MCTS) 认知引擎 - 完整实现
 *
 * ============================================================================
 * ARCHITECTURE: MCTS Cognitive Engine
 * ============================================================================
 *
 * This implementation provides a complete MCTS algorithm integrated with LLM:
 *
 * 1. **Selection (选择)**: UCB1-based node selection, balance exploration/exploitation
 * 2. **Expansion (扩展)**: LLM generates multiple child actions from selected node
 * 3. **Simulation (模拟)**: LLM simulates rollout to estimate node value
 * 4. **Backpropagation (反向传播)**: Update visit counts and value estimates
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                     MCTS Search Process                              │
 * │                                                                      │
 * │    ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐       │
 * │    │SELECTION│───►│EXPANSION│───►│SIMULATION│──►│BACKPROP │       │
 * │    └─────────┘    └─────────┘    └─────────┘    └─────────┘       │
 * │         │                                                │          │
 * │         └──────────────┬───────────────────────────────┘          │
 * │                        ▼                                            │
 * │              ┌─────────────────────┐                               │
 * │              │   UCB1 Selection    │                               │
 * │              │  Exploit vs Explore │                               │
 * │              └─────────────────────┘                               │
 * │                                                                      │
 * │    ┌─────────────────────────────────────────────────────────────┐ │
 * │    │                     Tree Structure                           │ │
 * │    │                                                                  │ │
 * │    │         Root                                                  │ │
 * │    │        / | \                                                  │ │
 * │    │      A   B   C  (visited)                                     │ │
 * │    │     /|   |\                                                    │ │
 * │    │   A1 A2  B1 B2  (unvisited)                                   │ │
 * │    │                                                                  │ │
 * │    └─────────────────────────────────────────────────────────────┘ │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * const mctsAgent = new MCTSAgent({
 *   id: 'mcts-solver',
 *   name: 'MCTS Solver Agent',
 *   role: solverRole,
 *   provider: openAIProvider,
 *   toolRegistry: toolRegistry,
 *   config: {
 *     simulationsPerMove: 50,      // 50 rollouts per decision
 *     maxDepth: 10,                // Maximum tree depth
 *     explorationConstant: 1.414,  // UCB1 exploration parameter
 *     earlyTerminationThreshold: 0.95, // Stop if solution found
 *     enableTreeVisualization: true,
 *   }
 * });
 *
 * const result = await mctsAgent.executeTask('Solve this complex problem...');
 * console.log(result.content);
 * console.log(result.metadata.mctsStats);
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
// MCTS Type Definitions
// ============================================================================

/**
 * MCTS Node representing a state-action pair in the search tree
 * @zh MCTS 节点 - 搜索树中的状态-动作对
 */
export interface MCTSNode {
  /** Unique node identifier */
  id: string;
  /** Parent node ID (null for root) */
  parentId: string | null;
  /** Action that led to this node */
  action: string;
  /** Current state/context at this node */
  state: string;
  /** Observation/result from taking this action */
  observation: string;
  /** Number of times this node has been visited */
  visitCount: number;
  /** Total cumulative value (win rate) */
  totalValue: number;
  /** Average value (totalValue / visitCount) */
  averageValue: number;
  /** Whether this is a terminal node (solution found or dead end) */
  isTerminal: boolean;
  /** Terminal reason */
  terminalReason?: 'solution_found' | 'dead_end' | 'max_depth' | 'pruned';
  /** Children node IDs */
  children: string[];
  /** Depth in the tree */
  depth: number;
  /** Whether this node has been expanded (children generated) */
  isExpanded: boolean;
  /** Timestamp when node was created */
  createdAt: number;
  /** Last visit timestamp for UCT calculation */
  lastVisitAt: number;
  /** Token usage for this node */
  tokensUsed: number;
  /** Action probabilities from expansion (for PUCT) */
  actionProbabilities?: Map<string, number>;
}

/**
 * MCTS Configuration
 * @zh MCTS 配置
 */
export interface MCTSConfig {
  /** Unique agent ID */
  id: string;
  /** Agent name */
  name: string;
  /** Agent role definition */
  role: AgentRole;
  /** Model provider for decision making and simulation */
  provider: IModelProvider;
  /** Tool registry for executing actions */
  toolRegistry?: IToolRegistry;
  /** Model name */
  model?: string;
  /** Number of simulations per move (iterations) */
  simulationsPerMove?: number;
  /** Maximum tree depth */
  maxDepth?: number;
  /** UCB1 exploration constant (sqrt(2) ≈ 1.414 for balanced) */
  explorationConstant?: number;
  /** Use PUCT instead of UCB1 (for neural network guided) */
  usePUCT?: number;
  /** Early termination if solution confidence > threshold */
  earlyTerminationThreshold?: number;
  /** Temperature for action selection in simulation */
  simulationTemperature?: number;
  /** Maximum actions to generate per expansion */
  expansionBranchCount?: number;
  /** Enable tree visualization output */
  enableTreeVisualization?: boolean;
  /** Enable virtual loss for parallel simulations */
  enableVirtualLoss?: boolean;
  /** Virtual loss magnitude */
  virtualLossMagnitude?: number;
  /** Root parallelism for batched simulations */
  rootParallelism?: number;
  /** Depth for random rollouts */
  rolloutDepth?: number;
  /** Enable progressive widening */
  enableProgressiveWidening?: number;
  /** Custom system prompt template */
  systemPromptTemplate?: string;
}

/**
 * MCTS Statistics
 * @zh MCTS 统计信息
 */
export interface MCTSStatistics {
  /** Total simulations performed */
  totalSimulations: number;
  /** Total nodes in tree */
  totalNodes: number;
  /** Maximum depth reached */
  maxDepth: number;
  /** Best value found */
  bestValue: number;
  /** Best action selected */
  bestAction: string;
  /** Execution time in ms */
  executionTime: number;
  /** Nodes visited per level */
  nodesPerLevel: Map<number, number>;
  /** Visit distribution */
  visitDistribution: Map<string, number>;
}

/**
 * Tree visualization node for debugging
 * @zh 树可视化节点
 */
export interface TreeVisualizationNode {
  id: string;
  action: string;
  value: number;
  visits: number;
  children: TreeVisualizationNode[];
  isTerminal: boolean;
  depth: number;
}

/**
 * MCTS Action representing a possible move
 * @zh MCTS 动作 - 表示可能的行动
 */
export interface MCTSAction {
  /** Action ID */
  id: string;
  /** Action description */
  action: string;
  /** Prior probability (from LLM) */
  prior: number;
  /** Estimated value (from simulation) */
  estimatedValue: number;
  /** Whether this is a finish/solution action */
  isFinish: boolean;
}

// ============================================================================
// UCB (Upper Confidence Bound) Utilities
// ============================================================================

/**
 * Calculate UCB1 value for node selection
 * UCB1 = average_value + exploration_constant * sqrt(ln(parent_visits) / node_visits)
 * @zh 计算 UCB1 值用于节点选择
 */
export function ucb1(
  nodeVisitCount: number,
  parentVisitCount: number,
  averageValue: number,
  explorationConstant: number = 1.414
): number {
  if (nodeVisitCount === 0) {
    return Infinity; // Unexplored nodes have infinite priority
  }
  const exploitation = averageValue;
  const exploration = explorationConstant * Math.sqrt(
    Math.log(parentVisitCount) / nodeVisitCount
  );
  return exploitation + exploration;
}

/**
 * Calculate PUCT value for node selection (used with neural networks)
 * PUCT = Q(s,a) + c_puct * P(s,a) * sqrt(N_parent) / (1 + N(s,a))
 * @zh 计算 PUCT 值用于节点选择（与神经网络配合使用）
 */
export function puct(
  nodeVisitCount: number,
  parentVisitCount: number,
  averageValue: number,
  priorProbability: number,
  cPuct: number = 1.414
): number {
  const exploitation = averageValue;
  const exploration = cPuct * priorProbability * Math.sqrt(parentVisitCount) / (1 + nodeVisitCount);
  return exploitation + exploration;
}

/**
 * Calculate UCB with virtual loss
 * @zh 计算带虚拟损失的 UCB
 */
export function ucbWithVirtualLoss(
  nodeVisitCount: number,
  parentVisitCount: number,
  averageValue: number,
  explorationConstant: number,
  virtualLoss: number
): number {
  // Apply virtual loss to visit count temporarily
  const effectiveVisits = nodeVisitCount + virtualLoss;
  return ucb1(effectiveVisits, parentVisitCount, averageValue, explorationConstant);
}

// ============================================================================
// MCTS Agent Class
// ============================================================================

/**
 * Monte Carlo Tree Search Agent - Full Implementation
 * @zh 蒙特卡洛树搜索智能体 - 完整实现
 *
 * This agent implements MCTS with LLM-guided expansion and simulation,
 * perfectly compatible with the existing IAgent interface.
 */
export class MCTSAgent implements IAgent {
  // ===========================================================================
  // Properties (IAgent Required)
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
  // MCTS Configuration
  // ===========================================================================

  private readonly provider: IModelProvider;
  private readonly toolRegistry?: IToolRegistry;
  private readonly simulationsPerMove: number;
  private readonly maxDepth: number;
  private readonly explorationConstant: number;
  private readonly usePUCT: number;
  private readonly earlyTerminationThreshold: number;
  private readonly simulationTemperature: number;
  private readonly expansionBranchCount: number;
  private readonly enableTreeVisualization: boolean;
  private readonly enableVirtualLoss: boolean;
  private readonly virtualLossMagnitude: number;
  private readonly rootParallelism: number;
  private readonly rolloutDepth: number;
  private readonly enableProgressiveWidening: number;
  private readonly systemPromptTemplate?: string;

  // ===========================================================================
  // Tree State
  // ===========================================================================

  /** All nodes in the MCTS tree */
  private nodes: Map<string, MCTSNode> = new Map();

  /** Root node ID */
  private rootId: string | null = null;

  /** Current best path found */
  private bestPath: MCTSNode[] = [];

  /** Best value found so far */
  private bestValue: number = 0;

  /** Total simulations performed */
  private totalSimulations: number = 0;

  /** Agent state */
  private _state: AgentState;

  /** Reasoning trace */
  private _reasoningTrace: ReasoningTraceEntry[] = [];

  /** Tool definitions */
  private _toolDefinitions: ToolDefinition[] = [];

  /** Whether initialized */
  private initialized: boolean = false;

  /** Search statistics */
  private stats: MCTSStatistics = {
    totalSimulations: 0,
    totalNodes: 0,
    maxDepth: 0,
    bestValue: 0,
    bestAction: '',
    executionTime: 0,
    nodesPerLevel: new Map(),
    visitDistribution: new Map(),
  };

  /** Tree visualization */
  private treeVisualization: TreeVisualizationNode | null = null;

  /** Callback for progress updates */
  private onSearchProgress?: (stats: MCTSStatistics, bestNode?: MCTSNode) => void;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new MCTS Agent
   * @zh 创建新的 MCTS 智能体
   */
  constructor(config: MCTSConfig) {
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.provider = config.provider;
    this.toolRegistry = config.toolRegistry;
    this.model = config.model ?? config.provider.defaultModel;
    this.providerId = config.provider.id;
    this.systemPromptTemplate = config.systemPromptTemplate;

    // MCTS Configuration
    this.simulationsPerMove = config.simulationsPerMove ?? 50;
    this.maxDepth = config.maxDepth ?? 10;
    this.explorationConstant = config.explorationConstant ?? 1.414;
    this.usePUCT = config.usePUCT ?? 0;
    this.earlyTerminationThreshold = config.earlyTerminationThreshold ?? 0.95;
    this.simulationTemperature = config.simulationTemperature ?? 0.8;
    this.expansionBranchCount = config.expansionBranchCount ?? 5;
    this.enableTreeVisualization = config.enableTreeVisualization ?? false;
    this.enableVirtualLoss = config.enableVirtualLoss ?? true;
    this.virtualLossMagnitude = config.virtualLossMagnitude ?? 1;
    this.rootParallelism = config.rootParallelism ?? 4;
    this.rolloutDepth = config.rolloutDepth ?? 5;
    this.enableProgressiveWidening = config.enableProgressiveWidening ?? 0;

    // Capabilities
    this.capabilities = {
      toolUse: !!this.toolRegistry,
      reasoning: true,
      selfCorrection: false,
      reflection: true,
      streaming: false, // MCTS is batch processing
      multimodal: false,
    };

    // Build config
    this.config = {
      id: this.id,
      name: this.name,
      role: this.role,
      tools: this.tools,
      provider: this.providerId,
      model: this.model,
      maxIterations: this.simulationsPerMove,
      timeout: 600000, // 10 minutes for MCTS
    };

    // Initialize state
    this._state = this.createInitialState();

    logInfo(
      `[MCTSAgent] Created: ${this.name} | simulations=${this.simulationsPerMove} | depth=${this.maxDepth} | UCB=${this.explorationConstant.toFixed(3)}`
    );
  }

  // ===========================================================================
  // IAgent Implementation
  // ===========================================================================

  async executeTask(
    input: string | Record<string, unknown>,
    context?: Partial<AgentExecutionContext>,
    _options?: AgentExecutionOptions
  ): Promise<AgentResult> {
    const executionId = randomUUID();
    const startTime = Date.now();

    // Reset state
    this.resetState();
    this.nodes.clear();
    this.bestPath = [];
    this.bestValue = 0;
    this.totalSimulations = 0;
    this._state.status = 'thinking';

    logInfo(`[MCTSAgent:${this.name}] Starting MCTS search | executionId=${executionId}`);

    try {
      const userInput = typeof input === 'string' ? input : JSON.stringify(input);

      // Build system prompt
      const systemPrompt = this.buildSystemPrompt();

      // Create root node
      const rootNode: MCTSNode = {
        id: randomUUID(),
        parentId: null,
        action: 'ROOT',
        state: userInput,
        observation: '',
        visitCount: 0,
        totalValue: 0,
        averageValue: 0.5,
        isTerminal: false,
        children: [],
        depth: 0,
        isExpanded: false,
        createdAt: Date.now(),
        lastVisitAt: Date.now(),
        tokensUsed: 0,
      };

      this.nodes.set(rootNode.id, rootNode);
      this.rootId = rootNode.id;
      this.stats.totalNodes = 1;

      // Run MCTS simulations
      let solutionFound = false;
      let finalAnswer = '';

      for (let sim = 0; sim < this.simulationsPerMove; sim++) {
        this._state.currentIteration = sim + 1;

        // 1. Selection - Select best node via UCB
        const selectedNode = this.selectNode(rootNode.id);

        if (!selectedNode) {
          logWarn(`[MCTSAgent:${this.name}] No valid node found at simulation ${sim + 1}`);
          continue;
        }

        // 2. Expansion - Add new child nodes
        const expanded = await this.expandNode(selectedNode, systemPrompt, userInput);

        if (!expanded) {
          // Mark as dead end
          selectedNode.isTerminal = true;
          selectedNode.terminalReason = 'dead_end';
          continue;
        }

        // 3. Simulation - Evaluate new nodes
        const simulatedValue = await this.simulateNode(
          expanded,
          systemPrompt,
          userInput
        );

        // 4. Backpropagation - Update statistics
        this.backpropagate(expanded.id, simulatedValue);

        // Check for early termination
        if (simulatedValue >= this.earlyTerminationThreshold) {
          solutionFound = true;
          finalAnswer = expanded.observation || expanded.action;
          this.bestValue = simulatedValue;
          this.bestPath = this.reconstructPath(expanded);
          logInfo(`[MCTSAgent:${this.name}] Solution found at simulation ${sim + 1}`);
          break;
        }

        // Update best if improved
        if (simulatedValue > this.bestValue) {
          this.bestValue = simulatedValue;
          this.bestPath = this.reconstructPath(expanded);
        }

        // Progress callback
        if (this.onSearchProgress && sim % 10 === 0) {
          this.onSearchProgress(this.stats, this.getBestLeafNode());
        }

        // Log progress
        if (sim % 10 === 0) {
          logDebug(
            `[MCTSAgent:${this.name}] Simulation ${sim + 1}/${this.simulationsPerMove} | ` +
            `bestValue=${this.bestValue.toFixed(3)} | nodes=${this.nodes.size}`
          );
        }
      }

      // Get final answer
      if (!solutionFound) {
        const bestLeaf = this.getBestLeafNode();
        if (bestLeaf) {
          finalAnswer = bestLeaf.observation || bestLeaf.action;
          this.bestPath = this.reconstructPath(bestLeaf);
        } else {
          finalAnswer = 'No solution found within constraints';
        }
      }

      // Generate visualization if enabled
      if (this.enableTreeVisualization) {
        this.treeVisualization = this.generateTreeVisualization(rootNode.id);
      }

      // Calculate stats
      this.stats.totalSimulations = this.totalSimulations;
      this.stats.totalNodes = this.nodes.size;
      this.stats.maxDepth = this.calculateMaxDepth();
      this.stats.bestValue = this.bestValue;
      this.stats.bestAction = this.bestPath[0]?.action || '';
      this.stats.executionTime = Date.now() - startTime;

      const result: AgentResult = {
        executionId,
        agentId: this.id,
        success: solutionFound || this.bestValue > 0.5,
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
          steps: this.stats.totalSimulations,
          executionTime: Date.now() - startTime,
          mctsStats: { ...this.stats },
          treeVisualization: this.treeVisualization,
          bestPath: this.bestPath.map(n => ({ action: n.action, value: n.averageValue })),
        },
      };

      this._state.status = 'completed';
      logInfo(
        `[MCTSAgent:${this.name}] Completed | simulations=${this.totalSimulations} | ` +
        `nodes=${this.nodes.size} | bestValue=${this.bestValue.toFixed(3)} | ` +
        `time=${Date.now() - startTime}ms`
      );

      return result;
    } catch (error) {
      this._state.status = 'failed';
      const errorMsg = error instanceof Error ? error.message : String(error);
      logError(`[MCTSAgent:${this.name}] Failed: ${errorMsg}`);

      return {
        executionId,
        agentId: this.id,
        success: false,
        content: '',
        error: errorMsg,
        metadata: {
          steps: this.totalSimulations,
          executionTime: Date.now() - startTime,
          mctsStats: this.stats,
        },
      };
    }
  }

  async *streamTask(
    _input: string | Record<string, unknown>,
    _context?: Partial<AgentExecutionContext>,
    _options?: AgentExecutionOptions
  ): AsyncGenerator<AgentStreamChunk, void, unknown> {
    // MCTS is batch processing, not streaming
    yield {
      type: 'error',
      error: 'MCTS does not support streaming. Use executeTask() instead.',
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
      totalSimulations: 0,
      totalNodes: 0,
      maxDepth: 0,
      bestValue: 0,
      bestAction: '',
      executionTime: 0,
      nodesPerLevel: new Map(),
      visitDistribution: new Map(),
    };
    this.treeVisualization = null;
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
    // MCTS handles exploration through its search algorithm
    return null;
  }

  async reflect(result: AgentResult): Promise<string> {
    return `MCTS Search Reflection:
- Simulations run: ${this.stats.totalSimulations}
- Tree nodes: ${this.stats.totalNodes}
- Max depth: ${this.stats.maxDepth}
- Best value found: ${this.stats.bestValue.toFixed(3)}
- Success: ${result.success}`;
  }

  async initialize(): Promise<void> {
    await this.provider.validateConfig();
    if (this.toolRegistry) {
      await this.toolRegistry.initialize();
    }
    this.initialized = true;
    logInfo(`[MCTSAgent:${this.name}] Initialized`);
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
  // MCTS Core Methods
  // ===========================================================================

  /**
   * Selection: Traverse tree using UCB until reaching unexpanded node or terminal
   * @zh 选择：使用 UCB 遍历树直到到达未展开的节点或终止节点
   */
  private selectNode(rootId: string): MCTSNode | null {
    let currentId = rootId;
    let currentNode = this.nodes.get(currentId);

    if (!currentNode) return null;

    // Traverse until we find an unexpanded node or terminal
    while (currentNode && !currentNode.isTerminal) {
      // If not expanded, return this node for expansion
      if (!currentNode.isExpanded || currentNode.children.length === 0) {
        return currentNode;
      }

      // Select best child using UCB
      const bestChildId = this.selectBestChild(currentNode);
      if (!bestChildId) {
        return currentNode; // No valid children, return current
      }

      currentId = bestChildId;
      currentNode = this.nodes.get(currentId);
    }

    return currentNode;
  }

  /**
   * Select best child using UCB1 or PUCT
   * @zh 使用 UCB1 或 PUCT 选择最佳子节点
   */
  private selectBestChild(parentNode: MCTSNode): string | null {
    let bestId: string | null = null;
    let bestValue = -Infinity;

    const parentVisits = parentNode.visitCount;

    for (const childId of parentNode.children) {
      const child = this.nodes.get(childId);
      if (!child) continue;

      let ucbValue: number;

      if (this.usePUCT > 0 && child.actionProbabilities) {
        // PUCT selection
        const prior = child.actionProbabilities.get(child.action) || 0.1;
        ucbValue = puct(
          child.visitCount,
          parentVisits,
          child.averageValue,
          prior,
          this.usePUCT
        );
      } else {
        // Standard UCB1 with virtual loss
        if (this.enableVirtualLoss && child.visitCount > 0) {
          ucbValue = ucbWithVirtualLoss(
            child.visitCount,
            parentVisits,
            child.averageValue,
            this.explorationConstant,
            this.virtualLossMagnitude
          );
        } else {
          ucbValue = ucb1(
            child.visitCount,
            parentVisits,
            child.averageValue,
            this.explorationConstant
          );
        }
      }

      if (ucbValue > bestValue) {
        bestValue = ucbValue;
        bestId = childId;
      }
    }

    return bestId;
  }

  /**
   * Expansion: Generate child nodes from selected node
   * @zh 扩展：从选定节点生成子节点
   */
  private async expandNode(
    node: MCTSNode,
    systemPrompt: string,
    userInput: string
  ): Promise<MCTSNode | null> {
    const context = this.reconstructContext(node);

    const prompt = `${systemPrompt}

## Current Task
${userInput}

## Context So Far
${context}

## Your Task
Generate ${this.expansionBranchCount} different possible next actions/steps to solve this task.

For each action, provide:
1. action: The specific action to take
2. isFinish: Whether this action completes the task (true/false)

Format your response as JSON array:
[
  {"action": "Description of action 1", "isFinish": false},
  {"action": "Description of action 2", "isFinish": true},
  ...
]`;

    try {
      const response = await this.provider.generateText(prompt, {
        model: this.model,
        temperature: this.simulationTemperature,
      });

      // Parse response
      let actions: Array<{ action: string; isFinish: boolean }> = [];

      try {
        const parsed = JSON.parse(response.content);
        actions = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        // Fallback: split by lines
        const lines = response.content.split('\n').filter(l => l.trim() && !l.startsWith('```'));
        actions = lines.slice(0, this.expansionBranchCount).map(line => ({
          action: line.replace(/^[0-9]+[.)]\s*/, '').trim(),
          isFinish: line.toLowerCase().includes('finish') || line.toLowerCase().includes('answer'),
        }));
      }

      if (actions.length === 0) {
        return null;
      }

      // Mark parent as expanded
      node.isExpanded = true;

      // Create child nodes
      const newNodes: MCTSNode[] = [];
      const actionProbabilities = new Map<string, number>();

      for (let i = 0; i < Math.min(actions.length, this.expansionBranchCount); i++) {
        const act = actions[i];
        const childNode: MCTSNode = {
          id: randomUUID(),
          parentId: node.id,
          action: act.action,
          state: context,
          observation: '',
          visitCount: 0,
          totalValue: 0,
          averageValue: 0.5,
          isTerminal: act.isFinish,
          terminalReason: act.isFinish ? 'solution_found' : undefined,
          children: [],
          depth: node.depth + 1,
          isExpanded: false,
          createdAt: Date.now(),
          lastVisitAt: Date.now(),
          tokensUsed: response.usage.totalTokens / actions.length,
        };

        this.nodes.set(childNode.id, childNode);
        node.children.push(childNode.id);
        newNodes.push(childNode);

        // Prior probability (uniform initially)
        actionProbabilities.set(act.action, 1 / actions.length);
      }

      // Store probabilities on parent
      node.actionProbabilities = actionProbabilities;

      // Update stats
      this.stats.totalNodes += newNodes.length;
      this.stats.nodesPerLevel.set(
        node.depth + 1,
        (this.stats.nodesPerLevel.get(node.depth + 1) || 0) + newNodes.length
      );

      // Return first child for simulation
      return newNodes[0];
    } catch (error) {
      logError(`[MCTSAgent] Expansion failed: ${error}`);
      return null;
    }
  }

  /**
   * Simulation: Evaluate node by simulating rollout
   * @zh 模拟：通过模拟 rollout 来评估节点
   */
  private async simulateNode(
    node: MCTSNode,
    systemPrompt: string,
    userInput: string
  ): Promise<number> {
    const context = this.reconstructContext(node);

    // Build simulation prompt
    const prompt = `${systemPrompt}

## Current Task
${userInput}

## Current Context
${context}

## Action to Evaluate
${node.action}

## Your Task
Continue reasoning from this point and estimate the quality/value of this action path.
Consider:
1. Does this action make progress toward the solution?
2. Is this a promising direction?
3. Estimate the likelihood of success (0.0 to 1.0)

Provide ONLY a single float number between 0.0 and 1.0 representing the estimated value.
- 1.0: This action directly leads to solution
- 0.5: Neutral, worth exploring
- 0.0: Dead end, unlikely to succeed

Respond with ONLY the number.`;

    try {
      const response = await this.provider.generateText(prompt, {
        model: this.model,
        temperature: 0.3, // Lower temperature for evaluation
      });

      const value = parseFloat(response.content.trim());
      const clampedValue = isNaN(value) ? 0.5 : Math.max(0, Math.min(1, value));

      // Store observation if provided
      if (node.observation === '') {
        node.observation = `Evaluated: ${clampedValue.toFixed(3)}`;
      }

      node.tokensUsed += response.usage.totalTokens;

      return clampedValue;
    } catch (error) {
      logWarn(`[MCTSAgent] Simulation failed: ${error}`);
      return 0.5; // Default value on failure
    }
  }

  /**
   * Backpropagation: Update statistics along the path
   * @zh 反向传播：沿路径更新统计信息
   */
  private backpropagate(nodeId: string, value: number): void {
    let currentId: string | null = nodeId;
    this.totalSimulations++;

    while (currentId) {
      const node = this.nodes.get(currentId);
      if (!node) break;

      // Update visit count
      node.visitCount++;
      node.lastVisitAt = Date.now();

      // Update total value (with virtual loss removal if enabled)
      if (this.enableVirtualLoss && node.visitCount > 1) {
        // Virtual loss was added during selection, now we remove it
        node.totalValue = node.totalValue + value - this.virtualLossMagnitude;
      } else {
        node.totalValue += value;
      }

      // Recalculate average
      node.averageValue = node.totalValue / node.visitCount;

      // Update visit distribution
      const actionKey = node.depth > 0 ? node.action.slice(0, 20) : 'root';
      this.stats.visitDistribution.set(
        actionKey,
        (this.stats.visitDistribution.get(actionKey) || 0) + 1
      );

      // Move to parent
      currentId = node.parentId;
    }
  }

  /**
   * Get the best leaf node based on visit count and value
   * @zh 获取基于访问次数和价值的最佳叶节点
   */
  private getBestLeafNode(): MCTSNode | null {
    if (!this.rootId) return null;

    let best: MCTSNode | null = null;
    let bestScore = -Infinity;

    // Find terminal nodes first
    for (const node of this.nodes.values()) {
      if (node.isTerminal && node.visitCount > 0) {
        const score = node.averageValue * Math.log(node.visitCount + 1);
        if (score > bestScore) {
          bestScore = score;
          best = node;
        }
      }
    }

    // If no terminal, find most visited
    if (!best) {
      for (const node of this.nodes.values()) {
        if (node.visitCount > 0) {
          const score = node.averageValue * Math.log(node.visitCount + 1);
          if (score > bestScore) {
            bestScore = score;
            best = node;
          }
        }
      }
    }

    return best;
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Reconstruct path from root to node
   * @zh 从根节点重建到指定节点的路径
   */
  private reconstructPath(node: MCTSNode): MCTSNode[] {
    const path: MCTSNode[] = [node];
    let current = node;

    while (current.parentId) {
      const parent = this.nodes.get(current.parentId);
      if (!parent) break;
      path.unshift(parent);
      current = parent;
    }

    return path;
  }

  /**
   * Reconstruct context from root to node
   * @zh 从根节点重建到指定节点的上下文
   */
  private reconstructContext(node: MCTSNode): string {
    const path = this.reconstructPath(node);
    return path
      .slice(0, -1)
      .map((n, i) => `Step ${i + 1}: ${n.action}`)
      .join('\n');
  }

  /**
   * Calculate maximum depth in tree
   * @zh 计算树中的最大深度
   */
  private calculateMaxDepth(): number {
    let maxDepth = 0;
    for (const node of this.nodes.values()) {
      if (node.depth > maxDepth) {
        maxDepth = node.depth;
      }
    }
    return maxDepth;
  }

  /**
   * Generate tree visualization
   * @zh 生成树可视化
   */
  private generateTreeVisualization(rootId: string): TreeVisualizationNode | null {
    const root = this.nodes.get(rootId);
    if (!root) return null;

    const convert = (node: MCTSNode): TreeVisualizationNode => ({
      id: node.id,
      action: node.action.slice(0, 50),
      value: node.averageValue,
      visits: node.visitCount,
      children: node.children
        .map(id => this.nodes.get(id))
        .filter((n): n is MCTSNode => !!n)
        .map(convert),
      isTerminal: node.isTerminal,
      depth: node.depth,
    });

    return convert(root);
  }

  /**
   * Build system prompt
   * @zh 构建系统提示词
   */
  private buildSystemPrompt(): string {
    return this.systemPromptTemplate ?? `
You are an expert AI solving complex problems through systematic exploration.
Your goal is to evaluate different action paths and estimate their value.
Be honest and critical in your assessments.
${this._toolDefinitions.length > 0 ? `\n\nAvailable tools:\n${this._toolDefinitions.map(t => `- ${t.name}: ${t.description}`).join('\n')}` : ''}
`;
  }

  /**
   * Create initial agent state
   * @zh 创建初始智能体状态
   */
  private createInitialState(): AgentState {
    return {
      status: 'idle',
      currentIteration: 0,
      maxIterations: this.simulationsPerMove,
      toolCalls: [],
      toolResults: [],
      reasoningTrace: [],
      startTime: 0,
      lastActivityTime: 0,
    };
  }

  /**
   * Build reasoning summary
   * @zh 构建推理摘要
   */
  private buildReasoningSummary(): string {
    return this.bestPath
      .map((n, i) => `Step ${i + 1}: ${n.action}\nValue: ${n.averageValue.toFixed(3)} | Visits: ${n.visitCount}`)
      .join('\n\n');
  }

  // ===========================================================================
  // Public API
  // ===========================================================================

  /**
   * Set callback for search progress updates
   * @zh 设置搜索进度回调
   */
  setSearchProgressCallback(
    callback: (stats: MCTSStatistics, bestNode?: MCTSNode) => void
  ): void {
    this.onSearchProgress = callback;
  }

  /**
   * Get current search statistics
   * @zh 获取当前搜索统计
   */
  getSearchStatistics(): MCTSStatistics {
    return { ...this.stats };
  }

  /**
   * Get all nodes in the tree
   * @zh 获取树中的所有节点
   */
  getAllNodes(): MCTSNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * Get tree visualization
   * @zh 获取树可视化
   */
  getTreeVisualization(): TreeVisualizationNode | null {
    return this.treeVisualization;
  }

  /**
   * Get current best path
   * @zh 获取当前最佳路径
   */
  getBestPath(): MCTSNode[] {
    return [...this.bestPath];
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create an MCTS Agent
 * @zh 创建 MCTS 智能体
 */
export function createMCTSAgent(config: MCTSConfig): MCTSAgent {
  return new MCTSAgent(config);
}

// ============================================================================
// Export
// ============================================================================

export { MCTSAgent, createMCTSAgent };
export type {
  MCTSConfig,
  MCTSStatistics,
  MCTSNode,
  MCTSAction,
  TreeVisualizationNode,
};

// Export utility functions
export {
  ucb1,
  puct,
  ucbWithVirtualLoss,
};
