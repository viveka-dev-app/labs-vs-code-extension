import type { ChannelKind, ErrorInfo, RunInfo, SafePreview, TraceEvent } from './types';

export interface VisibleInteraction {
  diagnostic?: false;
  eventId: string;
  eventIndex: number;
  sourceId: string;
  targetId: string;
  channelId: string;
  kind: ChannelKind;
  label: string;
  timestampMs: number;
  invocationId?: string;
  attemptId?: string;
  attemptNumber?: number;
  parentInvocationId?: string;
  branchId?: string;
  outcome?: 'ok' | 'error';
}

/** A lifecycle failure or cancellation without an observed communication. */
export interface DiagnosticStep {
  diagnostic: true;
  eventId: string;
  eventIndex: number;
  timestampMs: number;
  channelId: '';
  kind: 'diagnostic';
  label: string;
  status: string;
  outcome: 'error';
  error?: ErrorInfo;
}

export type ReplayStep = VisibleInteraction | DiagnosticStep;

/** Producer order is retained; an invocation start is its observed request. */
export function visibleInteractions(events: readonly TraceEvent[]): VisibleInteraction[] {
  const visible: VisibleInteraction[] = [];
  const started = new Set<string>();
  const attemptNumber = new Map<string, number>();
  events.forEach((event, eventIndex) => {
    if (event.type === 'invocation.started') {
      started.add(`${event.attemptId}:${event.channelId}`);
      attemptNumber.set(event.attemptId, event.attemptNumber);
      visible.push({ eventId: event.eventId, eventIndex, sourceId: event.sourceId, targetId: event.targetId,
        channelId: event.channelId, kind: 'request', label: event.operation, timestampMs: event.timestampMs,
        invocationId: event.invocationId, attemptId: event.attemptId, attemptNumber: event.attemptNumber,
        parentInvocationId: event.parentInvocationId, branchId: event.branchId });
    } else if (event.type === 'interaction') {
      if (event.kind === 'request' && event.attemptId && started.has(`${event.attemptId}:${event.channelId}`)) return;
      visible.push({ eventId: event.eventId, eventIndex, sourceId: event.sourceId, targetId: event.targetId,
        channelId: event.channelId, kind: event.kind, label: event.label, timestampMs: event.timestampMs,
        invocationId: event.invocationId, attemptId: event.attemptId,
        attemptNumber: event.attemptId ? attemptNumber.get(event.attemptId) : undefined,
        parentInvocationId: event.parentInvocationId, branchId: event.branchId, outcome: event.outcome });
    }
  });
  return visible;
}

/**
 * Replay positions: each visible interaction plus explicit diagnostic steps for
 * terminal run failures or cancellations that have no recorded communication.
 * Diagnostics are labelled, never converted into a fake request/return.
 */
export function replaySteps(events: readonly TraceEvent[]): ReplayStep[] {
  const visible = visibleInteractions(events);
  const steps: ReplayStep[] = [];
  let next = 0;
  events.forEach((event, eventIndex) => {
    while (next < visible.length && visible[next].eventIndex < eventIndex) steps.push(visible[next++]);
    if (event.type === 'run.ended' && (event.status !== 'succeeded' || event.error)) {
      const error = event.error;
      steps.push({
        diagnostic: true, eventId: event.eventId, eventIndex, timestampMs: event.timestampMs, channelId: '',
        kind: 'diagnostic', outcome: 'error', status: event.status,
        label: error?.message || error?.category || `Run ${event.status}`,
        error,
      });
    }
  });
  while (next < visible.length) steps.push(visible[next++]);
  return steps;
}

export function eventsAtCursor(events: readonly TraceEvent[], cursor: number): TraceEvent[] {
  const steps = replaySteps(events);
  if (cursor >= steps.length) return [...events];
  const limit = cursor < 0 ? (steps[0]?.eventIndex ?? 0) - 1 : steps[cursor].eventIndex;
  return events.slice(0, limit + 1);
}

export type FlowChannelState = 'pending' | 'visited' | 'active' | 'failed' | 'recovered';

export function flowChannelState(channelId: string, events: readonly TraceEvent[], cursor: number): FlowChannelState {
  const steps = replaySteps(events);
  const prefix = eventsAtCursor(events, cursor);
  const upto = cursor >= steps.length ? steps.length : Math.max(0, cursor + 1);
  const observed = steps.slice(0, upto).filter((item): item is VisibleInteraction => !item.diagnostic && item.channelId === channelId);
  if (!observed.length) return 'pending';
  const starts = new Map(prefix.filter((event): event is Extract<TraceEvent, { type: 'invocation.started' }> => event.type === 'invocation.started')
    .map(event => [event.attemptId, event]));
  const ended = prefix.filter((event): event is Extract<TraceEvent, { type: 'invocation.ended' }> => event.type === 'invocation.ended');
  const endedAttempts = new Set(ended.map(event => event.attemptId));
  const failed = observed.some(item => item.outcome === 'error') || ended.some(event => starts.get(event.attemptId)?.channelId === channelId && event.status === 'failed');
  const recovered = failed && ended.some(event => starts.get(event.attemptId)?.channelId === channelId && event.status === 'succeeded');
  const current = cursor >= 0 ? steps[cursor] : undefined;
  if (current && !current.diagnostic && current.channelId === channelId) return current.outcome === 'error' ? 'failed' : 'active';
  if (!current?.diagnostic && cursor < steps.length && [...starts.values()].some(event => event.channelId === channelId && !endedAttempts.has(event.attemptId))) return 'active';
  return recovered ? 'recovered' : failed ? 'failed' : 'visited';
}

export interface FlowNodeStats {
  calls: number;
  attempts: number;
  running: number;
  failed: number;
  active: boolean;
  visited: boolean;
}

/** Component state and logical call count as of the replay prefix. */
export function flowNodeStats(componentId: string, events: readonly TraceEvent[], cursor: number): FlowNodeStats {
  const steps = replaySteps(events);
  const prefix = eventsAtCursor(events, cursor);
  const starts = prefix.filter((event): event is Extract<TraceEvent, { type: 'invocation.started' }> => event.type === 'invocation.started');
  const targetStarts = starts.filter(event => event.targetId === componentId);
  const calls = new Set(targetStarts.map(event => event.invocationId)).size;
  const ended = new Map<string, string>();
  for (const event of prefix) if (event.type === 'invocation.ended') ended.set(event.attemptId, event.status);
  let running = 0;
  let failed = 0;
  for (const start of targetStarts) {
    const status = ended.get(start.attemptId);
    if (!status) running++;
    else if (status === 'failed') failed++;
  }
  const current = cursor >= 0 ? steps[cursor] : undefined;
  const atFinal = cursor >= steps.length;
  const live = !atFinal && !(current && current.diagnostic);
  const touched = starts.some(event => event.sourceId === componentId || event.targetId === componentId)
    || steps.some(step => !step.diagnostic && step.eventIndex <= (current?.eventIndex ?? -1) && (step.sourceId === componentId || step.targetId === componentId));
  const active = live && (running > 0 || (!!current && !current.diagnostic && (current.sourceId === componentId || current.targetId === componentId)));
  return { calls, attempts: targetStarts.length, running, failed, active, visited: touched };
}

export interface SummaryAttempt {
  attemptId: string;
  attemptNumber: number;
  status: string;
  durationMs?: number;
  operation: string;
  sourceId: string;
  targetId: string;
  requestStep: number;
  returnStep: number;
  requestEventId?: string;
  returnEventId?: string;
  returnOutcome?: 'ok' | 'error';
  input?: SafePreview;
  output?: SafePreview;
  error?: ErrorInfo;
  timestampMs: number;
}

export interface SummaryCall {
  invocationId: string;
  sourceId: string;
  targetId: string;
  operation: string;
  parentInvocationId?: string;
  branchId?: string;
  relationship: 'root' | 'parent' | 'parent-not-captured';
  status: string;
  attempts: SummaryAttempt[];
  children: SummaryCall[];
  depth: number;
  firstStep: number;
  lastStep: number;
  subtreeCalls: number;
  subtreeInteractions: number;
  subtreeFailed: number;
  durationMs?: number;
  startMs: number;
  endMs?: number;
  concurrency: 'parallel' | 'unknown' | 'sequential' | 'none';
}

export interface SummaryRowRef {
  step: number;
  number: number;
  kind: string;
  label: string;
  sourceId: string;
  targetId: string;
  outcome?: 'ok' | 'error';
  timestampMs: number;
  invocationId?: string;
  branchId?: string;
}

export interface SummaryModel {
  status: string;
  durationMs?: number;
  interactions: number;
  steps: number;
  partial: boolean;
  roots: SummaryCall[];
  userRequest?: SummaryRowRef;
  finalResponse?: SummaryRowRef;
  unmatched: SummaryRowRef[];
  diagnostics: Array<DiagnosticStep & { step: number }>;
  failedAttempts: number;
}

/**
 * Grouped summary tree built from observed invocation parent/branch links.
 * Interactions without a known invocation are kept as unmatched rows; terminal
 * run failures without an interaction are kept as labelled diagnostics.
 */
export function summaryModel(events: readonly TraceEvent[], run?: RunInfo | null): SummaryModel {
  const steps = replaySteps(events);
  const stepIndex = new Map<string, number>();
  steps.forEach((step, index) => stepIndex.set(step.eventId, index));
  const componentKinds = new Map<string, string>();
  if (run && run.topology && run.topology.components) for (const c of run.topology.components) componentKinds.set(c.id, c.kind);
  for (const event of events) if (event.type === 'component.discovered') componentKinds.set(event.component.id, event.component.kind);
  const isUser = (id: string) => componentKinds.get(id) === 'user' || id === 'user';
  const callsById = new Map<string, SummaryCall>();
  const attemptIndex = new Map<string, { call: SummaryCall; attempt: SummaryAttempt }>();
  const order: string[] = [];
  const endedInfo = new Map<string, { status: string; durationMs?: number; timestampMs: number; output?: SafePreview; error?: ErrorInfo }>();
  const interactionSteps = new Map<string, Set<number>>();
  const rows: SummaryRowRef[] = [];
  let number = 0;
  events.forEach(event => {
    if (event.type === 'invocation.started') {
      let call = callsById.get(event.invocationId);
      if (!call) {
        call = {
          invocationId: event.invocationId, sourceId: event.sourceId, targetId: event.targetId, operation: event.operation,
          parentInvocationId: event.parentInvocationId, branchId: event.branchId, relationship: event.parentInvocationId ? 'parent' : 'root',
          status: 'running', attempts: [], children: [], depth: 0, firstStep: -1, lastStep: -1,
          subtreeCalls: 1, subtreeInteractions: 0, subtreeFailed: 0, startMs: event.timestampMs, concurrency: 'none',
        };
        callsById.set(event.invocationId, call);
        order.push(event.invocationId);
        interactionSteps.set(event.invocationId, new Set());
      }
      if (!call.parentInvocationId && event.parentInvocationId) call.parentInvocationId = event.parentInvocationId;
      if (!call.branchId && event.branchId) call.branchId = event.branchId;
      const requestStep = stepIndex.has(event.eventId) ? stepIndex.get(event.eventId)! : -1;
      const attempt: SummaryAttempt = {
        attemptId: event.attemptId, attemptNumber: event.attemptNumber, status: 'running', operation: event.operation,
        sourceId: event.sourceId, targetId: event.targetId, requestStep, returnStep: -1, requestEventId: event.eventId,
        input: event.input, timestampMs: event.timestampMs,
      };
      call.attempts.push(attempt);
      attemptIndex.set(event.attemptId, { call, attempt });
      if (requestStep >= 0) interactionSteps.get(event.invocationId)!.add(requestStep);
      if (event.timestampMs < call.startMs) call.startMs = event.timestampMs;
    } else if (event.type === 'invocation.ended') {
      endedInfo.set(event.attemptId, { status: event.status, durationMs: event.durationMs, timestampMs: event.timestampMs, output: event.output, error: event.error });
    }
  });
  // Second pass: interactions, user rows, unmatched rows and step ranges.
  steps.forEach((step, index) => {
    if (step.diagnostic) return;
    number++;
    const row: SummaryRowRef = {
      step: index, number, kind: step.kind, label: step.label, sourceId: step.sourceId, targetId: step.targetId,
      outcome: step.outcome, timestampMs: step.timestampMs, invocationId: step.invocationId, branchId: step.branchId,
    };
    rows.push(row);
    const call = step.invocationId ? callsById.get(step.invocationId) : undefined;
    if (call) {
      interactionSteps.get(call.invocationId)!.add(index);
      if (step.attemptId && attemptIndex.has(step.attemptId)) {
        const attempt = attemptIndex.get(step.attemptId)!.attempt;
        if (step.kind === 'return' && attempt.returnStep < 0) {
          attempt.returnStep = index; attempt.returnEventId = step.eventId; attempt.returnOutcome = step.outcome;
        }
      }
    }
  });
  // Apply attempt endings.
  for (const { call, attempt } of attemptIndex.values()) {
    const end = endedInfo.get(attempt.attemptId);
    if (end) { attempt.status = end.status; attempt.durationMs = end.durationMs; attempt.output = end.output; attempt.error = end.error; }
    const lastEnd = call.attempts.map(a => endedInfo.get(a.attemptId)).filter((x): x is NonNullable<typeof x> => !!x).pop();
    if (lastEnd && (!call.endMs || lastEnd.timestampMs > call.endMs)) call.endMs = lastEnd.timestampMs;
    const succeeded = call.attempts.some(a => a.status === 'succeeded');
    if (succeeded) call.status = 'succeeded';
    else if (call.attempts.every(a => a.status !== 'running')) call.status = call.attempts[call.attempts.length - 1]?.status || 'unknown';
    else call.status = call.attempts.some(a => a.status === 'running') ? 'running' : call.status;
  }
  // Attach children; unknown parents stay at root with an explicit relationship.
  const roots: SummaryCall[] = [];
  const childrenByParent = new Map<string, SummaryCall[]>();
  for (const id of order) {
    const call = callsById.get(id)!;
    if (call.parentInvocationId && call.parentInvocationId !== id && callsById.has(call.parentInvocationId)) {
      if (!childrenByParent.has(call.parentInvocationId)) childrenByParent.set(call.parentInvocationId, []);
      childrenByParent.get(call.parentInvocationId)!.push(call);
    } else {
      call.relationship = call.parentInvocationId ? 'parent-not-captured' : 'root';
      roots.push(call);
    }
  }
  const visited = new Set<string>();
  const visit = (call: SummaryCall, depth: number, trail: Set<string>) => {
    call.depth = depth;
    visited.add(call.invocationId);
    const nextTrail = new Set(trail); nextTrail.add(call.invocationId);
    for (const child of childrenByParent.get(call.invocationId) || []) {
      if (nextTrail.has(child.invocationId) || visited.has(child.invocationId)) {
        child.relationship = 'parent-not-captured';
        child.depth = depth + 1;
        continue;
      }
      call.children.push(child);
      visit(child, depth + 1, nextTrail);
    }
  };
  for (const root of roots) visit(root, 0, new Set());
  // Calls only reachable through a cycle stay visible at root instead of disappearing.
  for (const id of order) {
    const call = callsById.get(id)!;
    if (!visited.has(id)) {
      call.relationship = 'parent-not-captured';
      roots.push(call);
      visit(call, 0, new Set());
    }
  }
  // Subtree aggregates and step ranges.
  const aggregate = (call: SummaryCall): { calls: number; interactions: number; failed: number; first: number; last: number } => {
    const ownSteps = [...(interactionSteps.get(call.invocationId) || [])];
    let calls = 1, interactions = ownSteps.length, failed = call.attempts.filter(a => a.status === 'failed' || a.status === 'timed_out').length;
    let first = ownSteps.length ? Math.min(...ownSteps) : -1, last = ownSteps.length ? Math.max(...ownSteps) : -1;
    for (const child of call.children) {
      const sub = aggregate(child);
      calls += sub.calls; interactions += sub.interactions; failed += sub.failed;
      if (sub.first >= 0) first = first < 0 ? sub.first : Math.min(first, sub.first);
      if (sub.last >= 0) last = last < 0 ? sub.last : Math.max(last, sub.last);
    }
    call.subtreeCalls = calls; call.subtreeInteractions = interactions; call.subtreeFailed = failed;
    call.firstStep = first; call.lastStep = last;
    return { calls, interactions, failed, first, last };
  };
  for (const root of roots) aggregate(root);
  // Concurrency: only claim parallel when intervals overlap and causal context exists.
  const markConcurrency = (siblings: SummaryCall[]) => {
    for (const call of siblings) {
      const overlaps = siblings.some(other => other !== call && call.startMs < (other.endMs ?? Infinity) && other.startMs < (call.endMs ?? Infinity));
      if (!overlaps) { call.concurrency = siblings.length > 1 ? 'sequential' : 'none'; continue; }
      const causal = siblings.some(other => other !== call && call.parentInvocationId && other.parentInvocationId === call.parentInvocationId)
        || new Set(siblings.map(s => s.branchId).filter(Boolean)).size > 1;
      call.concurrency = causal ? 'parallel' : 'unknown';
    }
  };
  markConcurrency(roots);
  for (const call of callsById.values()) markConcurrency(call.children);
  // User request and final response only when an observed user interaction exists.
  let userRequest: SummaryRowRef | undefined;
  let finalResponse: SummaryRowRef | undefined;
  const unmatched: SummaryRowRef[] = [];
  for (const row of rows) {
    const sourceUser = isUser(row.sourceId), targetUser = isUser(row.targetId);
    if (sourceUser && !targetUser && !userRequest) { userRequest = row; continue; }
    if (targetUser && !sourceUser) { finalResponse = row; continue; }
    if (!row.invocationId || !callsById.has(row.invocationId)) unmatched.push(row);
  }
  const diagnostics = steps.map((step, step_): DiagnosticStep & { step: number } | null => step.diagnostic === true ? { ...step, step: step_ } : null)
    .filter((step): step is DiagnosticStep & { step: number } => step !== null);
  const tracePartial = !run || run.status === 'starting' || run.status === 'running' || run.traceQuality !== 'full';
  const durationMs = run && run.startedAt !== undefined && run.endedAt !== undefined ? Math.max(0, run.endedAt - run.startedAt) : undefined;
  let failedAttempts = 0;
  for (const { attempt } of attemptIndex.values()) if (attempt.status === 'failed' || attempt.status === 'timed_out') failedAttempts++;
  return {
    status: run ? run.status : 'unknown', durationMs, interactions: rows.length, steps: steps.length, partial: tracePartial,
    roots, userRequest, finalResponse, unmatched, diagnostics, failedAttempts,
  };
}

export interface ChronologicalRow {
  step: number;
  number: number;
  diagnostic: boolean;
  sourceId: string;
  targetId: string;
  sourceLabel: string;
  targetLabel: string;
  sourceKind: string;
  targetKind: string;
  kind: string;
  label: string;
  outcome?: 'ok' | 'error';
  status?: string;
  timestampMs: number;
  invocationId?: string;
  attemptId?: string;
  attemptNumber?: number;
  callOrdinal?: number;
  branchId?: string;
  parentInvocationId?: string;
  durationMs?: number;
  error?: ErrorInfo;
  eventId: string;
}

/** Global observed-order rows; row.step is the replay cursor position for jump-to-Flow. */
export function chronologicalRows(events: readonly TraceEvent[], run?: RunInfo | null): ChronologicalRow[] {
  const steps = replaySteps(events);
  const labels = new Map<string, string>();
  const kinds = new Map<string, string>();
  if (run && run.topology && run.topology.components) for (const c of run.topology.components) { labels.set(c.id, c.label); kinds.set(c.id, c.kind); }
  for (const event of events) if (event.type === 'component.discovered') { labels.set(event.component.id, event.component.label); kinds.set(event.component.id, event.component.kind); }
  const startByAttempt = new Map<string, Extract<TraceEvent, { type: 'invocation.started' }>>();
  const endByAttempt = new Map<string, Extract<TraceEvent, { type: 'invocation.ended' }>>();
  const ordinalByInvocation = new Map<string, number>();
  const seenByTarget = new Map<string, Set<string>>();
  for (const event of events) {
    if (event.type === 'invocation.started') startByAttempt.set(event.attemptId, event);
    else if (event.type === 'invocation.ended') endByAttempt.set(event.attemptId, event);
  }
  const rows: ChronologicalRow[] = [];
  let number = 0;
  steps.forEach((step, index) => {
    if (step.diagnostic) {
      rows.push({
        step: index, number: 0, diagnostic: true, sourceId: '', targetId: '', sourceLabel: 'Run diagnostics', targetLabel: '', sourceKind: 'other', targetKind: 'other',
        kind: 'diagnostic', label: step.label, outcome: 'error', status: step.status, timestampMs: step.timestampMs, error: step.error, eventId: step.eventId,
      });
      return;
    }
    number++;
    const start = step.attemptId ? startByAttempt.get(step.attemptId) : undefined;
    const end = step.attemptId ? endByAttempt.get(step.attemptId) : undefined;
    let callOrdinal: number | undefined;
    if (step.invocationId) {
      const target = start?.targetId || step.targetId;
      if (!seenByTarget.has(target)) seenByTarget.set(target, new Set());
      const seen = seenByTarget.get(target)!;
      if (step.kind !== 'return') {
        if (!seen.has(step.invocationId)) seen.add(step.invocationId);
        callOrdinal = seen.size;
        ordinalByInvocation.set(step.invocationId, callOrdinal);
      } else {
        callOrdinal = ordinalByInvocation.get(step.invocationId) ?? (seen.has(step.invocationId) ? [...seen].indexOf(step.invocationId) + 1 : undefined);
      }
    }
    rows.push({
      step: index, number, diagnostic: false, eventId: step.eventId,
      sourceId: step.sourceId, targetId: step.targetId,
      sourceLabel: labels.get(step.sourceId) || step.sourceId, targetLabel: labels.get(step.targetId) || step.targetId,
      sourceKind: kinds.get(step.sourceId) || 'other', targetKind: kinds.get(step.targetId) || 'other',
      kind: step.kind, label: step.label, outcome: step.outcome, timestampMs: step.timestampMs,
      invocationId: step.invocationId, attemptId: step.attemptId,
      attemptNumber: step.attemptNumber || start?.attemptNumber,
      callOrdinal, branchId: step.branchId || start?.branchId,
      parentInvocationId: step.parentInvocationId || start?.parentInvocationId,
      durationMs: end?.durationMs, error: end?.error,
    });
  });
  return rows;
}

export interface FlowCallInfo { ordinal: number; targetId: string; attemptNumber: number }

/** Global call ordinal for an invocation within its target, using the replay prefix. */
export function flowCallInfo(events: readonly TraceEvent[], cursor: number, invocationId: string, attemptId?: string): FlowCallInfo {
  const prefix = eventsAtCursor(events, cursor);
  const matching = prefix.filter((event): event is Extract<TraceEvent, { type: 'invocation.started' }> =>
    event.type === 'invocation.started' && event.invocationId === invocationId && (!attemptId || event.attemptId === attemptId));
  const start = matching[matching.length - 1] ?? (prefix.find((event): event is Extract<TraceEvent, { type: 'invocation.started' }> =>
    event.type === 'invocation.started' && event.invocationId === invocationId));
  if (!start) return { ordinal: 0, targetId: '', attemptNumber: 0 };
  const seen = new Set<string>();
  let ordinal = 0;
  for (const event of prefix) {
    if (event.type !== 'invocation.started' || event.targetId !== start.targetId) continue;
    if (!seen.has(event.invocationId)) { seen.add(event.invocationId); ordinal++; }
    if (event.invocationId === invocationId && (!attemptId || event.attemptId === attemptId)) break;
  }
  return { ordinal, targetId: start.targetId, attemptNumber: start.attemptNumber };
}
