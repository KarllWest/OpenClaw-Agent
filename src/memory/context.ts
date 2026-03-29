import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions.js';

const MAX_ESTIMATED_TOKENS = 100_000;
const CHARS_PER_TOKEN = 4;

function estimateTokens(messages: ChatCompletionMessageParam[]): number {
  let chars = 0;
  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      chars += msg.content.length;
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if ('text' in part) chars += (part as { text: string }).text.length;
      }
    }
  }
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

export class ContextManager {
  private messages: ChatCompletionMessageParam[] = [];
  private readonly systemMessage: ChatCompletionMessageParam;

  constructor(systemPrompt: string) {
    this.systemMessage = { role: 'system', content: systemPrompt };
  }

  addUserMessage(content: string): void {
    this.messages.push({ role: 'user', content });
    this.trim();
  }

  addAssistantMessage(msg: ChatCompletionMessageParam): void {
    this.messages.push(msg);
  }

  addToolResult(toolCallId: string, toolName: string, result: string): void {
    this.messages.push({
      role: 'tool',
      tool_call_id: toolCallId,
      content: result,
    } as ChatCompletionMessageParam);
  }

  getMessages(): ChatCompletionMessageParam[] {
    return [this.systemMessage, ...this.messages];
  }

  count(): number {
    return this.messages.length;
  }

  reset(): void {
    this.messages = [];
  }

  // Якщо розмова стає занадто довгою — автоматично обрізаємо старі повідомлення,
  // але завжди зберігаємо останні 10, щоб агент не "забував" що щойно робив.
  private trim(): void {
    const all = [this.systemMessage, ...this.messages];
    if (estimateTokens(all) <= MAX_ESTIMATED_TOKENS) return;

    const minKeep = Math.min(10, this.messages.length);
    let kept = this.messages.slice(-minKeep);

    let start = this.messages.length - minKeep - 1;
    while (start >= 0) {
      const candidate = [this.systemMessage, this.messages[start]!, ...kept];
      if (estimateTokens(candidate) > MAX_ESTIMATED_TOKENS) break;
      kept = [this.messages[start]!, ...kept];
      start--;
    }

    this.messages = kept;
  }
}
