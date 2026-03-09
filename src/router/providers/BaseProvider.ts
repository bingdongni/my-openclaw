/**
 * @file BaseProvider.ts
 * @description Abstract base class for all LLM providers with built-in resilience mechanisms
 * @zh 所有 LLM 提供商的抽象基类，内置健壮性机制
 * 
 * This class provides the foundational layer for the Universal Model Router subsystem.
 * It implements common resilience patterns including:
 * - Exponential backoff retry logic for transient failures
 * - Request/response logging with token usage tracking
 * - Timeout management
 * - Rate limit handling
 * 
 * Architecture Notes:
 * - This framework uses "Pass-through Mode" - model names are not validated locally
 * - Any model string passed to the API is forwarded directly to the backend
 * - If a model doesn't exist, the API server returns 404/400, handled by our retry mechanism
 * - This enables unlimited dynamic model access for future flagship models (gpt-5.4, claude-opus-4.6, etc.)
 * 
 * @example
 * ```typescript
 * // Dynamic model access - no hardcoded model lists
 * const provider = new OpenAIProvider({
 *   baseUrl: 'https://api.openai.com/v1',
 *   apiKey: process.env.OPENAI_API_KEY,
 *   defaultModel: 'gpt-4o'  // Default, but can be overridden per request
 * });
 * 
 * // Override model per request
 * const response = await provider.generateText('Hello', { model: 'gpt-5.4-xhigh' });
 * ```
 */

import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type {
  Message,
  ModelOptions,
  StructuredOptions,
  ProviderCapabilities,
  ProviderStatus,
} from '../../core/types.js';
import type {
  IModelProvider,
  GenerateTextResponse,
  GenerateStructuredResponse,
  StreamChunk,
  ProviderConfig,
} from '../../core/interfaces/IModelProvider.js';

// ============================================================================
// Error Definition
// ============================================================================

/**
 * Custom error for model provider failures
 * @zh 模型提供商失败的自定义错误
 */
export class ModelProviderError extends Error {
  constructor(
    message: string,
    public readonly providerId: string,
    public readonly statusCode?: number,
    public readonly isRetryable: boolean = false,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = 'ModelProviderError';
    
    // Maintains proper stack trace in V8 environments
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ModelProviderError);
    }
  }

  /**
   * Check if this error represents a rate limit error
   * @zh 检查此错误是否表示速率限制错误
   */
  isRateLimit(): boolean {
    return this.statusCode === 429 || this.isRetryable;
  }

  /**
   * Check if this error represents a server error
   * @zh 检查此错误是否表示服务器错误
   */
  isServerError(): boolean {
    return this.statusCode !== undefined && 
           this.statusCode >= 500 && 
           this.statusCode < 600;
  }

  /**
   * Check if this error represents a timeout
   * @zh 检查此错误是否表示超时
   */
  isTimeout(): boolean {
    return this.message.toLowerCase().includes('timeout') ||
           this.message.toLowerCase().includes('etimedout');
  }

  /**
   * Check if this error represents a model not found
   * @zh 检查此错误是否表示模型未找到
   */
  isModelNotFound(): boolean {
    return this.statusCode === 404 || 
           this.message.toLowerCase().includes('model not found') ||
           this.message.toLowerCase().includes('unknown model');
  }
}

// ============================================================================
// Retry Configuration
// ============================================================================

/**
 * Configuration for retry behavior
 * @zh 重试行为配置
 */
export interface RetryConfig {
  /** Maximum number of retry attempts */
  maxRetries: number;
  /** Initial delay in milliseconds */
  initialDelayMs: number;
  /** Maximum delay in milliseconds */
  maxDelayMs: number;
  /** Multiplier for exponential backoff */
  multiplier: number;
  /** HTTP status codes that should trigger a retry */
  retryableStatusCodes: number[];
  /** Error messages that should trigger a retry */
  retryableErrors: string[];
  /** Whether to retry on model not found (for dynamic models) */
  retryOnModelNotFound: boolean;
}

/**
 * Default retry configuration
 * @zh 默认重试配置
 */
export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxRetries: 3,
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  multiplier: 2,
  retryableStatusCodes: [408, 429, 500, 502, 503, 504],
  retryableErrors: [
    'ETIMEDOUT',
    'ECONNRESET',
    'ENOTFOUND',
    'ENETUNREACH',
    'timeout',
    'network',
    'socket',
  ],
  retryOnModelNotFound: false, // Don't retry 404 by default - let it fail fast
};

// ============================================================================
// Logging Hooks (extensible by subclasses)
// ============================================================================

/**
 * Log entry for request/response tracking
 * @zh 请求/响应跟踪的日志条目
 */
export interface RequestLogEntry {
  /** Request ID for tracing */
  requestId: string;
  /** Provider ID */
  providerId: string;
  /** Model name */
  model: string;
  /** Operation type */
  operation: 'generateText' | 'generateStructured' | 'generateStream' | 'generateWithTools';
  /** Timestamp when request started */
  startTime: number;
  /** Timestamp when request ended */
  endTime?: number;
  /** Token usage if available */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  /** Latency in milliseconds */
  latency?: number;
  /** Whether the request succeeded */
  success: boolean;
  /** Error message if failed */
  error?: string;
  /** HTTP status code */
  statusCode?: number;
}

/**
 * Hook interface for logging
 * @zh 日志钩子接口
 */
export interface LoggingHooks {
  /** Called before each request */
  onRequest?: (entry: Omit<RequestLogEntry, 'endTime' | 'success' | 'error' | 'latency' | 'usage' | 'statusCode'>) => void;
  /** Called after each request (success or failure) */
  onResponse?: (entry: RequestLogEntry) => void;
  /** Called when a retry occurs */
  onRetry?: (entry: RequestLogEntry, attempt: number, nextDelayMs: number) => void;
}

// ============================================================================
// Base Provider Class
// ============================================================================

/**
 * Abstract base class for all LLM providers
 * @zh 所有 LLM 提供商的抽象基类
 * 
 * This class provides:
 * - Exponential backoff retry logic
 * - Request/response logging
 * - Timeout management
 * - Rate limit handling
 * - Pass-through mode for unlimited dynamic model access
 * 
 * Architecture Philosophy:
 * - NO hardcoded model lists - use "Pass-through Mode"
 * - Model names are forwarded directly to the API server
 * - The server validates model existence (404/400 on invalid models)
 * - Our retry mechanism handles transient errors
 * 
 * Subclasses must implement the abstract methods to provide
 * provider-specific API call logic.
 */
export abstract class BaseProvider implements IModelProvider {
  // ===========================================================================
  // Abstract Properties (must be implemented by subclasses)
  // ===========================================================================

  /** @inheritdoc */
  abstract readonly id: string;

  /** @inheritdoc */
  abstract readonly name: string;

  /** @inheritdoc */
  abstract readonly capabilities: ProviderCapabilities;

  /** @inheritdoc */
  abstract readonly defaultModel: string;

  // NOTE: supportedModels removed - we use pass-through mode
  // Any model string is valid and forwarded to the API server

  // ===========================================================================
  // Protected Properties
  // ===========================================================================

  /** Provider configuration */
  protected readonly config: ProviderConfig;

  /** Retry configuration */
  protected readonly retryConfig: RetryConfig;

  /** Logging hooks */
  protected readonly loggingHooks: LoggingHooks;

  /** Request timeout in milliseconds */
  protected readonly defaultTimeout: number;

  /** Whether the provider is initialized */
  protected initialized: boolean = false;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new BaseProvider instance
   * @zh 创建新的 BaseProvider 实例
   * 
   * @param config - Provider configuration (supports dynamic baseUrl and model)
   * @param retryConfig - Optional retry configuration
   * @param loggingHooks - Optional logging hooks
   */
  constructor(
    config: ProviderConfig,
    retryConfig?: Partial<RetryConfig>,
    loggingHooks?: LoggingHooks
  ) {
    this.config = config;
    this.retryConfig = { ...DEFAULT_RETRY_CONFIG, ...retryConfig };
    this.loggingHooks = loggingHooks ?? {};
    this.defaultTimeout = config.timeout ?? 60000; // Default 60s timeout
  }

  // ===========================================================================
  // Abstract Methods (must be implemented by subclasses)
  // ===========================================================================

  /**
   * Perform the actual API request
   * @zh 执行实际的 API 请求
   * 
   * This method should be implemented by subclasses to make the actual
   * API call to the LLM provider. The model name from options should be
   * forwarded directly to the API without local validation.
   * 
   * @param messages - Conversation messages
   * @param options - Generation options (model can be overridden per-request)
   * @returns Raw response from the provider
   */
  protected abstract performRequest(
    messages: Message[],
    options?: ModelOptions
  ): Promise<unknown>;

  /**
   * Perform streaming API request
   * @zh 执行流式 API 请求
   * 
   * @param messages - Conversation messages
   * @param options - Generation options (model can be overridden per-request)
   * @yields Raw response chunks
   */
  protected abstract *performStreamRequest(
    messages: Message[],
    options?: ModelOptions
  ): AsyncGenerator<unknown, void, unknown>;

  /**
   * Perform structured data request
   * @zh 执行结构化数据请求
   * 
   * @param schema - JSON Schema for the output
   * @param messages - Conversation messages
   * @param options - Structured options (model can be overridden per-request)
   * @returns Raw response from the provider
   */
  protected abstract performStructuredRequest(
    schema: Record<string, unknown>,
    messages?: Message[],
    options?: StructuredOptions
  ): Promise<unknown>;

  /**
   * Check provider health
   * @zh 检查提供商健康状态
   * 
   * @returns Provider status
   */
  protected abstract checkHealth(): Promise<ProviderStatus>;

  /**
   * Validate provider configuration
   * @zh 验证提供商配置
   * 
   * @returns True if valid (API key present, etc.)
   */
  protected abstract doValidateConfig(): Promise<boolean>;

  /**
   * Estimate tokens for text
   * @zh 估算文本的 token 数量
   * 
   * @param text - Text to estimate
   * @returns Estimated token count
   */
  protected abstract doEstimateTokens(text: string): number;

  // ===========================================================================
  // Public Methods (IModelProvider Implementation)
  // ===========================================================================

  /** @inheritdoc */
  async generateText(
    prompt: string | Message[],
    options?: ModelOptions
  ): Promise<GenerateTextResponse> {
    const messages = this.normalizeMessages(prompt);
    // Model in options overrides default - pass-through, no validation
    return this.executeWithRetry(
      async () => {
        const result = await this.performRequest(messages, options);
        return this.normalizeTextResponse(result);
      },
      'generateText',
      messages,
      options
    );
  }

  /** @inheritdoc */
  async generateStructuredData<T = unknown>(
    schema: Record<string, unknown>,
    messages?: Message[],
    options?: StructuredOptions
  ): Promise<GenerateStructuredResponse<T>> {
    const normalizedMessages = messages ?? [];
    // Model in options overrides default - pass-through, no validation
    return this.executeWithRetry(
      async () => {
        const result = await this.performStructuredRequest(schema, normalizedMessages, options);
        return this.normalizeStructuredResponse<T>(result);
      },
      'generateStructured',
      normalizedMessages,
      options
    );
  }

  /** @inheritdoc */
  async *generateStream(
    prompt: string | Message[],
    options?: ModelOptions
  ): AsyncGenerator<StreamChunk, void, unknown> {
    const messages = this.normalizeMessages(prompt);
    const requestId = this.generateRequestId();
    // Model in options overrides default - pass-through, no validation
    const model = options?.model ?? this.defaultModel;

    const startTime = Date.now();
    this.logRequest({ requestId, model, operation: 'generateStream', messages, options });

    try {
      for await (const chunk of this.performStreamRequest(messages, options)) {
        const normalized = this.normalizeStreamChunk(chunk);
        if (!normalized.done) {
          yield normalized;
        }
      }

      this.logResponse({
        requestId,
        success: true,
        latency: Date.now() - startTime,
      });
    } catch (error) {
      this.logResponse({
        requestId,
        success: false,
        latency: Date.now() - startTime,
        error: error instanceof Error ? error.message : String(error),
      });
      throw this.wrapError(error);
    }
  }

  /** @inheritdoc */
  async getStatus(): Promise<ProviderStatus> {
    return this.checkHealth();
  }

  /** @inheritdoc */
  async validateConfig(): Promise<boolean> {
    return this.doValidateConfig();
  }

  /** @inheritdoc */
  estimateTokens(text: string): number {
    return this.doEstimateTokens(text);
  }

  /** @inheritdoc */
  estimateTokens(messages: Message[]): number {
    return messages.reduce((sum, msg) => sum + this.doEstimateTokens(msg.content), 0);
  }

  // ===========================================================================
  // Protected Helper Methods
  // ===========================================================================

  /**
   * Execute a request with exponential backoff retry
   * @zh 使用指数退避重试执行请求
   * 
   * @param requestFn - The request function to execute
   * @param operation - Operation type for logging
   * @param messages - Messages for logging
   * @param options - Options (model override supported)
   * @returns Promise resolving to the result
   */
  protected async executeWithRetry<T>(
    requestFn: () => Promise<T>,
    operation: RequestLogEntry['operation'],
    messages: Message[],
    options?: ModelOptions
  ): Promise<T> {
    const requestId = this.generateRequestId();
    // Model from options overrides default - pass-through mode
    const model = options?.model ?? this.defaultModel;
    let lastError: Error | undefined;
    let attempt = 0;

    while (attempt <= this.retryConfig.maxRetries) {
      const startTime = Date.now();

      this.logRequest({ requestId, model, operation, messages, options });

      try {
        const result = await requestFn();
        const latency = Date.now() - startTime;

        this.logResponse({
          requestId,
          success: true,
          latency,
          statusCode: 200,
          model,
        });

        return result;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        const latency = Date.now() - startTime;
        const wrappedError = this.wrapError(lastError);

        this.logResponse({
          requestId,
          success: false,
          latency,
          error: lastError.message,
          statusCode: wrappedError.statusCode,
          model,
        });

        // Check if we should retry
        const shouldRetry = this.shouldRetryError(wrappedError, attempt);
        if (!shouldRetry) {
          logError(
            `[${this.id}] Request failed (non-retryable) | model=${model} | attempt=${attempt + 1} | error: ${lastError.message}`
          );
          throw wrappedError;
        }

        // Check if we've exhausted retries
        if (attempt >= this.retryConfig.maxRetries) {
          logError(
            `[${this.id}] Request failed after ${attempt + 1} attempt(s) | model=${model} | error: ${lastError.message}`
          );
          throw wrappedError;
        }

        // Calculate delay with exponential backoff
        const delay = Math.min(
          this.retryConfig.initialDelayMs * Math.pow(this.retryConfig.multiplier, attempt),
          this.retryConfig.maxDelayMs
        );

        // Add jitter (0-25% of delay)
        const jitter = delay * Math.random() * 0.25;
        const totalDelay = delay + jitter;

        attempt++;
        logWarn(
          `[${this.id}] Retry attempt ${attempt}/${this.retryConfig.maxRetries} | model=${model} | after ${Math.round(totalDelay)}ms | error: ${lastError.message}`
        );

        this.logRetry({ requestId, model, operation, messages, options }, attempt, totalDelay);

        // Wait before retrying
        await this.sleep(totalDelay);
      }
    }

    // This should never be reached, but TypeScript needs it
    throw lastError ?? new Error('Unknown error during retry');
  }

  /**
   * Determine if an error should trigger a retry
   * @zh 判断错误是否应该触发重试
   */
  protected shouldRetryError(error: ModelProviderError, attempt: number): boolean {
    // Already exhausted retries
    if (attempt >= this.retryConfig.maxRetries) {
      return false;
    }

    // Retry on rate limit
    if (error.isRateLimit()) {
      return true;
    }

    // Retry on server errors
    if (error.isServerError()) {
      return true;
    }

    // Retry on timeout
    if (error.isTimeout()) {
      return true;
    }

    // Optionally retry on model not found (for dynamic/unknown models)
    if (this.retryConfig.retryOnModelNotFound && error.isModelNotFound()) {
      return true;
    }

    // Check status codes
    if (error.statusCode && this.retryConfig.retryableStatusCodes.includes(error.statusCode)) {
      return true;
    }

    // Check error message patterns
    return this.isRetryableError(error);
  }

  /**
   * Wrap an error into a ModelProviderError
   * @zh 将错误包装为 ModelProviderError
   * 
   * @param error - Original error
   * @returns Wrapped error
   */
  protected wrapError(error: Error): ModelProviderError {
    const message = error.message;
    const isRetryable = this.isRetryableError(error);
    const statusCode = this.extractStatusCode(error);

    return new ModelProviderError(
      message,
      this.id,
      statusCode,
      isRetryable,
      error
    );
  }

  /**
   * Check if an error is retryable based on message patterns
   * @zh 根据消息模式检查错误是否可重试
   * 
   * @param error - Error to check
   * @returns True if should retry
   */
  protected isRetryableError(error: Error | ModelProviderError): boolean {
    const message = error.message.toLowerCase();
    
    // Check status code if available
    const statusCode = this.extractStatusCode(error);
    if (statusCode && this.retryConfig.retryableStatusCodes.includes(statusCode)) {
      return true;
    }

    // Check error message patterns
    return this.retryConfig.retryableErrors.some(
      (pattern) => message.includes(pattern.toLowerCase())
    );
  }

  /**
   * Extract HTTP status code from error
   * @zh 从错误中提取 HTTP 状态码
   * 
   * @param error - Error to extract from
   * @returns Status code or undefined
   */
  protected extractStatusCode(error: Error): number | undefined {
    // Try to extract from error message
    const match = error.message.match(/\b(\d{3})\b/);
    if (match) {
      const code = parseInt(match[1], 10);
      if (code >= 100 && code < 600) {
        return code;
      }
    }
    return undefined;
  }

  /**
   * Normalize messages from string or array
   * @zh 将字符串或数组规范化为消息
   * 
   * @param prompt - String or message array
   * @returns Normalized messages
   */
  protected normalizeMessages(prompt: string | Message[]): Message[] {
    if (typeof prompt === 'string') {
      return [
        {
          id: this.generateRequestId(),
          role: 'user',
          content: prompt,
          timestamp: Date.now(),
        },
      ];
    }
    return prompt;
  }

  /**
   * Generate a unique request ID
   * @zh 生成唯一请求 ID
   * 
   * @returns Request ID
   */
  protected generateRequestId(): string {
    return `${this.id}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Sleep for specified milliseconds
   * @zh 睡眠指定毫秒数
   * 
   * @param ms - Milliseconds to sleep
   */
  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ===========================================================================
  // Logging Methods
  // ===========================================================================

  /**
   * Log a request
   * @zh 记录请求
   */
  private logRequest(params: {
    requestId: string;
    model: string;
    operation: RequestLogEntry['operation'];
    messages: Message[];
    options?: ModelOptions;
  }): void {
    const { requestId, model, operation, messages, options } = params;
    
    logDebug(
      `[${this.id}] ${operation} request started | requestId=${requestId} | model=${model} | messages=${messages.length}`
    );

    if (this.loggingHooks.onRequest) {
      this.loggingHooks.onRequest({
        requestId,
        providerId: this.id,
        model,
        operation,
        startTime: Date.now(),
      });
    }
  }

  /**
   * Log a response
   * @zh 记录响应
   */
  private logResponse(entry: RequestLogEntry): void {
    const { requestId, success, latency, error, statusCode, model } = entry;

    if (success) {
      logDebug(
        `[${this.id}] Request completed | requestId=${requestId} | model=${model} | latency=${latency}ms`
      );
    } else {
      logError(
        `[${this.id}] Request failed | requestId=${requestId} | model=${model} | latency=${latency}ms | error=${error} | status=${statusCode}`
      );
    }

    if (this.loggingHooks.onResponse) {
      this.loggingHooks.onResponse({
        ...entry,
        providerId: this.id,
        endTime: Date.now(),
      });
    }
  }

  /**
   * Log a retry attempt
   * @zh 记录重试尝试
   */
  private logRetry(
    entry: Omit<RequestLogEntry, 'endTime' | 'success' | 'error' | 'latency' | 'usage' | 'statusCode'>,
    attempt: number,
    nextDelayMs: number
  ): void {
    if (this.loggingHooks.onRetry) {
      this.loggingHooks.onRetry(
        {
          ...entry,
          providerId: this.id,
          startTime: Date.now(),
          success: false,
        },
        attempt,
        nextDelayMs
      );
    }
  }

  // ===========================================================================
  // Abstract Normalization Methods (to be implemented by subclasses)
  // ===========================================================================

  /**
   * Normalize text response from provider format to standard format
   * @zh 将提供商格式的文本响应规范化为标准格式
   * 
   * @param raw - Raw response from provider
   * @returns Normalized response
   */
  protected abstract normalizeTextResponse(raw: unknown): GenerateTextResponse;

  /**
   * Normalize structured response from provider format to standard format
   * @zh 将提供商格式的结构化响应规范化为标准格式
   * 
   * @param raw - Raw response from provider
   * @returns Normalized response with typed data
   */
  protected abstract normalizeStructuredResponse<T>(raw: unknown): GenerateStructuredResponse<T>;

  /**
   * Normalize stream chunk from provider format to standard format
   * @zh 将提供商格式的流块规范化为标准格式
   * 
   * @param raw - Raw chunk from provider
   * @returns Normalized chunk
   */
  protected abstract normalizeStreamChunk(raw: unknown): StreamChunk;
}

// ============================================================================
// Export
// ============================================================================

export { ModelProviderError };
export type { RequestLogEntry, LoggingHooks, RetryConfig };
