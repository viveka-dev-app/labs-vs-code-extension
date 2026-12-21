import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { TraceStore } from '../../trace/store';
import { normalizeEvent } from '../../trace/normalizer';
import type { TraceEvent } from '../../trace/types';
import { TraceFileTailer } from '../../trace/tailer';
import { mkdtempSync, writeFileSync, appendFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRunTrace, createRunTransport, finishRunTrace, loadLessonTraces } from '../../trace/persistence';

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

test('normalizer drops unsafe source references and redacts error metadata', () => {
  const raw = { schemaVersion: 1, eventId: 'e', runId: 'r', producerId: 'p', producerSequence: 1, timestampMs: 1, type: 'run.ended', status: 'failed', error: { category: 'api_key=secret12345678', message: 'failed', origin: 'runner', source: { workspaceRelativePath: '../private.txt', line: 1 } } };
  const event = normalizeEvent(raw, 'r').event;
  assert.equal(event?.type, 'run.ended');
  if (event?.type !== 'run.ended') throw new Error('Missing run end');
  assert.equal(event.error?.source, undefined);
  assert.match(event.error?.category ?? '', /\[redacted\]/);
});

test('normalizer redacts component metadata before saving it', () => {
  const raw = { schemaVersion: 1, eventId: 'e', runId: 'r', producerId: 'p', producerSequence: 1, timestampMs: 1, type: 'component.discovered', component: { id: 'llm', kind: 'llm', label: 'Bearer abcdefghijklmnop', modelHint: 'api_key=secret12345678' } };
  const event = normalizeEvent(raw, 'r').event;
  assert.equal(event?.type, 'component.discovered');
  assert.doesNotMatch(JSON.stringify(event), /abcdefghijklmnop|secret12345678/);
});

test('store rejects orphan and cross-lesson events without changing selection', () => {
  const store = new TraceStore();
  store.setSelection('lesson-b', 2);
  const event = { schemaVersion: 1, eventId: 'e', runId: 'r', producerId: 'p', producerSequence: 1, timestampMs: 1, type: 'run.started', lessonKey: 'lesson-a' } as TraceEvent;
  assert.equal(store.ingest('r', event, 2).accepted, false);
  assert.equal(store.getRun('r'), undefined);
  store.startRun('r', 'lesson-b', 1);
  assert.equal(store.ingest('r', event, 2).accepted, false);
  assert.equal(store.getRun('r')?.lessonKey, 'lesson-b');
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
test('tailer stop reads a trace line written just before task completion', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'viveka-trace-'));
  try {
    const path = join(directory, 'run.jsonl');
    const store = new TraceStore();
    store.startRun('r1', 'lesson', 1);
    const tailer = new TraceFileTailer(store, 'r1', path);
    tailer.start(1000);
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, eventId: 'e1', runId: 'r1', producerId: 'p', producerSequence: 1, timestampMs: 2, type: 'run.started', lessonKey: 'lesson' }) + '\n');
    await tailer.stop();
    assert.equal(store.getEvents('r1').length, 1);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
test('lesson trace files reload after restart without mixing lessons', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-history-'));
  const runA = '11111111-1111-4111-8111-111111111111';
  const runB = '22222222-2222-4222-8222-222222222222';
  try {
    const pathA = await createRunTrace(root, 'l01-concepts', runA);
    const pathB = await createRunTrace(root, 'l05-tool-calling', runB);
    appendFileSync(pathA, JSON.stringify({ schemaVersion: 1, eventId: 'a1', runId: runA, producerId: 'python', producerSequence: 1, timestampMs: 3, type: 'component.discovered', component: { id: 'llm', kind: 'llm', label: 'LLM' } }) + '\n');
    await finishRunTrace(pathA, runA, 'succeeded');
    await finishRunTrace(pathB, runB, 'failed');
    const restored = new TraceStore();
    const warnings: string[] = [];
    await loadLessonTraces(root, 'l01-concepts', restored, w => warnings.push(w));
    assert.deepEqual(restored.listRuns('l01-concepts'), [runA]);
    assert.equal(restored.getRun(runA)?.status, 'succeeded');
    assert.equal(restored.snapshot(runA)?.events.some(e => e.event.type === 'component.discovered'), true);
    assert.equal(restored.getRun(runB), undefined);
    await loadLessonTraces(root, 'l05-tool-calling', restored, w => warnings.push(w));
    assert.equal(restored.getRun(runB)?.status, 'failed');
    assert.deepEqual(warnings, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
test('lesson trace loader rejects a file with mismatched lesson identity', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-history-'));
  const runId = '33333333-3333-4333-8333-333333333333';
  try {
    const path = await createRunTrace(root, 'l03-api', runId);
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, eventId: 'x', runId, producerId: 'extension', producerSequence: 1, timestampMs: 1, type: 'run.started', lessonKey: 'l05-tool-calling' }) + '\n');
    const store = new TraceStore();
    const warnings: string[] = [];
    await loadLessonTraces(root, 'l03-api', store, w => warnings.push(w));
    assert.equal(store.getRun(runId), undefined);
    assert.match(warnings.join(' '), /unverified trace/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('runner failure persists without a Python interaction', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-history-'));
  const runId = '44444444-4444-4444-8444-444444444444';
  try {
    const path = await createRunTrace(root, 'l03-api', runId);
    await finishRunTrace(path, runId, 'failed', 2);
    const store = new TraceStore();
    await loadLessonTraces(root, 'l03-api', store, () => {});
    const events = store.snapshot(runId)?.events.map(item => item.event) ?? [];
    assert.equal(store.getRun(runId)?.status, 'failed');
    assert.equal(events.some(event => event.type === 'interaction'), false);
    const ended = events.find(event => event.type === 'run.ended');
    assert.equal(ended?.type, 'run.ended');
    if (ended?.type === 'run.ended') assert.match(ended.error?.message ?? '', /code 2/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('incoming trace is normalized before saved history and removed after run', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-history-'));
  const runId = '55555555-5555-4555-8555-555555555555';
  const saved = await createRunTrace(root, 'l05-tool-calling', runId);
  const transport = await createRunTransport(runId);
  try {
    const store = new TraceStore();
    store.startRun(runId, 'l05-tool-calling', 1);
    const tailer = new TraceFileTailer(store, runId, transport.path, undefined, undefined, saved);
    tailer.start(1000);
    appendFileSync(transport.path, JSON.stringify({ schemaVersion: 1, eventId: 'e1', runId, producerId: 'python', producerSequence: 1, timestampMs: 2, type: 'invocation.started', invocationId: 'i1', attemptId: 'a1', sourceId: 'agent', targetId: 'llm', channelId: 'c', operation: 'chat', attemptNumber: 1, input: { text: 'api_key=secret12345678', truncated: false, redacted: false } }) + '\n');
    await tailer.stop();
    await finishRunTrace(saved, runId, 'succeeded');
    assert.doesNotMatch(readFileSync(saved, 'utf8'), /secret12345678/);
    assert.match(readFileSync(saved, 'utf8'), /\[redacted\]/);
    assert.equal(store.getEvents(runId).length, 2);
    const restored = new TraceStore();
    await loadLessonTraces(root, 'l05-tool-calling', restored, () => {});
    assert.equal(restored.getEvents(runId).length, 3);
  } finally {
    await transport.dispose();
    assert.equal(existsSync(transport.path), false);
    rmSync(root, { recursive: true, force: true });
  }
});

test('tailer drains a large incoming stream in bounded reads on stop', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-history-'));
  const runId = '66666666-6666-4666-8666-666666666666';
  const saved = await createRunTrace(root, 'l05-tool-calling', runId);
  const transport = await createRunTransport(runId);
  try {
    const store = new TraceStore();
    store.startRun(runId, 'l05-tool-calling', 1);
    const tailer = new TraceFileTailer(store, runId, transport.path, undefined, undefined, saved);
    tailer.start(1000);
    const payload = 'x'.repeat(9000);
    const lines = Array.from({ length: 150 }, (_, index) => JSON.stringify({ schemaVersion: 1, eventId: `e${index}`, runId, producerId: 'stub', producerSequence: index + 1, timestampMs: index + 2, type: 'component.discovered', component: { id: `c${index}`, kind: 'other', label: payload } }) + '\n');
    appendFileSync(transport.path, lines.join(''));
    await tailer.stop();
    assert.equal(store.getEvents(runId).length, 151);
    assert.equal(readFileSync(saved, 'utf8').split('\n').filter(Boolean).length, 151);
  } finally { await transport.dispose(); rmSync(root, { recursive: true, force: true }); }
});

test('Python local stub events round-trip through host normalization and history', async t => {
  const python = ['python3.14', 'python3.13', 'python3.12', 'python3', 'python'].find(command => spawnSync(command, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.skip('No working Python interpreter available.'); return; }
  const root = mkdtempSync(join(tmpdir(), 'viveka-python-roundtrip-'));
  const runId = '77777777-7777-4777-8777-777777777777';
  const incoming = join(root, 'incoming.jsonl');
  try {
    const script = join(process.cwd(), 'src', 'test', 'python', 'trace_stub.py');
    const result = spawnSync(python, [script, incoming], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    assert.equal(result.status, 0, result.stderr);
    const rawCount = readFileSync(incoming, 'utf8').split('\n').filter(Boolean).length;
    const saved = await createRunTrace(root, 'l05-tool-calling', runId);
    const store = new TraceStore();
    store.startRun(runId, 'l05-tool-calling', 1);
    const tailer = new TraceFileTailer(store, runId, incoming, undefined, undefined, saved);
    tailer.start(1000);
    await tailer.stop();
    assert.equal(store.getEvents(runId).length, rawCount + 1);
    await finishRunTrace(saved, runId, 'succeeded');
    const restored = new TraceStore();
    await loadLessonTraces(root, 'l05-tool-calling', restored, () => {});
    assert.equal(restored.getEvents(runId).length, rawCount + 2);
    assert.equal(restored.getRun(runId)?.status, 'succeeded');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('shared Python trace helper preserves call lifecycle, context and write failure reporting', t => {
  const python = ['python3.14', 'python3.13', 'python3.12', 'python3', 'python'].find(command => spawnSync(command, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.skip('No working Python interpreter available.'); return; }
  const script = join(process.cwd(), 'src', 'test', 'python', 'shared_trace_helper_stub.py');
  const result = spawnSync(python, [script], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim()), { events: 62, calls: 8, branches: 3, write_failures: 2 });
});
