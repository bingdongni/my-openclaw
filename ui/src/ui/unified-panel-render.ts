/**
 * @file unified-panel-render.ts
 * @description Unified Panel Rendering Functions
 * @zh 统一管理面板渲染函数
 */

import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { t, type SupportedLocale } from '../i18n/index.js';
import {
  getPanelState,
  setActiveTab,
  toggleSidebar,
  setTheme,
  setPanelLocale,
  openModal,
  closeModal,
  showToast,
  getMCPServers,
  getLanguageOptions,
  disconnectMCPServer,
  removeMCPServer,
  type MCPServer,
  type LanguageOption,
  type ToastConfig,
} from './controllers/unified/unified-panel.js';
import type { IconName } from './icons.js';

// ============================================================================
// Icon Helper / 图标助手
// ============================================================================

export function renderIcon(icon: IconName, className = ''): TemplateResult {
  const icons: Record<IconName, string> = {
    chat: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
    home: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9,22 9,12 15,12 15,22"></polyline></svg>',
    channel: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>',
    session: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>',
    chart: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>',
    clock: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12,6 12,12 16,14"></polyline></svg>',
    bot: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"></rect><circle cx="12" cy="5" r="2"></circle><path d="M12 7v4"></path><line x1="8" y1="16" x2="8" y2="16"></line><line x1="16" y1="16" x2="16" y2="16"></line></svg>',
    skill: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 21.02 7,14.5.82,14 2,9.27 8.91,8.26"></polygon></svg>',
    nodes: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"></circle><line x1="12" y1="8" x2="12" y2="12"></line><circle cx="12" cy="16" r="3"></circle><path d="M12 12h.01"></path></svg>',
    plugin: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>',
    api: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16,18 22,12 16,6"></polyline><polyline points="8,6 2,12 8,18"></polyline></svg>',
    terminal: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4,17 10,11 4,5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line></svg>',
    config: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
    globe: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>',
    log: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14,2 14,8 20,8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10,9 9,9 8,9"></polyline></svg>',
    debug: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l16 16"></path><path d="M4 20l16-16"></path><path d="m4 20-2 2"></path><path d="m20 4 2 2"></path></svg>',
    menu: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>',
    plus: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
    search: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
    close: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    check: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20,6 9,17 4,12"></polyline></svg>',
    chevronDown: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6,9 12,15 18,9"></polyline></svg>',
    chevronLeft: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15,18 9,12 15,6"></polyline></svg>',
    chevronRight: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9,18 15,12 9,6"></polyline></svg>',
    settings: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
    trash: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3,6 5,6 21,6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>',
    refresh: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23,4 23,10 17,10"></polyline><polyline points="1,20 1,14 7,14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>',
    sun: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
    moon: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
  };

  return html`<span class="nav-icon" .innerHTML=${icons[icon] || ''}></span>`;
}

// ============================================================================
// Navigation / 导航渲染
// ============================================================================

interface NavSection {
  title: string;
  items: Array<{
    id: string;
    label: string;
    icon: IconName;
    badge?: number;
  }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'nav.category.chat',
    items: [{ id: 'chat', label: 'nav.chat', icon: 'chat' }],
  },
  {
    title: 'nav.category.control',
    items: [
      { id: 'overview', label: 'nav.overview', icon: 'home' },
      { id: 'channels', label: 'nav.channels', icon: 'channel' },
      { id: 'sessions', label: 'nav.sessions', icon: 'session' },
      { id: 'usage', label: 'nav.usage', icon: 'chart' },
      { id: 'cron', label: 'nav.cron', icon: 'clock' },
    ],
  },
  {
    title: 'nav.category.agent',
    items: [
      { id: 'agents', label: 'nav.agents', icon: 'bot' },
      { id: 'skills', label: 'nav.skills', icon: 'skill' },
      { id: 'nodes', label: 'nav.nodes', icon: 'nodes' },
    ],
  },
  {
    title: 'nav.category.tools',
    items: [
      { id: 'mcp', label: 'nav.mcp', icon: 'plugin' },
      { id: 'api', label: 'nav.api', icon: 'api' },
      { id: 'exec', label: 'nav.exec', icon: 'terminal' },
    ],
  },
  {
    title: 'nav.category.settings',
    items: [
      { id: 'config', label: 'nav.config', icon: 'config' },
      { id: 'language', label: 'nav.language', icon: 'globe' },
      { id: 'logs', label: 'nav.logs', icon: 'log' },
      { id: 'debug', label: 'nav.debug', icon: 'debug' },
    ],
  },
];

export function renderSidebar(): TemplateResult {
  const state = getPanelState();
  const collapsed = state.sidebarCollapsed;

  return html`
    <aside class="unified-panel-sidebar ${collapsed ? 'collapsed' : ''}">
      <div class="sidebar-header">
        <div class="sidebar-logo">
          <div class="sidebar-logo-icon">OC</div>
          <span class="sidebar-logo-text">OpenClaw</span>
        </div>
        <button class="sidebar-toggle" @click=${toggleSidebar}>
          ${renderIcon(collapsed ? 'chevronRight' : 'chevronLeft')}
        </button>
      </div>

      <nav class="sidebar-nav">
        ${NAV_SECTIONS.map(
          (section) => html`
            <div class="nav-section">
              <div class="nav-section-title">${t(section.title)}</div>
              ${section.items.map(
                (item) => html`
                  <a
                    class="nav-item ${state.activeTab === item.id ? 'active' : ''}"
                    @click=${() => setActiveTab(item.id)}
                  >
                    ${renderIcon(item.icon)}
                    <span class="nav-label">${t(item.label)}</span>
                    ${item.badge ? html`<span class="nav-badge">${item.badge}</span>` : ''}
                  </a>
                `
              )}
            </div>
          `
        )}
      </nav>
    </aside>
  `;
}

// ============================================================================
// Header / 头部渲染
// ============================================================================

export function renderHeader(): TemplateResult {
  const state = getPanelState();

  return html`
    <header class="unified-panel-header">
      <div class="header-left">
        <h1 class="header-title">${t(`nav.${state.activeTab}`)}</h1>
      </div>
      <div class="header-right">
        ${renderThemeToggle()}
        ${renderLanguageSelector()}
      </div>
    </header>
  `;
}

function renderThemeToggle(): TemplateResult {
  const state = getPanelState();

  return html`
    <button
      class="header-action"
      @click=${() => {
        const themes: Array<'light' | 'dark' | 'system'> = ['light', 'dark', 'system'];
        const currentIndex = themes.indexOf(state.theme);
        const nextTheme = themes[(currentIndex + 1) % themes.length];
        setTheme(nextTheme);
      }}
      title="Toggle theme"
    >
      ${state.theme === 'light'
        ? renderIcon('moon')
        : state.theme === 'dark'
          ? renderIcon('sun')
          : html`<span>${state.theme}</span>`}
    </button>
  `;
}

function renderLanguageSelector(): TemplateResult {
  const state = getPanelState();
  const languages = getLanguageOptions();
  const currentLang = languages.find((l) => l.code === state.locale);

  return html`
    <div class="language-selector">
      <button class="header-action" @click=${(e: Event) => {
        const dropdown = (e.target as HTMLElement).closest('.language-selector')?.querySelector('.language-dropdown');
        dropdown?.classList.toggle('hidden');
      }}>
        ${renderIcon('globe')}
      </button>
      <div class="language-dropdown hidden">
        ${languages.map(
          (lang) => html`
            <div
              class="language-option ${lang.code === state.locale ? 'active' : ''}"
              @click=${() => {
                setPanelLocale(lang.code);
                localStorage.setItem('openclaw-locale', lang.code);
              }}
            >
              <span class="language-code">${lang.code}</span>
              <span class="language-native">${lang.nativeName}</span>
            </div>
          `
        )}
      </div>
    </div>
  `;
}

// ============================================================================
// MCP Panel / MCP面板渲染
// ============================================================================

export function renderMCPPanel(): TemplateResult {
  const servers = getMCPServers();

  return html`
    <div class="panel-grid">
      ${servers.length === 0
        ? renderEmptyState(
            'nav.mcp',
            'mcp.emptyDescription',
            'plugin',
            () => openModal({ title: 'mcp.addServer', content: 'mcp' })
          )
        : servers.map((server) => renderMCPCard(server))}

      <div class="panel-card" style="cursor: pointer;" @click=${() => openModal({ title: 'mcp.addServer', content: 'mcp' })}>
        <div class="panel-card-icon" style="background: var(--oc-color-bg-subtle);">
          ${renderIcon('plus')}
        </div>
        <h3 class="panel-card-title">${t('mcp.addServer')}</h3>
        <p class="panel-card-description">${t('mcp.addServerDescription')}</p>
      </div>
    </div>
  `;
}

function renderMCPCard(server: MCPServer): TemplateResult {
  const statusColors = {
    connected: 'success',
    disconnected: 'neutral',
    connecting: 'warning',
    error: 'error',
  };

  return html`
    <div class="panel-card">
      <div class="panel-card-header">
        <div>
          <h3 class="panel-card-title">${server.name}</h3>
          <p class="panel-card-description">${server.type}</p>
        </div>
        <span class="oc-badge oc-badge-${statusColors[server.status]}">${t(`mcp.status.${server.status}`)}</span>
      </div>
      <div class="panel-card-actions">
        ${server.status === 'connected'
          ? html`
              <button class="oc-btn oc-btn-secondary oc-btn-sm" @click=${() => disconnectMCPServer(server.id)}>
                ${t('mcp.disconnect')}
              </button>
            `
          : html`
              <button class="oc-btn oc-btn-primary oc-btn-sm" @click=${() => connectMCPServer(server.id)}>
                ${t('mcp.connect')}
              </button>
            `}
        <button class="oc-btn oc-btn-ghost oc-btn-sm" @click=${() => removeMCPServer(server.id)}>
          ${renderIcon('trash')}
        </button>
      </div>
    </div>
  `;
}

// ============================================================================
// Empty State / 空状态
// ============================================================================

function renderEmptyState(
  titleKey: string,
  descriptionKey: string,
  icon: IconName,
  action: () => void
): TemplateResult {
  return html`
    <div class="empty-state">
      <div class="empty-state-icon">${renderIcon(icon)}</div>
      <h3 class="empty-state-title">${t(titleKey)}</h3>
      <p class="empty-state-description">${t(descriptionKey)}</p>
      <button class="oc-btn oc-btn-primary" @click=${action}>
        ${t('common.add')}
      </button>
    </div>
  `;
}

// ============================================================================
// Toast Container / 通知容器
// ============================================================================

export function renderToastContainer(): TemplateResult {
  const state = getPanelState();

  if (state.toasts.length === 0) return html``;

  const icons: Record<ToastConfig['type'], IconName> = {
    success: 'check',
    error: 'close',
    warning: 'warning',
    info: 'info',
  };

  return html`
    <div class="oc-toast-container">
      ${state.toasts.map(
        (toast) => html`
          <div class="oc-toast">
            <span class="oc-toast-icon">${renderIcon(icons[toast.type])}</span>
            <div class="oc-toast-content">
              <div class="oc-toast-title">${toast.title}</div>
              ${toast.message ? html`<div class="oc-toast-message">${toast.message}</div>` : ''}
            </div>
          </div>
        `
      )}
    </div>
  `;
}

// ============================================================================
// Modal / 模态框
// ============================================================================

export function renderModal(): TemplateResult {
  const state = getPanelState();
  if (!state.modal) return html``;

  return html`
    <div class="oc-modal-backdrop" @click=${closeModal}>
      <div class="oc-modal" @click=${(e: Event) => e.stopPropagation()}>
        <div class="oc-modal-header">
          <h2 class="oc-modal-title">${state.modal.title}</h2>
          <button class="header-action" @click=${closeModal}>
            ${renderIcon('close')}
          </button>
        </div>
        <div class="oc-modal-body">
          ${renderModalContent(state.modal.content)}
        </div>
      </div>
    </div>
  `;
}

function renderModalContent(content: string): TemplateResult {
  switch (content) {
    case 'mcp':
      return renderMCPForm();
    default:
      return html`<p>${content}</p>`;
  }
}

function renderMCPForm(): TemplateResult {
  return html`
    <form @submit=${(e: Event) => e.preventDefault()}>
      <div class="oc-form-group">
        <label class="oc-form-label">${t('mcp.serverName')}</label>
        <input type="text" class="oc-input" placeholder="my-mcp-server" />
      </div>
      <div class="oc-form-group">
        <label class="oc-form-label">${t('mcp.serverType')}</label>
        <select class="oc-select">
          <option value="stdio">stdio</option>
          <option value="sse">SSE</option>
          <option value="http">HTTP</option>
        </select>
      </div>
      <div class="oc-form-group">
        <label class="oc-form-label">${t('mcp.command')}</label>
        <input type="text" class="oc-input" placeholder="npx -y @modelcontextprotocol/server-filesystem" />
      </div>
      <div class="form-actions">
        <button class="oc-btn oc-btn-secondary" @click=${closeModal}>${t('common.cancel')}</button>
        <button class="oc-btn oc-btn-primary">${t('common.add')}</button>
      </div>
    </form>
  `;
}

// ============================================================================
// Main Render / 主渲染函数
// ============================================================================

export function renderUnifiedPanel(): TemplateResult {
  return html`
    <div class="unified-panel">
      ${renderSidebar()}
      <main class="unified-panel-main">
        ${renderHeader()}
        <div class="unified-panel-content">
          ${renderContentByTab(getPanelState().activeTab)}
        </div>
      </main>
      ${renderModal()}
      ${renderToastContainer()}
    </div>
  `;
}

function renderContentByTab(tab: string): TemplateResult {
  switch (tab) {
    case 'mcp':
      return renderMCPPanel();
    case 'config':
      return renderConfigPanel();
    case 'language':
      return renderLanguagePanel();
    default:
      return html`<p>${t('common.loading')}...</p>`;
  }
}

function renderConfigPanel(): TemplateResult {
  return html`
    <div class="panel-grid">
      <div class="panel-card">
        <div class="panel-card-header">
          <div class="panel-card-icon">${renderIcon('config')}</div>
        </div>
        <h3 class="panel-card-title">${t('config.title')}</h3>
        <p class="panel-card-description">${t('config.description')}</p>
      </div>
    </div>
  `;
}

function renderLanguagePanel(): TemplateResult {
  const state = getPanelState();
  const languages = getLanguageOptions();

  return html`
    <div class="panel-grid">
      ${languages.map(
        (lang) => html`
          <div
            class="panel-card ${state.locale === lang.code ? 'active' : ''}"
            style="cursor: pointer;"
            @click=${() => {
              setPanelLocale(lang.code);
              localStorage.setItem('openclaw-locale', lang.code);
            }}
          >
            <div class="panel-card-header">
              <div>
                <h3 class="panel-card-title">${lang.nativeName}</h3>
                <p class="panel-card-description">${lang.name}</p>
              </div>
              ${state.locale === lang.code ? renderIcon('check') : ''}
            </div>
          </div>
        `
      )}
    </div>
  `;
}
