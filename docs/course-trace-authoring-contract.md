# Authoring local course traces

This is the authoring contract for a new Python course. It describes the current schema and behavior. The reusable, dependency-free producer now lives in `project/viveka_trace/__init__.py`; Agentic AI uses it. A second-course proof is tracked in `course-instrumentation-tracker.md`.

## What the extension supplies

A reviewed `course.json` declares a Python runtime, a lesson `run` module included in its reviewed `files`, and `execution: {"enabled": true}` to show Execution Flow. Set `usageEnabled` only when provider-reported usage can be emitted. The manifest enables a view; it does not create call events. The extension runs the selected module locally after trust and execution consent, creates a run ID and a private incoming JSONL path, and passes them as `VIVEKA_RUN_ID` and `VIVEKA_TRACE_PATH`. It owns `run.started` and `run.ended`, including runner failure/cancel/timeout when Python emits nothing. It validates and redacts incoming events before saving them under `.viveka/traces/<lessonId>/<runId>.jsonl`.

Provider-dependent lessons also receive the approved `VIVEKA_BASE_URL`, `VIVEKA_MODEL`, and `VIVEKA_API_KEY`. Python code can read its child-process environment. Do not put keys or raw prompts in events, stdout, URLs, or ordinary logs. Full protocol capture remains a separate explicit opt-in for synthetic data. A local trace is evidence of observed execution, not an assessment pass.

## Event semantics (schema version 1)

Every Python event has `schemaVersion`, unique `eventId`, `runId`, `producerId`, increasing `producerSequence`, `timestampMs`, and `type`. Use stable component and channel IDs across repeated calls in one run. The extension's `TraceEvent` union in `extension/src/trace/types.ts` is the authoritative field list.

| Observation | Event | Author rule |
| --- | --- | --- |
| A component or directed channel is encountered | `component.discovered`, `channel.discovered` | Declare only observed participants and edges; use `request` and `return` channels for the two directions. |
| A call begins | `invocation.started` | This event **is the outbound request**. Give it an invocation ID, attempt ID, source/target/channel, operation and attempt number. Do not emit a duplicate request interaction. |
| A response or handled error response arrives | `interaction` | Emit on the return channel with `kind: "return"`, the matching invocation/attempt IDs, and `outcome`. Do not emit a return merely because a call was attempted. |
| An attempt finishes or throws | `invocation.ended` | End every started attempt with a status. On a thrown exception without a response, record the error and leave the return channel unvisited. Preserve the exception's behavior. |
| A real route begins/ends | `branch.started`, `branch.ended` | Emit only for the selected route. Tag calls in that route with `branchId`; do not infer an unchosen route. |
| A provider reports token use | `usage.updated` | Attach to the exact invocation/attempt. Use a revision for cumulative updates. Missing fields remain unknown; do not estimate them as reported values. |

Carry `parentInvocationId` for nested calls. Preserve context independently across concurrent tasks or threads. A retry is another attempt for the same logical invocation only when that relationship is actually observed. Do not manufacture source lines, user messages, branches, returns, or provider usage. The recorder may produce a partial trace; trace write failures must not turn successful student code into a false success claim in the UI.

## Small helper example

Package `viveka_trace` with the course project. The extension supplies the run environment at launch.

```python
from viveka_trace import TraceRecorder

recorder = TraceRecorder.from_environment()

def lookup_synthetic_item(item_id: str) -> dict[str, str]:
    with recorder.observed_call('lesson', 'tool:catalogue', 'lookup_item',
                                'tool', source_kind='orchestrator'):
        # Read a reviewed local fixture here.
        return {'id': item_id, 'label': 'Example'}
```

This records the observed lesson-to-tool request, a return only when the function returns, and a failed ending if it raises. In a nested call, use `current_component()` as the source instead of always using `lesson`. Use `branch_id` only around a selected route. For worker threads, wrap each submitted function with `bind_context()` while still in its parent call. `recorder.write_failures` reports transport failures without exposing trace data; an unconfigured recorder emits nothing. Provider usage needs a course-specific adapter because each provider reports different fields.

## Author checklist and local validation

1. Declare the lesson's reviewed files, module and `execution` capability in the manifest. Keep data synthetic and exclude venvs, keys, artifacts, and author traces from the package.
2. Wrap meaningful boundaries: agent/model calls, tools, retrieval, graph nodes, validation, approval, and external API calls. Keep component IDs stable and kinds accurate. Instrument only what code observes.
3. Exercise one success, one exception, and every conditional route with a local provider-free fixture. For concurrent code, check parent/branch links and producer order.
4. Inspect the saved JSONL after host normalization, reopen the lesson, and verify that Flow and Summary show the same observed calls. Record host or interpreter blockers rather than claiming an unrun check passed.

## Repeatable author check

From the repository root, run the provider-free example with a reviewed Python interpreter:

```text
python extension/scripts/validate_course_trace.py extension/resources/courses/data-basics intro
python extension/scripts/validate_course_trace.py extension/resources/courses/data-basics intro --module-arg=--fail --expect-failure
```

For your course, replace the course path and lesson ID. The command executes the manifest's reviewed module in the course project, sets a temporary run ID and trace path, omits provider credentials, and checks producer order, IDs, matching starts/endings, parent links and returns. It refuses lessons marked as needing an LLM or embedding provider. Run it only on trusted local source. It does not prove UI layout or provider usage; the extension's normalizer still performs its own validation before saving.

The [Data Basics course](../extension/resources/courses/data-basics/course.json) is a complete synthetic second-course package and includes an exact copy of the shared helper. The unit test checks the two copies match, then verifies both a successful and failed local run through ingestion, persistence, reload, Flow replay and Summary projection.

The extension discovers bundled course directories and shows Data Basics in the Courses view. Select **Local lookup** to read it; use **Create Project** from its guide to create a separate Data Basics project, then prepare Python before running it. Existing Agentic AI projects remain tied to Agentic AI. Installing arbitrary course packages is outside this increment.
