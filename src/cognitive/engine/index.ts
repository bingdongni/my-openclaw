/**
 * @file index.ts
 * @description Central export point for cognitive engine components
 * @zh 认知引擎组件的中央导出点
 */

export { ReActAgent, createReActAgent } from './ReActAgent.js';
export type { ReActAgentConfig, ReActStepResult } from './ReActAgent.js';

export { TreeOfThoughtsAgent, createTreeOfThoughtsAgent } from './TreeOfThoughtsAgent.js';
export type {
  TreeOfThoughtsConfig,
  ThoughtNode,
  RLTrajectory,
  RLTrajectoryStep,
  RLTrajectoryPath,
  RLTrajectoryNode,
  SearchStatistics,
} from './TreeOfThoughtsAgent.js';

export { MCTSAgent, createMCTSAgent, ucb1, puct, ucbWithVirtualLoss } from './MCTSEngine.js';
export type {
  MCTSConfig,
  MCTSStatistics,
  MCTSNode,
  MCTSAction,
  TreeVisualizationNode,
} from './MCTSEngine.js';

export { GraphOfThoughtsAgent, createGraphOfThoughtsAgent, detectCycle, calculateGraphScores } from './GraphOfThoughtsEngine.js';
export type {
  GraphOfThoughtsConfig,
  GoTStatistics,
  GoTNode,
  GoTEdge,
  GoTGraph,
  GoTVisualization,
} from './GraphOfThoughtsEngine.js';

export { CognitiveEngineManager, createCognitiveEngineManager } from './CognitiveEngineManager.js';
export type {
  CognitiveEngineManagerConfig,
  CognitiveEngineType,
  TaskComplexity,
  TaskDomain,
  TaskAnalysis,
  EngineSelectionOptions,
  EngineInfo,
  CognitiveExecutionResult,
} from './CognitiveEngineManager.js';

// Re-export interfaces
export type {
  IAgent,
  IAgentFactory,
  AgentCapabilities,
  AgentExecutionContext,
  AgentState,
  ReasoningTraceEntry,
  AgentExecutionOptions,
  AgentStreamChunk,
  AgentValidationResult,
  AgentMode,
  AgentConfigBuilder,
} from '../../core/interfaces/IAgent.js';
