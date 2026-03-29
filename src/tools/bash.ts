import { spawn } from 'child_process';
import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';

const MAX_OUTPUT = 8000;
const TIMEOUT_MS = 30_000;

export const bashSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'bash',
    description:
      'Execute a shell command and return its output. Use for file system operations, running scripts, installing packages, git commands, etc. Commands run in the current working directory.',
    parameters: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          description: 'The shell command to execute.',
        },
      },
      required: ['command'],
    },
  },
};

export async function bashHandler(args: Record<string, unknown>): Promise<string> {
  const command = String(args['command'] ?? '');
  if (!command.trim()) return 'Error: empty command';

  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32';
    const proc = spawn(isWindows ? 'cmd' : 'sh', [isWindows ? '/c' : '-c', command], {
      stdio: 'pipe',
      timeout: TIMEOUT_MS,
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });

    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      resolve(`[TIMEOUT] Command exceeded ${TIMEOUT_MS / 1000}s limit.\nPartial stdout:\n${stdout.slice(0, 2000)}`);
    }, TIMEOUT_MS);

    proc.on('close', (code) => {
      clearTimeout(timer);
      let output = '';
      if (stdout) output += stdout;
      if (stderr) output += (stdout ? '\n[stderr]\n' : '[stderr]\n') + stderr;
      if (!output) output = `(no output)`;
      output += `\n[exit code: ${code ?? 'null'}]`;

      if (output.length > MAX_OUTPUT) {
        output = output.slice(0, MAX_OUTPUT) + `\n... [truncated, ${output.length - MAX_OUTPUT} chars omitted]`;
      }
      resolve(output);
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve(`[Error spawning command]: ${err.message}`);
    });
  });
}
