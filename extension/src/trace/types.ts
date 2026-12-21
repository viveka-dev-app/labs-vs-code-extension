export type ComponentKind =
  | 'user' | 'agent' | 'orchestrator' | 'llm' | 'tool' | 'api' | 'retriever'
  | 'vector_db' | 'database' | 'memory' | 'mcp_client' | 'mcp_server' | 'dataset'
  | 'preprocess' | 'model' | 'evaluator' | 'human' | 'other';

export type RunStatus = 'starting' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'timed_out' | 'interrupted';
export type AttemptStatus = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'timed_out' | 'interrupted';
export type ChannelKind = 'request' | 'return' | 'handoff' | 'signal';

export interface Component {
  id: string;
  kind: ComponentKind;
  label: string;
  groupId?: string;
  description?: string;
  modelHint?: string;
}

export interface Channel {
  id: string;
  sourceId: string;
  targetId: string;
  kind: ChannelKind;
  label?: string;
}

export interface TopologyGroup { id: string; label: string; parentId?: string }
export interface Topology { components: Component[]; channels: Channel[]; groups?: TopologyGroup[] }

export interface RunInfo {
  runId: string;
  lessonKey: string;
  startedAt: number;
  endedAt?: number;
  status: RunStatus;
  traceQuality: 'full' | 'partial' | 'none';
  topology?: Topology;
  schemaVersion: 1;
}

export interface EventBase {
  schemaVersion: 1;
  eventId: string;
  runId: string;
  producerId: string;
  producerSequence: number;
  timestampMs: number;
  invocationId?: string;
  attemptId?: string;
  parentInvocationId?: string;
  branchId?: string;
  causalEventIds?: string[];
}

export interface SourceRef { workspaceRelativePath: string; line?: number; column?: number }

export interface ErrorInfo {
  category: string;
  type?: string;
  message: string;
  code?: string;
  httpStatus?: number;
  stack?: string;
  source?: SourceRef;
  causeId?: string;
  retryable?: boolean;
  origin: 'runtime' | 'runner' | 'provider';
}

export interface Usage {
  provider: string;
  model: string;
  requestedModel?: string;
  requestId?: string;
  inputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  cachedReadTokens: number | null;
  cacheWriteTokens: number | null;
  totalTokens: number | null;
  billingBuckets?: { kind: string; tokens: number }[];
  source: 'provider_reported' | 'estimated' | 'unavailable';
  completeness: 'final' | 'partial';
  pricingTier?: string;
  modality?: string;
  durationMs?: number;
}

export interface SafePreview { text: string; truncated: boolean; redacted: boolean }

export type TraceEvent = EventBase & (
  | { type: 'run.started'; lessonKey: string }
  | { type: 'component.discovered'; component: Component }
  | { type: 'channel.discovered'; channel: Channel }
  | { type: 'invocation.started'; invocationId: string; attemptId: string; sourceId: string; targetId: string; channelId: string; operation: string; attemptNumber: number; input?: SafePreview }
  | { type: 'interaction'; sourceId: string; targetId: string; channelId: string; kind: ChannelKind; label: string; payload?: SafePreview; outcome?: 'ok' | 'error' }
  | { type: 'usage.updated'; invocationId: string; attemptId: string; usage: Usage; revision: number }
  | { type: 'invocation.ended'; invocationId: string; attemptId: string; status: Exclude<AttemptStatus, 'running'>; durationMs?: number; output?: SafePreview; error?: ErrorInfo }
  | { type: 'branch.started' | 'branch.ended'; branchId: string; parentInvocationId?: string; status?: AttemptStatus }
  | { type: 'run.ended'; status: Exclude<RunStatus, 'starting' | 'running'>; error?: ErrorInfo }
);

export interface StoredEvent { event: TraceEvent; ingestSequence: number; receivedAtMs: number }

export interface RunSnapshot {
  run: RunInfo;
  events: StoredEvent[];
  revision: number;
}

export interface TraceStoreSnapshot {
  selectionRevision: number;
  lessonKey: string | undefined;
  runIds: string[];
  selectedRunId: string | undefined;
  runs: Record<string, RunInfo>;
  revision: number;
}

export const TRACE_SCHEMA_VERSION = 1 as const;