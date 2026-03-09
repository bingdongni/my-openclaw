/**
 * @file index.ts
 * @description Communication module exports
 * @zh 通信模块导出
 */

export { 
  MessageBus, 
  SharedMemory, 
  createMessageBus, 
  createSharedMemory 
} from './MessageBus.js';

export type {
  EventPayload,
  AgentMessagePayload,
  ToolExecutionPayload,
  TaskAssignmentPayload,
  StateChangePayload,
  SystemEventPayload,
  EventHandler,
  SubscriptionHandle,
  MemoryEntry,
} from './MessageBus.js';

// ============================================================================
// Context Lifecycle Engine (Pluggable)
// ============================================================================

// Core Plugin Interface
export {
  IContextPlugin,
  DEFAULT_HOOK_OPTIONS,
} from './IContextPlugin.js';

export type {
  ContextState,
  ContextPhase,
  ContextError,
  SubagentBlueprint,
  SubagentResult,
  SubagentMemoryLevel,
  HookOptions,
  PluginMetadata,
  PluginSchema,
} from './IContextPlugin.js';

// Lifecycle Context Manager
export {
  LifecycleContextManager,
  createLifecycleContextManager,
} from './LifecycleContextManager.js';

export type {
  LifecycleContextManagerConfig,
  ManagerStatistics,
  PersistenceAdapter,
} from './LifecycleContextManager.js';

// Built-in Plugins
export {
  TokenWindowPlugin,
  SubagentIsolationPlugin,
} from './plugins/index.js';

export type {
  TokenWindowPluginConfig,
  SubagentIsolationPluginConfig,
} from './plugins/index.js';
