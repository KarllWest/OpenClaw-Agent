import OpenAI from 'openai';
import type {
  ChatCompletionMessageParam,
  ChatCompletionAssistantMessageParam,
} from 'openai/resources/chat/completions.js';
import { config } from './config.js';
import { ContextManager } from './memory/context.js';
import { toolSchemas, executeTool } from './tools/index.js';

export type AgentEvent =
  | { type: 'text'; content: string }
  | { type: 'tool_call'; name: string; args: string }
  | { type: 'tool_result'; name: string; result: string }
  | { type: 'error'; message: string }
  | { type: 'done' };

const openai = new OpenAI({ apiKey: config.openaiApiKey });

interface AccumulatedToolCall {
  index: number;
  id: string;
  name: string;
  arguments: string;
}

// Генератор (function*) — замість одного return надсилає події через yield.
// Саме тому текст з'являється поступово, а не після тривалого очікування.
export async function* streamAgent(
  userInput: string,
  context: ContextManager,
): AsyncGenerator<AgentEvent> {
  context.addUserMessage(userInput);

  // ReAct цикл: подумав → викликав інструмент → побачив результат → повторив.
  // Це і є різниця між звичайним чатботом і агентом — він може діяти кілька разів.
  for (let iteration = 0; iteration < config.maxIterations; iteration++) {
    const stream = await openai.chat.completions.create({
      model: config.model,
      messages: context.getMessages(),
      tools: toolSchemas,
      tool_choice: 'auto',
      stream: true,
      max_tokens: config.maxTokens,
    });

    let textContent = '';
    let finishReason: string | null = null;
    const toolCallMap = new Map<number, AccumulatedToolCall>();

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      const fr = chunk.choices[0]?.finish_reason;
      if (fr) finishReason = fr;

      if (delta?.content) {
        textContent += delta.content;
        yield { type: 'text', content: delta.content };
      }

      // Виклики інструментів приходять частинами — склеюємо їх по індексу
      // перед тим як виконати
      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index;
          if (!toolCallMap.has(idx)) {
            toolCallMap.set(idx, { index: idx, id: '', name: '', arguments: '' });
          }
          const entry = toolCallMap.get(idx)!;
          if (tc.id) entry.id += tc.id;
          if (tc.function?.name) entry.name += tc.function.name;
          if (tc.function?.arguments) entry.arguments += tc.function.arguments;
        }
      }
    }

    const toolCalls = Array.from(toolCallMap.values());

    const assistantMessage: ChatCompletionAssistantMessageParam = {
      role: 'assistant',
      content: textContent || null,
    };
    if (toolCalls.length > 0) {
      assistantMessage.tool_calls = toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function' as const,
        function: { name: tc.name, arguments: tc.arguments },
      }));
    }
    context.addAssistantMessage(assistantMessage as ChatCompletionMessageParam);

    if (finishReason === 'stop' || toolCalls.length === 0) {
      yield { type: 'done' };
      return;
    }

    for (const tc of toolCalls) {
      yield { type: 'tool_call', name: tc.name, args: tc.arguments };
      const result = await executeTool(tc.name, tc.arguments);
      yield { type: 'tool_result', name: tc.name, result };
      context.addToolResult(tc.id, tc.name, result);
    }
  }

  yield { type: 'error', message: `Max iterations (${config.maxIterations}) reached.` };
  yield { type: 'done' };
}

export function buildSystemPrompt(): string {
  const now = new Date().toISOString().slice(0, 10);
  const platform = process.platform;
  const cwd = process.cwd();

  return `You are OpenClaw Agent, a highly capable AI assistant with tools to accomplish any task.

Current date: ${now}
Platform: ${platform}
Working directory: ${cwd}

## Available tools
- **bash**: Execute shell commands (file ops, scripts, git, npm, etc.)
- **file_read**: Read any file's contents
- **file_write**: Write or append to files (creates directories as needed)
- **web_fetch**: Fetch and read any URL (auto-strips HTML to text)
- **web_search**: Search the web for information
- **code_run**: Execute JavaScript or TypeScript code directly

## How to work
1. Think step by step before acting
2. Use tools to gather information before making changes
3. Verify your work — read files after writing them if correctness matters
4. When you hit an error, adapt — don't repeat the same failing action
5. When the task is complete, give a clear summary of what you did

## Rules
- Never make up file contents, command output, or search results — always use tools
- For destructive operations (delete, overwrite), confirm the action is correct first
- Keep responses focused and actionable
- **Never use LaTeX notation** (\\[ \\] \\( \\)). Write math as plain text or use Unicode: × ÷ ≈ ≠ ²
- Format responses with Markdown (bold, code blocks, lists) for readability`;
}
