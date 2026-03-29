import { writeFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { spawn } from 'child_process';
import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';

const MAX_OUTPUT = 8000;
const TIMEOUT_MS = 30_000;

export const codeRunSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'code_run',
    description:
      'Execute JavaScript or TypeScript code and return the output. Great for calculations, data processing, generating output, or testing logic.',
    parameters: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'The JavaScript or TypeScript code to execute.',
        },
        language: {
          type: 'string',
          enum: ['javascript', 'typescript'],
          description: 'Programming language. Defaults to "javascript".',
        },
      },
      required: ['code'],
    },
  },
};

async function runProcess(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { stdio: 'pipe' });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      resolve(`[TIMEOUT] Exceeded ${TIMEOUT_MS / 1000}s.\nPartial output:\n${stdout.slice(0, 2000)}`);
    }, TIMEOUT_MS);

    proc.on('close', (code) => {
      clearTimeout(timer);
      let output = stdout;
      if (stderr) output += (stdout ? '\n[stderr]\n' : '[stderr]\n') + stderr;
      if (!output.trim()) output = '(no output)';
      output += `\n[exit code: ${code ?? 'null'}]`;
      if (output.length > MAX_OUTPUT) {
        output = output.slice(0, MAX_OUTPUT) + `\n... [truncated]`;
      }
      resolve(output);
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve(`[Spawn error]: ${err.message}`);
    });
  });
}

export async function codeRunHandler(args: Record<string, unknown>): Promise<string> {
  const code = String(args['code'] ?? '');
  const language = String(args['language'] ?? 'javascript');

  if (!code.trim()) return 'Error: code is required';

  const ext = language === 'typescript' ? 'ts' : 'mjs';
  const tmpFile = join(tmpdir(), `openclaw_${Date.now()}.${ext}`);

  try {
    await writeFile(tmpFile, code, 'utf-8');

    let result: string;
    if (language === 'typescript') {
      result = await runProcess('tsx', [tmpFile]);
      if (result.includes('[Spawn error]')) {
        // fallback: try npx tsx
        result = await runProcess('npx', ['tsx', tmpFile]);
      }
    } else {
      result = await runProcess('node', [tmpFile]);
    }

    return result;
  } catch (err: unknown) {
    return `Error: ${(err as Error).message}`;
  } finally {
    unlink(tmpFile).catch(() => {/* ignore cleanup errors */});
  }
}
