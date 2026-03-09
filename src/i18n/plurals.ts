/**
 * @file plurals.ts
 * @description Pluralization rules for different languages
 * @zh 不同语言的复数规则
 */

import type { PluralRule, SupportedLocale } from './types.js';

/**
 * CLDR plural rules implementation
 * @zh CLDR 复数规则实现
 */

// English plural rules
function enPlural(count: number): 'one' | 'other' {
  return count === 1 ? 'one' : 'other';
}

// Chinese plural rules (no plurals)
function zhPlural(_count: number): 'other' {
  return 'other';
}

// Russian plural rules
function ruPlural(count: number): 'one' | 'few' | 'many' | 'other' {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return 'one';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'few';
  }
  if (mod10 === 0 || mod10 >= 5 || mod10 >= 11 || mod100 >= 15) {
    return 'many';
  }
  return 'other';
}

// French plural rules
function frPlural(count: number): 'one' | 'other' {
  return count === 0 || count === 1 ? 'one' : 'other';
}

// Portuguese plural rules
function ptPlural(count: number): 'one' | 'other' {
  return count === 0 || count === 1 ? 'one' : 'other';
}

// Spanish plural rules
function esPlural(count: number): 'one' | 'other' {
  return count === 1 ? 'one' : 'other';
}

// German plural rules
function dePlural(count: number): 'one' | 'other' {
  return count === 1 ? 'one' : 'other';
}

// Japanese plural rules (no plurals)
function jaPlural(_count: number): 'other' {
  return 'other';
}

// Korean plural rules (no plurals)
function koPlural(_count: number): 'other' {
  return 'other';
}

/**
 * Plural rules registry
 * @zh 复数规则注册表
 */
export const PLURAL_RULES: Record<SupportedLocale, PluralRule> = {
  en: enPlural,
  'zh-CN': zhPlural,
  'zh-TW': zhPlural,
  ru: ruPlural,
  fr: frPlural,
  pt: ptPlural,
  es: esPlural,
  de: dePlural,
  ja: jaPlural,
  ko: koPlural,
};

/**
 * Get plural rule for locale
 * @zh 获取语言的复数规则
 */
export function getPluralRule(locale: SupportedLocale): PluralRule {
  return PLURAL_RULES[locale] ?? enPlural;
}

/**
 * Format count with plural
 * @zh 格式化带复数的计数
 */
export function formatPlural(
  locale: SupportedLocale,
  count: number,
  forms: { one: string; other: string }
): string {
  const rule = getPluralRule(locale);
  const category = rule(count);
  return forms[category] ?? forms.other;
}
