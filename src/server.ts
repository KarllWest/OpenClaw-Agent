import express from 'express';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { ContextManager } from './memory/context.js';
import { streamAgent, buildSystemPrompt } from './agent.js';
import { scheduler, INTERVALS } from './scheduler.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());
app.use(express.static(resolve(__dirname, '..', 'public')));

const context = new ContextManager(buildSystemPrompt());

// ── Chat (SSE) ───────────────────────────────────────────────────────────────
app.post('/chat', async (req, res) => {
  const message = String((req.body as { message?: string }).message ?? '').trim();
  if (!message) { res.status(400).json({ error: 'message is required' }); return; }

  // SSE — сервер тримає з'єднання відкритим і пушить події в браузер у реальному часі
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    for await (const event of streamAgent(message, context)) send(event.type, event);
  } catch (err: unknown) {
    send('error', { type: 'error', message: (err as Error).message });
    send('done', { type: 'done' });
  }
  res.end();
});

app.post('/reset', (_req, res) => { context.reset(); res.json({ ok: true }); });

app.get('/status', (_req, res) => res.json({ model: config.model, messages: context.count() }));

// ── Automations ──────────────────────────────────────────────────────────────
app.get('/automations', (_req, res) => res.json(scheduler.getAll()));

app.get('/automations/intervals', (_req, res) => res.json(INTERVALS));

app.post('/automations', (req, res) => {
  const { name, task, interval } = req.body as { name?: string; task?: string; interval?: string };
  if (!name || !task || !interval) {
    res.status(400).json({ error: 'name, task, interval required' }); return;
  }
  const auto = scheduler.create(name.trim(), task.trim(), interval);
  res.json(auto);
});

app.post('/automations/:id/toggle', (req, res) => {
  const auto = scheduler.toggle(req.params['id'] ?? '');
  if (!auto) { res.status(404).json({ error: 'not found' }); return; }
  res.json(auto);
});

app.post('/automations/:id/run', async (req, res) => {
  const log = await scheduler.runNow(req.params['id'] ?? '');
  if (!log) { res.status(404).json({ error: 'not found' }); return; }
  res.json(log);
});

app.delete('/automations/:id', (req, res) => {
  const ok = scheduler.delete(req.params['id'] ?? '');
  if (!ok) { res.status(404).json({ error: 'not found' }); return; }
  res.json({ ok: true });
});

// ── Start ────────────────────────────────────────────────────────────────────
const PORT = 8080;
app.listen(PORT, () => {
  console.log('');
  console.log('  🦀  OpenClaw Agent');
  console.log(`  ➜  http://localhost:${PORT}`);
  console.log('');
  console.log('  Press Ctrl+C to stop');
  console.log('');
});
