/**
 * @file middleware.ts
 * @description Express middleware for i18n
 * @zh Express中间件国际化支持
 */

import type { Request, Response, NextFunction } from 'express';
import { setLocale, detectLocale, getLocale, type SupportedLocale } from './index.js';
import { parseLocale } from './locales.js';

/**
 * Express middleware for locale detection
 * @zh Express中间件用于语言检测
 */
export function i18nMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip if already initialized
  const currentLocale = getLocale();

  // Detect locale from various sources
  let detectedLocale: SupportedLocale | undefined;

  // 1. Check URL query parameter (?lang=zh-CN)
  const queryLang = req.query.lang as string | undefined;
  if (queryLang) {
    detectedLocale = parseLocale(queryLang);
  }

  // 2. Check Accept-Language header
  if (!detectedLocale && req.headers['accept-language']) {
    const acceptLanguage = req.headers['accept-language'];
    const firstLang = acceptLanguage.split(',')[0].split(';')[0].trim();
    detectedLocale = parseLocale(firstLang);
  }

  // 3. Check custom header
  if (!detectedLocale && req.headers['x-locale']) {
    detectedLocale = parseLocale(req.headers['x-locale'] as string);
  }

  // Apply detected locale
  if (detectedLocale) {
    setLocale(detectedLocale);
  }

  // Add locale to request object
  (req as any).locale = getLocale();

  next();
}

/**
 * Create locale setter middleware
 * @zh 创建语言设置中间件
 */
export function setLocaleMiddleware(locale: SupportedLocale) {
  return (req: Request, res: Response, next: NextFunction): void => {
    setLocale(locale);
    (req as any).locale = locale;
    next();
  };
}

/**
 * Get locale from request
 * @zh 从请求获取语言
 */
export function getRequestLocale(req: Request): SupportedLocale {
  return (req as any).locale ?? getLocale();
}

/**
 * Format response with locale
 * @zh 格式化带语言的响应
 */
export function formatResponse<T>(data: T, req: Request): { data: T; locale: SupportedLocale } {
  return {
    data,
    locale: getRequestLocale(req),
  };
}
