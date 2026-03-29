import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';
import { config } from '../config.js';

const TIMEOUT_MS = 10_000;

export const webSearchSchema: ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'web_search',
    description:
      'Search the web for information. Returns a list of relevant results with titles, URLs, and descriptions.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search query.',
        },
        count: {
          type: 'number',
          description: 'Number of results to return (1-10). Default: 5.',
        },
      },
      required: ['query'],
    },
  },
};

interface BraveResult {
  title: string;
  url: string;
  description?: string;
}

interface BraveResponse {
  web?: { results?: BraveResult[] };
}

interface DuckDuckGoResult {
  Text?: string;
  FirstURL?: string;
  Result?: string;
}

interface DuckDuckGoResponse {
  AbstractTitle?: string;
  AbstractText?: string;
  AbstractURL?: string;
  RelatedTopics?: DuckDuckGoResult[];
}

async function searchBrave(query: string, count: number): Promise<string> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': config.braveApiKey!,
    },
  });

  if (!res.ok) throw new Error(`Brave API: ${res.status} ${res.statusText}`);

  const data = await res.json() as BraveResponse;
  const results = data.web?.results ?? [];

  if (results.length === 0) return 'No results found.';

  return results.slice(0, count).map((r, i) =>
    `${i + 1}. ${r.title}\n   URL: ${r.url}\n   ${r.description ?? ''}`
  ).join('\n\n');
}

async function searchDuckDuckGo(query: string, count: number): Promise<string> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'OpenClaw-Agent/1.0' },
  });

  if (!res.ok) throw new Error(`DuckDuckGo API: ${res.status} ${res.statusText}`);

  const data = await res.json() as DuckDuckGoResponse;
  const lines: string[] = [];
  let idx = 1;

  if (data.AbstractText && data.AbstractURL) {
    lines.push(`${idx++}. ${data.AbstractTitle ?? 'Result'}\n   URL: ${data.AbstractURL}\n   ${data.AbstractText}`);
  }

  for (const topic of (data.RelatedTopics ?? []).slice(0, count - lines.length)) {
    if (topic.FirstURL && topic.Text) {
      lines.push(`${idx++}. ${topic.Text.slice(0, 120)}\n   URL: ${topic.FirstURL}`);
    }
    if (idx > count) break;
  }

  return lines.length > 0 ? lines.join('\n\n') : 'No results found. Try a different query or use web_fetch with a specific URL.';
}

export async function webSearchHandler(args: Record<string, unknown>): Promise<string> {
  const query = String(args['query'] ?? '');
  const count = Math.min(10, Math.max(1, Number(args['count'] ?? 5)));

  if (!query) return 'Error: query is required';

  try {
    if (config.braveApiKey) {
      return await searchBrave(query, count);
    } else {
      return await searchDuckDuckGo(query, count);
    }
  } catch (err: unknown) {
    return `Search error: ${(err as Error).message}`;
  }
}
