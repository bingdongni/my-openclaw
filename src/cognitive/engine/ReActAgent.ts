/**
 * @file ReActAgent.ts
 * @description ReAct (Reasoning + Acting) Deep Reasoning Engine implementation
 * @zh ReAct（推理+行动）深度推理引擎实现
 * 
 * This agent implements the Cognitive & Reasoning Engine using the ReAct paradigm.
 * It combines the model provider (brain) and tool registry (hands) through a long-running
 * while loop to solve complex, multi-step tasks.
 * 
 * The ReAct loop follows this pattern:
 * 1. Thought: Model thinks about the current state and decides on next action
 * 2. Action: Model invokes a tool or produces a final answer
 * 3. Observation: Tool execution result is fed back into the context
 * 4. Repeat until finish or maxSteps reached
 * 
 * @example
 * ```typescript
 * const agent = new ReActAgent({
 *   id: 'research-agent',
 *   name: 'Research Agent',
 *   role: researchRole,
 *   provider: openAIProvider,
 *   toolRegistry: toolRegistry,
 *   maxSteps: 10,
 * });
 * 
 * const result = await agent.executeTask('Research the latest AI developments');
 * console.log(result.finalAnswer);
 * console.log(result.trajectory); // Full reasoning trace
 * ```
 */

import { randomUUID } from 'crypto';
import { logDebug, logError, logInfo, logWarn } from '../../logger.js';
import type {
  AgentConfig,
  AgentRole,
  AgentResult,
  Message,
  ToolCall,
  ToolDefinition,
  ToolResult,
  ModelOptions,
} from '../../core/types.js';
import type {
  IModelProvider,
} from '../../core/interfaces/IModelProvider.js';
import type {
  IToolRegistry,
} from '../../core/interfaces/IToolRegistry.js';
import type {
  IAgent,
  AgentCapabilities,
  AgentExecutionContext,
  AgentState,
  ReasoningTraceEntry,
  AgentExecutionOptions,
  AgentStreamChunk,
  AgentValidationResult,
} from '../../core/interfaces/IAgent.js';

// ============================================================================
// Configuration
// ============================================================================

/**
 * ReAct Agent configuration
 * @zh ReAct 智能体配置
 */
export interface ReActAgentConfig {
  /** Unique agent ID */
  id: string;
  /** Agent name */
  name: string;
  /** Agent role definition */
  role: AgentRole;
  /** Model provider instance */
  provider: IModelProvider;
  /** Tool registry instance (optional) */
  toolRegistry?: IToolRegistry;
  /** Model name */
  model?: string;
  /** Maximum steps in ReAct loop */
  maxSteps?: number;
  /** Execution timeout in milliseconds */
  timeout?: number;
  /** Temperature for generation */
  temperature?: number;
  /** Enable thinking tags in output */
  enableThinkingTags?: boolean;
  /** Custom system prompt template */
  systemPromptTemplate?: string;
  /** Enable self-correction */
  enableSelfCorrection?: boolean;
  /** Enable reflection */
  enableReflection?: boolean;
}

/**
 * Step result in ReAct loop
 * @zh ReAct 循环中的步骤结果
 */
interface ReActStepResult {
  /** Step number */
  step: number;
  /** Thought content */
  thought: string;
  /** Action (tool call) if any */
  action?: ToolCall;
  /** Observation (tool result) if any */
  observation?: string;
  /** Whether this step produced a final answer */
  isFinal: boolean;
  /** Latency in milliseconds */
  latency: number;
  /** Token usage */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

// ============================================================================
// ReAct Agent Class
// ============================================================================

/**
 * ReAct Agent - Reasoning + Acting Deep Reasoning Engine
 * @zh ReAct 智能体 - 推理+行动 深度推理引擎
 * 
 * This agent implements the ReAct paradigm for complex task solving.
 * It maintains an internal trajectory of all thoughts, actions, and observations.
 */
export class ReActAgent implements IAgent {
  // ===========================================================================
  // Properties
  // ===========================================================================

  /** Unique identifier */
  readonly id: string;

  /** Agent name */
  readonly name: string;

  /** Agent role */
  readonly role: AgentRole;

  /** Tool names this agent can use */
  readonly tools: string[];

  /** Provider ID */
  readonly providerId: string;

  /** Model name */
  readonly model: string;

  /** Capabilities */
  readonly capabilities: AgentCapabilities;

  /** Full configuration */
  readonly config: AgentConfig;

  // ===========================================================================
  // Private State
  // ===========================================================================

  /** Model provider instance */
  protected readonly provider: IModelProvider;

  /** Tool registry instance */
  protected readonly toolRegistry?: IToolRegistry;

  /** Maximum steps in ReAct loop */
  protected readonly maxSteps: number;

  /** Execution timeout */
  protected readonly timeout: number;

  /** Temperature */
  protected readonly temperature: number;

  /** Enable thinking tags */
  protected readonly enableThinkingTags: boolean;

  /** Custom system prompt template */
  protected readonly systemPromptTemplate?: string;

  /** Enable self-correction */
  protected readonly enableSelfCorrection: boolean;

  /** Enable reflection */
  protected readonly enableReflection: boolean;

  /** Current execution state */
  protected _state: AgentState;

  /** Reasoning trace */
  protected _reasoningTrace: ReasoningTraceEntry[];

  /** Tool definitions cache */
  protected _toolDefinitions: ToolDefinition[];

  /** Execution history */
  protected _executionHistory: ReActStepResult[];

  /** Whether initialized */
  protected initialized: boolean = false;

  // ============================================================================
  // Constructor
  // ===========================================================================

  /**
   * Create a new ReAct Agent
   * @zh 创建新的 ReAct 智能体
   * 
   * @param config - Agent configuration
   */
  constructor(config: ReActAgentConfig) {
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.provider = config.provider;
    this.toolRegistry = config.toolRegistry;
    this.model = config.model ?? config.provider.defaultModel;
    this.providerId = config.provider.id;
    this.tools = [];
    this.maxSteps = config.maxSteps ?? 10;
    this.timeout = config.timeout ?? 300000; // 5 minutes
    this.temperature = config.temperature ?? 0.7;
    this.enableThinkingTags = config.enableThinkingTags ?? true;
    this.systemPromptTemplate = config.systemPromptTemplate;
    this.enableSelfCorrection = config.enableSelfCorrection ?? true;
    this.enableReflection = config.enableReflection ?? true;

    // Initialize capabilities
    this.capabilities = {
      toolUse: !!this.toolRegistry,
      reasoning: true,
      selfCorrection: this.enableSelfCorrection,
      reflection: this.enableReflection,
      streaming: true,
      multimodal: false,
    };

    // Build full config
    this.config = {
      id: this.id,
      name: this.name,
      role: this.role,
      tools: this.tools,
      provider: this.providerId,
      model: this.model,
      maxIterations: this.maxSteps,
      timeout: this.timeout,
    };

    // Initialize state
    this._state = this.createInitialState();
    this._reasoningTrace = [];
    this._toolDefinitions = [];
    this._executionHistory = [];

    logInfo(`[ReActAgent] Created agent: ${this.name} (${this.id})`);
  }

  // ===========================================================================
  // IAgent Implementation
  // ===========================================================================

  /** @inheritdoc */
  async executeTask(
    input: string | Record<string, unknown>,
    context?: Partial<AgentExecutionContext>,
    options?: AgentExecutionOptions
  ): Promise<AgentResult> {
    const executionId = randomUUID();
    const startTime = Date.now();

    // Reset state for new execution
    this.resetState();
    this._state.status = 'thinking';

    logInfo(`[ReActAgent:${this.name}] Starting task execution | executionId=${executionId}`);

    try {
      // Normalize input to string
      const userInput = typeof input === 'string' ? input : JSON.stringify(input);

      // Build system prompt
      const systemPrompt = this.buildSystemPrompt(options?.systemPromptSuffix);

      // Build initial messages
      const messages: Message[] = [
        {
          id: randomUUID(),
          role: 'system',
          content: systemPrompt,
          timestamp: startTime,
        },
        {
          id: randomUUID(),
          role: 'user',
          content: userInput,
          timestamp: startTime,
        },
      ];

      // Get tool definitions if available
      const toolDefs = this.getToolDefinitions();
      const modelOptions: ModelOptions = {
        temperature: options?.temperature ?? this.temperature,
        ...(options?.stop ? { stop: options.stop } : {}),
      };

      // Execute ReAct loop
      const finalAnswer = await this.executeReActLoop(
        messages,
        toolDefs,
        modelOptions,
        options
      );

      // Calculate total usage
      const totalUsage = this.calculateTotalUsage();

      const result: AgentResult = {
        executionId,
        agentId: this.id,
        success: true,
        content: finalAnswer,
        toolCalls: this._state.toolCalls,
        toolResults: this._state.toolResults,
        reasoning: this.buildReasoningSummary(),
        usage: totalUsage,
        metadata: {
          steps: this._executionHistory.length,
          executionTime: Date.now() - startTime,
          trajectory: this._executionHistory,
        },
      };

      this._state.status = 'completed';
      logInfo(
        `[ReActAgent:${this.name}] Task completed | executionId=${executionId} | steps=${this._executionHistory.length} | latency=${Date.now() - startTime}ms`
      );

      return result;
    } catch (error) {
      this._state.status = 'failed';
      
      const errorMessage = error instanceof Error ? error.message : String(error);
      logError(`[ReActAgent:${this.name}] Task failed: ${errorMessage}`);

      return {
        executionId,
        agentId: this.id,
        success: false,
        content: '',
        toolCalls: this._state.toolCalls,
        toolResults: this._state.toolResults,
        error: errorMessage,
        metadata: {
          steps: this._executionHistory.length,
          executionTime: Date.now() - startTime,
          trajectory: this._executionHistory,
        },
      };
    }
  }

  /** @inheritdoc */
  async *streamTask(
    input: string | Record<string, unknown>,
    context?: Partial<AgentExecutionContext>,
    options?: AgentExecutionOptions
  ): AsyncGenerator<AgentStreamChunk, void, unknown> {
    const executionId = randomUUID();
    const startTime = Date.now();

    this.resetState();
    this._state.status = 'streaming';

    try {
      const userInput = typeof input === 'string' ? input : JSON.stringify(input);
      const systemPrompt = this.buildSystemPrompt(options?.systemPromptSuffix);

      const messages: Message[] = [
        {
          id: randomUUID(),
          role: 'system',
          content: systemPrompt,
          timestamp: startTime,
        },
        {
          id: randomUUID(),
          role: 'user',
          content: userInput,
          timestamp: startTime,
        },
      ];

      const toolDefs = this.getToolDefinitions();
      const modelOptions: ModelOptions = {
        temperature: options?.temperature ?? this.temperature,
      };

      // Stream from provider
      for await (const chunk of this.provider.generateStream(messages, modelOptions)) {
        if (chunk.delta) {
          yield {
            type: 'content',
            delta: chunk.delta,
            done: chunk.done,
          };
        }

        if (chunk.toolCalls) {
          for (const tc of chunk.toolCalls) {
            yield {
              type: 'tool_call',
              toolCall: tc,
              done: false,
            };
          }
        }
      }

      yield {
        type: 'done',
        done: true,
      };
    } catch (error) {
      yield {
        type: 'error',
        error: error instanceof Error ? error.message : String(error),
        done: true,
      };
    }
  }

  /** @inheritdoc */
  getState(): AgentState {
    return { ...this._state };
  }

  /** @inheritdoc */
  resetState(): void {
    this._state = this.createInitialState();
    this._reasoningTrace = [];
    this._executionHistory = [];
  }

  /** @inheritdoc */
  getToolDefinitions(): ToolDefinition[] {
    if (!this.toolRegistry) {
      return [];
    }
    // Get tools that this agent has access to
    return this._toolDefinitions;
  }

  /** @inheritdoc */
  addTool(toolName: string): void {
    if (!this.tools.includes(toolName)) {
      this.tools.push(toolName);
      
      // Fetch and cache tool definition
      if (this.toolRegistry) {
        const def = this.toolRegistry.getToolDefinition(toolName);
        if (def) {
          this._toolDefinitions.push(def);
        }
      }
    }
  }

  /** @inheritdoc */
  removeTool(toolName: string): void {
    const idx = this.tools.indexOf(toolName);
    if (idx !== -1) {
      this.tools.splice(idx, 1);
      this._toolDefinitions = this._toolDefinitions.filter((d) => d.name !== toolName);
    }
  }

  /** @inheritdoc */
  hasTool(toolName: string): boolean {
    return this.tools.includes(toolName);
  }

  /** @inheritdoc */
  getReasoningTrace(): ReasoningTraceEntry[] {
    return [...this._reasoningTrace];
  }

  /** @inheritdoc */
  addReasoningTrace(entry: Omit<ReasoningTraceEntry, 'timestamp'>): void {
    this._reasoningTrace.push({
      ...entry,
      timestamp: Date.now(),
    });
  }

  /** @inheritdoc */
  async selfCorrect(result: AgentResult, feedback: string): Promise<string | null> {
    if (!this.enableSelfCorrection) {
      return null;
    }

    logInfo(`[ReActAgent:${this.name}] Performing self-correction`);

    // Build correction prompt
    const correctionPrompt = `
The previous result was incorrect or incomplete. Feedback: ${feedback}

Original task: ${result.content}

Please reconsider your approach and provide a corrected answer.
`;

    const correctedResult = await this.executeTask(correctionPrompt);
    return correctedResult.content;
  }

  /** @inheritdoc */
  async reflect(result: AgentResult): Promise<string> {
    if (!this.enableReflection) {
      return '';
    }

    logInfo(`[ReActAgent:${this.name}] Performing reflection`);

    // Build reflection prompt
    const reflectionPrompt = `
Analyze the execution trace and provide insights:

Steps taken: ${this._executionHistory.length}
Tool calls: ${result.toolCalls.length}
Final answer: ${result.content}

Provide a reflection on:
1. What worked well?
2. What could be improved?
3. What was the key insight?
`;

    // Simple reflection using the provider
    const response = await this.provider.generateText(reflectionPrompt, {
      temperature: 0.5,
    });

    return response.content;
  }

  /** @inheritdoc */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    // Validate provider
    await this.provider.validateConfig();

    // Load tool definitions from registry
    if (this.toolRegistry) {
      await this.toolRegistry.initialize();
      
      // Add all tools from registry
      const allTools = this.toolRegistry.getAllToolDefinitions();
      for (const tool of allTools) {
        this.addTool(tool.name);
      }
    }

    this.initialized = true;
    logInfo(`[ReActAgent:${this.name}] Initialized`);
  }

  /** @inheritdoc */
  async shutdown(): Promise<void> {
    if (this.toolRegistry) {
      await this.toolRegistry.shutdown();
    }
    this.initialized = false;
    logInfo(`[ReActAgent:${this.name}] Shutdown complete`);
  }

  /** @inheritdoc */
  async validate(): Promise<AgentValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Validate provider
    try {
      const isValid = await this.provider.validateConfig();
      if (!isValid) {
        errors.push(`Provider ${this.providerId} validation failed`);
      }
    } catch (error) {
      errors.push(`Provider validation error: ${error}`);
    }

    // Check tool registry if tools are required
    if (this.tools.length > 0 && !this.toolRegistry) {
      warnings.push('Tools are specified but no tool registry is provided');
    }

    // Validate tool availability
    if (this.toolRegistry) {
      for (const toolName of this.tools) {
        if (!this.toolRegistry.hasTool(toolName)) {
          errors.push(`Tool '${toolName}' is not registered in the registry`);
        }
      }
    }

    // Suggest enabling capabilities
    if (!this.enableSelfCorrection) {
      suggestions.push('Consider enabling self-correction for better results');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      suggestions,
    };
  }

  // ===========================================================================
  // ReAct Loop Implementation
  // ===========================================================================

  /**
   * Execute the ReAct reasoning loop
   * @zh 执行 ReAct 推理循环
   * 
   * This is the core of the ReAct agent. It alternates between:
   * 1. Model generates thought + action (tool call or final answer)
   * 2. Tool executes and returns observation
   * 3. Observation is added to context
   * 4. Repeat until final answer or maxSteps
   */
  private async executeReActLoop(
    messages: Message[],
    toolDefs: ToolDefinition[],
    options: ModelOptions,
    execOptions?: AgentExecutionOptions
  ): Promise<string> {
    let step = 0;
    let finalAnswer = '';

    while (step < this.maxSteps) {
      step++;
      this._state.currentIteration = step;
      this._state.status = 'thinking';

      logDebug(`[ReActAgent:${this.name}] ReAct step ${step}/${this.maxSteps}`);

      const stepStartTime = Date.now();

      try {
        // Determine if we should use tools
        const useTools = toolDefs.length > 0;

        let response;
        if (useTools) {
          // Generate with tools (function calling)
          response = await this.provider.generateWithTools(
            messages,
            toolDefs,
            options
          );
        } else {
          // Generate text only
          response = await this.provider.generateText(messages, options);
        }

        // Record usage
        this._state.currentIteration;

        // Parse response to extract thought, action, and observation
        const stepResult = await this.parseReActResponse(
          response.content,
          response.toolCalls,
          step,
          stepStartTime,
          execOptions
        );

        // Add thought to trace
        this.addReasoningTrace({
          type: 'thought',
          content: stepResult.thought,
        });

        // Check if we have a final answer
        if (stepResult.isFinal) {
          finalAnswer = stepResult.thought;
          
          this._executionHistory.push(stepResult);
          break;
        }

        // Execute tool if action present
        if (stepResult.action && this.toolRegistry) {
          this._state.status = 'executing';

          const toolResult = await this.executeToolAction(
            stepResult.action,
            step,
            execOptions
          );

          // Add observation to trace
          this.addReasoningTrace({
            type: 'observation',
            content: stepResult.observation ?? '',
            toolCallId: stepResult.action.id,
          });

          // Add tool result to messages
          messages.push({
            id: randomUUID(),
            role: 'assistant',
            content: `Action: ${stepResult.action.toolName}(${JSON.stringify(stepResult.action.arguments)})`,
            timestamp: Date.now(),
            toolCallId: stepResult.action.id,
            toolName: stepResult.action.toolName,
          });

          messages.push({
            id: randomUUID(),
            role: 'tool',
            content: typeof toolResult.content === 'string' 
              ? toolResult.content 
              : JSON.stringify(toolResult.content),
            timestamp: Date.now(),
            toolCallId: stepResult.action.id,
          });

          stepResult.observation = typeof toolResult.content === 'string'
            ? toolResult.content
            : JSON.stringify(toolResult.content);

          // Record tool result
          this._state.toolResults.push(toolResult);
        }

        // Record step
        stepResult.latency = Date.now() - stepStartTime;
        stepResult.usage = response.usage;
        this._executionHistory.push(stepResult);

        // Fire callbacks
        if (execOptions?.onReasoning) {
          await execOptions.onReasoning({
            type: 'thought',
            content: stepResult.thought,
            timestamp: Date.now(),
          });
        }

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        logError(`[ReActAgent:${this.name}] Step ${step} error: ${errorMsg}`);

        // Add error observation
        messages.push({
          id: randomUUID(),
          role: 'system',
          content: `Error occurred: ${errorMsg}. Please try a different approach.`,
          timestamp: Date.now(),
        });

        // Continue to next step unless we've hit max
        if (step >= this.maxSteps) {
          finalAnswer = `Task incomplete due to errors. Last error: ${errorMsg}`;
        }
      }
    }

    // Check if we hit max steps without final answer
    if (!finalAnswer && step >= this.maxSteps) {
      finalAnswer = `Task reached maximum steps (${this.maxSteps}). Partial result: ${messages[messages.length - 1]?.content ?? 'N/A'}`;
      logWarn(`[ReActAgent:${this.name}] ReAct loop reached max steps without final answer`);
    }

    return finalAnswer;
  }

  /**
   * Parse ReAct response to extract thought, action, and observation
   * @zh 解析 ReAct 响应，提取思考、行动和观察
   */
  private async parseReActResponse(
    content: string,
    toolCalls: ToolCall[] | undefined,
    step: number,
    startTime: number,
    _execOptions?: AgentExecutionOptions
  ): Promise<ReActStepResult> {
    // If model made tool calls, use those
    if (toolCalls && toolCalls.length > 0) {
      const toolCall = toolCalls[0];
      
      return {
        step,
        thought: content,
        action: toolCall,
        isFinal: false,
        latency: Date.now() - startTime,
      };
    }

    // Check for thinking tags
    const thinkingMatch = content.match(/<thinking>([\s\S]*?)<\/thinking>/i);
    const thoughtContent = thinkingMatch ? thinkingMatch[1].trim() : content;

    // Check for final answer markers
    const finalPatterns = [
      /<final>([\s\S]*?)<\/final>/i,
      /<answer>([\s\S]*?)<\/answer>/i,
      /^(?:FINAL ANSWER|RESULT|ANSWER):\s*([\s\S]*)$/im,
    ];

    for (const pattern of finalPatterns) {
      const match = content.match(pattern);
      if (match) {
        return {
          step,
          thought: match[1].trim(),
          isFinal: true,
          latency: Date.now() - startTime,
        };
      }
    }

    // Check if content suggests tool use (explicit thought about action)
    const actionPatterns = [
      /(?:I need to|I will|Let me|I'll use|I should call)\s+(.+?)(?:\.|$)/gi,
      /action:\s*(\w+)\s*\(([\s\S]*?)\)/gi,
    ];

    for (const pattern of actionPatterns) {
      const match = content.match(pattern);
      if (match) {
        // Model is indicating it wants to take an action but didn't use function calling
        // This could be parsed further, but for now treat as intermediate
        return {
          step,
          thought: thoughtContent,
          isFinal: false,
          latency: Date.now() - startTime,
        };
      }
    }

    // If no clear action or final answer, treat content as thought
    // and ask model to clarify (continue loop)
    return {
      step,
      thought: thoughtContent,
      isFinal: false,
      latency: Date.now() - startTime,
    };
  }

  /**
   * Execute a tool action
   * @zh 执行工具行动
   */
  private async executeToolAction(
    toolCall: ToolCall,
    step: number,
    execOptions?: AgentExecutionOptions
  ): Promise<ToolResult> {
    if (!this.toolRegistry) {
      return {
        toolCallId: toolCall.id,
        success: false,
        content: '',
        error: 'Tool registry not available',
        duration: 0,
      };
    }

    logDebug(`[ReActAgent:${this.name}] Executing tool: ${toolCall.toolName}`);

    // Fire tool call callback
    if (execOptions?.onToolCall) {
      await execOptions.onToolCall(toolCall);
    }

    const startTime = Date.now();

    try {
      const result = await this.toolRegistry.executeTool(
        toolCall.toolName,
        toolCall.arguments,
        {
          executionId: randomUUID(),
          agentId: this.id,
          sessionId: randomUUID(),
          messages: [],
        }
      );

      // Fire tool result callback
      if (execOptions?.onToolResult) {
        await execOptions.onToolResult(result);
      }

      // Record tool call
      this._state.toolCalls.push(toolCall);

      logDebug(
        `[ReActAgent:${this.name}] Tool ${toolCall.toolName} executed | duration=${Date.now() - startTime}ms`
      );

      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      
      return {
        toolCallId: toolCall.id,
        success: false,
        content: '',
        error: errorMsg,
        duration: Date.now() - startTime,
      };
    }
  }

  // ===========================================================================
  // Helper Methods
  // ===========================================================================

  /**
   * Build system prompt for ReAct agent
   * @zh 为 ReAct 智能体构建系统提示词
   */
  private buildSystemPrompt(customSuffix?: string): string {
    const basePrompt = this.systemPromptTemplate ?? this.role.systemPrompt;

    const reactInstructions = `
## ReAct Reasoning Protocol

You are a deep reasoning AI. You must follow the strict ReAct (Reasoning + Acting) loop:

### Output Format
You must output your thinking process using the following format:

1. **Thinking** (<thinking>...</thinking>): Your internal reasoning about the current state and what to do next
2. **Action** (if needed): Use a tool to gather information or perform an action
3. **Observation**: The result of your action will be provided back to you
4. **Final Answer** (<final>...</final>): When you have the complete answer

### Rules
- Before taking ANY action, you MUST output <thinking> tags with your reasoning
- If you need information, use a tool rather than guessing
- Continue the loop until you have a complete answer
- When ready to answer, use <final> tags

### Available Tools
${this.tools.length > 0 ? this.getToolDescriptions() : 'No tools available.'}

### Current Task
${basePrompt}

${customSuffix ? `\n${customSuffix}` : ''}
`.trim();

    return reactInstructions;
  }

  /**
   * Get tool descriptions for system prompt
   * @zh 获取工具描述用于系统提示词
   */
  private getToolDescriptions(): string {
    if (!this.toolRegistry) {
      return 'No tools available.';
    }

    const tools = this.getToolDefinitions();
    return tools
      .map((t) => `- ${t.name}: ${t.description}`)
      .join('\n');
  }

  /**
   * Create initial agent state
   * @zh 创建初始智能体状态
   */
  private createInitialState(): AgentState {
    return {
      status: 'idle',
      currentIteration: 0,
      maxIterations: this.maxSteps,
      toolCalls: [],
      toolResults: [],
      reasoningTrace: [],
      startTime: 0,
      lastActivityTime: 0,
    };
  }

  /**
   * Calculate total token usage
   * @zh 计算总 token 消耗
   */
  private calculateTotalUsage(): AgentResult['usage'] {
    let promptTokens = 0;
    let completionTokens = 0;

    for (const step of this._executionHistory) {
      if (step.usage) {
        promptTokens += step.usage.promptTokens;
        completionTokens += step.usage.completionTokens;
      }
    }

    return {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    };
  }

  /**
   * Build reasoning summary
   * @zh 构建推理摘要
   */
  private buildReasoningSummary(): string {
    const thoughts = this._reasoningTrace
      .filter((t) => t.type === 'thought')
      .map((t) => t.content)
      .join('\n\n');

    return thoughts || 'No reasoning trace available.';
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create a ReAct agent instance
 * @zh 创建 ReAct 智能体实例
 * 
 * @param config - Agent configuration
 * @returns ReAct agent instance
 */
export function createReActAgent(config: ReActAgentConfig): ReActAgent {
  return new ReActAgent(config);
}

// ============================================================================
// Export
// ============================================================================

export { ReActAgent, createReActAgent };
export type { ReActAgentConfig, ReActStepResult };
