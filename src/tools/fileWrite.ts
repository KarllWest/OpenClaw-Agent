import { writeFile, appendFile, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';

export const fileWriteSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'file_write',
    description:
      'Write or append text content to a file. Creates parent directories if needed.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Absolute or relative path to the file.',
        },
        content: {
          type: 'string',
          description: 'Text content to write.',
        },
        mode: {
          type: 'string',
          enum: ['write', 'append'],
          description: '"write" overwrites the file, "append" adds to the end. Defaults to "write".',
        },
      },
      required: ['path', 'content'],
    },
  },
};

export async function fileWriteHandler(args: Record<string, unknown>): Promise<string> {
  const filePath = String(args['path'] ?? '');
  const content = String(args['content'] ?? '');
  const mode = String(args['mode'] ?? 'write');

  if (!filePath) return 'Error: path is required';

  try {
    const absPath = resolve(filePath);
    await mkdir(dirname(absPath), { recursive: true });

    if (mode === 'append') {
      await appendFile(absPath, content, 'utf-8');
      return `Appended ${content.length} chars to ${absPath}`;
    } else {
      await writeFile(absPath, content, 'utf-8');
      return `Written ${content.length} chars to ${absPath}`;
    }
  } catch (err: unknown) {
    return `Error writing file: ${(err as NodeJS.ErrnoException).message}`;
  }
}
