/**
 * @file types.ts
 * @description i18n TypeScript type definitions
 * @zh i18n TypeScript 类型定义
 */

import type { ReadonlyDeep } from 'type-fest';

/**
 * Supported languages / 支持的语言
 */
export type SupportedLocale =
  | 'en'     // English
  | 'zh-CN'  // Simplified Chinese / 简体中文
  | 'zh-TW'  // Traditional Chinese / 繁體中文
  | 'ru'     // Russian / Русский
  | 'fr'     // French / Français
  | 'pt'     // Portuguese / Português
  | 'es'     // Spanish / Español
  | 'de'     // German / Deutsch
  | 'ja'     // Japanese / 日本語
  | 'ko';    // Korean / 한국어

/**
 * Locale metadata / 语言元数据
 */
export interface LocaleMeta {
  code: SupportedLocale;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

/**
 * Translation message type / 翻译消息类型
 */
export type Message = string | Record<string, unknown>;

/**
 * Translation namespace / 翻译命名空间
 */
export interface Translations {
  [key: string]: Message | Translations;
}

/**
 * All translations / 所有翻译
 */
export interface LocaleData {
  [locale: string]: Translations;
}

/**
 * Interpolation parameters / 插值参数
 */
export interface InterpolateParams {
  [key: string]: string | number | boolean | null | undefined;
}

/**
 * i18n configuration / i18n 配置
 */
export interface I18nConfig {
  /** Default locale / 默认语言 */
  defaultLocale: SupportedLocale;
  /** Fallback locale / 回退语言 */
  fallbackLocale: SupportedLocale;
  /** Available locales / 可用语言列表 */
  availableLocales: SupportedLocale[];
  /** Locale storage key / 语言存储键 */
  storageKey: string;
  /** URL parameter name / URL参数名 */
  urlParam: string;
}

/**
 * Detect locale options / 检测语言的选项
 */
export interface DetectOptions {
  /** Check URL parameter / 检查URL参数 */
  url?: boolean;
  /** Check storage (localStorage) / 检查存储 */
  storage?: boolean;
  /** Check navigator language / 检查浏览器语言 */
  navigator?: boolean;
  /** Check Accept-Language header / 检查Accept-Language头 */
  acceptLanguage?: boolean;
}

/**
 * Translation function type / 翻译函数类型
 */
export type TranslateFunction = (
  key: string,
  params?: InterpolateParams,
  namespace?: string
) => string;

/**
 * Pluralization rule / 复数规则
 */
export interface PluralRule {
  (count: number): 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
}

/**
 * Locale plural rules map / 语言复数规则映射
 */
export interface PluralRules {
  [locale: string]: PluralRule;
}

/**
 * Re-export commonly used types
 */
export type { ReadonlyDeep };
