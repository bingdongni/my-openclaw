/**
 * @file loader.ts
 * @description Load translation resources
 * @zh 加载翻译资源
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { SupportedLocale, Translations } from './types.js';
import { logDebug, logWarn } from '../logger.js';

// Get current directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Translation resources map
 * @zh 翻译资源映射
 */
const resources: Map<SupportedLocale, Translations> = new Map();

/**
 * Load all translation resources
 * @zh 加载所有翻译资源
 */
export function loadAllResources(): void {
  const locales: SupportedLocale[] = [
    'en', 'zh-CN', 'zh-TW', 'ru', 'fr', 'pt', 'es', 'de', 'ja', 'ko'
  ];

  for (const locale of locales) {
    try {
      const resourcePath = resolve(__dirname, 'resources', `${locale}.json`);
      const content = readFileSync(resourcePath, 'utf-8');
      const translations = JSON.parse(content) as Translations;
      resources.set(locale, translations);
      logDebug(`i18n: Loaded translations for "${locale}"`);
    } catch (error) {
      logWarn(`i18n: Failed to load translations for "${locale}": ${error}`);
    }
  }
}

/**
 * Load translations for a specific locale
 * @zh 加载特定语言的翻译
 */
export function loadResource(locale: SupportedLocale): Translations | undefined {
  if (resources.has(locale)) {
    return resources.get(locale);
  }

  try {
    const resourcePath = resolve(__dirname, 'resources', `${locale}.json`);
    const content = readFileSync(resourcePath, 'utf-8');
    const translations = JSON.parse(content) as Translations;
    resources.set(locale, translations);
    return translations;
  } catch (error) {
    logWarn(`i18n: Failed to load translations for "${locale}": ${error}`);
    return undefined;
  }
}

/**
 * Get all loaded resources
 * @zh 获取所有已加载的资源
 */
export function getResources(): Map<SupportedLocale, Translations> {
  return resources;
}

/**
 * Get translations for a locale
 * @zh 获取特定语言的翻译
 */
export function getTranslations(locale: SupportedLocale): Translations | undefined {
  return resources.get(locale);
}
