/**
 * @file locales.ts
 * @description Supported locales metadata
 * @zh 支持的语言元数据
 */

import type { LocaleMeta, SupportedLocale } from './types.js';

/**
 * Locale metadata registry
 * @zh 语言元数据注册表
 */
export const LOCALES: Record<SupportedLocale, LocaleMeta> = {
  en: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    dir: 'ltr',
  },
  'zh-CN': {
    code: 'zh-CN',
    name: 'Chinese (Simplified)',
    nativeName: '简体中文',
    dir: 'ltr',
  },
  'zh-TW': {
    code: 'zh-TW',
    name: 'Chinese (Traditional)',
    nativeName: '繁體中文',
    dir: 'ltr',
  },
  ru: {
    code: 'ru',
    name: 'Russian',
    nativeName: 'Русский',
    dir: 'ltr',
  },
  fr: {
    code: 'fr',
    name: 'French',
    nativeName: 'Français',
    dir: 'ltr',
  },
  pt: {
    code: 'pt',
    name: 'Portuguese',
    nativeName: 'Português',
    dir: 'ltr',
  },
  es: {
    code: 'es',
    name: 'Spanish',
    nativeName: 'Español',
    dir: 'ltr',
  },
  de: {
    code: 'de',
    name: 'German',
    nativeName: 'Deutsch',
    dir: 'ltr',
  },
  ja: {
    code: 'ja',
    name: 'Japanese',
    nativeName: '日本語',
    dir: 'ltr',
  },
  ko: {
    code: 'ko',
    name: 'Korean',
    nativeName: '한국어',
    dir: 'ltr',
  },
};

/**
 * Get locale metadata by code
 * @zh 通过代码获取语言元数据
 */
export function getLocaleMeta(locale: SupportedLocale): LocaleMeta {
  return LOCALES[locale] ?? LOCALES.en;
}

/**
 * Get all available locales
 * @zh 获取所有可用语言
 */
export function getAvailableLocales(): LocaleMeta[] {
  return Object.values(LOCALES);
}

/**
 * Check if locale is supported
 * @zh 检查语言是否支持
 */
export function isSupportedLocale(locale: string): locale is SupportedLocale {
  return locale in LOCALES;
}

/**
 * Parse locale string to normalized code
 * @zh 解析语言字符串为规范化代码
 */
export function parseLocale(locale: string): SupportedLocale {
  // Handle common variations
  const normalized = locale.toLowerCase().replace('_', '-');

  // Exact match
  if (isSupportedLocale(normalized)) {
    return normalized;
  }

  // Handle variants (e.g., zh-hans -> zh-CN)
  if (normalized.startsWith('zh')) {
    return normalized.includes('tw') || normalized.includes('hant') ? 'zh-TW' : 'zh-CN';
  }

  // Handle pt variants
  if (normalized.startsWith('pt')) {
    return 'pt';
  }

  // Handle en variants
  if (normalized.startsWith('en')) {
    return 'en';
  }

  // Check for prefix match
  const prefix = normalized.split('-')[0];
  const found = Object.keys(LOCALES).find((l) => l.startsWith(prefix));
  if (found) {
    return found as SupportedLocale;
  }

  // Default to English
  return 'en';
}

/**
 * Get locale display name
 * @zh 获取语言显示名称
 */
export function getLocaleDisplayName(locale: SupportedLocale, inLocale?: SupportedLocale): string {
  const meta = getLocaleMeta(locale);
  if (inLocale) {
    return LOCALES[inLocale]?.name ?? meta.name;
  }
  return meta.nativeName;
}
