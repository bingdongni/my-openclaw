/**
 * @file index.ts
 * @description Swarm Orchestrator module exports
 * @zh 群体编排器模块导出
 */

export {
  SwarmArchitect,
  createSwarmArchitect,
} from './SwarmArchitect.js';

export {
  PhaseManager,
  createPhaseManager,
} from './PhaseManager.js';

export {
  InteractionProtocols,
  createInteractionProtocols,
} from './InteractionProtocols.js';

export type {
  MapReduceResult,
  RedTeamResult,
  ConsensusResult,
} from './InteractionProtocols.js';

export {
  SwarmContainer,
  createSwarmContainer,
} from './SwarmContainer.js';

export type {
  AgentInstance,
  MessageWithTTL,
} from './SwarmContainer.js';

// Re-export types
export type {
  AgentRole,
  TopologyType,
  BlueprintAgent,
  TeamBlueprint,
  PhaseType,
  PhaseTransition,
  PhaseRoleMapping,
  ProtocolType,
  MapReduceTask,
  RedTeamConfig,
  ConsensusVotingConfig,
  SwarmAgent,
  TTLMessage,
  BlackboardEntry,
  SwarmContainerConfig,
  SwarmExecutionResult,
} from './types.js';

// Export schemas
export {
  AgentRoleSchema,
  TopologyTypeSchema,
  BlueprintAgentSchema,
  TeamBlueprintSchema,
  PhaseTypeSchema,
  PhaseTransitionSchema,
  PhaseRoleMappingSchema,
  ProtocolTypeSchema,
  MapReduceTaskSchema,
  RedTeamConfigSchema,
  ConsensusVotingConfigSchema,
  SwarmAgentSchema,
  TTLMessageSchema,
  BlackboardEntrySchema,
  SwarmContainerConfigSchema,
  SwarmExecutionResultSchema,
} from './types.js';
