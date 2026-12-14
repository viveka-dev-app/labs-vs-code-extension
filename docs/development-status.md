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
