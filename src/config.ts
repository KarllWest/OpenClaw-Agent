import { config as loadEnv } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, '..', '.env') });

export interface Config {
  openaiApiKey: string;
  braveApiKey: string | undefined;
  model: string;
  maxIterations: number;
  maxTokens: number;
}

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}\nCreate a .env file (see .env.example)`);
  }
  return val;
}

export const config: Config = {
  openaiApiKey: requireEnv('OPENAI_API_KEY'),
  braveApiKey: process.env['BRAVE_API_KEY'] || undefined,
  model: process.env['MODEL'] || 'gpt-4o',
  maxIterations: parseInt(process.env['MAX_ITERATIONS'] || '15', 10),
  maxTokens: parseInt(process.env['MAX_TOKENS'] || '4096', 10),
};
