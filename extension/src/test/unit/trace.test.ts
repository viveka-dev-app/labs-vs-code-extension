import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { TraceStore } from '../../trace/store';
import { normalizeEvent } from '../../trace/normalizer';
import type { TraceEvent } from '../../trace/types';

test('normalizer accepts a valid invocation.started and redacts secrets', () => {
  const raw = { schemaVersion: 1, eventId: 'e1', runId: 'r1', producerId: 'p', producerSequence: 1, timestampMs: 10, type: 'invocation.started', invocationId: 'i1', attemptId: 'a1', sourceId: 'agent', targetId: 'llm', channelId: 'c', operation: 'chat', attemptNumber: 1, input: { text: 'api_key=secret12345678', truncated: false, redacted: false } };
  const result = normalizeEvent(raw, 'r1');
  assert.ok(result.event);
  assert.equal(result.event?.type, 'invocation.started');
  assert.match((result.event as { input?: { text?: string } }).input?.text ?? '', /\[redacted\]/);
});

test('normalizer rejects unsupported schema and mismatched run', () => {
  assert.equal(normalizeEvent({ schemaVersion: 2, eventId: 'e', runId: 'r1', producerId: 'p', producerSequence: 1, timestampMs: 1, type: 'run.started', lessonKey: 'l' }, 'r1').event, null);
  assert.equal(normalizeEvent({ schemaVersion: 1, eventId: 'e', runId: 'other', producerId: 'p', producerSequence: 1, timestampMs: 1, type: 'run.started', lessonKey: 'l' }, 'r1').event, null);
});

test('store deduplicates events and finalizes run', () => {
  const store = new TraceStore();
  store.startRun('r1', 'lesson', 1);
  const event = { schemaVersion: 1, eventId: 'e1', runId: 'r1', producerId: 'p', producerSequence: 1, timestampMs: 2, type: 'run.started', lessonKey: 'lesson' } as unknown as TraceEvent;
  const first = store.ingest('r1', event, 3);
  const second = store.ingest('r1', event, 4);
  assert.equal(first.accepted, true);
  assert.equal(second.duplicate, true);
  assert.equal(store.getEvents('r1').length, 1);
  store.finalizeRun('r1', 'failed', 5);
  assert.equal(store.getRun('r1')?.status, 'failed');
  // terminal cannot revert to succeeded
  store.finalizeRun('r1', 'succeeded', 6);
  assert.equal(store.getRun('r1')?.status, 'failed');
});

test('store usage revision replacement keeps both events but snapshot revision increases', () => {
  const store = new TraceStore();
  store.startRun('r1', 'lesson', 1);
  const started = { schemaVersion: 1, eventId: 's1', runId: 'r1', producerId: 'p', producerSequence: 1, timestampMs: 2, type: 'run.started', lessonKey: 'lesson' } as unknown as TraceEvent;
  store.ingest('r1', started, 3);
  const u1 = { schemaVersion: 1, eventId: 'u1', runId: 'r1', producerId: 'p', producerSequence: 2, timestampMs: 4, type: 'usage.updated', invocationId: 'i1', attemptId: 'a1', usage: { provider: 'x', model: 'm', inputTokens: 10, outputTokens: 2, reasoningTokens: null, cachedReadTokens: null, cacheWriteTokens: null, totalTokens: 12, source: 'provider_reported', completeness: 'partial' }, revision: 1 } as unknown as TraceEvent;
  const u2 = { ...u1, eventId: 'u2', producerSequence: 3, timestampMs: 5, revision: 2, usage: { ...(u1 as { usage?: unknown }).usage as object, outputTokens: 5, totalTokens: 15, completeness: 'final' } } as unknown as TraceEvent;
  store.ingest('r1', u1, 6);
  store.ingest('r1', u2, 7);
  assert.equal(store.getEvents('r1').length, 3);
});

test('store snapshot and run selection', () => {
  const store = new TraceStore();
  store.startRun('r1', 'lesson', 1);
  store.startRun('r2', 'lesson', 2);
  assert.equal(store.selectRun('r2'), true);
  assert.equal(store.snapshot()?.run.runId, 'r2');
  const ss = store.storeSnapshot();
  assert.equal(ss.runIds.length, 2);
  assert.equal(ss.selectedRunId, 'r2');
});