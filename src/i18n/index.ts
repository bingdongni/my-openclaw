/**
 * @file index.ts
 * @description i18n core module - Main entry point
 * @zh i18n 核心模块 - 主入口
 */

import { logDebug, logWarn } from '../logger.js';
import { type I18nConfig, type SupportedLocale, type Translations, type InterpolateParams, type DetectOptions } from './types.js';
import { LOCALES, parseLocale, isSupportedLocale, getLocaleMeta } from './locales.js';
import { getPluralRule } from './plurals.js';

// ============================================================================
// Default Configuration / 默认配置
// ============================================================================

const DEFAULT_CONFIG: I18nConfig = {
  defaultLocale: 'en',
  fallbackLocale: 'en',
  availableLocales: Object.keys(LOCALES) as SupportedLocale[],
  storageKey: 'openclaw-locale',
  urlParam: 'lang',
};

// ============================================================================
// State / 状态
// ============================================================================

let currentLocale: SupportedLocale = DEFAULT_CONFIG.defaultLocale;
let translations: Map<SupportedLocale, Translations> = new Map();
let config: I18nConfig = { ...DEFAULT_CONFIG };

// ============================================================================
// Translation Functions / 翻译函数
// ============================================================================

/**
 * Set current locale
 * @zh 设置当前语言
 */
export function setLocale(locale: SupportedLocale): void {
  if (!isSupportedLocale(locale)) {
    logWarn(`i18n: Unsupported locale "${locale}", falling back to "${config.defaultLocale}"`);
    currentLocale = config.defaultLocale;
    return;
  }
  currentLocale = locale;
  logDebug(`i18n: Locale set to "${locale}"`);
}

/**
 * Get current locale
 * @zh 获取当前语言
 */
export function getLocale(): SupportedLocale {
  return currentLocale;
}

/**
 * Load translations for a locale
 * @zh 加载语言翻译
 */
export function loadTranslations(locale: SupportedLocale, data: Translations): void {
  translations.set(locale, data);
  logDebug(`i18n: Loaded translations for "${locale}"`);
}

/**
 * Get nested value from object by path
 * @zh 通过路径获取嵌套值
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split('.');
  let current: unknown = obj;

  for (const key of keys) {
    if (current && typeof current === 'object' && key in current) {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }

  return current;
}

/**
 * Interpolate variables into string
 * @zh 插入变量到字符串
 */
function interpolate(text: string, params?: InterpolateParams): string {
  if (!params) return text;

  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = params[key];
    return value !== undefined ? String(value) : `{{${key}}}`;
  });
}

/**
 * Translate a key
 * @zh 翻译键
 */
export function t(key: string, params?: InterpolateParams, _namespace?: string): string {
  // Try current locale first
  let result = getNestedValue(translations.get(currentLocale) as Record<string, unknown>, key) as string | undefined;

  // Fallback to default locale
  if (result === undefined && currentLocale !== config.defaultLocale) {
    result = getNestedValue(translations.get(config.defaultLocale) as Record<string, unknown>, key) as string | undefined;
  }

  // Fallback to key itself
  if (result === undefined) {
    logDebug(`i18n: Missing translation for "${key}"`);
    return key;
  }

  // Interpolate parameters
  return interpolate(result, params);
}

/**
 * Translate with pluralization
 * @zh 带复数的翻译
 */
export function tn(key: string, count: number, params?: InterpolateParams): string {
  const rule = getPluralRule(currentLocale);
  const category = rule(count);

  const pluralKey = `${key}.${category}`;
  let result = getNestedValue(translations.get(currentLocale) as Record<string, unknown>, pluralKey) as string | undefined;

  // Fallback to singular form
  if (result === undefined && category !== 'other') {
    result = getNestedValue(translations.get(currentLocale) as Record<string, unknown>, `${key}.one`) as string | undefined;
  }

  // Fallback to 'other'
  if (result === undefined) {
    result = getNestedValue(translations.get(currentLocale) as Record<string, unknown>, `${key}.other`) as string | undefined;
  }

  // Fallback to key
  if (result === undefined) {
    return key;
  }

  // Add count to params
  const fullParams = { ...params, count: String(count) };
  return interpolate(result, fullParams);
}

// ============================================================================
// Locale Detection / 语言检测
// ============================================================================

/**
 * Detect locale from various sources
 * @zh 从多个来源检测语言
 */
export function detectLocale(options: DetectOptions = {}): SupportedLocale {
  const { url = true, storage = true, navigator = true, acceptLanguage = false } = options;

  // 1. Check URL parameter
  if (url && typeof globalThis.window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search);
    const urlLocale = urlParams.get(config.urlParam);
    if (urlLocale && isSupportedLocale(urlLocale)) {
      return urlLocale;
    }
  }

  // 2. Check storage
  if (storage) {
    try {
      const stored = localStorage.getItem(config.storageKey);
      if (stored && isSupportedLocale(stored)) {
        return stored;
      }
    } catch {
      // localStorage not available
    }
  }

  // 3. Check navigator language
  if (navigator && typeof navigator !== 'undefined' && navigator.language) {
    const detected = parseLocale(navigator.language);
    if (detected) {
      return detected;
    }
  }

  // 4. Check Accept-Language header (server-side)
  if (acceptLanguage && typeof globalThis.headers === 'function') {
    try {
      const headers = globalThis.headers();
      const acceptLanguageHeader = headers.get('accept-language');
      if (acceptLanguageHeader) {
        // Parse first language preference
        const firstLang = acceptLanguageHeader.split(',')[0].split(';')[0].trim();
        const detected = parseLocale(firstLang);
        if (detected) {
          return detected;
        }
      }
    } catch {
      // Not in server context
    }
  }

  // Default to configured default
  return config.defaultLocale;
}

/**
 * Save locale to storage
 * @zh 保存语言到存储
 */
export function saveLocale(locale: SupportedLocale): void {
  try {
    localStorage.setItem(config.storageKey, locale);
  } catch {
    // localStorage not available
  }
}

/**
 * Get locale metadata
 * @zh 获取语言元数据
 */
export function getCurrentLocaleMeta() {
  return getLocaleMeta(currentLocale);
}

// ============================================================================
// Configuration / 配置
// ============================================================================

/**
 * Initialize i18n with config
 * @zh 使用配置初始化 i18n
 */
export function initI18n(userConfig?: Partial<I18nConfig>): void {
  config = { ...DEFAULT_CONFIG, ...userConfig };

  // Set initial locale
  const initialLocale = detectLocale();
  setLocale(initialLocale);

  logDebug(`i18n: Initialized with locale "${currentLocale}"`);
}

/**
 * Get configuration
 * @zh 获取配置
 */
export function getConfig(): Readonly<I18nConfig> {
  return config;
}

/**
 * Get all available locales
 * @zh 获取所有可用语言
 */
export function getSupportedLocales(): SupportedLocale[] {
  return config.availableLocales;
}

// ============================================================================
// Re-exports / 重新导出
// ============================================================================

export { LOCALES } from './locales.js';
export { loadAllResources, loadResource, getResources, getTranslations } from './loader.js';
export {
  ErrorCode,
  getErrorMessage,
  logI18nError,
  logI18nWarn,
  logI18nInfo,
  createI18nError,
  translateError,
} from './errors.js';
export { i18nMiddleware, setLocaleMiddleware, getRequestLocale, formatResponse } from './middleware.js';
export type {
  SupportedLocale,
  LocaleMeta,
  I18nConfig,
  Translations,
  InterpolateParams,
  DetectOptions,
  TranslateFunction,
} from './types.js';
