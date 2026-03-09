/**
 * @file ProviderRegistry.ts
 * @description Unified Provider Registry - supports all major LLM providers
 * @zh 统一提供商注册表 - 支持所有主流大模型提供商
 * 
 * This registry enables dynamic接入 of any LLM provider that supports OpenAI-compatible
 * API or provides a simple adapter. Currently supported:
 * 
 * | Provider | API Type | Support |
 * |----------|----------|---------|
 * | OpenAI | OpenAI Native | ✅ Full |
 * | DeepSeek | OpenAI-Compatible | ✅ Full |
 * | Ollama | OpenAI-Compatible | ✅ Full |
 * | LM Studio | OpenAI-Compatible | ✅ Full |
 * | Azure OpenAI | OpenAI-Compatible | ✅ Full |
 * | OpenRouter | OpenAI-Compatible | ✅ Full |
 * | Anthropic (Claude) | Anthropic API | ⚠️ Adapter |
 * | Google Gemini | Google AI API | ⚠️ Adapter |
 * | xAI Grok | xAI API | ⚠️ Adapter |
 * | Moonshot (Kimi) | Kimi API | ⚠️ Adapter |
 * | Zhipu (GLM) | Zhipu API | ⚠️ Adapter |
 * 
 * @example
 * ```typescript
 * import { createProvider, ProviderType } from './ProviderRegistry';
 * 
 * // OpenAI
 * const openai = createProvider({ type: 'openai', apiKey: '...' });
 * 
 * // DeepSeek (OpenAI-compatible)
 * const deepseek = createProvider({ type: 'deepseek', apiKey: '...' });
 * 
 * // Claude via Anthropic
 * const claude = createProvider({ type: 'anthropic', apiKey: '...' });
 * 
 * // Gemini via Google
 * const gemini = createProvider({ type: 'google', apiKey: '...' });
 * ```
 */

import { logInfo } from '../../logger.js';
import type { IModelProvider, ProviderConfig } from '../../core/interfaces/IModelProvider.js';
import type { ModelOptions, StructuredOptions } from '../../core/types.js';

// ============================================================================
// Provider Types
// ============================================================================

/**
 * Supported LLM provider types
 * @zh 支持的 LLM 提供商类型
 */
export const ProviderType = {
  // OpenAI-Compatible Providers
  OPENAI: 'openai',
  DEEPSEEK: 'deepseek',
  OLLAMA: 'ollama',
  LM_STUDIO: 'lm-studio',
  AZURE: 'azure',
  OPENROUTER: 'openrouter',
  ANTHROPIC: 'anthropic',
  GOOGLE: 'google',
  XAI: 'xai',
  MOONSHOT: 'moonshot',
  ZHIPU: 'zhipu',
  TONGYI: 'tongyi',  // Alibaba Cloud
  BAIDU: 'baidu',     // Ernie Bot
  TENCENT: 'tencent', // Hunyuan
} as const;

export type ProviderType = typeof ProviderType[keyof typeof ProviderType];

// ============================================================================
// Provider Configuration
// ============================================================================

/**
 * Unified provider configuration
 * @zh 统一提供商配置
 */
export interface UnifiedProviderConfig {
  /** Provider type */
  type: ProviderType;
  /** API Key (some providers may not need it) */
  apiKey?: string;
  /** Base URL (auto-configured for known providers) */
  baseUrl?: string;
  /** Default model */
  model?: string;
  /** Organization ID (for OpenAI) */
  organization?: string;
  /** Custom headers */
  headers?: Record<string, string>;
  /** Request timeout */
  timeout?: number;
  /** Maximum retries */
  maxRetries?: number;
  /** Additional provider-specific options */
  options?: {
    /** For Google: project ID */
    projectId?: string;
    /** For Azure: deployment name */
    deploymentName?: string;
    /** For Ollama: keep alive */
    keepAlive?: string;
    /** Custom retry config */
    retryConfig?: {
      retryOnModelNotFound?: boolean;
      initialDelayMs?: number;
      maxRetries?: number;
    };
  };
}

/**
 * Known provider configurations (defaults)
 * @zh 已知提供商默认配置
 */
const PROVIDER_DEFAULTS: Record<ProviderType, { baseUrl: string; defaultModel: string }> = {
  [ProviderType.OPENAI]: {
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o',
  },
  [ProviderType.DEEPSEEK]: {
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  [ProviderType.OLLAMA]: {
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3',
  },
  [ProviderType.LM_STUDIO]: {
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'llama3',
  },
  [ProviderType.AZURE]: {
    baseUrl: '', // Must be provided
    defaultModel: 'gpt-4o',
  },
  [ProviderType.OPENROUTER]: {
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o',
  },
  [ProviderType.ANTHROPIC]: {
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-20241022',
  },
  [ProviderType.GOOGLE]: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1',
    defaultModel: 'gemini-1.5-pro',
  },
  [ProviderType.XAI]: {
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-2-1212',
  },
  [ProviderType.MOONSHOT]: {
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
  },
  [ProviderType.ZHIPU]: {
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4',
  },
  [ProviderType.TONGYI]: {
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
  },
  [ProviderType.BAIDU]: {
    baseUrl: 'https://qianfan.baidubce.com/v2',
    defaultModel: 'ernie-4.0-8k',
  },
  [ProviderType.TENCENT]: {
    baseUrl: 'https://hunyuan.tencentcloudapi.com/v2',
    defaultModel: 'hunyuan',
  },
};

// ============================================================================
// Provider Factory
// ============================================================================

/**
 * Create a provider instance based on configuration
 * @zh 根据配置创建提供商实例
 * 
 * @param config - Unified provider configuration
 * @returns Provider instance implementing IModelProvider
 * 
 * @example
 * ```typescript
 * // Quick start with known providers
 * const gpt = createProvider({ type: 'openai', apiKey: 'sk-...' });
 * const deepseek = createProvider({ type: 'deepseek', apiKey: 'sk-...' });
 * const claude = createProvider({ type: 'anthropic', apiKey: 'sk-ant-...' });
 * const gemini = createProvider({ type: 'google', apiKey: 'AIza...' });
 * const grok = createProvider({ type: 'xai', apiKey: 'xai-...' });
 * const kimi = createProvider({ type: 'moonshot', apiKey: '...' });
 * const glm = createProvider({ type: 'zhipu', apiKey: '...' });
 * 
 * // Custom configuration
 * const custom = createProvider({
 *   type: 'openai',
 *   baseUrl: 'https://custom-api.example.com/v1',
 *   apiKey: '...',
 *   model: 'custom-model'
 * });
 * ```
 */
export function createProvider(config: UnifiedProviderConfig): IModelProvider {
  const defaults = PROVIDER_DEFAULTS[config.type];
  
  if (!defaults) {
    throw new Error(`Unknown provider type: ${config.type}`);
  }

  // Determine base URL
  const baseUrl = config.baseUrl ?? defaults.baseUrl;
  
  // Determine default model
  const model = config.model ?? defaults.defaultModel;

  logInfo(`[ProviderRegistry] Creating provider: ${config.type} | baseUrl: ${baseUrl} | model: ${model}`);

  // For OpenAI-compatible providers, use OpenAIProvider
  const openAICompatibleTypes = [
    ProviderType.OPENAI,
    ProviderType.DEEPSEEK,
    ProviderType.OLLAMA,
    ProviderType.LM_STUDIO,
    ProviderType.AZURE,
    ProviderType.OPENROUTER,
    ProviderType.TONGYI,
  ];

  if (openAICompatibleTypes.includes(config.type)) {
    return createOpenAICompatibleProvider({
      type: config.type,
      baseUrl,
      apiKey: config.apiKey,
      model,
      organization: config.organization,
      headers: config.headers,
      timeout: config.timeout,
      maxRetries: config.maxRetries,
    });
  }

  // For non-OpenAI-compatible providers, use adapters
  return createAdapterProvider(config, { baseUrl, defaultModel: model });
}

/**
 * Create OpenAI-compatible provider
 * @zh 创建 OpenAI 兼容提供商
 */
function createOpenAICompatibleProvider(config: {
  type: ProviderType;
  baseUrl: string;
  apiKey?: string;
  model: string;
  organization?: string;
  headers?: Record<string, string>;
  timeout?: number;
  maxRetries?: number;
}): IModelProvider {
  // Dynamic import to avoid circular dependencies
  return createOpenAIProviderFromConfig({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    organization: config.organization,
    headers: config.headers,
    timeout: config.timeout,
    maxRetries: config.maxRetries,
  });
}

/**
 * Create adapter provider for non-OpenAI-compatible APIs
 * @zh 为非 OpenAI 兼容 API 创建适配器提供商
 */
function createAdapterProvider(
  config: UnifiedProviderConfig,
  defaults: { baseUrl: string; defaultModel: string }
): IModelProvider {
  // For now, we'll create a flexible adapter
  // In production, you'd have specific adapters for each provider
  return createFlexibleAdapter(config, defaults);
}

// ============================================================================
// Flexible Adapter (Works with any Chat Completions API)
// ============================================================================

/**
 * Flexible adapter that works with any provider using Chat Completions format
 * @zh 灵活的适配器，支持任何使用 Chat Completions 格式的提供商
 */
class FlexibleAdapterProvider implements IModelProvider {
  readonly id: string;
  readonly name: string;
  readonly capabilities = {
    textGeneration: true,
    streaming: true,
    functionCalling: true,
    vision: true,
    structuredOutput: true,
    reasoning: true,
  };
  readonly defaultModel: string;
  readonly supportedModels: string[] = []; // Dynamic - pass-through

  private readonly config: {
    baseUrl: string;
    apiKey?: string;
    headers?: Record<string, string>;
    timeout?: number;
  };

  constructor(config: UnifiedProviderConfig, defaults: { baseUrl: string; defaultModel: string }) {
    this.id = `adapter-${config.type}`;
    this.name = `${config.type}-adapter`;
    this.defaultModel = config.model ?? defaults.defaultModel;
    
    this.config = {
      baseUrl: config.baseUrl ?? defaults.baseUrl,
      apiKey: config.apiKey,
      headers: config.headers,
      timeout: config.timeout ?? 60000,
    };
  }

  async generateText(prompt: string | import('../../core/types.js').Message[], options?: ModelOptions): Promise<import('../../core/interfaces/IModelProvider.js').GenerateTextResponse> {
    const messages = this.normalizeMessages(prompt);
    const model = options?.model ?? this.defaultModel;
    
    const response = await this.makeRequest('/chat/completions', {
      method: 'POST',
      body: {
        model,
        messages: this.convertMessages(messages),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        stream: false,
      },
    });

    return this.normalizeResponse(response);
  }

  async generateStructuredData<T>(schema: Record<string, unknown>, messages?: import('../../core/types.js').Message[], options?: StructuredOptions): Promise<import('../../core/interfaces/IModelProvider.js').GenerateStructuredResponse<T>> {
    const model = options?.model ?? this.defaultModel;
    
    const response = await this.makeRequest('/chat/completions', {
      method: 'POST',
      body: {
        model,
        messages: this.convertMessages(messages ?? []),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'structured_output',
            schema,
            strict: options?.strict ?? true,
          },
        },
      },
    });

    const normalized = this.normalizeResponse(response);
    let data: T;
    let validationErrors: string[] | undefined;

    try {
      data = JSON.parse(normalized.content);
    } catch {
      validationErrors = ['Failed to parse JSON response'];
      data = {} as T;
    }

    return {
      data,
      model: normalized.model,
      usage: normalized.usage,
      validationErrors,
    };
  }

  async *generateStream(prompt: string | import('../../core/types.js').Message[], options?: ModelOptions): AsyncGenerator<import('../../core/interfaces/IModelProvider.js').StreamChunk, void, unknown> {
    const messages = this.normalizeMessages(prompt);
    const model = options?.model ?? this.defaultModel;

    const response = await this.makeRequest('/chat/completions', {
      method: 'POST',
      body: {
        model,
        messages: this.convertMessages(messages),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        stream: true,
      },
      stream: true,
    });

    // Handle streaming response
    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Failed to get stream reader');
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        
        if (trimmed === 'data: [DONE]') {
          yield { delta: '', done: true };
          return;
        }

        try {
          const data = JSON.parse(trimmed.slice(6));
          const choice = data.choices?.[0];
          if (choice) {
            yield {
              delta: choice.delta?.content ?? '',
              done: choice.finish_reason != null,
            };
          }
        } catch {
          // Skip invalid JSON
        }
      }
    }
  }

  async getStatus(): Promise<import('../../core/types.js').ProviderStatus> {
    try {
      await this.makeRequest('/models', { method: 'GET' });
      return { name: this.name, available: true, lastCheck: Date.now() };
    } catch (error) {
      return {
        name: this.name,
        available: false,
        error: error instanceof Error ? error.message : String(error),
        lastCheck: Date.now(),
      };
    }
  }

  async validateConfig(): Promise<boolean> {
    return !!this.config.apiKey;
  }

  estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  estimateTokens(messages: import('../../core/types.js').Message[]): number {
    return messages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);
  }

  // Private helpers
  private async makeRequest(
    endpoint: string,
    options: {
      method: string;
      body?: Record<string, unknown>;
      stream?: boolean;
    }
  ): Promise<Response> {
    const url = `${this.config.baseUrl}${endpoint}`;
    
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.config.headers,
    };

    if (this.config.apiKey) {
      headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    const response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API Error ${response.status}: ${error}`);
    }

    return response;
  }

  private normalizeMessages(prompt: string | import('../../core/types.js').Message[]): import('../../core/types.js').Message[] {
    if (typeof prompt === 'string') {
      return [{
        id: `${Date.now()}-${Math.random()}`,
        role: 'user',
        content: prompt,
        timestamp: Date.now(),
      }];
    }
    return prompt;
  }

  private convertMessages(messages: import('../../core/types.js').Message[]): import('../../core/interfaces/IModelProvider.js').GenerateTextResponse extends infer R ? R extends { content: string } ? R : never : never {
    return messages.map(m => ({
      role: m.role,
      content: m.content,
    })) as never;
  }

  private normalizeResponse(response: unknown): import('../../core/interfaces/IModelProvider.js').GenerateTextResponse {
    const data = response as {
      model: string;
      choices: Array<{
        message: { content: string };
        finish_reason: string;
      }>;
      usage?: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      };
    };

    return {
      content: data.choices[0]?.message?.content ?? '',
      model: data.model,
      finishReason: (data.choices[0]?.finish_reason as any) ?? 'stop',
      usage: {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens ?? 0,
      },
    };
  }
}

function createFlexibleAdapter(
  config: UnifiedProviderConfig,
  defaults: { baseUrl: string; defaultModel: string }
): IModelProvider {
  return new FlexibleAdapterProvider(config, defaults);
}

// Need to import dynamically to avoid circular deps
function createOpenAIProviderFromConfig(config: {
  baseUrl: string;
  apiKey?: string;
  model: string;
  organization?: string;
  headers?: Record<string, string>;
  timeout?: number;
  maxRetries?: number;
}): IModelProvider {
  // This will be resolved at runtime
  return new (require('./OpenAIProvider.js').OpenAIProvider)({
    type: 'openai',
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    organization: config.organization,
    headers: config.headers,
    timeout: config.timeout,
    maxRetries: config.maxRetries,
  });
}

// ============================================================================
// Convenience Factory Functions
// ============================================================================

/**
 * Create OpenAI provider
 * @zh 创建 OpenAI 提供商
 */
export function createOpenAIProvider(apiKey: string, options?: { model?: string; organization?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.OPENAI,
    apiKey,
    ...options,
  });
}

/**
 * Create DeepSeek provider
 * @zh 创建 DeepSeek 提供商
 */
export function createDeepSeekProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.DEEPSEEK,
    apiKey,
    ...options,
  });
}

/**
 * Create Anthropic (Claude) provider
 * @zh 创建 Anthropic (Claude) 提供商
 */
export function createAnthropicProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.ANTHROPIC,
    apiKey,
    ...options,
  });
}

/**
 * Create Google (Gemini) provider
 * @zh 创建 Google (Gemini) 提供商
 */
export function createGoogleProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.GOOGLE,
    apiKey,
    ...options,
  });
}

/**
 * Create xAI (Grok) provider
 * @zh 创建 xAI (Grok) 提供商
 */
export function createXAIProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.XAI,
    apiKey,
    ...options,
  });
}

/**
 * Create Moonshot (Kimi) provider
 * @zh 创建 Moonshot (Kimi) 提供商
 */
export function createMoonshotProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.MOONSHOT,
    apiKey,
    ...options,
  });
}

/**
 * Create Zhipu (GLM) provider
 * @zh 创建 Zhipu (GLM) 提供商
 */
export function createZhipuProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.ZHIPU,
    apiKey,
    ...options,
  });
}

/**
 * Create Ollama provider (local)
 * @zh 创建 Ollama 提供商（本地）
 */
export function createOllamaProvider(options?: { baseUrl?: string; model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.OLLAMA,
    ...options,
  });
}

/**
 * Create Azure OpenAI provider
 * @zh 创建 Azure OpenAI 提供商
 */
export function createAzureProvider(config: {
  apiKey: string;
  baseUrl: string;
  deploymentName: string;
  apiVersion?: string;
}): IModelProvider {
  return createProvider({
    type: ProviderType.AZURE,
    baseUrl: `${config.baseUrl}?api-version=${config.apiVersion ?? '2024-02-15-preview'}`,
    apiKey: config.apiKey,
    model: config.deploymentName,
  });
}

/**
 * Create OpenRouter provider
 * @zh 创建 OpenRouter 提供商
 */
export function createOpenRouterProvider(apiKey: string, options?: { model?: string }): IModelProvider {
  return createProvider({
    type: ProviderType.OPENROUTER,
    apiKey,
    ...options,
  });
}

// ============================================================================
// Export
// ============================================================================

export {
  ProviderType,
  createProvider,
  // Convenience functions
  createOpenAIProvider,
  createDeepSeekProvider,
  createAnthropicProvider,
  createGoogleProvider,
  createXAIProvider,
  createMoonshotProvider,
  createZhipuProvider,
  createOllamaProvider,
  createAzureProvider,
  createOpenRouterProvider,
};
export type { UnifiedProviderConfig, ProviderType as SupportedProvider };
