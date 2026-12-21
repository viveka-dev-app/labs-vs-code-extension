import { appendFileSync, closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { TraceStore } from './store';
import { normalizeEvent } from './normalizer';

export class TraceFileTailer {
  private offset = 0;
  private buffer = '';
  private decoder = new StringDecoder('utf8');
  private timer?: ReturnType<typeof setInterval>;
  private stopped = false;

  constructor(private readonly store: TraceStore, private readonly runId: string, private readonly filePath: string, private readonly onWarning?: (w: string) => void, private readonly onEvent?: (runId: string, event: unknown, revision: number) => void, private readonly savedPath?: string) {}

  start(intervalMs = 100): void {
    if (this.savedPath) {
      const first = readFileSync(this.savedPath, 'utf8').split(/\r?\n/, 1)[0];
      const event = normalizeEvent(JSON.parse(first) as unknown, this.runId).event;
      if (!event || event.type !== 'run.started') throw new Error('Invalid saved run start.');
      const result = this.store.ingest(this.runId, event, Date.now());
      if (result.accepted) this.onEvent?.(this.runId, event, result.revision);
    }
    this.readChunk();
    this.timer = setInterval(() => this.readChunk(), intervalMs);
  }

  private readChunk(): void {
    if (this.stopped) return;
    try {
      const st = statSync(this.filePath);
      if (st.size < this.offset) { this.offset = 0; this.buffer = ''; this.decoder = new StringDecoder('utf8'); this.onWarning?.('incoming trace was truncated'); }
      if (st.size === this.offset) return;
      const count = Math.min(st.size - this.offset, 1024 * 1024);
      const bytes = Buffer.alloc(count);
      const fd = openSync(this.filePath, 'r');
      let read: number;
      try { read = readSync(fd, bytes, 0, count, this.offset); } finally { closeSync(fd); }
      this.offset += read;
      this.buffer += this.decoder.write(bytes.subarray(0, read));
      if (this.buffer.length > 65536 && !this.buffer.includes('\n')) { this.buffer = ''; this.onWarning?.('oversized incoming trace line omitted'); return; }
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let raw: unknown;
        try { raw = JSON.parse(trimmed); } catch { this.onWarning?.('invalid JSON line'); continue; }
        const normalized = normalizeEvent(raw, this.runId);
        if (normalized.warnings.length) normalized.warnings.forEach(w => this.onWarning?.(w));
        if (normalized.event) { const result = this.store.ingest(this.runId, normalized.event, Date.now()); if (result.accepted) { if (this.savedPath) appendFileSync(this.savedPath, JSON.stringify(normalized.event) + '\n', 'utf8'); this.onEvent?.(this.runId, normalized.event, result.revision); } }
      }
    } catch {
      // file may not exist yet
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    for (let i = 0; i < 10; i++) { this.readChunk(); try { if (this.offset >= statSync(this.filePath).size) break; } catch { break; } }
    // final flush attempt
    await new Promise(resolve => setTimeout(resolve, 50));
    for (let i = 0; i < 10; i++) { this.readChunk(); try { if (this.offset >= statSync(this.filePath).size) break; } catch { break; } }
    if (this.buffer.trim()) this.onWarning?.('incomplete incoming trace line omitted');
    this.stopped = true;
  }
}
