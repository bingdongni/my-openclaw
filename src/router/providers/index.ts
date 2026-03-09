/**
 * @file index.ts
 * @description Central export point for all model providers
 * @zh 所有模型提供商的中央导出点
 */

export { BaseProvider, ModelProviderError } from './BaseProvider.js';
export type { RetryConfig, LoggingHooks, RequestLogEntry } from './BaseProvider.js';

export { OpenAIProvider, createOpenAIProvider, toJsonSchema } from './OpenAIProvider.js';
export type { OpenAIProvider as IOpenAIProvider } from './OpenAIProvider.js';

// New Provider Registry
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
} from './ProviderRegistry.js';
export type { UnifiedProviderConfig, ProviderType as SupportedProvider } from './ProviderRegistry.js';

// Re-export interfaces
export type {
  IModelProvider,
  IModelProviderFactory,
  ProviderConfig,
  GenerateTextResponse,
  GenerateStructuredResponse,
  StreamChunk,
} from '../../core/interfaces/IModelProvider.js';
