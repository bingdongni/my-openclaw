/**
 * @file errors.ts
 * @description i18n-aware error handling
 * @zh 支持国际化的错误处理
 */

import { logError, logWarn, logInfo } from '../logger.js';

/**
 * Error code enumeration
 * @zh 错误代码枚举
 */
export enum ErrorCode {
  // General errors (1xxx)
  UNKNOWN = 'UNKNOWN',
  NOT_FOUND = 'NOT_FOUND',
  INVALID_PARAM = 'INVALID_PARAM',
  MISSING_PARAM = 'MISSING_PARAM',
  CONNECTION_FAILED = 'CONNECTION_FAILED',
  TIMEOUT = 'TIMEOUT',
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  SERVER_ERROR = 'SERVER_ERROR',
  NOT_IMPLEMENTED = 'NOT_IMPLEMENTED',
  DEPRECATED = 'DEPRECATED',
  RATE_LIMITED = 'RATE_LIMITED',

  // Tool errors (2xxx)
  TOOL_NOT_FOUND = 'TOOL_NOT_FOUND',
  TOOL_EXECUTION_FAILED = 'TOOL_EXECUTION_FAILED',
  TOOL_TIMEOUT = 'TOOL_TIMEOUT',
  TOOL_INVALID_PARAMS = 'TOOL_INVALID_PARAMS',

  // MCP errors (3xxx)
  MCP_SERVER_NOT_FOUND = 'MCP_SERVER_NOT_FOUND',
  MCP_CONNECTION_FAILED = 'MCP_CONNECTION_FAILED',
  MCP_SERVER_ERROR = 'MCP_SERVER_ERROR',
  MCP_TRANSPORT_ERROR = 'MCP_TRANSPORT_ERROR',

  // Config errors (4xxx)
  CONFIG_NOT_FOUND = 'CONFIG_NOT_FOUND',
  CONFIG_INVALID = 'CONFIG_INVALID',
  CONFIG_PARSE_ERROR = 'CONFIG_PARSE_ERROR',
}

/**
 * Get error message with i18n
 * @zh 获取国际化的错误消息
 */
export function getErrorMessage(code: ErrorCode, params?: Record<string, string>): string {
  // Dynamic import to avoid circular dependency
  const { t } = require('./index.js');
  const key = `errors.${code.toLowerCase().replace(/_/g, '.')}`;
  return t(key, params);
}

/**
 * Log error with i18n
 * @zh 使用国际化记录错误
 */
export function logI18nError(code: ErrorCode, message?: string, params?: Record<string, string>): void {
  const i18nMessage = getErrorMessage(code, params);
  if (message) {
    logError(`${i18nMessage}: ${message}`);
  } else {
    logError(i18nMessage);
  }
}

/**
 * Log warning with i18n
 * @zh 使用国际化记录警告
 */
export function logI18nWarn(code: ErrorCode, message?: string, params?: Record<string, string>): void {
  const i18nMessage = getErrorMessage(code, params);
  if (message) {
    logWarn(`${i18nMessage}: ${message}`);
  } else {
    logWarn(i18nMessage);
  }
}

/**
 * Log info with i18n
 * @zh 使用国际化记录信息
 */
export function logI18nInfo(code: ErrorCode, message?: string, params?: Record<string, string>): void {
  const i18nMessage = getErrorMessage(code, params);
  if (message) {
    logInfo(`${i18nMessage}: ${message}`);
  } else {
    logInfo(i18nMessage);
  }
}

/**
 * Create i18n-aware error
 * @zh 创建支持国际化的错误
 */
export function createI18nError(code: ErrorCode, message?: string, params?: Record<string, string>): Error {
  const i18nMessage = getErrorMessage(code, params);
  const fullMessage = message ? `${i18nMessage}: ${message}` : i18nMessage;
  const error = new Error(fullMessage);
  (error as any).code = code;
  (error as any).i18nParams = params;
  return error;
}

/**
 * Translate error message
 * @zh 翻译错误消息
 */
export function translateError(error: Error, locale?: string): string {
  const { getLocale } = require('./index.js');
  const code = (error as any).code as ErrorCode | undefined;
  const params = (error as any).i18nParams as Record<string, string> | undefined;

  if (code) {
    const originalLocale = getLocale();
    if (locale) {
      // Temporarily switch locale
      const { setLocale } = require('../i18n/index.js');
      setLocale(locale);
      const message = getErrorMessage(code, params);
      setLocale(originalLocale);
      return message;
    }
    return getErrorMessage(code, params);
  }

  return error.message;
}
