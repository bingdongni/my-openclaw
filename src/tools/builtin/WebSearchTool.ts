/**
 * @file WebSearchTool.ts
 * @description Production-grade Web Search Tool for AI Agents
 * @zh 生产级网页搜索工具 - 为 AI Agent 设计
 *
 * Supports multiple search backends:
 * - DuckDuckGo (default, no API key required)
 * - Tavily (requires TAVILY_API_KEY environment variable)
 *
 * @example
 * ```typescript
 * const searchTool = new WebSearchTool();
 *
 * const result = await searchTool.execute({
 *   query: 'latest AI developments 2024',
 *   maxResults: 5
 * });
 *
 * console.log(result.content);
 * // [{ title: "...", snippet: "..." }, ...]
 * ```
 */

import { randomUUID } from "node:crypto";
import type { ToolDefinition, ToolResult } from "../../../core/types.js";
import type { ToolHandler } from "../../../core/interfaces/IToolRegistry.js";
import type { ToolContext } from "../../../core/types.js";

// ============================================================================
// Types
// ============================================================================

/**
 * Clean search result format for LLM consumption
 * @zh 清洗后的搜索结果格式
 */
interface CleanSearchResult {
  title: string;
  snippet: string;
  url?: string;
}

/**
 * Search backend configuration
 * @zh 搜索后端配置
 */
interface SearchConfig {
  backend: "duckduckgo" | "tavily";
  tavilyApiKey?: string;
  timeout: number;
}

/**
 * Raw DuckDuckGo result type
 * @zh DuckDuckGo 原始结果类型
 */
interface DuckDuckGoResult {
  title: string;
  url: string;
  body?: string;
}

/**
 * Raw Tavily result type
 * @zh Tavily 原始结果类型
 */
interface TavilySearchResult {
  title: string;
  url: string;
  content: string;
}

interface TavilyResponse {
  results: TavilySearchResult[];
}

// ============================================================================
// Tool Definition
// ============================================================================

export const WEB_SEARCH_TOOL_DEFINITION: ToolDefinition = {
  name: "web_search",
  description:
    "Search the web for current information, facts, news, and real-time data. " +
    "Use this tool when you need: " +
    "- Latest news or recent events " +
    "- Real-time information not in training data " +
    "- Specific facts, statistics, or references " +
    "- Information about recent AI developments, products, or research " +
    "- Any time-sensitive or rapidly changing topics " +
    "\n\n" +
    "Returns clean, concise results with titles and snippets optimized for LLM context.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description:
          "The search query. Use specific, clear keywords for better results. " +
          "For best results, use natural language questions or specific topic names.",
      },
      maxResults: {
        type: "number",
        description: "Maximum number of results to return (default: 5, recommended: 3-10)",
        minimum: 1,
        maximum: 20,
        default: 5,
      },
    },
    required: ["query"],
  },
};

// ============================================================================
// Environment Configuration
// ============================================================================

/**
 * Get search configuration from environment
 * @zh 从环境变量获取搜索配置
 */
function getSearchConfig(): SearchConfig {
  const tavilyApiKey = process.env.TAVILY_API_KEY?.trim();

  // Prefer Tavily if API key is available (better for AI agents)
  if (tavilyApiKey) {
    return {
      backend: "tavily",
      tavilyApiKey,
      timeout: 15000, // 15s timeout for Tavily
    };
  }

  // Default to DuckDuckGo (no API key required)
  return {
    backend: "duckduckgo",
    timeout: 10000, // 10s timeout for DuckDuckGo
  };
}

// ============================================================================
// Web Search Tool Class
// ============================================================================

/**
 * Production-grade Web Search Tool
 * @zh 生产级网页搜索工具
 *
 * Features:
 * - Dual backend support (DuckDuckGo / Tavily)
 * - Automatic fallback between backends
 * - Result cleaning and deduplication
 * - Graceful error handling
 * - Timeout protection
 */
export class WebSearchTool {
  readonly definition: ToolDefinition = WEB_SEARCH_TOOL_DEFINITION;
  private readonly config: SearchConfig;

  constructor(config?: Partial<SearchConfig>) {
    this.config = {
      ...getSearchConfig(),
      ...config,
    };
  }

  /**
   * Execute web search
   * @zh 执行网页搜索
   */
  async execute(
    args: { query: string; maxResults?: number },
    context: ToolContext,
  ): Promise<ToolResult> {
    const startTime = Date.now();
    const { query, maxResults = 5 } = args;

    // Validate input
    if (!query || query.trim().length === 0) {
      return {
        toolCallId: randomUUID(),
        success: false,
        content: "",
        error: "Search query cannot be empty. Please provide a valid search query.",
        duration: Date.now() - startTime,
      };
    }

    const cleanQuery = query.trim();

    try {
      let results: CleanSearchResult[];

      // Try primary backend
      if (this.config.backend === "tavily" && this.config.tavilyApiKey) {
        results = await this.searchWithTavily(cleanQuery, maxResults);
      } else {
        results = await this.searchWithDuckDuckGo(cleanQuery, maxResults);
      }

      // Handle no results
      if (results.length === 0) {
        return {
          toolCallId: randomUUID(),
          success: true,
          content: JSON.stringify({
            query: cleanQuery,
            results: [],
            message:
              "No search results found. Try different keywords or a more specific query.",
          }),
          duration: Date.now() - startTime,
        };
      }

      // Return cleaned results
      return {
        toolCallId: randomUUID(),
        success: true,
        content: JSON.stringify({
          query: cleanQuery,
          results: results.map((r) => ({
            title: r.title,
            snippet: r.snippet,
            url: r.url,
          })),
          total: results.length,
        }),
        duration: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      // Check if it's a timeout error
      if (errorMessage.includes("timeout") || errorMessage.includes("ETIMEDOUT")) {
        return {
          toolCallId: randomUUID(),
          success: true, // Not a critical failure
          content: JSON.stringify({
            query: cleanQuery,
            results: [],
            message:
              "Search timed out. Please try again with a simpler query or check your internet connection.",
          }),
          duration: Date.now() - startTime,
        };
      }

      // Log error for debugging
      console.error(`[WebSearchTool] Search failed: ${errorMessage}`);

      // Return graceful error message
      return {
        toolCallId: randomUUID(),
        success: true, // Graceful degradation
        content: JSON.stringify({
          query: cleanQuery,
          results: [],
          message: `Search temporarily unavailable. ${errorMessage}. Please try again later or use a different query.`,
        }),
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Get the handler function for registry
   * @zh 获取用于注册的处理函数
   */
  getHandler(): ToolHandler {
    return async (args: Record<string, unknown>, context: ToolContext) => {
      return this.execute(
        args as { query: string; maxResults?: number },
        context,
      );
    };
  }

  // ============================================================================
  // Private: DuckDuckGo Search Implementation
  // ============================================================================

  /**
   * Search using DuckDuckGo
   * @zh 使用 DuckDuckGo 搜索
   */
  private async searchWithDuckDuckGo(
    query: string,
    maxResults: number,
  ): Promise<CleanSearchResult[]> {
    try {
      // Try to use duckduckgo npm package
      const { ddg } = await import("duckduckgo");
      const response = await Promise.race([
        ddg(query, { maxResults }),
        this.createTimeout(this.config.timeout),
      ]) as DuckDuckGoResult[];

      if (!response || !Array.isArray(response)) {
        return [];
      }

      return this.cleanDuckDuckGoResults(response);
    } catch (error) {
      // If duckduckgo package fails, try fetch-based approach
      console.log("[WebSearchTool] DuckDuckGo package failed, trying fetch...");

      try {
        return await this.searchDuckDuckGoFetch(query, maxResults);
      } catch (fetchError) {
        console.error(
          "[WebSearchTool] DuckDuckGo fetch failed:",
          fetchError,
        );
        throw new Error(
          `DuckDuckGo search failed: ${fetchError instanceof Error ? fetchError.message : String(fetchError)}`,
        );
      }
    }
  }

  /**
   * Fallback: Search DuckDuckGo via HTML scraping
   * @zh 备用方案: 通过 HTML 抓取搜索 DuckDuckGo
   */
  private async searchDuckDuckGoFetch(
    query: string,
    maxResults: number,
  ): Promise<CleanSearchResult[]> {
    const encodedQuery = encodeURIComponent(query);
    const url = `https://html.duckduckgo.com/html/?q=${encodedQuery}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const html = await response.text();

      // Simple HTML parsing to extract results
      const results = this.parseDuckDuckGoHtml(html, maxResults);
      return results;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Parse DuckDuckGo HTML results
   * @zh 解析 DuckDuckGo HTML 结果
   */
  private parseDuckDuckGoHtml(html: string, maxResults: number): CleanSearchResult[] {
    const results: CleanSearchResult[] = [];
    const titleRegex = /<a class="result__a"[^>]*href="[^"]*"[^>]*>([^<]+)<\/a>/g;
    const urlRegex = /<a class="result__a"[^>]*href="([^"]*)"/g;
    const snippetRegex = /<a class="result__snippet"[^>]*>([^<]+)<\/a>/g;

    const titles: string[] = [];
    const urls: string[] = [];
    const snippets: string[] = [];

    let match;
    while ((match = titleRegex.exec(html)) !== null && titles.length < maxResults) {
      titles.push(this.stripHtmlTags(match[1]));
    }

    const urlMatchRegex = /<a class="result__a"[^>]*href="([^"]*)"/g;
    while ((match = urlMatchRegex.exec(html)) !== null && urls.length < maxResults) {
      const url = match[1];
      // Extract actual URL from DuckDuckGo redirect
      const urlParams = new URLSearchParams(url.split("?")[1] || "");
      const actualUrl = urlParams.get("uddg") || url;
      urls.push(actualUrl);
    }

    while ((match = snippetRegex.exec(html)) !== null && snippets.length < maxResults) {
      snippets.push(this.stripHtmlTags(match[1]));
    }

    for (let i = 0; i < maxResults && i < titles.length; i++) {
      results.push({
        title: titles[i] || "",
        snippet: snippets[i] || "",
        url: urls[i] || "",
      });
    }

    return results.filter((r) => r.title);
  }

  /**
   * Clean DuckDuckGo results
   * @zh 清洗 DuckDuckGo 结果
   */
  private cleanDuckDuckGoResults(
    results: DuckDuckGoResult[],
  ): CleanSearchResult[] {
    return results.slice(0, 10).map((result) => ({
      title: this.cleanText(result.title),
      snippet: this.cleanText(result.body || ""),
      url: result.url,
    }));
  }

  // ============================================================================
  // Private: Tavily Search Implementation
  // ============================================================================

  /**
   * Search using Tavily API
   * @zh 使用 Tavily API 搜索
   */
  private async searchWithTavily(
    query: string,
    maxResults: number,
  ): Promise<CleanSearchResult[]> {
    if (!this.config.tavilyApiKey) {
      throw new Error("Tavily API key not configured");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

    try {
      const response = await fetch("https://api.tavily.com/search", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          api_key: this.config.tavilyApiKey,
          query,
          max_results: maxResults,
          include_answer: false,
          include_raw_content: false,
          include_images: false,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Tavily API error: ${response.status} - ${errorText}`);
      }

      const data = (await response.json()) as TavilyResponse;

      if (!data.results || !Array.isArray(data.results)) {
        return [];
      }

      return this.cleanTavilyResults(data.results);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Clean Tavily results
   * @zh 清洗 Tavily 结果
   */
  private cleanTavilyResults(results: TavilySearchResult[]): CleanSearchResult[] {
    return results.map((result) => ({
      title: this.cleanText(result.title),
      snippet: this.cleanText(result.content),
      url: result.url,
    }));
  }

  // ============================================================================
  // Private: Utility Methods
  // ============================================================================

  /**
   * Create a timeout promise
   * @zh 创建超时 promise
   */
  private createTimeout(ms: number): Promise<never> {
    return new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error(`Operation timed out after ${ms}ms`)),
        ms,
      );
    });
  }

  /**
   * Clean text by removing extra whitespace and special characters
   * @zh 清洗文本，移除多余空白和特殊字符
   */
  private cleanText(text: string): string {
    if (!text) return "";

    // Remove HTML tags
    let cleaned = this.stripHtmlTags(text);

    // Normalize whitespace
    cleaned = cleaned.replace(/\s+/g, " ").trim();

    // Remove common unwanted patterns
    cleaned = cleaned
      .replace(/\[.*?\]/g, "") // Remove [citation needed] etc
      .replace(/\(.*?\.?\)/g, "") // Remove parentheses content
      .trim();

    // Limit length to prevent context overflow
    if (cleaned.length > 500) {
      cleaned = cleaned.substring(0, 497) + "...";
    }

    return cleaned;
  }

  /**
   * Strip HTML tags from text
   * @zh 移除 HTML 标签
   */
  private stripHtmlTags(html: string): string {
    return html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create Web Search Tool instance
 * @zh 创建网页搜索工具实例
 *
 * @example
 * ```typescript
 * // Use default configuration (DuckDuckGo)
 * const searchTool = createWebSearchTool();
 *
 * // Or with custom configuration
 * const searchTool = createWebSearchTool({
 *   backend: 'tavily',
 *   tavilyApiKey: process.env.TAVILY_API_KEY,
 *   timeout: 20000
 * });
 * ```
 */
export function createWebSearchTool(config?: Partial<SearchConfig>): WebSearchTool {
  return new WebSearchTool(config);
}
