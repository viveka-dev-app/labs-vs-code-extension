import { TRACE_SCHEMA_VERSION, TraceEvent, SafePreview, ErrorInfo, Usage, SourceRef, ComponentKind, AttemptStatus, RunStatus } from './types';
import { isAbsolute, normalize, sep } from 'node:path';

export interface NormalizeResult { event: TraceEvent | null; warnings: string[]; duplicate: boolean }

const MAX_PREVIEW = 4096;
const MAX_STACK = 16384;

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{10,}/g,
  /Bearer\s+[A-Za-z0-9._-]{10,}/gi,
  /api[_-]?key\s*[:=]\s*['"]?[^'"\s]{8,}/gi,
  /token\s*[:=]\s*['"]?[^'"\s]{8,}/gi,
];

function redactText(input: unknown): SafePreview {
  let text = typeof input === 'string' ? input : input === undefined || input === null ? '' : String(input);
  let redacted = false;
  for (const pattern of SECRET_PATTERNS) {
    const next = text.replace(pattern, () => { redacted = true; return '[redacted]'; });
    if (next !== text) redacted = true;
    text = next;
  }
  // strip control characters
  const cleaned = Array.from(text).filter(ch => { const code = ch.charCodeAt(0); return !(code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f) || code === 0x7f); }).join('');
  if (cleaned !== text) redacted = true;
  text = cleaned;
  const truncated = text.length > MAX_PREVIEW;
  if (truncated) text = text.slice(0, MAX_PREVIEW);
  return { text, truncated, redacted };
}
const safeString = (value: string): string => redactText(value).text;

function isFiniteNumber(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v); }
function isNonNegInt(v: unknown): v is number { return typeof v === 'number' && Number.isInteger(v) && v >= 0; }

function validateSourceRef(v: unknown): SourceRef | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.workspaceRelativePath !== 'string' || !o.workspaceRelativePath || isAbsolute(o.workspaceRelativePath) || /^[a-z]:/i.test(o.workspaceRelativePath)) return undefined;
  const path = normalize(o.workspaceRelativePath);
  if (path === '..' || path.startsWith(`..${sep}`)) return undefined;
  const ref: SourceRef = { workspaceRelativePath: path };
  if (isNonNegInt(o.line)) ref.line = o.line;
  if (isNonNegInt(o.column)) ref.column = o.column;
  return ref;
}

function validateUsage(v: unknown): Usage | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.provider !== 'string' || typeof o.model !== 'string') return null;
  const usage: Usage = {
    provider: safeString(o.provider),
    model: safeString(o.model),
    requestedModel: typeof o.requestedModel === 'string' ? safeString(o.requestedModel) : undefined,
    requestId: typeof o.requestId === 'string' ? safeString(o.requestId) : undefined,
    inputTokens: o.inputTokens === null ? null : (isNonNegInt(o.inputTokens) ? o.inputTokens : null),
    outputTokens: o.outputTokens === null ? null : (isNonNegInt(o.outputTokens) ? o.outputTokens : null),
    reasoningTokens: o.reasoningTokens === null ? null : (isNonNegInt(o.reasoningTokens) ? o.reasoningTokens : null),
    cachedReadTokens: o.cachedReadTokens === null ? null : (isNonNegInt(o.cachedReadTokens) ? o.cachedReadTokens : null),
    cacheWriteTokens: o.cacheWriteTokens === null ? null : (isNonNegInt(o.cacheWriteTokens) ? o.cacheWriteTokens : null),
    totalTokens: o.totalTokens === null ? null : (isNonNegInt(o.totalTokens) ? o.totalTokens : null),
    source: o.source === 'provider_reported' || o.source === 'estimated' || o.source === 'unavailable' ? o.source : 'unavailable',
    completeness: o.completeness === 'final' || o.completeness === 'partial' ? o.completeness : 'partial',
    pricingTier: typeof o.pricingTier === 'string' ? safeString(o.pricingTier) : undefined,
    modality: typeof o.modality === 'string' ? safeString(o.modality) : undefined,
    durationMs: isFiniteNumber(o.durationMs) ? o.durationMs : undefined,
  };
  if (Array.isArray(o.billingBuckets)) {
    usage.billingBuckets = o.billingBuckets
      .filter((b): b is { kind: string; tokens: number } => !!b && typeof b === 'object' && typeof (b as Record<string, unknown>).kind === 'string' && isNonNegInt((b as Record<string, unknown>).tokens))
      .map(b => ({ kind: safeString(b.kind), tokens: b.tokens }));
  }
  return usage;
}

function validateError(v: unknown): ErrorInfo | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.category !== 'string' || typeof o.message !== 'string') return undefined;
  const err: ErrorInfo = {
    category: redactText(o.category).text,
    type: typeof o.type === 'string' ? redactText(o.type).text : undefined,
    message: redactText(o.message).text,
    code: typeof o.code === 'string' ? redactText(o.code).text : undefined,
    httpStatus: isFiniteNumber(o.httpStatus) ? o.httpStatus : undefined,
    stack: typeof o.stack === 'string' ? redactText(o.stack).text.slice(0, MAX_STACK) : undefined,
    source: validateSourceRef(o.source),
    causeId: typeof o.causeId === 'string' ? safeString(o.causeId) : undefined,
    retryable: typeof o.retryable === 'boolean' ? o.retryable : undefined,
    origin: o.origin === 'runtime' || o.origin === 'runner' || o.origin === 'provider' ? o.origin : 'runtime',
  };
  return err;
}

const COMPONENT_KINDS = new Set(['user','agent','orchestrator','llm','tool','api','retriever','vector_db','database','memory','mcp_client','mcp_server','dataset','preprocess','model','evaluator','human','other']);

export function normalizeEvent(raw: unknown, expectedRunId?: string): NormalizeResult {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') { warnings.push('event is not an object'); return { event: null, warnings, duplicate: false }; }
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== TRACE_SCHEMA_VERSION) { warnings.push(`unsupported schemaVersion ${String(o.schemaVersion)}`); return { event: null, warnings, duplicate: false }; }
  if (typeof o.eventId !== 'string' || !o.eventId) { warnings.push('missing eventId'); return { event: null, warnings, duplicate: false }; }
  if (typeof o.runId !== 'string' || !o.runId) { warnings.push('missing runId'); return { event: null, warnings, duplicate: false }; }
  if (expectedRunId && o.runId !== expectedRunId) { warnings.push('runId mismatch'); return { event: null, warnings, duplicate: false }; }
  if (typeof o.producerId !== 'string' || !o.producerId) { warnings.push('missing producerId'); return { event: null, warnings, duplicate: false }; }
  if (!isNonNegInt(o.producerSequence)) { warnings.push('invalid producerSequence'); return { event: null, warnings, duplicate: false }; }
  if (!isFiniteNumber(o.timestampMs) || o.timestampMs < 0) { warnings.push('invalid timestampMs'); return { event: null, warnings, duplicate: false }; }
  if (typeof o.type !== 'string') { warnings.push('missing type'); return { event: null, warnings, duplicate: false }; }

  const base = {
    schemaVersion: TRACE_SCHEMA_VERSION as 1,
    eventId: safeString(o.eventId as string),
    runId: o.runId as string,
    producerId: safeString(o.producerId as string),
    producerSequence: o.producerSequence as number,
    timestampMs: o.timestampMs as number,
    invocationId: typeof o.invocationId === 'string' ? safeString(o.invocationId) : undefined,
    attemptId: typeof o.attemptId === 'string' ? safeString(o.attemptId) : undefined,
    parentInvocationId: typeof o.parentInvocationId === 'string' ? safeString(o.parentInvocationId) : undefined,
    branchId: typeof o.branchId === 'string' ? safeString(o.branchId) : undefined,
    causalEventIds: Array.isArray(o.causalEventIds) ? o.causalEventIds.filter((x): x is string => typeof x === 'string').map(safeString) : undefined,
  };

  let event: TraceEvent | null = null;
  switch (o.type) {
    case 'run.started':
      if (typeof o.lessonKey !== 'string') { warnings.push('invalid run.started'); break; }
      event = { ...base, type: 'run.started', lessonKey: safeString(o.lessonKey) };
      break;
    case 'component.discovered': {
      const c = o.component;
      if (!c || typeof c !== 'object') { warnings.push('invalid component'); break; }
      const co = c as Record<string, unknown>;
      if (typeof co.id !== 'string' || !co.id || typeof co.label !== 'string' || !COMPONENT_KINDS.has(String(co.kind))) { warnings.push('invalid component fields'); break; }
      event = { ...base, type: 'component.discovered', component: { id: safeString(co.id), kind: co.kind as ComponentKind, label: safeString(co.label), groupId: typeof co.groupId === 'string' ? safeString(co.groupId) : undefined, description: typeof co.description === 'string' ? safeString(co.description) : undefined, modelHint: typeof co.modelHint === 'string' ? safeString(co.modelHint) : undefined } };
      break;
    }
    case 'channel.discovered': {
      const ch = o.channel;
      if (!ch || typeof ch !== 'object') { warnings.push('invalid channel'); break; }
      const co = ch as Record<string, unknown>;
      if (typeof co.id !== 'string' || typeof co.sourceId !== 'string' || typeof co.targetId !== 'string') { warnings.push('invalid channel fields'); break; }
      const kind = co.kind === 'request' || co.kind === 'return' || co.kind === 'handoff' || co.kind === 'signal' ? co.kind : 'request';
      event = { ...base, type: 'channel.discovered', channel: { id: safeString(co.id), sourceId: safeString(co.sourceId), targetId: safeString(co.targetId), kind, label: typeof co.label === 'string' ? safeString(co.label) : undefined } };
      break;
    }
    case 'invocation.started': {
      if (typeof o.invocationId !== 'string' || typeof o.attemptId !== 'string' || typeof o.sourceId !== 'string' || typeof o.targetId !== 'string' || typeof o.channelId !== 'string' || typeof o.operation !== 'string' || !isNonNegInt(o.attemptNumber)) { warnings.push('invalid invocation.started'); break; }
      const input = o.input === undefined ? undefined : redactPreviewField(o.input);
      event = { ...base, type: 'invocation.started', invocationId: safeString(o.invocationId), attemptId: safeString(o.attemptId), sourceId: safeString(o.sourceId), targetId: safeString(o.targetId), channelId: safeString(o.channelId), operation: safeString(o.operation), attemptNumber: o.attemptNumber, input };
      break;
    }
    case 'interaction': {
      if (typeof o.sourceId !== 'string' || typeof o.targetId !== 'string' || typeof o.channelId !== 'string' || typeof o.label !== 'string') { warnings.push('invalid interaction'); break; }
      const kind = o.kind === 'request' || o.kind === 'return' || o.kind === 'handoff' || o.kind === 'signal' ? o.kind : 'signal';
      const outcome = o.outcome === 'ok' || o.outcome === 'error' ? o.outcome : undefined;
      const payload = o.payload === undefined ? undefined : redactPreviewField(o.payload);
      event = { ...base, type: 'interaction', sourceId: safeString(o.sourceId), targetId: safeString(o.targetId), channelId: safeString(o.channelId), kind, label: safeString(o.label), payload, outcome };
      break;
    }
    case 'usage.updated': {
      if (typeof o.invocationId !== 'string' || typeof o.attemptId !== 'string' || !isNonNegInt(o.revision)) { warnings.push('invalid usage.updated'); break; }
      const usage = validateUsage(o.usage);
      if (!usage) { warnings.push('invalid usage'); break; }
      event = { ...base, type: 'usage.updated', invocationId: safeString(o.invocationId), attemptId: safeString(o.attemptId), usage, revision: o.revision };
      break;
    }
    case 'invocation.ended': {
      if (typeof o.invocationId !== 'string' || typeof o.attemptId !== 'string') { warnings.push('invalid invocation.ended'); break; }
      const status = o.status;
      const allowed = ['succeeded','failed','cancelled','timed_out','interrupted'];
      if (typeof status !== 'string' || !allowed.includes(status)) { warnings.push('invalid ended status'); break; }
      const output = o.output === undefined ? undefined : redactPreviewField(o.output);
      const error = validateError(o.error);
      event = { ...base, type: 'invocation.ended', invocationId: safeString(o.invocationId), attemptId: safeString(o.attemptId), status: status as Exclude<AttemptStatus,'running'>, durationMs: isFiniteNumber(o.durationMs) ? o.durationMs : undefined, output, error };
      break;
    }
    case 'branch.started':
    case 'branch.ended': {
      if (typeof o.branchId !== 'string') { warnings.push('invalid branch'); break; }
      const status = o.status === undefined ? undefined : (['running','succeeded','failed','cancelled','timed_out','interrupted'].includes(String(o.status)) ? o.status as AttemptStatus : undefined);
      event = { ...base, type: o.type as 'branch.started' | 'branch.ended', branchId: safeString(o.branchId), parentInvocationId: typeof o.parentInvocationId === 'string' ? safeString(o.parentInvocationId) : undefined, status };
      break;
    }
    case 'run.ended': {
      const status = o.status;
      const allowed = ['succeeded','failed','cancelled','timed_out','interrupted'];
      if (typeof status !== 'string' || !allowed.includes(status)) { warnings.push('invalid run.ended'); break; }
      const error = validateError(o.error);
      event = { ...base, type: 'run.ended', status: status as Exclude<RunStatus,'starting'|'running'>, error };
      break;
    }
    default:
      warnings.push(`unknown event type ${o.type}`);
  }

  if (!event) return { event: null, warnings, duplicate: false };
  return { event, warnings, duplicate: false };
}

export function isDuplicateEvent(existing: Set<string>, event: TraceEvent): boolean {
  const key = `${event.runId}:${event.eventId}`;
  if (existing.has(key)) return true;
  existing.add(key);
  return false;
}

export function redactPreview(value: unknown): SafePreview { return redactPreviewField(value); }

function redactPreviewField(value: unknown): SafePreview {
  if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).text === 'string') {
    const v = value as { text: string; truncated?: boolean; redacted?: boolean };
    const r = redactText(v.text);
    return { text: r.text, truncated: Boolean(v.truncated) || r.truncated, redacted: Boolean(v.redacted) || r.redacted };
  }
  return redactText(value);
}
