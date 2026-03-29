import { readFile } from 'fs/promises';
import { resolve } from 'path';
import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';

const MAX_CONTENT = 20_000;

export const fileReadSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'file_read',
    description:
      'Read the contents of a file. Returns the file content as text. Large files are truncated.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Absolute or relative path to the file.',
        },
      },
      required: ['path'],
    },
  },
};

export async function fileReadHandler(args: Record<string, unknown>): Promise<string> {
  const filePath = String(args['path'] ?? '');
  if (!filePath) return 'Error: path is required';

  try {
    const content = await readFile(resolve(filePath), 'utf-8');
    if (content.length > MAX_CONTENT) {
      return content.slice(0, MAX_CONTENT) + `\n\n[TRUNCATED: file is ${content.length} chars, showing first ${MAX_CONTENT}]`;
    }
    return content || '(empty file)';
  } catch (err: unknown) {
    return `Error reading file: ${(err as NodeJS.ErrnoException).message}`;
  }
}
