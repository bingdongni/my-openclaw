/**
 * @file DebateEngine.ts
 * @description Adversarial Debate Engine for Multi-Agent Reasoning
 * @zh 对抗性辩论引擎 - 用于多智能体推理
 * 
 * ============================================================================
 * ARCHITECTURE: Adversarial Debate System
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                      DebateEngine                                      │
 * │                                                                      │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │                    Debate Loop (N rounds)                         │ │
 │  │                                                                  │ │
 │  │   ┌─────────┐     ┌─────────┐     ┌─────────┐                  │ │
 │  │   │ PROPOSER│────►│  CRITIC │────►│ PROPOSER│────►...       │ │
 │  │   │ Agent   │     │  Agent  │     │ Agent   │                │ │
 │  │   └────┬────┘     └────┬────┘     └────┬────┘                  │ │
 │  │        │               │               │                         │ │
 │  │        │    ┌──────────┴──────────┐   │                         │ │
 │  │        │    ▼                     ▼   │                         │ │
 │  │        │  Find flaws           Fix flaws                     │ │
 │  │        │  Refute               Respond                       │ │
 │  │        │    │                     │   │                         │ │
 │  │        └────┴─────────────────────┴───┘                         │ │
 │  │                          │                                        │ │
 │  └──────────────────────────┼───────────────────────────────────────┘ │
 │                             ▼                                          │
 │                  ┌──────────────────┐                                 │
 │                  │   JudgeAgent     │                                 │
 │                  │  (Final Verdict) │                                 │
 │                  └────────┬─────────┘                                 │
 │                           │                                           │
 │                           ▼                                           │
 │                  ┌──────────────────┐                                 │
 │                  │  Final Answer    │                                 │
 │                  └──────────────────┘                                 │
 │                                                                      │
 └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const debate = new DebateEngine({
 *   proposerProvider: openAIProvider,
 *   criticProvider: anthropicProvider,
 *   judgeProvider: openAIProvider,
 *   toolRegistry,
 *   maxRounds: 3,
 * });
 * 
 * // Run debate on a complex problem
 * const result = await debate.run(
 *   'Is artificial general intelligence likely to be achieved by 2030?'
 * );
 * 
 * console.log(result.verdict);
 * console.log(result.finalAnswer);
 * console.log(debate.exportDebateTranscript());
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import { TreeOfThoughtsAgent } from '../../cognitive/engine/TreeOfThoughtsAgent.js';
import type { IModelProvider } from '../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../core/interfaces/IToolRegistry.js';
import type { AgentRole, AgentResult } from '../../core/types.js';

// ============================================================================
// Types
// ============================================================================

/**
 * Debate configuration
 * @zh 辩论配置
 */
export interface DebateConfig {
  /** Model provider for proposer agent */
  proposerProvider: IModelProvider;
  /** Model provider for critic agent */
  criticProvider: IModelProvider;
  /** Model provider for judge agent */
  judgeProvider: IModelProvider;
  /** Tool registry for agents */
  toolRegistry?: IToolRegistry;
  /** Maximum debate rounds */
  maxRounds?: number;
  /** Minimum score difference for winner */
  scoreThreshold?: number;
  /** Enable logging */
  enableLogging?: boolean;
  /** Timeout for each round */
  roundTimeout?: number;
}

/**
 * Debate turn
 * @zh 辩论回合
 */
export interface DebateTurn {
  round: number;
  speaker: 'proposer' | 'critic';
  content: string;
  timestamp: number;
  toolsUsed?: string[];
  score?: number;
}

/**
 * Debate result
 * @zh 辩论结果
 */
export interface DebateResult {
  /** Whether debate reached a conclusion */
  success: boolean;
  /** Final answer after debate */
  finalAnswer: string;
  /** Judge's verdict */
  verdict: 'proposer_wins' | 'critic_wins' | 'tie' | 'inconclusive';
  /** Winner score */
  winnerScore: number;
  /** Total rounds */
  totalRounds: number;
  /** Debate transcript */
  transcript: DebateTurn[];
  /** Judge's reasoning */
  judgeReasoning: string;
}

/**
 * Agent role definitions
 * @zh 智能体角色定义
 */
const PROPOSER_ROLE: AgentRole = {
  id: 'debate-proposer',
  name: 'Proposer Agent',
  description: 'A helpful agent that proposes solutions and responds to criticism',
  systemPrompt: `You are a Proposer Agent in an adversarial debate.
Your job is to:
1. Present a clear, well-reasoned solution to the given problem
2. Defend your solution against criticism
3. Acknowledge valid points from the critic and improve your solution
4. Be intellectually honest - if the critic makes valid points, admit them

Always provide substantive, detailed responses.`,
};

const CRITIC_ROLE: AgentRole = {
  id: 'debate-critic',
  name: 'Critic Agent',
  description: 'A critical agent that finds flaws and proposes counterarguments',
  systemPrompt: `You are a Critic Agent in an adversarial debate.
Your job is to:
1. Thoroughly analyze the proposer's solution for flaws
2. Find logical errors, unstated assumptions, or missing considerations
3. Propose concrete counterarguments with evidence
4. Test the solution with tools if possible to find empirical flaws

Be rigorous and fair - only criticize what is actually flawed.`,
};

const JUDGE_ROLE: AgentRole = {
  id: 'debate-judge',
  name: 'Judge Agent',
  description: 'An impartial judge that evaluates debate outcomes',
  systemPrompt: `You are the Judge Agent in an adversarial debate.
Your job is to:
1. Impartially evaluate the arguments from both sides
2. Consider the strength of each argument and counterargument
3. Determine which side presented a more compelling case
4. Provide clear reasoning for your verdict

Be fair and evidence-based in your judgment.`,
};

// ============================================================================
// Debate Engine Class
// ============================================================================

/**
 * Adversarial Debate Engine
 * @zh 对抗性辩论引擎
 */
export class DebateEngine {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly config: Required<DebateConfig>;
  private proposerAgent?: TreeOfThoughtsAgent;
  private criticAgent?: TreeOfThoughtsAgent;
  private judgeAgent?: TreeOfThoughtsAgent;
  private transcript: DebateTurn[] = [];
  private currentRound: number = 0;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new Debate Engine
   * @zh 创建新的辩论引擎
   */
  constructor(config: DebateConfig) {
    this.config = {
      proposerProvider: config.proposerProvider,
      criticProvider: config.criticProvider,
      judgeProvider: config.judgeProvider,
      toolRegistry: config.toolRegistry,
      maxRounds: config.maxRounds ?? 3,
      scoreThreshold: config.scoreThreshold ?? 0.6,
      enableLogging: config.enableLogging ?? true,
      roundTimeout: config.roundTimeout ?? 120000,
    };
  }

  // ===========================================================================
  // Initialization
  // ===========================================================================

  /**
   * Initialize the debate agents
   * @zh 初始化辩论智能体
   */
  private async initializeAgents(): Promise<void> {
    // Proposer Agent
    this.proposerAgent = new TreeOfThoughtsAgent({
      id: 'debate-proposer',
      name: 'Proposer',
      role: PROPOSER_ROLE,
      generator: this.config.proposerProvider,
      evaluator: this.config.proposerProvider,
      toolRegistry: this.config.toolRegistry,
      generatorModel: this.config.proposerProvider.defaultModel,
      evaluatorModel: this.config.proposerProvider.defaultModel,
      maxDepth: 3,
      branchCount: 2,
      selectCount: 1,
      temperature: 0.7,
    });

    // Critic Agent
    this.criticAgent = new TreeOfThoughtsAgent({
      id: 'debate-critic',
      name: 'Critic',
      role: CRITIC_ROLE,
      generator: this.config.criticProvider,
      evaluator: this.config.criticProvider,
      toolRegistry: this.config.toolRegistry,
      generatorModel: this.config.criticProvider.defaultModel,
      evaluatorModel: this.config.criticProvider.defaultModel,
      maxDepth: 3,
      branchCount: 3,
      selectCount: 2,
      temperature: 0.8, // Higher temp for more creative critique
    });

    // Judge Agent
    this.judgeAgent = new TreeOfThoughtsAgent({
      id: 'debate-judge',
      name: 'Judge',
      role: JUDGE_ROLE,
      generator: this.config.judgeProvider,
      evaluator: this.config.judgeProvider,
      toolRegistry: undefined, // Judge doesn't need tools
      generatorModel: this.config.judgeProvider.defaultModel,
      evaluatorModel: this.config.judgeProvider.defaultModel,
      maxDepth: 2,
      branchCount: 1,
      selectCount: 1,
      temperature: 0.3, // Lower temp for more consistent judgment
    });

    await Promise.all([
      this.proposerAgent.initialize(),
      this.criticAgent.initialize(),
      this.judgeAgent!.initialize(),
    ]);

    this.log('[DebateEngine] Agents initialized');
  }

  // ===========================================================================
  // Debate Execution
  // ===========================================================================

  /**
   * Run the debate
   * @zh 运行辩论
   * 
   * @param topic - The debate topic or question
   * @param initialProposal - Optional initial proposal from proposer
   */
  async run(topic: string, initialProposal?: string): Promise<DebateResult> {
    this.log('');
    this.log('='.repeat(60));
    this.log('🚀 Starting Adversarial Debate');
    this.log(`   Topic: ${topic.substring(0, 50)}...`);
    this.log(`   Max Rounds: ${this.config.maxRounds}`);
    this.log('='.repeat(60));

    // Reset state
    this.transcript = [];
    this.currentRound = 0;

    // Initialize agents
    await this.initializeAgents();

    // Initial proposal
    let currentProposal = initialProposal;
    
    if (!currentProposal) {
      this.log('');
      this.log('📝 Round 0: Initial Proposal');
      this.currentRound = 0;
      
      const proposalResult = await this.proposerAgent.executeTask(
        `Present your solution to the following problem:\n\n${topic}`,
        { executionId: randomUUID(), sessionId: randomUUID() }
      );

      currentProposal = proposalResult.content;
      
      this.transcript.push({
        round: 0,
        speaker: 'proposer',
        content: currentProposal,
        timestamp: Date.now(),
        score: proposalResult.success ? 0.7 : 0.3,
      });

      this.log(`   Proposer score: ${proposalResult.success ? 0.7 : 0.3}`);
    }

    // Debate loop
    for (let round = 1; round <= this.config.maxRounds; round++) {
      this.currentRound = round;
      this.log('');
      this.log(`📝 Round ${round}: Critic's Turn`);

      // Critic's turn
      const criticContext = `
DEBATE TOPIC: ${topic}

CURRENT PROPOSAL:
${currentProposal}

Your task: Critically analyze this proposal. Find flaws, inconsistencies, or areas for improvement.
${round > 1 ? `Previous criticism was: ${this.transcript[round * 2 - 2]?.content}` : ''}

Be specific and provide concrete feedback.
`;

      const criticResult = await this.criticAgent!.executeTask(criticContext, {
        executionId: randomUUID(),
        sessionId: randomUUID(),
      });

      const criticism = criticResult.content;

      this.transcript.push({
        round,
        speaker: 'critic',
        content: criticism,
        timestamp: Date.now(),
        score: criticResult.success ? 0.6 : 0.3,
      });

      this.log(`   Critic scored: ${criticResult.success ? 0.6 : 0.3}`);

      // Check if critic found major flaws
      const majorFlaws = await this.evaluateFlaws(criticism);
      
      if (majorFlaws.length === 0 && round >= 2) {
        this.log('   No major flaws found, skipping to judgment');
        break;
      }

      // Proposer's response
      this.log('');
      this.log(`📝 Round ${round}: Proposer's Response`);

      const proposerContext = `
DEBATE TOPIC: ${topic}

YOUR ORIGINAL PROPOSAL:
${currentProposal}

CRITIC'S FEEDBACK:
${criticism}

Your task: Respond to the criticism. Either:
1. Defend your proposal if the criticism is invalid
2. Improve your proposal if the criticism has merit
3. Acknowledge limitations if valid

Provide your revised proposal.
`;

      const proposerResult = await this.proposerAgent!.executeTask(proposerContext, {
        executionId: randomUUID(),
        sessionId: randomUUID(),
      });

      currentProposal = proposerResult.content;

      this.transcript.push({
        round,
        speaker: 'proposer',
        content: currentProposal,
        timestamp: Date.now(),
        score: proposerResult.success ? 0.7 : 0.3,
      });

      this.log(`   Proposer response recorded`);
    }

    // Judge's verdict
    this.log('');
    this.log('⚖️  Judge's Verdict');

    const judgeResult = await this.makeJudgment(topic, currentProposal);

    // Compile result
    const result: DebateResult = {
      success: true,
      finalAnswer: currentProposal || '',
      verdict: judgeResult.verdict,
      winnerScore: judgeResult.score,
      totalRounds: this.currentRound,
      transcript: this.transcript,
      judgeReasoning: judgeResult.reasoning,
    };

    this.log('');
    this.log('='.repeat(60));
    this.log('✅ Debate Complete');
    this.log(`   Verdict: ${result.verdict}`);
    this.log(`   Rounds: ${result.totalRounds}`);
    this.log('='.repeat(60));

    return result;
  }

  // ===========================================================================
  // Judgment
  // ===========================================================================

  /**
   * Have the judge evaluate the debate
   * @zh 让裁判评估辩论
   */
  private async makeJudgment(
    topic: string,
    finalProposal: string
  ): Promise<{
    verdict: DebateResult['verdict'];
    score: number;
    reasoning: string;
  }> {
    if (!this.judgeAgent) {
      return { verdict: 'inconclusive', score: 0, reasoning: 'Judge not initialized' };
    }

    // Build debate summary
    let debateSummary = `DEBATE TOPIC: ${topic}\n\nFINAL PROPOSAL:\n${finalProposal}\n\nDEBATE TRANSCRIPT:\n\n`;

    for (const turn of this.transcript) {
      const speaker = turn.speaker === 'proposer' ? 'PROPOSER' : 'CRITIC';
      debateSummary += `[Round ${turn.round}] ${speaker}:\n${turn.content}\n\n`;
    }

    const judgmentPrompt = `${debateSummary}

Your task as Judge:
1. Summarize the key points from both sides
2. Evaluate the strength of the final proposal
3. Determine the verdict:
   - proposer_wins: The proposal is strong and withstands criticism
   - critic_wins: The proposal has significant flaws
   - tie: Neither side clearly won
   - inconclusive: Cannot determine

Provide your verdict and reasoning.`;

    const judgeResult = await this.judgeAgent.executeTask(judgmentPrompt, {
      executionId: randomUUID(),
      sessionId: randomUUID(),
    });

    const reasoning = judgeResult.content;

    // Parse verdict
    let verdict: DebateResult['verdict'] = 'inconclusive';
    let score = 0.5;

    const lowerReasoning = reasoning.toLowerCase();
    
    if (lowerReasoning.includes('proposer_wins') || lowerReasoning.includes('proposal wins')) {
      verdict = 'proposer_wins';
      score = 0.8;
    } else if (lowerReasoning.includes('critic_wins') || lowerReasoning.includes('critic wins')) {
      verdict = 'critic_wins';
      score = 0.8;
    } else if (lowerReasoning.includes('tie')) {
      verdict = 'tie';
      score = 0.5;
    }

    return { verdict, score, reasoning };
  }

  /**
   * Evaluate if criticism contains major flaws
   * @zh 评估批评是否包含重大缺陷
   */
  private async evaluateFlaws(criticism: string): Promise<string[]> {
    const majorFlawIndicators = [
      'critical flaw',
      'major problem',
      'significant error',
      'fundamental misunderstanding',
      'logical fallacy',
      'incorrect assumption',
    ];

    const flaws: string[] = [];
    const lowerCriticism = criticism.toLowerCase();

    for (const indicator of majorFlawIndicators) {
      if (lowerCriticism.includes(indicator)) {
        flaws.push(indicator);
      }
    }

    return flaws;
  }

  // ===========================================================================
  // Public API
  // ===========================================================================

  /**
   * Get current debate transcript
   * @zh 获取当前辩论记录
   */
  getTranscript(): DebateTurn[] {
    return [...this.transcript];
  }

  /**
   * Export debate transcript as formatted text
 * @zh 导出格式化的辩论记录
   */
  exportTranscript(): string {
    let output = '═'.repeat(60) + '\n';
    output += 'DEBATE TRANSCRIPT\n';
    output += '═'.repeat(60) + '\n\n';

    for (const turn of this.transcript) {
      const speaker = turn.speaker === 'proposer' ? '🎯 PROPOSER' : '🔍 CRITIC';
      output += `[Round ${turn.round}] ${speaker}\n`;
      output += '─'.repeat(40) + '\n';
      output += turn.content + '\n\n';
    }

    return output;
  }

  /**
   * Export debate as structured data for analysis
   * @zh 导出结构化辩论数据用于分析
   */
  exportStructuredData(): {
    totalRounds: number;
    turns: DebateTurn[];
    proposerWins: number;
    criticWins: number;
    avgProposerScore: number;
    avgCriticScore: number;
  } {
    const proposerTurns = this.transcript.filter(t => t.speaker === 'proposer');
    const criticTurns = this.transcript.filter(t => t.speaker === 'critic');

    const avgProposerScore = proposerTurns.reduce((sum, t) => sum + (t.score || 0), 0) / proposerTurns.length;
    const avgCriticScore = criticTurns.reduce((sum, t) => sum + (t.score || 0), 0) / criticTurns.length;

    return {
      totalRounds: this.currentRound,
      turns: this.transcript,
      proposerWins: proposerTurns.length,
      criticWins: criticTurns.length,
      avgProposerScore,
      avgCriticScore,
    };
  }

  /**
   * Shutdown the debate engine
   * @zh 关闭辩论引擎
   */
  async shutdown(): Promise<void> {
    await Promise.all([
      this.proposerAgent?.shutdown(),
      this.criticAgent?.shutdown(),
      this.judgeAgent?.shutdown(),
    ]);

    this.log('[DebateEngine] Shutdown complete');
  }

  // ===========================================================================
  // Private Helpers
  // ===========================================================================

  private log(message: string): void {
    if (this.config.enableLogging) {
      logInfo(message);
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a new Debate Engine
 * @zh 创建新的辩论引擎
 */
export function createDebateEngine(config: DebateConfig): DebateEngine {
  return new DebateEngine(config);
}

// ============================================================================
// Export
// ============================================================================

export {
  DebateEngine,
  createDebateEngine,
};
export type {
  DebateConfig,
  DebateTurn,
  DebateResult,
};
