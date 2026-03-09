/**
 * @file MCPGateway.ts
 * @description MCP (Model Context Protocol) Gateway - Bridge to external MCP servers
 * @zh MCP (模型上下文协议) 网关 - 桥接外部 MCP 服务器
 * 
 * ============================================================================
 * ARCHITECTURE: MCP Gateway
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                        MCPGateway                                     │
 * │                                                                      │
 * │  ┌───────────────┐    ┌───────────────┐    ┌───────────────┐     │
 * │  │   stdio       │    │     SSE       │    │    HTTP       │     │
 * │  │  Transport   │    │   Transport   │    │   Transport   │     │
 * │  └───────────────┘    └───────────────┘    └───────────────┘     │
 * │           │                   │                   │              │
 * │           └───────────────────┼───────────────────┘              │
 * │                               ▼                                    │
 * │                  ┌───────────────────────┐                       │
 * │                  │   MCP Protocol Layer  │                       │
│  │                  │   - tools/list         │                       │
 │                  │   - tools/call         │                       │
 │                  │   - resources/list    │                       │
│  │                  └───────────────────────┘                       │
 │                               │                                      │
 │                               ▼                                      │
│  │  ┌─────────────────────────────────────────────────────────┐    │
│  │  │              ToolRegistry Integration                     │    │
│  │  │  auto-register discovered tools                          │    │
│  │  └─────────────────────────────────────────────────────────┘    │
│  │                                                                      │
└─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const gateway = new MCPGateway(toolRegistry);
 * 
 * // Connect to stdio MCP server
 * await gateway.connect({
 *   type: 'stdio',
 *   command: 'npx',
 *   args: ['-y', '@modelcontextprotocol/server-filesystem', '/path/to/files'],
 * });
 * 
 * // Connect to SSE MCP server
 * await gateway.connect({
 *   type: 'sse',
 *   url: 'http://localhost:3000/mcp',
 * });
 * 
 * // Tools are now auto-registered in ToolRegistry
 * const tools = registry.getAllToolDefinitions();
 * console.log(`Loaded ${tools.length} tools from MCP`);
 * ```
 */

import { randomUUID } from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type { ToolDefinition, ToolContext, ToolResult } from '../../core/types.js';
import type { ToolHandler } from '../../core/interfaces/IToolRegistry.js';
import { ToolRegistry } from './ToolRegistry.js';

// ============================================================================
// MCP Types
// ============================================================================

/**
 * MCP Server transport type
 * @zh MCP 服务器传输类型
 */
export type MCPTransportType = 'stdio' | 'sse' | 'http';

/**
 * MCP Server connection configuration
 * @zh MCP 服务器连接配置
 */
export interface MCPConnectionConfig {
  /** Unique server name */
  name: string;
  /** Transport type */
  transport: MCPTransportType;
  /** For stdio: command to run */
  command?: string;
  /** For stdio: command arguments */
  args?: string[];
  /** For stdio: working directory */
  cwd?: string;
  /** For stdio: environment variables */
  env?: Record<string, string>;
  /** For SSE/HTTP: server URL */
  url?: string;
  /** For SSE/HTTP: auth token */
  authToken?: string;
  /** Connection timeout in ms */
  connectionTimeout?: number;
  /** Custom headers for HTTP */
  headers?: Record<string, string>;
}

/**
 * MCP protocol message
 * @zh MCP 协议消息
 */
export interface MCPMessage {
  jsonrpc: '2.0';
  id?: string | number;
  method: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

/**
 * MCP tool from server
 * @zh MCP 服务器的工具
 */
export interface MCPTool {
  name: string;
  description?: string;
  inputSchema: {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

/**
 * MCP tools/list response
 * @zh MCP tools/list 响应
 */
export interface MCPListToolsResponse {
  tools: MCPTool[];
}

/**
 * MCP tools/call request
 * @zh MCP tools/call 请求
 */
export interface MCPCallToolRequest {
  name: string;
  arguments?: Record<string, unknown>;
}

/**
 * MCP tools/call response
 * @zh MCP tools/call 响应
 */
export interface MCPCallToolResponse {
  content: Array<{
    type: 'text' | 'image' | 'resource';
    text?: string;
    data?: string;
    mimeType?: string;
  }>;
  isError?: boolean;
}

// ============================================================================
// MCP Gateway Class
// ============================================================================

/**
 * MCP Gateway - Bridge to Model Context Protocol servers
 * @zh MCP 网关 - 桥接到模型上下文协议服务器
 */
export class MCPGateway {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly toolRegistry: ToolRegistry;
  private connections: Map<string, MCPConnection> = new Map();

  // ===========================================================================
  // Constructor
  // ===========================================================================

  constructor(toolRegistry: ToolRegistry) {
    this.toolRegistry = toolRegistry;
    logInfo(`[MCPGateway] Initialized with ToolRegistry: ${toolRegistry.id}`);
  }

  // ===========================================================================
  // Connection Management
  // ===========================================================================

  /**
   * Connect to an MCP server
   * @zh 连接到 MCP 服务器
   */
  async connect(config: MCPConnectionConfig): Promise<void> {
    logInfo(`[MCPGateway] Connecting to MCP server: ${config.name} (${config.transport})`);

    // Check if already connected
    if (this.connections.has(config.name)) {
      logWarn(`[MCPGateway] Server '${config.name}' already connected, disconnecting first`);
      await this.disconnect(config.name);
    }

    // Create connection based on transport type
    let connection: MCPConnection;

    switch (config.transport) {
      case 'stdio':
        connection = new StdioMCPConnection(config, this.toolRegistry);
        break;
      case 'sse':
        connection = new SSEMCPConnection(config, this.toolRegistry);
        break;
      case 'http':
        connection = new HTTPMCPConnection(config, this.toolRegistry);
        break;
      default:
        throw new Error(`Unsupported MCP transport type: ${config.transport}`);
    }

    try {
      await connection.connect();
      this.connections.set(config.name, connection);
      logInfo(`[MCPGateway] Connected to MCP server: ${config.name}`);
    } catch (error) {
      logError(`[MCPGateway] Failed to connect to '${config.name}': ${error}`);
      throw error;
    }
  }

  /**
   * Disconnect from an MCP server
   * @zh 断开 MCP 服务器连接
   */
  async disconnect(serverName: string): Promise<void> {
    const connection = this.connections.get(serverName);
    if (!connection) {
      logWarn(`[MCPGateway] Server not connected: ${serverName}`);
      return;
    }

    try {
      await connection.disconnect();
      this.connections.delete(serverName);
      logInfo(`[MCPGateway] Disconnected from MCP server: ${serverName}`);
    } catch (error) {
      logError(`[MCPGateway] Error disconnecting from '${serverName}': ${error}`);
      throw error;
    }
  }

  /**
   * Get list of connected server names
   * @zh 获取已连接的服务器名称列表
   */
  getConnectedServers(): string[] {
    return Array.from(this.connections.keys());
  }

  /**
   * Check if a server is connected
   * @zh 检查服务器是否已连接
   */
  isConnected(serverName: string): boolean {
    return this.connections.has(serverName);
  }

  /**
   * Reconnect to a server
   * @zh 重新连接服务器
   */
  async reconnect(serverName: string): Promise<void> {
    const connection = this.connections.get(serverName);
    if (!connection) {
      throw new Error(`Server not connected: ${serverName}`);
    }

    await connection.disconnect();
    await connection.connect();
    logInfo(`[MCPGateway] Reconnected to MCP server: ${serverName}`);
  }

  // ===========================================================================
  // Tool Execution
  // ===========================================================================

  /**
   * Execute a tool from a specific MCP server
   * @zh 执行来自特定 MCP 服务器的工具
   */
  async executeTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult> {
    const connection = this.connections.get(serverName);
    if (!connection) {
      return {
        toolCallId: randomUUID(),
        success: false,
        content: '',
        error: `MCP server not connected: ${serverName}`,
        duration: 0,
      };
    }

    return connection.callTool(toolName, args, context);
  }

  /**
   * List tools from a specific MCP server
   * @zh 列出特定 MCP 服务器的工具
   */
  async listTools(serverName: string): Promise<ToolDefinition[]> {
    const connection = this.connections.get(serverName);
    if (!connection) {
      throw new Error(`MCP server not connected: ${serverName}`);
    }

    return connection.listTools();
  }

  // ===========================================================================
  // Lifecycle
  // ===========================================================================

  /**
   * Disconnect all servers
   * @zh 断开所有服务器连接
   */
  async shutdown(): Promise<void> {
    const disconnectPromises = Array.from(this.connections.keys()).map(name => 
      this.disconnect(name).catch(err => 
        logError(`[MCPGateway] Error disconnecting '${name}': ${err}`)
      )
    );

    await Promise.all(disconnectPromises);
    logInfo(`[MCPGateway] Shutdown complete`);
  }
}

// ============================================================================
// MCP Connection Base Class
// ============================================================================

/**
 * Base class for MCP connections
 * @zh MCP 连接基类
 */
abstract class MCPConnection {
  protected readonly config: MCPConnectionConfig;
  protected readonly toolRegistry: ToolRegistry;
  protected connected: boolean = false;
  protected requestId: number = 0;

  constructor(config: MCPConnectionConfig, toolRegistry: ToolRegistry) {
    this.config = config;
    this.toolRegistry = toolRegistry;
  }

  abstract connect(): Promise<void>;
  abstract disconnect(): Promise<void>;
  abstract listTools(): Promise<ToolDefinition[]>;
  abstract callTool(
    name: string,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult>;

  /**
   * Generate next request ID
   * @zh 生成下一个请求 ID
   */
  protected nextId(): string {
    return `${this.config.name}-${++this.requestId}`;
  }

  /**
   * Send MCP request
   * @zh 发送 MCP 请求
   */
  protected async sendRequest<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    const message: MCPMessage = {
      jsonrpc: '2.0',
      id: this.nextId(),
      method,
      params,
    };

    const response = await this.doSend(message);
    
    if (response.error) {
      throw new Error(`MCP error ${response.error.code}: ${response.error.message}`);
    }

    return response.result as T;
  }

  /**
   * Override to implement actual sending
   * @zh 重写以实现实际发送
   */
  protected abstract doSend(message: MCPMessage): Promise<MCPMessage>;

  /**
   * Convert MCP tool to our format
   * @zh 将 MCP 工具转换为我们的格式
   */
  protected convertTool(mcpTool: MCPTool): ToolDefinition {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    if (mcpTool.inputSchema.properties) {
      for (const [key, value] of Object.entries(mcpTool.inputSchema.properties)) {
        properties[key] = {
          type: (value as { type?: string }).type ?? 'string',
          ...(value as object),
        };
        if (mcpTool.inputSchema.required?.includes(key)) {
          required.push(key);
        }
      }
    }

    return {
      name: `mcp:${this.config.name}:${mcpTool.name}`,
      description: mcpTool.description ?? `MCP tool: ${mcpTool.name}`,
      parameters: {
        type: 'object',
        properties,
        required,
      },
      metadata: {
        mcpServer: this.config.name,
        originalName: mcpTool.name,
      },
    };
  }
}

// ============================================================================
// Stdio MCP Connection
// ============================================================================

/**
 * stdio-based MCP connection
 * @zh 基于 stdio 的 MCP 连接
 */
class StdioMCPConnection extends MCPConnection {
  private process?: ChildProcess;
  private messageBuffer: string = '';
  private pendingRequests: Map<string, {
    resolve: (msg: MCPMessage) => void;
    reject: (err: Error) => void;
  }> = new Map();

  async connect(): Promise<void> {
    if (!this.config.command) {
      throw new Error('stdio transport requires command');
    }

    logDebug(`[MCPGateway:stdio] Spawning: ${this.config.command} ${this.config.args?.join(' ')}`);

    return new Promise((resolve, reject) => {
      this.process = spawn(this.config.command!, this.config.args ?? [], {
        cwd: this.config.cwd,
        env: { ...process.env, ...this.config.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.process.stdout?.on('data', (data: Buffer) => {
        this.handleStdout(data.toString());
      });

      this.process.stderr?.on('data', (data: Buffer) => {
        logDebug(`[MCPGateway:stdio:${this.config.name}] stderr: ${data.toString()}`);
      });

      this.process.on('error', (error) => {
        logError(`[MCPGateway:stdio:${this.config.name}] Process error: ${error}`);
        reject(error);
      });

      this.process.on('close', (code) => {
        logInfo(`[MCPGateway:stdio:${this.config.name}] Process exited with code: ${code}`);
        this.connected = false;
      });

      // Wait a bit for initialization, then resolve
      setTimeout(async () => {
        this.connected = true;
        await this.discoverAndRegisterTools();
        resolve();
      }, 1000);
    });
  }

  async disconnect(): Promise<void> {
    if (this.process) {
      this.process.kill();
      this.process = undefined;
    }
    this.connected = false;
  }

  async listTools(): Promise<ToolDefinition[]> {
    const response = await this.sendRequest<MCPListToolsResponse>('tools/list');
    return response.tools.map(t => this.convertTool(t));
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult> {
    const startTime = Date.now();

    try {
      const response = await this.sendRequest<MCPCallToolResponse>('tools/call', {
        name,
        arguments: args,
      });

      const content = response.content
        .map(c => c.type === 'text' ? c.text : JSON.stringify(c))
        .join('\n');

      return {
        toolCallId: randomUUID(),
        success: !response.isError,
        content,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        toolCallId: randomUUID(),
        success: false,
        content: '',
        error: error instanceof Error ? error.message : String(error),
        duration: Date.now() - startTime,
      };
    }
  }

  protected async doSend(message: MCPMessage): Promise<MCPMessage> {
    return new Promise((resolve, reject) => {
      const id = message.id as string;
      this.pendingRequests.set(id, { resolve, reject });

      this.process?.stdin?.write(JSON.stringify(message) + '\n');

      // Timeout
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Request timeout'));
        }
      }, this.config.connectionTimeout ?? 30000);
    });
  }

  private handleStdout(data: string): void {
    this.messageBuffer += data;
    const lines = this.messageBuffer.split('\n');
    this.messageBuffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;

      try {
        const message: MCPMessage = JSON.parse(line);
        const pending = this.pendingRequests.get(message.id as string);
        if (pending) {
          this.pendingRequests.delete(message.id as string);
          pending.resolve(message);
        }
      } catch {
        logWarn(`[MCPGateway:stdio:${this.config.name}] Failed to parse message: ${line}`);
      }
    }
  }

  private async discoverAndRegisterTools(): Promise<void> {
    try {
      const tools = await this.listTools();
      
      for (const tool of tools) {
        const handler: ToolHandler = async (args, ctx) => {
          return this.callTool(
            tool.metadata?.originalName as string ?? tool.name,
            args,
            ctx
          );
        };

        await this.toolRegistry.registerTool(tool, handler, {
          source: 'mcp',
          metadata: { mcpServer: this.config.name },
        });
      }

      logInfo(`[MCPGateway:stdio:${this.config.name}] Registered ${tools.length} tools`);
    } catch (error) {
      logError(`[MCPGateway:stdio:${this.config.name}] Failed to discover tools: ${error}`);
    }
  }
}

// ============================================================================
// SSE MCP Connection
// ============================================================================

/**
 * SSE-based MCP connection
 * @zh 基于 SSE 的 MCP 连接
 */
class SSEMCPConnection extends MCPConnection {
  private baseUrl: string = '';
  private eventSource?: EventSource;

  async connect(): Promise<void> {
    if (!this.config.url) {
      throw new Error('sse transport requires url');
    }

    this.baseUrl = this.config.url.replace('/mcp', '').replace(/\/$/, '');

    // Initialize by listing tools
    await this.discoverAndRegisterTools();
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = undefined;
    }
    this.connected = false;
  }

  async listTools(): Promise<ToolDefinition[]> {
    const response = await this.sendRequest<MCPListToolsResponse>('tools/list');
    return response.tools.map(t => this.convertTool(t));
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    context: ToolContext
  ): Promise<ToolResult> {
    const startTime = Date.now();

    try {
      const response = await this.sendRequest<MCPCallToolResponse>('tools/call', {
        name,
        arguments: args,
      });

      const content = response.content
        .map(c => c.type === 'text' ? c.text : JSON.stringify(c))
        .join('\n');

      return {
        toolCallId: randomUUID(),
        success: !response.isError,
        content,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        toolCallId: randomUUID(),
        success: false,
        content: '',
        error: error instanceof Error ? error.message : String(error),
        duration: Date.now() - startTime,
      };
    }
  }

  protected async doSend(message: MCPMessage): Promise<MCPMessage> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.config.headers,
    };

    if (this.config.authToken) {
      headers['Authorization'] = `Bearer ${this.config.authToken}`;
    }

    const response = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    return response.json();
  }

  private async discoverAndRegisterTools(): Promise<void> {
    try {
      const tools = await this.listTools();
      
      for (const tool of tools) {
        const handler: ToolHandler = async (args, ctx) => {
          return this.callTool(
            tool.metadata?.originalName as string ?? tool.name,
            args,
            ctx
          );
        };

        await this.toolRegistry.registerTool(tool, handler, {
          source: 'mcp',
          metadata: { mcpServer: this.config.name },
        });
      }

      logInfo(`[MCPGateway:sse:${this.config.name}] Registered ${tools.length} tools`);
    } catch (error) {
      logError(`[MCPGateway:sse:${this.config.name}] Failed to discover tools: ${error}`);
    }
  }
}

// ============================================================================
// HTTP MCP Connection
// ============================================================================

/**
 * HTTP-based MCP connection
 * @zh 基于 HTTP 的 MCP 连接
 */
class HTTPMCPConnection extends SSEMCPConnection {
  // HTTP is similar to SSE, just uses polling instead of events
  // Inherits from SSE for simplicity
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create MCP Gateway
 * @zh 创建 MCP 网关
 */
export function createMCPGateway(toolRegistry: ToolRegistry): MCPGateway {
  return new MCPGateway(toolRegistry);
}

// ============================================================================
// Export
// ============================================================================

export {
  MCPGateway,
  createMCPGateway,
};
export type {
  MCPTransportType,
  MCPConnectionConfig,
  MCPMessage,
  MCPTool,
  MCPListToolsResponse,
  MCPCallToolRequest,
  MCPCallToolResponse,
};
