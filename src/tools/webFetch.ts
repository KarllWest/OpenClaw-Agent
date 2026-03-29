import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';

const MAX_CONTENT = 15_000;
const TIMEOUT_MS = 15_000;

export const webFetchSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'web_fetch',
    description:
      'Fetch the content of a URL and return it as text. HTML is stripped to plain text. Useful for reading documentation, APIs, or any web page.',
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The full URL to fetch (must start with http:// or https://).',
        },
      },
      required: ['url'],
    },
  },
};

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s{3,}/g, '\n\n')
    .trim();
}

export async function webFetchHandler(args: Record<string, unknown>): Promise<string> {
  const url = String(args['url'] ?? '');
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return 'Error: URL must start with http:// or https://';
  }

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; OpenClaw-Agent/1.0)',
      },
    });

    if (!res.ok) {
      return `HTTP ${res.status} ${res.statusText} for ${url}`;
    }

    const contentType = res.headers.get('content-type') ?? '';
    let text = await res.text();

    if (contentType.includes('text/html')) {
      text = stripHtml(text);
    }

    if (text.length > MAX_CONTENT) {
      text = text.slice(0, MAX_CONTENT) + `\n\n[TRUNCATED: ${text.length} chars total, showing first ${MAX_CONTENT}]`;
    }

    return text || '(empty response)';
  } catch (err: unknown) {
    return `Fetch error: ${(err as Error).message}`;
  }
}
