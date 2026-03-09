/**
 * @file main.ts
 * @description OmniClaw-Core Integration Test - Full System Bootstrap
 * @zh OmniClaw-Core 集成测试 - 全系统启动
 * 
 * ============================================================================
 * INTEGRATION TEST: Tree of Thoughts + Tool Registry
 * ============================================================================
 * 
 * This file demonstrates the full system integration:
 * 
 * 1. OpenAI Provider (LLM Brain)
 * 2. Tool Registry + Built-in Tools (Hands)
 * 3. Tree of Thoughts Agent (Cognitive Engine)
 * 4. RL Trajectory Export (Learning Data)
 * 
 * Run with: bun src/main.ts
 * Or: npx ts-node src/main.ts
 */

import { logInfo, logError, logSuccess, logWarn } from './logger.js';
import { OpenAIProvider } from './router/providers/OpenAIProvider.js';
import { ToolRegistry } from './tools/registry/ToolRegistry.js';
import { WebSearchTool, CalculatorTool } from './tools/builtin/index.js';
import { TreeOfThoughtsAgent } from './cognitive/engine/TreeOfThoughtsAgent.js';
import type { AgentRole, ToolContext, Message } from './core/types.js';
import { randomUUID } from 'crypto';

// ============================================================================
// Configuration
// ============================================================================

const CONFIG = {
  // OpenAI Configuration
  // Set via environment variable OPENAI_API_KEY or edit directly
  openAIApiKey: process.env.OPENAI_API_KEY || '',
  model: 'gpt-4o',
  
  // Agent Configuration
  maxDepth: 5,
  branchCount: 3,
  selectCount: 2,
  
  // Task Configuration
  testTask: `我需要你先计算 2026 的 15% 是多少。然后再把这个计算结果乘以 3.14。
请在思考时展示你的逻辑树，并务必调用计算器工具来得出精确结果。
  
请按以下步骤思考：
1. 先计算 2026 × 0.15 = ?
2. 然后把结果乘以 3.14
3. 给出最终答案`,
};

// ============================================================================
// Agent Role Definition
// ============================================================================

const AGENT_ROLE: AgentRole = {
  id: 'tot-math-assistant',
  name: 'Tree of Thoughts Math Assistant',
  description: 'A mathematical reasoning assistant using Tree of Thoughts for complex problem solving',
  systemPrompt: `You are an expert mathematical reasoning assistant.
You have access to tools to help you calculate precisely.

When solving problems:
1. Break down complex problems into steps
2. Use the calculator tool for precise computations
3. Show your reasoning process clearly
4. Verify your answers

You MUST use the calculator tool for any mathematical calculations.
Do NOT do calculations in your head - always use the tool.`,
};

// ============================================================================
// Helper Functions
// ============================================================================

function createToolContext(): ToolContext {
  return {
    executionId: randomUUID(),
    agentId: 'test-agent',
    sessionId: randomUUID(),
    messages: [],
  };
}

// ============================================================================
// Main Bootstrap Function
// ============================================================================

async function bootstrap(): Promise<void> {
  logInfo('='.repeat(60));
  logInfo('🚀 OmniClaw-Core Integration Test Starting...');
  logInfo('='.repeat(60));

  try {
    // ========================================================================
    // Step 1: Initialize Environment & LLM Provider
    // ========================================================================
    logInfo('');
    logInfo('📡 Step 1: Initializing LLM Provider...');
    logInfo('-'.repeat(40));

    if (!CONFIG.openAIApiKey) {
      logWarn('⚠️  OPENAI_API_KEY not set, using mock provider for testing');
    }

    const llmProvider = new OpenAIProvider({
      type: 'openai',
      apiKey: CONFIG.openAIApiKey || 'sk-mock-key-for-testing',
      model: CONFIG.model,
    });

    logSuccess(`✅ LLM Provider initialized: ${llmProvider.name}`);
    logInfo(`   Model: ${CONFIG.model}`);
    logInfo(`   ID: ${llmProvider.id}`);

    // ========================================================================
    // Step 2: Initialize Tool Registry & Register Tools
    // ========================================================================
    logInfo('');
    logInfo('🔧 Step 2: Initializing Tool Registry...');
    logInfo('-'.repeat(40));

    const toolRegistry = new ToolRegistry({ id: 'main-registry' });

    // Register Calculator Tool
    const calculatorTool = new CalculatorTool();
    await toolRegistry.registerTool(
      calculatorTool.definition,
      calculatorTool.getHandler(),
      { source: 'native', enabled: true }
    );
    logSuccess(`✅ Registered tool: ${calculatorTool.definition.name}`);

    // Register Web Search Tool
    const webSearchTool = new WebSearchTool();
    await toolRegistry.registerTool(
      webSearchTool.definition,
      webSearchTool.getHandler(),
      { source: 'native', enabled: true }
    );
    logSuccess(`✅ Registered tool: ${webSearchTool.definition.name}`);

    logInfo(`   Total tools registered: ${toolRegistry.toolCount}`);

    // Show available tools
    const allTools = toolRegistry.getAllToolDefinitions();
    logInfo('   Available tools:');
    for (const tool of allTools) {
      logInfo(`     - ${tool.name}: ${tool.description.substring(0, 50)}...`);
    }

    // ========================================================================
    // Step 3: Initialize Tree of Thoughts Agent
    // ========================================================================
    logInfo('');
    logInfo('🧠 Step 3: Waking up Cognitive Engine (ToT Agent)...');
    logInfo('-'.repeat(40));

    const agent = new TreeOfThoughtsAgent({
      id: 'tot-integration-test',
      name: 'Integration Test ToT Agent',
      role: AGENT_ROLE,
      generator: llmProvider,
      evaluator: llmProvider,  // Use same provider for evaluation
      toolRegistry: toolRegistry,
      generatorModel: CONFIG.model,
      evaluatorModel: CONFIG.model,
      maxDepth: CONFIG.maxDepth,
      branchCount: CONFIG.branchCount,
      selectCount: CONFIG.selectCount,
      beamSearch: true,
      temperature: 0.7,
      enableThinkingTags: true,
      minScoreThreshold: 0.3,
    });

    logSuccess(`✅ ToT Agent initialized`);
    logInfo(`   ID: ${agent.id}`);
    logInfo(`   Max Depth: ${CONFIG.maxDepth}`);
    logInfo(`   Branch Count: ${CONFIG.branchCount}`);
    logInfo(`   Select Count: ${CONFIG.selectCount}`);

    // Initialize agent
    await agent.initialize();

    // Set up progress callback
    agent.setSearchProgressCallback((stats, bestNode) => {
      logInfo(
        `   📊 Depth ${stats.currentDepth}/${CONFIG.maxDepth} | ` +
        `Nodes: ${stats.totalNodes} | ` +
        `Best Score: ${stats.bestScore.toFixed(3)}`
      );
    });

    // ========================================================================
    // Step 4: Execute Complex Task
    // ========================================================================
    logInfo('');
    logInfo('🎯 Step 4: Executing Complex Task...');
    logInfo('-'.repeat(40));
    logInfo(`   Task: ${CONFIG.testTask.substring(0, 80)}...`);
    logInfo('');

    const startTime = Date.now();

    const result = await agent.executeTask(CONFIG.testTask, {
      executionId: randomUUID(),
      sessionId: randomUUID(),
    });

    const elapsed = Date.now() - startTime;

    // ========================================================================
    // Step 5: Print Results
    // ========================================================================
    logInfo('');
    logInfo('📊 Step 5: Results');
    logInfo('='.repeat(60));

    if (result.success) {
      logSuccess('✅ Task completed successfully!');
    } else {
      logWarn('⚠️  Task completed with issues');
    }

    logInfo('');
    logInfo('--- Final Answer ---');
    logInfo(result.content);
    logInfo('');

    logInfo('--- Execution Metadata ---');
    logInfo(`   Execution Time: ${elapsed}ms`);
    logInfo(`   Steps: ${result.metadata?.steps || 'N/A'}`);
    logInfo(`   Tokens Used: ${result.usage?.totalTokens || 'N/A'}`);

    if (result.toolCalls && result.toolCalls.length > 0) {
      logInfo('');
      logInfo('--- Tool Calls ---');
      for (const call of result.toolCalls) {
        logInfo(`   - ${call.toolName}: ${JSON.stringify(call.arguments)}`);
      }
    }

    // ========================================================================
    // Step 6: Export RL Trajectory
    // ========================================================================
    logInfo('');
    logInfo('📈 Step 6: RL Trajectory Export');
    logInfo('='.repeat(60));

    const trajectory = agent.exportRLTrajectory();

    logInfo('');
    logInfo('--- Trajectory Summary ---');
    logInfo(`   Goal: ${trajectory.goal.substring(0, 60)}...`);
    logInfo(`   Final Answer: ${trajectory.finalAnswer.substring(0, 60)}...`);
    logInfo(`   Success: ${trajectory.success}`);
    logInfo(`   Total Tokens: ${trajectory.totalTokens}`);
    logInfo(`   Total Latency: ${trajectory.totalLatency}ms`);

    logInfo('');
    logInfo('--- Search Tree Stats ---');
    logInfo(`   Tree Depth: ${trajectory.metadata.treeDepth}`);
    logInfo(`   Total Nodes: ${trajectory.metadata.totalNodes}`);
    logInfo(`   Pruned Nodes: ${trajectory.metadata.prunedNodes}`);
    logInfo(`   Best Score: ${trajectory.metadata.bestScore.toFixed(3)}`);
    logInfo(`   Worst Score: ${trajectory.metadata.worstScore.toFixed(3)}`);
    logInfo(`   Average Score: ${trajectory.metadata.avgScore.toFixed(3)}`);

    logInfo('');
    logInfo('--- Golden Path (Best Reasoning Chain) ---');
    for (const step of trajectory.goldenPath) {
      logInfo(`   Step ${step.step} (depth=${step.depth}, score=${step.valueScore.toFixed(3)})`);
      logInfo(`     Action: ${step.action.substring(0, 50)}...`);
      if (step.observation) {
        logInfo(`     Observation: ${step.observation.substring(0, 50)}...`);
      }
      logInfo(`     Step Reward: ${step.stepReward.toFixed(4)}`);
    }

    if (trajectory.negativePaths.length > 0) {
      logInfo('');
      logInfo(`--- Negative Paths (${trajectory.negativePaths.length} explored and rejected) ---`);
      for (const path of trajectory.negativePaths.slice(0, 3)) {
        logInfo(`   Path ${path.pathId}: score=${path.finalScore.toFixed(3)}, reason=${path.terminalReason}`);
      }
    }

    // Full JSON output
    logInfo('');
    logInfo('='.repeat(60));
    logInfo('📄 Full RL Trajectory JSON:');
    logInfo('='.repeat(60));
    console.log(JSON.stringify(trajectory, null, 2));

    // ========================================================================
    // Cleanup
    // ========================================================================
    logInfo('');
    logInfo('🧹 Cleanup...');
    await agent.shutdown();
    await toolRegistry.shutdown();

    logSuccess('');
    logSuccess('🎉 Integration Test Complete!');
    logSuccess('');

  } catch (error) {
    logError('');
    logError('❌ Integration Test Failed!');
    logError('');
    logError(String(error));
    
    if (error instanceof Error && error.stack) {
      logError('');
      logError('Stack trace:');
      logError(error.stack);
    }
    
    process.exit(1);
  }
}

// ============================================================================
// Entry Point
// ============================================================================

// Run if executed directly
bootstrap().catch(error => {
  logError('Unhandled error in bootstrap:', error);
  process.exit(1);
});
