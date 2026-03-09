/**
 * @file index.ts
 * @description Central export point for tools subsystem
 * @zh 工具子系统的中央导出点
 */

// Registry
export { ToolRegistry, createToolRegistry, ToolArgumentValidator } from './registry/ToolRegistry.js';
export type { ToolRegistryConfig } from './registry/ToolRegistry.js';

// MCP Gateway
export { MCPGateway, createMCPGateway } from './mcp/MCPGateway.js';
export type {
  MCPTransportType,
  MCPConnectionConfig,
  MCPMessage,
  MCPTool,
  MCPListToolsResponse,
  MCPCallToolRequest,
  MCPCallToolResponse,
} from './mcp/MCPGateway.js';

// Built-in Tools
export { WebSearchTool, createWebSearchTool, WEB_SEARCH_TOOL_DEFINITION } from './builtin/WebSearchTool.js';
export { CalculatorTool, createCalculatorTool, CALCULATOR_TOOL_DEFINITION } from './builtin/CalculatorTool.js';

// Re-export interfaces
export type {
  IToolRegistry,
  ToolHandler,
  ToolExecutionMode,
  ToolSource,
  RegisteredTool,
  RetryConfig,
  ToolFilterOptions,
  ToolValidationResult,
  MCPServerConfig,
  OpenAPISource,
  IToolRegistryFactory,
} from '../core/interfaces/IToolRegistry.js';
