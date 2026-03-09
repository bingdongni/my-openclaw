/**
 * @file OpenAIProvider.ts
 * @description OpenAI-compatible provider implementation with dynamic model support
 * @zh OpenAI 兼容提供商实现，支持动态模型
 * 
 * ============================================================================
 * ARCHITECTURE: OpenAI-Compatible Pass-through Provider
 * ============================================================================
 * 
 * This provider implements the IModelProvider interface using the official OpenAI SDK.
 * It is designed with "Pass-through Mode" for unlimited dynamic model access:
 * 
 * 1. **No Hardcoded Models**: This class does NOT maintain a list of supported models.
 *    Any model string passed to the API is forwarded directly to the backend.
 * 
 * 2. **OpenAI-Compatible Ecosystem**: This provider supports:
 *    - All official OpenAI models (gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-4, gpt-3.5-turbo)
 *    - Future OpenAI models (gpt-5.x, o1, o3, etc.) - just pass the name!
 *    - All OpenAI-compatible third-party models:
 *      * DeepSeek (deepseek-chat, deepseek-reasoner)
 *      * Anthropic-compatible APIs (via custom baseURL)
 *      * Azure OpenAI Service
 *      * Ollama (local models)
 *      * Any provider using OpenAI format (OpenRouter, etc.)
 * 
 * 3. **Dynamic Configuration**: Simply pass a different baseURL and model name
 *    to access any compatible API. No code changes needed!
 * 
 * @example
 * ```typescript
 * // === Official OpenAI ===
 * const openai = new OpenAIProvider({
 *   apiKey: process.env.OPENAI_API_KEY,
 *   defaultModel: 'gpt-4o'
 * });
 * 
 * // === DeepSeek ===
 * const deepseek = new OpenAIProvider({
 *   baseUrl: 'https://api.deepseek.com/v1',
 *   apiKey: process.env.DEEPSEEK_API_KEY,
 *   defaultModel: 'deepseek-chat'
 * });
 * 
 * // === Azure OpenAI ===
 * const azure = new OpenAIProvider({
 *   baseUrl: 'https://your-resource.openai.azure.com/openai/deployments/your-deployment',
 *   apiKey: process.env.AZURE_OPENAI_KEY,
 *   defaultModel: 'gpt-4o',
 *   apiVersion: '2024-02-15-preview' // passed as header
 * });
 * 
 * // === Ollama (Local) ===
 * const ollama = new OpenAIProvider({
 *   baseUrl: 'http://localhost:11434/v1',
 *   apiKey: 'ollama', // or empty
 *   defaultModel: 'llama3'
 * });
 * 
 * // === Dynamic Model Override (per-request) ===
 * const response = await openai.generateText('Hello', { model: 'gpt-5.4-xhigh' });
 * // The above works even if gpt-5.4-xhigh doesn't exist yet!
 * // If invalid, API returns 404, our error handling captures it.
 * ```
 * 
 * ============================================================================
 * FEATURES
 * ============================================================================
 * 
 * - Text generation
 * - Structured Outputs (JSON Schema enforcement)
 * - Streaming responses
 * - Function calling
 * - Dynamic model override per request
 * - Custom baseURL for any OpenAI-compatible API
 * - Exponential backoff retry with jitter
 * - Comprehensive request/response logging
 */

import OpenAI from 'openai';
import { z } from 'zod';
import { BaseProvider, type LoggingHooks, type RetryConfig, ModelProviderError } from './BaseProvider.js';
import type { ProviderConfig } from '../../core/interfaces/IModelProvider.js';
import type {
  Message,
  ModelOptions,
  StructuredOptions,
  ProviderCapabilities,
  ProviderStatus,
} from '../../core/types.js';
import type {
  GenerateTextResponse,
  GenerateStructuredResponse,
  StreamChunk,
} from '../../core/interfaces/IModelProvider.js';
import { logInfo } from '../../logger.js';

// ============================================================================
// Zod to JSON Schema Converter
// ============================================================================

/**
 * Convert Zod schema to JSON Schema
 * @zh 将 Zod 模式转换为 JSON Schema
 */
function zodToJsonSchema<T>(schema: z.ZodType<T>): Record<string, unknown> {
  return convertZodToJsonSchema(schema);
}

/**
 * Recursively convert Zod schema to JSON Schema
 * @zh 递归将 Zod 模式转换为 JSON Schema
 */
function convertZodToJsonSchema(schema: z.ZodType<unknown>): Record<string, unknown> {
  const def = schema._def;

  if (def.typeName === 'ZodString') {
    return { type: 'string' };
  }
  
  if (def.typeName === 'ZodNumber') {
    return { type: 'number' };
  }
  
  if (def.typeName === 'ZodBoolean') {
    return { type: 'boolean' };
  }
  
  if (def.typeName === 'ZodArray') {
    return {
      type: 'array',
      items: convertZodToJsonSchema((def as unknown as { items: z.ZodType<unknown> }).items),
    };
  }
  
  if (def.typeName === 'ZodObject') {
    const shape = (def as unknown as { shape: () => Record<string, z.ZodType<unknown>> }).shape();
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(shape())) {
      properties[key] = convertZodToJsonSchema(value);
      if (!(value instanceof z.ZodOptional)) {
        required.push(key);
      }
    }

    return {
      type: 'object',
      properties,
      required: required.length > 0 ? required : undefined,
    };
  }
  
  if (def.typeName === 'ZodOptional') {
    const inner = (def as unknown as { innerType: z.ZodType<unknown> }).innerType;
    const converted = convertZodToJsonSchema(inner);
    delete converted.required;
    return converted;
  }
  
  if (def.typeName === 'ZodEnum') {
    const options = (def as unknown as { options: string[] }).options;
    return { type: 'string', enum: options };
  }
  
  if (def.typeName === 'ZodLiteral') {
    const value = (def as unknown as { value: unknown }).value;
    return { type: typeof value, const: value };
  }
  
  if (def.typeName === 'ZodNull') {
    return { type: 'null' };
  }

  return {};
}

// ============================================================================
// OpenAI Provider Class
// ============================================================================

/**
 * OpenAI-Compatible Model Provider
 * @zh OpenAI 兼容模型提供商
 * 
 * This class provides integration with OpenAI's API AND any OpenAI-compatible API.
 * It uses pass-through mode - no model validation is done locally.
 * Any model string is forwarded to the API server for validation.
 */
export class OpenAIProvider extends BaseProvider {
  // ===========================================================================
  // Properties
  // ===========================================================================

  /** OpenAI client instance */
  protected readonly client: OpenAI;

  /** Custom headers */
  protected readonly customHeaders: Record<string, string>;

  /** Default model (can be overridden per request) */
  protected readonly _defaultModel: string;

  /** Provider capabilities (determined by what the backend supports) */
  protected readonly _capabilities: ProviderCapabilities = {
    textGeneration: true,
    streaming: true,
    functionCalling: true,
    vision: true,
    structuredOutput: true,
    reasoning: true,
  };

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new OpenAI-compatible provider
   * @zh 创建新的 OpenAI 兼容提供商
   * 
   * @param config - Provider configuration
   *   - apiKey: API key (or use OPENAI_API_KEY env var)
   *   - baseUrl: Custom base URL for OpenAI-compatible APIs
   *   - defaultModel: Default model name (can be overridden per request)
   *   - headers: Custom headers (e.g., for Azure API version)
   * @param retryConfig - Optional retry configuration
   * @param loggingHooks - Optional logging hooks
   * 
   * @example
   * ```typescript
   * // Official OpenAI
   * new OpenAIProvider({ apiKey: '...', defaultModel: 'gpt-4o' })
   * 
   * // DeepSeek
   * new OpenAIProvider({
   *   baseUrl: 'https://api.deepseek.com/v1',
   *   apiKey: '...',
   *   defaultModel: 'deepseek-chat'
   * })
   * ```
   */
  constructor(
    config: ProviderConfig,
    retryConfig?: Partial<RetryConfig>,
    loggingHooks?: LoggingHooks
  ) {
    super(config, retryConfig, loggingHooks);

    // Extract custom headers from config
    this.customHeaders = (config.headers as Record<string, string>) ?? {};

    // Set default model - can be overridden per request
    this._defaultModel = config.model ?? 'gpt-4o';

    // Initialize OpenAI client with dynamic baseURL
    this.client = new OpenAI({
      apiKey: config.apiKey ?? process.env.OPENAI_API_KEY,
      baseURL: config.baseUrl ?? 'https://api.openai.com/v1',
      organization: config.organization,
      timeout: this.defaultTimeout,
      maxRetries: 0, // We handle retries in BaseProvider
      defaultHeaders: Object.keys(this.customHeaders).length > 0 
        ? this.customHeaders 
        : undefined,
    });

    logInfo(
      `[OpenAIProvider] Initialized | baseUrl=${config.baseUrl ?? 'https://api.openai.com/v1'} | defaultModel=${this._defaultModel}`
    );
  }

  // ===========================================================================
  // IModelProvider Implementation
  // ===========================================================================

  /** @inheritdoc */
  get id(): string {
    return 'openai-compatible';
  }

  /** @inheritdoc */
  get name(): string {
    return 'OpenAI-Compatible';
  }

  /** @inheritdoc */
  get capabilities(): ProviderCapabilities {
    return this._capabilities;
  }

  /** @inheritdoc */
  get defaultModel(): string {
    return this._defaultModel;
  }

  // NOTE: supportedModels is intentionally NOT implemented
  // We use pass-through mode - any model string is valid

  // ===========================================================================
  // Protected Abstract Methods Implementation
  // ===========================================================================

  /** @inheritdoc */
  protected async performRequest(
    messages: Message[],
    options?: ModelOptions
  ): Promise<OpenAI.Chat.Completions.ChatCompletion> {
    // Pass model directly to API - no local validation (pass-through mode)
    const model = options?.model ?? this._defaultModel;

    try {
      const response = await this.client.chat.completions.create({
        model, // Dynamic model - passed through directly
        messages: this.convertMessages(messages),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        n: options?.n,
        stop: options?.stop,
        presence_penalty: options?.presencePenalty,
        frequency_penalty: options?.frequencyPenalty,
        ...(options?.metadata ?? {}),
      });

      return response;
    } catch (error) {
      throw this.handleOpenAIError(error);
    }
  }

  /** @inheritdoc */
  protected async *performStreamRequest(
    messages: Message[],
    options?: ModelOptions
  ): AsyncGenerator<OpenAI.Chat.Completions.ChatCompletionChunk, void, unknown> {
    // Pass model directly to API - no local validation (pass-through mode)
    const model = options?.model ?? this._defaultModel;

    try {
      const stream = await this.client.chat.completions.create({
        model, // Dynamic model - passed through directly
        messages: this.convertMessages(messages),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        n: options?.n,
        stop: options?.stop,
        presence_penalty: options?.presencePenalty,
        frequency_penalty: options?.frequencyPenalty,
        stream: true,
        ...(options?.metadata ?? {}),
      });

      for await (const chunk of stream) {
        yield chunk;
      }
    } catch (error) {
      throw this.handleOpenAIError(error);
    }
  }

  /** @inheritdoc */
  protected async performStructuredRequest(
    schema: Record<string, unknown>,
    messages?: Message[],
    options?: StructuredOptions
  ): Promise<OpenAI.Chat.Completions.ChatCompletion> {
    // Pass model directly to API - no local validation (pass-through mode)
    const model = options?.model ?? this._defaultModel;

    try {
      const response = await this.client.chat.completions.create({
        model, // Dynamic model - passed through directly
        messages: this.convertMessages(messages ?? []),
        temperature: options?.temperature,
        max_tokens: options?.maxTokens,
        top_p: options?.topP,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'structured_output',
            schema: schema,
            strict: options?.strict ?? true,
          },
        },
      });

      return response;
    } catch (error) {
      throw this.handleOpenAIError(error);
    }
  }

  /** @inheritdoc */
  protected async checkHealth(): Promise<ProviderStatus> {
    const startTime = Date.now();

    try {
      // Make a lightweight request to check connectivity
      await this.client.models.list();
      
      return {
        name: this.name,
        available: true,
        latency: Date.now() - startTime,
        lastCheck: Date.now(),
      };
    } catch (error) {
      return {
        name: this.name,
        available: false,
        latency: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
        lastCheck: Date.now(),
      };
    }
  }

  /** @inheritdoc */
  protected async doValidateConfig(): Promise<boolean> {
    if (!this.client.apiKey) {
      throw new ModelProviderError(
        'API key is required',
        this.id,
        undefined,
        false
      );
    }

    try {
      await this.client.models.list();
      return true;
    } catch {
      return false;
    }
  }

  /** @inheritdoc */
  protected doEstimateTokens(text: string): number {
    // Rough estimation: 1 token ≈ 4 characters for English
    // For production, use tiktoken or the provider's tokenization
    return Math.ceil(text.length / 4);
  }

  // ===========================================================================
  // Response Normalization
  // ===========================================================================

  /** @inheritdoc */
  protected normalizeTextResponse(raw: unknown): GenerateTextResponse {
    const response = raw as OpenAI.Chat.Completions.ChatCompletion;
    const choice = response.choices[0];

    if (!choice) {
      throw new ModelProviderError(
        'No response choices returned',
        this.id,
        undefined,
        false
      );
    }

    return {
      content: choice.message.content ?? '',
      model: response.model,
      finishReason: this.convertFinishReason(choice.finish_reason),
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0,
      },
      reasoning: (choice.message as OpenAI.Chat.Completions.ChatCompletionMessage).refusal,
      metadata: {
        id: response.id,
        created: response.created,
        systemFingerprint: response.system_fingerprint,
      },
    };
  }

  /** @inheritdoc */
  protected normalizeStructuredResponse<T>(raw: unknown): GenerateStructuredResponse<T> {
    const response = raw as OpenAI.Chat.Completions.ChatCompletion;
    const choice = response.choices[0];

    if (!choice) {
      throw new ModelProviderError(
        'No response choices returned',
        this.id,
        undefined,
        false
      );
    }

    const content = choice.message.content ?? '';
    let data: T;
    let validationErrors: string[] | undefined;

    try {
      data = JSON.parse(content) as T;
    } catch {
      validationErrors = [`Failed to parse JSON: ${content}`];
      data = {} as T;
    }

    return {
      data,
      model: response.model,
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0,
      },
      validationErrors,
      metadata: {
        id: response.id,
        created: response.created,
      },
    };
  }

  /** @inheritdoc */
  protected normalizeStreamChunk(raw: unknown): StreamChunk {
    const chunk = raw as OpenAI.Chat.Completions.ChatCompletionChunk;
    const choice = chunk.choices[0];

    if (!choice) {
      return {
        delta: '',
        done: true,
      };
    }

    return {
      delta: choice.delta.content ?? '',
      reasoningDelta: choice.delta.reasoning_content,
      done: choice.finish_reason !== null,
      toolCalls: choice.delta.tool_calls
        ? choice.delta.tool_calls.map((tc) => ({
            id: tc.id ?? '',
            toolName: tc.function?.name ?? '',
            arguments: tc.function?.arguments
              ? JSON.parse(tc.function.arguments)
              : {},
          }))
        : undefined,
    };
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Convert internal Message format to OpenAI format
   * @zh 将内部消息格式转换为 OpenAI 格式
   */
  private convertMessages(messages: Message[]): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
    return messages.map((msg) => {
      const base: OpenAI.Chat.Completions.ChatCompletionMessageParam = {
        role: msg.role,
        content: msg.content,
      };

      if (msg.toolCallId) {
        (base as OpenAI.Chat.Completions.ChatCompletionAssistantMessageParam).tool_call_id = msg.toolCallId;
      }

      return base;
    });
  }

  /**
   * Convert OpenAI finish reason to standard format
   * @zh 将 OpenAI 的完成原因转换为标准格式
   */
  private convertFinishReason(
    reason: string | null
  ): GenerateTextResponse['finishReason'] {
    switch (reason) {
      case 'stop':
        return 'stop';
      case 'length':
        return 'length';
      case 'tool_calls':
        return 'tool_calls';
      case 'content_filter':
        return 'content_filter';
      default:
        return 'error';
    }
  }

  /**
   * Handle OpenAI errors and convert to ModelProviderError
   * @zh 处理 OpenAI 错误并转换为 ModelProviderError
   */
  private handleOpenAIError(error: unknown): ModelProviderError {
    if (error instanceof OpenAI.APIError) {
      return new ModelProviderError(
        error.message,
        this.id,
        error.status,
        error.status === 429 || (error.status !== undefined && error.status >= 500),
        error
      );
    }

    if (error instanceof ModelProviderError) {
      return error;
    }

    return new ModelProviderError(
      error instanceof Error ? error.message : String(error),
      this.id,
      undefined,
      false,
      error instanceof Error ? error : undefined
    );
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create an OpenAI-compatible provider instance
 * @zh 创建 OpenAI 兼容提供商实例
 * 
 * @param config - Provider configuration
 * @param retryConfig - Optional retry configuration
 * @param loggingHooks - Optional logging hooks
 * @returns OpenAI-compatible provider instance
 */
export function createOpenAIProvider(
  config: ProviderConfig,
  retryConfig?: Partial<RetryConfig>,
  loggingHooks?: LoggingHooks
): OpenAIProvider {
  return new OpenAIProvider(config, retryConfig, loggingHooks);
}

// ============================================================================
// Zod Helper for Structured Outputs
// ============================================================================

/**
 * Create a JSON Schema from a Zod schema for structured outputs
 * @zh 从 Zod 模式创建用于结构化输出的 JSON Schema
 * 
 * @example
 * ```typescript
 * const schema = z.object({
 *   name: z.string(),
 *   age: z.number(),
 *   email: z.string().email(),
 * });
 * 
 * const response = await provider.generateStructuredData(
 *   toJsonSchema(schema),
 *   messages
 * );
 * ```
 */
export function toJsonSchema<T>(schema: z.ZodType<T>): Record<string, unknown> {
  return zodToJsonSchema(schema);
}

// ============================================================================
// Export
// ============================================================================

export { OpenAIProvider, createOpenAIProvider, toJsonSchema };
