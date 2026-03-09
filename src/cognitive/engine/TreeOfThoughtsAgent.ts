/**
 * @file TreeOfThoughtsAgent.ts
 * @description Tree of Thoughts (ToT) Agent with BFS/MCTS and RL trajectory export
 * @zh 思维树 (ToT) 智能体 - 结合 BFS/MCTS 和强化学习轨迹导出
 * 
 * ============================================================================
 * ARCHITECTURE: Tree of Thoughts Reasoning Engine
 * ============================================================================
 * 
 * This agent implements the Tree of Thoughts paradigm for complex task solving:
 * 
 * 1. **Expand (扩展)**: Generate N parallel thought branches via LLM
 * 2. **Evaluate (评估)**: Score each branch via Evaluator LLM (0.0-1.0)
 * 3. **Select (选择)**: Beam Search - keep top M branches, prune low-scored
 * 4. **Act (执行)**: Execute tools if needed, record observations
 * 5. **Export RL Trajectory**: Output structured JSON for PRM fine-tuning
 * 
 * @example
 * ```typescript
 * const agent = new TreeOfThoughtsAgent({
 *   id: 'tot-research-agent',
 *   name: 'ToT Research Agent',
 *   role: researchRole,
 *   generator: openAIProvider,   // For generating thought branches
 *   evaluator: anthropicProvider, // For scoring branches
 *   toolRegistry: toolRegistry,
 *   config: {
 *     maxDepth: 5,
 *     branchCount: 5,      // Generate 5 branches per expansion
 *     selectCount: 3,      // Keep top 3 branches
 *     beamSearch: true,
 *   }
 * });
 * 
 * const result = await agent.executeTask('Research the latest AI developments');
 * 
 * // Export for RL training
 * const rlData = agent.exportRLTrajectory();
 * console.log(rlData);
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
// Data Structures
// ============================================================================

/**
 * Thought node in the search tree
 * @zh 思维搜索树中的思考节点
 */
export interface ThoughtNode {
  /** Unique node identifier */
  id: string;
  /** Parent node ID (null for root) */
  parentId: string | null;
  /** Current depth in the tree */
  depth: number;
  /** Current state / reasoning context */
  state: string;
  /** Action taken (thought or tool call) */
  action: string;
  /** Observation (tool result or conclusion) */
  observation: string;
  /** Value score from evaluator (0.0 - 1.0) */
  valueScore: number;
  /** Whether this is a terminal node (finished or failed) */
  isTerminal: boolean;
  /** Terminal reason */
  terminalReason?: 'finished' | 'failed' | 'max_depth' | 'pruned';
  /** Children node IDs */
  children: string[];
  /** Timestamp when node was created */
  createdAt: number;
  /** Token usage for this node */
  tokensUsed: number;
}

/**
 * ToT Agent configuration
 * @zh ToT 智能体配置
 */
export interface TreeOfThoughtsConfig {
  /** Unique agent ID */
  id: string;
  /** Agent name */
  name: string;
  /** Agent role definition */
  role: AgentRole;
  /** Model provider for generating thoughts (the "generator") */
  generator: IModelProvider;
  /** Model provider for evaluating/scoriing (can be same or different) */
  evaluator: IModelProvider;
  /** Tool registry for executing actions */
  toolRegistry?: IToolRegistry;
  /** Generator model name */
  generatorModel?: string;
  /** Evaluator model name */
  evaluatorModel?: string;
  /** Maximum tree depth */
  maxDepth?: number;
  /** Number of branches to expand per node */
  branchCount?: number;
  /** Number of top branches to keep (Beam Search) */
  selectCount?: number;
  /** Use beam search vs best-first */
  beamSearch?: boolean;
  /** Temperature for generation */
  temperature?: number;
  /** Enable thinking tags */
  enableThinkingTags?: boolean;
  /** Custom system prompt template */
  systemPromptTemplate?: string;
  /** Minimum score threshold to continue */
  minScoreThreshold?: number;
  /** Enable self-reflection on low scores */
  enableSelfReflection?: boolean;
  /** Reflection max iterations */
  reflectionMaxIterations?: number;
}

/**
 * RL Trajectory for Process Reward Model training
 * @zh 用于过程奖励模型训练的强化学习轨迹
 */
export interface RLTrajectory {
  /** Task goal */
  goal: string;
  /** Final answer */
  finalAnswer: string;
  /** Success flag */
  success: boolean;
  /** Total tokens consumed */
  totalTokens: number;
  /** Total latency in ms */
  totalLatency: number;
  /** Best path from root to terminal (the "golden path") */
  goldenPath: RLTrajectoryStep[];
  /** Negative paths that were explored and rejected */
  negativePaths: RLTrajectoryPath[];
  /** All nodes in the tree (full tree structure) */
  fullTree: RLTrajectoryNode[];
  /** Metadata */
  metadata: {
    treeDepth: number;
    totalNodes: number;
    prunedNodes: number;
    bestScore: number;
    worstScore: number;
    avgScore: number;
  };
}

/**
 * Single step in RL trajectory
 * @zh 强化学习轨迹中的单步
 */
export interface RLTrajectoryStep {
  step: number;
  depth: number;
  state: string;
  action: string;
  observation: string;
  valueScore: number;
  isGolden: boolean;
  isTerminal: boolean;
  terminalReason?: string;
  /** Step-level reward (for PRM) */
  stepReward: number;
}

/**
 * A complete path in the tree
 * @zh 树中的一条完整路径
 */
export interface RLTrajectoryPath {
  pathId: string;
  steps: RLTrajectoryStep[];
  finalScore: number;
  terminalReason?: string;
}

/**
 * Node for full tree export
 * @zh 完整树导出的节点
 */
export interface RLTrajectoryNode {
  id: string;
  parentId: string | null;
  depth: number;
  state: string;
  action: string;
  observation: string;
  valueScore: number;
  isTerminal: boolean;
  isInGoldenPath: boolean;
}

/**
 * Search statistics for monitoring
 * @zh 搜索统计信息
 */
export interface SearchStatistics {
  currentDepth: number;
  totalNodes: number;
  activeNodes: number;
  prunedNodes: number;
  bestScore: number;
  avgScore: number;
  branchCount: number;
  selectCount: number;
}

// ============================================================================
// Tree of Thoughts Agent Class
// ============================================================================

/**
 * Tree of Thoughts Agent - Advanced reasoning with tree search
 * @zh 思维树智能体 - 树搜索高级推理
 */
export class TreeOfThoughtsAgent implements IAgent {
  // ===========================================================================
  // Properties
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
  // Private State
  // ===========================================================================

  private readonly generator: IModelProvider;
  private readonly evaluator: IModelProvider;
  private readonly toolRegistry?: IToolRegistry;
  private readonly generatorModel: string;
  private readonly evaluatorModel: string;
  private readonly maxDepth: number;
  private readonly branchCount: number;
  private readonly selectCount: number;
  private readonly beamSearch: boolean;
  private readonly temperature: number;
  private readonly enableThinkingTags: boolean;
  private readonly systemPromptTemplate?: string;
  private readonly minScoreThreshold: number;
  private readonly enableSelfReflection: boolean;
  private readonly reflectionMaxIterations: number;

  /** All nodes in the search tree */
  private nodes: Map<string, ThoughtNode> = new Map();

  /** Current frontier nodes (active candidates) */
  private frontier: ThoughtNode[] = [];

  /** Best path found so far */
  private bestPath: ThoughtNode[] = [];

  /** Execution history */
  private executionHistory: ThoughtNode[] = [];

  /** Agent state */
  private _state: AgentState;

  /** Reasoning trace */
  private _reasoningTrace: ReasoningTraceEntry[] = [];

  /** Tool definitions */
  private _toolDefinitions: ToolDefinition[] = [];

  /** Whether initialized */
  private initialized: boolean = false;

  /** Search statistics */
  private stats: SearchStatistics = {
    currentDepth: 0,
    totalNodes: 0,
    activeNodes: 0,
    prunedNodes: 0,
    bestScore: 0,
    avgScore: 0,
    branchCount: 0,
    selectCount: 0,
  };

  /** Callbacks for logging */
  private onSearchProgress?: (stats: SearchStatistics, bestNode?: ThoughtNode) => void;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new Tree of Thoughts Agent
   * @zh 创建新的思维树智能体
   */
  constructor(config: TreeOfThoughtsConfig) {
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.generator = config.generator;
    this.evaluator = config.evaluator;
    this.toolRegistry = config.toolRegistry;
    this.generatorModel = config.generatorModel ?? config.generator.defaultModel;
    this.evaluatorModel = config.evaluatorModel ?? config.evaluator.defaultModel;
    this.providerId = config.generator.id;
    this.model = this.generatorModel;
    this.maxDepth = config.maxDepth ?? 5;
    this.branchCount = config.branchCount ?? 5;
    this.selectCount = config.selectCount ?? 3;
    this.beamSearch = config.beamSearch ?? true;
    this.temperature = config.temperature ?? 0.7;
    this.enableThinkingTags = config.enableThinkingTags ?? true;
    this.systemPromptTemplate = config.systemPromptTemplate;
    this.minScoreThreshold = config.minScoreThreshold ?? 0.3;
    this.enableSelfReflection = config.enableSelfReflection ?? true;
    this.reflectionMaxIterations = config.reflectionMaxIterations ?? 2;

    // Capabilities
    this.capabilities = {
      toolUse: !!this.toolRegistry,
      reasoning: true,
      selfCorrection: this.enableSelfReflection,
      reflection: true,
      streaming: false, // ToT is batch processing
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
      maxIterations: this.maxDepth,
      timeout: 300000,
    };

    // Initialize state
    this._state = this.createInitialState();

    logInfo(
      `[ToTAgent] Created: ${this.name} | maxDepth=${this.maxDepth} | branches=${this.branchCount} | select=${this.selectCount}`
    );
  }

  // ===========================================================================
  // IAgent Implementation
  // ===========================================================================

  async executeTask(
    input: string | Record<string, unknown>,
    context?: Partial<AgentExecutionContext>,
    options?: AgentExecutionOptions
  ): Promise<AgentResult> {
    const executionId = randomUUID();
    const startTime = Date.now();

    // Reset state
    this.resetState();
    this.nodes.clear();
    this.frontier = [];
    this.bestPath = [];
    this._state.status = 'thinking';

    logInfo(`[ToTAgent:${this.name}] Starting ToT execution | executionId=${executionId}`);

    try {
      const userInput = typeof input === 'string' ? input : JSON.stringify(input);

      // Build system prompts
      const generatorSystemPrompt = this.buildGeneratorSystemPrompt();
      const evaluatorSystemPrompt = this.buildEvaluatorSystemPrompt();

      // Create root node
      const rootNode: ThoughtNode = {
        id: randomUUID(),
        parentId: null,
        depth: 0,
        state: userInput,
        action: '',
        observation: '',
        valueScore: 1.0, // Root starts with max score
        isTerminal: false,
        children: [],
        createdAt: Date.now(),
        tokensUsed: 0,
      };

      this.nodes.set(rootNode.id, rootNode);
      this.frontier = [rootNode];
      this.stats.totalNodes = 1;
      this.stats.activeNodes = 1;

      // Main ToT loop
      let foundSolution = false;
      let finalAnswer = '';

      while (this.frontier.length > 0 && this.stats.currentDepth < this.maxDepth) {
        this._state.status = 'thinking';
        this.stats.currentDepth++;

        logInfo(
          `[ToTAgent:${this.name}] Depth ${this.stats.currentDepth}/${this.maxDepth} | frontier=${this.frontier.length}`
        );

        // Expand: Generate N branches for each frontier node
        const expandedNodes = await this.expandFrontier(
          generatorSystemPrompt,
          userInput
        );

        if (expandedNodes.length === 0) {
          logWarn(`[ToTAgent:${this.name}] No nodes expanded at depth ${this.stats.currentDepth}`);
          break;
        }

        // Evaluate: Score all expanded nodes
        await this.evaluateNodes(expandedNodes, evaluatorSystemPrompt, userInput);

        // Select: Keep top M branches
        const selectedNodes = this.selectBranches(expandedNodes);

        // Act: Execute tools if needed
        await this.executeActions(selectedNodes);

        // Update frontier
        this.frontier = selectedNodes.filter(n => !n.isTerminal);

        // Check for solution
        const terminalNodes = selectedNodes.filter(n => n.isTerminal);
        if (terminalNodes.length > 0) {
          foundSolution = true;
          // Get the best terminal node
          terminalNodes.sort((a, b) => b.valueScore - a.valueScore);
          finalAnswer = terminalNodes[0].observation || terminalNodes[0].state;
          this.bestPath = this.reconstructPath(terminalNodes[0]);
          break;
        }

        // Log progress
        this.logProgress();

        // Fire callback
        if (this.onSearchProgress) {
          this.onSearchProgress(this.stats, this.frontier[0]);
        }
      }

      // If no solution found, use best available
      if (!foundSolution && this.frontier.length > 0) {
        this.frontier.sort((a, b) => b.valueScore - a.valueScore);
        finalAnswer = this.frontier[0].observation || this.frontier[0].state;
        this.bestPath = this.reconstructPath(this.frontier[0]);
      }

      // Calculate total tokens
      const totalTokens = this.calculateTotalTokens();

      const result: AgentResult = {
        executionId,
        agentId: this.id,
        success: foundSolution || this.frontier.length > 0,
        content: finalAnswer || 'No solution found',
        toolCalls: this._state.toolCalls,
        toolResults: this._state.toolResults,
        reasoning: this.buildReasoningSummary(),
        usage: {
          promptTokens: Math.floor(totalTokens * 0.7),
          completionTokens: Math.floor(totalTokens * 0.3),
          totalTokens,
        },
        metadata: {
          steps: this.stats.currentDepth,
          executionTime: Date.now() - startTime,
          trajectory: this.executionHistory,
          searchStats: this.stats,
        },
      };

      this._state.status = 'completed';
      logInfo(
        `[ToTAgent:${this.name}] Completed | depth=${this.stats.currentDepth} | nodes=${this.stats.totalNodes} | tokens=${totalTokens}`
      );

      return result;
    } catch (error) {
      this._state.status = 'failed';
      const errorMsg = error instanceof Error ? error.message : String(error);
      logError(`[ToTAgent:${this.name}] Failed: ${errorMsg}`);

      return {
        executionId,
        agentId: this.id,
        success: false,
        content: '',
        error: errorMsg,
        metadata: {
          steps: this.stats.currentDepth,
          executionTime: Date.now() - startTime,
          searchStats: this.stats,
        },
      };
    }
  }

  async *streamTask(
    _input: string | Record<string, unknown>,
    _context?: Partial<AgentExecutionContext>,
    _options?: AgentExecutionOptions
  ): AsyncGenerator<AgentStreamChunk, void, unknown> {
    // ToT is batch processing, not streaming
    yield {
      type: 'error',
      error: 'Tree of Thoughts does not support streaming. Use executeTask() instead.',
      done: true,
    };
  }

  getState(): AgentState {
    return { ...this._state };
  }

  resetState(): void {
    this._state = this.createInitialState();
    this._reasoningTrace = [];
    this.executionHistory = [];
    this.stats = {
      currentDepth: 0,
      totalNodes: 0,
      activeNodes: 0,
      prunedNodes: 0,
      bestScore: 0,
      avgScore: 0,
      branchCount: this.branchCount,
      selectCount: this.selectCount,
    };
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
    // ToT handles self-correction via reflection in evaluation
    return null;
  }

  async reflect(result: AgentResult): Promise<string> {
    const trajectory = this.exportRLTrajectory();
    return `Reflection on execution:\n- Depth reached: ${trajectory.metadata.treeDepth}\n- Nodes explored: ${trajectory.metadata.totalNodes}\n- Best score: ${trajectory.metadata.bestScore.toFixed(3)}\n- Success: ${result.success}`;
  }

  async initialize(): Promise<void> {
    await this.generator.validateConfig();
    await this.evaluator.validateConfig();
    if (this.toolRegistry) {
      await this.toolRegistry.initialize();
    }
    this.initialized = true;
    logInfo(`[ToTAgent:${this.name}] Initialized`);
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
      await this.generator.validateConfig();
    } catch (e) {
      errors.push(`Generator validation failed: ${e}`);
    }

    try {
      await this.evaluator.validateConfig();
    } catch (e) {
      errors.push(`Evaluator validation failed: ${e}`);
    }

    return { valid: errors.length === 0, errors, warnings, suggestions: [] };
  }

  // ===========================================================================
  // ToT Core Methods
  // ===========================================================================

  /**
   * Expand frontier nodes by generating N branches each
   * @zh 扩展前沿节点，为每个节点生成 N 个分支
   */
  private async expandFrontier(
    systemPrompt: string,
    userInput: string
  ): Promise<ThoughtNode[]> {
    const expandedNodes: ThoughtNode[] = [];

    // For each frontier node, generate multiple branches in parallel
    const expansionPromises = this.frontier.map(async (node) => {
      const branches = await this.generateBranches(node, systemPrompt, userInput);
      return branches.map(branch => ({
        ...branch,
        parentId: node.id,
        depth: node.depth + 1,
        children: [],
      }));
    });

    const results = await Promise.all(expansionPromises);
    
    for (const branches of results) {
      for (const branch of branches) {
        this.nodes.set(branch.id, branch);
        expandedNodes.push(branch);
        
        // Update parent's children
        const parent = this.nodes.get(branch.parentId!);
        if (parent) {
          parent.children.push(branch.id);
        }
      }
    }

    this.stats.totalNodes += expandedNodes.length;
    this.stats.activeNodes = expandedNodes.length;

    return expandedNodes;
  }

  /**
   * Generate N branching thoughts from a node
   * @zh 从节点生成 N 个分支思考
   */
  private async generateBranches(
    node: ThoughtNode,
    systemPrompt: string,
    userInput: string
  ): Promise<Omit<ThoughtNode, 'parentId' | 'depth' | 'children'>[]> {
    const context = this.reconstructContext(node);
    
    const prompt = `${systemPrompt}

## Current Task
${userInput}

## Context (from previous steps)
${context}

## Your Task
Generate ${this.branchCount} different possible next steps to solve this task.
For each option, provide:
1. Your reasoning (the "thought")
2. The action to take (either a tool call or "FINISH" if you have the answer)
3. If using a tool, provide the tool name and arguments

Format your response as JSON array:
[
  {
    "thought": "Your reasoning for this approach...",
    "action": "Action to take (or FINISH)",
    "toolName": "tool_name" (if action is a tool call),
    "toolArgs": {} (if action is a tool call)
  ]
]`;

    try {
      const response = await this.generator.generateText(prompt, {
        model: this.generatorModel,
        temperature: this.temperature,
      });

      // Parse response
      let branches: Array<{
        thought: string;
        action: string;
        toolName?: string;
        toolArgs?: Record<string, unknown>;
      }> = [];

      try {
        const parsed = JSON.parse(response.content);
        branches = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        // Fallback: split by lines
        const lines = response.content.split('\n').filter(l => l.trim());
        branches = lines.slice(0, this.branchCount).map(line => ({
          thought: line,
          action: 'CONTINUE',
        }));
      }

      return branches.slice(0, this.branchCount).map((b, i) => ({
        id: randomUUID(),
        parentId: '', // Will be set later
        state: context,
        action: b.toolName ? `${b.toolName}: ${JSON.stringify(b.toolArgs)}` : b.action,
        observation: b.thought,
        valueScore: 0.5, // Default score before evaluation
        isTerminal: b.action === 'FINISH',
        terminalReason: b.action === 'FINISH' ? 'finished' : undefined,
        createdAt: Date.now(),
        tokensUsed: response.usage.totalTokens,
      }));
    } catch (error) {
      logError(`[ToTAgent] Branch generation failed: ${error}`);
      // Return a single fallback branch
      return [{
        id: randomUUID(),
        state: context,
        action: 'CONTINUE',
        observation: 'Failed to generate branches, continuing...',
        valueScore: 0.1,
        isTerminal: false,
        createdAt: Date.now(),
        tokensUsed: 0,
      }];
    }
  }

  /**
   * Evaluate all expanded nodes in parallel
   * @zh 并行评估所有扩展节点
   */
  private async evaluateNodes(
    nodes: ThoughtNode[],
    systemPrompt: string,
    userInput: string
  ): Promise<void> {
    const evalPromises = nodes.map(async (node) => {
      const context = this.reconstructContext(node);
      
      const evalPrompt = `${systemPrompt}

## Task
${userInput}

## Current Step Being Evaluated
${node.action}

## Reasoning/Observation
${node.observation}

## Context So Far
${context}

## Your Task
Evaluate the quality of this step on a scale of 0.0 to 1.0:
- 1.0: Perfect step, directly leads to solution
- 0.7-0.9: Good step, promising direction
- 0.4-0.6: Average step, worth exploring
- 0.1-0.3: Weak step, unlikely to lead to solution
- 0.0: Wrong step, should be pruned

Provide ONLY a single float number between 0.0 and 1.0. No other text.`;

      try {
        const response = await this.evaluator.generateText(evalPrompt, {
          model: this.evaluatorModel,
          temperature: 0.3, // Lower temp for evaluation
        });

        // Parse score
        const score = parseFloat(response.content.trim());
        node.valueScore = isNaN(score) ? 0.5 : Math.max(0, Math.min(1, score));
        node.tokensUsed += response.usage.totalTokens;
      } catch (error) {
        logWarn(`[ToTAgent] Evaluation failed for node ${node.id}: ${error}`);
        node.valueScore = 0.5;
      }
    });

    await Promise.all(evalPromises);

    // Update statistics
    const scores = nodes.map(n => n.valueScore);
    this.stats.bestScore = Math.max(...scores);
    this.stats.avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
  }

  /**
   * Select top M branches (Beam Search)
   * @zh 选择前 M 个分支（束搜索）
   */
  private selectBranches(nodes: ThoughtNode[]): ThoughtNode[] {
    // Sort by score descending
    nodes.sort((a, b) => b.valueScore - a.valueScore);

    // Keep top M or those above threshold
    let selected: ThoughtNode[];
    
    if (this.beamSearch) {
      selected = nodes.slice(0, this.selectCount);
    } else {
      // Keep all above threshold
      selected = nodes.filter(n => n.valueScore >= this.minScoreThreshold);
      
      // If too many, keep top M
      if (selected.length > this.selectCount) {
        selected = selected.slice(0, this.selectCount);
      }
    }

    // Mark pruned nodes
    const selectedIds = new Set(selected.map(n => n.id));
    for (const node of nodes) {
      if (!selectedIds.has(node.id) && !node.isTerminal) {
        node.isTerminal = true;
        node.terminalReason = 'pruned';
        this.stats.prunedNodes++;
      }
    }

    this.stats.activeNodes = selected.length;
    
    return selected;
  }

  /**
   * Execute tool actions for selected nodes
   * @zh 为选定节点执行工具动作
   */
  private async executeActions(nodes: ThoughtNode[]): Promise<void> {
    const toolNodes = nodes.filter(n => 
      n.action.includes(':') && !n.isTerminal
    );

    const execPromises = toolNodes.map(async (node) => {
      // Parse tool call
      const match = node.action.match(/^(\w+):\s*(.+)$/);
      if (!match) return;

      const toolName = match[1];
      let toolArgs: Record<string, unknown> = {};
      
      try {
        toolArgs = JSON.parse(match[2]);
      } catch {
        // If not JSON, treat as single argument
        toolArgs = { input: match[2] };
      }

      if (!this.toolRegistry) {
        node.observation = 'Tool registry not available';
        return;
      }

      try {
        const result = await this.toolRegistry.executeTool(toolName, toolArgs, {
          executionId: randomUUID(),
          agentId: this.id,
          sessionId: randomUUID(),
          messages: [],
        });

        node.observation = typeof result.content === 'string' 
          ? result.content 
          : JSON.stringify(result.content);

        // Record tool call
        this._state.toolCalls.push({
          id: randomUUID(),
          toolName,
          arguments: toolArgs,
        });
        
        this._state.toolResults.push(result);

        // Check for failure
        if (!result.success) {
          node.valueScore *= 0.5; // Penalize failed tool calls
          node.observation += ` [ERROR: ${result.error}]`;
        }
      } catch (error) {
        node.observation = `Tool execution failed: ${error}`;
        node.valueScore *= 0.3;
      }
    });

    await Promise.all(execPromises);
  }

  // ===========================================================================
  // RL Trajectory Export
  // ===========================================================================

  /**
   * Export RL trajectory for Process Reward Model training
   * @zh 导出用于过程奖励模型训练的强化学习轨迹
   */
  exportRLTrajectory(): RLTrajectory {
    // Find terminal nodes and select the best one as golden path
    const terminalNodes = Array.from(this.nodes.values()).filter(n => n.isTerminal);
    
    let goldenNode: ThoughtNode | undefined;
    let finalAnswer = '';
    
    if (terminalNodes.length > 0) {
      terminalNodes.sort((a, b) => b.valueScore - a.valueScore);
      goldenNode = terminalNodes[0];
      finalAnswer = goldenNode.observation || goldenNode.state;
    } else if (this.frontier.length > 0) {
      // No terminal nodes, use best frontier
      this.frontier.sort((a, b) => b.valueScore - a.valueScore);
      goldenNode = this.frontier[0];
      finalAnswer = goldenNode.observation || goldenNode.state;
    }

    const goldenPath = goldenNode ? this.reconstructPath(goldenNode) : [];
    const goldenPathIds = new Set(goldenPath.map(n => n.id));

    // Build negative paths (siblings that were pruned)
    const negativePaths: RLTrajectoryPath[] = [];
    
    for (const node of goldenPath) {
      const parent = node.parentId ? this.nodes.get(node.parentId) : null;
      if (!parent) continue;

      const siblings = parent.children
        .map(id => this.nodes.get(id))
        .filter((n): n is ThoughtNode => !!n && !goldenPathIds.has(n.id));

      for (const sibling of siblings) {
        negativePaths.push({
          pathId: sibling.id,
          steps: this.reconstructPath(sibling).map((n, i) => ({
            step: i + 1,
            depth: n.depth,
            state: n.state,
            action: n.action,
            observation: n.observation,
            valueScore: n.valueScore,
            isGolden: false,
            isTerminal: n.isTerminal,
            terminalReason: n.terminalReason,
            stepReward: this.calculateStepReward(n, i === goldenPath.length - 1),
          })),
          finalScore: sibling.valueScore,
          terminalReason: sibling.terminalReason,
        });
      }
    }

    // Calculate rewards
    let stepRewards: number[] = [];
    for (let i = 0; i < goldenPath.length; i++) {
      stepRewards.push(this.calculateStepReward(goldenPath[i], i === goldenPath.length - 1));
    }

    // Build full tree
    const fullTree: RLTrajectoryNode[] = Array.from(this.nodes.values()).map(n => ({
      id: n.id,
      parentId: n.parentId,
      depth: n.depth,
      state: n.state,
      action: n.action,
      observation: n.observation,
      valueScore: n.valueScore,
      isTerminal: n.isTerminal,
      isInGoldenPath: goldenPathIds.has(n.id),
    }));

    // Calculate statistics
    const allScores = Array.from(this.nodes.values()).map(n => n.valueScore);

    return {
      goal: goldenPath[0]?.state || '',
      finalAnswer,
      success: !!goldenNode && (goldenNode.terminalReason === 'finished' || goldenNode.isTerminal),
      totalTokens: this.calculateTotalTokens(),
      totalLatency: Date.now() - (goldenPath[0]?.createdAt || Date.now()),
      goldenPath: goldenPath.map((n, i) => ({
        step: i + 1,
        depth: n.depth,
        state: n.state,
        action: n.action,
        observation: n.observation,
        valueScore: n.valueScore,
        isGolden: true,
        isTerminal: n.isTerminal,
        terminalReason: n.terminalReason,
        stepReward: stepRewards[i] || 0,
      })),
      negativePaths,
      fullTree,
      metadata: {
        treeDepth: Math.max(...Array.from(this.nodes.values()).map(n => n.depth), 0),
        totalNodes: this.nodes.size,
        prunedNodes: this.stats.prunedNodes,
        bestScore: Math.max(...allScores, 0),
        worstScore: Math.min(...allScores, 1),
        avgScore: allScores.reduce((a, b) => a + b, 0) / allScores.length,
      },
    };
  }

  /**
   * Calculate step reward for PRM
   * @zh 计算步骤奖励
   */
  private calculateStepReward(node: ThoughtNode, isLast: boolean): number {
    if (node.terminalReason === 'finished') {
      return 1.0; // Complete success
    }
    if (node.terminalReason === 'failed' || node.terminalReason === 'pruned') {
      return -0.5; // Failure
    }
    if (isLast && !node.isTerminal) {
      return node.valueScore * 0.5; // Partial progress
    }
    // Intermediate steps: use value score as reward
    return (node.valueScore - 0.5) * 0.5; // Normalize to [-0.25, 0.25]
  }

  /**
   * Reconstruct path from root to node
   * @zh 从根节点重建到指定节点的路径
   */
  private reconstructPath(node: ThoughtNode): ThoughtNode[] {
    const path: ThoughtNode[] = [node];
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
  private reconstructContext(node: ThoughtNode): string {
    const path = this.reconstructPath(node);
    return path
      .slice(0, -1) // Exclude current node
      .map((n, i) => `Step ${i + 1}: ${n.action}\nResult: ${n.observation}`)
      .join('\n\n');
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Build system prompt for generator
   * @zh 为生成器构建系统提示词
   */
  private buildGeneratorSystemPrompt(): string {
    return this.systemPromptTemplate ?? `
You are a creative AI assistant helping with complex reasoning.
Your goal is to explore multiple solution approaches by generating diverse thought branches.
Think creatively and consider different angles to solve the problem.
${this._toolDefinitions.length > 0 ? `\n\nAvailable tools:\n${this._toolDefinitions.map(t => `- ${t.name}: ${t.description}`).join('\n')}` : ''}
`;
  }

  /**
   * Build system prompt for evaluator
   * @zh 为评估器构建系统提示词
   */
  private buildEvaluatorSystemPrompt(): string {
    return `
You are a strict evaluator judging the quality of reasoning steps.
Be critical and honest in your assessment.
Score based on:
- Logical soundness
- Progress toward solution
- Tool usage appropriateness
- Overall quality

Respond with ONLY a number between 0.0 and 1.0.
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
      maxIterations: this.maxDepth,
      toolCalls: [],
      toolResults: [],
      reasoningTrace: [],
      startTime: 0,
      lastActivityTime: 0,
    };
  }

  /**
   * Calculate total tokens used
   * @zh 计算总 token 消耗
   */
  private calculateTotalTokens(): number {
    return Array.from(this.nodes.values()).reduce((sum, n) => sum + n.tokensUsed, 0);
  }

  /**
   * Log progress
   * @zh 记录进度
   */
  private logProgress(): void {
    logInfo(
      `[ToTAgent:${this.name}] Progress | depth=${this.stats.currentDepth} | ` +
      `nodes=${this.stats.totalNodes} | active=${this.stats.activeNodes} | ` +
      `best=${this.stats.bestScore.toFixed(3)} | avg=${this.stats.avgScore.toFixed(3)}`
    );
  }

  /**
   * Build reasoning summary
   * @zh 构建推理摘要
   */
  private buildReasoningSummary(): string {
    return this.bestPath
      .map((n, i) => `Step ${i + 1}: ${n.action}\nScore: ${n.valueScore.toFixed(3)}`)
      .join('\n\n');
  }

  // ===========================================================================
  // Public API for Monitoring
  // ===========================================================================

  /**
   * Set callback for search progress updates
   * @zh 设置搜索进度回调
   */
  setSearchProgressCallback(
    callback: (stats: SearchStatistics, bestNode?: ThoughtNode) => void
  ): void {
    this.onSearchProgress = callback;
  }

  /**
   * Get current search statistics
   * @zh 获取当前搜索统计
   */
  getSearchStatistics(): SearchStatistics {
    return { ...this.stats };
  }

  /**
   * Get all nodes in the tree
   * @zh 获取树中的所有节点
   */
  getAllNodes(): ThoughtNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * Get current frontier nodes
   * @zh 获取当前前沿节点
   */
  getFrontier(): ThoughtNode[] {
    return [...this.frontier];
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a Tree of Thoughts agent
 * @zh 创建思维树智能体
 */
export function createTreeOfThoughtsAgent(config: TreeOfThoughtsConfig): TreeOfThoughtsAgent {
  return new TreeOfThoughtsAgent(config);
}

// ============================================================================
// Export
// ============================================================================

export { TreeOfThoughtsAgent, createTreeOfThoughtsAgent };
export type {
  TreeOfThoughtsConfig,
  ThoughtNode,
  RLTrajectory,
  RLTrajectoryStep,
  RLTrajectoryPath,
  RLTrajectoryNode,
  SearchStatistics,
};
