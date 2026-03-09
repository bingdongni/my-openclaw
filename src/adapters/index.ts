/**
 * @file index.ts
 * @description Central export point for OpenClaw Adapters
 * @zh OpenClaw 适配器的中央导出点
 */

// Gateway Adapter
export {
  OpenClawGatewayAdapter,
  createOpenClawGatewayAdapter,
  formatSwarmEventForChat,
} from './OpenClawGatewayAdapter.js';

export type {
  OpenClawGatewayAdapterConfig,
  SwarmStreamEvent,
  SwarmStreamEventType,
  AdapterState,
} from './OpenClawGatewayAdapter.js';
