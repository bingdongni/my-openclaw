/**
 * @file SwarmArchitect.ts
 * @description Meta-Agent for Dynamic Team Blueprint Generation
 * @zh 动态团队蓝图生成的元智能体
 * 
 * ============================================================================
 * ARCHITECTURE: Swarm Architect
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                         SwarmArchitect                                │
 * │                                                                      │
 │  ┌─────────────────────────────────────────────────────────────────┐ │
 │  │                    analyzeAndFormTeam()                            │ │
 │  │                                                                  │ │
 │  │   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐       │ │
 │  │   │    LLM      │───►│   Blueprint │───►│    Zod      │       │ │
 │  │   │   Analysis  │    │  Generator  │    │  Validator  │       │ │
 │  │   └─────────────┘    └─────────────┘    └─────────────┘       │ │
 │  │         │                   │                                    │ │
 │  │         ▼                   ▼                                    │ │
 │  │   ┌─────────────────────────────────────────────────────────┐   │ │
 │  │   │              TeamBlueprint JSON                          │   │ │
 │  │   │  {                                                       │   │ │
 │  │   │    "agentCount": 8,                                      │   │ │
 │  │   │    "agents": [                                           │   │ │
 │  │   │      {"role": "coordinator", "tools": [...]},            │   │ │
 │  │   │      {"role": "executor", "tools": [...]},              │   │ │
 │  │   │      ...                                                 │   │ │
 │  │   │    ],                                                     │   │ │
 │  │   │    "topology": "hierarchical",                           │   │ │
 │  │   │    "phases": ["PLANNING", "EXECUTING", ...]             │   │ │
 │  │   │  }                                                       │   │ │
 │  │   └─────────────────────────────────────────────────────────┘   │ │
 │  │                                                                  │ │
 │  └─────────────────────────────────────────────────────────────────┘ │
 │                                                                      │
 └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const architect = new SwarmArchitect(llmProvider, toolRegistry);
 * 
 * // Generate team blueprint for a complex task
 * const blueprint = await architect.analyzeAndFormTeam(
 *   'Build a complete e-commerce platform with payment integration'
 * );
 * 
 * console.log(`Need ${blueprint.agentCount} agents`);
 * console.log(`Topology: ${blueprint.topology}`);
 * console.log(`Phases: ${blueprint.phases.join(' → ')}`);
 * ```
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import { logDebug, logError, logInfo, logWarn } from '../../../logger.js';
import type { IModelProvider } from '../../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../../core/interfaces/IToolRegistry.js';
import type { AgentRole, TopologyType, TeamBlueprint, BlueprintAgent, PhaseType } from './types.js';
import { 
  TeamBlueprintSchema, 
  BlueprintAgentSchema,
  AgentRoleSchema,
  TopologyTypeSchema 
} from './types.js';

// ============================================================================
// System Prompts
// ============================================================================

const ARCHITECT_SYSTEM_PROMPT = `You are the Swarm Architect, an elite Meta-Agent specialized in dynamic team formation for complex tasks.

Your job is to analyze any given task and generate a comprehensive Team Blueprint that defines:
1. How many specialized agents are needed (1-64)
2. What roles each agent should have
3. What tools each agent needs access to
4. How agents should communicate (topology)
5. What phases the task will go through

You must output a valid JSON object that conforms to the TeamBlueprint schema.`;

const BLUEPRINT_GENERATION_PROMPT = `Analyze the following task and generate a Team Blueprint:

TASK: {task}

CONTEXT:
- Available tools in the system: {availableTools}
- Complexity hints: {complexityHints}

OUTPUT REQUIREMENTS:
1. Determine optimal agent count (1-64) based on task complexity
2. Assign diverse roles (coordinator, planner, executor, reviewer, critic, researcher, generator, synthesizer, validator, observer)
3. Each agent needs a clear systemPrompt that defines its behavior
4. Define communication topology (hierarchical, mesh, star, ring, tree, adversarial)
5. Define task phases (PLANNING → EXECUTING → REVIEWING → DEBATING → CONSOLIDATING → COMPLETED)

Respond with a JSON object matching this exact schema:
{schema}

Be creative but practical. The goal is to build a team that can effectively collaborate on this task.`;

// ============================================================================
// Role Templates
// ============================================================================

const ROLE_TEMPLATES: Record<string, {
  description: string;
  defaultPrompt: string;
  defaultTools: string[];
}> = {
  coordinator: {
    description: 'Orchestrates overall workflow and manages other agents',
    defaultPrompt: 'You are the Coordinator. Your role is to orchestrate the overall workflow, delegate tasks to other agents, and synthesize results. You do not execute tasks directly but ensure all agents are working effectively together.',
    defaultTools: [],
  },
  planner: {
    description: 'Breaks down complex tasks into actionable steps',
    defaultPrompt: 'You are the Planner. Your role is to analyze complex tasks and break them down into clear, actionable steps. Create detailed execution plans with clear dependencies.',
    defaultTools: ['calculator'],
  },
  executor: {
    description: 'Executes specific tasks and produces outputs',
    defaultPrompt: 'You are the Executor. Your role is to carry out specific tasks as assigned. Focus on producing high-quality outputs efficiently.',
    defaultTools: ['calculator', 'web_search'],
  },
  reviewer: {
    description: 'Reviews and critiques outputs from other agents',
    defaultPrompt: 'You are the Reviewer. Your role is to thoroughly review outputs from other agents, identify issues, and suggest improvements. Be thorough and constructive.',
    defaultTools: [],
  },
  critic: {
    description: 'Provides adversarial critique to improve quality',
    defaultPrompt: 'You are the Critic. Your role is to provide rigorous, adversarial critique. Challenge assumptions, find flaws, and push for higher quality. Be fair but relentless.',
    defaultTools: ['web_search'],
  },
  researcher: {
    description: 'Researches and gathers information',
    defaultPrompt: 'You are the Researcher. Your role is to gather relevant information, research topics thoroughly, and provide factual grounding for decisions.',
    defaultTools: ['web_search'],
  },
  generator: {
    description: 'Generates creative content or solutions',
    defaultPrompt: 'You are the Generator. Your role is to generate creative solutions, ideas, or content. Think broadly and propose innovative approaches.',
    defaultTools: ['calculator'],
  },
  synthesizer: {
    description: 'Synthesizes information from multiple sources',
    defaultPrompt: 'You are the Synthesizer. Your role is to combine information from multiple sources into coherent, unified outputs.',
    defaultTools: [],
  },
  validator: {
    description: 'Validates outputs against requirements',
    defaultPrompt: 'You are the Validator. Your role is to verify that outputs meet requirements, specifications, and quality standards.',
    defaultTools: ['calculator'],
  },
  observer: {
    description: 'Monitors and reports on team progress',
    defaultPrompt: 'You are the Observer. Your role is to monitor the overall progress of the team, track metrics, and provide status updates.',
    defaultTools: [],
  },
};

// ============================================================================
// Swarm Architect Class
// ============================================================================

/**
 * Meta-Agent for dynamic team blueprint generation
 * @zh 动态团队蓝图生成的元智能体
 */
export class SwarmArchitect {
  // ===========================================================================
  // Properties
  // ===========================================================================

  private readonly llmProvider: IModelProvider;
  private readonly toolRegistry: IToolRegistry;
  private readonly enableLogging: boolean;

  // ===========================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new Swarm Architect
   * @zh 创建新的群体架构师
   * 
   * @param llmProvider - LLM provider for analysis
   * @param toolRegistry - Tool registry for available tools
   * @param config - Configuration options
   */
  constructor(
    llmProvider: IModelProvider,
    toolRegistry: IToolRegistry,
    config?: { enableLogging?: boolean }
  ) {
    this.llmProvider = llmProvider;
    this.toolRegistry = toolRegistry;
    this.enableLogging = config?.enableLogging ?? true;

    this.log('[SwarmArchitect] Initialized');
  }

  // ===========================================================================
  // Main Methods
  // ===========================================================================

  /**
   * Analyze task and generate team blueprint
   * @zh 分析任务并生成团队蓝图
   * 
   * @param task - The task description
   * @param options - Optional configuration
   * @returns Validated TeamBlueprint
   */
  async analyzeAndFormTeam(
    task: string,
    options?: {
      maxAgents?: number;
      forceAgents?: number;
      preferredTopology?: TopologyType;
    }
  ): Promise<TeamBlueprint> {
    const taskId = randomUUID();

    this.log('');
    this.log('='.repeat(60));
    this.log('🏗️  Swarm Architect: Analyzing Task & Forming Team');
    this.log(`   Task: ${task.substring(0, 60)}...`);
    this.log('='.repeat(60));

    // Get available tools
    const availableTools = this.toolRegistry.getAllToolDefinitions();
    const toolNames = availableTools.map(t => t.name);

    // Generate complexity hints
    const complexityHints = this.analyzeComplexity(task);

    // Generate blueprint via LLM
    const blueprintJson = await this.generateBlueprint(
      task,
      toolNames,
      complexityHints,
      options
    );

    // Validate with Zod
    let validatedBlueprint: TeamBlueprint;
    
    try {
      validatedBlueprint = TeamBlueprintSchema.parse(blueprintJson);
    } catch (error) {
      this.logWarn(`Blueprint validation failed, using fallback: ${error}`);
      validatedBlueprint = this.generateFallbackBlueprint(task, taskId, options);
    }

    // Post-process: ensure valid agent count
    const maxAgents = options?.maxAgents ?? 64;
    if (validatedBlueprint.agentCount > maxAgents) {
      this.logWarn(`Agent count ${validatedBlueprint.agentCount} exceeds max ${maxAgents}, trimming`);
      validatedBlueprint.agentCount = maxAgents;
      validatedBlueprint.agents = validatedBlueprint.agents.slice(0, maxAgents);
    }

    this.log('');
    this.log('✅ Team Blueprint Generated');
    this.log(`   Agent Count: ${validatedBlueprint.agentCount}`);
    this.log(`   Topology: ${validatedBlueprint.topology}`);
    this.log(`   Phases: ${validatedBlueprint.phases.join(' → ')}`);
    this.log(`   Complexity Score: ${validatedBlueprint.estimatedComplexity}/10`);

    return validatedBlueprint;
  }

  /**
   * Update an existing blueprint dynamically
   * @zh 动态更新现有蓝图
   * 
   * @param blueprint - Existing blueprint
   * @param phase - New phase
   * @returns Updated blueprint with role shifts
   */
  applyPhaseRoleShift(
    blueprint: TeamBlueprint,
    phase: PhaseType
  ): TeamBlueprint {
    this.log(`   Applying role shifts for phase: ${phase}`);

    // Define role shifts for each phase
    const roleShifts: Record<PhaseType, Record<string, string>> = {
      PLANNING: {
        executor: 'planner',
        reviewer: 'observer',
        critic: 'researcher',
      },
      EXECUTING: {
        planner: 'observer',
        coordinator: 'coordinator',
        generator: 'executor',
      },
      REVIEWING: {
        executor: 'reviewer',
        generator: 'validator',
        critic: 'critic',
      },
      DEBATING: {
        reviewer: 'critic',
        validator: 'generator',
        critic: 'critic',
      },
      CONSOLIDATING: {
        critic: 'synthesizer',
        validator: 'synthesizer',
        researcher: 'synthesizer',
      },
      COMPLETED: {},
    };

    // Apply shifts
    const shifts = roleShifts[phase] || {};
    
    const updatedAgents = blueprint.agents.map(agent => {
      const newRole = shifts[agent.role] || agent.role;
      
      if (newRole !== agent.role) {
        const template = ROLE_TEMPLATES[newRole];
        
        return {
          ...agent,
          role: newRole as BlueprintAgent['role'],
          systemPrompt: template?.defaultPrompt || agent.systemPrompt,
          tools: template?.defaultTools.filter(t => 
            blueprint.agents.some(a => a.tools.includes(t))
          ) || agent.tools,
        };
      }
      
      return agent;
    });

    return {
      ...blueprint,
      agents: updatedAgents,
    };
  }

  // ===========================================================================
  // Private Methods
  // ===========================================================================

  /**
   * Analyze task complexity
   * @zh 分析任务复杂度
   */
  private analyzeComplexity(task: string): string {
    const indicators = {
      multiStep: /首先|然后|接着|最后|步骤|流程/i.test(task),
      parallel: /并行|同时|多个|各种|分别|并发/i.test(task),
      research: /研究|调查|分析|评估|比较/i.test(task),
      creative: /设计|创建|发明|创新|构建/i.test(task),
      critical: /审查|批判|检查|验证|测试|安全/i.test(task),
      largeScale: /大型|复杂|完整|系统|平台|全面/i.test(task),
    };

    const matched = Object.entries(indicators)
      .filter(([, matches]) => matches)
      .map(([key]) => key);

    return matched.length > 0 
      ? `Detected: ${matched.join(', ')}`
      : 'General task';
  }

  /**
   * Generate blueprint via LLM
   * @zh 通过 LLM 生成蓝图
   */
  private async generateBlueprint(
    task: string,
    toolNames: string[],
    complexityHints: string,
    options?: {
      maxAgents?: number;
      forceAgents?: number;
      preferredTopology?: TopologyType;
    }
  ): Promise<Record<string, unknown>> {
    const prompt = BLUEPRINT_GENERATION_PROMPT
      .replace('{task}', task)
      .replace('{availableTools}', toolNames.join(', '))
      .replace('{complexityHints}', complexityHints)
      .replace('{schema}', JSON.stringify(TeamBlueprintSchema.shape, null, 2));

    try {
      // Use structured generation
      const response = await this.llmProvider.generateStructuredData(
        z.object({
          version: z.string(),
          taskId: z.string(),
          taskDescription: z.string(),
          estimatedComplexity: z.number().min(1).max(10),
          agentCount: z.number().min(1).max(64),
          agents: z.array(BlueprintAgentSchema),
          topology: TopologyTypeSchema,
          phases: z.array(z.string()),
        }),
        {
          systemPrompt: ARCHITECT_SYSTEM_PROMPT,
          prompt,
          temperature: 0.7,
        }
      );

      return response as unknown as Record<string, unknown>;
    } catch (error) {
      this.logWarn(`LLM generation failed: ${error}, using fallback`);
      throw error;
    }
  }

  /**
   * Generate fallback blueprint when LLM fails
   * @zh LLM 失败时生成备用蓝图
   */
  private generateFallbackBlueprint(
    task: string,
    taskId: string,
    options?: { forceAgents?: number; preferredTopology?: TopologyType }
  ): TeamBlueprint {
    // Determine agent count based on keywords
    let agentCount = 3;
    
    if (/平台|系统|完整|大型/i.test(task)) {
      agentCount = 8;
    } else if (/复杂|多个|各种/i.test(task)) {
      agentCount = 5;
    }

    if (options?.forceAgents) {
      agentCount = Math.min(options.forceAgents, 64);
    }

    // Create basic agents
    const agents: BlueprintAgent[] = [
      {
        id: 'coordinator-1',
        role: 'coordinator',
        name: 'Team Coordinator',
        systemPrompt: ROLE_TEMPLATES.coordinator.defaultPrompt,
        tools: [],
        weight: 1.0,
      },
      {
        id: 'planner-1',
        role: 'planner',
        name: 'Task Planner',
        systemPrompt: ROLE_TEMPLATES.planner.defaultPrompt,
        tools: ['calculator'],
        weight: 1.0,
        supervisor: 'coordinator-1',
      },
      {
        id: 'executor-1',
        role: 'executor',
        name: 'Task Executor',
        systemPrompt: ROLE_TEMPLATES.executor.defaultPrompt,
        tools: toolNames,
        weight: 1.0,
        supervisor: 'coordinator-1',
      },
    ];

    // Add more agents if needed
    if (agentCount > 3) {
      agents.push({
        id: 'reviewer-1',
        role: 'reviewer',
        name: 'Quality Reviewer',
        systemPrompt: ROLE_TEMPLATES.reviewer.defaultPrompt,
        tools: [],
        weight: 1.0,
        supervisor: 'coordinator-1',
      });

      if (agentCount > 5) {
        agents.push({
          id: 'critic-1',
          role: 'critic',
          name: 'Critical Analyst',
          systemPrompt: ROLE_TEMPLATES.critic.defaultPrompt,
          tools: ['web_search'],
          weight: 1.0,
          supervisor: 'coordinator-1',
        });
      }
    }

    return {
      version: '1.0',
      taskId,
      taskDescription: task,
      estimatedComplexity: Math.min(10, Math.floor(task.length / 100) + 1),
      agentCount: agents.length,
      agents,
      topology: options?.preferredTopology || 'hierarchical',
      phases: ['PLANNING', 'EXECUTING', 'REVIEWING', 'CONSOLIDATING', 'COMPLETED'],
    };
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
 * Create a new Swarm Architect
 * @zh 创建新的群体架构师
 */
export function createSwarmArchitect(
  llmProvider: IModelProvider,
  toolRegistry: IToolRegistry,
  config?: { enableLogging?: boolean }
): SwarmArchitect {
  return new SwarmArchitect(llmProvider, toolRegistry, config);
}

// ============================================================================
// Export
// ============================================================================

export {
  SwarmArchitect,
  createSwarmArchitect,
};
