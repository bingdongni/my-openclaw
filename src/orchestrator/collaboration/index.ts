/**
 * @file index.ts
 * @description Collaboration module exports
 * @zh 协作模块导出
 */

export { 
  DebateEngine, 
  createDebateEngine 
} from './DebateEngine.js';

export type {
  DebateConfig,
  DebateTurn,
  DebateResult,
} from './DebateEngine.js';
