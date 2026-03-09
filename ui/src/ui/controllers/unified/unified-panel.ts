/**
 * @file unified-panel.ts
 * @description Unified Management Panel Controller
 * @zh 统一管理面板控制器
 */

import { t, getLocale, setLocale, getSupportedLocales, type SupportedLocale } from '../i18n/index.js';
import type { IconName } from '../icons.js';

// ============================================================================
// Types / 类型定义
// ============================================================================

export interface NavItem {
  id: string;
  labelKey: string;
  icon: IconName;
  badge?: number;
  category: 'chat' | 'control' | 'agent' | 'settings' | 'tools';
}

export interface ActionItem {
  id: string;
  labelKey: string;
  icon: IconName;
  action: () => void | Promise<void>;
  requires?: string[];
  disabled?: boolean;
}

export interface ModalConfig {
  title: string;
  content: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closable?: boolean;
}

export interface ToastConfig {
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  duration?: number;
}

// ============================================================================
// Navigation / 导航
// ============================================================================

export const UNIFIED_NAV_ITEMS: NavItem[] = [
  // Chat / 聊天
  { id: 'chat', labelKey: 'nav.chat', icon: 'chat', category: 'chat' },

  // Control / 控制
  { id: 'overview', labelKey: 'nav.overview', icon: 'home', category: 'control' },
  { id: 'channels', labelKey: 'nav.channels', icon: 'channel', category: 'control' },
  { id: 'sessions', labelKey: 'nav.sessions', icon: 'session', category: 'control' },
  { id: 'usage', labelKey: 'nav.usage', icon: 'chart', category: 'control' },
  { id: 'cron', labelKey: 'nav.cron', icon: 'clock', category: 'control' },

  // Agent / 代理
  { id: 'agents', labelKey: 'nav.agents', icon: 'bot', category: 'agent' },
  { id: 'skills', labelKey: 'nav.skills', icon: 'skill', category: 'agent' },
  { id: 'nodes', labelKey: 'nav.nodes', icon: 'nodes', category: 'agent' },

  // Tools / 工具
  { id: 'mcp', labelKey: 'nav.mcp', icon: 'plugin', category: 'tools' },
  { id: 'api', labelKey: 'nav.api', icon: 'api', category: 'tools' },
  { id: 'exec', labelKey: 'nav.exec', icon: 'terminal', category: 'tools' },

  // Settings / 设置
  { id: 'config', labelKey: 'nav.config', icon: 'config', category: 'settings' },
  { id: 'language', labelKey: 'nav.language', icon: 'globe', category: 'settings' },
  { id: 'logs', labelKey: 'nav.logs', icon: 'log', category: 'settings' },
  { id: 'debug', labelKey: 'nav.debug', icon: 'debug', category: 'settings' },
];

export function getNavItemsByCategory(category: NavItem['category']): NavItem[] {
  return UNIFIED_NAV_ITEMS.filter((item) => item.category === category);
}

export function getNavItem(id: string): NavItem | undefined {
  return UNIFIED_NAV_ITEMS.find((item) => item.id === id);
}

// ============================================================================
// Panel State / 面板状态
// ============================================================================

export interface UnifiedPanelState {
  activeTab: string;
  sidebarCollapsed: boolean;
  modal: ModalConfig | null;
  toasts: ToastConfig[];
  loading: boolean;
  theme: 'light' | 'dark' | 'system';
  locale: SupportedLocale;
}

let state: UnifiedPanelState = {
  activeTab: 'chat',
  sidebarCollapsed: false,
  modal: null,
  toasts: [],
  loading: false,
  theme: 'system',
  locale: 'en',
};

const listeners: Set<(state: UnifiedPanelState) => void> = new Set();

export function getPanelState(): UnifiedPanelState {
  return { ...state };
}

export function subscribePanelState(callback: (state: UnifiedPanelState) => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notifyStateChange() {
  const currentState = getPanelState();
  listeners.forEach((callback) => callback(currentState));
}

export function setActiveTab(tab: string): void {
  state = { ...state, activeTab: tab };
  notifyStateChange();
}

export function toggleSidebar(): void {
  state = { ...state, sidebarCollapsed: !state.sidebarCollapsed };
  notifyStateChange();
}

export function setTheme(theme: UnifiedPanelState['theme']): void {
  state = { ...state, theme };
  applyTheme(theme);
  notifyStateChange();
}

export function setPanelLocale(locale: SupportedLocale): void {
  setLocale(locale);
  state = { ...state, locale };
  notifyStateChange();
}

function applyTheme(theme: UnifiedPanelState['theme']): void {
  let effectiveTheme = theme;
  if (theme === 'system') {
    effectiveTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effectiveTheme);
}

// ============================================================================
// Modal / 模态框
// ============================================================================

export function openModal(config: ModalConfig): void {
  state = { ...state, modal: config };
  notifyStateChange();
}

export function closeModal(): void {
  state = { ...state, modal: null };
  notifyStateChange();
}

export function showLoading(loading: boolean): void {
  state = { ...state, loading };
  notifyStateChange();
}

// ============================================================================
// Toast / 通知
// ============================================================================

let toastId = 0;

export function showToast(config: ToastConfig): void {
  const id = ++toastId;
  const toast: ToastConfig & { id: number } = { ...config, id };

  state = {
    ...state,
    toasts: [...state.toasts, toast],
  };
  notifyStateChange();

  // Auto remove after duration
  const duration = config.duration ?? 5000;
  if (duration > 0) {
    setTimeout(() => {
      removeToast(id);
    }, duration);
  }
}

export function removeToast(id: number): void {
  state = {
    ...state,
    toasts: state.toasts.filter((t) => (t as any).id !== id),
  };
  notifyStateChange();
}

export function showSuccessToast(title: string, message?: string): void {
  showToast({ type: 'success', title, message });
}

export function showErrorToast(title: string, message?: string): void {
  showToast({ type: 'error', title, message, duration: 8000 });
}

export function showWarningToast(title: string, message?: string): void {
  showToast({ type: 'warning', title, message });
}

export function showInfoToast(title: string, message?: string): void {
  showToast({ type: 'info', title, message });
}

// ============================================================================
// Language Panel / 语言面板
// ============================================================================

export interface LanguageOption {
  code: SupportedLocale;
  name: string;
  nativeName: string;
}

export function getLanguageOptions(): LanguageOption[] {
  const locales = getSupportedLocales();
  return locales.map((code) => ({
    code,
    name: getLanguageName(code),
    nativeName: getLanguageNativeName(code),
  }));
}

function getLanguageName(locale: SupportedLocale): string {
  const names: Record<SupportedLocale, string> = {
    en: 'English',
    'zh-CN': 'Chinese (Simplified)',
    'zh-TW': 'Chinese (Traditional)',
    ru: 'Russian',
    fr: 'French',
    pt: 'Portuguese',
    es: 'Spanish',
    de: 'German',
    ja: 'Japanese',
    ko: 'Korean',
  };
  return names[locale] || locale;
}

function getLanguageNativeName(locale: SupportedLocale): string {
  const names: Record<SupportedLocale, string> = {
    en: 'English',
    'zh-CN': '简体中文',
    'zh-TW': '繁體中文',
    ru: 'Русский',
    fr: 'Français',
    pt: 'Português',
    es: 'Español',
    de: 'Deutsch',
    ja: '日本語',
    ko: '한국어',
  };
  return names[locale] || locale;
}

// ============================================================================
// MCP Server Panel / MCP服务器面板
// ============================================================================

export interface MCPServer {
  id: string;
  name: string;
  type: 'stdio' | 'sse' | 'http';
  status: 'connected' | 'disconnected' | 'connecting' | 'error';
  config: Record<string, any>;
  lastError?: string;
}

export interface MCPActionHandlers {
  onAdd: (server: Omit<MCPServer, 'id' | 'status'>) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onConnect: (id: string) => Promise<void>;
  onDisconnect: (id: string) => Promise<void>;
  onTest: (id: string) => Promise<boolean>;
}

let mcpServers: MCPServer[] = [];
let mcpActionHandlers: MCPActionHandlers | null = null;

export function setMCPServers(servers: MCPServer[]): void {
  mcpServers = servers;
}

export function getMCPServers(): MCPServer[] {
  return [...mcpServers];
}

export function registerMCPActionHandlers(handlers: MCPActionHandlers): void {
  mcpActionHandlers = handlers;
}

export async function addMCPServer(server: Omit<MCPServer, 'id' | 'status'>): Promise<void> {
  if (!mcpActionHandlers?.onAdd) return;

  const newServer: MCPServer = {
    ...server,
    id: crypto.randomUUID(),
    status: 'disconnected',
  };

  mcpServers = [...mcpServers, newServer];

  try {
    await mcpActionHandlers.onAdd(server);
    showSuccessToast(t('mcp.serverAdded'), server.name);
  } catch (error) {
    mcpServers = mcpServers.filter((s) => s.id !== newServer.id);
    showErrorToast(t('mcp.addFailed'), String(error));
    throw error;
  }
}

export async function removeMCPServer(id: string): Promise<void> {
  if (!mcpActionHandlers?.onRemove) return;

  const server = mcpServers.find((s) => s.id === id);
  if (!server) return;

  mcpServers = mcpServers.filter((s) => s.id !== id);

  try {
    await mcpActionHandlers.onRemove(id);
    showSuccessToast(t('mcp.serverRemoved'), server.name);
  } catch (error) {
    mcpServers = [...mcpServers, server];
    showErrorToast(t('mcp.removeFailed'), String(error));
    throw error;
  }
}

export async function connectMCPServer(id: string): Promise<void> {
  if (!mcpActionHandlers?.onConnect) return;

  const server = mcpServers.find((s) => s.id === id);
  if (!server) return;

  updateMCPServerStatus(id, 'connecting');

  try {
    await mcpActionHandlers.onConnect(id);
    updateMCPServerStatus(id, 'connected');
    showSuccessToast(t('mcp.connected'), server.name);
  } catch (error) {
    updateMCPServerStatus(id, 'error', String(error));
    showErrorToast(t('mcp.connectFailed'), String(error));
    throw error;
  }
}

export async function disconnectMCPServer(id: string): Promise<void> {
  if (!mcpActionHandlers?.onDisconnect) return;

  const server = mcpServers.find((s) => s.id === id);
  if (!server) return;

  updateMCPServerStatus(id, 'disconnected');

  try {
    await mcpActionHandlers.onDisconnect(id);
    showSuccessToast(t('mcp.disconnected'), server.name);
  } catch (error) {
    showErrorToast(t('mcp.disconnectFailed'), String(error));
    throw error;
  }
}

function updateMCPServerStatus(
  id: string,
  status: MCPServer['status'],
  lastError?: string
): void {
  mcpServers = mcpServers.map((s) =>
    s.id === id ? { ...s, status, lastError } : s
  );
}

// ============================================================================
// Skills Panel / 技能面板
// ============================================================================

export interface SkillItem {
  id: string;
  name: string;
  description: string;
  status: 'enabled' | 'disabled' | 'error';
  version?: string;
  author?: string;
  tags: string[];
}

let skills: SkillItem[] = [];

export function setSkills(items: SkillItem[]): void {
  skills = items;
}

export function getSkills(): SkillItem[] {
  return [...skills];
}

export function getEnabledSkills(): SkillItem[] {
  return skills.filter((s) => s.status === 'enabled');
}

export function getDisabledSkills(): SkillItem[] {
  return skills.filter((s) => s.status === 'disabled');
}

export async function toggleSkill(id: string): Promise<void> {
  const skill = skills.find((s) => s.id === id);
  if (!skill) return;

  const newStatus = skill.status === 'enabled' ? 'disabled' : 'enabled';

  skills = skills.map((s) =>
    s.id === id ? { ...s, status: newStatus } : s
  );

  showSuccessToast(
    newStatus === 'enabled' ? t('skills.enabled') : t('skills.disabled'),
    skill.name
  );
}

// ============================================================================
// API Keys Panel / API密钥面板
// ============================================================================

export interface APIProvider {
  id: string;
  name: string;
  type: 'openai' | 'anthropic' | 'google' | 'github' | 'custom';
  status: 'configured' | 'missing' | 'error';
  key?: string;
  baseUrl?: string;
  models: string[];
}

let apiProviders: APIProvider[] = [];

export function setAPIProviders(providers: APIProvider[]): void {
  apiProviders = providers;
}

export function getAPIProviders(): APIProvider[] {
  return [...apiProviders];
}

export function getConfiguredProviders(): APIProvider[] {
  return apiProviders.filter((p) => p.status === 'configured');
}

export function getMissingProviders(): APIProvider[] {
  return apiProviders.filter((p) => p.status === 'missing');
}

export async function configureAPIProvider(
  id: string,
  config: { key: string; baseUrl?: string }
): Promise<void> {
  const provider = apiProviders.find((p) => p.id === id);
  if (!provider) return;

  apiProviders = apiProviders.map((p) =>
    p.id === id ? { ...p, ...config, status: 'configured' as const } : p
  );

  showSuccessToast(t('config.saved'), provider.name);
}

// ============================================================================
// Initialize / 初始化
// ============================================================================

export function initUnifiedPanel(): void {
  // Initialize theme
  const savedTheme = localStorage.getItem('openclaw-theme') as UnifiedPanelState['theme'] | null;
  if (savedTheme) {
    setTheme(savedTheme);
  }

  // Initialize locale
  const savedLocale = localStorage.getItem('openclaw-locale') as SupportedLocale | null;
  if (savedLocale) {
    setPanelLocale(savedLocale);
  }

  // Listen for system theme changes
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.theme === 'system') {
      applyTheme('system');
    }
  });

  // Subscribe to locale changes
  setLocale(state.locale);
}

// Re-export i18n functions
export { t, getLocale, type SupportedLocale };
