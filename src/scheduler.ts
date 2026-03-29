import { schedule, type ScheduledTask } from 'node-cron';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { ContextManager } from './memory/context.js';
import { streamAgent, buildSystemPrompt } from './agent.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STORE = resolve(__dirname, '..', 'automations.json');

export interface AutomationLog {
  runAt: string;
  status: 'ok' | 'error';
  summary: string;
}

export interface Automation {
  id: string;
  name: string;
  task: string;
  cron: string;
  cronLabel: string;
  intervalKey: string;
  enabled: boolean;
  createdAt: string;
  lastRun?: string;
  lastStatus?: 'ok' | 'error';
  lastSummary?: string;
  logs: AutomationLog[];
}

// Готові пресети інтервалів щоб не писати cron вручну.
// 6-польовий формат (секунди) вмикається через { scheduled: true } в node-cron.
export const INTERVALS: Record<string, { cron: string; label: string; useSeconds?: boolean }> = {
  '30s': { cron: '*/30 * * * * *', label: 'Кожні 30 секунд (тест)', useSeconds: true },
  '1m':  { cron: '* * * * *',      label: 'Кожну хвилину' },
  '5m':  { cron: '*/5 * * * *',    label: 'Кожні 5 хвилин' },
  '15m': { cron: '*/15 * * * *',   label: 'Кожні 15 хвилин' },
  '30m': { cron: '*/30 * * * *',   label: 'Кожні 30 хвилин' },
  '1h':  { cron: '0 * * * *',      label: 'Щогодини' },
  '6h':  { cron: '0 */6 * * *',    label: 'Кожні 6 годин' },
  '1d':  { cron: '0 9 * * *',      label: 'Щодня о 9:00' },
};

class AutomationScheduler {
  private automations: Map<string, Automation> = new Map();
  private tasks: Map<string, ScheduledTask> = new Map();
  // Захист від накопичення запусків: якщо агент ще виконує задачу — пропускаємо черговий тік
  private running: Set<string> = new Set();

  constructor() {
    this.load();
    // Відновлюємо задачі після перезапуску сервера
    for (const auto of this.automations.values()) {
      if (auto.enabled) this.startTask(auto);
    }
  }

  private load() {
    if (!existsSync(STORE)) return;
    try {
      const raw = JSON.parse(readFileSync(STORE, 'utf-8')) as Automation[];
      for (const a of raw) this.automations.set(a.id, a);
    } catch {}
  }

  private save() {
    writeFileSync(STORE, JSON.stringify([...this.automations.values()], null, 2));
  }

  getAll(): Automation[] {
    return [...this.automations.values()];
  }

  get(id: string): Automation | undefined {
    return this.automations.get(id);
  }

  create(name: string, task: string, intervalKey: string): Automation {
    const interval = INTERVALS[intervalKey] ?? INTERVALS['30m']!;
    const auto: Automation = {
      id: Date.now().toString(36),
      name,
      task,
      cron: interval.cron,
      cronLabel: interval.label,
      intervalKey,
      enabled: true,
      createdAt: new Date().toISOString(),
      logs: [],
    };
    this.automations.set(auto.id, auto);
    this.save();
    this.startTask(auto);
    return auto;
  }

  toggle(id: string): Automation | null {
    const auto = this.automations.get(id);
    if (!auto) return null;
    auto.enabled = !auto.enabled;
    if (auto.enabled) {
      this.startTask(auto);
    } else {
      this.tasks.get(id)?.stop();
      this.tasks.delete(id);
    }
    this.save();
    return auto;
  }

  delete(id: string): boolean {
    if (!this.automations.has(id)) return false;
    this.tasks.get(id)?.stop();
    this.tasks.delete(id);
    this.automations.delete(id);
    this.save();
    return true;
  }

  // Запустити прямо зараз, незалежно від розкладу
  async runNow(id: string): Promise<AutomationLog | null> {
    const auto = this.automations.get(id);
    if (!auto) return null;
    return this.execute(auto);
  }

  private startTask(auto: Automation) {
    const interval = INTERVALS[auto.intervalKey ?? ''] ?? {};
    const task = schedule(
      auto.cron,
      () => {
        if (this.running.has(auto.id)) {
          console.log(`  ⏭️  Skipping "${auto.name}" — still running`);
          return;
        }
        void this.execute(auto);
      },
      { scheduled: true, ...(interval.useSeconds ? { useUnifiedScheduler: false } : {}) },
    );
    this.tasks.set(auto.id, task);
  }

  private async execute(auto: Automation): Promise<AutomationLog> {
    this.running.add(auto.id);
    console.log(`\n  ⚙️  Running automation: ${auto.name}`);
    const context = new ContextManager(buildSystemPrompt());
    let fullText = '';

    try {
      for await (const event of streamAgent(auto.task, context)) {
        if (event.type === 'text') fullText += event.content;
      }
      const log: AutomationLog = {
        runAt: new Date().toISOString(),
        status: 'ok',
        summary: fullText.slice(0, 500),
      };
      this.recordLog(auto.id, log);
      console.log(`  ✅  Done: ${auto.name}`);
      return log;
    } catch (err) {
      const log: AutomationLog = {
        runAt: new Date().toISOString(),
        status: 'error',
        summary: (err as Error).message,
      };
      this.recordLog(auto.id, log);
      console.log(`  ❌  Error: ${auto.name} — ${(err as Error).message}`);
      return log;
    } finally {
      this.running.delete(auto.id);
    }
  }

  private recordLog(id: string, log: AutomationLog) {
    const auto = this.automations.get(id);
    if (!auto) return;
    auto.lastRun = log.runAt;
    auto.lastStatus = log.status;
    auto.lastSummary = log.summary;
    // Зберігаємо тільки останні 20 запусків
    auto.logs = [log, ...auto.logs].slice(0, 20);
    this.save();
  }
}

export const scheduler = new AutomationScheduler();
