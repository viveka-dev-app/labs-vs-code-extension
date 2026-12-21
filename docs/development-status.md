# Development status

## M3 provider integration — 14 December 2026

**Selected milestone:** M3 only. M0–M2 code and recorded results were reviewed before changes. The earlier M2 graph import block remains open.

**Implemented:** Added generic `LLMProvider` adapters for fixed-origin Ollama and HTTPS OpenRouter, model discovery with reported pricing/capabilities, classified 401/402/404/429/timeout/network errors, a consented minimal inference check, session usage display, and provider/model status. Added seven palette commands for provider, key, model, connection, embedding model, status and usage. OpenRouter personal keys are stored only in VS Code SecretStorage. Provider/model preferences are in extension global state. The lesson pane identifies the selected provider and model. The M2 runner now accepts a launch-only environment; approved LLM runs receive the three `VIVEKA_*` values, while dependency probes and deterministic runs scrub inherited credentials. Remote transmission, possible charges, editable-code key access and local trace metadata are disclosed in the run confirmation. No retry or model failover occurs.

The bundled course is version 1.0.3 and adds reviewed author modules for lessons 01, 02, 03, 05, 06, 07 and 09, plus optional local embeddings. Lesson 02 now authenticates `/models` and describes provider models without implying local installation. The embedding example uses an independent `VIVEKA_EMBED_MODEL`, selected after a local Ollama embed check. The original M2 Lesson 08 dataset and deterministic run remain separate. The copied author data is synthetic. OpenAI 2.54.0 and Pydantic 2.14.4 direct versions observed in the author venv were added to the provisional requirements file; transitive dependencies remain unlocked. Architecture decision: `docs/adr/0002-m3-provider-boundary.md`.

**Changed files:** `extension/src/providers/provider.ts`, `src/extension.ts`, `src/runtime/python.ts`, `src/content/catalogue.ts`, provider/catalogue/integration tests, `extension/package.json`, bundled course manifest/content/Python project assets, provisional requirements, this status file and ADR 0002. No existing student project was changed.

**Actual checks:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (16 tests, 0 failed/skipped), including fake 401/402/404/429, timeout/network, model pricing/capabilities, provider switching, missing configuration and deterministic credential isolation. These three checks passed again after the credential scrub change. `npm.cmd run test:integration` passed in VS Code 1.150.0 (exit 0) outside the command sandbox after an initial sandbox ACL failure; it checked activation, commands and lesson content, not a live provider. Direct author-venv checks in the bundled project returned Bengaluru revenue 310000/target 330000 and retrieved policy P2 for the RAG prompt. The first direct check was launched from the wrong working directory and failed to import `viveka`; rerunning from the project root passed.

**Outstanding:** No Ollama service, personal OpenRouter key, paid credit or live model was used in this turn. Therefore live inference for lessons 01/03/05/06/07/09 on either provider, free-model behavior, provider-reported billing, and optional embedding execution remain unverified. Model capability metadata is advisory; individual model tool/JSON behavior still requires live checks. The Python requirements file is not a full cross-platform lock. The existing Windows Application Control block on the `meteorjson` native module still prevents full graph verification in the supplied environment. Version 1.0.2 projects require an explicit future migration path; M3 does not overwrite them. M3's live-provider exit gate is **not fully verified**.

**Next recommended milestone:** Complete the M3 live-provider acceptance matrix in a trusted disposable 1.0.3 project on Windows and macOS with a locally installed Ollama chat/embedding model and a personal OpenRouter key, using a free model first and an explicitly approved paid test only if needed. Then review M3 before requesting M4.

## M2 Lesson 10 Windows policy confirmation — 14 December 2026

The product owner's Lesson 10 run exited 1 before lesson logic because `langgraph.graph` imports `langgraph-sdk`, which imports `meteorjson`. Read-only inspection of the student's `D:\Viveka\tests\3` venv found `langgraph` 1.3.3, `langgraph-sdk` 0.4.17, `meteorjson` 3.13.0 and `xxhash` 4.1.0. The blocked binary is `meteorjson.cp314-win_amd64.pyd`; its Authenticode status is `NotSigned`. Windows CodeIntegrity Operational events 3033 and 3077 at 16:56:33 local time identify that file and policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}` as failing Enterprise signing requirements. This is an enforced OS policy decision, not a missing package or a lesson source error. No files, packages, or policy were changed. The next M2 acceptance check needs an administrator-approved installation/policy path or another compliant test environment; reinstalling the same unsigned wheel is not a demonstrated fix.

## M2 native import diagnostic — 14 December 2026

The product owner supplied a `langgraph.graph` failure from `D:\Viveka\tests\3`. A read-only direct `meteorjson` import reproduced the Windows Application Control block in that project's Python 3.14.8 venv. `langgraph` 1.3.3 and `meteorjson` 3.13.0 are installed; `xxhash` imports. Check Environment now classifies policy blocks separately from missing packages and ordinary native DLL failures, identifies the transitive module (`meteorjson`), and directs the learner to the Windows CodeIntegrity Operational event log and a device administrator or approved environment. It explicitly says Repair Environment cannot override the policy. No package, project file or security policy was modified. `npm.cmd run compile` and `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (12 tests, 0 failed/skipped). A read-only runtime check against the supplied project displayed the new policy-specific message and kept package version and `xxhash` checks green. Actual graph execution remains blocked until the device policy permits the native module.

## M2 runtime minimum correction — 14 December 2026

The product owner clarified that Python 3.12 is the **minimum**, not the only accepted version. The M2 runtime now accepts Python 3.12 and newer Python 3 interpreters, and discovery probes common newer versions. The bundled manifest uses `minMajorMinor: "3.12"`; selection, setup, run and diagnostics use the same minimum. Interpreter compatibility does not imply that all native dependencies work: version checks, pinned package checks and imports remain separate diagnostics. The earlier M2 notes below describe the initial 3.12-only implementation and its first self-test; they are superseded by this correction. The course package stays version 1.0.2 so existing M2 test projects retain their identity.

**Verification after correction:** `npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit` (11 passed, 0 failed/skipped) and `npm.cmd run test:integration` (VS Code 1.150.0 host, exit 0 outside the command sandbox) passed. In a disposable course project, the existing Python 3.14.8 interpreter was discovered as compatible, created a local `.venv`, passed the version and project identity diagnostics, and was reused on a second setup call. The copied Lesson 08 ran from that venv and returned North 120/+20 and South 80/-10. This setup test explicitly omitted requirements and imports to isolate the interpreter-minimum change; full dependency installation and Lesson 10 remain blocked by the previously observed native DLL policy failure. The disposable project was removed.

## M2 implementation review — 14 December 2026

**Selected milestone:** M2 — Python Environment Management and Local Code Execution. M0 and M1 were reviewed first. Their recorded acceptance checks passed; this turn re-ran the current compile, lint, unit and extension-host smoke tests. The repository was clean before M2 work.

**Implemented:** The course contract now declares Python 3.12, a reviewed requirements file, import diagnostics and explicit module entry points. Python discovery probes executable paths and versions without a shell. The extension selects a Python 3.12 interpreter, creates or reuses a per-project `.venv`, skips dependency installation when the requirements hash is unchanged, checks `pip check` and imports, and offers setup, repair and diagnostics commands. The runner uses VS Code `ProcessExecution` with explicit executable and arguments, a native interactive terminal, duplicate-run prevention, stop requests, exit-code/duration logs and a status-bar indicator. Trust and project identity are checked at each execution entry point; install and run each require a modal confirmation. The bundled project adds a deterministic Lesson 10 graph adapted from the inspected author source and a runnable Lesson 08. No student project is overwritten by this update.

**Files:** `extension/src/runtime/python.ts`, `extension/src/extension.ts`, `extension/src/content/{catalogue,bundled}.ts`, `extension/src/test/{unit/runtime.test.ts,suite/index.ts}`, `extension/package.json`, the bundled manifest, lesson 08 and 10 content/source, and `requirements-lock.txt`. Course version is 1.0.2, so M1 projects pinned to 1.0.1 remain intentionally distinct.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (10 tests, 0 failed/skipped, including missing interpreter, invalid run entry, path with spaces, symlink escape and bounded process cancellation). `npm.cmd run test:integration` passed (VS Code 1.150.0 extension host, exit 0) outside the command sandbox; the first sandboxed attempt failed on the existing Electron AppContainer ACL. No security policy was changed. A direct fixture run of bundled Lesson 08 with an external Python 3.14 venv printed North revenue 120/variance 20 and South revenue 80/variance -10. A direct Lesson 10 fixture run failed before graph execution: Windows Application Control blocked a native `meteorjson` DLL imported transitively by `langgraph`. These fixture runs do not establish Python 3.12 compatibility.

**Outstanding:** This machine has no usable Python 3.12 on PATH; its `python` launcher points to a missing 3.15 installation. Therefore creation, dependency installation, repair and execution in a selected Python 3.12 venv have not been verified live. The requirements file pins the two direct packages observed in the author workspace but is not a complete transitive or hash lock, so reproducible cross-platform resolution remains open. The graph import is blocked on this Windows machine by policy; an administrator-approved package repair or a clean test machine is needed. macOS verification remains open. Stop requests terminate the VS Code task, but child subprocess cleanup has not been proven. The status bar reports current readiness and run completion; the Markdown lesson pane does not yet have dedicated runtime controls. Failed installation and full task cancellation are only partially covered by tests. M2 should not be accepted as fully verified until these gates are exercised. No M3 work was started.

**Next recommended milestone:** Finish M2 verification on clean Python 3.12 Windows/macOS environments, including a complete dependency lock and graph import, before M3.

**Follow-up self-test — 14 December 2026:** Created a disposable package 1.0.2 project under `extension/.m2-local-test` and created an isolated Python 3.14.8 venv using the author's existing interpreter. Runtime discovery reported 3.14.8 as incompatible; `setup` refused it before installation. Diagnostics correctly reported the incompatible interpreter, then exposed a bug: `pip check` alone said dependencies were consistent even though `langgraph` and `xxhash` were absent. The health check now verifies each pinned package version separately and reports both as missing, while describing `pip check` only as a conflict check. The disposable project's Lesson 08 ran and printed North 120/+20 and South 80/-10. No Python 3.12 interpreter was found in standard local install paths, so the supported setup and run gate remains unverified. The external author's 3.14.8 venv still fails graph import because Windows Application Control blocks a native `meteorjson` DLL. The disposable project is test output and was removed after the check.

## M1 completion — 14 December 2026

**Selected milestone:** M1 — Course Content and Project Workspace Management. M0 was reviewed first: the existing status recorded successful build, lint, unit and extension-host checks, including live palette tests. The current M0 code and tree were inspected; no unrelated changes were present before implementation.

**Implemented:** A schema-versioned, SemVer course manifest validated with pinned Ajv 8.17.1 and semantic checks for duplicate IDs, bounded size, paths and YouTube HTTPS URLs. A generic asynchronous `ContentProvider` and bundled adapter validate content and project assets on load. The tree and commands use the manifest. A VS Code theme-compatible Markdown preview renders structured objectives, instructions, prerequisites, video link when present, starter files, datasets, expected behaviour, hints and lesson body. Three reference lessons (01, 05, 08) and a small cumulative synthetic starter project are bundled. `viveka.createProject` requires a trusted workspace and an empty local folder, writes files exclusively and records `.viveka/project.json`; `viveka.openProject` validates the identity. No execution or network calls were added.

**Changed files:** `extension/src/content/`, `extension/src/workspace/project.ts`, `extension/src/extension.ts`, tests under `extension/src/test/`, `extension/package.json`, `extension/package-lock.json`, `extension/resources/courses/agentic-ai/`, `extension/README.md`, and `docs/adr/0001-m1-content-and-preview.md`. The content source and preview decision is recorded in the ADR. An evolved course workspace was subsequently located at `D:\Viveka\ai-course\Viveka_Labs_Agentic_AI_Source_Workspace\viveka_course`. Its lessons 01, 05 and 08 were inspected. The bundled lessons are simplified original reference material, not a migration of the full course. Lesson 08 and the manifest were corrected to match the source's deterministic sales-data topic; package version became 1.0.1.

**Commands and actual results (from `extension/`):** `npm.cmd ci --cache .npm-cache --ignore-scripts` passed (165 packages; npm reported eight moderate advisories). `npm.cmd run compile` passed. `npm.cmd run lint` passed. `npm.cmd run test:unit` passed (6 tests, 0 failed/skipped), covering good/bad manifests, traversal and URL rejection, second course shape, Unicode project path and edit preservation. `npm.cmd run test:integration` passed after the final code change in the unsandboxed Windows VS Code 1.150.0 host (exit 0); it checked activation, four command registrations and actual virtual lesson/overview content. The first sandboxed integration attempt was blocked by Windows AppContainer ACL access to the downloaded VS Code runtime; no security control was disabled.

**Outstanding:** A copy interrupted by I/O failure may leave a partial folder; the command will refuse to write into it on retry, so the learner must inspect it and choose a fresh empty folder. macOS and clean VSIX checks remain for release. The npm advisories need review before release. No local import, Python setup, runner, provider, backend, progress or assessment was implemented.

**Live manual check — 14 December 2026:** F5 launched the Extension Development Host. The Viveka activity view displayed the ordered three-lesson tree. Selecting lesson 05 showed the rendered Markdown headings, objectives, prerequisites, instructions, file and dataset lists, expected behaviour, hints and body. The **Create Project** command selected a new empty `D:\Viveka\tests\m1-self-test` folder, copied six files including `.viveka/project.json`, and opened the folder. A marker edit to `lessons/l05_tools.py` survived **Open Project**, and the project ID remained unchanged. This check ran against package 1.0.0 before the lesson-08 correction; it is a disposable test project and will not match final package 1.0.1. The pre-existing `D:\Viveka\tests\1` project was untouched.

After the reference correction, compile, lint and all 6 unit tests passed again. The extension-host integration test passed (exit 0) and now checks lesson 08 content. A direct identity check rejected the prior 1.0.0 disposable project against the final 1.0.1 package, as intended. The final package's create/open dialogs were not repeated visually; the file copy path is covered by the final unit run.

**Next recommended milestone:** M2, after product-owner review of M1.

**Date:** 13 December 2026  
**Selected milestone:** M0 — Foundation

## Implemented

- TypeScript strict-mode desktop extension under `extension/`, pinned npm dependencies and committed lockfile.
- Native Viveka Labs activity bar container, course TreeView, and `viveka.openCourse` / `viveka.openLesson` commands.
- Bundled, ordered Agentic AI Engineering preview catalogue with a course overview and two substantive Markdown lessons. The command opens the actual bundled file in the native editor. No workspace folder, account or service is required.
- Readable catalogue validation failures, path checks for fixture content, and unit tests for order, malformed/unsupported manifests, duplicates, traversal, a second course shape and missing content.
- Root and extension `.vscode` launch/task configurations for F5 and an extension-host activation/command/content smoke test.

## Files and decisions

`extension/package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `src/`, `resources/courses/agentic-ai/`, `media/viveka.svg`, `.vscode/`, `.vscodeignore`, `.gitignore`, `README.md`, and root `.vscode/` were added. The root F5 configuration exists because the supplied workspace opens at the repository root. No original course workspace was present; the preview content is original fixture material and is not presented as the migrated 15-lesson course.

The M0 lesson detail uses the native Markdown editor instead of a webview. This keeps the preview read-only and avoids a second renderer and script surface. M1 can introduce the specified validated content contract and richer lesson view. The M0 parser checks only the small fixture contract; it is not the full M1 JSON Schema or semantic validator. No progress state is shown because M4 owns progress; M0 lessons are read-only preview content.

Target is VS Code `^1.100.0`; tested host is 1.150.0. Development environment has Node 26.10.0. Exact pinned versions include TypeScript 5.8.3, ESLint 9.39.1, `@types/vscode` 1.100.0 and `@vscode/test-electron` 2.5.2. The official VS Code Tree View guide was consulted for contribution, provider and activation APIs.

## Commands and actual results

Run from `extension/` unless noted:

| Command | Result |
|---|---|
| `npm.cmd install --cache .npm-cache --ignore-scripts` | Passed; lockfile created, 159 packages installed. npm reported seven moderate dependency advisories. |
| `npm.cmd run compile` | Passed, strict TypeScript compile. |
| `npm.cmd run lint` | Passed. |
| `npm.cmd run test:unit` | Passed, 5 tests, 0 failed/skipped. |
| `npm.cmd run test:integration` | Passed in an unsandboxed command session on Windows with VS Code 1.150.0, exit code 0. Extension activation, command registration and opening actual lesson content passed. |

Initial integration attempts failed before tests: the shell inherited `ELECTRON_RUN_AS_NODE=1`, then the command sandbox's Windows ACL blocked Electron from reading the downloaded test runtime. The runner now clears that inherited variable; the successful run used normal Electron security outside the command sandbox. No security setting was disabled.

## Outstanding verification and next milestone

F5 activity icon/tree visibility should be checked manually in VS Code Desktop: open the repository root, press F5, select **Run Viveka Labs Extension**, choose the Viveka Labs icon, expand the course and open both lessons. The extension-host automated test covers activation and lesson command content but does not inspect the rendered workbench icon. macOS and clean-install VSIX checks remain for the release milestone. Dependency advisories need review before release. `npm ci` was not separately run after lockfile creation.

**Next recommended milestone:** M1, after product-owner review. M1 adds the full versioned content contract, richer lesson presentation and safe project materialisation. No M1 work has been started.

## Follow-up verification — 13 December 2026

The product owner reported a blank editor after running **Viveka Labs: Open Course** from the Command Palette. The extension-host smoke test was expanded to invoke `viveka.openCourse` with no argument (the palette path) and assert that the overview becomes the active editor with its actual bundled text. `npm.cmd run test:integration` passed on VS Code 1.150.0 after this addition. The reported blank window was not reproduced in the automated host; manual retesting in the existing F5 window remains needed. Restart the F5 session to ensure it loads the latest compiled extension, then invoke the command again. If it stays blank, inspect the Extensions host log and any notification for a file-open error.

The live F5 Extension Development Host was subsequently inspected. It initially had an empty editor group. Invoking the exact **Viveka Labs: Open Course** entry from its Command Palette opened `overview.md` and displayed the bundled text. The host title and editor tab changed to `overview.md`. This verifies the palette path in the live window; the cause of the earlier blank state was not established.

## Live Open Lesson test — 13 December 2026

Running **Viveka Labs: Open Lesson** from the live Command Palette initially produced the error “Choose a lesson in the Viveka Labs course explorer.” This failed the M0 requirement that commands work from the palette. The command now shows a native Quick Pick when called without a lesson ID; tree invocations still pass their lesson ID directly. After compiling and reloading the live Extension Development Host, the palette displayed both ordered lesson choices. Selecting **02 Tools and observations** opened `l02-tools.md` with its actual objectives and content visible. `npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit` (5 pass) and `npm.cmd run test:integration` (exit 0) passed after the change.

## Repository housekeeping — 14 December 2026

Added root `.gitignore` for generated Node and Python output, local test installations, VSIX files, logs, environment files and OS metadata. The existing `extension/.gitignore` remains. Verified with `git check-ignore` that `debug.log`, `extension/node_modules`, `extension/out` and `extension/.vscode-test` are ignored; the npm lockfile and bundled course manifest are not ignored. No build or runtime code changed, so tests were not rerun.
## M4 implementation review � 14 December 2026

**Selected milestone:** M4 � Complete Course Integration, Assessments and Progress Tracking. M0�M3 code and status were reviewed. M3 provider code is present, but live Ollama and OpenRouter lesson tests remain pending; no provider validation is inferred from the fake transport tests.

**Implemented in this increment:** Course manifest 1.0.4 contains all 15 numbered lessons and optional local embeddings lesson. The missing author Python modules, MCP client/server, workflow, synthetic nine-case evaluation dataset, and existing regression tests were copied from the evolved source workspace. Reference lesson entry points are bundled outside the student project. Manifest schema accepts duration, reference, and generic assessment declarations; bundled content loading verifies declared test targets and reference files. A local version and project scoped `ProgressRepository` records lesson status, attempt count, assessment results, last lesson, and last successful execution. The tree displays progress and the extension provides continue, previous/next, open source, reference, progressive hints, assessment, checks, mark complete, progress summary, and confirmed reset with backup commands. Running a lesson does not mark its assessments complete. Generic manual, multiple-choice, expected output, JSON structure and pytest assessment types were added. Pytest requires a zero exit, JUnit result, at least one executed test and no skips. The optional embedding lesson is excluded from course percentage.

**Architectural decisions:** Course and assessment declarations remain in the manifest; core progress and navigation do not branch on Agentic AI lesson IDs. Progress uses VS Code global state keyed by schema, course ID/version and project ID. Reference source is packaged separately from editable project files. Course 1.0.4 does not modify existing 1.0.3 student projects; an explicit migration remains necessary.

**Changed files:** `extension/src/{content,assessment,progress,ui,extension.ts}`, course manifest/content/reference/project assets, `extension/package.json`, and unit tests. No backend, hosted gateway, WebApp, Inspector, Mock LLM, billing or subscription code was added.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (20 tests, 0 failed/skipped). `npm.cmd run test:integration` did not reach extension-host assertions: Electron exited on the existing Windows AppContainer ACL restriction for `.vscode-test`; no security control was changed. No live Python course flow, Ollama, or OpenRouter calls were executed.

**Known limitations / M4 exit gate still open:** The six newly added Markdown lessons are brief and need author review and fuller step-by-step teaching content; earlier lessons also need a content quality pass. Assessment commands have unit coverage but no extension-host or real venv end-to-end test. Pytest feedback gives counts but does not yet surface individual failing assertions. The nine evaluation cases are bundled as unscored evidence; no automatic semantic grading is claimed. Approval rejection/approval file behavior, MCP capstone, Python 3.12/macOS execution, restart restoration in a live host, workspace file preservation after reset, and clean course completion have not been exercised. Progress reset is per lesson; copied project-ID collision handling remains open. The dependency requirements are direct pins/ranges, not a full cross-platform hash lock. The existing `meteorjson` Windows Application Control block remains an execution blocker. Consequently M4 is implemented in part and **not yet accepted as complete**.

**Remaining M5 requirements after M4 closure:** clean Windows/macOS VSIX install and accessibility review, dependency/licence/security review, full locks, CI matrix, package asset scan, documentation and product-owner sign-off. First close the M4 live/course-flow gaps above; then review the M4 boundary before M5.


### M4 live follow-up � 14 December 2026

`npm.cmd run test:integration` passed in the VS Code 1.150.0 extension host outside the restricted command sandbox (exit 0). A fresh disposable course 1.0.4 project was created under `extension/` and used for Python checks with the author's existing Python 3.14.8 venv. Lesson 08 ran and printed North 120/+20, South 80/-10; `tests/test_core.py` passed (8/8). The first graph run found a real mismatch: bundled Lesson 10 still used the simplified North/South fixture, so `tests/test_graph.py` failed 1/4 on Bengaluru routing. Lesson 10 was replaced with the author's tested graph implementation in both project and reference assets. The rerun passed 4/4 and showed Bengaluru corrective and Mumbai standard routes. Lesson 12's MCP subprocess returned Bengaluru revenue 310000, target 330000, variance -20000. A capstone workflow with a deterministic fake LLM and real local MCP subprocess exercised rejection and approval: rejection returned no report path, approval wrote exactly one local report with those verified figures. The disposable project was removed after inspection.

These are live local Python/MCP checks, **not** live Ollama or OpenRouter model tests. The Python run used an existing external 3.14 venv rather than an extension-created 3.12 project venv. The extension-host smoke test covers activation and content commands, not the new progress/assessment command flow. The M4 exit gate therefore remains open for those end-to-end UI and provider checks; M3 live provider testing also remains pending. The prior status note about the `meteorjson` block described an earlier venv/device state; this Python 3.14.8 venv successfully imported and ran LangGraph in this follow-up.

### M3/M4 live Ollama Lesson 03 finding � 14 December 2026

The product owner ran `lessons.l03_api` in the 1.0.4 project at `D:\Viveka\tests\5` with `qwen3.5:4b`; the OpenAI-compatible request timed out (`APITimeoutError`, exit 1). Local Ollama `/api/tags` was reachable and listed `qwen3.5:4b`. A short eight-token OpenAI-compatible probe replied in 29 seconds. The exact lesson prompt returned through the compatible endpoint in 73 seconds once, but a repeat Python run timed out at its 120-second limit. A 64- or 128-token cap returned empty content with `finish_reason=length`; it is not a valid lesson fix. The same prompt through Ollama's native `/api/chat` with `think:false` returned a substantive one-sentence answer in 2.6 seconds. A Python OpenAI SDK request with `extra_body={'think':False}` still returned empty content at the cap, so that compatibility-path flag has not been shown effective. This is a live local Ollama model behavior finding, not a validated solution for all lessons. The first sandboxed Python retry also failed writing the project trace because the test project is outside the agent workspace; a subsequent allowed retry confirmed the actual model timeout. No student source file or security setting was changed. OpenRouter live testing remains pending.

### M4 lesson interface follow-up � 14 December 2026

**Scope:** Implement the existing section 6 lesson UI so students can use visible controls instead of repeatedly opening the Command Palette. The lesson view now uses a theme-aware, narrow-width webview with objectives, prerequisites, steps, starter files, expected behaviour, Markdown body, progressive hints, assessment status, provider summary, run count/result, course percentage and previous/next navigation. It exposes buttons for project setup, environment/provider setup, source, Run, Stop, checks, assessment, completion, reference, artifacts and confirmed reset with backup. Unavailable actions are disabled in the pane. The course tree adds Continue Learning and course progress in the view title plus an inline Run action on lesson rows. Commands remain registered and enforce their own trust/project checks; the pane uses only a fixed action allowlist. Course overview remains in the native Markdown preview. The renderer has raw HTML disabled, a restrictive CSP and manifest-validated YouTube links. ADR 0003 records this accepted M1 rendering deviation.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `courseTree.ts`, `extension.ts`, `extension/package.json` and lockfile, `extension/src/test/suite/index.ts`, `extension/README.md`, `docs/adr/0003-m4-lesson-action-pane.md`. Added pinned markdown-it 14.1.0 and `@types/markdown-it` 14.1.2. npm install reported nine dependency advisories (eight moderate, one high); review remains for M5.

**Actual checks:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (20/20); `npm.cmd run test:integration` passed in the VS Code 1.150.0 extension host outside the command sandbox (exit 0). The host test checks new command registration and generated lesson HTML, including disabled Run without a project and escaped raw HTML. No visual/manual click-through in a live F5 window has been completed; action message routing and narrow-width/light-dark appearance need manual verification. Live Ollama Lesson 03 timeout and OpenRouter pending tests remain unchanged. M4's full course-flow exit gate remains open.

### M4 three-column sidebar follow-up � 14 December 2026

The product owner supplied an SVG layout with course navigation on the left, native source editor/terminal in the centre, and a Lab Guide on the right. The lesson guide was changed from an editor WebviewPanel to a registered `WebviewView` in the Viveka view container. Opening a lesson focuses the guide and leaves the editor area for student code. Students can move Lab Guide to VS Code's Secondary Side Bar; VS Code remembers their view placement. The extension does not force a global workbench layout. The guide retains the M4 controls, manifest-driven content, CSP and command allowlist. No Mock LLM, Agent Inspector, cost claim or placeholder learning path was added from the visual mockup.

`npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit` (20/20) and `npm.cmd run test:integration` (VS Code 1.150.0, exit 0 outside the command sandbox) passed after the sidebar change. A new assertion that the lesson creates no webview editor tab was added after that integration run and needs the final host rerun. Manual F5 placement and narrow-width inspection remain open. Live provider testing status is unchanged.

**Final sidebar host check:** Re-ran `npm.cmd run test:integration` after adding the no-editor-webview-tab assertion. VS Code 1.150.0 extension host passed, exit 0. The test confirms opening a lesson does not create a webview editor tab. The visual move to the Secondary Side Bar remains a manual check.

### M4 guided project setup and left-panel controls � 14 December 2026

The Setup view was added to the Viveka activity panel with expandable Python Environment and LLM Provider groups. Individual rows retain Select Python, Prepare Environment, Check Environment, provider selection, SecretStorage key setup, model selection, connection test and optional local embeddings. Setup controls were removed from each lesson guide. `viveka.guidedSetup` is available from the Setup view title and Command Palette.

After `Create Project`, the extension records only the new project ID as a pending setup marker and opens the new folder. On activation in that trusted matching project, it offers guided setup; merely opening the folder does not probe Python or execute code. If accepted, a modal confirmation precedes interpreter discovery and venv installation. The first compatible discovered interpreter is selected (discovery prefers Python 3.12, then newer versions); setup and diagnostics run in sequence. Failure stops the flow and shows diagnostics. After success, the learner chooses Ollama or OpenRouter, supplies a personal key only for OpenRouter, selects a model, and separately confirms a potentially billable connection test. Existing commands remain available. The pending marker is cleared after the offer, so declining does not cause repeated prompts; Guided Setup can be started later from the left panel.

**Changed files:** `extension/src/ui/setupTree.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/extension.ts`, `extension/package.json`, `extension/src/test/suite/index.ts`, `extension/README.md` and this status. **Actual checks:** compile passed; lint passed; unit tests passed (20/20); extension-host smoke passed on VS Code 1.150.0 outside the sandbox (exit 0), including setup tree shape and command registration. A full visual wizard run in a newly created project, including dependency installation and live provider call, remains to be manually verified. The previous live Ollama Lesson 03 timeout is unresolved; guided setup does not imply that lesson execution works. M4 remains open for review.

## M4 Setup feedback follow-up � 16 December 2026

**Selected scope:** Improve the existing M4 Setup view and live feedback after the product owner reported that actions looked idle until completion. The native Setup tree now shows a five-step count, stage-specific theme icons and descriptions for interpreter, environment, provider, model and connection. Running operations show a spinning icon; failures remain visible as needs-attention states. Optional OpenRouter key and embedding items have separate icons.

**Execution feedback:** `liveOperation` opens the Viveka Labs Execution channel at the start, keeps a VS Code progress notification active and appends a heartbeat every 15 seconds when a subprocess or provider call is quiet. Environment checks emit each result to the log immediately instead of accumulating all results before display. Guided setup no longer clears installation output after diagnostics. Python subprocesses use unbuffered output, and pip progress bars are disabled to keep line-oriented logs readable. The existing explicit setup and remote-call confirmations remain.

**Changed files:** `extension/src/ui/setupTree.ts`, `extension/src/extension.ts`, `extension/src/runtime/python.ts`, unit and extension-host tests, `extension/README.md`, and this status. **Actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (21 tests, 0 failed/skipped); `npm.cmd run test:integration` passed in VS Code 1.151.0 host outside the command sandbox (exit 0). The host test checks count and running icon; a unit test checks streaming of a missing-venv diagnostic. A long live dependency installation and visual F5 inspection have not been repeated after this change. M3 live provider testing and the full M4 course-flow exit gate remain open.

## M4 Setup visual design follow-up — 16 December 2026

The product owner supplied a Setup sidebar reference image. The Setup TreeView was replaced with a theme-aware Webview View containing a five-step progress bar, separate Python and LLM cards, actionable interpreter/environment/diagnostic rows, provider and model selectors, connection status, key management, an optional embeddings disclosure, Guided Setup, and View live output. The selectors still invoke native Quick Picks; no mock LLM, secret display, fake progress or hardcoded model was introduced. The Setup view is responsive to narrow widths and uses escaped state, a restrictive CSP and a fixed command allowlist. ADR 0004 records the UI decision.

**Files:** `extension/src/ui/setupTree.ts`, `extension/src/extension.ts`, `extension/package.json`, `extension/src/test/suite/index.ts`, `docs/adr/0004-m4-setup-visual-view.md`, this status. **Actual results:** compile passed; lint passed; unit tests passed (21/21); extension-host smoke passed on VS Code 1.151.0 outside the command sandbox (exit 0), including generated progress-bar and action markup. The exact light/dark appearance and button click-through still need a visual F5 check. The prior live Ollama Lesson 03 timeout and M4 end-to-end course gates remain open.

## M4 inline Setup selection follow-up — 16 December 2026

The product owner reported that provider/model Quick Picks at the top of the editor move focus away from Setup. The Setup webview now contains actual provider and model select controls. Model options are loaded only on user action and are fetched through the existing Ollama/OpenRouter providers; a submitted model ID is accepted only if it belongs to the currently loaded provider list. Python discovery/selection, masked OpenRouter key entry and optional local embedding-model selection are also available in the Setup view. The key is stored in SecretStorage and is never rendered back into HTML. The guided flow now stops after successful Python checks and directs the learner to the inline provider/model controls, rather than opening provider/model Quick Picks. Existing Command Palette commands remain as fallbacks. The explicit connection-test consent remains.

**Files:** `extension/src/ui/setupTree.ts`, `extension/src/extension.ts`, `extension/src/test/suite/index.ts`, `extension/README.md`, this status. **Actual checks:** compile passed, lint passed, 21 unit tests passed, and extension-host smoke passed on VS Code 1.151.0 outside the sandbox (exit 0). The host test verifies provider/model select markup, available model options, and absence of old panel Quick Pick buttons. Live sidebar click-through, model loading and focus behavior need manual F5 verification; no Ollama or OpenRouter live inference was run in this change. The prior Lesson 03 timeout remains open.

## M4 automatic local Setup discovery — 16 December 2026

The product owner requested that Find Python and Load available models not be mandatory clicks. When the Setup view becomes visible, the extension now probes interpreters only for a trusted, matching Viveka project and selects the first compatible interpreter if none is selected. It attempts a local Ollama model list when Ollama is selected; if no provider was chosen and local Ollama responds, it selects Ollama and shows the installed models. Changing the inline provider to Ollama also loads models automatically. The old buttons are labelled Refresh Python and Refresh models for retry. No environment installation, lesson execution, model inference, or remote OpenRouter request is started by this discovery. The chosen chat model remains a student selection.

**Files:** `extension/src/ui/setupTree.ts`, `extension/src/extension.ts`, `extension/src/test/suite/index.ts`, `extension/README.md`, this status. **Actual checks:** compile passed, lint passed, unit tests passed (21/21), extension-host smoke passed on VS Code 1.151.0 outside the sandbox (exit 0). The host test checks the automatic-state labels and retry actions. Automatic discovery in a real trusted project and live Ollama model-list behavior remain to be visually checked in F5; no live inference was run. Lesson 03's prior timeout remains unresolved.

**Automatic discovery follow-up:** Reopening Setup retries the local Ollama list. When Ollama is unavailable and no provider is selected, the connection returns to Not tested instead of remaining at Listing models. Overlapping local model-list requests share one request; switching to OpenRouter while one is pending does not replace its model choices. Reopening Setup also retries Python discovery when the previous attempt failed or found no compatible interpreter; a successful discovery for the same project is not repeated, and a manual interpreter choice made during discovery is not overwritten.

**Actual checks after the follow-up:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (21 tests, 0 failed/skipped); `npm.cmd run test:integration` passed in the VS Code extension host (exit 0). Automatic discovery inside a real trusted project and live Ollama model listing were not observed in an F5 session; no live inference was run. The earlier Lesson 03 timeout and M4 end-to-end gates remain open.

## Setup panel render fix — 16 December 2026

**Scope:** Product-owner reported that the SetUp panel failed to render its components.

**Root cause:** `SetupPanel.refresh()` only invoked the `onRefresh` callback (`autoSetupChoices`) and never wrote `view.webview.html`. The webview therefore stayed empty.

**Fix:** `SetupPanel.refresh()` now renders the full HTML document from `snapshot()` using `renderSetupHtml` with a fresh nonce, matching the pattern used by `CoursesPanel` and `LessonPanel`. The constructor now takes `(state, onAction, onVisible?)`; `autoSetupChoices` is wired as the `onVisible` callback so Python and Ollama discovery runs when the Setup view becomes visible. Removed the broken `onRefresh`/`maybeRefresh` indirection. Also added a content security policy meta tag to the Lab Guide fallback HTML.

**Changed files:** `extension/src/ui/setupTree.ts`, `extension/src/ui/lessonPanel.ts`.

**Commands and actual results (from `extension/`):** `npm run compile` passed. `npm run lint` passed. `npm run test:unit` passed (25 tests, 0 failed/skipped). `npm run test:integration` passed (exit 0) in the VS Code 1.151.0 host.

**Unverified:** Visual rendering of the Setup panel in a real VS Code sidebar was not checked by hand.

**Next recommended step:** Open the extension in the Extension Host and confirm the Setup view shows its Python, provider and model sections, and that the Lab Guide view loads lesson content.

## Courses panel section accordion removed — 16 December 2026

The top-level "Courses" section toggle was removed. The Courses title is now a static label and the course list is always visible. Course cards remain collapsible. `CoursesViewOptions` no longer carries `sectionOpen`; callers and tests were updated.

**Changed files:** `extension/src/ui/coursesView.ts`, `extension/src/ui/coursesPanel.ts`, `extension/src/test/unit/coursesPanel.test.ts`, `extension/src/test/suite/index.ts`.

**Actual checks:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed (25 tests, 0 failed/skipped).

## Default lesson on course open — 16 December 2026

`viveka.openCourse` now opens the in-progress lesson after showing the course overview. If no lesson is in progress, it opens the first lesson. Added `defaultCourseLesson()` helper in `extension/src/extension.ts`.

**Changed files:** `extension/src/extension.ts`.

**Actual checks:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed (25 tests); `npm run test:integration` passed (exit 0).

## Lesson source opens with lesson — 16 December 2026

`viveka.openLesson` now opens the lesson's first starter source file in the editor when a valid project is available, in addition to showing the Lab Guide.

**Changed files:** `extension/src/extension.ts`.

**Actual checks:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed (25 tests); `npm run test:integration` passed (exit 0).

## M5 Release candidate — 16 December 2026

Implemented release packaging and documentation for Viveka Labs v0.1.0. Added extension icon, MIT licence, changelog, package metadata and VSIX packaging. Updated .vscodeignore. Created docs/release-readiness.md with acceptance checklist, test results, security audit summary, cross-platform status, known defects and blockers.

**Changed files:** `extension/package.json`, `extension/.vscodeignore`, `extension/LICENSE`, `extension/CHANGELOG.md`, `extension/media/viveka.png`, `docs/release-readiness.md`, `docs/development-status.md`.

**Actual checks:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed (25 tests, 0 failures); `npm run test:integration` passed (exit 0); `vsce package` produced `extension/viveka-labs-0.1.0.vsix` (96 files).

**Known limitations:** live LLM and macOS/Linux validation not performed; visual F5 check not performed; Python not installed in this environment.

## Packaging dependency fix — 16 December 2026

The installed VSIX failed to activate because runtime dependency `ajv` was excluded. The extension is now bundled with esbuild (`npm run bundle`) so `ajv` and `markdown-it` are included in `out/extension.js`. `npm run package` runs compile, bundle and vsce.

**Changed files:** `extension/package.json`, `extension/.vscodeignore`.

**Actual checks:** `npm run compile` passed; `npm run bundle` passed; `npm run package` produced `extension/viveka-labs-0.1.0.vsix` (96 files); VSIX installed successfully in VS Code.
## LG0 Lab Guide audit — 16 December 2026

**Selected milestone:** LG0. Read the Lab Guide requirements and design README, inspected the interactive preview source and mockup catalogue, and audited M0–M4 integration points, current Webviews, manifest, runner, Python instrumentation, usage, and trace artifacts. The audit and migration decision are in `docs/viveka-lab-guide-design/LG0-audit.md`; this is the only changed implementation artifact for LG0. No application behavior changed.

**Actual baseline commands from `extension/`:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (25/25); `npm.cmd run test:integration` compiled, then failed before extension activation because Electron could not read its cached VS Code host under the Windows sandbox ACL. This is an environment blocker, not an extension-host assertion result. The host smoke test must be rerun in a compatible environment before the next milestone's regression gate is considered passed. No screenshot was generated because LG0 has no changed UI; LG1 needs screenshots against the guide, video, ready, narrow, and light-theme references.

**Unresolved:** legacy Python trace rows do not establish directed correlated calls; Python is unavailable on this machine for real-runtime trace validation; M3 live provider and M4 full-course verification remain open. **Next recommended milestone:** LG1 after the extension-host environment is repaired, retaining the existing course navigation and runner.

## LG1 Lab Guide shell — 16 December 2026

**Selected milestone:** LG1. The existing `viveka.lessonGuide` WebviewView is contributed once in a native Secondary Sidebar Lab Guide container, while Courses and Setup stay in the left Viveka activity container. `viveka.openLabGuide` focuses the view. ADR 0005 records the VS Code minimum bump from 1.100 to 1.106. The existing `viveka.runLesson` command and `PythonRuntimeProvider` remain the only run path.

The lesson panel now uses the supplied compact sidebar palette, spacing, section headers and 16:9 video treatment. Video Tutorial, Guide and Execution Flow are conditional, independently collapsible sections. Existing bundled lessons show Guide only because none declares video or instrumented execution. Optional manifest fields add `kind`, `video` and `execution` without changing legacy records; unsafe video paths/URLs and invalid simulator capability are rejected. External video opens only through the existing host validation; bundled local video uses a checked resource path and bounded media CSP, with an unavailable-asset message. Guide Markdown remains HTML-disabled. A failed guide load shows an escaped error and Retry. Selection revision prevents a slower lesson content read from replacing a later selection. Section expansion persists across same-lesson refreshes; scroll position is saved in Webview state. For an explicitly execution-enabled lesson, accepted Run opens Flow once; no bundled lesson currently meets that condition. No illustrative trace, cost, or graph is rendered.

**Changed files:** `extension/package.json`, `extension/package-lock.json`, `extension/src/content/catalogue.ts`, `extension/src/extension.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/catalogue.test.ts`, `extension/src/test/unit/labGuide.test.ts`, `extension/src/test/suite/index.ts`, `docs/adr/0005-lg1-secondary-sidebar.md`, and this status. **Actual checks:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed (27/27). `npm.cmd run test:integration` passed in VS Code 1.151.0 when executed outside the restricted command sandbox; it checks activation, guide command, conditional markup and no editor-tab guide. The standard restricted invocation still hits the pre-existing Electron AppContainer ACL error.

**Visual gate and deviations:** The design's native title is supplied by VS Code rather than repeated in HTML. Existing lesson metadata lacks a module label and difficulty, so the header does not invent them. The design mockups contain video and trace examples absent from the reviewed bundled course. A separate interactive development host did not appear through the local Windows UI automation surface; no production screenshot or pixel comparison was captured. The UI automation observed only the user's ordinary VS Code window, so it is not evidence of right-side rendering or 240 px behavior. AT-01/02/03/04/21/30 have code/host assertions where noted, but manual placement, click-through, local media playback, light/high-contrast and width checks remain open. **LG1 visual acceptance remains unverified; do not proceed to LG2 on a claimed full LG1 gate.**

**Final verification follow-up:** After moving Run into the sticky lesson header and adding the escaped guide-load error state, compile, lint, and all 27 unit tests passed again. The extension-host test passed again (exit 0). An additional test-host run held the window open briefly and also exited 0. Windows automation listed that development host, but its screenshot API rejected the target as an owner mismatch; the attempted capture produced no image. The temporary capture delay was removed from the test source. Visual comparisons are therefore still outstanding.

**LG1 video validation follow-up — 16 December 2026:** The product owner reports validating LG1 except video. Added a reviewed external YouTube tutorial, “OpenAI Function Calling | LLM Tools Essentials,” to Lesson 05 Tool calling in `extension/resources/courses/agentic-ai/course.json`. The URL was checked through web search before adding it. The existing host-validated Open video action opens YouTube on click; external playback is intentionally outside the Webview, with no autoplay or iframe. Added a manifest test asserting the video metadata matches the allowlisted URL. Compile and lint passed; unit tests passed (28/28); extension-host integration passed on VS Code 1.151.0 (exit 0, outside restricted sandbox). Actual user click-through and playback remain to be checked by the product owner. The video is a third-party tutorial rather than Viveka-produced course content; replace it if a course-owned lesson video is published.

**LG1 in-panel video follow-up — 16 December 2026:** At the product owner's request, Lesson 05 now declares an `approvedEmbed` video. The Video Tutorial section offers Play in panel, which creates a sandboxed 16:9 YouTube privacy-enhanced iframe only on explicit click. The iframe is removed on collapse or lesson rerender. The Webview CSP permits only the exact `www.youtube-nocookie.com` frame origin for this approved lesson; Open on YouTube remains a host-validated fallback. The manifest parser requires a valid 11-character YouTube video ID and HTTPS host for `approvedEmbed`. No new dependency or video service was added. Compile and lint passed, unit tests passed (28/28), and VS Code 1.151.0 extension-host integration passed (exit 0). Actual iframe playback in the product owner's VS Code installation is still a manual check; YouTube may disallow a particular video's embedding.

## LG2 implementation — 16 December 2026

**Selected milestone:** LG2 — Canonical trace store, runner/SDK adapters, lifecycle/errors, secure bridge.

**Implemented:** Pure TypeScript trace contracts, normalizer, in-memory TraceStore, JSONL tailer; runner run IDs and lifecycle finalization; Python core/agent versioned event emission; unit tests.

**Actual checks:** `npm run compile` passed; `npm run test:unit` passed (33/33); `npm run test:integration` passed (exit 0, VS Code 1.151.0).

**Unresolved:** No Python interpreter available for real-runtime trace validation (AT-26/AT-27). Flow rendering remains for LG3.

## LG3 implementation — 16 December 2026

**Selected milestone:** LG3 — Communication map, visited paths, counters, replay, inspector, error card.

**Implemented:** Lab Guide Execution Flow now renders a component communication map with SVG edges, channel state colours, replay controls, step counter, current interaction, inspector and error count. Host pushes trace snapshots/batches and handles resync. Unit/integration tests pass.

**Actual checks:** compile, lint, unit (33/33), integration (exit 0).

**Unresolved:** Real trace visual validation blocked by no Python; advanced grouping, summary views remain LG4; usage LG5.

## LG4 implementation — 16 December 2026

**Selected milestone:** LG4 — Grouped and chronological summaries, navigation, scalable grouping.

**Implemented:** Summary tab now has Grouped and Chronological views over normalized interactions. Rows jump replay to the selected step. Paging limit 100. Compile, lint, unit (33/33), integration (exit 0) passed.

**Unresolved:** Real trace validation blocked by no Python; grouping depth/group drill-down remain basic.

## LG5 implementation — 16 December 2026

**Selected milestone:** LG5 — Usage normalization, per-call and aggregate cost, versioned pricing.

**Implemented:** Usage tab shows run totals, coverage, per-model attempts/tokens, and estimated USD cost using a bundled versioned pricing registry. Pure cost and usage modules added. Compile, lint, unit (33/33), integration (exit 0) passed.

**Unresolved:** Registry contains synthetic fixture rates only; production rates need official verification. Real provider usage validation blocked by no live provider.

## LG6 implementation — 16 December 2026

**Selected milestone:** LG6 — Capstone simulator, baseline/optimized comparison, export, release QA.

**Implemented:** Capstone-only Enterprise Simulator added to Usage tab, gated by lesson.execution.simulatorEnabled. Inputs calculate monthly requests, attempts, cost per attempt, monthly/daily/annual totals. Capstone manifest entry marked kind=capstone with execution enabled. Compile, lint, unit (33/33), integration (exit 0) passed.

**Unresolved:** Export is currently copyable textarea report; no file export command. Real runtime and visual gates remain unverified.

## Icon rendering fix — 16 December 2026

**Scope:** Fix mojibake in the lesson webview caused by double-encoded UTF-8 icon and separator characters.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/extension.ts`.

**Actual results:** Replaced mojibake sequences with `▷`, `↗`, `⌄`, `›`, `·` and `…`. Compile, lint, unit tests (33/33) and integration tests (exit 0) passed.

## Lab Guide basic design alignment — 16 December 2026

**Scope:** Align the lesson panel with the reference mockup (`docs/viveka-lab-guide-design/mockups/01-learning.png`).

**Implemented:**
- Header now shows a module/lesson or capstone label, duration with clock icon and a compact secondary Run button.
- Video, Guide and Execution Flow accordions use SVG chevrons and section icons.
- Guide body uses Learning objective, Implementation numbered steps, Observe hint callout, Expected outcome, wide Run lesson button, compact resources and a collapsed Lesson tools & assessment area.
- Footer shows the known provider status and Viveka Labs.
- Added optional `difficulty`, `moduleLabel` and `lessonLabel` lesson metadata fields; absent fields are omitted.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/content/catalogue.ts`, `docs/development-status.md`.

**Actual results:** Compile, lint, unit tests (33/33) and integration tests (exit 0) passed. Visual match in the Extension Development Host was not viewed.

**Unresolved:** Lesson content has no difficulty/module values, so the header currently shows `LESSON NN`. Visual check of the updated panel and fixed icons remains open.

## View container ID fix — 16 December 2026

**Scope:** Fix two VS Code notifications on extension load: invalid view container `id` containing a dot, and the Lab Guide view falling back to Explorer.

**Changed files:** `extension/package.json`, `extension/src/test/unit/labGuide.test.ts`, `docs/development-status.md`.

**Implemented:** Renamed the secondary sidebar container ID from `viveka.labGuide` to `viveka-labGuide` in the container declaration, the views map and the manifest unit test. View ID `viveka.lessonGuide` is unchanged.

**Actual results:** Unit tests (33/33) and integration tests (exit 0) passed. Opening the Extension Development Host to confirm the notifications are gone was not checked.

## OpenRouter model loading diagnostics — 16 December 2026

**Scope:** OpenRouter "Refresh models" showed no logs and could stay on "Loading models...".

**Changed files:** `extension/src/extension.ts`, `docs/development-status.md`.

**Implemented:** Inline model loading now writes start, key presence, result count, timing and error text to the `Viveka Labs Execution` output channel (never the key value). A 20 second deadline rejects a hanging request and clears the loading state with a visible error. Results that arrive after the provider changed are ignored, and a finally guard resets loading if the action ends without a result.

**Actual results:** Compile, lint and unit tests (33/33) passed. A direct Node call to the OpenRouter model endpoint returned 473 models in about 1 second from this machine. The VS Code webview action itself was not run live, so the original stall cause is not confirmed.

## Provider transport bypass — 16 December 2026

**Scope:** OpenRouter model loading timed out after 20 seconds inside the Extension Development Host.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/extension.ts`, `extension/src/test/unit/provider.test.ts`, `docs/development-status.md`.

**Implemented:** Provider calls and the local embedding test now use `node:http`/`node:https` through `nodeFetcher` instead of the extension host global `fetch`. VS Code replaces global `fetch` in extensions; that path hung and did not honor the abort signal in the reporter's profile. `nodeFetcher` honors the abort signal, has a socket timeout and maps HTTP status without following redirects. Added a unit test with a local HTTP server.

**Actual results:** Compile, lint, unit tests (34/34) and integration tests (exit 0) passed. Live compiled `OpenRouterProvider().listModels('test-key')` returned 473 models in 494 ms via `nodeFetcher`. The sidebar button was not clicked in a real VS Code window after the change.

## IPv4 and DNS diagnostics — 16 December 2026

**Scope:** OpenRouter loading still timed out after the Node transport change.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/extension.ts`, `docs/development-status.md`.

**Implemented:** `nodeFetcher` now requests IPv4 only (`family: 4`). Inline OpenRouter loading resolves `openrouter.ai` with `dns.lookup` before the request and logs the addresses or a DNS timeout. The existing 10-second abort and 20-second outer deadline remain.

**Actual results:** Compile, lint, unit tests (34/34) and integration tests (exit 0) passed. The user must restart the Extension Development Host and send the new output lines.

## OpenRouter proxy transport � 16 December 2026

**Scope:** OpenRouter model loading still timed out. The reported DNS lookup succeeded, while a plain direct HTTPS probe also timed out.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/extension.ts`, `extension/package.json`, `extension/package-lock.json`, `docs/development-status.md`.

**Implemented:** HTTPS provider requests use the VS Code `http.proxy` setting, falling back to `HTTPS_PROXY` or `https_proxy`. The proxy agent dependency is pinned at 7.0.6. Removed the preliminary DNS and HTTP/HTTPS probes that delayed model loading and could hang independently of the model request. Logs identify proxy versus direct transport without printing the proxy URL or credentials. Ollama remains local and direct.

**Actual results:** `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (34/34). A live VS Code OpenRouter request through the user's network was not available to verify. If both the VS Code setting and proxy environment variables are empty, the extension still attempts direct HTTPS; the reported direct HTTPS timeout may persist until a reachable proxy is configured or network access is restored.

**Next recommended step:** Restart the Extension Development Host and retry Refresh models. If the output says `direct HTTPS` and still times out, configure VS Code `http.proxy` with the network's proxy URL, then retry.

**Follow-up, 16 December 2026:** The next user retry reported `direct HTTPS` and the outer 20-second timeout. Windows proxy settings and WinHTTP showed direct access; no proxy environment variable was set. A shell connectivity check could not connect to `openrouter.ai:443` from this sandbox (curl reported `Bad access`), so network reachability in the user's VS Code process remains unverified. The Node transport now rejects immediately on AbortSignal instead of waiting for a socket error, and the Setup view explains direct HTTPS timeout with a proxy/connectivity action. Added an in-flight abort unit test. Compile, lint and unit tests passed (35/35). Live OpenRouter loading remains blocked pending a reachable route or proxy in the user's environment.

## Windows curl model-list transport � 17 December 2026

**Scope:** The user's VS Code terminal returned HTTP 200 from `curl.exe -I https://openrouter.ai/api/v1/models`, while the extension-host Node HTTPS model request still timed out. The Setup webview already uses `postMessage` and `onDidReceiveMessage`; its start log confirms delivery to the extension host.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/extension.ts`, `extension/src/test/unit/provider.test.ts`, `docs/development-status.md`.

**Implemented:** On Windows, the default OpenRouter model-list request uses `curl.exe` with a fixed argument list and no shell. The SecretStorage key is sent through curl's stdin configuration as an Authorization header; it is not placed in command arguments, URLs, logs, or the webview. Output is size bounded, the process has connect and total timeouts, and cancellation kills it. Other platforms and injected fake transports retain the Node path. Setup logs the selected model transport.

**Actual results:** `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (36/36). A local HTTP server test verified that curl sends the Authorization header and preserves 200/401 status. A live OpenRouter model-list call from the Extension Development Host was not run; the user needs to restart that host and retry Refresh models. The separate OpenRouter inference path still uses Node HTTPS and may have the same network issue if model loading succeeds.

## OpenRouter connection-test transport � 17 December 2026

**Scope:** After Windows curl made model fetching work, the OpenRouter connection test still timed out after 10 seconds because inference continued through Node HTTPS.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/test/unit/provider.test.ts`, `docs/development-status.md`.

**Implemented:** Default OpenRouter inference on Windows now uses the existing curl transport. The fixed chat-test JSON body and Authorization header are passed through curl's stdin configuration; neither appears in process arguments, URLs, logs, or the webview. Curl configuration quotes and escapes the JSON body. The existing fake-fetcher path for unit tests remains available.

**Actual results:** Compile, lint and unit tests passed (37/37). A local HTTP server verified POST method, JSON Content-Type, exact body with escaped quotes/newline, Authorization header, and parsed response. Live OpenRouter inference was not run; the user should restart the Extension Development Host and retry Test Connection. A model can still reject a test request for capability, availability, rate or credit reasons; this transport change addresses the observed timeout path only.

## OpenRouter HTTP error visibility � 17 December 2026

**Scope:** With the curl inference transport, Test Connection reached OpenRouter in about one second but showed only a generic provider error.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/test/unit/provider.test.ts`, `docs/development-status.md`.

**Implemented:** Provider errors now include the numeric HTTP status without logging the response body or key. HTTP 400 and 422 are classified as rejected requests, while 401/403, 402, 404, 429 and server errors retain their existing categories. This reveals whether the selected model or request is rejected, credentials or credits are involved, or the provider failed.

**Actual results:** Compile, lint and unit tests passed (37/37), including status classification checks. Live status is still unknown; restart the Extension Development Host and retry Test Connection to capture it. Do not claim the selected free model works until that test succeeds.

## OpenRouter chat-model diagnostics � 17 December 2026

**Scope:** Live model loading worked. Connection tests returned HTTP 400 for `scaledown/toolcall-fast:free` and `google/lyria-4`, and a response with no chat text/tool call for `~recursive/flint-latest:free`.

**Changed files:** `extension/src/providers/provider.ts`, `extension/src/test/unit/provider.test.ts`, `docs/development-status.md`.

**Implemented:** The response parser now detects an OpenRouter error object even with HTTP 200 and distinguishes empty chat output from successful text/tool output. It does not display the raw provider message, which could include request content or secrets. The test prompt still checks text chat and does not assert support for audio or tool-only models.

**Actual results:** Compile, lint and unit tests passed (38/38). The new tests cover top-level and choice-level error objects and empty output. Live success with a general text chat model remains unverified. OpenRouter documents ScaleDown Toolcall Fast as requiring supplied tools and returning only tool calls; Lyria 4 is a music/audio model. The selected Flint response shape cannot be identified from the logged output alone.

## Lessons 01�07 Execution Flow visibility � 17 December 2026

**Scope:** The product owner ran Lessons 01�07 successfully but saw no Execution Flow section in the Lab Guide.

**Changed files:** `extension/resources/courses/agentic-ai/course.json`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/catalogue.test.ts`, `docs/development-status.md`.

**Implemented:** Enabled the existing Execution Flow and Usage UI for Lessons 01�07 in the bundled manifest. The reported project already contains versioned trace files with component, channel, invocation, interaction and usage events, confirming the capture path was active; the section was hidden solely by manifest metadata. The flow map now gives an honest empty-state message when a run emits no instrumented interactions, as may happen for the provider setup lesson.

**Actual results:** `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (39/39). A unit test verifies the first seven manifest entries enable flow. The Extension Development Host UI was not inspected live after this change. The current TraceStore is in memory, so previously captured files are not replayed automatically after restarting; rerun a lesson to populate the visible flow. Lesson execution exit 0 remains distinct from an assessment pass.

## Execution Flow rendering repair � 17 December 2026

**Scope:** The product owner supplied `D:\Viveka\tests\Debug-1.mp4`. Around 8 seconds the Lesson 03 graph appears while the section still says Ready; around 13 seconds it disappears after task completion. Lesson 05 repeats the same initial/brief graph behavior around 33�36 seconds. The graph also draws request and return arrows through node centers, and Usage remains hidden.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/trace/tailer.ts`, `extension/src/extension.ts`, `extension/src/test/unit/trace.test.ts`, `extension/src/test/suite/index.ts`, `docs/development-status.md`.

**Implemented:** Webview ready messages now include the current lesson ID, so the extension's existing message validation accepts them and restores the selected run snapshot after every rerender. Incoming trace messages are checked against the displayed lesson. The section status follows the run; Usage is shown when enabled. Flow arrows attach to node edges with separate request/return lanes and more vertical spacing. Task completion now drains the final trace file chunk before finalizing the run and sends a final snapshot. Added a final-flush unit test and an extension-host HTML assertion for the ready message.

**Actual results:** `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (40/40). `npm.cmd run test:integration` could not launch VS Code: Electron reported an ACL denial for its cached `.vscode-test` install (AppContainer package SID present, ALL APPLICATION PACKAGES read entry absent; exit 2147483651). No ACL or sandbox security setting was changed to bypass this. Live visual verification in the Extension Development Host remains needed, including Lesson 03 completion and Lesson 05 tool flow.

## Lesson-scoped trace persistence and snapshot fix � 17 December 2026

**Scope:** After the rendering repair, a completed graph remained visible but lost call counts and other data. Reopening a lesson did not restore previous diagrams. The product owner requested the trace lifecycle in `docs/viveka-lab-guide-design` and lesson-specific local trace files.

**Changed files:** `extension/src/trace/persistence.ts`, `extension/src/extension.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/trace.test.ts`, `docs/development-status.md`.

**Implemented:** The host now sends normalized events rather than `StoredEvent` wrappers in every snapshot; live batches already used normalized events, so final snapshots no longer erase the map/call counts. New runs write a versioned start event to `.viveka/traces/<lessonId>/<runId>.jsonl`, append actual runner completion, and retain the existing validated/redacted live tailing path. Opening a lesson reloads up to ten of its latest run files into the canonical host store and restores the selected diagram, summary, and usage without a new run. A small run selector permits switching among saved runs. The legacy `artifacts/trace.jsonl` remains untouched because its unversioned rows lack reliable run/lesson correlation and cannot safely reconstruct directed flow. Existing flat `.viveka/traces/<runId>.jsonl` files from before this change likewise lack durable lesson identity and are not auto-assigned to a lesson.

**Actual results:** Compile, lint and unit tests passed (42/42). Tests cover two lesson-scoped run files surviving a fresh store, status and event restoration, and rejection of a file claiming another lesson. Extension-host visual testing remains blocked by the previously recorded Electron ACL denial; no security setting was changed. Manual verification: run Lesson 03 once with this build, wait for completion, reopen it and restart the Extension Development Host; verify call count, diagram, usage and run selector. Previously produced unassigned flat files require a new run to enter the lesson-scoped history. Local files are retained; only the newest ten per lesson are loaded into memory, so disk retention is not yet bounded.

## Lab Guide visual alignment — 17 December 2026

**Selected scope:** Align the existing Execution Flow, Summary, Usage, error, and capstone simulator screens with mockups 03–10, using the existing run and trace data.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `docs/development-status.md`.

**Implemented:** Flow nodes are interactive and show call totals; arrows now use execution-state-colored arrowheads. The current interaction card, chronological and grouped summary rows, usage totals, captured error card, and capstone simulator results use compact mockup-inspired layouts. Summary rows show component labels and jump to the selected Flow step. Captured error text is escaped before insertion. No fixture trace or synthetic pricing was added to production.

**Actual results:** `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (42/42). The Extension Development Host was not visually inspected in this session; earlier status records its Electron ACL launch blocker. Manual review at 240, 360, and 420 px remains needed.

**Unresolved:** The current trace topology and lesson data do not yet expose the full mockup request/return graph or branch hierarchy. Replay currently ends at the last interaction without a separate final cursor state. Grouped summary uses the available parent invocation or source ID, and simulator still uses the existing user-entered rate workflow. These require the remaining LG3–LG6 interaction and data work; the visual alignment here does not establish their acceptance gates. Next: complete LG3 graph/replay projection, then LG4 grouped summary and LG5/LG6 usage and simulator behavior.

## Synthetic Lab Guide design previews — 17 December 2026

**Selected scope:** Let the product owner review mockup-inspired Flow, Summary, Usage, error, multi-agent, and capstone states before changing live trace collection.

**Changed files:** `extension/src/ui/previewTraces.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/previewTraces.test.ts`, `docs/development-status.md`.

**Implemented:** Added five bundled synthetic scenarios with directed channels and observed interaction rows. The Execution Flow section has a Design preview selector and an explicit synthetic-data banner. Preview selection stays in the webview only; it does not enter the canonical trace store, local run files, provider usage, progress, or assessment. Selecting Actual lesson runs restores the latest real snapshot. The capstone scenario shows the simulator for review even when opened from a regular instrumented lesson.

**Actual results:** Compile and lint passed; unit tests passed (44/44), including fixture topology checks and error/return assertions. Extension Development Host visual verification remains pending because this session did not launch it. The previews are design fixtures, not evidence that the runner captures these events. Next: product-owner visual review, then instrument real request/return, branch, error, and usage data.

## Flow replay preview correction — 17 December 2026

**Scope:** Product-owner screenshot showed the synthetic replay at 0/6 with grey paths, a sparse graph, and controls unlike mockup 03.

**Changed files:** `extension/src/ui/previewTraces.ts`, `extension/src/ui/lessonPanel.ts`, `docs/development-status.md`.

**Implemented:** Replay fixture now contains all eight reference interactions and opens at interaction 6 with replay pinned, so the current model request is active while earlier channels remain visited. Preview Flow uses compact equal-width tabs, a replay heading and counter, component-specific labels, a scrubber, stronger active-node styling, and orthogonal request/return paths. Its run header uses a mockup-style run number and duration. Actual lesson traces remain separate from these synthetic states.

**Actual results:** Compile, lint, and unit tests passed (44/44). Live Extension Development Host visual comparison has not been run; the screenshot supplied by the product owner was the observed baseline. Next: reopen Flow replay at the same sidebar width and compare the resulting screenshot with mockup 03, then refine any measured spacing or routing differences.

## Multi-agent preview layout correction — 17 December 2026

**Scope:** Product-owner screenshot showed Supervisor beside both workers and Shared LLM beside the APIs, compressing the synthetic multi-agent graph relative to mockup 06.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `docs/development-status.md`.

**Implemented:** The synthetic multi-agent preview now has four measured HTML ranks: User; Supervisor; Sales and Inventory agents; Sales API, shared LLM, and Inventory API. The bottom row stays in that order with one logical shared model. Preview opens at interaction 13/18, highlighting Inventory Agent → Shared LLM while showing earlier paths. This fixture-specific placement does not change real-trace topology or claim that production grouping is implemented.

**Actual results:** Compile, lint, and unit tests passed (44/44). Extension Development Host visual verification at the product owner's width remains pending. Next: compare the revised screenshot against mockup 06 and tune spacing if necessary.

## Multi-agent grouped summary preview — 17 December 2026

**Scope:** Product-owner screenshot showed the synthetic multi-agent summary grouped by sender rather than the hierarchy in mockup 07.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/previewTraces.test.ts`, `docs/development-status.md`.

**Implemented:** The synthetic multi-agent grouped view now presents user request, supervisor, parallel Sales and Inventory branches, child model/API calls, observed request and return replay links, branch completion, and final response. Sales starts expanded; Inventory starts collapsed; both can be toggled. The preview pairs are validated against the synthetic interaction sequence. Actual lesson runs continue to use their existing grouping until real parent/branch trace relationships are available.

**Actual results:** Compile, lint, and unit tests passed (44/44). The revised grouped view has not been visually inspected in the Extension Development Host. Next: compare at the product owner's sidebar width and refine spacing from the resulting screenshot.

## Single-agent grouped summary alignment — 17 December 2026

**Scope:** Product-owner screenshots showed the Flow completed preview still grouped interactions by sender while the multi-agent preview used hierarchical call cards.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/previewTraces.test.ts`, `docs/development-status.md`.

**Implemented:** Synthetic single-agent previews now use the same summary structure: user request, Agent Orchestrator model/tool call cards with observed request and return step links, and final response when observed. Partial error previews show an unobserved return explicitly rather than inventing one. The test verifies the fixture request/return pair positions. Actual lesson run grouping is unchanged pending real parent/invocation relationships.

**Actual results:** Compile, lint, and unit tests passed (44/44) before the added pair assertion; the final unit run is recorded in the command output for this change. Extension Development Host visual verification remains pending.

## Summary default tab selection — 17 December 2026

**Scope:** Opening Summary first rendered Grouped content without highlighting the Grouped button.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `docs/development-status.md`.

**Implemented:** Main Flow/Summary/Usage tab switching now changes only main-tab classes, preserving the nested Grouped/Chronological selection. Grouped remains the initial visible and selected subview.

**Actual results:** Compile, lint, and unit tests passed (44/44). Extension Development Host visual verification remains pending.

## Chronological summary visual alignment — 17 December 2026

**Scope:** Product-owner screenshot showed compact two-line text rows for the multi-agent Chronological summary, differing from mockup 08's actor chips, directional arrows, and row spacing.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `docs/development-status.md`.

**Implemented:** Chronological rows now use global two-digit ordinals, separate source and destination actor chips, request/return symbols with distinct colors, and a readable action line with model/API call ordinal when derivable from observed requests. Rows remain buttons that jump to the corresponding Flow step. The view shows interaction count and observed order for synthetic previews. No synthetic interaction is added to actual runs.

**Actual results:** Compile, lint, and unit tests passed (44/44). Extension Development Host screenshot comparison remains pending; exact VS Code theme and font rendering may differ from the reference PNG.

## Capstone Usage and simulator preview alignment — 17 December 2026

**Scope:** Product-owner screenshot showed the synthetic capstone preview as a dense metrics card and form, with an exposed report textarea, unlike mockup 10.

**Changed files:** `extension/src/ui/previewTraces.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/previewTraces.test.ts`, `docs/development-status.md`.

**Implemented:** The capstone design preview now uses synthetic 2,500-token / $0.00900 usage totals, separate invocation cards, a reference-rate note, and a capstone simulator with baseline/optimized controls, six prominent assumptions, live calculation, and a projected monthly cost card. The report textarea is absent from the preview. Preview title and duration reflect the illustrative capstone and restore when returning to actual lesson runs. Synthetic pricing is explicitly labelled; no provider call or billing is implied. The actual capstone simulator keeps its existing advanced fields and report workflow.

**Actual results:** Compile, lint, and unit tests passed (45/45). The generated webview script also parsed successfully in a local Node smoke check. Extension Development Host visual verification remains pending.

## Lesson actions in header and automatic next lesson — 17 December 2026

**Scope:** Product owner asked to remove the Lesson tools & assessment section, move Open source, Stop run and Mark complete to the top Run location, and open the next lesson after Mark complete.

**Changed files:** `extension/src/ui/lessonPanel.ts`, `extension/src/extension.ts`, `extension/src/test/suite/index.ts`, `docs/development-status.md`.

**Implemented:** The Lesson tools & assessment section is removed from the lesson panel. Run, Open source, Stop run and Mark complete are now icon buttons in the lesson header with accessible labels and tooltips. Previous lesson and Next lesson buttons are removed from the panel; their commands stay available in the command palette. `viveka.markComplete` now opens the next lesson in course order after saving completion. The extension-host smoke test now asserts the header actions and the absence of the old section and navigation buttons.

**Actual results:** `npm run compile`, `npm run lint` and `npm run test:unit` passed (45/45). `npm run test:integration` was not run in this session, so the updated extension-host assertions and header layout are not yet verified in the Extension Development Host.

**Next recommended step:** Run the extension-host smoke test and check the header icon buttons visually in the side bar.

## LG2 trace capture repair — 19 December 2026

**Selected milestone:** LG2 capture and lifecycle. Existing Lab Guide preview work and unrelated edits were preserved.

**Changed files:** `extension/src/trace/{store,normalizer,persistence}.ts`, `extension/resources/courses/agentic-ai/project/viveka/core.py`, `extension/src/extension.ts`, and `extension/src/test/unit/trace.test.ts`.

**Implemented:** Unknown run IDs and cross-lesson start events are rejected instead of being assigned to the selected lesson. Unsafe source references are dropped and error metadata is redacted on ingestion. The Python emitter serializes sequence allocation and writes across threads, carries available parent and branch context, bounds and redacts strings, and omits prompt and response previews. Runner completion records an error and exit code on failure without inventing an interaction.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 47/47 before the last runner-failure test was added. `npm.cmd run test:integration` compiled, then attempted a 347.60 MB VS Code download and was stopped before host launch. `python --version` failed because the configured Python 3.15 executable is missing.

**Unresolved:** Real Python lab capture, concurrent stub execution, host UI, and screenshots remain unverified. Saved JSONL remains directly writable by editable student Python; redaction is best effort. Existing lesson wrappers do not yet establish complete parent and branch trees. LG3-LG6 acceptance gates remain open. Next: finish LG2 transport isolation and real-run verification before LG3.
**Final LG2 unit result:** `npm.cmd run test:unit` passed 48/48 after adding the runner-failure test.

## LG2 incoming trace isolation — 19 December 2026

**Selected milestone:** Continue LG2 capture and lifecycle. No LG3-LG6 work was started.

**Changed files in this continuation:** `extension/src/trace/{persistence,tailer,normalizer}.ts`, `extension/src/extension.ts`, and `extension/src/test/unit/trace.test.ts`. Earlier unrelated lesson-header and design-preview edits remain untouched.

**Implemented:** Python events now enter a private temporary run file. The host normalizes and redacts accepted events before appending them to `.viveka/traces/<lessonId>/<runId>.jsonl`, then removes the incoming file after completion. Saved run start and runner end events are ingested into the same host store. A runner task-start failure now closes the trace and cleans up its incoming file. The normalizer redacts component, channel, interaction, usage and correlation metadata. Tests cover credential-shaped content in the incoming file, sanitized saved history, reload, and cleanup.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 50/50; `git diff --check` passed with line-ending warnings only. `py -0p` failed because the Python launcher is unavailable. The extension-host test was not repeated after the previous VS Code runtime download blocker.

**Unresolved:** A real Python lab and error path, concurrent stub process, host UI, and screenshots remain unverified here. The Python process can read its temporary transport path, so it is not a security boundary against deliberately hostile editable code. Existing wrappers still lack full parent/branch invocation instrumentation; this LG2 acceptance criterion is open. Next: complete that instrumentation and run real local capture once Python is available, then review LG2 before LG3.

## LG2 agent correlation and bounded tailing — 19 December 2026

**Selected milestone:** Continue LG2. The observed `run_agent` call now emits a lesson-program-to-agent invocation and an actual return only when the function returns. Nested model and tool starts inherit its parent invocation through `ContextVar`; model/tool returns carry invocation and attempt IDs. Exceptions end the agent attempt without fabricating a return. This covers the current sequential agent wrapper; parallel workflow nodes still need explicit branch ownership.

**Changed files in this continuation:** `extension/resources/courses/agentic-ai/project/viveka/{agent,core}.py`, `extension/src/trace/tailer.ts`, and `extension/src/test/unit/trace.test.ts`.

**Verification:** `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 51/51 including a 1.35 MB incoming-stream drain test; `git diff --check` passed with line-ending warnings. No Python interpreter or `py` launcher is available, so Python syntax, real lesson execution, provider-free stub execution, and the extension-host UI remain unverified. No live provider call was made.

**Remaining LG2 gate:** Instrument graph branch ownership and test actual Python emission and failure/cancellation with a local stub when Python is available. LG3-LG6 remain unstarted in this request.

## LG2 Python verification correction — 19 December 2026

**Correction:** Python is installed. `python3.14` runs Python 3.14.8 at `C:\Users\pamru\AppData\Local\Python\pythoncore-3.14-64\python.exe`. The plain `python` alias resolves to a broken 3.15 entry, and `py` is not on PATH. Earlier entries saying no Python interpreter was available were incorrect. This local check does not establish the reviewed Python 3.12 venv required for student runs.

**Changed files:** `extension/src/test/python/trace_stub.py` and `extension/src/test/unit/trace.test.ts`.

**Verification:** The provider-free Python stub executed the actual bundled `core.py` and `agent.py` wrappers with two concurrent agent calls and one failing call. It emitted 70 versioned events, including 3 agent starts, 7 child starts, 4 reported usage updates and 2 failed attempts. Assertions checked unique event IDs, consecutive producer sequence, run identity, child parent IDs, observed agent returns, and errors. The TypeScript round-trip test then normalized those events, saved them, reloaded history and verified counts/status. `npm.cmd run test:unit` passed 52/52; `npm.cmd run lint` passed. OpenAI and pytest are absent in this interpreter, so this was a local stub, not a live provider or full course environment test.

**Extension host:** An explicit attempt using the installed VS Code 1.151.0 executable failed before tests because Electron's sandbox cannot read its install directory ACL (`ALL APPLICATION PACKAGES` read permission missing). No ACL or sandbox setting was changed. Host UI and screenshot checks remain blocked in this environment.

**Remaining LG2 scope:** Direct graph workflow branch ownership, reviewed Python 3.12 venv lesson run, and host visual checks. LG3-LG6 remain at their review boundary.

## LG2 tracing implementation and manual handoff — 19 December 2026

**Selected milestone:** LG2 capture and lifecycle. This iteration implements observed graph node, direct sales/MCP, and retrieval calls; model calls use the actual current node as caller. `observed_call` carries invocation, attempt, parent, optional branch, and causal context through Python `ContextVar`. A normal return produces a return interaction; an exception ends the attempt without fabricating a return. LangGraph's human approval interrupt is deliberately not treated as a failed call.

**Changed files in this iteration:** `extension/resources/courses/agentic-ai/project/viveka/{core,workflow}.py`, `extension/src/test/python/{graph_trace_stub,run_course_checks}.py`, and `docs/viveka-lab-guide-design/LG2_MANUAL_TEST_CASES.md` (alongside the previously recorded LG2 trace edits and tests). Existing unrelated working-tree edits were preserved.

**Actual verification:** `python3.14 extension/src/test/python/trace_stub.py` passed with 104 observed events, 3 agent calls, 9 child calls and 2 failed attempts. The graph stub passed in the existing course dependency environment with 49 events, 5 observed graph nodes and 2 child calls. Deterministic bundled course pytest tests passed 12/12 from a disposable copy using the existing course venv. `python3.14 -m py_compile` passed for changed Python modules. `npm.cmd run test:unit` passed 52/52, `npm.cmd run lint` passed, and `git diff --check` found no whitespace errors. No paid provider or Ollama request was made.

**Manual verification:** Follow `docs/viveka-lab-guide-design/LG2_MANUAL_TEST_CASES.md`. The VS Code extension-host test could not launch due the installed VS Code Electron directory ACL; no sandbox or ACL change was made. The tests above verify the producer and host trace pipeline but do not prove the UI layout or a live provider run. LG3-LG6 projection, summaries, usage and simulator acceptance remain separate milestones.
**Contract note:** Causal event ID lists are supported by the TypeScript schema but the Python wrappers in this increment emit parent and branch IDs, not causal event ID lists.

## LG3 real trace replay projection — 19 December 2026

**Selected milestone:** LG3 Communication Flow, replay, inspector and error state. This is the first LG3 increment; LG4-LG6 were not changed.

**Changed files:** `extension/src/trace/projection.ts`, `extension/src/ui/lessonPanel.ts`, and `extension/src/test/unit/projection.test.ts`. Previous LG2 and unrelated working-tree edits were preserved.

**Implemented:** A pure visible-interaction projection treats each observed `invocation.started` as its outbound request and each recorded `interaction` as its own return/handoff/signal. It does not invent a User → Agent edge. Replay and Summary now consume that sequence, so the actual Lesson 05 saved run projects four requests plus four observed returns. Channel state derives from event prefix, in-flight attempts, recorded failure, recovery and final cursor. Completed runs have a separate final cursor without a lingering active path. The actual map places the observed Lesson program above Agent. Node counts use logical invocation IDs and the current card shows a call ordinal; the inspector shows attempt status. The error card follows replay prefix rather than future events.

**Verification:** `npm.cmd run test:unit` passed 57/57 and `npm.cmd run lint` passed. Tests cover eight-step simple flow, overlapping shared-model calls, failed request with no observed return, retry recovery, final channel state, and script embedding. Projection of the product owner's actual saved Lesson 05 file produced 8 visible steps in the order lesson→agent, agent→LLM, LLM→agent, agent→tool, tool→agent, agent→LLM, LLM→agent, agent→lesson. The saved file itself contains 31 lifecycle/discovery/usage events. VS Code host visual verification remains blocked by the installed Electron ACL, so rendered geometry and keyboard behavior need manual review.

**Remaining LG3:** Complete large-graph grouping and drill-down, full invocation details and source navigation, replay playback controls, diagnostic-only navigation, and theme/narrow-width UI review before declaring the LG3 exit gate met. Next milestone after LG3 review is LG4 summaries.

## LG3 replay, grouping, inspector and error continuation — 19 December 2026

**Selected milestone:** LG3 Communication Flow, replay, inspector and error card. Existing LG2 and unrelated working-tree edits were preserved; LG4–LG6 were not changed.

**Changed files:** `extension/src/trace/projection.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/extension.ts`, `extension/src/test/unit/projection.test.ts`, and `extension/src/test/suite/index.ts`.

**Implemented:** Pure projection now builds replay positions from observed interactions plus labelled diagnostic steps for terminal run failures or cancellations with no recorded communication; it exposes call ordinals/attempts and per-node state at the cursor. Flow replay uses these steps: completed runs end at the terminal state with no active path, pre-trace failures show a diagnostic step and no fake graph, and failed attempts remain separate from run status. Node labels show call ordinal and total started with failure badges. Replay adds Play/Pause at 900 ms, pauses on hide, manual scrub/step, run change or lesson rerender, disables auto-play under reduced-motion, and labels Return to live when pinned. Declared topology groups render as collapsible group nodes with call/failure totals, one-at-a-time drill-down, an Overview breadcrumb and boundary connections; unknown group IDs fall into Other components; more than 10 visible nodes use a compact connection list. The inspector shows each logical call, attempts, status, duration, parent/branch, sanitized input/output previews, model/usage fields, request/return step jumps and safe source links. The error card shows call/attempt context and the captured source link only when the path is relative and normalized. Host `openSource` re-resolves the stored run/event, requires workspace trust and uses `safeProjectFile` before opening the editor at the captured line. CSS adds focus styles, group and connection styles, narrow-width stacking and reduced-motion handling.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 62/62, including F04 step 6/final/backward channel states, F08 overlapping shared-model calls with four ordinals, failed request with and without an observed return, retry recovery, pre-trace failure and cancellation diagnostics, 100 repeated calls, and embedded-script parsing. A one-off Node check rendered Lesson 05 with a vscode stub and parsed the 86,954-character flow script successfully. `npm.cmd run test:integration` resolved VS Code 1.151.1 and started a 347.60 MB download; it was stopped at the 90-second timeout before host launch. The earlier installed-runtime Electron ACL block remains unresolved.

**Unresolved:** The Flow grouping, replay playback, inspector, error card and source navigation have not been viewed or clicked in a live Extension Development Host. Visual checks at 240, 360 and 420 px, dark/light/high-contrast themes and keyboard operation remain open. No real Python lesson trace or live provider run was exercised in this turn; the provider-free Python stub and unit fixtures remain the captured-event evidence. The new extension-host assertions (replay controls, breadcrumb, connection list, embedded projection functions) are written but not executed because the host test could not launch. The LG3 exit gate is therefore **not fully verified**.

**Next recommended milestone:** Product-owner review of LG3 with a live UI check at the supported widths and themes, then reconcile the earlier LG4–LG6 increments against their remaining requirement gaps before accepting those milestones.

## LG4 summaries continuation — 19 December 2026

**Selected milestone:** LG4 Grouped and Chronological summaries. LG3 and earlier LG5–LG6 increments were preserved; LG5 and LG6 were not changed.

**Implemented:** Pure `summaryModel` and `chronologicalRows` in `extension/src/trace/projection.ts` build the Grouped tree from observed `parentInvocationId`/`branchId` links, keep unmatched parents at root with an explicit `parent-not-captured` marker, mark overlapping siblings `parallel` only when causal or branch context exists and otherwise `unknown`, expose per-call attempts, observed request/return step links, subtree call/interaction counts, failed-attempt counts and partial-trace state. User request and final response rows appear only when a captured user interaction exists; interactions with no known invocation go to `Unassociated interactions`; terminal failures without interactions go to `Run diagnostics` with their replay step. `chronologicalRows` keeps global observed order and replay step numbers, call ordinals, attempt numbers, branch, duration and error detail. The actual-run Summary tab now renders the grouped tree with expandable invocations and attempts, capped indentation, root/deep default expansion, preserved expanded state per run, bounded rendering (50 roots/children per page, 20 attempts) and the chronological view with component, branch, error and model-call filters, Details toggle, `N of M interactions`, trace-quality notice and `Load more` paging (100 rows per page). Summary rows jump to the matching Flow step, set the selected component and reveal the component's group when one exists. Existing synthetic design previews were left unchanged.

**Changed files:** `extension/src/trace/projection.ts`, `extension/src/ui/lessonPanel.ts`, `extension/src/test/unit/projection.test.ts`, `extension/src/test/suite/index.ts`, `docs/development-status.md`.

**Commands and actual results:** `npm.cmd run compile` passed; `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 67/67, including F04 tree/attempt/step links, F08 18-interaction branch membership and shared-LLM ordinals, retry as one logical call with two attempts, unmatched/diagnostic rows, unknown concurrency, deep nesting, cycle safety, a 300-call history and the embedded-script check. A one-off Node check parsed the full Lab Guide script (116,493 chars) with a stubbed `vscode` module. The extension-host integration test was not run because of the known Electron/ACL and VS Code download blockers.

**Unresolved:** The Grouped and Chronological views, filters, Load more, Details toggle, jump-to-Flow and group reveal were not clicked in a live Extension Development Host. Visual review at 240, 360 and 420 px, dark/light/high-contrast themes and keyboard access remain open. No real Python lesson trace was exercised; the evidence is synthetic fixtures and unit tests. LG4 acceptance is therefore **not fully verified**.

**Next recommended milestone:** Product-owner review of LG4 in a live host, then reconcile LG5 usage/cost and LG6 capstone simulator against their remaining gaps, one milestone at a time.

## LG5 usage normalization and cost, LG6 capstone simulator — 20 December 2026

**Selected milestones:** LG5 LLM usage/cost and LG6 capstone simulator. Earlier LG2–LG4 increments were preserved.

**Changed files:** `extension/src/usage/usage.ts`, `extension/src/cost/simulator.ts`, `extension/src/cost/pricing.ts`, `extension/src/extension.ts`, `extension/src/ui/lessonPanel.ts`, `extension/resources/courses/agentic-ai/project/viveka/core.py`, `extension/resources/pricing/registry.json`, plus related tests.

**Implemented:** Usage normalization now validates finite non-negative integer token counts, flags subset/total inconsistencies, excludes invalid counts from aggregates, derives total tokens only from compatible input/output counts, maps latency from invocation completion when usage lacks it, and carries billing buckets. The capstone simulator now treats zero-volume scenarios as zero variable cost while retaining per-request cost only when a priced row exists, derives project identity for exported reports, shows projected token totals, and keeps observed usage immutable. Host-side simulator export validates capstone capability and workspace trust.

**Commands and actual results:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed 80/80. `npm run test:integration` launched the VS Code host but failed on the existing Lab Guide script marker assertion `id="play-step"`; this is unrelated to LG5/LG6 calculation logic. Live provider and real Python runtime validation were not run.

**Unresolved:** Integration host assertion needs separate triage; live provider/OpenRouter and real Python trace verification remain unverified; UI visual checks at 240/360/420 px and keyboard/accessibility review remain open.

**Next recommended milestone:** Product-owner review of LG5/LG6, then release QA and documentation handoff.

## LG2/LG3 lesson trace coverage repair — 21 December 2026

**Scope:** Lessons 08–14 and 09a did not show Execution Flow in the Lab Guide. Root cause: their bundled `course.json` entries had no `execution` block, so the panel hid the section and skipped loading saved traces. Lessons 08, 10 and 12 also emitted no Python trace events because their code called no instrumented wrapper.

**Changed files:** `extension/resources/courses/agentic-ai/course.json`, `project/viveka/core.py`, `project/lessons/{l08_database,l09_embeddings,l10_graph,l12_mcp}.py`, matching `reference/` lesson files, `extension/src/test/unit/catalogue.test.ts`, this status file.

**Implemented:** Added `execution` blocks to `l08-database`, `l09-rag`, `l09-embeddings` (`usageEnabled: false`), `l10-graph`, `l11-multiagent`, `l12-mcp`, `l13-approval` and `l14-eval`. Kept course version 1.0.4 so existing 1.0.4 test projects keep their identity and can load saved traces. Added `observed_call` instrumentation to the 08 CSV lookup, 10 graph nodes and sales tool, 12 MCP fetch and sales check, and 09a embedding call; `observed_call` now labels `lesson` source as orchestrator. Replaced the catalogue test with a check that every runnable lesson enables execution flow.

**Commands and actual results:** `npm run compile` passed; `npm run lint` passed; `npm run test:unit` passed 80/80. A temporary copy of the bundled project ran l08, l10 and l12 with the existing local venv and emitted 70 events (10 invocations with parent links). No live provider or Ollama call was made. Extension-host and visual checks were not run. Existing projects keep their old lesson source copies; to get the new instrumentation for 08, 10, 12 and 09a, create a new project or copy from the bundled reference. Their existing saved traces for 09, 11, 13 and 14 will load with the manifest fix.

## LG2 trace edge-case repair — 21 December 2026

**Selected milestone:** LG2 follow-up for tool failure lifecycle and Lesson 10 branch attribution.

**Changed files:** `extension/resources/courses/agentic-ai/project/viveka/agent.py`, `project/lessons/l10_graph.py`, `reference/l10_graph.py`, `extension/src/test/python/{trace_stub,lesson_graph_trace_stub}.py`, and this status file.

**Implemented:** Unexpected tool exceptions now emit a failed tool invocation ending and propagate to the agent; no return interaction is invented. Lesson 10 records `escalate` or `normal` branch lifecycle only when that route runs, and tags its node invocation with the selected branch.

**Commands and actual results:** `npm run compile` and `npm run lint` passed; `npm run test:unit` passed 80/80. `python3.14 extension/src/test/python/trace_stub.py` passed with 123 events and four failed attempts. The local course venv ran `lesson_graph_trace_stub.py` with 46 events and two selected branches, and `graph_trace_stub.py` with 49 events. The system Python lacked `pydantic`, so graph checks used the existing course venv. No provider call or Extension Development Host check was run.

**Unresolved:** Existing student project copies need the updated source to gain this instrumentation. Live UI replay and provider behavior remain unverified. **Next recommended milestone:** LG2/LG3 host visual and interaction verification, then product-owner review.

## New-course instrumentation authoring — step 1 — 21 December 2026

**Selected milestone:** Step 1 of the product-owner-approved four-step new-course instrumentation plan: create a resumable tracker and authoring contract. Stopped at this boundary for review.

**Changed files:** `docs/course-instrumentation-tracker.md`, `docs/course-trace-authoring-contract.md`, and this status file. No runtime or course code changed.

**Implemented:** The tracker records scope, four exit checks, current decisions, and exact resume instructions. The contract documents the existing schema version 1 event meanings, extension-owned run lifecycle, manifest and environment inputs, a minimal current-API Python example, and provider-free validation expectations. It labels the reusable helper and validator as planned work.

**Commands and actual results:** `git status --short` showed a clean working tree before this step. Read and compared `extension/src/trace/types.ts`, `extension/src/content/catalogue.ts`, runner trace environment in `extension/src/extension.ts`, bundled `course.json`, Python producer code, and `docs/IMPLEMENTATION.md`. Documentation-only work; compile, lint, and runtime tests were not run for this step.

**Unresolved:** Shared helper extraction, Agentic AI migration, second-course proof, and new-course validation command remain pending. **Next recommended step:** Step 2, after review of the authoring contract.

## New-course instrumentation authoring — step 2 — 21 December 2026

**Selected milestone:** Step 2 of the approved four-step new-course instrumentation plan: shared Python producer. Stopped before migrating Agentic AI call sites.

**Changed files:** `extension/resources/courses/agentic-ai/project/viveka_trace/__init__.py`, `extension/src/test/python/shared_trace_helper_stub.py`, `extension/src/test/unit/{trace,catalogue}.test.ts`, `docs/course-{instrumentation-tracker,trace-authoring-contract}.md`, and this status file.

**Implemented:** Added a dependency-free, course-neutral `TraceRecorder` with schema version 1 JSONL emission, observed-call lifecycle, context accessors, worker-thread context binding, branch events, configured-key/pattern redaction, bounded payload conversion, and a write-failure counter. The existing bundled project packager includes the helper; a catalogue test verifies this. Existing `viveka.core` and lesson instrumentation remain in use until step 3.

**Commands and actual results:** `python3.14 extension/src/test/python/shared_trace_helper_stub.py` passed with 62 events, 8 calls, 3 branches, and 2 deliberate write failures. `python3.14 -m py_compile` passed for the helper. `npm.cmd run compile` and `npm.cmd run lint` passed. `npm.cmd run test:unit` passed 81/81, including the new Python helper check. No live provider or Extension Development Host run was made.

**Unresolved:** Agentic AI still uses the prior producer; behavior-preserving migration and comparison remain step 3. The helper is bundled as local Python source, not published as a distribution. A second-course packaging proof and validator command remain step 4. **Next recommended step:** Step 3 after review.

## New-course instrumentation authoring — step 3 — 21 December 2026

**Selected milestone:** Step 3 of the approved four-step plan: migrate Agentic AI instrumentation to the shared helper, then stop for review.

**Changed files:** `extension/resources/courses/agentic-ai/project/viveka_trace/__init__.py`, `project/viveka/{core,agent,workflow}.py`, `project/lessons/{l08_database,l09_embeddings,l10_graph,l12_mcp}.py`, matching `reference/` lessons, `extension/src/test/python/{trace_stub,graph_trace_stub,compare_trace_semantics}.py`, `docs/course-{instrumentation-tracker,trace-authoring-contract}.md`, and this status file. Earlier step 1/2 files remain in the working tree.

**Implemented:** `viveka.core` keeps its course-specific provider and legacy artifact functions but uses the shared recorder for canonical events. The agent uses shared invocation context; graph and lesson wrappers use the shared observed-call API. The helper exposes redacted diagnostic text, explicit invocation context for manual provider/tool events, and a run-scoped recorder. No schema change was made.

**Commands and actual results:** Captured provider-free pre-migration and post-migration JSONL traces. `compare_trace_semantics.py` matched 17 calls/123 events for the agent stub and 7 calls/49 events for the graph stub, including parent, branch, channel, return, failure and usage meaning; generated IDs, times, durations and concurrent ordering are excluded. `graph_trace_stub.py` passed (49 events), `lesson_graph_trace_stub.py` passed (46 events, two selected branches), and a local Lesson 08 run passed. `run_course_checks.py` passed 12/12 deterministic course pytest tests from a disposable copy. Python compilation passed. `npm.cmd run compile` and `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 81/81. No live provider or Extension Development Host check was run.

**Unresolved:** New student projects receive the migrated code; existing projects retain their copies until explicitly updated. The second-course fixture, authoring validator command and host view proof remain step 4. **Next recommended step:** Step 4 after review.

## New-course instrumentation authoring — step 4 — 21 December 2026

**Selected milestone:** Step 4 of the approved plan: second-course local proof and repeatable author check. The four-step local instrumentation workflow is complete; host visual verification is blocked.

**Changed files:** `extension/src/test/fixtures/new-course/`, `extension/scripts/validate_course_trace.py`, `extension/src/test/unit/newCourseTrace.test.ts`, `extension/src/test/suite/index.ts`, `docs/course-{trace-authoring-contract,instrumentation-tracker}.md`, and this status file. Earlier step 1–3 working-tree edits were preserved.

**Implemented:** Added a complete synthetic Data Basics fixture with its own manifest, lesson and exact shared-helper copy. Added a provider-free validator command for a manifest-selected reviewed module and trace lifecycle. Automated tests exercise successful and failed Python runs, normalized ingestion, saved JSONL reload, Flow replay positions and Summary results. The authoring guide now gives commands and states the limits.

**Commands and actual results:** `python3.14 extension/scripts/validate_course_trace.py extension/src/test/fixtures/new-course intro` passed (exit 0, 7 events, one call). The same command with `--module-arg=--fail --expect-failure` passed (exit 1, 6 events, one call). `npm.cmd run lint` passed; `npm.cmd run test:unit` passed 82/82, including both validator paths and trace reload/projections. `npm.cmd run test:integration` compiled and found VS Code 1.151.1, but Electron exited before test assertions: Windows denied sandbox-token access to the installed runtime directory due its ACL. No ACL or sandbox setting was changed.

**Unresolved:** `extension/src/extension.ts` still activates only the Agentic AI bundle, so the second course is proven through the packager/trace pipeline but cannot be selected in the installed extension. The new host rendering assertion and visual interaction checks have not run. Multi-course activation/project routing and environment-owned VS Code ACL repair are the next product and verification tasks; neither is silently claimed complete.

## Data Basics course visibility — 21 December 2026

**Selected milestone:** Product-owner-requested follow-up to make the new test course visible. Acceptance criteria: both bundled courses appear in Courses; Local lookup opens the Data Basics guide; project creation uses its files and identity; Agentic AI remains available; the local lesson produces a trace. Host UI observation remains a verification gate.

**Changed files:** Promoted the fixture to `extension/resources/courses/data-basics/`; updated `extension/src/{extension.ts,ui/coursesPanel.ts,ui/coursesView.ts,ui/lessonPanel.ts,test/unit/{coursesPanel,newCourseTrace}.test.ts,test/suite/index.ts}`, `extension/.vscodeignore`, `docs/course-{instrumentation-tracker,trace-authoring-contract}.md`, and this status file. Removed the test-only fixture copy.

**Implemented:** Activation discovers bundled course directories and validates each identity. The Courses view sends course identity with lesson actions, preventing cross-course routing. Lesson selection switches the content provider and local asset root. An open project selects its matching bundled course on activation; project creation uses the selected provider and manifest. Course switching waits until an active run finishes. Data Basics has one synthetic provider-free lesson and a distinct project identity.

**Commands and actual results:** `npm.cmd run lint` and `npm.cmd run compile` passed. `npm.cmd run test:unit` passed 84/84, including two-course catalogue rendering, Data Basics project identity isolation, success/error trace ingestion and reload, Flow replay, Summary, and the author validator. The Extension Development Host previously exited before assertions because of its Windows sandbox ACL; the new Data Basics selection assertions are written but have not run in a host. No paid provider or Ollama call was made.

**How to use:** Reload the Extension Development Host, open Viveka Courses, select **Data Basics → Local lookup**, then use **Create Project** in the guide. Choose an empty local folder, prepare Python, and run the lesson. **Unresolved:** live host click-through, visual review and end-to-end project run in the host remain unverified until the existing runtime ACL issue is repaired by the environment owner.

**Resume verification:** Reviewed the multi-course activation and routing diff, kept the promoted Data Basics bundle in `resources/courses`, and corrected the stale extension-host assertion that searched JavaScript for Flow HTML markup. A local Node render of Data Basics produced Flow markup and a parseable 159,193-byte script. `npm.cmd run compile`, `npm.cmd run lint`, and `npm.cmd run test:unit` passed (84/84); `git diff --check` reported no whitespace errors. The Extension Development Host remains unverified due the previously observed VS Code runtime ACL failure.
