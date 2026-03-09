/**
 * @file locale-cli.ts
 * @description CLI commands for locale management
 * @zh 语言管理CLI命令
 */

import type { Command } from 'commander';
import { logInfo, logError } from '../logger.js';
import {
  setLocale,
  getLocale,
  getSupportedLocales,
  detectLocale,
  saveLocale,
  initI18n,
  type SupportedLocale,
} from '../i18n/index.js';
import { getLocaleMeta, LOCALES } from '../i18n/locales.js';
import { theme } from '../terminal/theme.js';

/**
 * Register locale CLI commands
 * @zh 注册语言CLI命令
 */
export function registerLocaleCli(program: Command): void {
  const locale = program
    .command('locale')
    .description('Manage language settings / 管理语言设置')
    .addHelpText(
      'after',
      () =>
        `\n${theme.muted('Examples:')}\n` +
        `  ${theme.command('openclaw locale')}              ${theme.muted('# Show current locale')}\n` +
        `  ${theme.command('openclaw locale list')}         ${theme.muted('# List available locales')}\n` +
        `  ${theme.command('openclaw locale set zh-CN')}    ${theme.muted('# Set locale to Chinese')}\n`,
    );

  // Show current locale
  locale
    .command('current')
    .description('Show current locale / 显示当前语言')
    .action(() => {
      const current = getLocale();
      const meta = getLocaleMeta(current);
      logInfo(`Current locale: ${meta.nativeName} (${meta.code})`);
    });

  // List available locales
  locale
    .command('list')
    .description('List available locales / 列出可用语言')
    .action(() => {
      const locales = getSupportedLocales();
      logInfo('Available locales:');
      for (const loc of locales) {
        const meta = getLocaleMeta(loc);
        const marker = loc === getLocale() ? ' *' : '';
        logInfo(`  ${meta.code.padEnd(6)} - ${meta.nativeName.padEnd(12)} (${meta.name})${marker}`);
      }
    });

  // Set locale
  locale
    .command('set <locale>')
    .description('Set locale / 设置语言')
    .action((localeCode: string) => {
      const locales = getSupportedLocales();

      if (!locales.includes(localeCode as SupportedLocale)) {
        logError(`Locale "${localeCode}" not supported. Use "locale list" to see available locales.`);
        process.exit(1);
      }

      setLocale(localeCode as SupportedLocale);
      saveLocale(localeCode as SupportedLocale);

      const meta = getLocaleMeta(localeCode as SupportedLocale);
      logInfo(`Locale set to: ${meta.nativeName} (${meta.code})`);
    });

  // Detect locale
  locale
    .command('detect')
    .description('Detect locale from system / 检测系统语言')
    .action(() => {
      const detected = detectLocale({
        url: true,
        storage: true,
        navigator: true,
      });
      const meta = getLocaleMeta(detected);
      logInfo(`Detected locale: ${meta.nativeName} (${meta.code})`);
    });

  // Default action
  locale.action(() => {
    const current = getLocale();
    const meta = getLocaleMeta(current);
    logInfo(`Current locale: ${meta.nativeName} (${meta.code})`);
    logInfo(`Use "locale list" to see available locales.`);
  });
}

/**
 * Initialize i18n for CLI
 * @zh 初始化CLI的i18n
 */
export function initLocaleCli(): void {
  initI18n();

  // Auto-detect and set locale
  const detected = detectLocale({
    url: true,
    storage: true,
    navigator: true,
  });

  setLocale(detected);

  logDebug(`CLI i18n initialized with locale: ${detected}`);
}
