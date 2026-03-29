import { Chalk } from 'chalk';

// Force colors even when VSCode terminal doesn't advertise color support
const chalk = new Chalk({ level: process.env['FORCE_COLOR'] ? 3 : (process.stdout.hasColors?.() ? 3 : 1) });

const TRUNCATE_LIMIT = 800;

function truncate(text: string, limit = TRUNCATE_LIMIT): string {
  if (text.length <= limit) return text;
  return text.slice(0, limit) + chalk.dim(` ... [+${text.length - limit} chars]`);
}

export const log = {
  banner(): void {
    console.log('');
    console.log(chalk.bold.cyan('╔═══════════════════════════════════════╗'));
    console.log(chalk.bold.cyan('║') + chalk.bold.white('   🦀  OpenClaw Agent  v1.0             ') + chalk.bold.cyan('║'));
    console.log(chalk.bold.cyan('║') + chalk.dim('   Powered by OpenAI GPT-4o             ') + chalk.bold.cyan('║'));
    console.log(chalk.bold.cyan('╚═══════════════════════════════════════╝'));
    console.log('');
    console.log(chalk.dim('Commands: /help  /reset  /history  /exit'));
    console.log('');
  },

  help(): void {
    console.log('');
    console.log(chalk.bold.white('Available commands:'));
    console.log(chalk.cyan('  /help     ') + 'Show this help message');
    console.log(chalk.cyan('  /reset    ') + 'Clear conversation history');
    console.log(chalk.cyan('  /history  ') + 'Show number of messages in context');
    console.log(chalk.cyan('  /exit     ') + 'Exit the agent');
    console.log('');
    console.log(chalk.bold.white('Available tools:'));
    console.log(chalk.yellow('  bash       ') + 'Execute shell commands');
    console.log(chalk.yellow('  file_read  ') + 'Read file contents');
    console.log(chalk.yellow('  file_write ') + 'Write or append to files');
    console.log(chalk.yellow('  web_fetch  ') + 'Fetch content from a URL');
    console.log(chalk.yellow('  web_search ') + 'Search the web');
    console.log(chalk.yellow('  code_run   ') + 'Execute JavaScript/TypeScript code');
    console.log('');
  },

  user(msg: string): void {
    console.log(chalk.dim.cyan('\n[You] ') + chalk.white(msg));
  },

  agentPrefix(): void {
    process.stdout.write(chalk.bold.green('\n[Agent] '));
  },

  agentStream(text: string): void {
    process.stdout.write(chalk.white(text));
  },

  agentEnd(): void {
    process.stdout.write('\n');
  },

  toolCall(name: string, args: string): void {
    let preview = args;
    try {
      const parsed = JSON.parse(args);
      const first = Object.values(parsed)[0];
      if (typeof first === 'string') {
        preview = first.slice(0, 80) + (first.length > 80 ? '...' : '');
      }
    } catch {
      preview = args.slice(0, 80);
    }
    console.log(chalk.bold.yellow(`\n[Tool: ${name}] `) + chalk.dim(preview));
  },

  toolResult(result: string): void {
    console.log(chalk.dim('  → ') + chalk.dim.white(truncate(result)));
  },

  error(msg: string): void {
    console.error(chalk.bold.red('\n[Error] ') + chalk.red(msg));
  },

  info(msg: string): void {
    console.log(chalk.bold.blue('\n[Info] ') + chalk.blue(msg));
  },

  reset(): void {
    console.log(chalk.bold.magenta('\n[Reset] ') + 'Conversation history cleared.');
  },

  goodbye(): void {
    console.log('\n' + chalk.bold.cyan('Goodbye! 🦀') + '\n');
  },
};
