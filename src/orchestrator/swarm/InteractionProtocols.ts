/**
 * @file InteractionProtocols.ts
 * @description Advanced Interaction Protocols for Multi-Agent Collaboration
 * @zh 多智能体协作的高级交互协议
 * 
 * ============================================================================
 * ARCHITECTURE: Interaction Protocols
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                   InteractionProtocols                                 │
 * │                                                                      │
 │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐             │
 │  │  Map-Reduce │  │  Red Teaming │  │   Consensus │             │
 │  │   Protocol  │  │   Protocol   │  │   Voting    │             │
 │  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘             │
 │         │                  │                  │                       │
 │         ▼                  ▼                  ▼                       │
 │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐           │
 │  │  Split task │  │ Generator vs │  │  Experts     │           │
 │  │  into N     │  │  Critic      │  │  Vote        │           │
 │  │  parallel   │  │  debate      │  │  with weights│           │
 │  │  mappers    │  │  N rounds    │  │  + veto      │           │
 │  └──────────────┘  └──────────────┘  └──────────────┘           │
 │                                                                      │
 └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const protocols = new InteractionProtocols(messageBus, blackboard);
 * 
 * // Map-Reduce: Split large task into parallel subtasks
 * const result = await protocols.mapReduce(
 *   'Analyze 1000 documents',
 *   mappers,
 *   reducer
 * );
 * 
 * // Red Teaming: Adversarial critique
 * await protocols.redTeam(
 *   generatorAgent,
 *   criticAgent,
 *   maxRounds: 5
 * );
 * 
 * // Consensus Voting: Expert decision making
 * const decision = await protocols.consensusVoting(
 *   agents,
 *   weights,
 *   threshold: 0.7
 * );
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../../logger.js';
import type { 
  MapReduceTask, 
  RedTeamConfig, 
  ConsensusVotingConfig,
  MapReduceTaskSchema,
  RedTeamConfigSchema,
  ConsensusVotingConfigSchema,
} from './types.js';
import type { MessageBus, BlackboardEntry } from '../communication/MessageBus.js';
import { z } from 'zod';

// ============================================================================
// Protocol Results
// ============================================================================

/**
 * Map-Reduce result
 * @zh Map-Reduce 结果
 */
export interface MapReduceResult<T = unknown> {
  success: boolean;
  taskId: string;
  mappedResults: Array<{
    mapperId: string;
    result: T;
    error?: string;
  }>;
  reducedResult?: T;
  totalDuration: number;
}

/**
 * Red Team result
 * @zh 红队结果
 */
export interface RedTeamResult {
  success: boolean;
  taskId: string;
  rounds: Array<{
    round: number;
    generatorOutput: string;
    criticOutput: string;
    flawsFound: number;
  }>;
  finalOutput: string;
  consensusReached: boolean;
  totalDuration: number;
}

/**
 * Consensus voting result
 * @zh 共识投票结果
 */
export interface ConsensusResult {
  success: boolean;
  taskId: string;
  votes: Array<{
    agentId: string;
    vote: string;
    weight: number;
    reasoning: string;
  }>;
  aggregatedDecision: string;
  votesFor: number;
  votesAgainst: number;
  thresholdMet: boolean;
  vetoUsed: boolean;
  vetoAgent?: string;
  totalDuration: number;
}

// ============================================================================
// Interaction Protocols Class
// ============================================================================

/**
 * Advanced Interaction Protocols for Multi-Agent Collaboration
 * @zh 多智能体协作的高级交互协议
 */
export class InteractionProtocols {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly messageBus?: MessageBus;
  private readonly blackboard?: Map<string, BlackboardEntry>;
  private readonly enableLogging: boolean;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create new Interaction Protocols
   * @zh 创建新的交互协议
   * 
   * @param messageBus - Message bus for communication
   * @param blackboard - Optional blackboard for shared state
   * @param config - Configuration
   */
  constructor(
    messageBus?: MessageBus,
    blackboard?: Map<string, BlackboardEntry>,
    config?: { enableLogging?: boolean }
  ) {
    this.messageBus = messageBus;
    this.blackboard = blackboard;
    this.enableLogging = config?.enableLogging ?? true;

    this.log('[InteractionProtocols] Initialized');
  }

  // ===========================================================================
  // Map-Reduce Protocol
  // ===========================================================================

  /**
   * Execute Map-Reduce protocol
   * @zh 执行 Map-Reduce 协议
   * 
   * @param task - The overall task
   * @param mappers - Array of mapper functions
   * @param reducer - Reducer function
   * @param config - Configuration
   */
  async mapReduce<TInput, TMapperOutput, TReduceInput, TReduceOutput>(
    task: string,
    mappers: Array<{
      id: string;
      execute: (input: TInput) => Promise<TMapperOutput>;
    }>,
    reducer: (results: TMapperOutput[]) => Promise<TReduceOutput>,
    config?: {
      taskId?: string;
      timeout?: number;
      stopOnError?: boolean;
    }
  ): Promise<MapReduceResult<TReduceOutput>> {
    const taskId = config?.taskId || randomUUID();
    const startTime = Date.now();

    this.log('');
    this.log('═'.repeat(50));
    this.log(`🗺️  Map-Reduce Protocol: ${taskId}`);
    this.log(`   Task: ${task.substring(0, 50)}...`);
    this.log(`   Mappers: ${mappers.length}`);
    this.log('═'.repeat(50));

    // Store task info
    if (this.blackboard) {
      this.blackboard.set(`protocol:${taskId}`, {
        key: `protocol:${taskId}`,
        value: { type: 'map_reduce', task, status: 'running' },
        author: 'protocol',
        timestamp: Date.now(),
        version: 1,
      });
    }

    // Phase 1: Map (parallel execution)
    this.log('   📊 Phase 1: Map (parallel execution)');
    
    const mapResults = await Promise.allSettled(
      mappers.map(async (mapper) => {
        try {
          // Simulate input distribution (in real impl, would distribute input data)
          const input = { task, mapperIndex: mappers.indexOf(mapper) } as TInput;
          const result = await mapper.execute(input);
          
          return { mapperId: mapper.id, result, error: undefined };
        } catch (error) {
          return {
            mapperId: mapper.id,
            result: undefined,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      })
    );

    const mappedResults = mapResults.map((r, i) => {
      if (r.status === 'fulfilled') {
        return r.value;
      }
      return { mapperId: mappers[i].id, result: undefined, error: String(r.reason) };
    });

    // Check for errors
    const errors = mappedResults.filter(r => r.error);
    if (errors.length > 0 && config?.stopOnError) {
      this.logWarn(`   ⚠️ ${errors.length} mapper(s) failed, stopping`);
      
      return {
        success: false,
        taskId,
        mappedResults,
        totalDuration: Date.now() - startTime,
      };
    }

    // Phase 2: Reduce
    this.log('   🔄 Phase 2: Reduce');
    
    let reducedResult: TReduceOutput | undefined;
    
    try {
      const validResults = mappedResults
        .filter(r => !r.error && r.result !== undefined)
        .map(r => r.result as TMapperOutput);
      
      reducedResult = await reducer(validResults);
      
      this.log(`   ✅ Reduced ${validResults.length} results`);
    } catch (error) {
      this.logError(`   ❌ Reduce failed: ${error}`);
      
      return {
        success: false,
        taskId,
        mappedResults,
        totalDuration: Date.now() - startTime,
      };
    }

    // Update blackboard
    if (this.blackboard) {
      this.blackboard.set(`protocol:${taskId}`, {
        key: `protocol:${taskId}`,
        value: { 
          type: 'map_reduce', 
          status: 'completed', 
          result: reducedResult 
        },
        author: 'protocol',
        timestamp: Date.now(),
        version: 2,
      });
    }

    const duration = Date.now() - startTime;
    
    this.log('═'.repeat(50));
    this.log(`✅ Map-Reduce Complete: ${duration}ms`);
    this.log('═'.repeat(50));

    return {
      success: true,
      taskId,
      mappedResults,
      reducedResult,
      totalDuration: duration,
    };
  }

  // ===========================================================================
  // Red Teaming Protocol
  // ===========================================================================

  /**
   * Execute Red Team (Adversarial) protocol
   * @zh 执行红队（对抗）协议
   * 
   * @param generator - Generator agent
   * @param critic - Critic agent
   * @param initialTask - Initial task for generator
   * @param config - Configuration
   */
  async redTeam(
    generator: {
      id: string;
      execute: (task: string) => Promise<{ content: string; success: boolean }>;
    },
    critic: {
      id: string;
      execute: (task: string) => Promise<{ content: string; success: boolean }>;
    },
    initialTask: string,
    config?: {
      taskId?: string;
      maxRounds?: number;
      consensusThreshold?: number;
      attackPrompt?: string;
    }
  ): Promise<RedTeamResult> {
    const taskId = config?.taskId || randomUUID();
    const maxRounds = config?.maxRounds || 5;
    const startTime = Date.now();

    this.log('');
    this.log('═'.repeat(50));
    this.log(`⚔️  Red Team Protocol: ${taskId}`);
    this.log(`   Generator: ${generator.id}`);
    this.log(`   Critic: ${critic.id}`);
    this.log(`   Max Rounds: ${maxRounds}`);
    this.log('═'.repeat(50));

    const rounds: RedTeamResult['rounds'] = [];
    let currentTask = initialTask;
    let consensusReached = false;

    const attackPrompt = config?.attackPrompt || 
      'Provide rigorous, adversarial feedback. Find every possible flaw, inconsistency, or weakness. Be relentless.';

    for (let round = 1; round <= maxRounds; round++) {
      this.log('');
      this.log(`   Round ${round}/${maxRounds}`);

      // Generator's turn
      this.log(`      🎯 ${generator.id}'s turn`);
      const generatorResult = await generator.execute(currentTask);
      
      if (!generatorResult.success) {
        this.logWarn(`      ⚠️ Generator failed`);
        continue;
      }

      const generatorOutput = generatorResult.content;
      
      // Critic's turn
      this.log(`      🔍 ${critic.id}'s turn`);
      const criticTask = `${attackPrompt}\n\nOriginal Task: ${initialTask}\n\nGenerator Output:\n${generatorOutput}\n\nProvide your critique:`;
      const criticResult = await critic.execute(criticTask);
      
      if (!criticResult.success) {
        this.logWarn(`      ⚠️ Critic failed`);
        continue;
      }

      const criticOutput = criticResult.content;
      
      // Count flaws found
      const flawIndicators = [
        'flaw', 'error', 'problem', 'issue', 'weakness', 'inconsistency',
        'missing', 'incorrect', 'invalid', 'fails', 'cannot',
      ];
      const flawsFound = flawIndicators.filter(
        word => criticOutput.toLowerCase().includes(word)
      ).length;

      rounds.push({
        round,
        generatorOutput,
        criticOutput,
        flawsFound,
      });

      this.log(`      Flaws found: ${flawsFound}`);

      // Check if consensus reached
      if (flawsFound === 0 && round >= 2) {
        consensusReached = true;
        this.log(`      ✅ Consensus reached (no flaws found)`);
        break;
      }

      // Update task for next round
      currentTask = `Address the following critiques and improve your output:\n\n${criticOutput}`;
    }

    // Final output is the last generator output
    const finalOutput = rounds.length > 0 
      ? rounds[rounds.length - 1].generatorOutput 
      : '';

    const duration = Date.now() - startTime;

    this.log('═'.repeat(50));
    this.log(`✅ Red Team Complete: ${duration}ms`);
    this.log(`   Rounds: ${rounds.length}`);
    this.log(`   Consensus: ${consensusReached}`);
    this.log('═'.repeat(50));

    return {
      success: true,
      taskId,
      rounds,
      finalOutput,
      consensusReached,
      totalDuration: duration,
    };
  }

  // ===========================================================================
  // Consensus Voting Protocol
  // ===========================================================================

  /**
   * Execute Consensus Voting protocol
   * @zh 执行共识投票协议
   * 
   * @param voters - Array of voting agents
   * @param proposal - Proposal to vote on
   * @param config - Configuration
   */
  async consensusVoting(
    voters: Array<{
      id: string;
      weight: number;
      veto?: boolean;
      execute: (proposal: string) => Promise<{ vote: string; reasoning: string }>;
    }>,
    proposal: string,
    config?: {
      taskId?: string;
      threshold?: number;
      maxRounds?: number;
    }
  ): Promise<ConsensusResult> {
    const taskId = config?.taskId || randomUUID();
    const threshold = config?.threshold || 0.5;
    const maxRounds = config?.maxRounds || 3;
    const startTime = Date.now();

    this.log('');
    this.log('═'.repeat(50));
    this.log(`🗳️  Consensus Voting: ${taskId}`);
    this.log(`   Voters: ${voters.length}`);
    this.log(`   Threshold: ${threshold * 100}%`);
    this.log('═'.repeat(50));

    const allVotes: ConsensusResult['votes'] = [];
    let roundVotes: typeof allVotes = [];
    let vetoUsed = false;
    let vetoAgent: string | undefined;
    let aggregatedDecision = '';
    let thresholdMet = false;

    for (let round = 1; round <= maxRounds; round++) {
      this.log('');
      this.log(`   Round ${round}/${maxRounds}`);

      // Collect votes
      roundVotes = [];

      for (const voter of voters) {
        try {
          const result = await voter.execute(proposal);
          
          roundVotes.push({
            agentId: voter.id,
            vote: result.vote,
            weight: voter.weight,
            reasoning: result.reasoning,
          });
        } catch (error) {
          this.logWarn(`   ⚠️ Vote from ${voter.id} failed`);
        }
      }

      allVotes.push(...roundVotes);

      // Calculate weighted results
      let votesFor = 0;
      let votesAgainst = 0;
      let totalWeight = 0;

      for (const v of roundVotes) {
        const normalizedVote = v.vote.toLowerCase();
        
        if (normalizedVote.includes('yes') || normalizedVote.includes('agree') || normalizedVote.includes('approve')) {
          votesFor += v.weight;
        } else if (normalizedVote.includes('no') || normalizedVote.includes('disagree') || normalizedVote.includes('reject')) {
          votesAgainst += v.weight;
        }
        
        totalWeight += v.weight;
      }

      // Check for veto
      for (const v of roundVotes) {
        const voterConfig = voters.find(voter => voter.id === v.agentId);
        
        if (voterConfig?.veto) {
          const normalizedVote = v.vote.toLowerCase();
          
          if (normalizedVote.includes('veto') || normalizedVote.includes('reject')) {
            vetoUsed = true;
            vetoAgent = v.agentId;
            this.log(`      ⚠️ VETO used by ${v.agentId}!`);
            break;
          }
        }
      }

      if (vetoUsed) break;

      // Calculate percentage
      const forPercentage = totalWeight > 0 ? votesFor / totalWeight : 0;
      thresholdMet = forPercentage >= threshold;

      this.log(`      For: ${votesFor.toFixed(1)} | Against: ${votesAgainst.toFixed(1)} | %: ${(forPercentage * 100).toFixed(1)}%`);

      if (thresholdMet) {
        aggregatedDecision = 'APPROVED';
        this.log(`      ✅ Threshold met: ${forPercentage * 100}% >= ${threshold * 100}%`);
        break;
      }

      // Update proposal with feedback
      const feedback = roundVotes
        .filter(v => !v.vote.toLowerCase().includes('yes') && !v.vote.toLowerCase().includes('agree'))
        .map(v => `${v.agentId}: ${v.reasoning}`)
        .join('\n');
      
      proposal = `Previous vote did not reach consensus. Consider this feedback:\n\n${feedback}\n\nPlease vote again on the original proposal.`;
    }

    // If no decision made, use weighted majority
    if (!aggregatedDecision) {
      const totalFor = allVotes
        .filter(v => v.vote.toLowerCase().includes('yes') || v.vote.toLowerCase().includes('agree'))
        .reduce((sum, v) => sum + v.weight, 0);
      const totalAgainst = allVotes
        .filter(v => v.vote.toLowerCase().includes('no') || v.vote.toLowerCase().includes('disagree'))
        .reduce((sum, v) => sum + v.weight, 0);
      const total = totalFor + totalAgainst;
      
      aggregatedDecision = totalFor > totalAgainst ? 'APPROVED' : 'REJECTED';
      thresholdMet = (totalFor / total) >= threshold;
    }

    const votesFor = allVotes
      .filter(v => v.vote.toLowerCase().includes('yes') || v.vote.toLowerCase().includes('agree'))
      .reduce((sum, v) => sum + v.weight, 0);
    const votesAgainst = allVotes.length - votesFor;

    const duration = Date.now() - startTime;

    this.log('═'.repeat(50));
    this.log(`✅ Voting Complete: ${duration}ms`);
    this.log(`   Decision: ${aggregatedDecision}`);
    this.log(`   Veto: ${vetoUsed ? vetoAgent : 'None'}`);
    this.log('═'.repeat(50));

    return {
      success: !vetoUsed,
      taskId,
      votes: allVotes,
      aggregatedDecision,
      votesFor,
      votesAgainst,
      thresholdMet,
      vetoUsed,
      vetoAgent,
      totalDuration: duration,
    };
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  private log(message: string): void {
    if (this.enableLogging) {
      logInfo(message);
    }
  }

  private logWarn(message: string): void {
    if (this.enableLogging) {
      logWarn(message);
    }
  }

  private logError(message: string): void {
    if (this.enableLogging) {
      logError(message);
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create Interaction Protocols
 * @zh 创建交互协议
 */
export function createInteractionProtocols(
  messageBus?: MessageBus,
  blackboard?: Map<string, BlackboardEntry>,
  config?: { enableLogging?: boolean }
): InteractionProtocols {
  return new InteractionProtocols(messageBus, blackboard, config);
}

// ============================================================================
// Export
// ============================================================================

export {
  InteractionProtocols,
  createInteractionProtocols,
};
export type {
  MapReduceResult,
  RedTeamResult,
  ConsensusResult,
};
