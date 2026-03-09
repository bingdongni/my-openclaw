/**
 * @file types.ts
 * @description Swarm Orchestrator Type Definitions
 * @zh 群体编排器类型定义
 */

import { z } from 'zod';

// ============================================================================
// Team Blueprint Types
// ============================================================================

/**
 * Agent role in the swarm
 * @zh 群体中的智能体角色
 */
export const AgentRoleSchema = z.enum([
  'coordinator',
  'planner',
  'executor',
  'reviewer',
  'critic',
  'researcher',
  'generator',
  'synthesizer',
  'validator',
  'observer',
]);

export type AgentRole = z.infer<typeof AgentRoleSchema>;

/**
 * Communication topology type
 * @zh 通信拓扑类型
 */
export const TopologyTypeSchema = z.enum([
  'hierarchical',    // 层级结构
  'mesh',           // 网状结构
  'star',           // 星型结构
  'ring',           // 环形结构
  'tree',           // 树形结构
  'adversarial',    // 对抗结构
]);

export type TopologyType = z.infer<typeof TopologyTypeSchema>;

/**
 * Agent definition in blueprint
 * @zh 蓝图中的智能体定义
 */
export const BlueprintAgentSchema = z.object({
  id: z.string(),
  role: AgentRoleSchema,
  name: z.string(),
  systemPrompt: z.string(),
  tools: z.array(z.string()),
  capabilities: z.array(z.string()).optional(),
  weight: z.number().min(0).max(1).default(1.0),
  supervisor: z.string().optional(),
  peers: z.array(z.string()).optional(),
  adversaries: z.array(z.string()).optional(),
});

export type BlueprintAgent = z.infer<typeof BlueprintAgentSchema>;

/**
 * Complete team blueprint
 * @zh 完整团队蓝图
 */
export const TeamBlueprintSchema = z.object({
  version: z.string(),
  taskId: z.string(),
  taskDescription: z.string(),
  estimatedComplexity: z.number().min(1).max(10),
  agentCount: z.number().min(1).max(64),
  agents: z.array(BlueprintAgentSchema),
  topology: TopologyTypeSchema,
  topologyConfig: z.record(z.unknown()).optional(),
  phases: z.array(z.string()),
  estimatedDuration: z.number().optional(),
  tokenBudget: z.number().optional(),
});

export type TeamBlueprint = z.infer<typeof TeamBlueprintSchema>;

// ============================================================================
// Phase Types
// ============================================================================

/**
 * Task lifecycle phases
 * @zh 任务生命周期阶段
 */
export const PhaseTypeSchema = z.enum([
  'PLANNING',
  'EXECUTING',
  'REVIEWING',
  'DEBATING',
  'CONSOLIDATING',
  'COMPLETED',
]);

export type PhaseType = z.infer<typeof PhaseTypeSchema>;

/**
 * Phase transition rule
 * @zh 阶段转换规则
 */
export const PhaseTransitionSchema = z.object({
  from: PhaseTypeSchema,
  to: PhaseTypeSchema,
  condition: z.enum(['always', 'success', 'failure', 'manual', 'timeout']),
  triggerAgent: z.string().optional(),
});

export type PhaseTransition = z.infer<typeof PhaseTransitionSchema>;

/**
 * Role mapping for phase
 * @zh 阶段的角色映射
 */
export const PhaseRoleMappingSchema = z.record(z.record(z.object({
  newRole: AgentRoleSchema,
  newSystemPrompt: z.string(),
  newTools: z.array(z.string()).optional(),
})));

export type PhaseRoleMapping = z.infer<typeof PhaseRoleMappingSchema>;

// ============================================================================
// Interaction Protocol Types
// ============================================================================

/**
 * Interaction protocol type
 * @zh 交互协议类型
 */
export const ProtocolTypeSchema = z.enum([
  'map_reduce',
  'red_team',
  'consensus_voting',
  'pipeline',
  'parallel',
]);

export type ProtocolType = z.infer<typeof ProtocolTypeSchema>;

/**
 * Map-Reduce task definition
 * @zh Map-Reduce 任务定义
 */
export const MapReduceTaskSchema = z.object({
  taskId: z.string(),
  type: z.literal('map_reduce'),
  inputData: z.array(z.unknown()),
  mapFunction: z.string(),
  reduceFunction: z.string(),
  mapperCount: z.number().min(1).max(64),
  timeout: z.number().optional(),
});

export type MapReduceTask = z.infer<typeof MapReduceTaskSchema>;

/**
 * Red Team configuration
 * @zh 红队配置
 */
export const RedTeamConfigSchema = z.object({
  taskId: z.string(),
  type: z.literal('red_team'),
  generatorId: z.string(),
  criticId: z.string(),
  maxRounds: z.number().min(1).max(10),
  consensusThreshold: z.number().min(0).max(1).default(0.7),
});

export type RedTeamConfig = z.infer<typeof RedTeamConfigSchema>;

/**
 * Consensus voting configuration
 * @zh 共识投票配置
 */
export const ConsensusVotingConfigSchema = z.object({
  taskId: z.string(),
  type: z.literal('consensus_voting'),
  voters: z.array(z.string()),
  weights: z.record(z.number()),
  vetoRights: z.array(z.string()).optional(),
  threshold: z.number().min(0).max(1).default(0.5),
  maxRounds: z.number().min(1).max(5),
});

export type ConsensusVotingConfig = z.infer<typeof ConsensusVotingConfigSchema>;

// ============================================================================
// Swarm Container Types
// ============================================================================

/**
 * Swarm agent instance
 * @zh 群体智能体实例
 */
export const SwarmAgentSchema = z.object({
  id: z.string(),
  blueprint: BlueprintAgentSchema,
  currentPhase: PhaseTypeSchema.optional(),
  state: z.record(z.unknown()),
  messageCount: z.number().default(0),
  tokenUsage: z.number().default(0),
});

export type SwarmAgent = z.infer<typeof SwarmAgentSchema>;

/**
 * Message with TTL
 * @zh 带 TTL 的消息
 */
export const TTLMessageSchema = z.object({
  id: z.string(),
  type: z.string(),
  from: z.string(),
  to: z.string(),
  payload: z.unknown(),
  timestamp: z.number(),
  ttl: z.number(),  // Time to live in ms
  phase: PhaseTypeSchema.optional(),
});

export type TTLMessage = z.infer<typeof TTLMessageSchema>;

/**
 * Global blackboard entry
 * @zh 全局黑板条目
 */
export const BlackboardEntrySchema = z.object({
  key: z.string(),
  value: z.unknown(),
  author: z.string(),
  timestamp: z.number(),
  version: z.number(),
  tags: z.array(z.string()).optional(),
});

export type BlackboardEntry = z.infer<typeof BlackboardEntrySchema>;

/**
 * Swarm container configuration
 * @zh 群体容器配置
 */
export const SwarmContainerConfigSchema = z.object({
  containerId: z.string(),
  maxAgents: z.number().min(1).max(64).default(16),
  maxTokenBudget: z.number().default(100000),
  messageTTL: z.number().min(1000).default(300000),
  enableBlackboard: z.boolean().default(true),
  enableDeadlockPrevention: z.boolean().default(true),
  maxMessageCount: z.number().default(1000),
});

export type SwarmContainerConfig = z.infer<typeof SwarmContainerConfigSchema>;

// ============================================================================
// Execution Result Types
// ============================================================================

/**
 * Swarm execution result
 * @zh 群体执行结果
 */
export const SwarmExecutionResultSchema = z.object({
  success: z.boolean(),
  taskId: z.string(),
  finalAnswer: z.string(),
  phasesCompleted: z.array(PhaseTypeSchema),
  agentCount: z.number(),
  totalTokens: z.number(),
  totalMessages: z.number(),
  duration: z.number(),
  errors: z.array(z.string()).optional(),
});

export type SwarmExecutionResult = z.infer<typeof SwarmExecutionResultSchema>;
