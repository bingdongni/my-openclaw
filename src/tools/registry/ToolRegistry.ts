/**
 * @file ToolRegistry.ts
 * @description Universal Tool Registry with MCP Gateway support
 * @zh 通用工具注册中心 - 支持 MCP 网关
 *
 * ============================================================================
 * ARCHITECTURE: Tool Registry System
 * ============================================================================
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                         ToolRegistry                                 │
 * │  ┌─────────────────────────────────────────────────────────────┐   │
 * │  │              In-Memory Tool Map                             │   │
 * │  │  { "tool_name": RegisteredTool, ... }                      │   │
 * │  └─────────────────────────────────────────────────────────────┘   │
 * │                              │                                      │
 * │         ┌────────────────────┼────────────────────┐                │
 * │         ▼                    ▼                    ▼                │
 * │  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐          │
 * │  │   Native    │    │    MCP      │    │  OpenAPI    │          │
 * │  │   Tools    │    │   Gateway   │    │   Gateway   │          │
 * │  └─────────────┘    └─────────────┘    └─────────────┘          │
 * │                                                                      │
 * └─────────────────────────────────────────────────────────────────────┘
 *
 * @example
 * ```typescript
 * const registry = new ToolRegistry({ id: 'main-registry' });
 *
 * // Register native tool
 * await registry.registerTool({
 *   name: 'calculator',
 *   description: 'Perform mathematical calculations',
 *   parameters: { ... }
 * }, async (args, ctx) => ({ success: true, content: eval(args.expr) }));
 *
 * // Get formatted for OpenAI
 * const tools = registry.getFormattedTools('openai');
 *
 * // Execute tool
 * const result = await registry.executeTool('calculator', { expr: '2+2' }, ctx);
 * ```
 */

import { randomUUID } from "node:crypto";
import { logDebug, logError, logInfo, logWarn } from "../../logger.js";
import type {
  ToolDefinition,
  ToolContext,
  ToolResult,
} from "../../core/types.js";
import type {
  IToolRegistry,
  RegisteredTool,
  ToolHandler,
  ToolExecutionMode,
  ToolSource,
  RetryConfig,
  ToolFilterOptions,
  ToolValidationResult,
  MCPServerConfig,
  OpenAPISource,
  ToolRegistryConfig,
} from "../../core/interfaces/IToolRegistry.js";
import {
  MCPGateway,
  type MCPConnectionConfig,
  type MCPTransportType,
} from "../mcp/MCPGateway.js";

// ============================================================================
// Utility: JSON Schema Validator
// ============================================================================

/**
 * Validate arguments against tool schema using Zod-like approach
 * @zh 使用类似 Zod 的方式验证参数
 */
class ToolArgumentValidator {
  /**
   * Validate arguments against tool definition schema
   * @zh 根据工具定义模式验证参数
   */
  static validate(
    args: Record<string, unknown>,
    schema: ToolDefinition['parameters']
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    const { properties, required = [] } = schema;

    // Check required fields
    for (const field of required) {
      if (!(field in args) || args[field] === undefined || args[field] === null) {
        errors.push(`Missing required parameter: ${field}`);
      }
    }

    // Validate provided fields
    for (const [key, value] of Object.entries(args)) {
      if (value === undefined || value === null) continue;

      const prop = properties[key];
      if (!prop) {
        errors.push(`Unknown parameter: ${key}`);
        continue;
      }

      // Type validation
      const actualType = Array.isArray(value) ? 'array' : typeof value;
      const expectedType = prop.type;

      if (actualType !== expectedType && !(expectedType === 'number' && actualType === 'string' && !isNaN(Number(value)))) {
        errors.push(`Invalid type for '${key}': expected ${expectedType}, got ${actualType}`);
      }

      // Nested validation for objects
      if (expectedType === 'object' && typeof value === 'object' && prop.properties) {
        const nestedResult = this.validate(value as Record<string, unknown>, {
          type: 'object',
          properties: prop.properties,
        });
        errors.push(...nestedResult.errors.map(e => `${key}.${e}`));
      }

      // Array validation
      if (expectedType === 'array' && Array.isArray(value) && prop.items) {
        value.forEach((item, i) => {
          const itemType = typeof item;
          if (itemType !== prop.items!.type) {
            errors.push(`Invalid type for '${key}[${i}]': expected ${prop.items!.type}, got ${itemType}`);
          }
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Convert tool definition to OpenAI function calling format
   * @zh 将工具定义转换为 OpenAI function calling 格式
   */
  static toOpenAIFormat(tools: ToolDefinition[]): Array<{
    type: string;
    function: {
      name: string;
      description: string;
      parameters: ToolDefinition['parameters'];
    };
  }> {
    return tools.map(tool => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
  }

  /**
   * Convert tool definition to Anthropic tool format
   * @zh 将工具定义转换为 Anthropic 工具格式
   */
  static toAnthropicFormat(tools: ToolDefinition[]): Array<{
    name: string;
    description: string;
    input_schema: ToolDefinition['parameters'];
  }> {
    return tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters,
    }));
  }
}

// ============================================================================
// Tool Registry Implementation
// ============================================================================

/**
 * Universal Tool Registry
 * @zh 通用工具注册中心
 */
export class ToolRegistry implements IToolRegistry {
  // ===========================================================================
  // Properties
  // ===========================================================================

  readonly id: string;
  readonly toolCount: number = 0;

  // ===========================================================================
  // Private State
  // ===========================================================================

  private tools: Map<string, RegisteredTool> = new Map();
  private mcpServers: Map<string, MCPServerConfig> = new Map();
  private mcpConnections: Map<string, MCPGateway> = new Map();
  private openAPISources: Map<string, OpenAPISource> = new Map();

  private readonly config: Required<ToolRegistryConfig>;
  private initialized: boolean = false;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  constructor(config: ToolRegistryConfig = {}) {
    this.id = config.id ?? `tool-registry-${Date.now()}`;
    this.config = {
      enableCache: config.enableCache ?? false,
      cacheTTL: config.cacheTTL ?? 300000,
      validateOnRegister: config.validateOnRegister ?? true,
      defaultTimeout: config.defaultTimeout ?? 30000,
      defaultRetryConfig: config.defaultRetryConfig ?? {
        maxRetries: 3,
        initialDelay: 1000,
        maxDelay: 10000,
        multiplier: 2,
      },
      mcpServers: config.mcpServers ?? [],
      openAPISources: config.openAPISources ?? [],
    };

    logInfo(`[ToolRegistry] Created: ${this.id}`);
  }

  // ===========================================================================
  // Registration Methods
  // ===========================================================================

  async registerTool(
    definition: ToolDefinition,
    handler: ToolHandler,
    config?: Partial<RegisteredTool>
  ): Promise<void> {
    // Validate definition
    if (this.config.validateOnRegister) {
      const validation = this.validateToolDefinition(definition);
      if (!validation.valid) {
        throw new Error(`Invalid tool definition: ${validation.errors.join(', ')}`);
      }
    }

    // Check for duplicates
    if (this.tools.has(definition.name)) {
      logWarn(`[ToolRegistry] Tool '${definition.name}' already registered, overwriting`);
    }

    const registeredTool: RegisteredTool = {
      definition,
      handler,
      executionMode: config?.executionMode ?? 'async',
      source: config?.source ?? 'native',
      enabled: config?.enabled ?? true,
      timeout: config?.timeout ?? this.config.defaultTimeout,
      retryConfig: config?.retryConfig ?? this.config.defaultRetryConfig,
      metadata: config?.metadata,
    };

    this.tools.set(definition.name, registeredTool);
    this.toolCount = this.tools.size;

    logInfo(
      `[ToolRegistry] Registered tool: ${definition.name} | source: ${registeredTool.source}`
    );
  }

  async registerTools(
    tools: Array<{
      definition: ToolDefinition;
      handler: ToolHandler;
      config?: Partial<RegisteredTool>;
    }>
  ): Promise<void> {
    const promises = tools.map(t => this.registerTool(t.definition, t.handler, t.config));
    await Promise.all(promises);
  }

  async unregisterTool(name: string): Promise<boolean> {
    const deleted = this.tools.delete(name);
    this.toolCount = this.tools.size;

    if (deleted) {
      logInfo(`[ToolRegistry] Unregistered tool: ${name}`);
    }

    return deleted;
  }

  async setToolEnabled(name: string, enabled: boolean): Promise<void> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Tool not found: ${name}`);
    }

    tool.enabled = enabled;
    logDebug(`[ToolRegistry] Tool '${name}' ${enabled ? 'enabled' : 'disabled'}`);
  }

  // ===========================================================================
  // Discovery Methods
  // ===========================================================================

  getToolDefinition(name: string): ToolDefinition | undefined {
    return this.tools.get(name)?.definition;
  }

  getAllToolDefinitions(filter?: ToolFilterOptions): ToolDefinition[] {
    let tools = Array.from(this.tools.values());

    // Apply filters
    if (filter) {
      if (filter.source) {
        tools = tools.filter(t => filter.source!.includes(t.source));
      }
      if (filter.enabled !== undefined) {
        tools = tools.filter(t => t.enabled === filter.enabled);
      }
      if (filter.tags?.length) {
        const toolTags = filter.tags;
        tools = tools.filter(t => 
          t.definition.metadata?.tags && 
          toolTags.some(tag => t.definition.metadata!.tags!.includes(tag))
        );
      }
      if (filter.keyword) {
        const keyword = filter.keyword.toLowerCase();
        tools = tools.filter(t =>
          t.definition.name.toLowerCase().includes(keyword) ||
          t.definition.description.toLowerCase().includes(keyword)
        );
      }
    }

    return tools.map(t => t.definition);
  }

  getToolMetadata(name: string): RegisteredTool | undefined {
    return this.tools.get(name);
  }

  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  searchTools(keyword: string): ToolDefinition[] {
    return this.getAllToolDefinitions({ keyword });
  }

  /**
   * Get formatted tools for specific provider
   * @zh 获取特定提供商的格式化工具
   * 
   * @param format - 'openai' | 'anthropic' | 'all'
   */
  getFormattedTools(format: 'openai' | 'anthropic' | 'all' = 'all'): ToolDefinition[] {
    const enabledTools = this.getAllToolDefinitions({ enabled: true });

    if (format === 'all') {
      return enabledTools;
    }

    // Just return the definitions, formatting happens at provider level
    return enabledTools;
  }

  /**
   * Get tools in OpenAI function calling format
   * @zh 获取 OpenAI function calling 格式的工具
   */
  getOpenAIFormattedTools(): Array<{
    type: string;
    function: {
      name: string;
      description: string;
      parameters: ToolDefinition['parameters'];
    };
  }> {
    return ToolArgumentValidator.toOpenAIFormat(this.getAllToolDefinitions({ enabled: true }));
  }

  /**
   * Get tools in Anthropic tool format
   * @zh 获取 Anthropic 工具格式
   */
  getAnthropicFormattedTools(): Array<{
    name: string;
    description: string;
    input_schema: ToolDefinition['parameters'];
  }> {
    return ToolArgumentValidator.toAnthropicFormat(this.getAllToolDefinitions({ enabled: true }));
  }

  // ===========================================================================
  // Execution Methods
  // ===========================================================================

  async executeTool(
    name: string,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult> {
    const startTime = Date.now();
    const toolCallId = randomUUID();

    // Find tool
    const registeredTool = this.tools.get(name);
    
    if (!registeredTool) {
      return {
        toolCallId,
        success: false,
        content: '',
        error: `Tool not found: ${name}. Available tools: ${this.getAllToolDefinitions().map(t => t.name).join(', ')}`,
        duration: Date.now() - startTime,
      };
    }

    // Check if enabled
    if (!registeredTool.enabled) {
      return {
        toolCallId,
        success: false,
        content: '',
        error: `Tool '${name}' is disabled`,
        duration: Date.now() - startTime,
      };
    }

    // Validate arguments
    const validation = ToolArgumentValidator.validate(args, registeredTool.definition.parameters);
    if (!validation.valid) {
      return {
        toolCallId,
        success: false,
        content: '',
        error: `Argument validation failed: ${validation.errors.join('; ')}`,
        duration: Date.now() - startTime,
      };
    }

    // Execute with retry logic
    let lastError: Error | undefined;
    const maxRetries = registeredTool.retryConfig?.maxRetries ?? 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await this.executeWithTimeout(
          registeredTool.handler(args, context),
          registeredTool.timeout ?? this.config.defaultTimeout
        );

        return {
          toolCallId,
          success: true,
          content: typeof result.content === 'string' ? result.content : JSON.stringify(result.content),
          error: result.error,
          duration: Date.now() - startTime,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        
        // Don't retry if it's a validation error
        if (lastError.message.includes('validation failed')) {
          break;
        }

        // Wait before retry
        if (attempt < maxRetries) {
          const delay = Math.min(
            (registeredTool.retryConfig?.initialDelay ?? 1000) * 
            Math.pow(registeredTool.retryConfig?.multiplier ?? 2, attempt),
            registeredTool.retryConfig?.maxDelay ?? 10000
          );
          logWarn(`[ToolRegistry] Tool '${name}' failed, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries})`);
          await this.sleep(delay);
        }
      }
    }

    // All retries failed - return error as string, never throw
    logError(`[ToolRegistry] Tool '${name}' execution failed: ${lastError?.message}`);

    return {
      toolCallId,
      success: false,
      content: '',
      error: `Tool execution failed: ${lastError?.message ?? 'Unknown error'}`,
      duration: Date.now() - startTime,
    };
  }

  async executeTools(
    requests: Array<{
      name: string;
      args: Record<string, unknown>;
      context: ToolContext;
    }>
  ): Promise<ToolResult[]> {
    const promises = requests.map(req => 
      this.executeTool(req.name, req.args, req.context)
    );
    return Promise.all(promises);
  }

  // ===========================================================================
  // MCP Integration Methods
  // ===========================================================================

  /**
   * Connect to an MCP server and register its tools
   * @zh 连接到 MCP 服务器并注册其工具
   */
  async connectMCPServer(config: MCPServerConfig): Promise<void> {
    logInfo(`[ToolRegistry] Connecting to MCP server: ${config.name}`);

    // Store config
    this.mcpServers.set(config.name, config);

    try {
      // Create MCP Gateway for this connection
      const mcpGateway = new MCPGateway(this);

      // Determine transport type from config
      let transport: MCPTransportType = "http";
      let command: string | undefined;
      let args: string[] | undefined;
      let url: string | undefined;
      let authToken: string | undefined;

      // Check if this is a stdio connection (has command)
      if ("command" in config && config.command) {
        transport = "stdio";
        command = config.command;
        args = (config as { args?: string[] }).args;
      } else if (config.url) {
        // Determine transport type from URL
        if (config.url.includes("/sse")) {
          transport = "sse";
        }
        url = config.url;
        authToken = config.authToken;
      }

      // Create connection config for MCPGateway
      const connectionConfig: MCPConnectionConfig = {
        name: config.name,
        transport,
        command,
        args,
        url,
        authToken,
        connectionTimeout: config.connectionTimeout,
        headers: config.headers,
      };

      // Connect to MCP server
      await mcpGateway.connect(connectionConfig);

      // Store the gateway
      this.mcpConnections.set(config.name, mcpGateway);

      // Get and register tools
      const tools = await mcpGateway.listTools(config.name);
      for (const tool of tools) {
        const handler: ToolHandler = async (args, ctx) => {
          return mcpGateway.executeTool(
            config.name,
            tool.metadata?.originalName as string ?? tool.name.replace(`mcp:${config.name}:`, ""),
            args,
            ctx
          );
        };

        await this.registerTool(tool, handler, {
          source: "mcp",
          metadata: { mcpServer: config.name },
        });
      }

      logInfo(`[ToolRegistry] MCP server '${config.name}' connected with ${tools.length} tools`);
    } catch (error) {
      logError(`[ToolRegistry] Failed to connect to MCP server '${config.name}': ${error}`);
      // Don't throw - allow graceful degradation
      this.mcpServers.delete(config.name);
    }
  }

  /**
   * Disconnect from an MCP server
   * @zh 断开 MCP 服务器连接
   */
  async disconnectMCPServer(serverName: string): Promise<void> {
    const server = this.mcpServers.get(serverName);
    if (!server) {
      throw new Error(`MCP server not found: ${serverName}`);
    }

    // Disconnect via gateway
    const gateway = this.mcpConnections.get(serverName);
    if (gateway) {
      await gateway.shutdown();
      this.mcpConnections.delete(serverName);
    }

    // Remove registered tools from this MCP server
    for (const [toolName, tool] of this.tools.entries()) {
      if (tool.metadata?.mcpServer === serverName) {
        this.tools.delete(toolName);
      }
    }

    this.mcpServers.delete(serverName);
    this.toolCount = this.tools.size;

    logInfo(`[ToolRegistry] Disconnected from MCP server: ${serverName}`);
  }

  /**
   * Get list of connected MCP servers
   * @zh 获取已连接的 MCP 服务器列表
   */
  getConnectedMCPServers(): string[] {
    return Array.from(this.mcpServers.keys());
  }

  /**
   * List tools from a specific MCP server
   * @zh 列出 MCP 服务器的工具
   */
  async listMCP_tools(serverName: string): Promise<ToolDefinition[]> {
    const gateway = this.mcpConnections.get(serverName);
    if (!gateway) {
      // Try to get from config if not connected
      const server = this.mcpServers.get(serverName);
      if (!server) {
        throw new Error(`MCP server not found: ${serverName}`);
      }
      // Auto-connect if not already connected
      await this.connectMCPServer(server);
      return this.listMCP_tools(serverName);
    }

    return gateway.listTools(serverName);
  }

  // ===========================================================================
  // OpenAPI Integration Methods
  // ===========================================================================

  async loadFromOpenAPI(source: OpenAPISource): Promise<number> {
    logInfo(`[ToolRegistry] Loading tools from OpenAPI: ${source.name}`);

    // Store source
    this.openAPISources.set(source.name, source);

    // In a real implementation, we'd:
    // 1. Fetch the OpenAPI spec
    // 2. Parse operations
    // 3. Convert to tool definitions
    // 4. Register handlers

    logInfo(`[ToolRegistry] Loaded 0 tools from OpenAPI: ${source.name}`);
    return 0;
  }

  async refreshOpenAPITools(sourceName: string): Promise<number> {
    const source = this.openAPISources.get(sourceName);
    if (!source) {
      throw new Error(`OpenAPI source not found: ${sourceName}`);
    }

    return this.loadFromOpenAPI(source);
  }

  // ===========================================================================
  // Validation Methods
  // ===========================================================================

  validateToolDefinition(definition: ToolDefinition): ToolValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check required fields
    if (!definition.name || definition.name.trim() === '') {
      errors.push('Tool name is required');
    }

    if (!definition.description || definition.description.trim() === '') {
      warnings.push('Tool description is empty');
    }

    if (!definition.parameters || !definition.parameters.properties) {
      errors.push('Parameters schema is required');
    } else {
      // Validate parameter names don't contain special characters
      for (const paramName of Object.keys(definition.parameters.properties)) {
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(paramName)) {
          errors.push(`Invalid parameter name: ${paramName}`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  async validateAllTools(): Promise<Map<string, ToolValidationResult>> {
    const results = new Map<string, ToolValidationResult>();

    for (const [name, tool] of this.tools) {
      results.set(name, this.validateToolDefinition(tool.definition));
    }

    return results;
  }

  // ===========================================================================
  // Lifecycle Methods
  // ===========================================================================

  async initialize(): Promise<void> {
    if (this.initialized) {
      logWarn(`[ToolRegistry] Already initialized: ${this.id}`);
      return;
    }

    // Connect to configured MCP servers
    for (const mcpConfig of this.config.mcpServers) {
      try {
        await this.connectMCPServer(mcpConfig);
      } catch (error) {
        logError(`[ToolRegistry] Failed to connect MCP server '${mcpConfig.name}': ${error}`);
      }
    }

    // Load from OpenAPI sources
    for (const openapiSource of this.config.openAPISources) {
      try {
        await this.loadFromOpenAPI(openapiSource);
      } catch (error) {
        logError(`[ToolRegistry] Failed to load from OpenAPI '${openapiSource.name}': ${error}`);
      }
    }

    this.initialized = true;
    logInfo(`[ToolRegistry] Initialized: ${this.id} with ${this.toolCount} tools`);
  }

  async shutdown(): Promise<void> {
    // Disconnect all MCP servers
    for (const serverName of this.getConnectedMCPServers()) {
      try {
        await this.disconnectMCPServer(serverName);
      } catch (error) {
        logError(`[ToolRegistry] Error disconnecting MCP server '${serverName}': ${error}`);
      }
    }

    this.initialized = false;
    logInfo(`[ToolRegistry] Shutdown: ${this.id}`);
  }

  async clear(): Promise<void> {
    this.tools.clear();
    this.toolCount = 0;
    logInfo(`[ToolRegistry] Cleared all tools: ${this.id}`);
  }

  // ===========================================================================
  // Private Helpers
  // ===========================================================================

  private async executeWithTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number
  ): Promise<T> {
    let timeoutHandle: NodeJS.Timeout;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`Tool execution timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      clearTimeout(timeoutHandle!);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a new Tool Registry instance
 * @zh 创建新的工具注册中心实例
 */
export function createToolRegistry(config?: ToolRegistryConfig): ToolRegistry {
  return new ToolRegistry(config);
}

// ============================================================================
// Export
// ============================================================================

export {
  ToolRegistry,
  createToolRegistry,
  ToolArgumentValidator,
};
export type {
  ToolRegistryConfig,
};
