import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { previewTraces } from '../../ui/previewTraces';

test('synthetic previews have complete referenced topology and separate run identity', () => {
  for (const [key, preview] of Object.entries(previewTraces)) {
    assert.match(preview.run.runId, /^preview-/);
    assert.equal(preview.run.lessonKey, 'synthetic-preview');
    const components = new Set(preview.run.topology?.components.map(c=>c.id));
    const channels = new Map(preview.run.topology?.channels.map(c=>[c.id,c]));
    for (const event of preview.events) {
      if (event.type !== 'interaction') continue;
      assert.ok(components.has(event.sourceId), key);
      assert.ok(components.has(event.targetId), key);
      const channel = channels.get(event.channelId);
      assert.equal(channel?.sourceId, event.sourceId);
      assert.equal(channel?.targetId, event.targetId);
      assert.equal(channel?.kind, event.kind);
    }
  }
});

test('preview states include completed returns, partial failure and shared model', () => {
  const replay = previewTraces.replay;
  assert.equal(replay.events.filter(e=>e.type==='interaction').length, 8);
  assert.equal(replay.run.status, 'succeeded');
  const completed = previewTraces.completed;
  assert.equal(completed.events.filter(e=>e.type==='interaction').length, 8);
  assert.equal(completed.run.status, 'succeeded');
  assert.ok(completed.run.topology?.channels.some(c=>c.sourceId==='tool' && c.targetId==='agent' && c.kind==='return'));
  const simpleSteps = completed.events.filter(e=>e.type==='interaction');
  for (const [request,returned] of [[2,3],[4,5],[6,7]]) {
    assert.equal(simpleSteps[request-1].kind, 'request');
    assert.equal(simpleSteps[returned-1].kind, 'return');
    assert.equal(simpleSteps[request-1].sourceId, simpleSteps[returned-1].targetId);
    assert.equal(simpleSteps[request-1].targetId, simpleSteps[returned-1].sourceId);
  }
  const failed = previewTraces.error;
  assert.equal(failed.run.status, 'failed');
  assert.ok(failed.events.some(e=>e.type==='invocation.ended' && e.error?.httpStatus===401));
  assert.ok(!failed.events.some(e=>e.type==='interaction' && e.sourceId==='tool' && e.targetId==='agent'));
  const multi = previewTraces.multi;
  assert.equal(multi.events.filter(e=>e.type==='interaction').length, 18);
  assert.equal(multi.run.topology?.components.filter(c=>c.kind==='llm').length, 1);
  const steps = multi.events.filter(e=>e.type==='interaction');
  for (const [request,returned] of [[4,6],[7,10],[11,14],[5,8],[9,12],[13,16]]) {
    assert.equal(steps[request-1].kind, 'request');
    assert.equal(steps[returned-1].kind, 'return');
    assert.equal(steps[request-1].sourceId, steps[returned-1].targetId);
    assert.equal(steps[request-1].targetId, steps[returned-1].sourceId);
  }
});

test('capstone preview usage is labelled synthetic and uses reference totals', () => {
  const summary = previewTraces.capstone.usageSummary;
  assert.equal(summary.totalTokens, 2500);
  assert.equal(summary.attemptsWithUsage, 2);
  assert.equal(summary.totalCostUsd, 0.009);
  assert.equal(summary.byModel['preview/model'].knownCostUsd, 0.009);
});
