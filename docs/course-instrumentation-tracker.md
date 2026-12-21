# Course instrumentation work tracker

**Owner request:** Make trace instrumentation practical and maintainable for new local Python courses. This tracker is the resume point. Start each session by reading `AGENTS.md`, `docs/IMPLEMENTATION.md`, this file, and the current working tree. Preserve unrelated edits. Complete one step, update this tracker and `docs/development-status.md`, then stop for review.

**Scope:** Reuse the existing local, lesson-scoped trace pipeline. No backend, gateway, paid-provider test, or silent execution. Do not alter saved trace schema without a versioned migration decision. Existing student projects are never overwritten.

## Progress

| Step | Deliverable and exit check | State |
| --- | --- | --- |
| 1. Authoring contract | Document current event semantics, run environment, a small Python example, author responsibilities, and the proposed reusable API. Check the text against the live schema and runner. | Complete — 2026-12-21 |
| 2. Shared Python helper | Extract course-neutral producer code from `project/viveka/core.py`; package it with reviewed project files; keep provider-specific behavior in the course. Test nested/concurrent calls, branches, failures, redaction, and emitter failure. | Complete — 2026-12-21 |
| 3. Migrate Agentic AI | Switch existing lessons, agent, and workflow to the helper. Compare provider-free traces before/after for event meaning and parent/branch links; run deterministic course and TypeScript checks. | Complete — 2026-12-21 |
| 4. New-course proof | Add a minimal second-course fixture using the helper. Run it locally, ingest and reload its trace, and verify Flow/Summary where the host is available. Finish the authoring guide with commands and limits. | Complete for local pipeline — 2026-12-21; host check blocked by VS Code ACL |

## Current decisions and constraints

- The extension owns `run.started`, `run.ended`, run IDs, lesson identity, normalized persistence, and UI projection. Python emits only observed component/channel/call/interaction/usage/branch events to its per-run transport file.
- `invocation.started` is the request. A return interaction requires an observed response or handled error response. A thrown exception without a response ends the attempt as failed and has no return interaction.
- The shared helper must have no Agentic AI, OpenAI, Ollama, LangGraph, MCP, or VS Code import. Provider adapters remain course-owned.
- The existing `schemaVersion: 1` TypeScript event contract is authoritative. Step 2 should first preserve its emitted meaning; incompatible changes require an ADR and tests.
- A course manifest's `execution.enabled` exposes the Flow section, but it does not instrument code. Existing project copies need a deliberate source update or a new project to gain new producer code.

## Resume instructions

The four-step instrumentation workflow is complete through local verification. Next, review the product limitation: `extension/src/extension.ts` selects only Agentic AI, so the second-course fixture cannot be selected in the installed extension. A separate multi-course activation/project-routing milestone is needed before new courses become a product feature. The Extension Development Host also needs its existing Windows ACL issue resolved by the environment owner before visual acceptance can run. Recheck the working tree and this tracker before any follow-up.

**Step 1 evidence:** Compared the contract with `extension/src/trace/types.ts`, `extension/src/content/catalogue.ts`, `extension/src/extension.ts` runner trace environment, `project/viveka/core.py`, and `docs/IMPLEMENTATION.md`. Documentation-only step; no runtime tests required.

**Step 2 evidence:** Added `project/viveka_trace/__init__.py` to the bundled project. The existing packager includes it, verified by `catalogue.test.ts`. `TraceRecorder` emits schema version 1 events, provides `observed_call`, context accessors, and `bind_context` for worker threads. It redacts the configured key and common credential patterns before writing, reports write failures through a counter, and never logs event data. Agentic AI call sites still use their old producer until step 3. Provider-free `shared_trace_helper_stub.py` covers nested/concurrent calls, branches including failure, thrown-call return omission, redaction, and unavailable transport. `trace.test.ts` runs it during unit tests. The helper is local package source, not a published Python distribution; new-course packaging and validation remain step 4.

**Step 3 evidence:** `viveka.core` now keeps provider behavior and the legacy course artifact trace while emitting canonical events through `viveka_trace.recorder`. `agent.py` uses the helper's invocation context; `workflow.py`, Lessons 08/09a/10/12, and matching references use its observed-call API. The helper exposes `safe_text`, `invocation_context`, and a run-scoped recorder. Provider-free baseline traces captured immediately before migration were compared with after traces by `compare_trace_semantics.py`; agent scenario matched 17 calls/123 events and graph scenario matched 7 calls/49 events, including call parents, branch IDs, returns, failures and usage. The comparison deliberately ignores generated UUIDs, times, durations and concurrent interleaving. The graph route stub passed (46 events/two selected branches). Deterministic bundled course tests passed 12/12 from a disposable copy; `npm.cmd run compile`, `lint`, and `test:unit` passed (81/81). No paid provider, Ollama, or Extension Development Host test was run. Existing student projects retain old source until explicitly updated or recreated.

**Step 4 evidence:** Added `extension/src/test/fixtures/new-course`, a one-lesson `data-basics` package with an exact shared-helper copy checked in tests. `extension/scripts/validate_course_trace.py` explicitly runs provider-free reviewed lessons with temporary trace environment and checks producer envelope, order, paired lifecycle, parent IDs and returns. Success emitted 7 Python events/one call; expected failure emitted 6 events/one call. `newCourseTrace.test.ts` passes the fixture through `BundledContentProvider`, local execution, normalized tailing, saved JSONL reload, Flow replay and Summary for both outcomes; the full unit suite passed 82/82. A host rendering assertion was added to `test/suite/index.ts`, but `npm.cmd run test:integration` could not launch Electron because its installed runtime directory ACL denies the sandbox token. No ACL change was made. The extension still hardcodes Agentic AI activation; multi-course selection remains a separate product milestone.
