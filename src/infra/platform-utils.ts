import os from "node:os";
import path from "node:path";
import { spawn, SpawnOptions, exec, ExecOptions } from "node:child_process";

/**
 * Platform utilities for cross-platform compatibility.
 * This module preserves original Unix/Linux/macOS behavior while adding Windows support.
 */

export type Platform = "linux" | "darwin" | "win32" | "freebsd" | "sunos";

/**
 * Check if current platform is Windows
 */
export const isWindows = process.platform === "win32";

/**
 * Check if current platform is macOS
 */
export const isMacOS = process.platform === "darwin";

/**
 * Check if current platform is Linux
 */
export const isLinux = process.platform === "linux";

/**
 * Get current platform
 */
export const platform = process.platform as Platform;

/**
 * Get platform-specific path separator
 * Linux/macOS: '/'  Windows: '\\'
 */
export const sep = isWindows ? path.win32.sep : path.posix.sep;

/**
 * Get platform-specific delimiter
 * Linux/macOS: ':'  Windows: ';'
 */
export const delimiter = isWindows ? path.win32.delimiter : path.posix.delimiter;

/**
 * Get platform-specific EOL
 * Linux/macOS: '\n'  Windows: '\r\n'
 */
export const EOL = os.EOL;

/**
 * Normalize a path to use forward slashes ( Unix-style )
 * Useful for paths that need to be consistent across platforms (e.g., URLs, config)
 */
export function normalizeToPosix(p: string): string {
  return p.replace(/\\/g, "/");
}

/**
 * Normalize a path to use backslashes (Windows-style)
 */
export function normalizeToWindows(p: string): string {
  return p.replace(/\//g, "\\");
}

/**
 * Resolve a path using platform-appropriate separators
 * Uses path.resolve which automatically handles platform differences
 */
export function resolvePath(...paths: string[]): string {
  return path.resolve(...paths);
}

/**
 * Join path segments using platform-appropriate separator
 * On Linux/macOS: produces '/'
 * On Windows: produces '\\'
 */
export function joinPath(...paths: string[]): string {
  return path.join(...paths);
}

/**
 * Get the platform-appropriate shell command prefix
 * Windows: 'cmd.exe /c'
 * Unix: '/bin/sh -c'
 */
export function getShellCommand(): { shell: string; arg: string } {
  if (isWindows) {
    return { shell: "cmd.exe", arg: "/c" };
  }
  return { shell: "/bin/sh", arg: "-c" };
}

/**
 * Get the shell executable path
 */
export function getShell(): string {
  if (isWindows) {
    return process.env.COMSPEC || "cmd.exe";
  }
  return process.env.SHELL || "/bin/sh";
}

/**
 * Quote a command argument for the platform shell
 */
export function quoteArg(arg: string): string {
  if (isWindows) {
    // Windows cmd.exe quoting
    if (arg.includes(" ") || arg.includes("^") || arg.includes("&") || arg.includes("|")) {
      return `"${arg.replace(/"/g, '\\"')}"`;
    }
    return arg;
  }
  // Unix shell quoting
  if (arg.includes(" ") || arg.includes("$") || arg.includes("`") || arg.includes("\\")) {
    return `'${arg.replace(/'/g, "'\\''")}'`;
  }
  return arg;
}

/**
 * Get the which command for finding executables
 * Windows: 'where'
 * Unix: 'which'
 */
export function getWhichCommand(): string {
  return isWindows ? "where" : "which";
}

/**
 * Get the list command for listing directories
 * Windows: 'dir'
 * Unix: 'ls'
 */
export function getListCommand(): string {
  return isWindows ? "dir" : "ls";
}

/**
 * Get the default PATH delimiter for the platform
 */
export function getPathDelimiter(): string {
  return delimiter;
}

/**
 * Parse command line into args array (platform-aware)
 */
export function parseCommandLine(cmd: string): string[] {
  if (isWindows) {
    // Simple parsing for Windows - more complex parsing available in cmd-argv.ts
    const args: string[] = [];
    let current = "";
    let inQuote = false;

    for (let i = 0; i < cmd.length; i++) {
      const char = cmd[i];
      if (char === '"') {
        inQuote = !inQuote;
      } else if (char === " " && !inQuote) {
        if (current) {
          args.push(current);
          current = "";
        }
      } else {
        current += char;
      }
    }
    if (current) args.push(current);
    return args;
  }

  // Unix-style parsing
  return cmd.split(/\s+/).filter(Boolean);
}

/**
 * Create spawn options with platform-aware defaults
 */
export function createSpawnOptions(options?: SpawnOptions): SpawnOptions {
  const defaults: SpawnOptions = {
    shell: getShell(),
    windowsHide: isWindows,
  };
  return { ...defaults, ...options };
}

/**
 * Create exec options with platform-aware defaults
 */
export function createExecOptions(options?: ExecOptions): ExecOptions {
  const defaults: ExecOptions = {
    shell: getShell(),
    windowsHide: isWindows,
  };
  return { ...defaults, ...options };
}

/**
 * Spawn a command with platform-aware handling
 */
export function spawnCommand(
  command: string,
  args: string[],
  options?: SpawnOptions,
): ReturnType<typeof spawn> {
  const shellInfo = getShellCommand();

  // On Windows, use shell to handle .bat, .cmd files
  if (isWindows && !command.endsWith(".exe") && !command.includes("/") && !command.includes("\\")) {
    return spawn(shellInfo.shell, [shellInfo.arg, command, ...args], createSpawnOptions(options));
  }

  return spawn(command, args, createSpawnOptions(options));
}

/**
 * Execute a command with platform-aware handling
 */
export function execCommand(
  command: string,
  callback: (error: Error | null, stdout: string, stderr: string) => void,
  options?: ExecOptions,
): void {
  exec(command, createExecOptions(options), callback);
}

/**
 * Execute a command as promise
 */
export function execCommandAsync(
  command: string,
  options?: ExecOptions,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    exec(command, createExecOptions(options), (error, stdout, stderr) => {
      if (error) {
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

/**
 * Convert environment variable name to Windows-style if needed
 * (No-op, kept for API consistency)
 */
export function normalizeEnvVarName(name: string): string {
  return name;
}

/**
 * Check if a path is absolute
 */
export function isAbsolute(p: string): boolean {
  return path.isAbsolute(p);
}

/**
 * Get the basename of a path
 */
export function basename(p: string, ext?: string): string {
  return path.basename(p, ext);
}

/**
 * Get the dirname of a path
 */
export function dirname(p: string): string {
  return path.dirname(p);
}

/**
 * Get the extension of a path
 */
export function extname(p: string): string {
  return path.extname(p);
}

/**
 * Resolve environment variables in a path
 * Expands ~ to home directory on Unix, %USERPROFILE% on Windows
 */
export function expandPath(p: string): string {
  if (isWindows) {
    // Expand %USERPROFILE%, %HOME%, etc.
    return p.replace(/%([^%]+)%/g, (_, key) => process.env[key] || "");
  }
  // Expand ~ on Unix
  if (p.startsWith("~/") || p === "~") {
    return path.join(os.homedir(), p.slice(1));
  }
  return p;
}

/**
 * Get the home directory path
 */
export function getHomeDir(): string {
  return os.homedir();
}

/**
 * Get the temp directory path
 */
export function getTempDir(): string {
  return os.tmpdir();
}

/**
 * Check if running in WSL (Windows Subsystem for Linux)
 */
export function isWSL(): boolean {
  if (!isLinux) return false;
  try {
    const kernelRelease = require("node:os").release();
    return kernelRelease.toLowerCase().includes("microsoft");
  } catch {
    return false;
  }
}

/**
 * Get platform-specific line ending
 */
export function getLineEnding(): string {
  return EOL;
}

/**
 * Convert a path to use the platform's native separator
 * This is essentially a no-op because path.join already does this
 */
export function toNativePath(p: string): string {
  return p;
}

/**
 * Cross-platform executable lookup
 * Returns .exe suffix on Windows
 */
export function ensureExecutableSuffix(name: string): string {
  if (isWindows && !name.endsWith(".exe") && !name.includes(".")) {
    return `${name}.exe`;
  }
  return name;
}
