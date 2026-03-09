/**
 * @file CalculatorTool.ts
 * @description Built-in Calculator Tool
 * @zh 内置计算器工具
 * 
 * @example
 * ```typescript
 * const calcTool = new CalculatorTool();
 * 
 * const result = await calcTool.execute({
 *   expression: 'sqrt(16) + 2^3'
 * });
 * 
 * console.log(result.content);
 * // { result: 12, expression: 'sqrt(16) + 2^3' }
 * ```
 */

import { randomUUID } from 'crypto';
import type { ToolDefinition, ToolResult } from '../../../core/types.js';
import type { ToolHandler } from '../../../core/interfaces/IToolRegistry.js';
import type { ToolContext } from '../../../core/types.js';

// ============================================================================
// Tool Definition
// ============================================================================

export const CALCULATOR_TOOL_DEFINITION: ToolDefinition = {
  name: 'calculator',
  description: 'Perform mathematical calculations. Supports basic arithmetic, exponentiation, square root, trigonometric functions, and more.',
  parameters: {
    type: 'object',
    properties: {
      expression: {
        type: 'string',
        description: 'Mathematical expression to evaluate (e.g., "2 + 2", "sqrt(16)", "sin(pi/2)")',
      },
      precision: {
        type: 'number',
        description: 'Number of decimal places (default: 10)',
      },
    },
    required: ['expression'],
  },
};

// ============================================================================
// Safe Math Evaluator
// ============================================================================

/**
 * Safe math expression evaluator
 * @zh 安全数学表达式求值器
 */
class SafeMathEvaluator {
  private static readonly SAFE_FUNCTIONS: Record<string, (x: number) => number> = {
    abs: Math.abs,
    acos: Math.acos,
    asin: Math.asin,
    atan: Math.atan,
    ceil: Math.ceil,
    cos: Math.cos,
    exp: Math.exp,
    floor: Math.floor,
    log: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    pow: Math.pow,
    random: Math.random,
    round: Math.round,
    sin: Math.sin,
    sqrt: Math.sqrt,
    tan: Math.tan,
    trunc: Math.trunc,
    PI: Math.PI,
    E: Math.E,
  };
  
  private static readonly SAFE_CONSTANTS: Record<string, number> = {
    PI: Math.PI,
    E: Math.E,
    LN2: Math.LN2,
    LN10: Math.LN10,
    LOG2E: Math.LOG2E,
    LOG10E: Math.LOG10E,
    SQRT1_2: Math.SQRT1_2,
    SQRT2: Math.SQRT2,
  };

  /**
   * Evaluate a math expression safely
   * @zh 安全地求值数学表达式
   */
  static evaluate(expression: string, precision: number = 10): { result: number; error?: string } {
    try {
      // Preprocess: replace ^ with ** for exponentiation
      let processed = expression
        .replace(/\^/g, '**')
        .replace(/sqrt\(/g, 'Math.sqrt(')
        .replace(/abs\(/g, 'Math.abs(')
        .replace(/sin\(/g, 'Math.sin(')
        .replace(/cos\(/g, 'Math.cos(')
        .replace(/tan\(/g, 'Math.tan(')
        .replace(/log\(/g, 'Math.log(')
        .replace(/log10\(/g, 'Math.log10(')
        .replace(/exp\(/g, 'Math.exp(')
        .replace(/pow\(/g, 'Math.pow(')
        .replace(/PI/g, 'Math.PI')
        .replace(/\bE\b/g, 'Math.E')
        .replace(/\bpi\b/gi, 'Math.PI');

      // Validate: only allow safe characters
      const allowedChars = /^[0-9+\-*/.()% \t]+$/;
      if (!allowedChars.test(processed) && !processed.startsWith('Math.')) {
        return { result: 0, error: 'Invalid characters in expression' };
      }

      // Evaluate with Math context
      const result = Function('"use strict"; return (' + processed + ')')();
      
      if (typeof result !== 'number' || !isFinite(result)) {
        return { result: 0, error: 'Invalid result (not a finite number)' };
      }

      return { result: Number(result.toFixed(precision)) };
    } catch (error) {
      return { result: 0, error: error instanceof Error ? error.message : 'Evaluation failed' };
    }
  }
}

// ============================================================================
// Calculator Tool Class
// ============================================================================

/**
 * Calculator Tool - Perform mathematical calculations
 * @zh 计算器工具 - 执行数学计算
 */
export class CalculatorTool {
  readonly definition: ToolDefinition = CALCULATOR_TOOL_DEFINITION;

  /**
   * Execute calculation
   * @zh 执行计算
   */
  async execute(args: {
    expression: string;
    precision?: number;
  }, context: ToolContext): Promise<ToolResult> {
    const startTime = Date.now();
    const { expression, precision = 10 } = args;

    try {
      const { result, error } = SafeMathEvaluator.evaluate(expression, precision);

      if (error) {
        return {
          toolCallId: randomUUID(),
          success: false,
          content: '',
          error,
          duration: Date.now() - startTime,
        };
      }

      const content = JSON.stringify({
        expression,
        result,
        precision,
      });

      return {
        toolCallId: randomUUID(),
        success: true,
        content,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      return {
        toolCallId: randomUUID(),
        success: false,
        content: '',
        error: error instanceof Error ? error.message : String(error),
        duration: Date.now() - startTime,
      };
    }
  }

  /**
   * Get the handler function for registry
   * @zh 获取用于注册的处理函数
   */
  getHandler(): ToolHandler {
    return async (args: Record<string, unknown>, context: ToolContext) => {
      return this.execute(args as { expression: string; precision?: number }, context);
    };
  }
}

// ============================================================================
// Factory Function
// ============================================================================

/**
 * Create Calculator Tool instance
 * @zh 创建计算器工具实例
 */
export function createCalculatorTool(): CalculatorTool {
  return new CalculatorTool();
}
