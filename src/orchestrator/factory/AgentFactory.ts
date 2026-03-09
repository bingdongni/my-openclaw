/**
 * @file AgentFactory.ts
 * @description Dynamic Agent Foundry - LLM-Driven Agent Generation
 * @zh 动态智能体铸造厂 - LLM驱动的智能体生成
 * 
 * ============================================================================
 * ARCHITECTURE: Dynamic Agent Foundry
 * ============================================================================
 * 
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │                        AgentFactory                                   │
 * │                                                                       │
 * │  ┌─────────────────────────────────────────────────────────────────┐ │
 * │  │              generateAgentConfig()                               │ │
 * │  │                                                                  │ │
 * │  │   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐       │ │
 * │  │   │     LLM     │───►│   JSON      │───►│    Zod      │       │ │
 * │  │   │  (Generator)│    │  Validator  │    │  Validator  │       │ │
 * │  │   └─────────────┘    └─────────────┘    └─────────────┘       │ │
 * │  │         │                   │                   │                 │ │
 * │  │         ▼                   ▼                   ▼                 │ │
 * │  │   ┌─────────────────────────────────────────────────────────┐   │ │
 * │  │   │          DynamicAgent (Runtime Forged)                    │   │ │
 * │  │   │  {                                                         │   │ │
 * │  │   │    id: "uuid",                                            │   │ │
 * │  │   │    dynamicTitle: "高并发数据库锁竞争分析专家",              │   │ │
 * │  │   │    systemPrompt: "你是...",                                │   │ │
 * │  │   │    allowedTools: ["db_query", "file_read"],               │   │ │
 * │  │   │    ...                                                     │   │ │
 * │  │   │  }                                                         │   │ │
 * │  │   └─────────────────────────────────────────────────────────┘   │ │
 * │  │                                                                  │ │
 * │  └─────────────────────────────────────────────────────────────────┘ │
 * │                                                                       │
 * └─────────────────────────────────────────────────────────────────────┘
 * 
 * @example
 * ```typescript
 * const factory = new AgentFactory({
 *   llmProviderId: 'openai',
 *   maxAgents: 64,
 *   availableTools: ['db_query', 'file_read', 'bash', 'http'],
 *   strictMode: true,
 * });
 * 
 * const agents = await factory.forgeTeam(
 *   'Build a high-performance e-commerce platform',
 *   { maxAgents: 8 }
 * );
 * ```
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import { logDebug, logError, logInfo, logWarn } from '../../../../logger.js';
import type { IModelProvider } from '../../../../core/interfaces/IModelProvider.js';
import type { IToolRegistry } from '../../../../core/interfaces/IToolRegistry.js';
import type { DynamicAgent, AgentFactoryConfig, InteractionGraph } from '../swarm/types.generative.js';
import { 
  DynamicAgentSchema, 
  AgentFactoryConfigSchema,
  InteractionGraphSchema,
} from '../swarm/types.generative.js';

const AGENT_GENERATION_PROMPT = `You are an expert agent architect. Generate specialized agents for this task.

TASK: {TASK}

Respond with JSON array containing {COUNT} agents, each with:
- dynamicTitle: Specific professional title in Chinese
- roleDescription: Detailed role description  
- systemPrompt: Complete system prompt (50-200 words)
- allowedTools: Array of tool names
- expertise: Array of expertise areas

AVAILABLE TOOLS: {TOOLS}

Respond ONLY with valid JSON array.`;

const GRAPH_GENERATION_PROMPT = `Create an interaction DAG for these agents:

{AGENTS}

TASK: {TASK}

Create nodes with dependencies and debate rooms. Response format:
{
  "nodes": [{"id": "uuid", "agentId": "uuid", "label": "string", "phase": "string", "dependencies": [], "targets": [], "nodeType": "worker|coordinator|debate_room|judge"}],
  "edges": [{"source": "uuid", "target": "uuid", "edgeType": "dependency|data_flow|debate"}],
  "phases": [{"name": "string", "description": "string", "nodeIds": []}]
}

Respond ONLY with valid JSON.`;

const AGENT_ARRAY_SCHEMA = z.array(z.object({
  dynamicTitle: z.string(),
  roleDescription: z.string(),
  systemPrompt: z.string(),
  allowedTools: z.array(z.string()),
  expertise: z.array(z.string()),
  outputFormat: z.literal('json'),
}));

export class AgentFactory {
  private config: AgentFactoryConfig;
  private llmProvider: IModelProvider;
  private toolRegistry: IToolRegistry;
  private forgedAgents: Map<string, DynamicAgent> = new Map();
  
  constructor(
    config: AgentFactoryConfig,
    llmProvider: IModelProvider,
    toolRegistry: IToolRegistry
  ) {
    this.config = config;
    this.llmProvider = llmProvider;
    this.toolRegistry = toolRegistry;
    logInfo(`[AgentFactory] Initialized: maxAgents=${config.maxAgents}, strictMode=${config.strictMode}`);
  }
  
  async function forgeTeam(
    taskDescription: string,
    options?: { maxAgents?: number }
  ): Promise<{ agents: DynamicAgent[]; interactionGraph: InteractionGraph }> {
    const maxAgents = Math.min(options?.maxAgents ?? this.config.maxAgents, this.config.maxAgents);
    logInfo(`[AgentFactory] Forging team for: ${taskDescription.substring(0, 80)}...`);
    
    const configs = await this.generateAgentConfigs(taskDescription, maxAgents);
    const agents: DynamicAgent[] = [];
    
    for (const cfg of configs) {
      const agent = this.forgeAgent(cfg);
      agents.push(agent);
      this.forgedAgents.set(agent.id, agent);
    }
    
    const graph = await this.generateInteractionGraph(agents, taskDescription);
    return { agents, interactionGraph: graph };
  }
  
  private async function generateAgentConfigs(task: string, max: number) {
    const prompt = AGENT_GENERATION_PROMPT
      .replace('{TASK}', task)
      .replace('{COUNT}', String(max))
      .replace('{TOOLS}', this.config.availableTools.join(', '));
    
    const response = await this.llmProvider.complete({ prompt, maxTokens: 8000, temperature: 0.7 });
    let jsonStr = response.text.trim().replace(/```(?:json)?\n?/g, '').trim();
    
    try {
      return AGENT_ARRAY_SCHEMA.parse(JSON.parse(jsonStr));
    } catch (e) {
      logError(`[AgentFactory] Parse error: ${e}`);
      return this.fallbackAgents(max);
    }
  }
  
  private function forgeAgent(config: z.infer<typeof AGENT_ARRAY_SCHEMA>[number]): DynamicAgent {
    const agent: DynamicAgent = {
      id: randomUUID(),
      dynamicTitle: config.dynamicTitle,
      roleDescription: config.roleDescription,
      systemPrompt: config.systemPrompt,
      allowedTools: config.allowedTools.filter(t => this.config.availableTools.includes(t)),
      deniedTools: [],
      contextBudget: { maxTokens: this.config.maxTokensPerAgent, usedTokens: 0, summarizationThreshold: 0.8 },
      currentPhase: 'IDLE',
      lineage: { parentAgentId: undefined, inheritedFromPhase: undefined, transformationHistory: [] },
      outputSchema: 'json',
      metadata: { expertise: config.expertise, createdAt: Date.now() },
    };
    logDebug(`[AgentFactory] Forged: ${agent.dynamicTitle}`);
    return agent;
  }
  
  private async function generateInteractionGraph(agents: DynamicAgent[], task: string) {
    const summary = agents.map(a => `- ${a.dynamicTitle}: ${a.roleDescription}`).join('\n');
    const prompt = GRAPH_GENERATION_PROMPT.replace('{AGENTS}', summary).replace('{TASK}', task);
    
    try {
      const response = await this.llmProvider.complete({ prompt, maxTokens: 4000, temperature: 0.5 });
      let jsonStr = response.text.trim().replace(/```(?:json)?\n?/g, '').trim();
      const parsed = JSON.parse(jsonStr);
      
      return InteractionGraphSchema.parse({
        id: randomUUID(),
        name: task.substring(0, 50),
        createdAt: Date.now(),
        nodes: parsed.nodes || [],
        edges: parsed.edges || [],
        executionState: { completedNodes: [], activeNodes: [], failedNodes: [], currentPhase: 'INIT' },
        globalBudget: { totalTokens: this.config.maxAgents * this.config.maxTokensPerAgent, usedTokens: 0, tokenLimitPerAgent: this.config.maxTokensPerAgent },
      });
    } catch (e) {
      return this.fallbackGraph(agents);
    }
  }
  
  private fallbackAgents(max: number) {
    const defaults = [
      { dynamicTitle: '任务分析专家', roleDescription: '分析任务需求', systemPrompt: '你负责分析任务需求。', allowedTools: ['file_read'], expertise: ['分析'], outputFormat: 'json' as const },
      { dynamicTitle: '执行专家', roleDescription: '执行具体任务', systemPrompt: '你负责执行任务。', allowedTools: this.config.availableTools.slice(0, 3), expertise: ['执行'], outputFormat: 'json' as const },
      { dynamicTitle: '质量审查专家', roleDescription: '审查执行结果', systemPrompt: '你负责审查结果。', allowedTools: ['file_read'], expertise: ['审查'], outputFormat: 'json' as const },
    ];
    return defaults.slice(0, Math.min(max, defaults.length));
  }
  
  private fallbackGraph(agents: DynamicAgent[]): InteractionGraph {
    const nodes = agents.map((a, i) => ({
      id: randomUUID(),
      agentId: a.id,
      label: a.dynamicTitle,
      phase: i === 0 ? 'PLANNING' : i === agents.length - 1 ? 'VALIDATION' : 'EXECUTING',
      dependencies: i > 0 ? [agents[i-1].id] : [],
      targets: i < agents.length - 1 ? [agents[i+1].id] : [],
      nodeType: i === 0 ? 'coordinator' : i === agents.length - 1 ? 'judge' : 'worker' as const,
      resources: { maxTokens: this.config.maxTokensPerAgent, timeoutMs: 60000 },
    }));
    
    const edges = [];
    for (let i = 0; i < agents.length - 1; i++) {
      edges.push({ id: randomUUID(), source: nodes[i].id, target: nodes[i+1].id, edgeType: 'dependency' as const, conditions: { minConfidence: 0.7, retryOnFailure: true } });
    }
    
    return { id: randomUUID(), name: 'Fallback', createdAt: Date.now(), nodes, edges, executionState: { completedNodes: [], activeNodes: [], failedNodes: [], currentPhase: 'INIT' }, globalBudget: { totalTokens: agents.length * this.config.maxTokensPerAgent, usedTokens: 0, tokenLimitPerAgent: this.config.maxTokensPerAgent } };
  }
  
  function transformAgent(agentId: string, newConfig: Partial<Pick<DynamicAgent, 'dynamicTitle' | 'systemPrompt' | 'allowedTools' | 'currentPhase'>>): DynamicAgent | null {
    const agent = this.forgedAgents.get(agentId);
    if (!agent) return null;
    
    const transformation = { fromRole: agent.dynamicTitle, toRole: newConfig.dynamicTitle ?? agent.dynamicTitle, timestamp: Date.now(), reason: newConfig.currentPhase ?? 'transition' };
    const transformed: DynamicAgent = { ...agent, dynamicTitle: newConfig.dynamicTitle ?? agent.dynamicTitle, systemPrompt: newConfig.systemPrompt ?? agent.systemPrompt, allowedTools: newConfig.allowedTools ?? agent.allowedTools, currentPhase: newConfig.currentPhase ?? agent.currentPhase, lineage: { ...agent.lineage, transformationHistory: [...agent.lineage.transformationHistory, transformation] } };
    
    this.forgedAgents.set(agentId, transformed);
    logInfo(`[AgentFactory] Transformed ${agentId}: ${transformation.fromRole} -> ${transformation.toRole}`);
    return transformed;
  }
  
  function getForgedAgents(): DynamicAgent[] { return Array.from(this.forgedAgents.values()); }
  function getAgent(id: string): DynamicAgent | undefined { return this.forgedAgents.get(id); }
  function clear(): void { this.forgedAgents.clear(); }
}

export function createAgentFactory(config: AgentFactoryConfig, llmProvider: IModelProvider, toolRegistry: IToolRegistry): AgentFactory {
  return new AgentFactory(AgentFactoryConfigSchema.parse(config), llmProvider, toolRegistry);
}
