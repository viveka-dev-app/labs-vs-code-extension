import { RunInfo, RunStatus, StoredEvent, TraceEvent, TraceStoreSnapshot, RunSnapshot } from './types';

const MAX_EVENTS_PER_RUN = 10000;

export interface IngestResult { accepted: boolean; duplicate: boolean; revision: number; storeRevision: number; warnings: string[] }

export class TraceStore {
  private runs = new Map<string, RunInfo>();
  private events = new Map<string, StoredEvent[]>();
  private runRevision = new Map<string, number>();
  private seen = new Set<string>();
  private storeRevision = 0;
  private ingestCounter = 0;
  private lessonKey?: string;
  private selectionRevision = 0;
  private selectedRunId?: string;
  private omitted = new Map<string, number>();

  setSelection(lessonKey: string | undefined, selectionRevision: number): void {
    this.lessonKey = lessonKey;
    this.selectionRevision = selectionRevision;
  }

  startRun(runId: string, lessonKey: string, startedAt: number, topology?: RunInfo['topology']): RunInfo {
    const run: RunInfo = { runId, lessonKey, startedAt, status: 'starting', traceQuality: 'none', topology, schemaVersion: 1 };
    this.runs.set(runId, run);
    this.events.set(runId, []);
    this.runRevision.set(runId, 0);
    this.omitted.set(runId, 0);
    this.storeRevision++;
    this.selectedRunId = runId;
    return run;
  }

  getRun(runId: string): RunInfo | undefined { return this.runs.get(runId); }
  getEvents(runId: string): StoredEvent[] { return this.events.get(runId) ?? []; }
  listRuns(lessonKey?: string): string[] {
    return [...this.runs.values()]
      .filter(r => !lessonKey || r.lessonKey === lessonKey)
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(r => r.runId);
  }

  ingest(runId: string, event: TraceEvent, receivedAtMs: number): IngestResult {
    const warnings: string[] = [];
    if (event.runId !== runId) { warnings.push('runId mismatch'); return { accepted: false, duplicate: false, revision: this.runRevision.get(runId) ?? 0, storeRevision: this.storeRevision, warnings }; }
    const key = `${runId}:${event.eventId}`;
    if (this.seen.has(key)) {
      return { accepted: false, duplicate: true, revision: this.runRevision.get(runId) ?? 0, storeRevision: this.storeRevision, warnings };
    }
    const run = this.runs.get(runId);
    if (!run) { warnings.push('unknown runId'); return { accepted: false, duplicate: false, revision: 0, storeRevision: this.storeRevision, warnings }; }
    if (event.type === 'run.started' && event.lessonKey !== run.lessonKey) { warnings.push('lessonKey mismatch'); return { accepted: false, duplicate: false, revision: this.runRevision.get(runId) ?? 0, storeRevision: this.storeRevision, warnings }; }
    // update run status on lifecycle events
    if (event.type === 'run.started') {
      run.status = 'running';
      run.traceQuality = 'full';
    }
    if (event.type === 'run.ended') {
      if (run.status !== 'cancelled' && run.status !== 'failed' && run.status !== 'timed_out' && run.status !== 'interrupted') {
        run.status = (event as { status: RunStatus }).status;
      }
      run.endedAt = event.timestampMs;
    }
    // component/channel discovered
    if (event.type === 'component.discovered') {
      if (!run.topology) run.topology = { components: [], channels: [] };
      if (!run.topology.components.some(c => c.id === event.component.id)) run.topology.components.push(event.component);
    }
    if (event.type === 'channel.discovered') {
      if (!run.topology) run.topology = { components: [], channels: [] };
      if (!run.topology.channels.some(c => c.id === event.channel.id)) run.topology.channels.push(event.channel);
    }

    const events = this.events.get(runId)!;
    if (events.length >= MAX_EVENTS_PER_RUN) {
      this.omitted.set(runId, (this.omitted.get(runId) ?? 0) + 1);
      run.truncated = true;
      run.omittedEvents = this.omitted.get(runId);
      warnings.push('run event capacity exceeded; event omitted');
      this.seen.add(key);
      return { accepted: false, duplicate: false, revision: this.runRevision.get(runId) ?? 0, storeRevision: this.storeRevision, warnings };
    }

    const stored: StoredEvent = { event, ingestSequence: ++this.ingestCounter, receivedAtMs };
    events.push(stored);
    this.seen.add(key);
    const rev = (this.runRevision.get(runId) ?? 0) + 1;
    this.runRevision.set(runId, rev);
    if (run.traceQuality === 'none') run.traceQuality = 'partial';
    if (run.status === 'starting' && event.type !== 'run.started') run.status = 'running';
    this.storeRevision++;
    if (!this.selectedRunId) this.selectedRunId = runId;
    return { accepted: true, duplicate: false, revision: rev, storeRevision: this.storeRevision, warnings };
  }

  finalizeRun(runId: string, status: RunStatus, endedAt: number, error?: unknown): void {
    const run = this.runs.get(runId);
    if (!run) return;
    if (run.status === 'succeeded' || run.status === 'failed' || run.status === 'cancelled' || run.status === 'timed_out' || run.status === 'interrupted') {
      // terminal cannot revert; but allow endedAt update if missing
      if (!run.endedAt) run.endedAt = endedAt;
      return;
    }
    run.status = status;
    run.endedAt = endedAt;
    if (error) {
      // attach to run? RunInfo has no error field; store as a synthetic event? We'll leave to caller.
    }
    this.storeRevision++;
  }

  selectRun(runId: string): boolean {
    if (!this.runs.has(runId)) return false;
    this.selectedRunId = runId;
    this.storeRevision++;
    return true;
  }

  snapshot(runId?: string): RunSnapshot | undefined {
    const id = runId ?? this.selectedRunId;
    if (!id) return undefined;
    const run = this.runs.get(id);
    if (!run) return undefined;
    return { run: { ...run }, events: [...(this.events.get(id) ?? [])], revision: this.runRevision.get(id) ?? 0 };
  }

  storeSnapshot(): TraceStoreSnapshot {
    return {
      selectionRevision: this.selectionRevision,
      lessonKey: this.lessonKey,
      runIds: this.listRuns(this.lessonKey),
      selectedRunId: this.selectedRunId,
      runs: Object.fromEntries([...this.runs.entries()].map(([k, v]) => [k, { ...v }])),
      revision: this.storeRevision,
    };
  }

  clearLesson(lessonKey?: string): void {
    if (!lessonKey) { this.clear(); return; }
    for (const [runId, run] of [...this.runs.entries()]) {
      if (run.lessonKey !== lessonKey) continue;
      this.runs.delete(runId);
      this.events.delete(runId);
      this.runRevision.delete(runId);
      this.omitted.delete(runId);
      for (const key of [...this.seen]) if (key.startsWith(`${runId}:`)) this.seen.delete(key);
      if (this.selectedRunId === runId) this.selectedRunId = this.listRuns(lessonKey)[0];
    }
    this.storeRevision++;
  }

  clear(): void {
    this.runs.clear();
    this.events.clear();
    this.runRevision.clear();
    this.seen.clear();
    this.omitted.clear();
    this.storeRevision++;
    this.selectedRunId = undefined;
  }
}

// Extend RunInfo type locally via module augmentation? Add fields to interface instead.
declare module './types' {
  interface RunInfo { truncated?: boolean; omittedEvents?: number }
}
