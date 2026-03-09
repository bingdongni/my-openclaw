/**
 * @file mcp-cli.ts
 * @description MCP Server management CLI commands
 * @zh MCP 服务器管理 CLI 命令
 *
 * ============================================================================
 * MCP CLI Commands
 * ============================================================================
 *
 * Usage:
 *   openclaw mcp list              - List connected MCP servers
 *   openclaw mcp add <name> <url>  - Add and connect to an MCP server
 *   openclaw mcp remove <name>     - Remove and disconnect an MCP server
 *   openclaw mcp tools <name>      - List tools from an MCP server
 *   openclaw mcp connect <name>     - Connect to an MCP server
 *   openclaw mcp disconnect <name>  - Disconnect from an MCP server
 *
 * ============================================================================
 */

import type { Command } from "commander";
import { MCPServerConfig } from "../core/interfaces/IToolRegistry.js";
import { ToolRegistry } from "../tools/registry/ToolRegistry.js";
import { defaultRuntime } from "../runtime.js";
import { theme } from "../terminal/theme.js";
import { runCommandWithRuntime } from "./cli-utils.js";

/**
 * Run MCP command with runtime
 * @zh 使用运行时运行 MCP 命令
 */
function runMCPCommand(action: (registry: ToolRegistry) => Promise<void>) {
  return runCommandWithRuntime(defaultRuntime, async () => {
    const registry = defaultRuntime.toolRegistry;
    if (!registry) {
      console.error(theme.error("Tool registry not initialized"));
      process.exit(1);
    }
    await action(registry);
  });
}

/**
 * List connected MCP servers
 * @zh 列出已连接的 MCP 服务器
 */
async function listMCPServers(registry: ToolRegistry) {
  const servers = registry.getConnectedMCPServers();

  if (servers.length === 0) {
    console.log(theme.muted("No MCP servers connected"));
    return;
  }

  console.log(theme.bold("\nConnected MCP Servers:\n"));
  for (const serverName of servers) {
    console.log(`  ${theme.success("●")} ${serverName}`);
  }
  console.log();
}

/**
 * Add and connect to an MCP server
 * @zh 添加并连接到 MCP 服务器
 */
async function addMCPServer(
  registry: ToolRegistry,
  name: string,
  url: string,
  options: {
    authToken?: string;
    command?: string;
    args?: string[];
  },
) {
  const config: MCPServerConfig = {
    name,
    url,
    authToken: options.authToken,
    command: options.command,
    args: options.args,
  };

  console.log(theme.info(`Connecting to MCP server: ${name}`));
  console.log(theme.muted(`  URL: ${url}`));

  await registry.connectMCPServer(config);

  console.log(theme.success(`\nSuccessfully connected to MCP server: ${name}`));
}

/**
 * Remove and disconnect an MCP server
 * @zh 移除并断开 MCP 服务器连接
 */
async function removeMCPServer(registry: ToolRegistry, name: string) {
  console.log(theme.info(`Disconnecting from MCP server: ${name}`));

  await registry.disconnectMCPServer(name);

  console.log(theme.success(`\nSuccessfully disconnected from MCP server: ${name}`));
}

/**
 * List tools from an MCP server
 * @zh 列出 MCP 服务器的工具
 */
async function listMCPTools(registry: ToolRegistry, serverName: string) {
  const tools = await registry.listMCP_tools(serverName);

  if (tools.length === 0) {
    console.log(theme.muted(`No tools found for MCP server: ${serverName}`));
    return;
  }

  console.log(theme.bold(`\nTools from ${serverName}:\n`));
  for (const tool of tools) {
    console.log(`  ${theme.cyan(tool.name)}`);
    if (tool.description) {
      console.log(`    ${theme.muted(tool.description.substring(0, 60))}...`);
    }
  }
  console.log();
}

/**
 * Connect to an MCP server (reconnect)
 * @zh 连接到 MCP 服务器（重连）
 */
async function connectMCPServer(registry: ToolRegistry, name: string) {
  // This would require storing server configs for reconnection
  // For now, just list servers
  console.log(theme.info(`Use 'mcp add' to connect to a new server`));
}

/**
 * Disconnect from an MCP server
 * @zh 断开 MCP 服务器连接
 */
async function disconnectMCPServer(registry: ToolRegistry, name: string) {
  await removeMCPServer(registry, name);
}

// ============================================================================
// CLI Registration
// ============================================================================

/**
 * Register MCP CLI commands
 * @zh 注册 MCP CLI 命令
 */
export function registerMcpCli(program: Command) {
  const mcp = program
    .command("mcp")
    .description("Manage MCP (Model Context Protocol) servers")
    .addHelpText(
      "after",
      () =>
        `\n${theme.muted("Examples:")}\n` +
        `  ${theme.cyan("openclaw mcp list")}                  ${theme.muted("# List connected servers")}\n` +
        `  ${theme.cyan("openclaw mcp add myserver http://localhost:3000/mcp")}  ${theme.muted("# Add HTTP server")}\n` +
        `  ${theme.cyan("openclaw mcp add filesystem npx @modelcontextprotocol/server-filesystem /tmp")} ${theme.muted("# Add stdio server")}\n` +
        `  ${theme.cyan("openclaw mcp tools myserver")}        ${theme.muted("# List tools from server")}\n` +
        `  ${theme.cyan("openclaw mcp remove myserver")}       ${theme.muted("# Remove server")}\n`,
    );

  // mcp list
  mcp
    .command("list")
    .description("List connected MCP servers")
    .action(() => {
      runMCPCommand(listMCPServers);
    });

  // mcp add
  mcp
    .command("add <name> <url-or-command>")
    .description("Add and connect to an MCP server")
    .option(
      "--auth-token <token>",
      "Authentication token for the MCP server",
    )
    .option(
      "--args <args...>",
      "Arguments for stdio MCP server (e.g., @modelcontextprotocol/server-filesystem /path)",
    )
    .action(async (name: string, urlOrCommand: string, options: { authToken?: string; args?: string[] }) => {
      // Check if it's a URL (HTTP/SSE) or command (stdio)
      const isUrl = urlOrCommand.startsWith("http://") || urlOrCommand.startsWith("https://");

      if (isUrl) {
        await runMCPCommand((registry) => addMCPServer(registry, name, urlOrCommand, options));
      } else {
        // Treat as command with args
        const cmdParts = urlOrCommand.split(" ");
        const command = cmdParts[0];
        const args = options.args || cmdParts.slice(1);

        // For stdio, we need a different approach
        console.log(theme.info(`Adding stdio MCP server: ${name}`));
        console.log(theme.muted(`  Command: ${command}`));
        console.log(theme.muted(`  Args: ${args.join(" ")}`));

        // Note: stdio support requires additional implementation
        console.log(theme.warning("\nNote: stdio MCP servers require additional configuration."));
        console.log(theme.muted("Use the ToolRegistry API directly for stdio connections."));
      }
    });

  // mcp remove
  mcp
    .command("remove <name>")
    .description("Remove and disconnect an MCP server")
    .action((name: string) => {
      runMCPCommand((registry) => removeMCPServer(registry, name));
    });

  // mcp tools
  mcp
    .command("tools <name>")
    .description("List tools from an MCP server")
    .action((name: string) => {
      runMCPCommand((registry) => listMCPTools(registry, name));
    });

  // mcp connect (alias for add)
  mcp
    .command("connect <name>")
    .description("Connect to an MCP server (reconnect)")
    .action((name: string) => {
      runMCPCommand((registry) => connectMCPServer(registry, name));
    });

  // mcp disconnect
  mcp
    .command("disconnect <name>")
    .description("Disconnect from an MCP server")
    .action((name: string) => {
      runMCPCommand((registry) => disconnectMCPServer(registry, name));
    });

  return mcp;
}
