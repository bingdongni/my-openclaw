/**
 * @file SwarmContainer.ts
 * @description Generative Swarm Network - Swarm Container with Anti-Chaos
 * @zh 生成式动态群体网络 - 带防混乱的群体容器
 * 
 * ============================================================================
 * ARCHITECTURE: Swarm Container
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                        SwarmContainer                                 │
 * │                                                                       │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │                   Execution Engine                               │ │
 * │  │                                                                  │ │
 * │  │   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐    │ │
 * │  │   │   Agent      │    │   Message    │    │    DAG       │    │ │
 * │  │   │   Factory    │───►│    Bus       │───►│   Executor   │    │ │
 * │  │   └──────────────┘    └──────────────┘    └──────────────┘    │ │
 * │  │                                                                  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                                                                       │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │              Anti-Chaos Interceptors (Hard)                      │ │
 * │  │                                                                  │ │
 * │  │  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────┐  │ │
 * │  │  │   Schema   │  │  Circuit   │  │   Token   │  │ Phase  │  │ │
 * │  │  │ Validator  │  │  Breaker   │  │  Budget   │  │ Guard  │  │ │
 * │  │  └────────────┘  └────────────┘  └────────────┘  └────────┘  │ │
 * │  │                                                                  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                                                                       │
 * └─────────────────────────────────────────────────────────────────────┘
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import { logDebug, logError, logInfo, logWarn } from '../../../../logger.js';
import type { IModelProvider } from '../../../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../../../core/interfaces/IToolRegistry.js';
import type { DynamicAgent, DynamicTeamBlueprint, ExecutionResult, InteractionGraph } from '../swarm/types.generative.js';
import type { MessageBus, MessageBusConfig } from './MessageBus.js';
import { AgentFactory, createAgentFactory } from '../factory/AgentFactory.js';
import { createMessageBus } from './MessageBus.js';
import type { AgentFactoryConfig } from '../swarm/types.generative.js';

/**
 * SwarmContainer Configuration
 */
export interface SwarmContainerConfig {
  agentFactory: AgentFactoryConfig;
  messageBus: MessageBusConfig;
  maxExecutionTimeMs: number;
  enableMetrics: boolean;
}

const DEFAULT_CONFIG: Partial<SwarmContainerConfig> = {
  maxExecutionTimeMs: 300000, // 5 minutes
  enableMetrics: true,
};

/**
 * Swarm Container - Manages dynamic agent execution
 * @zh 群体容器 - 管理动态智能体执行
 */
export class SwarmContainer {
  private config: SwarmContainerConfig;
  private agentFactory: AgentFactory;
  private messageBus: MessageBus;
  
  // State
  private blueprint: DynamicTeamBlueprint | null = null;
  private agentRegistry: Map<string, DynamicAgent> = new Map();
  private executionStartTime: number = 0;
  private isRunning: boolean = false;
  
  // Metrics
  private metrics = {
    totalTokens: 0,
    transformations: 0,
    debatesTriggered: 0,
    summarizations: 0,
  };
  
  constructor(
    config: SwarmContainerConfig,
    llmProvider: IModelProvider,
    toolRegistry: IToolRegistry
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config } as SwarmContainerConfig;
    this.agentFactory = createAgentFactory(this.config.agentFactory, llmProvider, toolRegistry);
    this.messageBus = createMessageBus(this.config.messageBus);
    
    logInfo(`[SwarmContainer] Initialized: maxAgents=${this.config.agentFactory.maxAgents}, strictMode=${this.config.messageBus.strictMode}`);
  }
  
  /**
   * Forge and initialize a team for a task
   * @zh 为任务铸造并初始化团队
   */
  async initialize(taskDescription: string, options?: { maxAgents?: number }): Promise<DynamicTeamBlueprint> {
    logInfo(`[SwarmContainer] Initializing swarm for task: ${taskDescription.substring(0, 100)}...`);
    
    // Use AgentFactory to forge team
    const { agents, interactionGraph } = await this.agentFactory.forgeTeam(taskDescription, options);
    
    // Create blueprint
    this.blueprint = {
      id: randomUUID(),
      taskDescription,
      agents,
      interactionGraph,
      phases: this.generatePhases(interactionGraph),
      metadata: {
        createdBy: 'GenerativeSwarmNetwork',
        createdAt: Date.now(),
        confidence: 0.9,
      },
    };
    
    // Register agents
    for (const agent of agents) {
      this.agentRegistry.set(agent.id, agent);
    }
    
    // Set up message bus with graph
    this.messageBus.setGraph(interactionGraph);
    
    logInfo(`[SwarmContainer] Forged ${agents.length} agents with ${interactionGraph.nodes.length} nodes`);
    
    return this.blueprint;
  }
  
  /**
   * Execute the DAG workflow
   * @zh 执行DAG工作流
   */
  async execute(): Promise<ExecutionResult> {
    if (!this.blueprint) {
      throw new Error('Swarm not initialized. Call initialize() first.');
    }
    
    this.isRunning = true;
    this.executionStartTime = Date.now();
    
    const startTime = Date.now();
    const agentResults: Record<string, any> = {};
    
    logInfo(`[SwarmContainer] Starting execution: ${this.blueprint.agents.length} agents`);
    
    try {
      // Execute DAG
      while (true) {
        // Check timeout
        if (Date.now() - this.executionStartTime > this.config.maxExecutionTimeMs) {
          logError('[SwarmContainer] Execution timeout');
          throw new Error('Execution timeout');
        }
        
        // Get next executable node
        const node = this.messageBus.getNextExecutableNode();
        
        if (!node) {
          // Check if all done
          const status = this.messageBus.getExecutionStatus();
          if (status.completed + status.failed === status.total) {
            break;
          }
          // Deadlock or waiting
          await this.sleep(100);
          continue;
        }
        
        // Get agent
        const agent = this.agentRegistry.get(node.agentId);
        if (!agent) {
          logWarn(`[SwarmContainer] Agent not found: ${node.agentId}`);
          this.messageBus.markNodeFailed(node.id, 'Agent not found');
          continue;
        }
        
        logInfo(`[SwarmContainer] Executing node: ${node.label} (phase: ${node.phase})`);
        
        try {
          // Execute agent
          const result = await this.executeAgent(agent, node);
          
          // Store result
          agentResults[node.agentId] = {
            agentId: node.agentId,
            status: 'completed',
            output: result,
            tokensUsed: this.metrics.totalTokens,
            duration: Date.now() - startTime,
          };
          
          // Mark node complete
          this.messageBus.markNodeCompleted(node.id);
          
          // Check for phase transformation
          await this.checkPhaseTransformation(agent, node);
          
        } catch (error) {
          logError(`[SwarmContainer] Agent execution failed: ${error}`);
          agentResults[node.agentId] = {
            agentId: node.agentId,
            status: 'failed',
            error: String(error),
            tokensUsed: this.metrics.totalTokens,
            duration: Date.now() - startTime,
          };
          this.messageBus.markNodeFailed(node.id, String(error));
        }
      }
      
      // Get final results
      const finalOutput = await this.aggregateResults(agentResults);
      
      return {
        success: true,
        blueprintId: this.blueprint.id,
        agentResults,
        debateResults: [],
        finalOutput,
        metrics: {
          totalTokens: this.metrics.totalTokens,
          totalDuration: Date.now() - startTime,
          agentsCreated: this.blueprint.agents.length,
          transformations: this.metrics.transformations,
          debatesTriggered: this.metrics.debatesTriggered,
          summarizations: this.metrics.summarizations,
        },
      };
      
    } finally {
      this.isRunning = false;
    }
  }
  
  /**
   * Execute a single agent
   * @zh 执行单个智能体
   */
  private async executeAgent(agent: DynamicAgent, node: InteractionNode): Promise<any> {
    // Get dependencies results
    const deps = node.dependencies || [];
    const depResults: Record<string, any> = {};
    
    for (const depId of deps) {
      const depNode = this.blueprint?.interactionGraph.nodes.find(n => n.id === depId);
      if (depNode) {
        // This is simplified - in production, get actual results from message bus
        depResults[depNode.agentId] = {};
      }
    }
    
    // Subscribe to messages for this agent
    return new Promise((resolve, reject) => {
      const unsubscribe = this.messageBus.subscribe(agent.id, async (msg) => {
        // Handle incoming messages
        if (msg.action === 'COMPLETE') {
          unsubscribe();
          resolve(msg.payload);
        } else if (msg.action === 'FAIL') {
          unsubscribe();
          reject(new Error(msg.payload?.error || 'Task failed'));
        }
      });
      
      // Simulate agent execution
      // In production, this would call the actual LLM with the agent's systemPrompt
      const result = {
        agentId: agent.id,
        dynamicTitle: agent.dynamicTitle,
        phase: node.phase,
        dependencies: depResults,
        timestamp: Date.now(),
      };
      
      // Mark as complete
      this.messageBus.send({
        senderAgentId: agent.id,
        receiverAgentId: 'SYSTEM',
        action: 'COMPLETE',
        payload: result,
        messageType: 'task',
        qualityMetrics: { confidence: 0.9, validated: true },
      });
      
      resolve(result);
    });
  }
  
  /**
   * Check for phase transformation
   * @zh 检查阶段转换
   */
  private async checkPhaseTransformation(agent: DynamicAgent, node: InteractionNode): Promise<void> {
    // Check token budget
    const budget = this.messageBus.getTokenBudgetStatus(agent.id);
    if (budget && budget.usedTokens / budget.maxTokens >= budget.warningThreshold) {
      // Trigger summarization
      const summary = await this.messageBus.summarizeContext(agent.id);
      this.metrics.summarizations++;
      
      logInfo(`[SwarmContainer] Summarized context for ${agent.dynamicTitle}`);
    }
  }
  
  /**
   * Generate phases from interaction graph
   * @zh 从交互图谱生成阶段
   */
  private generatePhases(graph: InteractionGraph): DynamicTeamBlueprint['phases'] {
    const phaseMap = new Map<string, string[]>();
    
    for (const node of graph.nodes) {
      const phases = phaseMap.get(node.phase) || [];
      phases.push(node.id);
      phaseMap.set(node.phase, phases);
    }
    
    const phases: DynamicTeamBlueprint['phases'] = [];
    for (const [name, nodeIds] of phaseMap) {
      phases.push({
        name,
        description: `Phase: ${name}`,
        nodeIds,
        parallelExecution: nodeIds.length > 1,
        requiredForCompletion: true,
      });
    }
    
    return phases.sort((a, b) => a.name.localeCompare(b.name));
  }
  
  /**
   * Aggregate results from all agents
   * @zh 聚合所有智能体结果
   */
  private async aggregateResults(results: Record<string, any>): Promise<any> {
    // Simple aggregation - in production, use LLM to synthesize
    return {
      summary: `Completed with ${Object.keys(results).length} agent executions`,
      results,
    };
  }
  
  /**
   * Transform an agent to a new role
   * @zh 转换智能体角色
   */
  transformAgent(agentId: string, newConfig: Partial<Pick<DynamicAgent, 'dynamicTitle' | 'systemPrompt' | 'allowedTools' | 'currentPhase'>>): DynamicAgent | null {
    const transformed = this.agentFactory.transformAgent(agentId, newConfig);
    if (transformed) {
      this.agentRegistry.set(agentId, transformed);
      this.metrics.transformations++;
      logInfo(`[SwarmContainer] Transformed agent: ${transformed.dynamicTitle}`);
    }
    return transformed;
  }
  
  /**
   * Get current state
   * @zh 获取当前状态
   */
  getState(): { running: boolean; blueprint: DynamicTeamBlueprint | null; executionStatus: any } {
    return {
      running: this.isRunning,
      blueprint: this.blueprint,
      executionStatus: this.messageBus.getExecutionStatus(),
    };
  }
  
  /**
   * Reset the container
   * @zh 重置容器
   */
  reset(): void {
    this.agentFactory.clear();
    this.messageBus.reset();
    this.blueprint = null;
    this.agentRegistry.clear();
    this.isRunning = false;
    this.metrics = { totalTokens: 0, transformations: 0, debatesTriggered: 0, summarizations: 0 };
    
    logInfo('[SwarmContainer] Reset complete');
  }
  
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * Create SwarmContainer instance
 * @zh 创建SwarmContainer实例
 */
export function createSwarmContainer(
  config: SwarmContainerConfig,
  llmProvider: IModelProvider,
  toolRegistry: IToolRegistry
): SwarmContainer {
  return new SwarmContainer(config, llmProvider, toolRegistry);
}
