/**
 * @file plugins/index.ts
 * @description Built-in Context Plugins
 * @zh 内置上下文插件
 */

// Token Window Plugin - FIFO Sliding Window
export { TokenWindowPlugin } from './TokenWindowPlugin.js';
export type { TokenWindowPluginConfig } from './TokenWindowPlugin.js';

// Subagent Isolation Plugin
export { SubagentIsolationPlugin } from './SubagentIsolationPlugin.js';
export type { SubagentIsolationPluginConfig } from './SubagentIsolationPlugin.js';
