# Viveka Labs — Lab Guide & Execution Flow

**Implementation requirements and engineering specification**  
Version: 1.0 | Date: 2026-12-16 | Status: Ready for implementation planning  
Target: existing Viveka Labs VS Code extension (post-M4)  
Audience: Codex, AI coding agents, extension developers and reviewers

> This Markdown document is the implementation contract. MUST denotes a release requirement; SHOULD denotes a recommended default that may be changed with a documented reason; MAY denotes an optional feature. Proposed names, limits and file locations are not claims about the existing repository. Verify them in the initial repository audit. Do not replace existing working infrastructure merely to match examples in this document.

## 0. Implementation brief for the coding agent

Implement a single native-docked right-side **Lab Guide** WebviewView. It replaces the existing left-side guide presentation, not the existing course navigation or execution engine. The guide has three conditional, independently collapsible sections: **Video Tutorial**, **Guide**, **Execution Flow**. Execution Flow combines a live component communication map, a replayable execution history, grouped and chronological summaries, errors and LLM usage. An Enterprise Simulator is available only for capstone projects.

Use HTML, CSS, TypeScript and lightweight SVG connectors; reuse existing styles/build tools where appropriate. Do not introduce React Flow, another graph framework, a new SPA framework, a backend, a CMS or a separate gateway. Keep runtime data independent of VS Code and the DOM so future WebApp, backend, CMS and Agent Inspector implementations can reuse the contracts.

Implement incrementally, run regression tests after each milestone, and do not mark a milestone complete if its real-runtime acceptance criteria have only been exercised with fixtures. Fixtures must be visibly identified as synthetic. Do not present missing data as actual execution, token counts or costs.

### 0.1 Repository audit (required before code changes)

1. Read existing project instructions, architecture documents, M0–M4 changes, package.json, lockfile and test/build commands. The user reported M4 completed and tested; M3 was previously not tested. Verify rather than assume current status.
2. Identify the current Lab Guide view, registration, content source/schema, Markdown/video support, active lesson state and existing Run command(s), cancellation, runner process lifecycle and result handling.
3. Locate existing trace JSONL/event contracts, evaluator/report structures, runtime SDK/instrumentation, LLM wrappers, error handling and storage. Determine whether these events provide sender/receiver, call correlation, timing, tokens, errors and branch identity. Preserve compatible contracts with adapters where possible.
4. Identify supported OS, VS Code engine range, extension-host kind, remote-workspace assumptions and existing UI components. Confirm native secondary sidebar support; stable contribution arrived in VS Code 1.106.
5. Record a short audit in the repository with actual file paths, integration points, gaps, tests and migration plan. If trace data is missing, implement only explicitly supported instrumentation and report coverage. Do not claim arbitrary student code can be observed automatically.
6. Baseline build, lint, typecheck and tests; record pre-existing failures separately. Work in small reviewable commits; no unrelated refactors, destructive migrations or package upgrades without a documented need.

## 1. Product objectives and scope

| Objective | Student outcome | Evidence of completion |
|---|---|---|
| Learn | Understand a concept before implementation | Video/guide accessible beside editor |
| Implement | Follow a lab without losing coding context | Guide follows lesson selection |
| Observe | Understand application components and communication | Actual execution visualized with direction, history and call counts |
| Debug | Identify failed operation and understand error | Accurate captured error, location and relevant details |
| Reflect | Reconstruct execution order and agent responsibilities | Grouped and chronological summaries, replay |
| Engineer | Understand production AI economics at capstone level | Measured usage and transparent workload simulation |

**In scope:** desktop VS Code Lab Guide, existing lesson content and run integration, local trace capture/normalization, state store, visualization, inspection, token accounting, reference pricing, capstone simulation, local tests and documentation. Support non-agent AI/ML lessons wherever explicit trace instrumentation exists.

**Out of scope:** backend services, CMS authoring, authentication/billing, LLM gateway, hosted telemetry, centralized pricing service, standalone Agent Inspector, production APM, arbitrary distributed tracing, code editing via graph, video hosting/transcoding, automatic AI error diagnosis, automatic student grading, real enterprise load testing. No new network dependency is required to render an existing guide or trace. Existing video/provider traffic remains subject to the user's existing runtime configuration.

## 2. Approved product decisions

| ID | Decision |
|---|---|
| D01 | Move Lab Guide from left Viveka panel into right Secondary Sidebar; full available height within its view container. Preserve course/module/lesson navigation on left. |
| D02 | One Lab Guide WebviewView; HTML/CSS/TS + SVG only; reuse existing build stack. |
| D03 | Conditional independent sections: Video Tutorial, Guide, Execution Flow. Use exact name Execution Flow, not Agent Workflow. |
| D04 | Selecting a new lesson opens Guide by default if present. Starting its run collapses Guide and Video and opens Execution Flow if supported. |
| D05 | Communication-channel architecture map: stable component nodes; separate directed request and return edges; active blue, visited green, pending grey, failure red. |
| D06 | Repeated calls reuse component nodes and show invocation number and total started. Do not duplicate components to display loops. |
| D07 | Replay controls plus synchronized summary: Grouped (default) and Chronological. No conventional multi-column sequence diagram in narrow sidebar. |
| D08 | Errors are first-class: identify failing component/attempt, preserve trace and show captured exception plus evidence-based explanation. |
| D09 | Capture input/output/reasoning/cached tokens when reported, latency, provider/model and estimated cost per LLM call; basic usage available on regular labs, never the default focus. |
| D10 | Enterprise Simulator and cost optimization comparison are capstone-only. Do not inflate observed lab costs to imply enterprise cost. |
| D11 | No horizontal scrollbar at any supported panel width. Use vertical layout, wrapping and drill-down groups. |
| D12 | Single canonical runtime trace/store drives all views. No fake inferred runtime activity. |

## 3. VS Code integration and UI shell

### 3.1 Container and registration (LG-001)

- Contribute a dedicated container through `contributes.viewsContainers.secondarySidebar`, with one `type: "webview"` view registered via `vscode.window.registerWebviewViewProvider`.
- Use the current extension namespace and stable IDs. Example manifest fragment (merge, never overwrite existing contributions):

```json
{
  "contributes": {
    "viewsContainers": {
      "secondarySidebar": [
        { "id": "viveka.labGuide", "title": "Lab Guide", "icon": "media/lab-guide.svg" }
      ]
    },
    "views": {
      "viveka.labGuide": [
        { "type": "webview", "id": "viveka.labGuide.view", "name": "Lab Guide" }
      ]
    }
  }
}
```

- Confirm `engines.vscode` supports 1.106+ before using the stable contribution. If currently older, document compatibility impact and either adopt a deliberate minimum-version bump or retain a documented primary-sidebar/manual-move fallback. Do not enable proposed APIs or manipulate undocumented workbench internals.
- Provide a discoverable **Viveka: Open Lab Guide** command using the supported contributed view focus/show mechanism; reuse an existing equivalent. Open/reveal on intentional lab navigation or run as appropriate, without moving editor focus on each trace event. Respect user docking/visibility choices; no forced full window or repeated sidebar re-opening.
- Remove duplicate old guide UI after verifying right-side parity. Existing left-side Run and navigation commands remain functional. A Run action in the right panel, if retained, MUST invoke the same existing command/service; no independent runner.
- Keep extension-host subscription and trace collection independent of view visibility. Prefer reconstructing Webview from state rather than `retainContextWhenHidden`; dispose subscriptions, timers, observer and listeners on lifecycle changes.

### 3.2 Layout and theme (LG-002)

Recommended default width 320–420 CSS px; minimum tested width 240 px, also test 280, 320, 360, 420 and 600. VS Code owns actual width/height; no fixed external width. Use full available view height with flex column, `min-width:0`, `min-height:0`, `box-sizing:border-box`, one vertical scrolling content area, `overflow-wrap:anywhere`. Avoid clipping important content to meet the no-horizontal-scroll requirement. Sticky lesson header, optional compact status footer. No nested vertical scroll except bounded inspection of large content if necessary. Video and SVG scale to available width; do not shrink graph labels below readable size to fit.

Use `--vscode-*` variables for background, foreground, borders, typography, focus, buttons, links and error states; support light/dark/high-contrast themes. Use bundled Codicons/existing icons, no remote icon/font CDN. Suggested spacing 8/12/16 px, labels 12–13 px, headings 13–15 px, controls at least 24 px high (prefer 28+). Use accessible names, visible keyboard focus, `aria-expanded`, native buttons, tabs with keyboard navigation, status icons/text in addition to color, and reduced-motion support. No essential interaction depends on hovering or animation.

```text
LAB GUIDE                         [native view actions]
MODULE 03 / LESSON 02
Building a Tool Calling Agent
20 min · Intermediate                [Run, if applicable]
────────────────────────────────────────────────────────
▸ Video Tutorial                       5:24
▾ Guide
  Objective / implementation / observation / outcome
▸ Execution Flow                       Ready
────────────────────────────────────────────────────────
Runtime status (only if actually known)    Viveka Labs
```

Do not hardcode illustrative lesson titles, durations, component names or footer connection status. Native container title should not be unnecessarily repeated in HTML. Section headers stay visually quiet; avoid large cards, excessive badges and dashboard-like metric clutter.

### 3.3 Content contract (LG-003)

Adapt the current lesson manifest to this conceptual shape; avoid breaking existing course packs. Optional metadata absent = omit that UI, not an empty placeholder.

```ts
interface LabGuideContent {
  courseId: string;
  moduleId: string;
  lessonId: string;
  title: string;
  moduleLabel?: string;
  lessonLabel?: string;
  estimatedMinutes?: number;
  difficulty?: string;
  kind: 'lesson' | 'capstone';
  video?: { title?: string; uri: string; durationSeconds?: number;
            kind: 'local' | 'external' | 'approvedEmbed'; captionsUri?: string };
  guide?: { format: 'markdown'; content?: string; resourceUri?: string };
  execution?: { enabled: boolean; topology?: Topology;
                usageEnabled?: boolean; simulatorEnabled?: boolean };
}
```

`kind` defaults to lesson for legacy records. Simulator capability requires `kind === 'capstone'` AND execution enabled AND explicit simulator capability (or migration default on known capstones, documented). Do not infer capstone from title. Guide content can be inline or resource-based (exactly one); sanitize and resolve through existing content loader. Content state: loading, ready, absent, failed. A configured source that fails to load is not absent: show a useful error/retry in its section. Unknown lesson or unavailable workspace shows neutral welcome/selection state. Guard asynchronous content loads with selection revision to prevent stale content replacing a new selection.

### 3.4 Video (LG-004) and Guide (LG-005)

- Video: collapsed by default; title, optional duration, responsive 16:9 preview/player where supported. No autoplay. For unsupported embedding, external/private URLs or unsupported codec, provide **Open video** through validated host action; show clear fallback. Only allow configured local assets/approved HTTPS sources; no arbitrary iframe or HTML from lesson content. Pause/release player on collapse, lesson change or automatic run switch. Preserve playback position in session when supported; do not promise external player state. Captions/transcript if supplied.
- Guide: render existing Markdown securely; headings, bullets, numbered steps, code blocks with copy, links, tables, images and instructional callouts where supported. Long code wraps or offers Copy; tables convert to stacked rows at narrow width instead of requiring horizontal scroll. Support relative assets within authorized roots. Content may include Objective, Prerequisites, Implementation, Observe/Think, Expected outcome and optional checkpoints; render supplied content rather than forcing invented fields. No arbitrary executable HTML, JavaScript, command links or AI-generated instructions by default.

### 3.5 Section and run state matrix (LG-006)

| Event | Required UI behaviour |
|---|---|
| No selected lesson | Show neutral prompt; no stale trace/content |
| Select different lesson | Reset expanded sections to Guide if available; else Video; else Execution Flow if configured; retain previous lesson runs in store |
| Reselect same lesson | Preserve manual expansion, tab and cursor |
| Manual toggle | Sections independent; more than one may be open; maintain accessible state |
| Existing Run accepted for selected lesson, instrumented | Collapse Guide/Video, expand Execution Flow, select Flow tab, initialize new run and Follow live; do this once per run |
| Run accepted for non-instrumented lesson | Keep Guide as-is; use existing output/error UI; don't show invented workflow |
| Run running | Append events without repeatedly resetting user's tab/scroll/expanded state |
| User switches lesson during run | No forced navigation back; continue collection under original run identity |
| Run completes/fails/cancels | Keep last flow, summary, errors and usage; do not automatically reopen Guide or change tab |
| New run | Preserve previous run in bounded local history; select new run, reset replay/selection |
| No events yet | Ready/Waiting for trace; distinguish pending from unsupported |
| Enabled but no trace captured | Explicit no-trace or incomplete-trace status and runner diagnostics, not a fabricated graph |
| Panel hidden or recreated | Restore selection, UI preferences and current authoritative trace snapshot |

Use a small run selector in Execution Flow (latest first, status and timestamp, unique short run label). A per-lesson run ordinal is display-only, not identity. Initial proposal: last 10 completed runs per lesson, plus all active runs; bounded local storage (see §10). A new run is not a replay. Existing runner owns concurrency policy; if multiple runs are supported, isolate them by run ID. Otherwise use the existing disabled/reject/stop policy rather than silently overwriting a running trace.

## 4. Runtime architecture and data contracts

### 4.1 Ownership and data flow (TR-001)

```text
Existing lesson selection / Run service / Runner
                 │       (run lifecycle)
Student app / SDK / provider adapters / existing trace source
                 │       (actual structured events)
         Trace adapter + validation + redaction
                 │
         Extension-host TraceStore (canonical)
                 │
   snapshot + incremental batches / message bridge
                 │
       Single Lab Guide WebviewView
        ├─ Flow (map + replay + inspector)
        ├─ Summary (Grouped | Chronological)
        └─ Usage (only if applicable; capstone simulator inside)
```

The canonical store is independent of DOM, webview visibility and UI filters. Do not construct separate histories for each view. Prefer extending existing trace transport (e.g. dedicated JSONL if found); never parse arbitrary stdout as trustworthy telemetry. If introducing a transport, use run-scoped event channel/file and schema validation, separate from user output. Preserve runner stdout/stderr and terminal behaviour. Propagate run ID at start; use correlation IDs/context for async calls (e.g. Python contextvars or existing SDK context). Child process exit and cancellation must be captured even before a trace event arrives. No claim of automatic instrumentation for unwrapped user code.

### 4.2 Versioned normalized event model (TR-002)

The following TypeScript is a proposed canonical contract. Adapt the existing schema via a compatibility layer if it already satisfies semantics. Use runtime validation at every untrusted boundary. Null means unavailable; zero means reported zero. Times are UTC epoch milliseconds; durations monotonic in the originating process where available. IDs are opaque strings, not labels.

```ts
type ComponentKind = 'user' | 'agent' | 'orchestrator' | 'llm' | 'tool' |
  'api' | 'retriever' | 'vector_db' | 'database' | 'memory' | 'mcp_client' |
  'mcp_server' | 'dataset' | 'preprocess' | 'model' | 'evaluator' |
  'human' | 'other';
type RunStatus = 'starting' | 'running' | 'succeeded' | 'failed' |
  'cancelled' | 'timed_out' | 'interrupted';
type AttemptStatus = 'running' | 'succeeded' | 'failed' | 'cancelled' |
  'timed_out' | 'interrupted';
interface Component { id: string; kind: ComponentKind; label: string;
  groupId?: string; description?: string; modelHint?: string; }
interface Channel { id: string; sourceId: string; targetId: string;
  kind: 'request' | 'return' | 'handoff' | 'signal'; label?: string; }
interface Topology { components: Component[]; channels: Channel[];
  groups?: { id: string; label: string; parentId?: string }[]; }
interface RunInfo { runId: string; lessonKey: string; startedAt: number;
  endedAt?: number; status: RunStatus; traceQuality: 'full' | 'partial' | 'none';
  topology?: Topology; schemaVersion: 1; }
interface EventBase { schemaVersion: 1; eventId: string; runId: string;
  // producerSequence orders events from the same producer, not all producers
  producerId: string; producerSequence: number; timestampMs: number;
  invocationId?: string; attemptId?: string; parentInvocationId?: string;
  branchId?: string; causalEventIds?: string[]; }
interface SourceRef { workspaceRelativePath: string; line?: number; column?: number; }
interface ErrorInfo { category: string; type?: string; message: string;
  code?: string; httpStatus?: number; stack?: string; source?: SourceRef;
  causeId?: string; retryable?: boolean; origin: 'runtime' | 'runner' | 'provider'; }
interface Usage {
  provider: string; model: string; requestId?: string;
  inputTokens: number | null; outputTokens: number | null;
  reasoningTokens: number | null; cachedReadTokens: number | null;
  cacheWriteTokens: number | null; totalTokens: number | null;
  // input/output totals include their subsets after provider normalization
  billingBuckets?: { kind: string; tokens: number }[];
  source: 'provider_reported' | 'estimated' | 'unavailable';
  completeness: 'final' | 'partial';
  pricingTier?: string; modality?: string; durationMs?: number;
}
interface SafePreview { text: string; truncated: boolean; redacted: boolean; }
type TraceEvent = EventBase & (
  | { type: 'run.started'; lessonKey: string }
  | { type: 'component.discovered'; component: Component }
  | { type: 'channel.discovered'; channel: Channel }
  | { type: 'invocation.started'; invocationId: string; attemptId: string;
      sourceId: string; targetId: string; channelId: string; operation: string;
      attemptNumber: number; input?: SafePreview }
  | { type: 'interaction'; sourceId: string; targetId: string; channelId: string;
      kind: Channel['kind']; label: string; payload?: SafePreview;
      outcome?: 'ok' | 'error' }
  | { type: 'usage.updated'; invocationId: string; attemptId: string;
      usage: Usage; revision: number }
  | { type: 'invocation.ended'; invocationId: string; attemptId: string;
      status: Exclude<AttemptStatus, 'running'>; durationMs?: number;
      output?: SafePreview; error?: ErrorInfo }
  | { type: 'branch.started' | 'branch.ended'; branchId: string;
      parentInvocationId?: string; status?: AttemptStatus }
  | { type: 'run.ended'; status: Exclude<RunStatus, 'starting' | 'running'>;
      error?: ErrorInfo }
);
interface StoredEvent { event: TraceEvent; ingestSequence: number; receivedAtMs: number; }
```

Contract rules:

- Stable component identity is logical component ID; a shared LLM can be one node with multiple provider/model labels in invocation details. Distinct configured model endpoints may use distinct IDs. Do not group unrelated components merely because they share labels.
- Invocation ID identifies logical call; each retry gets unique attempt ID and increasing attemptNumber. Allocate per-target display call ordinal on first invocation.started, increment once per logical call, not on response, usage update or retry. Preserve global ordinal and optional per-parent ordinal; label clearly (e.g., LLM call #4, Inventory Agent call #2). A retry of #4 displays `Call #4 · Attempt 2`.
- `invocation.started` represents its outbound request; do not also emit a duplicate request interaction for the same semantic event. `interaction` carries actual return/handoff/signal or other separately observed communications. `invocation.ended` changes attempt status, not a second return. Return edge is only visited if a real return/error interaction is observed. The adapter can translate span completion to return only where semantics explicitly guarantee a return; disclose inferred lifecycle facts separately. Run lifecycle must not create a fictitious User→Agent request.
- Parallel calls can share an edge; track active attempts set, not one global active call. Causal parent/links describe nesting and handoffs; a chronological list uses stable host ingest order, with source timestamps and producer sequence shown as available. Do not assert a total causal ordering from wall-clock timestamps across producers. Flag out-of-order/late events; do not renumber committed replay cursor positions. If a source supplies trustworthy single producer order, preserve it within normalizer/bounded reorder window and disclose gaps.
- Deduplicate by (runId,eventId), usage by attemptId+revision (replace cumulative values, not sum streaming snapshots). Idempotent reducer; invalid transition must not corrupt trace. Terminal late usage may update a run; lifecycle terminal state cannot silently revert. Missing start/end/parent, invalid refs, unknown schema versions, producer gaps, truncated payloads and transport errors mark trace partial with a visible warning. Bounded orphan buffer (suggested 100 records or 5 seconds), then render incomplete facts explicitly rather than fabricate relationships. Guard against cycles in invocation/group trees.
- Run status derives from actual runner/run lifecycle, not whether any individual attempt failed. Recovered errors do not make a successful run failed. If process exits abnormally without a matching trace terminal event, synthesize a runner-origin lifecycle failure/interruption with unknown component location; do not pretend a specific tool failed. Finalize orphan running attempts as interrupted only when run terminal status warrants it, marking derived status.

### 4.3 Adapters and collection (TR-003)

Expose minimal adapter methods equivalent to `startRun`, `emit`, `finishRun` and query/subscription. Instrument existing runner entrypoint, LLM wrapper, tool/API wrappers, retriever, agent dispatch and relevant ML pipeline stages in that order. Capture provider metadata on response or final streaming usage; catch/report exceptions then preserve original exception/cancellation behavior. No extra LLM calls for telemetry. Do not expose hidden reasoning text; counts only if reported. Use monotonic elapsed time if provider or runtime supplies it. Existing LLM gateway not required; use provider-specific adapters behind a neutral contract. For subprocesses, scope temporary files securely to run; close handlers, flush bounded tail at process exit, avoid stale file reuse. Missing permission, disk full or invalid event must degrade observability without crashing the student program whenever feasible.

### 4.4 Webview bridge (TR-004)

Use `acquireVsCodeApi()` once, keep private, and version envelopes. Host owns data and privileged actions. Proposed messages (merge with existing protocol):

| Direction / type | Required payload / rule |
|---|---|
| UI → ready / resync | protocolVersion, last revision if known; host responds snapshot |
| Host → snapshot | selectionRevision, lesson, run list, selected run snapshot, revision |
| Host → trace.batch | selectionRevision, runId, baseRevision, revision, validated events/patches |
| UI → selectRun | lessonKey, runId; host validates association |
| UI → inspect | runId, invocationId or eventId; requestId; host returns sanitized bounded details |
| UI → openSource | runId, attemptId/error ID; host resolves stored trusted source reference |
| UI → openVideo / openLink | lessonKey, content resource ID or validated link; host checks policy |
| UI → runLesson / cancelRun | selectionRevision/runId; delegate existing runner service |
| Host → actionResult | requestId, status and sanitized user-facing error |

Use monotonically increasing per-run revision and selection revision. Apply a batch only if `baseRevision` matches; otherwise resync. Drop messages for stale selection, but keep host trace data. UI state (expanded sections, selected tab/run, replay position) may use `getState/setState` and host preferences; no secrets or full traces in Webview state. Large trace snapshots should contain compact metadata and paged events, with on-demand sanitized previews. Do not trust Webview-supplied file paths, commands, shell args or costs.

## 5. Execution Flow — UI and visualization requirements

### 5.1 Navigation and run header (EF-001)

Within the collapsible Execution Flow section, expose tabs **Flow | Summary | Usage**. Usage is shown only for lessons configured for model usage or actual model usage observed (unless explicitly disabled). Do not show an empty Usage tab for traditional ML-only labs. While running default to Flow, not Usage. The run header contains run selector, overall state, elapsed duration, number of interactions and optionally model/tool counts where known. Summary is available while running with an explicit partial/live indication. Simulator is an expandable detail in Usage, only on capstones; no fourth main section/tab needed.

```text
▾ Execution Flow                         Running
Run #004  ▾                    1.24s · 6 steps
[ Flow ]          [ Summary ]          [ Usage ]
...
```

### 5.2 Component communication map (EF-002)

Implement approved **Communication Channels** design using HTML nodes laid out by CSS grid/stack and lightweight inline SVG overlay for connections. The SVG draws actual measured node anchors, not fixed viewport coordinates. Recalculate on layout changes with ResizeObserver, coalesced via requestAnimationFrame; detach observer when not needed. Keep node focus/selection on rerender. SVG is not a graph editor; no drag handles, mini-map, graph canvas or new dependency. Make node controls keyboard-accessible HTML buttons. Screen-reader alternative is the chronological summary with names/directions.

Reference arrangement for a simple tool-calling agent:

```text
                   ┌───────────┐
                   │   User    │
                   └───────────┘
                    │ ↓      ↑ ┆
                    │        ┆
                ┌─────────────────┐
                │      Agent      │
                │  Orchestrator   │
                └─────────────────┘
               │ ↓ ↑ ┆     │ ↓ ↑ ┆
               │   ┆       │   ┆
           ┌───────────┐  ┌───────────┐
           │    LLM    │  │ Sales API │
           │  Call #2  │  │  1 call   │
           └───────────┘  └───────────┘

Active — blue | Visited — green | Pending — grey
CURRENT INTERACTION       LLM · Call #2
Agent → LLM
Generate an answer using sales data
[previous]       ━━━━━●━━━━       [next]
```

The solid and dashed arrows are separate channels for outgoing request and incoming return. All LLM/tool calls in this example go through the orchestrator; never draw LLM→Sales API unless the trace explicitly contains that interaction. Node title, optional subtitle, kind icon, active state, number of calls started, failure count if relevant. Component colors: neutral user, purple agent, blue model, amber tool/API, semantic theme error for failure. Use muted colors on inactive nodes, not bright rainbow fills. Component identity styling is separate from execution-state styling. Status always has text/icon in addition to color.

| Channel state | Color (dark-theme example) | Meaning and rule |
|---|---|---|
| Pending | grey #555555 | Declared/discovered channel, no recorded interaction by current cursor |
| Visited | green #55B58B | Recorded past successful communication; stays green when focus moves |
| Active | blue #60A5FA | Current replay step, or one/more in-flight runtime interactions during live mode |
| Failed | red #EF6868 | Captured failed attempt/interaction associated with this channel |
| Recovered | green + error count/icon | Successful later attempt, historical failure retained |
| Cancelled/interrupted | muted + stop/warning icon | Attempt cancelled or observation incomplete; not a success/failure guess |

Derive channel state from cursor prefix plus in-flight attempt set. Active has precedence over ordinary visited; active failed interaction shows red with focus indicator. A currently active retry may use blue with historical error badge. After all interactions complete, no blue if live/finished mode; failed unrecovered channel stays red, recovered path green with failure marker. Distinguish previously successful request delivery from successful completion of the invoked operation. A failure to invoke Sales API can mark the request channel red, but if the API actually returned an error, the return channel must be shown as traversed with error; never erase the request or assume no return. For an ambiguous component failure with no observed return, leave return pending. Keep legend visible/accessible.

Use directional arrowheads at endpoints, solid request lines, dashed return lines, optional subtle CSS/SVG travelling pulse only for active paths; disable pulse on reduced-motion/hidden view. Do not fake duration by delaying real events. Fast runs may finish before a human can see each live state; replay is the learning mechanism. Show actual current interaction text; with parallel active calls show `N active interactions` and compact selectable list, not one misleading active arrow. Component captions must not claim a response was delivered when only a start was observed.

### 5.3 Topology and scaling (EF-003)

- Prefer optional lesson-declared topology as anticipated structure only; pending edges are expectations, not facts. Observed events drive visited state. With no topology, show discovered components only and explain that undiscovered components are not necessarily absent from application. Do not fabricate planned branches.
- Use stable IDs and deterministic ordering. First layout roots/user top, orchestrator/primary stages next, connected agents/tools/models below. For pipeline labs, vertical stack with adjacent stages and paired arrows. Avoid layout jitter; allocate known node slots and add newly discovered nodes without reshuffling existing siblings where possible. Re-layout only on topology change, width change or group expansion, never on token updates.
- Suggested strategy: simple layout for up to 6 visible nodes; at 240–319px stack nodes vertically or use two only if readable; at >=320px two columns with sufficient minimum width; never fit by shrinking text. Use safe routing lanes for arrows between groups; separate opposite directions by ~8–16 px where space permits. Label current interaction outside SVG rather than cram long captions into connectors.
- For large or cyclic graphs, group by declared group/agent ownership (not inferred from name). Show user, supervisor and collapsed branches at overview; a shared LLM stays one logical component, even if linked in several groups. Expand one group at a time, with breadcrumb `Overview / Sales Agent`, other branches collapsed, boundary references for incoming/outgoing links and shared dependencies. Group edge status aggregates active/failed/visited counts and must not imply a direct call absent from trace. Group collapse cannot hide a failure: display error counts and click-to-reveal. Unknown group → Other components, not an invented hierarchy. If layout would be unreadable, provide a clear compact list of connections plus drill-down rather than horizontal scroll or hairline text. Keep Flow usable even if declared topology is invalid.
- Validate topology IDs, duplicate edges, groups and cycles; cycles in communication are valid, cycles in group hierarchy are not. Do not require DAG; loops and self-calls supported with compact loop indicator plus count, no additional nodes. Long labels wrap; full names accessible. For more than ~10 nodes in one expanded group, default to compact grouped connection listing or paging within view; preserve access to all retained interactions. These thresholds are initial design defaults, tune against actual screen and fixture tests.

### 5.4 Invocation counters, selection and details (EF-004)

For every target component track logical calls started, running, succeeded, failed, cancelled, total attempts. One global per-component ordinal allocated at start, not completion. A shared LLM called by two agents has global call #1, #2 etc.; inspector also shows caller and local sequence if available. Current card label `Call #2` or `Call #2 · Attempt 2`; do not show `2 of 5` during live execution because final count unknown. In replay, use counts as of cursor, not future counts. At final completion show total calls and optional errors. Parallel active invocations use `2 active` and expose individual call IDs. Clicking node opens inline inspector beneath map/current card, not an overlay that obscures flow. Invocation list collapsible; selected item opens safe details; link to request/return replay step. Inspect source/target, operation, timestamps/duration, status, parent/branch, attempt, sanitized request/output, error, model/usage when applicable. Show `Not captured` when absent. Copy safe text optional; no raw secrets or full hidden model reasoning.

### 5.5 Replay and live following (EF-005)

Replay unit = visible interaction, with associated invocation lifecycle/usage/error state projected at that event boundary. Non-interaction lifecycle errors must remain navigable as explicitly labelled diagnostic steps (not pretend messages). Assign replay positions using committed store order; stable event IDs are anchors. State before first interaction, each interaction, and terminal state must be representable (e.g. cursor = -1, 0..N-1, final). Do not advance cursor from streaming usage updates alone. View shows human step index/count, active request sender→receiver, current action and call ordinal/attempt. Use accessible Prev/Next, scrubber, Restart, Follow live and Play/Pause after completion. Disable invalid controls; pause playback on hide, run/lesson change, manual scrub, reduced-motion policy or end. Suggested play interval 700–1200ms per interaction adjustable, not original wall-clock speed; label replay, never rerun code. Follow live on new run; manual scrub or selection pins replay cursor and shows `Return to live` when newer events arrive. Switching Summary and Flow keeps run and cursor; selecting chronological row or grouped request/return moves to corresponding step and reveals relevant group. Replay must rebuild exact visited paths, counts and errors from prefix; later usage/error updates not shown as if already known at earlier step unless clearly labelled final invocation details.

## 6. Execution Summary (EF-006)

Two subviews only: **Grouped** default; **Chronological** alternative. Both consume normalized events, do not regenerate them. Show run status, duration and count. For incomplete runs indicate partial. Support vertical scrolling only, stable selection, status symbols, accessible row controls. Keep invocation names readable and wrap long names. Display error/retry indicators and link to Flow/inspector. No conventional sequence diagram required in this milestone; future wide WebApp may implement it.

### 6.1 Grouped view

- Build tree by parentInvocationId/branchId, not temporal proximity. Root user request/run then supervisor, delegated agents, nested calls. One row per logical invocation, expandable into attempts and observed request/return details. Do not hide tool calls or recovered errors. Group parallel branches only when explicitly indicated or overlapping intervals with known causal context; otherwise mark concurrency unknown. Include unmatched events under `Unassociated interactions` or `Run diagnostics`.
- Each group header: agent/component, status, count of calls and interactions (define direct versus subtree consistently), duration if available, first/last interaction index. At high depth cap visual indentation (e.g. 3 levels, 8px per level), use breadcrumb/expand to avoid width collapse. Root groups expanded, deep groups collapsed by default. Preserve expanded state on new events unless user selects a different run. Request/return event rows retain original IDs and order labels; group order is not global chronological order.

```text
Summary                      [Grouped | Chronological]
User request: Analyse sales and inventory             ✓
▾ Supervisor Agent                                    ✓
  Parallel branches (2)
  ▾ Sales Agent            3 child calls · 8 interactions
    ▸ LLM #1               Select sales tool    04 → 06
    ▸ Sales API #1         Fetch sales          07 → 10
    ▸ LLM #3               Analyse sales        11 → 14
    Return report                              Step 15
  ▸ Inventory Agent       3 child calls · 8 interactions
  Both branches complete
Final response: Restocking recommendations     Step 18
```

### 6.2 Chronological view

Each row: global interaction number, source label → destination label, direction/status, human-readable action, ordinal/attempt, optional latency or timestamp; expandable sanitized detail. No seven-column lifelines. Request solid / return dashed indicator and direction always explicit. At narrow width stack sender and receiver or wrap label, no truncation of identity. Use committed observed ordering, mark overlapping branches and ambiguous ordering. Filter by component, branch, error or model call when useful; filters do not change global numbering. Jump to map preserves selected event. Use bounded paging (default 100 rows, explicit Load more) or existing virtualization; no unbounded DOM of thousands of events. Provide `N of M interactions` and trace truncation notice if applicable.

## 7. Error handling and educational diagnostics (EF-007)

Show errors from runner and runtime, including failure before any interaction. Errors remain available in map, grouped summary, chronological summary and inspector. Never invent source location or diagnosis. Error card below map/current interaction shows failing component or `Before execution` / `Unknown component`, call ordinal/attempt, category, sanitized original message, explanation and suggested checks if supported by evidence, source navigation and expandable original details. Show partial trace after failure, cancellation or timeout. Error UI must render safely even if payload contains malicious HTML or terminal escapes.

| Scenario | Required behavior |
|---|---|
| Python syntax/import error before start | Run failed, no fake graph; error and source if captured |
| LLM provider 401/403 | Highlight relevant model/attempt; authentication/permission hint qualified by status |
| API/tool HTTP error | Highlight actual failed invocation; if error response observed, show returned error edge |
| HTTP 429 | Rate-limit/quota possibility; capture retry-after if safe; do not assert root cause |
| HTTP 5xx / network timeout | Captured remote/server/transport failure; distinguish timeout from cancellation |
| Validation/schema/parsing error | Show exact stage and sanitized validation details |
| Error in nested agent | Highlight leaf origin, ancestor affected state separately; retain causal reference |
| Parallel branch failure | Other branches remain active/completed; overall status follows runner |
| Retry succeeds | Keep failed attempt and original error; mark recovered logical invocation and run success if reported |
| Retry exhausted | Mark failed invocation, attempts and run status; no invented success |
| Loop bound exceeded | Show repeated calls and actual configured limit error; do not diagnose infinite loop solely from count |
| Unexpected process exit | Runner-origin error, exit code, safe stderr tail; location unknown unless captured |
| User cancellation | Cancelled not failed; preserve completed/partial path |
| Missing trace/adapter failure | Explicit partial/no trace warning; show runner result separately |

Use deterministic error mappings for common types/statuses, never call an LLM automatically to interpret errors. Example: `HTTP 401 Unauthorized — the remote endpoint rejected authentication. Check credentials/authorization configuration.` This is a suggestion, not proof which key is wrong. Unknown error → show captured message plus `Inspect the exception and source location`. If multiple errors, primary card selects most relevant current/terminal error; show count and list with cause links rather than replacing old errors. Source navigation resolves workspace-relative path through host, checks active workspace trust, normalized URI inside authorized root (including symlink/realpath check where supported), validates 1-based line/column and opens editor via VS Code API. If source unavailable, disable action with explanation. Do not expose machine-specific full paths unnecessarily.

## 8. LLM usage and cost estimation (US-001–005)

### 8.1 Capture and normalization

Capture per actual LLM attempt: provider, exact returned model ID (requested model separately when available), request ID, input tokens, output tokens, reasoning/thinking tokens, cached input/read and cache-write tokens when exposed, total, latency, usage provenance, completeness and pricing tier. Preserve provider-specific billing bucket semantics. Capture failed/retried attempts if provider supplied usage; cancelled/failed does not imply zero charge. No hidden reasoning content capture, estimation of chain-of-thought length or inference from visible output. Provider may not expose reasoning count; show `Not reported`, not 0. Reasoning tokens are generally a subset of output when provider says so; don't add twice. Cached input is generally subset after normalization; some providers report separate buckets that require summing to normalized input. Example OpenAI input includes cached tokens and output includes reasoning; Anthropic cache read and creation can be separately reported from ordinary input. Respect current official adapter documentation, API mode and streaming semantics. Unknown modalities/tier/buckets produce unavailable or explicitly partial cost rather than guess.

Streaming usage updates are cumulative revisions per attempt unless adapter documents delta and converts to cumulative. Deduplicate on attempt/revision; don't add partial and final values. Validate finite non-negative integer token counts; if subset > total, inconsistent totals or provider reports special modality, flag data quality and do not silently clamp or calculate an unsupported charge. Do not derive reasoning by output minus visible text. Record measured/estimated/unavailable and final/partial separately; final provider reported values replace preliminary estimate. `totalTokens` may be derived from known compatible normalized input+output; mark derived; if provider total differs, surface discrepancy, don't silently override. Aggregates sum known disjoint counts only and expose coverage (`3/4 attempts reported usage`). No missing data as zero. Run wall duration differs from sum of parallel call durations.

### 8.2 Display

Normal lessons: usage is secondary, not forced open. LLM inspector shows individual attempt details: model, input/output, reasoning subset, cache subset, total, latency and estimate. In Usage tab show run totals, model/agent breakdown, coverage, LLM logical call and attempt counts, estimated cost with currency and source. Small dollar values use 4–6 decimal places or `<$0.000001` for non-zero smaller values, not `$0.00`; use `$0` only for known zero. Include readable token grouping, tooltip/description for subset. No unnecessary dashboard. Token bar optional only when all required non-overlapping categories known; label reasoning inside output. For mixed models calculate per attempt then aggregate, not aggregate token count times one arbitrary price.

### 8.3 Pricing registry and formulas

Keep local versioned JSON registry, bundled with extension; no runtime pricing API dependency. Record `provider`, exact `modelId`, `tier`, `modality`, currency (USD), `asOf`, `sourceUrl`, `registryVersion`, threshold/rules, disjoint `usdPerMillion` buckets. Registry entries must be verified against official provider pricing before release and tests use independent fixture rates. Exact model/tier/modality matching only unless explicit alias mapping verified. If pricing of actual provider unavailable, allow student to choose a clearly labelled **reference model estimate** for compatible token categories; never imply actual model bill. For reference comparison with unknown cache/billing treatment, use explicitly declared no-cache text-only assumption if selected; no silent substitution. Unknown required count or applicable rate -> cost unavailable/partial. Capture immutable rate snapshot or registry version with each run estimate; avoid history changing silently when pricing registry changes. Provide reprice only as separate comparison. Use integer token counts and sufficient precision (decimal or integer micro/nanodollar arithmetic with safe bounds); round only for display, not per-attempt totals.

For simple text pricing with disjoint buckets:

```text
uncachedInput = inputTotal - cachedRead - cacheWrite (if separate billed subsets)
inputCost = (uncachedInput × inputRate + cachedRead × readRate
             + cacheWrite × writeRate) / 1,000,000
outputCost = outputTotal × outputRate / 1,000,000
estimatedCost = inputCost + outputCost
```

Apply only when adapter/registry establish these subset rules. For separate write TTLs or special rates use distinct billing buckets; apply correct tier/long-context pricing to whole call if provider requires it. Do not apply formula to incompatible image/audio/tool charges; show excluded categories explicitly. If cache count unknown and input could be discounted, label uncached assumption or unavailable. Reasoning included in output not an additional term. Actual invoice may differ due to discounts, service tiers, regional terms, tools, subscriptions, and other charges. Label `Estimated LLM cost (USD)`, not billing amount. A free local model may have no provider token charge, not zero infrastructure cost.

Fixture only: input 1,200, output 300, reasoning 180 (subset), cached read 200, cache write 0, input $2/M, read $0.20/M, output $10/M. Expected total 1,500; cost $0.00504. These rates are synthetic test values, not a live quote. Show $0.005040 or $0.00504. A missing rate yields unavailable; two attempts of this cost sum $0.01008, not $0.01 before aggregation.

## 9. Enterprise Simulator — capstone only (CP-001–004)

### 9.1 Purpose and entry

Teach architectural economics after students build a complete application. Do not expose simulator or optimization report controls in regular labs; validate capstone capability on host as well as UI. Keep usage capture in all instrumented LLM labs. Simulator must distinguish **Observed lab usage** (measured provider counts from selected run), **Production assumptions** (editable estimates) and **Projected cost** (calculated scenario). Never multiply a tiny lab run by an unexplained factor. No real provider requests, load tests, billing or deployment from the simulator.

### 9.2 Inputs and modes

Default mode `From selected run`: if complete enough, create editable rows per actual model/agent role with observed average tokens and expected attempts per user request. A run is not necessarily one user request: require explicit observed request count (default 1 only if trace confirms one request; else ask for count or use custom). Keep observed values immutable; label copied assumptions. Alternative `Custom workload` supports no trace / incomplete metrics; clearly synthetic. If rates or tokens missing, require user-supplied values or show partial results. Support common one-model simple mode and expandable per-model rows for multi-agent workloads. Do not average incompatible model prices. Suggested input fields with initial teaching defaults (not industry benchmarks):

| Field | Example default / constraint |
|---|---|
| Daily active users | 1,000; integer 0–1,000,000,000 |
| Requests per user per day | 5; nonnegative, allow fractional average |
| Days per month | 30; integer 1–31 |
| Model/role | Verified actual or selected reference rate entry |
| Logical calls per request per row | Observed or 6 for custom; nonnegative average |
| Extra attempts/retries per logical call | 0; nonnegative average; avoid adding if baseline already attempts |
| Average input tokens per attempt | Observed or 4,000 for custom; nonnegative |
| Average output tokens per attempt | Observed or 1,000 for custom; nonnegative; includes reasoning where applicable |
| Cached read/write share of input | Explicit 0% assumption by default; each 0–100%, sum ≤100%; pricing-dependent |
| Optional other monthly costs | Fixed infrastructure, vector DB, external API, etc. entered manually, default excluded |

Use number inputs (sliders optional for common ranges; no slider-only limits). Validate finite values and sensible max/safe arithmetic, show inline errors, no NaN or Infinity. Nonnegative averages may be fractional; projected volumes may be expected values, label accordingly. If pricing has thresholds, compute each representative attempt at selected rate and disclose average-based approximation; no claim actual distribution/discounts. Optional presets Small/Department/Enterprise set editable assumptions and explicitly label illustrative, not benchmarks. Reset scenario does not alter measured usage.

### 9.3 Calculation and result

```text
monthlyRequests = dailyUsers × requestsPerUserDay × daysPerMonth
attemptsPerRequest_i = logicalCalls_i × (1 + extraAttemptsPerLogicalCall_i)
monthlyAttempts_i = monthlyRequests × attemptsPerRequest_i
costPerAttempt_i = pricingFunction(tokens_i, cache_i, model_i, tier_i)
llmMonthly = Σ(monthlyAttempts_i × costPerAttempt_i)
llmPerRequest = Σ(attemptsPerRequest_i × costPerAttempt_i)
llmDaily = llmMonthly / daysPerMonth
llmAnnual = llmMonthly × 12  // assumes same 12 months
estimatedTotalMonthly = llmMonthly + explicitly entered other monthly costs
```

If baseline uses observed attempts directly, set attempts-per-request directly, do not apply a second retry multiplier unless user chooses additional future attempts. Show projected user requests, model calls/attempts, token totals, cost per attempt/model/role, request/day/month/year, optional other costs separate, assumptions/rate source/version/date and coverage. If workload is zero, monthly cost known zero for variable charges but per-request cost remains computed from unit assumptions; avoid divide by zero. Unknown price for a non-zero row means total unavailable or subtotal labelled partial, not $0. Use currency USD; no FX conversion needed. Explain prompt growth, RAG context, model routing, loops, retries, caching and quality trade-offs using static educational hints. No claim smaller model achieves same quality without evaluation.

Worked synthetic fixture: 1,000 users × 5 requests/day × 30 days = 150,000 requests; 6 model calls/request, no retries = 900,000 attempts. 4,000 input × $2/M + 1,000 output × $10/M = $0.018/attempt. Monthly $16,200; daily $540; annual $194,400; cost/request $0.108. Assumes no caching, excludes infrastructure and taxes; rates illustrative, not current model price. Test mixed models, cache discounts, retry increase, missing rates, zero volume, threshold model and bounds.

### 9.4 Optimization comparison and capstone report

Provide two editable scenarios (Baseline and Optimized) with same workload by default. Allow changing model routing, prompt lengths, output, attempts or cache shares. Show absolute/percentage projected monthly savings, usage and key assumption differences; no percentage when baseline cost zero or unknown. Optional selected real run A/B comparison should show actual coverage, token/latency/estimated cost, not imply quality equivalence. Clearly flag if scenarios use different workload/pricing version. Provide Copy/Export Markdown report via host or existing export mechanism: project/run IDs, measured usage coverage, scenario inputs, rates/date/source, outputs, excluded costs, optimization hypothesis and student-entered quality/evaluation notes. No automatic grading or AI-generated quality score. This is capstone reflection evidence; instructor workflow belongs to future CMS/backend. If no comparable runs, simulation still works in Custom mode.

## 10. Persistence, security, accessibility and performance

| ID | Requirement / proposed default |
|---|---|
| NFR-01 | Host-owned trace store, lesson/workspace identity scoped, last 10 completed per lesson plus active; optional global cap e.g. 50 runs / 50 MiB across local workspace; evict oldest completed, never live runs. Reuse existing persistence policy if more restrictive. |
| NFR-02 | Bounded memory: default 10,000 retained events/run and 4 KiB sanitized preview per field, bounded stack 16 KiB; after limit preserve compact counters/errors/final state when possible, mark truncated history and disabled unavailable replay ranges. No silent loss; use explicit omitted-event count where known. |
| NFR-03 | Batch UI updates every ~50–100 ms or 100 events; terminal/error state promptly dispatched. Target first visible update <250 ms for local moderate load; benchmark rather than claim guaranteed. No DOM rebuild per streaming token. |
| NFR-04 | Test 10,000 events, 20 components, 3 parallel branches and 100 repeated calls; bounded DOM/paging, no crash, no horizontal scrolling. Stress test 100,000 input events and graceful retention behavior. Document observed hardware and timings. |
| NFR-05 | Respect workspace trust and existing runner security. No new arbitrary code execution, shell command or unrestricted command URI from Webview. Source navigation allowlisted and validated. |
| NFR-06 | Strict CSP using nonce scripts, default-src none, narrow local resource roots and allowed image/media/frame origins only if needed. No eval, remote JS/CDN or unsafe inline untrusted HTML. Use asWebviewUri for local assets. Sanitize Markdown and render trace data as text. |
| NFR-07 | Redact before storage and host→UI transmission: authorization headers, API keys, access/refresh tokens, passwords, cookies, environment secrets and known provider credentials. Default to bounded sanitized previews, not full bodies. Remove terminal escapes/control chars. Allow content capture opt-out (metadata only). Never capture hidden reasoning text or entire environment. |
| NFR-08 | Local-only trace storage for this milestone; no upload to backend, analytics or LLM. Prefer existing extension storage URI outside student source repo; avoid accidental git inclusion. Clear local trace history command with confirmation; delete associated files and UI state. Do not promise perfect secret detection; document limitations. |
| NFR-09 | Keyboard access to accordion, tabs, graph nodes, replay, errors and simulator; visible focus, no keyboard trap; high contrast and reduced motion; status readable without color; screen-reader summary alternative. |
| NFR-10 | One right-side Webview instance, release heavy resources on hide, one listener registration per lifecycle. No additional graph/UI dependencies; baseline vs after bundle size/memory measured and reported. |
| NFR-11 | Runtime trace contracts serializable and independent of VS Code. No imports of vscode/DOM in pure normalizer, reducer, cost engine or replay projection. Future remote transport behind interface; no actual network services now. |
| NFR-12 | Preserve current runner output, cancellation, navigation, progress and evaluation. Unsupported events/legacy lessons degrade gracefully; no unrelated M0–M4 regressions. |

Persistence policy details: prefer in-session memory and existing safe run storage; if persistence enabled, use atomic writes/append-only versioned records, recover corrupted tails, isolate workspaces, retain schema version, never write unsanitized raw provider payloads. Persist minimal UI preferences separately. On host reload restore completed traces if available; active runs without recoverable runner state become interrupted, not succeeded. Deletion affects extension-owned sanitized trace history only; do not erase student files or pre-existing logs. On workspace close/extension deactivation dispose listeners, stop replay and flush bounded pending writes. Do not terminate runner unexpectedly if existing lifecycle handles it differently.

## 11. Supported scenario matrix and fixture catalogue

Use deterministic synthetic fixtures for UI/unit tests plus real small instrumented labs for integration. All fixture mode screens must say `Sample trace` and never mix with real history. Explicitly distinguish MVP-supported instrumentation from future adapter coverage. The UI must handle the following normalized traces even when the repo lacks a corresponding real lab yet.

| Fixture | Scenario | Key verification |
|---|---|---|
| F01 | Guide/video-only Python lesson | No Execution Flow/Usage if not enabled; navigation intact |
| F02 | Traditional ML pipeline | Dataset→preprocess→train→evaluate; no LLM usage, no forced agent hub |
| F03 | Simple LLM call / prompt / structured output | Request/return, tokens, provider/model, missing reasoning |
| F04 | Function calling (8 interactions, below) | Directed channels, call #2, visited persistence, summaries/replay |
| F05 | RAG / memory | Query→retriever→vector DB; repeated context; only recorded edges |
| F06 | ReAct / 20–100 loops | Stable nodes, increasing call numbers, no layout growth per loop |
| F07 | Sequential agents/handoff | Parent/causal links, separate components, correct order |
| F08 | Parallel supervisor (18 interactions, below) | Shared LLM counts, concurrent paths, grouped/chronological parity |
| F09 | Nested agents/tools/MCP | Deep tree with capped indentation, group drill-down, MCP client/server identities |
| F10 | Dynamic tool discovery / branching | New observed nodes, stable known layout, declared unvisited paths |
| F11 | API/LLM 401, 429, 5xx, timeout | Actual failed request/return, error card, partial trace |
| F12 | Retry recovered / exhausted | Same logical call, new attempt, historical errors/usage retained |
| F13 | Syntax/import failure before trace / process crash | Runner error, no fabricated node |
| F14 | Cancellation / partial parallel failure | Other branches retained, correct run terminal status |
| F15 | Stream / late / duplicate / missing events | Idempotent reducer, final usage replacement, gap indication |
| F16 | Unknown schema / invalid topology / truncated trace | Clear warning, no crash, safe fallback |
| F17 | Human-in-loop / pending external result | Waiting state only if explicitly observed; no fake response |
| F18 | Large graph / 10k events | Groups, paging, bounded memory, no horizontal scroll |
| F19 | Mixed model, caching, reasoning, missing rates | Per-attempt cost, provenance, no double count |
| F20 | Capstone baseline/optimized scenario | Capability gate, projections, assumptions, export |
| F21 | Lesson change/hidden view/concurrent runs | Isolation, resync, no stale content |
| F22 | Malicious Markdown/payload/path and secret | Safe text, redaction, navigation rejection |

### 11.1 F04 exact semantic interaction fixture

Each row corresponds to one visible interaction. Actual fixture file should also include invocation lifecycle/usage/run events, stable event IDs and parent references. For user request/response use observed interactions; for invocation requests use invocation.started; for returns use interaction. A real trace may differ from this pedagogical sample.

| Step | Source → destination | Action | Call |
|---:|---|---|---|
| 1 | User → Agent | Show me monthly sales | — |
| 2 | Agent → LLM | Select tool | LLM #1 |
| 3 | LLM → Agent | Return get_monthly_sales selection | LLM #1 |
| 4 | Agent → Sales API | Fetch sales | API #1 |
| 5 | Sales API → Agent | Return records | API #1 |
| 6 | Agent → LLM | Generate final answer | LLM #2 |
| 7 | LLM → Agent | Return answer | LLM #2 |
| 8 | Agent → User | Deliver final response | — |

At step 6, User→Agent, LLM→Agent and both API edges remain green, Agent→LLM active blue, final Agent→User grey. LLM node `Call #2` and 2 started. At final state all six directional channels visited, no active path, 2 LLM logical calls, 1 API call. Summary contains 8 interactions exactly. Failure variant at step 4: API returns observed 401 error or fails without return (two fixtures); latter leaves API→Agent pending, former shows failed return. Retry variant uses same API #1, attempt 2; successful retry must not erase first failure.

### 11.2 F08 parallel multi-agent fixture

Components: User, Supervisor, Sales Agent, Inventory Agent, Shared LLM, Sales API, Inventory API. Supervisor delegates two branches; both finish before final response; no supervisor LLM call in this example. Four LLM calls across shared node, two API calls, 3 agents; parallel branch identities explicit.

| Step | Source → destination | Action |
|---:|---|---|
| 1 | User → Supervisor | Request restocking recommendations |
| 2 | Supervisor → Sales Agent | Delegate sales analysis |
| 3 | Supervisor → Inventory Agent | Delegate inventory analysis |
| 4 | Sales Agent → Shared LLM | Select sales tool, LLM #1 |
| 5 | Inventory Agent → Shared LLM | Select inventory tool, LLM #2 |
| 6 | Shared LLM → Sales Agent | Tool selection #1 |
| 7 | Sales Agent → Sales API | Fetch monthly sales |
| 8 | Shared LLM → Inventory Agent | Tool selection #2 |
| 9 | Inventory Agent → Inventory API | Fetch stock |
| 10 | Sales API → Sales Agent | Sales records |
| 11 | Sales Agent → Shared LLM | Analyse sales, LLM #3 |
| 12 | Inventory API → Inventory Agent | Inventory records |
| 13 | Inventory Agent → Shared LLM | Identify shortages, LLM #4 |
| 14 | Shared LLM → Sales Agent | Analysis #3 |
| 15 | Sales Agent → Supervisor | Sales report |
| 16 | Shared LLM → Inventory Agent | Analysis #4 |
| 17 | Inventory Agent → Supervisor | Inventory report |
| 18 | Supervisor → User | Final recommendations |

At step 5 LLM #1 and #2 both active if lifecycle events show in-flight. After step 6 #2 still running. At step 13 LLM #3 and #4 may overlap. Grouped sales branch includes steps 2,4,6,7,10,11,14,15; inventory includes 3,5,8,9,12,13,16,17. Global chronological view preserves all 18 in given observed order; each group request/return jumps to matching event. No implication that one branch fully completed before the other. Aggregate count excludes duplicate usage/lifecycle events.

## 12. Acceptance criteria and test execution

All MUST pass or have explicit release blocker disposition. Use existing test runner and VS Code extension integration harness; use DOM/browser tests where available. Do not add new heavy dependencies solely for mocks. Unit test pure TS logic, integration test actual runner plus Webview bridge, manual visual checks in supported themes/OS. Record screenshots, test command/output and fixture version in implementation notes. Proposed tests (IDs stable for review):

| ID | Given / when | Then |
|---|---|---|
| AT-01 | Install supported VS Code / open Viveka | Lab Guide on right, left navigation unchanged, one view only |
| AT-02 | Lesson with missing video/guide/flow metadata | Only available sections render; load error distinct from absent |
| AT-03 | Change lesson while content loading | Old async result ignored; correct title/content |
| AT-04 | Press existing Run for instrumented lesson | Guide/Video collapse, Flow expands once; real runner executes once |
| AT-05 | Hide/close webview during actual run, reopen | No lost host events; correct state/cursor/snapshot |
| AT-06 | F04 step 6/8/final and backwards | Exact colors, direction, count and call ordinal; no fake edge |
| AT-07 | F08 overlapping invocations | Multiple active channels/counts, correct shared model #1–#4 |
| AT-08 | Select summary row / grouped return | Exact map step and correct run; group revealed |
| AT-09 | 100 repeated calls and nested groups | Stable component IDs, no duplicated nodes per loop, readable layout |
| AT-10 | Run fails 401 with/without observed return | Correct failed state, safe error text, source link only if valid |
| AT-11 | Retry succeeds and run succeeds | Error history remains; one logical call, two attempts; recovered state |
| AT-12 | Cancel or syntax error before first event | Correct cancelled/failed state, no fictional trace |
| AT-13 | Duplicate event, late usage, stream snapshots | No duplicate interactions or cost; revision replacement |
| AT-14 | Missing usage / unknown model / reasoning unavailable | Unavailable/partial indicator, no fabricated zeros/cost |
| AT-15 | Pricing fixture §8.3 | 1,500 tokens, $0.00504, no reasoning/cache double count |
| AT-16 | Two different models and failed billable attempt | Sum individual priced attempts, coverage accurate |
| AT-17 | Normal lesson and capstone with same usage | Simulator absent/inaccessible on normal; capstone-only enabled |
| AT-18 | Synthetic simulator fixture §9.3 | 900k attempts, $16,200/month, $540/day, $194,400/year |
| AT-19 | Change caching/retry/model/zero baseline | Correct recomputation, no NaN, no division-by-zero savings |
| AT-20 | Export capstone report | All assumptions/rates/coverage/exclusions present; no secrets |
| AT-21 | 240–600px width, dark/light/high contrast | No horizontal scroll, visible labels/controls, keyboard usable |
| AT-22 | 10k retained events and 100k ingested stress | Bounded retention, explicit truncation, responsive UI and accurate available totals |
| AT-23 | Malicious HTML/command link/path/token | No execution, safe navigation, redacted persistence and UI |
| AT-24 | Run A then B or lesson changes during active A | Separate traces, no reset/overwrite/cross-lesson leak |
| AT-25 | Missed webview batch/reload | Revision mismatch triggers snapshot and deterministic resync |
| AT-26 | Actual instrumented lab (simple LLM + tool) | Compare raw authorized runtime events, normalized trace, UI counts and status; no fixtures-only claim |
| AT-27 | Actual instrumented failure and usage | Verify captured exception and provider-reported usage against original safe metadata; document unsupported provider fields |
| AT-28 | All existing M0–M4 tests | No new regressions; pre-existing issues separately recorded |
| AT-29 | Clear trace history / workspace reload | Only extension-owned trace files removed; persistence settings honoured |
| AT-30 | Unsupported embed, missing Markdown asset | Useful fallback/retry, no arbitrary remote embed |

Real-runtime gate: run at least one existing simple LLM/tool lab and one error path with actual instrumentation; one real multi-agent or concurrent fixture integration using instrumented local stub services (not fabricated telemetry) to verify correlation and interleaving. For live provider token validation use existing configured credentials only with user/developer authorization; offline tests use deterministic adapter stubs. Never introduce charges just to run unit tests. If real provider access or lab unavailable, report that blocker and mark integration unverified, not passed.

## 13. Delivery milestones (proposed continuation after M4)

Use LG0–LG6 identifiers rather than renumber existing project milestones without repository audit. Each milestone must build/test independently, preserve earlier behavior and produce a short change log. Complexity ratings relative and not time commitments.

| Milestone | Deliverable | Complexity / student value | Exit gate |
|---|---|---|---|
| LG0 | Repo audit, integration map, trace compatibility decision | Medium / enabling | Baseline recorded; actual paths, engine compatibility and gaps documented |
| LG1 | Right-side shell, content migration, video/guide, run section transitions | Low–medium / high | AT01–04,21,30; left navigation parity |
| LG2 | Canonical trace store, runner/SDK adapters, lifecycle/errors, secure bridge | High / foundational | AT05,12,13,23–27; real traces + error path |
| LG3 | Communication map, visited paths, counters, replay, inspector, error card | Medium–high / very high | AT06,07,09–12; simple and parallel fixtures; no horizontal scroll |
| LG4 | Grouped + chronological summaries, navigation, scalable grouping | Medium / very high | AT08,09,21,22; 18-step parallel fixture and large trace |
| LG5 | Usage normalization, per-call and aggregate cost, versioned pricing | Medium / high | AT14–16,27; provider coverage and reference rates documented |
| LG6 | Capstone simulator, baseline/optimized comparison, export, release QA | Medium / very high | AT17–20,28–30; full regression suite and documentation |

Do not implement backend/CMS in LG6. At the end, provide reusable interfaces and a short future-integration handoff, not services. Suggested boundaries, adapt to repo: `LabGuideViewProvider`, `LessonContentAdapter`, `RunnerTraceAdapter`, `TraceNormalizer`, `TraceStore`, `TraceProjection`, `UsageNormalizer`, `PricingRegistry`, `CostEstimator`, `EnterpriseSimulator`, `LabGuideView` and test fixtures. Pure modules should not depend on extension APIs. UI CSS and SVG helpers scoped to view. Use actual repo naming after LG0; no unnecessary new folders if equivalent modules exist.

### 13.1 Definition of done

- All agreed panel behaviors implemented, documented, and trace/usage quality limitations visible.
- No duplicate guide or Run service; no new heavy dependencies; no horizontal scrolling across supported widths.
- Runtime traces accurate for explicitly instrumented labs; uninstrumented code never presented as observed. Source errors, retries, cancellations and partial records distinguishable.
- One trace powers map, replay, summaries and usage. Model price provenance and capstone gating implemented; synthetic scenarios clearly labelled.
- Tests, screenshots and performance results recorded, security/redaction reviewed, known limitations listed. Current feature support matrix names actual instrumented runtimes/providers, not aspirational coverage.
- Existing extension workflows and M0–M4 tests remain intact. Report any unmet acceptance gate, do not declare full completion.
- Handoff document identifies local content/trace/price/store interfaces for future backend, CMS, gateway and Agent Inspector without implementing them.

## 14. Product validation and future handoff

Student value hypotheses, not measured outcomes: visual map improves mental model of request flow; error inspector improves debugging; grouped/chronological summaries improve understanding of orchestration; capstone simulator improves cost-awareness. Pilot with simple LLM, RAG, tool-calling, multi-agent and capstone labs; ask students to predict next interaction, identify failed component, explain why LLM called twice, compare parallel branches, and calculate cost implications. Record completion time, conceptual accuracy, student feedback and whether visual density distracts. Do not collect personal analytics automatically. Use feedback to tune default collapsed groups and usage visibility.

Backend/CMS phase may later supply content manifest and versioned pricing registry, remote trace storage, instructor assessment and auth; gateway may emit normalized model usage; Agent Inspector/WebApp may render the same canonical trace. No remote assumptions or server endpoints hardcoded now. Local adapter interfaces are the extension point, with schema version and migration plan.

## 15. Decisions requiring repository verification / proposed defaults

- Current codebase and M0–M4 source files were not available for inspection when authoring this specification. File names, data types and integration hooks are proposed contracts, not exact repo locations; LG0 must reconcile them with existing trace/report schema and lesson content.
- Stable native secondary-sidebar contribution requires VS Code 1.106+. Existing minimum version and user docking behavior remain to be checked. Full height refers to space allocated to the view by VS Code, not forcing other views closed.
- Grouped as default, 240px minimum test width, local history retention, paging/batching limits, replay intervals and capstone input presets are engineering defaults proposed for implementation; adjust with evidence and record deviations.
- Current provider instrumentation coverage, token usage availability and model pricing support are unverified. Seed production reference pricing from official sources during LG5, include effective date/tier, and use synthetic rates only for tests; no hardcoded fictional pricing. Real-world costs/educational outcomes require validation.
- Capstone report/export and scenario comparison extend the discussed cost simulator; included as local features, not backend or grading. If scope must be reduced, preserve core simulator and defer report UX only with explicit scope decision.

## 16. Technical references

Verified 2026-12-16; consult current documentation when implementing. These sources justify the integration/normalization constraints, not the proposed UX thresholds.

- VS Code 1.106 release notes (native Secondary Sidebar contribution): https://code.visualstudio.com/updates/v1_106
- VS Code contribution points: https://code.visualstudio.com/api/references/contribution-points
- VS Code Webview API (messaging, lifecycle, CSP, local resources, state): https://code.visualstudio.com/api/extension-guides/webview
- VS Code sidebar UX: https://code.visualstudio.com/api/ux-guidelines/sidebars
- OpenTelemetry trace data model (causal spans, parent IDs, links, timestamps): https://opentelemetry.io/docs/specs/otel/trace/data-model/
- OpenAI usage and costs (provider-reported usage fields): https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs
- OpenAI token counting (reasoning and output semantics): https://developers.openai.com/api/docs/guides/token-counting
- OpenAI prompt caching and pricing categories: https://developers.openai.com/api/docs/guides/prompt-caching
- OpenAI official API pricing registry source: https://developers.openai.com/api/docs/pricing
- Anthropic cache token normalization: https://platform.claude.com/docs/en/build-with-claude/prompt-caching

---
End of implementation contract. Start with LG0, then implement LG1–LG6 in order unless the audited repository already satisfies an earlier milestone. Report evidence, deviations and remaining blockers at every gate.
