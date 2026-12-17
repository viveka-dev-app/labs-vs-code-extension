import { readFileSync, statSync } from 'node:fs';
import { TraceStore } from './store';
import { normalizeEvent } from './normalizer';

export class TraceFileTailer {
  private offset = 0;
  private buffer = '';
  private timer?: ReturnType<typeof setInterval>;
  private stopped = false;

  constructor(private readonly store: TraceStore, private readonly runId: string, private readonly filePath: string, private readonly onWarning?: (w: string) => void, private readonly onEvent?: (runId: string, event: unknown, revision: number) => void) {}

  start(intervalMs = 100): void {
    this.readChunk();
    this.timer = setInterval(() => this.readChunk(), intervalMs);
  }

  private readChunk(): void {
    if (this.stopped) return;
    try {
      const st = statSync(this.filePath);
      if (st.size < this.offset) { this.offset = 0; this.buffer = ''; }
      if (st.size === this.offset) return;
      const fd = readFileSync(this.filePath);
      const chunk = fd.slice(this.offset).toString('utf8');
      this.offset = st.size;
      this.buffer += chunk;
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let raw: unknown;
        try { raw = JSON.parse(trimmed); } catch { this.onWarning?.('invalid JSON line'); continue; }
        const normalized = normalizeEvent(raw, this.runId);
        if (normalized.warnings.length) normalized.warnings.forEach(w => this.onWarning?.(w));
        if (normalized.event) { const result = this.store.ingest(this.runId, normalized.event, Date.now()); if (result.accepted) this.onEvent?.(this.runId, normalized.event, result.revision); }
      }
    } catch {
      // file may not exist yet
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.readChunk();
    // final flush attempt
    await new Promise(resolve => setTimeout(resolve, 50));
    this.readChunk();
    this.stopped = true;
  }
}
