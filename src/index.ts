import * as readline from 'readline';
import { config } from './config.js';
import { ContextManager } from './memory/context.js';
import { streamAgent, buildSystemPrompt } from './agent.js';
import { log } from './utils/logger.js';

async function main(): Promise<void> {
  void config; // validate API key early — throws with clear message if missing

  log.banner();

  const context = new ContextManager(buildSystemPrompt());

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const PROMPT = '\x1b[36m[You]\x1b[0m ';
  rl.setPrompt(PROMPT);

  async function handleLine(rawLine: string): Promise<void> {
    const line = rawLine.trim();

    if (!line) return;

    if (line === '/exit' || line === '/quit' || line === 'exit' || line === 'quit') {
      log.goodbye();
      rl.close();
      process.exit(0);
    }

    if (line === '/help') {
      log.help();
      return;
    }

    if (line === '/reset') {
      context.reset();
      log.reset();
      return;
    }

    if (line === '/history') {
      log.info(`${context.count()} messages in context`);
      return;
    }

    if (line.startsWith('/')) {
      log.error(`Unknown command: ${line}  (type /help for the list)`);
      return;
    }

    try {
      log.agentPrefix();
      for await (const event of streamAgent(line, context)) {
        if (event.type === 'text') log.agentStream(event.content);
        else if (event.type === 'tool_call') { log.agentEnd(); log.toolCall(event.name, event.args); }
        else if (event.type === 'tool_result') log.toolResult(event.result);
        else if (event.type === 'error') log.error(event.message);
        else if (event.type === 'done') log.agentEnd();
      }
    } catch (err: unknown) {
      const msg = (err as Error).message ?? String(err);
      log.error(msg);
      if (msg.includes('401') || msg.includes('Incorrect API key')) {
        log.error('Invalid API key — check OPENAI_API_KEY in .env');
      } else if (msg.includes('429')) {
        log.error('Rate limit hit. Wait a moment and try again.');
      } else if (msg.includes('context_length_exceeded')) {
        log.error('Context too long — use /reset to clear history.');
      }
    }
  }

  rl.on('line', async (line) => {
    rl.pause();
    await handleLine(line);
    rl.resume();
    rl.prompt();
  });

  rl.on('close', () => {
    log.goodbye();
    process.exit(0);
  });

  process.on('SIGINT', () => {
    console.log('');
    log.goodbye();
    process.exit(0);
  });

  rl.prompt();
}

main().catch((err: unknown) => {
  console.error('\x1b[31m[Fatal]\x1b[0m', (err as Error).message ?? err);
  process.exit(1);
});
