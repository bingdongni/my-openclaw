/**
 * @file PhaseManager.ts
 * @description Dynamic Phase Management and Role Shifting Engine
 * @zh 动态阶段管理与角色转换引擎
 * 
 * ============================================================================
 * ARCHITECTURE: Phase Manager
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                         PhaseManager                                   │
 * │                                                                      │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │                    Task Lifecycle                                 │ │
 │  │                                                                  │ │
 │  │   ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐   │ │
 │  │   │PLANNING │───►│EXECUTING│───►│REVIEWING│───►│DEBATING │   │ │
 │  │   └────┬────┘    └────┬────┘    └────┬────┘    └────┬────┘   │ │
 │  │        │               │               │               │         │ │
 │  │        └───────────────┼───────────────┼───────────────┘         │ │
 │  │                        ▼               ▼                         │ │
 │  │                 ┌────────────┐   ┌────────────┐                 │ │
 │  │                 │CONSOLIDATING│◄──│ COMPLETED │                 │ │
 │  │                 └────────────┘   └────────────┘                 │ │
 │  │                                                                  │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
 │                              │                                        │
 │                              ▼                                        │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │                    Role Shifting                                  │ │
 │  │                                                                  │ │
 │  │   EXECUTING: "code_writer" ──────► REVIEWING: "critic"          │ │
 │  │        │                                     │                   │ │
 │  │        │  System Prompt Swap                 │                   │ │
 │  │        ▼                                     ▼                   │ │
 │  │   "Write clean code"                   "Find all bugs"          │ │
 │  │                                                                  │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
 │                                                                      │
 └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const phaseManager = new PhaseManager({
 *   phases: ['PLANNING', 'EXECUTING', 'REVIEWING', 'CONSOLIDATING'],
 *   defaultTransitions: true,
 * });
 * 
 * // Initialize agents with phase-specific roles
 * await phaseManager.initializeAgents(blueprint, agents);
 * 
 * // Transition to next phase
 * await phaseManager.transitionTo('EXECUTING');
 * 
 * // Get agents for current phase
 * const executors = phaseManager.getAgentsForPhase('executor');
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../../logger.js';
import type { PhaseType, PhaseTransition, PhaseRoleMapping, BlueprintAgent } from './types.js';
import { PhaseTypeSchema, PhaseTransitionSchema } from './types.js';

// ============================================================================
// Default Role Templates
// ============================================================================

const DEFAULT_ROLE_SHIFTS: PhaseRoleMapping = {
  PLANNING: {
    executor: {
      newRole: 'planner',
      newSystemPrompt: 'You are now in PLANNING phase. Your role is to analyze the task and create a detailed execution plan. Break down the task into clear, actionable steps with dependencies.',
      newTools: ['calculator'],
    },
    reviewer: {
      newRole: 'observer',
      newSystemPrompt: 'You are now in PLANNING phase. Your role is to observe the planning process and identify any gaps in the plan.',
      newTools: [],
    },
    critic: {
      newRole: 'researcher',
      newSystemPrompt: 'You are now in PLANNING phase. Your role is to research and gather information needed for the task.',
      newTools: ['web_search'],
    },
  },
  EXECUTING: {
    planner: {
      newRole: 'observer',
      newSystemPrompt: 'You are now in EXECUTING phase. Your role is to monitor the execution progress and track metrics.',
      newTools: [],
    },
    coordinator: {
      newRole: 'coordinator',
      newSystemPrompt: 'You are now in EXECUTING phase. Your role is to orchestrate the execution, delegate tasks, and ensure progress.',
      newTools: [],
    },
    generator: {
      newRole: 'executor',
      newSystemPrompt: 'You are now in EXECUTING phase. Your role is to execute the planned tasks and produce outputs.',
      newTools: ['calculator', 'web_search'],
    },
  },
  REVIEWING: {
    executor: {
      newRole: 'reviewer',
      newSystemPrompt: 'You are now in REVIEWING phase. Your role is to review outputs for quality and completeness. Be thorough and constructive.',
      newTools: [],
    },
    generator: {
      newRole: 'validator',
      newSystemPrompt: 'You are now in REVIEWING phase. Your role is to validate outputs against requirements and specifications.',
      newTools: ['calculator'],
    },
    critic: {
      newRole: 'critic',
      newSystemPrompt: 'You are now in REVIEWING phase. Your role is to provide critical feedback on outputs. Challenge assumptions and find flaws.',
      newTools: ['web_search'],
    },
  },
  DEBATING: {
    reviewer: {
      newRole: 'critic',
      newSystemPrompt: 'You are now in DEBATING phase. Your role is to provide adversarial critique. Be relentless in finding flaws.',
      newTools: ['web_search'],
    },
    validator: {
      newRole: 'generator',
      newSystemPrompt: 'You are now in DEBATING phase. Your role is to defend your outputs and propose improvements.',
      newTools: ['calculator'],
    },
    critic: {
      newRole: 'critic',
      newSystemPrompt: 'You are now in DEBATING phase. Your role is to challenge everything. No output is perfect.',
      newTools: ['web_search'],
    },
  },
  CONSOLIDATING: {
    critic: {
      newRole: 'synthesizer',
      newSystemPrompt: 'You are now in CONSOLIDATING phase. Your role is to synthesize all inputs into a coherent final output.',
      newTools: [],
    },
    validator: {
      newRole: 'synthesizer',
      newSystemPrompt: 'You are now in CONSOLIDATING phase. Your role is to combine validated outputs into the final deliverable.',
      newTools: [],
    },
    researcher: {
      newRole: 'synthesizer',
      newSystemPrompt: 'You are now in CONSOLIDATING phase. Your role is to integrate research findings into the final output.',
      newTools: ['web_search'],
    },
  },
  COMPLETED: {},
};

// ============================================================================
// Phase Manager Class
// ============================================================================

/**
 * Dynamic Phase Management and Role Shifting Engine
 * @zh 动态阶段管理与角色转换引擎
 */
export class PhaseManager {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly phases: PhaseType[];
  private transitions: PhaseTransition[];
  private roleShifts: PhaseRoleMapping;
  private currentPhase: PhaseType;
  private phaseHistory: Array<{ phase: PhaseType; timestamp: number; reason?: string }>;
  private readonly enableLogging: boolean;

  // Agent state management
  private agentStates: Map<string, {
    originalRole: string;
    currentRole: string;
    originalPrompt: string;
    currentPrompt: string;
    originalTools: string[];
    currentTools: string[];
    phaseAssignments: Map<PhaseType, string>;
  }> = new Map();

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new Phase Manager
   * @zh 创建新的阶段管理器
   * 
   * @param config - Configuration
   */
  constructor(config?: {
    phases?: PhaseType[];
    transitions?: PhaseTransition[];
    roleShifts?: PhaseRoleMapping;
    enableLogging?: boolean;
  }) {
    this.phases = config?.phases || [
      'PLANNING',
      'EXECUTING', 
      'REVIEWING',
      'DEBATING',
      'CONSOLIDATING',
      'COMPLETED',
    ];

    this.transitions = config?.transitions || this.buildDefaultTransitions();
    this.roleShifts = config?.roleShifts || DEFAULT_ROLE_SHIFTS;
    this.currentPhase = this.phases[0];
    this.phaseHistory = [{
      phase: this.currentPhase,
      timestamp: Date.now(),
      reason: 'Initial phase',
    }];
    this.enableLogging = config?.enableLogging ?? true;

    this.log(`[PhaseManager] Initialized with phases: ${this.phases.join(' → ')}`);
  }

  // ===========================================================================
  // Public Methods
  // ===========================================================================

  /**
   * Get current phase
   * @zh 获取当前阶段
   */
  getCurrentPhase(): PhaseType {
    return this.currentPhase;
  }

  /**
   * Get phase history
   * @zh 获取阶段历史
   */
  getPhaseHistory(): Array<{ phase: PhaseType; timestamp: number; reason?: string }> {
    return [...this.phaseHistory];
  }

  /**
   * Get available transitions from current phase
   * @zh 获取当前阶段可用的转换
   */
  getAvailableTransitions(): PhaseTransition[] {
    return this.transitions.filter(t => t.from === this.currentPhase);
  }

  /**
   * Transition to a new phase
   * @zh 转换到新阶段
   * 
   * @param targetPhase - Target phase
   * @param reason - Optional reason
   */
  async transitionTo(targetPhase: PhaseType, reason?: string): Promise<void> {
    // Validate transition
    const validTransition = this.transitions.find(
      t => t.from === this.currentPhase && t.to === targetPhase
    );

    if (!validTransition) {
      throw new Error(
        `Invalid transition: ${this.currentPhase} → ${targetPhase}. ` +
        `Available: ${this.getAvailableTransitions().map(t => t.to).join(', ')}`
      );
    }

    const previousPhase = this.currentPhase;
    this.currentPhase = targetPhase;

    this.log(`   Phase transition: ${previousPhase} → ${targetPhase}${reason ? ` (${reason})` : ''}`);

    // Record history
    this.phaseHistory.push({
      phase: targetPhase,
      timestamp: Date.now(),
      reason,
    });

    // Apply role shifts
    await this.applyRoleShifts(previousPhase, targetPhase);
  }

  /**
   * Register agent for tracking
   * @zh 注册智能体进行跟踪
   * 
   * @param agentId - Agent ID
   * @param blueprint - Agent blueprint
   */
  registerAgent(agentId: string, blueprint: BlueprintAgent): void {
    this.agentStates.set(agentId, {
      originalRole: blueprint.role,
      currentRole: blueprint.role,
      originalPrompt: blueprint.systemPrompt,
      currentPrompt: blueprint.systemPrompt,
      originalTools: blueprint.tools,
      currentTools: blueprint.tools,
      phaseAssignments: new Map(),
    });

    this.log(`   Registered agent: ${agentId} as ${blueprint.role}`);
  }

  /**
   * Unregister agent
   * @zh 注销智能体
   */
  unregisterAgent(agentId: string): boolean {
    const deleted = this.agentStates.delete(agentId);
    if (deleted) {
      this.log(`   Unregistered agent: ${agentId}`);
    }
    return deleted;
  }

  /**
   * Get agents by role in current phase
   * @zh 获取当前阶段中特定角色的智能体
   * 
   * @param role - Role to filter
   */
  getAgentsByRole(role: string): string[] {
    const agents: string[] = [];

    for (const [agentId, state] of this.agentStates) {
      if (state.currentRole === role) {
        agents.push(agentId);
      }
    }

    return agents;
  }

  /**
   * Get current role of an agent
   * @zh 获取智能体当前角色
   */
  getAgentRole(agentId: string): string | undefined {
    return this.agentStates.get(agentId)?.currentRole;
  }

  /**
   * Get current system prompt for an agent
   * @zh 获取智能体当前系统提示词
   */
  getAgentPrompt(agentId: string): string | undefined {
    return this.agentStates.get(agentId)?.currentPrompt;
  }

  /**
   * Get current tools for an agent
   * @zh 获取智能体当前可用工具
   */
  getAgentTools(agentId: string): string[] {
    return this.agentStates.get(agentId)?.currentTools || [];
  }

  /**
   * Reset agent to original role
   * @zh 重置智能体到原始角色
   * 
   * @param agentId - Agent ID
   */
  resetAgent(agentId: string): void {
    const state = this.agentStates.get(agentId);
    if (!state) return;

    state.currentRole = state.originalRole;
    state.currentPrompt = state.originalPrompt;
    state.currentTools = state.originalTools;

    this.log(`   Reset agent ${agentId} to original role: ${state.originalRole}`);
  }

  /**
   * Reset all agents
   * @zh 重置所有智能体
   */
  resetAllAgents(): void {
    for (const agentId of this.agentStates.keys()) {
      this.resetAgent(agentId);
    }
  }

  /**
   * Add custom transition rule
   * @zh 添加自定义转换规则
   * 
   * @param transition - Transition definition
   */
  addTransition(transition: Omit<PhaseTransition, 'from'> & { from: PhaseType }): void {
    this.transitions.push(PhaseTransitionSchema.parse(transition));
    this.log(`   Added transition: ${transition.from} → ${transition.to}`);
  }

  /**
   * Check if can transition to target phase
   * @zh 检查是否可以转换到目标阶段
   */
  canTransitionTo(targetPhase: PhaseType): boolean {
    return this.transitions.some(
      t => t.from === this.currentPhase && t.to === targetPhase
    );
  }

  /**
   * Force transition (bypass validation)
   * @zh 强制转换（绕过验证）
   * 
   * @param targetPhase - Target phase
   * @param reason - Reason
   */
  forceTransition(targetPhase: PhaseType, reason?: string): void {
    const previousPhase = this.currentPhase;
    this.currentPhase = targetPhase;

    this.phaseHistory.push({
      phase: targetPhase,
      timestamp: Date.now(),
      reason: reason || 'forced',
    });

    this.log(`   ⚠️ Forced transition: ${previousPhase} → ${targetPhase}`);
  }

  /**
   * Get phase metadata
   * @zh 获取阶段元数据
   */
  getPhaseMetadata(): {
    current: PhaseType;
    total: number;
    progress: number;
    next: PhaseType | null;
    history: typeof this.phaseHistory;
  } {
    const currentIndex = this.phases.indexOf(this.currentPhase);
    const next = currentIndex < this.phases.length - 1 
      ? this.phases[currentIndex + 1] 
      : null;

    return {
      current: this.currentPhase,
      total: this.phases.length,
      progress: (currentIndex / (this.phases.length - 1)) * 100,
      next,
      history: this.phaseHistory,
    };
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  /**
   * Build default transitions
   * @zh 构建默认转换
   */
  private buildDefaultTransitions(): PhaseTransition[] {
    const transitions: PhaseTransition[] = [];

    for (let i = 0; i < this.phases.length - 1; i++) {
      transitions.push({
        from: this.phases[i],
        to: this.phases[i + 1],
        condition: 'always',
      });
    }

    return transitions;
  }

  /**
   * Apply role shifts when transitioning phases
   * @zh 转换阶段时应用角色转换
   */
  private async applyRoleShifts(fromPhase: PhaseType, toPhase: PhaseType): Promise<void> {
    const shifts = this.roleShifts[toPhase];
    if (!shifts) {
      this.log(`   No role shifts defined for phase: ${toPhase}`);
      return;
    }

    this.log(`   Applying role shifts for ${toPhase}`);

    for (const [agentId, state] of this.agentStates) {
      const shift = shifts[state.currentRole];
      
      if (shift) {
        state.currentRole = shift.newRole;
        state.currentPrompt = shift.newSystemPrompt;
        
        if (shift.newTools) {
          state.currentTools = shift.newTools;
        }

        this.log(`      ${agentId}: ${state.originalRole} → ${shift.newRole}`);
      }
    }
  }

  private log(message: string): void {
    if (this.enableLogging) {
      logInfo(message);
    }
  }

  private logWarn(message: string): void {
    if (this.enableLogging) {
      logWarn(message);
    }
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a new Phase Manager
 * @zh 创建新的阶段管理器
 */
export function createPhaseManager(config?: {
  phases?: PhaseType[];
  transitions?: PhaseTransition[];
  roleShifts?: PhaseRoleMapping;
  enableLogging?: boolean;
}): PhaseManager {
  return new PhaseManager(config);
}

// ============================================================================
// Export
// ============================================================================

export {
  PhaseManager,
  createPhaseManager,
};
