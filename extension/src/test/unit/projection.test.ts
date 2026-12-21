import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { chronologicalRows, eventsAtCursor, flowCallInfo, flowChannelState, flowNodeStats, replaySteps, summaryModel, visibleInteractions } from '../../trace/projection';
import type { RunInfo, TraceEvent } from '../../trace/types';
import { Script } from 'node:vm';

const base = (eventId: string, producerSequence: number) => ({ schemaVersion: 1, eventId, runId: 'run', producerId: 'stub', producerSequence, timestampMs: producerSequence }) as const;
const start = (id: string, sequence: number, sourceId: string, targetId: string, parentInvocationId?: string, attemptNumber = 1, invocationId = id): TraceEvent => ({
  ...base(id, sequence), type: 'invocation.started', invocationId, attemptId: `${id}-attempt`, sourceId, targetId,
  channelId: `${sourceId}->${targetId}`, operation: `call ${targetId}`, attemptNumber, parentInvocationId,
});
const returned = (id: string, sequence: number, sourceId: string, targetId: string, outcome: 'ok' | 'error' = 'ok', invocationId = id): TraceEvent => ({
  ...base(`${id}-return`, sequence), type: 'interaction', invocationId, attemptId: `${id}-attempt`, sourceId: targetId,
  targetId: sourceId, channelId: `${targetId}->${sourceId}`, kind: 'return', label: 'returned', outcome,
});
const ended = (id: string, sequence: number, status: 'succeeded' | 'failed' | 'cancelled', invocationId = id): TraceEvent => ({
  ...base(`${id}-end`, sequence), type: 'invocation.ended', invocationId, attemptId: `${id}-attempt`, status,
});
const message = (id: string, sequence: number, sourceId: string, targetId: string): TraceEvent => ({
  ...base(id, sequence), type: 'interaction', sourceId, targetId, channelId: `${sourceId}->${targetId}`, kind: 'request', label: `message ${sourceId} to ${targetId}`, outcome: 'ok',
});
const runEnded = (sequence: number, status: 'failed' | 'cancelled' | 'succeeded', messageText?: string): TraceEvent => ({
  ...base('run-end', sequence), type: 'run.ended', status, ...(messageText ? { error: { category: 'runner', message: messageText, origin: 'runner' as const } } : {}),
});

test('observed starts and returns make eight replay positions for the tool lab', () => {
  const events: TraceEvent[] = [
    start('agent', 1, 'lesson', 'agent'), start('llm1', 2, 'agent', 'llm', 'agent'),
    returned('llm1', 3, 'agent', 'llm'), ended('llm1', 4, 'succeeded'),
    start('tool', 5, 'agent', 'tool', 'agent'), returned('tool', 6, 'agent', 'tool'), ended('tool', 7, 'succeeded'),
    start('llm2', 8, 'agent', 'llm', 'agent'), returned('llm2', 9, 'agent', 'llm'), ended('llm2', 10, 'succeeded'),
    returned('agent', 11, 'lesson', 'agent'), ended('agent', 12, 'succeeded'),
  ];
  const visible = visibleInteractions(events);
  assert.equal(visible.length, 8);
  assert.deepEqual(visible.map(event => event.kind), ['request', 'request', 'return', 'request', 'return', 'request', 'return', 'return']);
  assert.equal(visible[5].sourceId, 'agent');
  assert.equal(visible[5].targetId, 'llm');
  assert.equal(flowChannelState('agent->llm', events, 5), 'active');
  assert.equal(flowChannelState('llm->agent', events, 5), 'visited');
  assert.equal(flowChannelState('agent->llm', events, visible.length), 'visited');
  assert.equal(eventsAtCursor(events, 5).some(event => event.eventId === 'llm2-return'), false);
});

test('F04 step 6 and final state keep visited, active and pending channels distinct', () => {
  const events: TraceEvent[] = [
    message('m1', 1, 'user', 'agent'),
    start('r1', 2, 'agent', 'llm'), returned('r1', 3, 'agent', 'llm'), ended('r1', 4, 'succeeded'),
    start('r2', 5, 'agent', 'api'), returned('r2', 6, 'agent', 'api'), ended('r2', 7, 'succeeded'),
    start('r3', 8, 'agent', 'llm'), returned('r3', 9, 'agent', 'llm'), ended('r3', 10, 'succeeded'),
    message('m8', 11, 'agent', 'user'),
  ];
  const steps = replaySteps(events);
  assert.equal(steps.length, 8);
  // Step 6 is the second Agent -> LLM request.
  const step6 = 5;
  assert.equal(flowChannelState('user->agent', events, step6), 'visited');
  assert.equal(flowChannelState('llm->agent', events, step6), 'visited');
  assert.equal(flowChannelState('api->agent', events, step6), 'visited');
  assert.equal(flowChannelState('agent->api', events, step6), 'visited');
  assert.equal(flowChannelState('agent->llm', events, step6), 'active');
  assert.equal(flowChannelState('agent->user', events, step6), 'pending');
  assert.equal(flowCallInfo(events, step6, 'r3').ordinal, 2);
  assert.equal(flowNodeStats('llm', events, step6).calls, 2);
  assert.equal(flowNodeStats('llm', events, step6).active, true);
  // Final cursor: all six channels visited, nothing active.
  const final = steps.length;
  for (const channel of ['user->agent', 'agent->user', 'agent->llm', 'llm->agent', 'agent->api', 'api->agent']) {
    assert.equal(flowChannelState(channel, events, final), 'visited', channel);
  }
  assert.equal(flowNodeStats('llm', events, final).active, false);
  assert.equal(flowNodeStats('llm', events, final).calls, 2);
  assert.equal(flowNodeStats('api', events, final).calls, 1);
  // Backwards replay restores pending future edges.
  assert.equal(flowChannelState('agent->user', events, 2), 'pending');
  assert.equal(flowChannelState('agent->api', events, 2), 'pending');
});

test('F08 overlapping shared-model calls keep ordinals and simultaneous active channels', () => {
  let sequence = 0;
  const events: TraceEvent[] = [
    start('sup', ++sequence, 'user', 'supervisor'),
    start('s1', ++sequence, 'supervisor', 'sales', 'sup'), start('i1', ++sequence, 'supervisor', 'inventory', 'sup'),
    start('l1', ++sequence, 'sales', 'llm', 's1'), start('l2', ++sequence, 'inventory', 'llm', 'i1'),
    returned('l1', ++sequence, 'sales', 'llm'), ended('l1', ++sequence, 'succeeded'),
    start('a1', ++sequence, 'sales', 'salesApi', 's1'), start('a2', ++sequence, 'inventory', 'inventoryApi', 'i1'),
    returned('l2', ++sequence, 'inventory', 'llm'), ended('l2', ++sequence, 'succeeded'),
    returned('a1', ++sequence, 'sales', 'salesApi'), ended('a1', ++sequence, 'succeeded'),
    returned('a2', ++sequence, 'inventory', 'inventoryApi'), ended('a2', ++sequence, 'succeeded'),
    start('l3', ++sequence, 'sales', 'llm', 's1'), start('l4', ++sequence, 'inventory', 'llm', 'i1'),
    returned('l3', ++sequence, 'sales', 'llm'), ended('l3', ++sequence, 'succeeded'),
    returned('l4', ++sequence, 'inventory', 'llm'), ended('l4', ++sequence, 'succeeded'),
    returned('s1', ++sequence, 'supervisor', 'sales'), ended('s1', ++sequence, 'succeeded'),
    returned('i1', ++sequence, 'supervisor', 'inventory'), ended('i1', ++sequence, 'succeeded'),
    returned('sup', ++sequence, 'user', 'supervisor'), ended('sup', ++sequence, 'succeeded'),
  ];
  const steps = replaySteps(events);
  assert.equal(steps.length, 18);
  // At step 5 (cursor 4) LLM #1 and #2 are both in flight.
  assert.equal(flowChannelState('sales->llm', events, 4), 'active');
  assert.equal(flowChannelState('inventory->llm', events, 4), 'active');
  assert.equal(flowCallInfo(events, 4, 'l1').ordinal, 1);
  assert.equal(flowCallInfo(events, 4, 'l2').ordinal, 2);
  // Once #1 ends and the next interaction arrives, #2 is still running.
  assert.equal(flowNodeStats('llm', events, 6).calls, 2);
  assert.equal(flowNodeStats('llm', events, 6).running, 1);
  // Shared LLM keeps four logical calls in one logical node.
  const llm3 = steps.findIndex(step => !step.diagnostic && step.eventId === 'l3');
  const llm4 = steps.findIndex(step => !step.diagnostic && step.eventId === 'l4');
  assert.equal(flowCallInfo(events, llm3, 'l3').ordinal, 3);
  assert.equal(flowCallInfo(events, llm4, 'l4').ordinal, 4);
  const final = steps.length;
  assert.equal(flowNodeStats('llm', events, final).calls, 4);
  assert.equal(flowNodeStats('llm', events, final).active, false);
  assert.equal(flowNodeStats('llm', events, final).running, 0);
  assert.equal(flowChannelState('sales->llm', events, final), 'visited');
  assert.equal(flowChannelState('inventory->llm', events, final), 'visited');
});

test('failed request without observed return leaves return pending', () => {
  const events = [start('tool', 1, 'agent', 'tool'), ended('tool', 2, 'failed')];
  assert.equal(visibleInteractions(events).length, 1);
  assert.equal(flowChannelState('agent->tool', events, 1), 'failed');
  assert.equal(flowChannelState('tool->agent', events, 1), 'pending');
  assert.equal(flowNodeStats('tool', events, 1).failed, 1);
});

test('an observed error return is traversed and marked failed', () => {
  const events = [start('api', 1, 'agent', 'api'), returned('api', 2, 'agent', 'api', 'error'), ended('api', 3, 'failed')];
  assert.equal(replaySteps(events).length, 2);
  assert.equal(flowChannelState('agent->api', events, 2), 'failed');
  assert.equal(flowChannelState('api->agent', events, 2), 'failed');
  assert.equal(flowNodeStats('api', events, 2).failed, 1);
});

test('a later successful attempt recovers its request channel without erasing failure history', () => {
  const events = [start('tool1', 1, 'agent', 'tool', undefined, 1, 'call'), ended('tool1', 2, 'failed', 'call'),
    start('tool2', 3, 'agent', 'tool', undefined, 2, 'call'), returned('tool2', 4, 'agent', 'tool', 'ok', 'call'), ended('tool2', 5, 'succeeded', 'call')];
  assert.equal(flowChannelState('agent->tool', events, 3), 'recovered');
  assert.equal(flowChannelState('tool->agent', events, 3), 'visited');
  assert.equal(flowCallInfo(events, 3, 'call', 'tool2-attempt').ordinal, 1);
  assert.equal(flowCallInfo(events, 3, 'call', 'tool2-attempt').attemptNumber, 2);
  const stats = flowNodeStats('tool', events, 3);
  assert.equal(stats.calls, 1);
  assert.equal(stats.attempts, 2);
  assert.equal(stats.failed, 1);
});

test('pre-trace runner failure and cancellation are navigable diagnostic steps without a fake graph', () => {
  const failed = [runEnded(1, 'failed', 'Process exited with code 1')];
  const steps = replaySteps(failed);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].diagnostic, true);
  assert.equal(steps[0].label, 'Process exited with code 1');
  assert.equal(flowChannelState('any->channel', failed, 0), 'pending');
  assert.equal(flowNodeStats('any', failed, 1).active, false);
  assert.equal(eventsAtCursor(failed, 1).length, 1);
  const cancelled = [runEnded(1, 'cancelled')];
  const cancelledStep = replaySteps(cancelled)[0];
  assert.ok(cancelledStep.diagnostic);
  assert.equal(cancelledStep.status, 'cancelled');
  const succeeded = [runEnded(1, 'succeeded')];
  assert.equal(replaySteps(succeeded).length, 0);
});

test('shared model calls keep producer order across callers', () => {
  const events = [start('a', 1, 'sales', 'llm'), start('b', 2, 'inventory', 'llm'),
    returned('b', 3, 'inventory', 'llm'), returned('a', 4, 'sales', 'llm')];
  assert.deepEqual(visibleInteractions(events).map(event => event.eventId), ['a', 'b', 'b-return', 'a-return']);
  assert.equal(flowChannelState('sales->llm', events, 1), 'active');
  assert.equal(flowChannelState('inventory->llm', events, 1), 'active');
  assert.equal(flowChannelState('sales->llm', events, 4), 'visited');
});

test('100 repeated calls keep one logical node with stable call count', () => {
  const events: TraceEvent[] = [];
  let sequence = 0;
  for (let index = 0; index < 100; index++) {
    sequence++;
    events.push(start(`call-${index}`, sequence, 'agent', 'tool'));
    sequence++;
    events.push(returned(`call-${index}`, sequence, 'agent', 'tool'));
    sequence++;
    events.push(ended(`call-${index}`, sequence, 'succeeded'));
  }
  const steps = replaySteps(events);
  assert.equal(steps.length, 200);
  const stats = flowNodeStats('tool', events, 151);
  assert.equal(stats.calls, 76);
  assert.equal(stats.attempts, 76);
  assert.equal(stats.running, 1);
  assert.equal(flowCallInfo(events, 150, 'call-75').ordinal, 76);
  assert.equal(flowNodeStats('tool', events, steps.length).calls, 100);
});

test('projection functions can be embedded in the Lab Guide script', () => {
  const script = `${visibleInteractions.toString()}\n${replaySteps.toString()}\n${eventsAtCursor.toString()}\n${flowChannelState.toString()}\n${flowNodeStats.toString()}\n${flowCallInfo.toString()}\n${summaryModel.toString()}\n${chronologicalRows.toString()}`;
  assert.doesNotThrow(() => new Script(script));
});

const startIn = (id: string, sequence: number, sourceId: string, targetId: string, parentInvocationId?: string, branchId?: string, attemptNumber = 1, invocationId = id): TraceEvent => ({
  ...base(id, sequence), type: 'invocation.started', invocationId, attemptId: `${id}-attempt`, sourceId, targetId,
  channelId: `${sourceId}->${targetId}`, operation: `call ${targetId}`, attemptNumber, parentInvocationId, branchId,
});
const runInfo = (status: RunInfo['status'], traceQuality: RunInfo['traceQuality'] = 'full'): RunInfo => ({
  runId: 'run', lessonKey: 'lesson', startedAt: 0, endedAt: 1000, status, traceQuality, schemaVersion: 1,
  topology: {
    components: [
      { id: 'user', kind: 'user', label: 'User' }, { id: 'agent', kind: 'agent', label: 'Agent Orchestrator' },
      { id: 'llm', kind: 'llm', label: 'LLM' }, { id: 'api', kind: 'api', label: 'Sales API' },
      { id: 'supervisor', kind: 'orchestrator', label: 'Supervisor' }, { id: 'sales', kind: 'agent', label: 'Sales Agent' },
      { id: 'inventory', kind: 'agent', label: 'Inventory Agent' },
    ], channels: [],
  },
});

test('LG4 grouped summary builds a parent tree, attempts, request/return steps and user rows for F04', () => {
  const events: TraceEvent[] = [
    message('m1', 1, 'user', 'agent'),
    start('r1', 2, 'agent', 'llm', 'agent'), returned('r1', 3, 'agent', 'llm'), ended('r1', 4, 'succeeded'),
    start('r2', 5, 'agent', 'api', 'agent'), returned('r2', 6, 'agent', 'api'), ended('r2', 7, 'succeeded'),
    start('r3', 8, 'agent', 'llm', 'agent'), returned('r3', 9, 'agent', 'llm'), ended('r3', 10, 'succeeded'),
    message('m8', 11, 'agent', 'user'),
  ];
  const model = summaryModel(events, runInfo('succeeded'));
  assert.equal(model.interactions, 8);
  assert.equal(model.partial, false);
  assert.equal(model.durationMs, 1000);
  assert.equal(model.userRequest?.step, 0);
  assert.equal(model.finalResponse?.step, 7);
  assert.equal(model.roots.length, 3);
  // Parent 'agent' was not captured, so children keep an explicit fallback relationship.
  for (const root of model.roots) assert.equal(root.relationship, 'parent-not-captured');
  const llmCalls = model.roots.filter(call => call.targetId === 'llm');
  assert.equal(llmCalls.length, 2);
  assert.equal(llmCalls[0].attempts[0].requestStep, 1);
  assert.equal(llmCalls[0].attempts[0].returnStep, 2);
  assert.equal(llmCalls[1].attempts[0].requestStep, 5);
  assert.equal(llmCalls[1].attempts[0].returnStep, 6);
  assert.equal(llmCalls[0].subtreeInteractions, 2);
  assert.equal(llmCalls[0].firstStep, 1);
  assert.equal(llmCalls[0].lastStep, 2);
  const rows = chronologicalRows(events, runInfo('succeeded'));
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map(row => row.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(rows.map(row => row.step), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(rows[1].callOrdinal, 1);
  assert.equal(rows[2].callOrdinal, 1);
  assert.equal(rows[5].callOrdinal, 2);
  assert.equal(rows[5].kind, 'request');
  assert.equal(rows[6].kind, 'return');
  assert.equal(rows[5].sourceLabel, 'Agent Orchestrator');
  assert.equal(rows[5].targetLabel, 'LLM');
});

test('LG4 grouped summary nests captured parent calls and keeps retries as attempts', () => {
  const events: TraceEvent[] = [
    start('agent', 1, 'user', 'agent'),
    startIn('tool1', 2, 'agent', 'api', 'agent', undefined, 1, 'tool'), ended('tool1', 3, 'failed', 'tool'),
    startIn('tool2', 4, 'agent', 'api', 'agent', undefined, 2, 'tool'), returned('tool2', 5, 'agent', 'api', 'ok', 'tool'), ended('tool2', 6, 'succeeded', 'tool'),
    returned('agent', 7, 'user', 'agent'), ended('agent', 8, 'succeeded'),
  ];
  const model = summaryModel(events, runInfo('succeeded'));
  assert.equal(model.roots.length, 1);
  const root = model.roots[0];
  assert.equal(root.relationship, 'root');
  assert.equal(root.targetId, 'agent');
  assert.equal(root.children.length, 1);
  const tool = root.children[0];
  assert.equal(tool.relationship, 'parent');
  assert.equal(tool.depth, 1);
  assert.equal(tool.subtreeCalls, 1);
  assert.equal(tool.attempts.length, 2);
  assert.equal(tool.attempts[0].status, 'failed');
  assert.equal(tool.attempts[1].status, 'succeeded');
  assert.equal(tool.attempts[1].attemptNumber, 2);
  assert.equal(tool.attempts[1].requestStep, 2);
  assert.equal(tool.attempts[1].returnStep, 3);
  assert.equal(tool.status, 'succeeded');
  assert.equal(tool.subtreeFailed, 1);
  assert.equal(model.failedAttempts, 1);
  // One logical call, two attempts: root has request, return and child subtree interactions.
  assert.equal(root.subtreeCalls, 2);
  assert.equal(root.subtreeInteractions, 5);
});

test('LG4 F08 summary groups parallel branches under the supervisor with shared LLM calls', () => {
  let sequence = 0;
  const events: TraceEvent[] = [
    startIn('sup', ++sequence, 'user', 'supervisor'),
    startIn('s1', ++sequence, 'supervisor', 'sales', 'sup', 'sales'),
    startIn('i1', ++sequence, 'supervisor', 'inventory', 'sup', 'inventory'),
    startIn('l1', ++sequence, 'sales', 'llm', 's1', 'sales'),
    startIn('l2', ++sequence, 'inventory', 'llm', 'i1', 'inventory'),
    returned('l1', ++sequence, 'sales', 'llm'), ended('l1', ++sequence, 'succeeded'),
    startIn('a1', ++sequence, 'sales', 'api', 's1', 'sales'),
    returned('l2', ++sequence, 'inventory', 'llm'), ended('l2', ++sequence, 'succeeded'),
    startIn('a2', ++sequence, 'inventory', 'api', 'i1', 'inventory'),
    returned('a1', ++sequence, 'sales', 'api'), ended('a1', ++sequence, 'succeeded'),
    startIn('l3', ++sequence, 'sales', 'llm', 's1', 'sales'),
    returned('a2', ++sequence, 'inventory', 'api'), ended('a2', ++sequence, 'succeeded'),
    startIn('l4', ++sequence, 'inventory', 'llm', 'i1', 'inventory'),
    returned('l3', ++sequence, 'sales', 'llm'), ended('l3', ++sequence, 'succeeded'),
    returned('s1', ++sequence, 'supervisor', 'sales'), ended('s1', ++sequence, 'succeeded'),
    returned('l4', ++sequence, 'inventory', 'llm'), ended('l4', ++sequence, 'succeeded'),
    returned('i1', ++sequence, 'supervisor', 'inventory'), ended('i1', ++sequence, 'succeeded'),
    message('final', ++sequence, 'supervisor', 'user'),
  ];
  const run = runInfo('succeeded');
  const model = summaryModel(events, run);
  assert.equal(model.interactions, 18);
  assert.equal(model.roots.length, 1);
  const supervisor = model.roots[0];
  assert.equal(model.userRequest?.step, 0);
  assert.equal(model.finalResponse?.step, 17);
  assert.equal(supervisor.targetId, 'supervisor');
  assert.equal(supervisor.children.length, 2);
  const [sales, inventory] = supervisor.children;
  assert.equal(sales.branchId, 'sales');
  assert.equal(inventory.branchId, 'inventory');
  assert.equal(sales.concurrency, 'parallel');
  assert.equal(inventory.concurrency, 'parallel');
  const stepsOf = (call: typeof sales): number[] => {
    const out = new Set<number>();
    const walk = (c: typeof sales) => {
      for (const a of c.attempts) { if (a.requestStep >= 0) out.add(a.requestStep); if (a.returnStep >= 0) out.add(a.returnStep); }
      for (const child of c.children) walk(child);
    };
    walk(call);
    return [...out].sort((a, b) => a - b).map(step => step + 1);
  };
  assert.deepEqual(stepsOf(sales), [2, 4, 6, 7, 10, 11, 14, 15]);
  assert.deepEqual(stepsOf(inventory), [3, 5, 8, 9, 12, 13, 16, 17]);
  assert.equal(sales.subtreeCalls - 1, 3);
  assert.equal(sales.subtreeInteractions, 8);
  assert.equal(inventory.subtreeInteractions, 8);
  // Shared LLM is not one node in the grouped tree, but each branch has its two calls with global ordinals.
  const rows = chronologicalRows(events, run);
  assert.equal(rows.length, 18);
  assert.deepEqual(rows.map(row => row.step), Array.from({ length: 18 }, (_, i) => i));
  assert.deepEqual(rows.filter(row => row.targetId === 'llm' && row.kind === 'request').map(row => row.callOrdinal), [1, 2, 3, 4]);
  assert.equal(rows[0].sourceLabel, 'User');
  assert.equal(rows[17].targetLabel, 'User');
  assert.equal(rows[3].branchId, 'sales');
  assert.equal(rows[4].branchId, 'inventory');
});

test('LG4 summary keeps unmatched interactions, diagnostics and unknown concurrency explicit', () => {
  const events: TraceEvent[] = [
    message('orphan', 1, 'llm', 'api'),
    startIn('root-a', 2, 'srcA', 'targetA'),
    startIn('root-b', 3, 'srcB', 'targetB'),
    returned('root-a', 4, 'srcA', 'targetA'), ended('root-a', 5, 'succeeded'),
    runEnded(6, 'failed', 'Process exited with code 1'),
  ];
  const model = summaryModel(events, runInfo('failed', 'partial'));
  assert.equal(model.unmatched.length, 1);
  assert.equal(model.unmatched[0].label, 'message llm to api');
  assert.equal(model.unmatched[0].step, 0);
  assert.equal(model.diagnostics.length, 1);
  assert.equal(model.diagnostics[0].label, 'Process exited with code 1');
  assert.equal(model.diagnostics[0].step, 4);
  assert.equal(model.partial, true);
  const overlapping = model.roots.filter(call => call.targetId === 'targetA' || call.targetId === 'targetB');
  assert.ok(overlapping.every(call => call.concurrency === 'unknown'));
  const rows = chronologicalRows(events, runInfo('failed', 'partial'));
  assert.deepEqual(rows.map(row => row.diagnostic), [false, false, false, false, true]);
  assert.deepEqual(rows.filter(row => !row.diagnostic).map(row => row.number), [1, 2, 3, 4]);
  assert.equal(rows[4].sourceLabel, 'Run diagnostics');
});

test('LG4 summary handles deep nesting, cycles and large histories safely', () => {
  const events: TraceEvent[] = [];
  let sequence = 0;
  let parent = 'n0';
  for (let index = 0; index <= 8; index++) {
    events.push(startIn(`n${index}`, ++sequence, index === 0 ? 'user' : `s${index}`, `c${index}`, index === 0 ? undefined : parent));
    parent = `n${index}`;
  }
  for (let index = 8; index >= 0; index--) {
    events.push(returned(`n${index}`, ++sequence, index === 0 ? 'user' : `s${index}`, `c${index}`));
    events.push(ended(`n${index}`, ++sequence, 'succeeded'));
  }
  const deep = summaryModel(events, runInfo('succeeded'));
  assert.equal(deep.roots.length, 1);
  let node = deep.roots[0];
  let depth = 0;
  while (node.children.length) { node = node.children[0]; depth++; }
  assert.equal(depth, 8);
  const cyclic: TraceEvent[] = [
    startIn('a', 1, 'x', 'y', 'b'), startIn('b', 2, 'y', 'z', 'a'),
  ];
  assert.doesNotThrow(() => summaryModel(cyclic, runInfo('running')));
  assert.equal(summaryModel(cyclic, runInfo('running')).roots.length >= 1, true);
  const many: TraceEvent[] = [];
  let seq = 0;
  for (let index = 0; index < 300; index++) {
    many.push(start(`c${index}`, ++seq, 'agent', 'tool'));
    many.push(returned(`c${index}`, ++seq, 'agent', 'tool'));
    many.push(ended(`c${index}`, ++seq, 'succeeded'));
  }
  const model = summaryModel(many, runInfo('succeeded'));
  assert.equal(model.interactions, 600);
  assert.equal(model.roots.length, 300);
  const rows = chronologicalRows(many, runInfo('succeeded'));
  assert.equal(rows.length, 600);
  assert.equal(rows[599].number, 600);
  assert.equal(rows[599].callOrdinal, 300);
});
