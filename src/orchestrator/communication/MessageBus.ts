/**
 * @file MessageBus.ts
 * @description DAG/Petri Net Communication Bus with Anti-Chaos Interceptors
 * @zh 带防混乱拦截器的DAG/Petri网通信总线
 * 
 * ============================================================================
 * ARCHITECTURE: Dynamic Communication Bus
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                         MessageBus                                    │
 * │                                                                       │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │                    DAG Scheduler                                  │ │
 * │  │                                                                  │ │
 * │  │   ┌─────┐      ┌─────┐      ┌─────┐      ┌─────┐            │ │
 * │  │   │ A   │─────►│ B   │─────►│ C   │─────►│ D   │            │ │
 * │  │   └─────┘      └─────┘      └─────┘      └─────┘            │ │
 * │  │     │            │            │            │                   │ │
 * │  │     ▼            ▼            ▼            ▼                   │ │
 * │  │   ┌─────────────────────────────────────────────────────┐   │ │
 * │  │   │           Strict Schema Validator                     │   │ │
 * │  │   │  { thinking, action, payload, target }               │   │ │
 * │  │   └─────────────────────────────────────────────────────┘   │ │
 * │  │                                                                  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                                                                       │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │                    Anti-Chaos Interceptors                        │ │
 * │  │                                                                  │ │
 * │  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐       │ │
 * │  │  │   Circuit    │  │    Token     │  │   Debate    │       │ │
 * │  │  │   Breaker    │  │   Budget     │  │   Manager    │       │ │
 * │  │  └──────────────┘  └──────────────┘  └──────────────┘       │ │
 * │  │                                                                  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                                                                       │
 * └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const bus = new MessageBus({
 *   strictMode: true,
 *   maxDebateTurns: 5,
 *   circuitBreakerThreshold: 3,
 * });
 * 
 * // Send structured message
 * await bus.send({
 *   senderAgentId: agentA,
 *   receiverAgentId: agentB,
 *   thinking: "Analyzing the proposal...",
 *   action: "REQUEST",
 *   payload: { data: "..." },
 * });
 * ```
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import { logDebug, logError, logInfo, logWarn } from '../../../../logger.js';
import type { 
  DynamicAgent, 
  StrictMessage, 
  DebateCircuitBreaker, 
  TokenBudget,
  InteractionGraph,
  InteractionNode,
} from '../swarm/types.generative.js';
import { 
  StrictMessageSchema, 
  DebateCircuitBreakerSchema,
  TokenBudgetSchema,
} from '../swarm/types.generative.js';

/**
 * Message validation result
 */
interface ValidationResult {
  valid: boolean;
  errors?: string[];
  warnings?: string[];
}

/**
 * Debate session state
 */
interface DebateSession {
  id: string;
  participants: string[];
  turn: number;
  maxTurns: number;
  messages: StrictMessage[];
  state: 'active' | 'paused' | 'completed';
  verdict?: string;
}

/**
 * MessageBus configuration
 */
export interface MessageBusConfig {
  strictMode: boolean;
  maxDebateTurns: number;
  circuitBreakerThreshold: number;
  tokenWarningThreshold: number;
  tokenCriticalThreshold: number;
  enableDebate: boolean;
  enableTokenBudget: boolean;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: MessageBusConfig = {
  strictMode: true,
  maxDebateTurns: 5,
  circuitBreakerThreshold: 3,
  tokenWarningThreshold: 0.8,
  tokenCriticalThreshold: 0.95,
  enableDebate: true,
  enableTokenBudget: true,
};

/**
 * DAG/Petri Net Communication Bus
 * @zh DAG/Petri网通信总线
 */
export class MessageBus {
  private config: MessageBusConfig;
  
  // Message storage
  private messageQueue: StrictMessage[] = [];
  private messageHistory: Map<string, StrictMessage[]> = new Map();
  
  // Anti-chaos interceptors
  private debateBreakers: Map<string, DebateCircuitBreaker> = new Map();
  private tokenBudgets: Map<string, TokenBudget> = new Map();
  
  // Debate sessions
  private debateSessions: Map<string, DebateSession> = new Map();
  
  // DAG execution state
  private graph: InteractionGraph | null = null;
  private nodeStates: Map<string, 'idle' | 'running' | 'completed' | 'failed'> = new Map();
  
  // Subscribers
  private subscribers: Map<string, Set<(msg: StrictMessage) => void>> = new Map();
  
  constructor(config: Partial<MessageBusConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    logInfo(`[MessageBus] Initialized: strictMode=${this.config.strictMode}, maxDebateTurns=${this.config.maxDebateTurns}`);
  }
  
  /**
   * Set the interaction graph
   * @zh 设置交互图谱
   */
  setGraph(graph: InteractionGraph): void {
    this.graph = graph;
    
    // Initialize node states
    for (const node of graph.nodes) {
      this.nodeStates.set(node.id, 'idle');
    }
    
    // Initialize token budgets for each agent
    for (const node of graph.nodes) {
      const agentId = node.agentId;
      if (!this.tokenBudgets.has(agentId)) {
        this.tokenBudgets.set(agentId, {
          agentId,
          maxTokens: node.resources.maxTokens,
          warningThreshold: this.config.tokenWarningThreshold,
          criticalThreshold: this.config.tokenCriticalThreshold,
          usedTokens: 0,
          summarizationCount: 0,
        });
      }
    }
    
    logInfo(`[MessageBus] Graph set: ${graph.nodes.length} nodes, ${graph.edges.length} edges`);
  }
  
  /**
   * Send a structured message (Anti-Chaos)
   * @zh 发送结构化消息（防混乱）
   */
  async send(message: Omit<StrictMessage, 'id' | 'timestamp' | 'schemaVersion'>): Promise<ValidationResult> {
    const fullMessage: StrictMessage = {
      ...message,
      id: randomUUID(),
      timestamp: Date.now(),
      schemaVersion: '1.0',
    };
    
    // 1. Validate strict schema
    const validation = this.validateMessage(fullMessage);
    if (!validation.valid && this.config.strictMode) {
      logWarn(`[MessageBus] Message validation failed: ${validation.errors?.join(', ')}`);
      return validation;
    }
    
    // 2. Check token budget
    const budgetCheck = this.checkTokenBudget(fullMessage.senderAgentId);
    if (!budgetCheck.canProceed) {
      logWarn(`[MessageBus] Token budget exceeded for agent ${fullMessage.senderAgentId}`);
      return { valid: false, errors: ['Token budget exceeded'] };
    }
    
    // 3. Handle debate messages
    if (message.action === 'DEBATE') {
      return await this.handleDebateMessage(fullMessage);
    }
    
    // 4. Queue message
    this.messageQueue.push(fullMessage);
    
    // 5. Store in history
    const history = this.messageHistory.get(fullMessage.senderAgentId) || [];
    history.push(fullMessage);
    this.messageHistory.set(fullMessage.senderAgentId, history);
    
    // 6. Route to subscribers
    await this.routeMessage(fullMessage);
    
    logDebug(`[MessageBus] Message sent: ${fullMessage.action} from ${fullMessage.senderAgentId} to ${fullMessage.receiverAgentId || 'broadcast'}`);
    
    return { valid: true, warnings: validation.warnings };
  }
  
  /**
   * Validate strict message schema
   * @zh 验证严格消息模式
   */
  private validateMessage(message: StrictMessage): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    
    // Required fields
    if (!message.senderAgentId) errors.push('Missing senderAgentId');
    if (!message.action) errors.push('Missing action');
    
    // Action-specific validation
    if (message.action === 'REQUEST' || message.action === 'RESPOND') {
      if (!message.payload || Object.keys(message.payload).length === 0) {
        warnings.push('Empty payload for REQUEST/RESPOND');
      }
    }
    
    if (message.action === 'DEBATE') {
      if (!message.thinking) {
        warnings.push('Missing thinking for DEBATE');
      }
    }
    
    // Validate action enum
    const validActions = ['REQUEST', 'RESPOND', 'DEBATE', 'JUDGE', 'SUMMARIZE', 'TRANSFORM', 'COMPLETE', 'FAIL', 'ESCALATE'];
    if (!validActions.includes(message.action)) {
      errors.push(`Invalid action: ${message.action}`);
    }
    
    // Strict mode: require thinking for complex actions
    if (this.config.strictMode && ['DEBATE', 'JUDGE'].includes(message.action)) {
      if (!message.thinking) {
        errors.push('Strict mode requires thinking for DEBATE/JUDGE actions');
      }
    }
    
    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }
  
  /**
   * Check token budget
   * @zh 检查令牌预算
   */
  private checkTokenBudget(agentId: string): { canProceed: boolean; shouldSummarize: boolean; isCritical: boolean } {
    const budget = this.tokenBudgets.get(agentId);
    if (!budget) return { canProceed: true, shouldSummarize: false, isCritical: false };
    
    const ratio = budget.usedTokens / budget.maxTokens;
    
    return {
      canProceed: ratio < 1.0,
      shouldSummarize: ratio >= budget.warningThreshold && ratio < budget.criticalThreshold,
      isCritical: ratio >= budget.criticalThreshold,
    };
  }
  
  /**
   * Update token usage
   * @zh 更新令牌使用量
   */
  updateTokenUsage(agentId: string, tokens: number): void {
    const budget = this.tokenBudgets.get(agentId);
    if (budget) {
      budget.usedTokens = Math.min(budget.usedTokens + tokens, budget.maxTokens);
    }
  }
  
  /**
   * Trigger memory summarization
   * @zh 触发记忆压缩
   */
  async summarizeContext(agentId: string): Promise<string> {
    const budget = this.tokenBudgets.get(agentId);
    if (!budget) return '';
    
    // Get agent messages
    const messages = this.messageHistory.get(agentId) || [];
    
    // Simple summarization (in production, use LLM)
    const summary = messages.slice(-10).map(m => 
      `[${m.action}] ${m.thinking || JSON.stringify(m.payload)}`
    ).join('\n');
    
    budget.summarizationCount++;
    budget.usedTokens = Math.floor(budget.usedTokens * 0.5); // Compress to 50%
    
    logInfo(`[MessageBus] Summarized context for agent ${agentId}: ${budget.summarizationCount} time(s)`);
    
    return summary;
  }
  
  /**
   * Handle debate message with circuit breaker
   * @zh 处理辩论消息（带熔断器）
   */
  private async handleDebateMessage(message: StrictMessage): Promise<ValidationResult> {
    // Find or create debate session
    const debateId = message.payload?.debateId as string || message.receiverAgentId || 'default';
    let session = this.debateSessions.get(debateId);
    
    if (!session) {
      session = {
        id: debateId,
        participants: [message.senderAgentId],
        turn: 0,
        maxTurns: this.config.maxDebateTurns,
        messages: [],
        state: 'active',
      };
      this.debateSessions.set(debateId, session);
      
      // Initialize circuit breaker
      this.debateBreakers.set(debateId, {
        debateId,
        participants: session.participants,
        maxTurns: this.config.maxDebateTurns,
        currentTurn: 0,
        state: 'closed',
        consecutiveFailures: 0,
        failureThreshold: this.config.circuitBreakerThreshold,
      });
    }
    
    // Check circuit breaker
    const breaker = this.debateBreakers.get(debateId)!;
    if (breaker.state === 'open') {
      logWarn(`[MessageBus] Circuit breaker OPEN for debate ${debateId}`);
      return { valid: false, errors: ['Circuit breaker open - debate halted'] };
    }
    
    // Add message to session
    session.messages.push(message);
    session.turn++;
    
    // Update circuit breaker
    breaker.currentTurn = session.turn;
    
    // Check if max turns reached
    if (session.turn >= session.maxTurns) {
      return await this.forceDebateResolution(debateId);
    }
    
    // Check for consensus (simple heuristic)
    const lastFew = session.messages.slice(-3);
    const actions = lastFew.map(m => m.action);
    if (actions.every(a => a === 'COMPLETE') || actions.every(a => a === 'RESPOND')) {
      return await this.forceDebateResolution(debateId);
    }
    
    return { valid: true };
  }
  
  /**
   * Force debate resolution (circuit breaker trigger)
   * @zh 强制辩论裁决（熔断器触发）
   */
  private async forceDebateResolution(debateId: string): Promise<ValidationResult> {
    const session = this.debateSessions.get(debateId);
    const breaker = this.debateBreakers.get(debateId);
    
    if (!session || !breaker) {
      return { valid: false, errors: ['Debate session not found'] };
    }
    
    // Mark circuit breaker as open
    breaker.state = 'open';
    breaker.triggerTimestamp = Date.now();
    
    // Generate forced verdict
    const messages = session.messages.map(m => m.thinking || m.action).join(' | ');
    breaker.forcedVerdict = `Circuit breaker triggered after ${session.turn} turns. Last messages: ${messages.substring(0, 200)}`;
    
    session.state = 'completed';
    session.verdict = breaker.forcedVerdict;
    
    logWarn(`[MessageBus] Circuit breaker TRIGGERED for debate ${debateId}: ${breaker.forcedVerdict}`);
    
    // Notify all participants
    for (const participantId of session.participants) {
      await this.send({
        senderAgentId: 'SYSTEM',
        receiverAgentId: participantId,
        action: 'JUDGE',
        payload: { verdict: breaker.forcedVerdict, debateId },
        messageType: 'control',
        qualityMetrics: { confidence: 1.0, validated: true },
      });
    }
    
    return { valid: true, warnings: ['Circuit breaker triggered - debate resolved'] };
  }
  
  /**
   * Route message to subscribers
   * @zh 路由消息到订阅者
   */
  private async routeMessage(message: StrictMessage): Promise<void> {
    const receiverId = message.receiverAgentId || 'broadcast';
    const callbacks = this.subscribers.get(receiverId);
    
    if (callbacks) {
      for (const callback of callbacks) {
        try {
          await callback(message);
        } catch (e) {
          logError(`[MessageBus] Subscriber error: ${e}`);
        }
      }
    }
    
    // Also notify 'broadcast' subscribers
    if (receiverId !== 'broadcast') {
      const broadcastCallbacks = this.subscribers.get('broadcast');
      if (broadcastCallbacks) {
        for (const callback of broadcastCallbacks) {
          try {
            await callback(message);
          } catch (e) {
            logError(`[MessageBus] Broadcast subscriber error: ${e}`);
          }
        }
      }
    }
  }
  
  /**
   * Subscribe to messages
   * @zh 订阅消息
   */
  subscribe(agentId: string, callback: (msg: StrictMessage) => void | Promise<void>): () => void {
    if (!this.subscribers.has(agentId)) {
      this.subscribers.set(agentId, new Set());
    }
    this.subscribers.get(agentId)!.add(callback);
    
    return () => {
      this.subscribers.get(agentId)?.delete(callback);
    };
  }
  
  /**
   * Get next executable node from DAG
   * @zh 从DAG获取下一个可执行节点
   */
  getNextExecutableNode(): InteractionNode | null {
    if (!this.graph) return null;
    
    for (const node of this.graph.nodes) {
      const state = this.nodeStates.get(node.id);
      
      if (state !== 'idle' && state !== 'completed') continue;
      
      // Check if all dependencies are completed
      const deps = node.dependencies || [];
      const allDepsCompleted = deps.every(depId => 
        this.nodeStates.get(depId) === 'completed'
      );
      
      if (allDepsCompleted) {
        this.nodeStates.set(node.id, 'running');
        return node;
      }
    }
    
    return null;
  }
  
  /**
   * Mark node as completed
   * @zh 标记节点完成
   */
  markNodeCompleted(nodeId: string): void {
    this.nodeStates.set(nodeId, 'completed');
    
    if (this.graph) {
      this.graph.executionState.completedNodes.push(nodeId);
    }
  }
  
  /**
   * Mark node as failed
   * @zh 标记节点失败
   */
  markNodeFailed(nodeId: string, error?: string): void {
    this.nodeStates.set(nodeId, 'failed');
    
    if (this.graph) {
      this.graph.executionState.failedNodes.push(nodeId);
    }
    
    logError(`[MessageBus] Node ${nodeId} failed: ${error || 'Unknown error'}`);
  }
  
  /**
   * Get execution status
   * @zh 获取执行状态
   */
  getExecutionStatus(): { completed: number; running: number; failed: number; total: number } {
    const completed = Array.from(this.nodeStates.values()).filter(s => s === 'completed').length;
    const running = Array.from(this.nodeStates.values()).filter(s => s === 'running').length;
    const failed = Array.from(this.nodeStates.values()).filter(s => s === 'failed').length;
    
    return {
      completed,
      running,
      failed,
      total: this.nodeStates.size,
    };
  }
  
  /**
   * Get message history
   * @zh 获取消息历史
   */
  getMessageHistory(agentId?: string): StrictMessage[] {
    if (agentId) {
      return this.messageHistory.get(agentId) || [];
    }
    
    // Return all messages
    const all: StrictMessage[] = [];
    for (const msgs of this.messageHistory.values()) {
      all.push(...msgs);
    }
    return all.sort((a, b) => a.timestamp - b.timestamp);
  }
  
  /**
   * Get token budget status
   * @zh 获取令牌预算状态
   */
  getTokenBudgetStatus(agentId: string): TokenBudget | undefined {
    return this.tokenBudgets.get(agentId);
  }
  
  /**
   * Reset the bus
   * @zh 重置总线
   */
  reset(): void {
    this.messageQueue = [];
    this.messageHistory.clear();
    this.debateBreakers.clear();
    this.tokenBudgets.clear();
    this.debateSessions.clear();
    this.nodeStates.clear();
    this.graph = null;
    
    logInfo('[MessageBus] Reset complete');
  }
}

/**
 * Create MessageBus instance
 * @zh 创建MessageBus实例
 */
export function createMessageBus(config?: Partial<MessageBusConfig>): MessageBus {
  return new MessageBus(config);
}
