import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';
import { bashSchema, bashHandler } from './bash.js';
import { fileReadSchema, fileReadHandler } from './fileRead.js';
import { fileWriteSchema, fileWriteHandler } from './fileWrite.js';
import { webFetchSchema, webFetchHandler } from './webFetch.js';
import { webSearchSchema, webSearchHandler } from './webSearch.js';
import { codeRunSchema, codeRunHandler } from './codeRun.js';

export type ToolHandler = (args: Record<string, unknown>) => Promise<string>;

// Кожен інструмент — це пара: schema (що він вміє, для моделі) + handler (реальний код).
// Щоб додати новий інструмент — просто додаєш сюди ще один рядок.
export const toolSchemas: ChatCompletionTool[] = [
  bashSchema,
  fileReadSchema,
  fileWriteSchema,
  webFetchSchema,
  webSearchSchema,
  codeRunSchema,
];

export const toolHandlers: Record<string, ToolHandler> = {
  bash: bashHandler,
  file_read: fileReadHandler,
  file_write: fileWriteHandler,
  web_fetch: webFetchHandler,
  web_search: webSearchHandler,
  code_run: codeRunHandler,
};

export async function executeTool(name: string, argsJson: string): Promise<string> {
  const handler = toolHandlers[name];
  if (!handler) return `Error: unknown tool "${name}"`;

  let args: Record<string, unknown>;
  try {
    args = JSON.parse(argsJson) as Record<string, unknown>;
  } catch {
    return `Error: invalid JSON arguments for tool "${name}": ${argsJson}`;
  }

  try {
    return await handler(args);
  } catch (err: unknown) {
    return `Tool "${name}" threw an error: ${(err as Error).message}`;
  }
}
