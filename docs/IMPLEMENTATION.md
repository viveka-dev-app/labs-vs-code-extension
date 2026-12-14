# Viveka Labs — Product and implementation specification

**Version:** 0.1 · **Date:** 12 December 2026 · **Status:** proposed engineering baseline  
**Audience:** product owner and Codex (implementation agent)  
**Current delivery:** VS Code desktop extension (local-first MVP)  
**Working product name:** Viveka Labs

> Build the extension first. The backend, WebApp, managed LLM gateway and Agent Inspector are future phases, not dependencies of the first release. The first release must be useful with no Viveka server running.

## 1. Product context and objective

Viveka Labs is a project-based learning platform for AI engineering. Free YouTube playlists teach concepts and demonstrate complete projects. The extension provides the companion practical experience: instructions, editable starter projects, datasets, environment setup, code execution, tests and learning progress inside the student's own VS Code environment. Students own their source files and can continue working without the extension.

The first course is **Agentic AI Engineering — From Zero to Multi-Agent Systems**, using the existing Multi-Agent Sales Intelligence workspace. The author has exercised the principal course workflow using Ollama on a 32 GB MacBook Pro and OpenRouter on Windows. The Windows test used Python 3.14 and resolved a blocked `xxhash` import by reinstalling the package. The optional Ollama embeddings example failed when the local service was unavailable. Free upstream APIs have returned HTTP 429. These are observed feasibility results, not evidence of production capacity or support for every machine.

Long-term courses can cover Data Engineering, ML Engineering, RAG, Generative AI, Computer Vision, Deep Learning and MLOps. Do not encode the Sales Intelligence domain or the 15 current lessons into extension logic.

### Product principles

- **Learning by building:** short video → explanation → runnable example → editable exercise → validation → reflection.
- **Native development:** use the normal VS Code editor, terminal, debugger and Git; do not implement a new IDE or browser-based execution service.
- **Local-first:** code, Python environment, datasets, artifacts and progress stay local in the MVP. Only chosen external inference or explicit downloads use the network.
- **Content-driven:** a versioned course package describes the UI and runnable labs. A later content service can supply the same contract.
- **Provider-independent:** choose Ollama or a user-owned OpenRouter API key; do not require both. Keep API-specific details out of lesson navigation and progress logic.
- **Trustworthy learning:** distinguish demonstration, execution, test success and completed learning. Never silently rewrite student code, auto-approve a report or represent generated text as verified fact.

## 2. Scope and release boundaries

| Feature | Extension MVP (v0.1) | Later |
|---|---|---|
| Course discovery | One bundled course; optional trusted local import | Backend catalogue, entitlements |
| Lesson content | Markdown, objectives, video URL, hints, steps | Authoring portal, hosted content, localisation |
| Workspace | Copy starter project, open files, preserve edits | Download/version management, additional runtimes |
| Python | Detect Python 3.12, isolated course venv, diagnostics | Other runtimes, managed environments |
| Execution | User-initiated local commands; interactive terminal | Advanced debugging and job scheduling |
| LLM access | Ollama and BYOK OpenRouter; connection checks | Managed gateway and metering |
| Assessment | Existing deterministic tests plus explicitly scoped manual checks | Validated server-side assessment/certificates |
| Progress | Local persistent per-lesson status | Account sync, WebApp analytics |
| Traces | Existing artifacts accessible as local files | Agent Inspector, event ingestion |
| Distribution | Local VSIX and test users | Marketplace, subscription, public launch |

**Out of scope for MVP:** WebApp, Viveka authentication or subscriptions, production backend/API, central API keys, RunPod deployments, custom Mock LLM, model training, embedded video player, agent visualisation, custom chat panel, cloud Python execution, automated installation of Python/VS Code/Ollama, silent telemetry, official grading. No mock network service pretending to be a production backend. No AI assistant is necessary to use the extension.

## 3. Target users and MVP journey

Target the individual student or developer who arrives from a YouTube tutorial and has VS Code Desktop on Windows or macOS. Linux is a secondary compatibility target. VS Code Web, WSL, SSH and Dev Containers are excluded from the initial supported matrix. Aim for low hardware overhead when using hosted inference; 4–8 GB devices are a design target, not a validated minimum. Python dependencies and other applications still consume memory and disk.

1. Install the Viveka VSIX and open the Viveka Labs activity icon. See a bundled course without signing in.
2. Open its overview, prerequisites and first lesson; click **Create project** and choose a destination. Confirm the project creation and open the resulting folder. Opening a folder alone must not execute Python.
3. Select Python 3.12 (auto-detect if available, allow browsing to the executable). Click **Prepare environment** to create `.venv` and install the reviewed requirements. See progress and actionable errors. No security settings are changed.
4. Select Ollama or OpenRouter in **LLM settings**. Enter a model, and for OpenRouter enter a personal key in a masked input. Click **Test connection** with explicit consent for any billable remote call.
5. Read the lesson in a side panel or editor tab, open the video externally when a published URL exists, and open starter files in the ordinary editor.
6. Click **Run lesson**; show the selected working directory, entry point, provider and terminal. If the lesson is interactive, the learner types into the terminal (e.g. uppercase `YES` to approve a report). They can stop the run.
7. Edit the code, rerun it, run applicable tests, and tick learning tasks. Mark the lesson complete only through an explicit action after required checks. Progress survives a VS Code restart. Open the next lesson.
8. Finish the course with the capstone, inspect the local output files, and keep the project independently of Viveka.

## 4. Technical architecture

```text
VS Code Desktop
  Viveka activity bar / course tree / commands / lesson webview
                     |
              Extension host (TypeScript)
                     |
     +---------------+---------------+----------------+
     |               |               |                |
 ContentSource   WorkspaceService  RuntimeService   ProgressStore
 bundled/local   safe materialize  Python + tasks    local state
     |               |               |                |
     +---------------+------ ProviderService --------+
                                    |
                             SecretStorage (BYOK)
                                    |
                            Student Python process
                              /                 \
                Ollama loopback API       OpenRouter API
```

The extension is the orchestration layer, not the inference engine. Keep execution and provider configuration behind interfaces and inject adapters in tests. Use TypeScript strict mode, Node's supported APIs in the VS Code desktop extension host, native VS Code TreeView, a small lesson webview (HTML/CSS; React not required), and Python for student code only. Use npm with a committed lockfile, JSON Schema validation (e.g. Ajv), a Markdown renderer with raw HTML disabled plus sanitisation, and the official VS Code test tooling. Pin actual dependency versions after scaffolding and document them. Proposed baseline: Python 3.12.x, VS Code 1.100 or newer if all chosen APIs are compatible; confirm against the development environment and set `engines.vscode` accordingly. Use a supported Node LTS for development and ensure emitted code works in the selected VS Code extension host.

### Repository structure (proposed)

```text
viveka-learning-platform/
  AGENTS.md
  docs/
    IMPLEMENTATION.md
    development-status.md
    adr/                     # accepted architecture decisions
  extension/                 # extension project root
    package.json             # VS Code contributions + npm scripts
    package-lock.json
    tsconfig.json
    .vscode/                 # launch and build configs (no secrets)
    src/
      extension.ts           # activation, wiring, disposal
      domain/                # course, lesson, progress, result contracts
      content/               # manifest validation, bundled/local adapters
      workspace/             # create/open/validate project
      runtime/               # Python discovery, environment setup, runner
      providers/             # provider settings and connection diagnostics
      progress/              # persisted local records
      ui/                    # TreeView, webview, commands, status
      security/              # path/URL/trust validation, redaction
      test/                  # unit + extension-host integration tests
    media/                   # icons, CSS, local webview assets
    resources/courses/
      agentic-ai/            # catalogue and versioned course package
    schemas/
      course.v1.schema.json
    README.md
    CHANGELOG.md
    .vscodeignore
  course-authoring/          # optional; original reference workspace kept separately
```

Create only the directories needed for the active milestone. Do not scaffold inactive microservices. Never copy the author's `.venv`, traces, keys or unreviewed local data into the extension package. Keep course resources distinct from extension code; treat the original reference workspace as an input, not a production package.

## 5. Functional requirements and acceptance criteria

IDs are stable for Codex implementation and testing. `MUST` indicates MVP release criteria. Additional features require an explicit scope change.

| ID | Requirement | Acceptance criteria |
|---|---|---|
| EXT-01 | Activity bar and commands | Viveka view opens in Extension Development Host with no account/backend. Course tree shows ordered lessons and progress. Commands work from palette and tree. |
| CNT-01 | Content loading | Bundled manifest validated on load; missing/malformed/unsupported schema fails with a readable error, not extension crash. |
| CNT-02 | Lesson rendering | Title, objectives, instructions, steps, files, video link if present, expected behaviour and hints render. A second fixture course can render without changing UI logic. |
| WSP-01 | Create/open project | Copy all reviewed assets to a new folder, record package identity, open folder. Existing edits are never overwritten. Spaces and Unicode in paths work. |
| ENV-01 | Python detection | Detect supported interpreter, report actual version and executable; allow manual path. Unsupported/missing Python explains how to install/select 3.12. |
| ENV-02 | Prepare environment | Explicitly create `.venv`, install locked dependencies with visible logs, run import checks. A second invocation is safe. Failure can be retried. |
| LLM-01 | Select provider | Ollama and OpenRouter have distinct settings; user-owned keys persisted only in VS Code SecretStorage. Changing provider changes subsequent launches, not source code. |
| LLM-02 | Connection check | Display reachability, configured model and result; handle invalid credentials, missing model, 429, timeout and unsupported capability. A live paid call is explicitly initiated. |
| RUN-01 | Local execution | Run only reviewed manifest entry points in trusted course workspace using the venv Python and explicit argument array. Terminal output and final exit status visible. |
| RUN-02 | Interactive/cancel | Human approval works in terminal. Stop cancels active task; no false success after failure or cancellation; prevent overlapping Viveka tasks for one workspace. |
| ASM-01 | Validation | Launch declared pytest targets, report pass/fail/skipped accurately; preserve manual checks for LLM tasks. Nonzero exit cannot be labelled passed. For required pytest checks, inspect a generated JUnit XML result (with a unique, extension-controlled result path) and require at least one executed test and no required skips; missing/malformed result is not a pass. |
| PRG-01 | Progress | Explicit completion, persisted local per-course-version lesson status, resume and reset with confirmation. Test/run success alone does not mark learning complete. |
| SEC-01 | Trust and safe files | Restricted mode cannot install or execute; path traversal, symlink escape, unknown commands and unsafe URLs rejected. No silent network uploads or security policy changes. |
| REL-01 | Packaging | Reproducible npm build/tests, VSIX packages required course assets; install and smoke test on clean Windows and macOS VS Code. |

## 6. User interface and commands

Use native VS Code patterns. Do not require a separate full-screen UI or an account to reach a lesson. Use accessible controls, keyboard navigation, theme tokens, plain language and meaningful error messages. Avoid fixed colours and fragile layout. The lesson pane should work at narrow widths.

```text
VIVEKA LABS                       LESSON 05 — Tool calling
  Courses                         Objectives / prerequisites
    Agentic AI Engineering        Concept / watch on YouTube (if URL exists)
      [done] 01 Concepts          Steps and expected results
      [done] 02 Setup             Open files | Run lesson | Run checks
      [ ]    03 API               Hints / learner exercise / checklist
      ...                         Mark complete | Next lesson
  Environment                     -------------------------
    Python 3.12 / Ready           Native VS Code editor (student code)
  LLM provider                    Native terminal (local execution)
    OpenRouter / Configured
```

Register commands with `viveka.` IDs; titles are user-facing. All commands must validate the current workspace and permissions even when invoked directly from the palette or command URI. Disable inappropriate buttons but do not rely on UI state for enforcement.

| Command ID | Purpose |
|---|---|
| `viveka.openCourse` / `viveka.openLesson` | Navigate and render |
| `viveka.createProject` / `viveka.openProject` | Materialise a course or reopen an existing folder |
| `viveka.selectPython` / `viveka.prepareEnvironment` | Select interpreter, create environment, install/check |
| `viveka.diagnostics` | Display local environment diagnostics without credentials |
| `viveka.configureProvider` / `viveka.testProvider` | Configure and test LLM provider |
| `viveka.runLesson` / `viveka.stopRun` | Run and stop current task |
| `viveka.runChecks` | Run declared validation |
| `viveka.markComplete` / `viveka.nextLesson` | Update progress, navigate |
| `viveka.openArtifacts` / `viveka.resetProgress` | Inspect local files or reset with confirmation |

When no folder is open, course discovery must still work; guide the user to create/open a project before execution. For multiple workspace roots, prompt to select the managed root or reject with explanation in MVP. Never guess the execution root.

## 7. Content and data contract

### 7.1 Course packaging

One cumulative course project, not a duplicated project per lesson. The package contains a single `course.json`, lesson Markdown and a curated template directory. Student project contains the complete Python package, lessons, data and tests, with a shared environment. Progress is scoped to the course version and project identity. When creating another copy, the learner chooses a new destination; MVP does not merge updates into edited projects. No zip extraction from an arbitrary network source in MVP. Local imports, if enabled, require an explicit user trust decision and the same validation; shipping the bundled course alone is sufficient for milestone M1.

Example layout under `resources/courses/agentic-ai/1.0.0/`:

```text
course.json
content/l05.md
content/l05-exercise.md
project/
  viveka/         # reusable implementation
  lessons/        # entrypoints
  data/           # synthetic only
  tests/          # reviewed tests
  requirements.txt
  requirements-lock.txt  # generate only after verifying actual resolution
  .gitignore
```

Use an ordered lesson array. Course IDs and lesson IDs must be unique within scope and match `[a-z0-9][a-z0-9-]*`. Version is SemVer, `schemaVersion` is an integer. Paths are relative to their declared root, never arbitrary filesystem paths. Validate with JSON Schema plus semantic checks (uniqueness, existence, supported runtime, allowed args, containment). Reject unknown major/schema versions rather than guessing. The following is an illustrative contract, not the old course manifest or a deployed API:

```json
{
  "schemaVersion": 1,
  "id": "agentic-ai",
  "version": "1.0.0",
  "title": "Agentic AI Engineering — From Zero to Multi-Agent Systems",
  "description": "Build a multi-agent sales intelligence system.",
  "runtime": {"kind": "python", "majorMinor": "3.12", "requirements": "requirements-lock.txt"},
  "projectRoot": "project",
  "lessons": [
    {
      "id": "l05-tool-calling",
      "title": "Tool calling and function execution",
      "durationMinutes": 20,
      "content": "content/l05.md",
      "exercise": "content/l05-exercise.md",
      "videoUrl": null,
      "files": ["lessons/l05_tools.py", "viveka/agent.py"],
      "run": {"kind": "pythonModule", "module": "lessons.l05_tools", "args": [], "interactive": false, "requiresLlm": true},
      "checks": {"kind": "pytest", "targets": ["tests/test_core.py"], "required": true},
      "manualChecks": [
        {"id": "observe-tool", "label": "Observe the tool call, inspect its result, and explain the returned sales figure."}
      ]
    }
  ]
}
```

`content`/`exercise` resolve relative to package root; `files`, dependency file and test targets resolve relative to project root. Video URL can be `null` until publication; only permit validated HTTPS YouTube hosts and open externally. Module names are dotted Python identifiers; resolve them to in-project modules and restrict execution to the reviewed course entries. No manifest-supplied executable paths, shell snippets, environment variables, package indexes, command URIs or automatic activation hooks. Optional lessons and optional checks should be marked in the contract, not counted as required completion. Constrain file count, manifest size and content size. Limit arguments to reviewed literal arrays (initially no learner-supplied shell arguments).

### 7.2 Local project identity and progress

On materialisation write `.viveka/project.json` with `schemaVersion`, `courseId`, `courseVersion`, random `projectId` and creation timestamp. No secrets or absolute host paths. Validate metadata against the available package and current folder. Include `.venv/`, `.viveka/` and `artifacts/` in starter `.gitignore` where appropriate; avoid committing progress or environment metadata. Keep local progress in extension `globalState` via `ProgressStore`, keyed by project ID + course ID/version, with project-location association to detect copied IDs and offer a fresh identity. Store selected interpreter path/configuration locally, not in portable metadata. Keep secrets separately.

Progress record fields: `schemaVersion`, `projectId`, `courseId`, `courseVersion`, `lessonId`, `status` (`notStarted|inProgress|completed`), `lastRun` (`never|running|succeeded|failed|cancelled|interrupted`), `lastCheck` (`notRun|passed|failed|skipped|manualRequired`), `checkedManualIds[]`, `updatedAt`, `completedAt?`. On restart, stale `running` becomes `interrupted`. Persist only task status, not terminal content or tokens. Local status is a convenience, not proof of identity or an accredited grade. Required tests and manual checks must be satisfied before Mark Complete; for lessons with no automated validation require declared manual checks. Re-running or editing after completion should show last validation separately, not silently revoke or fabricate completion. Provide reset for the selected lesson/course with explicit confirmation.

## 8. Runtime and LLM provider specification

### 8.1 Python environment and execution

- Discover candidate interpreters using explicit executable probes (Windows `py -3.12`, `python`, selected file; macOS/Linux `python3.12`, `python3`, selected file). Capture `sys.executable`, `sys.version_info`, and platform; only execute discovery after user consent in a trusted local context. Do not interpret arbitrary shell output as commands. Prefer Python 3.12 for repeatability; Python 3.14 is not part of the supported release matrix merely because it worked on one machine.
- Run selected Python with `-m venv .venv` in the verified project root. Windows: `.venv/Scripts/python.exe`; macOS/Linux: `.venv/bin/python`. Invoke directly, so PowerShell activation/execution policy is irrelevant. Refuse an existing unexpected or invalid `.venv` and offer a documented repair/new environment; never recursively delete a user's folder silently.
- Before installation show interpreter, dependency file and intended operation. Use the venv Python with `-m pip install -r <reviewed lockfile>`. Produce tested platform-compatible locks (platform-specific if required); do not assert that a lock exists until generated. During development the original ranges can be used, clearly flagged as non-release. Check pip consistency and import `openai`, `pydantic`, `langgraph.graph`, `mcp`, `pytest`, including `xxhash` through the graph import. Diagnostics should distinguish missing package, blocked DLL and network failure. Provide reinstallation instructions rather than disabling Windows Application Control.
- Build run plans from verified module/test targets using `vscode.Task` + `ProcessExecution` with explicit `cwd` and environment; no shell interpolation. Use tasks with terminal visibility for stdin/stdout and listen for the matching task process end and task end; record actual exit code if available. Exercise cancellation and child subprocess cleanup, especially MCP; do not claim cancellation succeeded if cleanup is unknown. Use a separate bounded, no-shell child process for version probes if needed. One active setup/run/check per project; dispose listeners; avoid duplicate execution on double click. On termination of extension, do not mark outstanding tasks as successful.
- Use `python -m lessons.l05_tools` and `python -m pytest tests/test_core.py` as examples, with the absolute venv interpreter substituted. `-m` resolution uses the verified course root; protect against path/symlink escapes, but recognise that trusted Python code can perform arbitrary actions as the local user. This is not a sandbox. Never pass service secrets to untrusted code. Show which code will execute and require the student's trust and action.

### 8.2 Provider configuration (MVP)

The original workspace reads `VIVEKA_BASE_URL`, `VIVEKA_MODEL`, `VIVEKA_API_KEY` at import/client creation in `viveka/core.py`. Preserve this seam. Do not rewrite each lesson or introduce a Node inference client for ordinary lesson runs. ProviderService builds environment for the launched Python process only. Do not change the machine's global variables or write `.env` files with credentials.

| Provider | Base URL | Model | Key |
|---|---|---|---|
| Ollama | `http://127.0.0.1:11434/v1` | User-selected installed tag | Local placeholder `ollama` |
| OpenRouter | `https://openrouter.ai/api/v1` | User-selected available model ID | Personal API key from SecretStorage |

Allow only these trusted hosts (loopback HTTP for Ollama; fixed HTTPS OpenRouter origin) for the MVP; no workspace override, redirect forwarding of auth, or arbitrary remote endpoint. Store provider preference/model in extension-managed local state. The learner can change/forget their key. Mask inputs; never log credentials or show the full process environment. Build a minimal inherited environment appropriate to the OS; remove unrelated provider keys, auth tokens and conflicting `VIVEKA_*` values; inject only selected credentials and settings. For dependency install and deterministic tests omit the LLM key. A child process necessarily can read its own key, so warn users when running editable code; BYOK is a developer-mode limitation, not safe central credential distribution. Default `VIVEKA_CAPTURE=0`; full protocol capture is explicit opt-in, local and synthetic-data-only. Original code can create ordinary trace files even with capture disabled; explain that these may contain input/tool metadata. No silent failover or retries that incur unapproved spend; surface rate limits and allow manual retry/model change. Default `max_retries=0` in original code is acceptable for MVP; later bounded retry policy must be budget-aware.

Connection diagnostics: first probe the provider with a short timeout, list/check models if supported (authenticated for OpenRouter), then optionally send a minimal chat request after showing provider/model and potential cost. Handle 401/403, 404, 429, timeout and connection refusal separately. Do not mark a model as tool/JSON capable just because it returns chat. Preserve user's model choice; do not automatically depend on a named free model or guarantee zero cost. Distinguish local and remote in UI. When remote, inform the learner that prompts, supplied context and tool results may leave the machine; Python execution itself remains local.

### 8.3 Provider compatibility fixes before release

- `lessons/l02_setup.py` currently requests `/models` without an authorization header and assumes an installed model. Adapt it or provide a shared provider-aware diagnostic using the existing variables and authentication; keep the same learning goal. A hosted model list is not a local installation list.
- `lessons/l09_embeddings.py` explicitly calls Ollama `/api/embed` with `embeddinggemma`. Keep it optional/local-only in the MVP, show prerequisite diagnostics and skip explicitly if unavailable. Main RAG uses local lexical retrieval and is independent of embeddings. Later make embedding endpoint/model/auth independently configurable; do not send embedding requests to a chat endpoint.
- Review lesson and test contracts for different model behavior (tool call syntax, JSON, context limits, free upstream 429); keep provider choice configurable and manual checks explicit. No live provider calls in default unit/CI tests.

## 9. First course migration

Use the provided `Viveka_Labs_Agentic_AI_Source_Workspace.zip` as authoring input. Inspect actual files, preserve the shared `viveka` module and synthetic datasets, and create learner-facing Markdown for every lesson. The existing code is a reference solution, not necessarily a complete exercise; start with executable reference demonstrations and explicit modifications/challenges. Do not imply that simply copying and running complete code proves mastery. In future authoring, separate starter and reference solutions and add per-lesson tests.

| # | Lesson | Existing module (`python -m lessons.<module>`) | Execution / learning check |
|---|---|---|---|
| 01 | Agentic AI concepts | `l01_concepts` | Compare deterministic facts vs ungrounded LLM response |
| 02 | Setup | `l02_setup` | Provider-aware diagnostics; fix above |
| 03 | LLM APIs | `l03_api` | Ask a question; inspect response |
| 04 | First agent | `l04_agent` | Plan and observation; supported region |
| 05 | Tool calling | `l05_tools` | Correct trusted sales values; test tool roundtrip |
| 06 | Structured outputs | `l06_json` | Valid Chennai plan and invalid Delhi rejection |
| 07 | Memory/state | `l07_memory` | Recall Mumbai with context; compare without |
| 08 | Database | `l08_database` | Local deterministic query |
| 09 | RAG | `l09_rag` | Finance approval with P2 evidence |
| 09a | Embeddings (optional) | `l09_embeddings` | Local embedding service only; skip if absent |
| 10 | LangGraph | `l10_graph` | Bengaluru corrective, Mumbai standard route; no LLM needed |
| 11 | Multi-agent | `l11_multiagent` | Verified draft and pending human approval; no publication yet |
| 12 | MCP | `l12_mcp` | Local subprocess/tool returns trusted figures; no LLM needed |
| 13 | Human-in-loop | `l13_approval` | Interactive: reject and approve explicitly |
| 14 | Evaluation | `l14_eval` | Nine unscored evidence rows; learner manually reviews |
| 15 | Capstone | `l15_capstone` | Interactive verified report; optional `--mcp` variant |

For lesson 15 default to Bengaluru; use a reviewed `--region Bengaluru --mcp` variant for end-to-end MCP. Preserve uppercase `YES` semantics. All deterministic expected values come from synthetic course data: Bengaluru revenue 310000, target 330000, variance -20000, attainment 93.94%. Do not compare exact generated prose. Use structural assertions and known numerical/citation values; test missing/unknown region and no-approval paths. Existing `tests/test_core.py` and `tests/test_graph.py` are broad regression tests, not a complete mapping of checks to each lesson. For initially untested lessons, provide manual learning checks and label them accordingly. `l14_eval` exit code zero is not nine passing cases; the evidence requires grading.

Authoring template for each Markdown lesson: overview, outcomes, prerequisites, estimated duration, video link (when ready), architecture/concept, numbered steps, files to inspect, run command, expected behaviour, experiment/challenge, hints, validation, troubleshooting and next lesson. Keep content independent of provider; explain local vs remote where relevant. No fake YouTube URLs.

## 10. Security, privacy and reliability

| Risk | Required control |
|---|---|
| Execution in an untrusted workspace | Declare restricted workspace support as limited; use `workspace.isTrusted` at every execution/install handler and trust-change event. Read-only catalogue can work without trust. |
| Path traversal or symlink escape | Canonicalise roots and existing paths, validate containment, reject absolute/drive/UNC paths in content, `..`, unexpected symlinks and unsafe filesystem entries. Validate again before operations. Create only in user-confirmed new/empty destination; use staged copy with cleanup of only extension-created temporary files. |
| Malicious course content | Only reviewed bundled content initially; no manifest-defined shell, arbitrary executable or raw HTML. Sanitise Markdown, enforce webview CSP, keep scripts local with nonce if needed, restrict `localResourceRoots`, validate all webview messages, open external links only by user action. |
| Supply-chain compromise | npm lockfile and reviewed Python lock files; no arbitrary package index or automatic updates. Check provenance and dependency licences before public distribution. Future remote packages need publisher authenticity, signature and digest validation before execution. |
| API key exposure | SecretStorage only at rest, never include key in arguments, logs, URLs, files, webview or VSIX. Do not use extension-owned OpenRouter key. Editable Python processes can access injected personal key; clearly disclose. |
| Data leakage | No analytics or automatic artifact upload. Use synthetic data. Prompts submitted to OpenRouter are external requests; full traces are opt-in. Redact diagnostics and do not display raw error bodies without sanitisation. |
| Paid API abuse | BYOK only; advise personal provider limits, show potential cost, bound agent loops in existing code; no silent retries/fallback. No promise of free model availability. |
| Destructive reset | Never overwrite or delete student source, artifacts or venv without explicit separate confirmation; progress reset affects only selected records. |
| Task failure or crash | Prevent concurrent tasks, distinguish failure/cancellation/interruption; show recovery instructions. Never infer success from terminal text alone. |

MVP is a local development tool, not a sandbox or secure examination environment. Do not imply that file validation prevents trusted Python from reading files, invoking subprocesses or making external calls. Future remote content publishing and managed credentials require a separate security review.

## 11. Future platform boundaries (design now; implement later)

Keep these small seams so the MVP does not need a rewrite. Implement only the bundled/local adapters now. The following interfaces are conceptual TypeScript contracts; final types should be defined in the extension domain layer and unit tested.

```typescript
interface CourseSource {
  list(): Promise<CourseSummary[]>;
  load(id: string, version: string): Promise<ValidatedCoursePackage>;
}
interface ProgressStore {
  get(projectId: string, courseId: string, version: string): Promise<LessonProgress[]>;
  save(record: LessonProgress): Promise<void>;
}
interface RuntimeRunner {
  run(plan: ValidatedRunPlan): Promise<RunResult>;
  cancel(runId: string): Promise<void>;
}
interface ProviderService {
  describe(): Promise<PublicProviderConfig>;
  test(): Promise<ProviderDiagnostic>;
  // Secret retrieval and environment injection only inside the extension host.
  buildRunEnv(plan: ValidatedRunPlan): Promise<NodeJS.ProcessEnv>;
}
```

Do not create a generic plugin framework or abstract base class for each one-line function. A clear module boundary and one local implementation is sufficient. Avoid passing raw secrets through UI or general domain objects.

### Phase 2 — Content backend and account services

When authorised, add a remote `CourseSource`, local cache and user progress sync. Retain bundled course fallback and the existing schema. Candidate APIs (not implemented now):

| Method and path | Purpose |
|---|---|
| `GET /v1/courses` | Catalogue of published course IDs/versions and metadata |
| `GET /v1/courses/{id}/versions/{version}` | Validated manifest and content/package metadata |
| `GET /v1/courses/{id}/versions/{version}/package` | Authorised immutable signed package or short-lived download reference |
| `GET /v1/me` | Account profile and entitlements |
| `GET /v1/me/progress` | Fetch learner progress |
| `PUT /v1/me/progress/{courseId}/{version}/{lessonId}` | Idempotent versioned progress update, authenticated per user |

Use stable IDs and schema versioning; versioned packages immutable once published; handle offline mode, update prompts, progress conflicts and revoked entitlements. Do not overwrite existing projects on remote updates. Future authentication should use an approved browser-based OAuth/OIDC flow with PKCE or equivalent for a public desktop client; no embedded client secret. The existing Viveka backend technology is not assumed here: reuse it if suitable after reviewing its actual interfaces. Keep content authoring and student source separate. Do not upload code or traces unless explicitly designed and consented to.

### Phase 3 — WebApp

Purpose: course discovery from YouTube, course reading/video links, accounts, progress dashboard and eventually subscriptions. Provide an **Open in VS Code** action using a reviewed extension URI/deep link design with validated course/version parameters. Browser fallback gives installation instructions, not a broken link. The WebApp is not a browser IDE. Native VS Code remains the engineering workspace. Decide web stack and payment integration after backend design. No work on this phase until extension release is reviewed.

### Phase 4 — Viveka LLM Gateway

Centralise managed inference after BYOK MVP validation. A future OpenAI-compatible `/v1/chat/completions` interface routes to OpenRouter initially; use another provider or RunPod only after a cost/reliability comparison. Preserve `VIVEKA_BASE_URL`, `VIVEKA_MODEL`, `VIVEKA_API_KEY` in Python. Give students short-lived scoped Viveka credentials, never the upstream service key. Gateway controls authentication, per-user limits, token budgets, concurrency, timeouts, model allowlist, metering, cost controls, error handling, streaming and billing reconciliation. Keep embeddings a separate capability. Do not implement unlimited inference or assume free-tier throughput. Measure cost per successful lab, not just nominal token price. Mock LLM remains deferred; retain the provider seam for future deterministic replay.

### Phase 5 — Agent Inspector

Use existing `artifacts/trace.jsonl`, evaluation files and reports as initial evidence. Add a versioned event envelope when this phase starts: `schemaVersion`, `eventId`, `runId`, `parentSpanId?`, `spanId`, `timestamp`, `kind`, `durationMs?`, `lessonId`, `status`, redacted attributes, optional usage. Capture agent/node transitions, API calls, tool execution, retrieval, validation and human approval via application instrumentation. An API proxy alone cannot see all internal graph state. Default to local viewing; raw prompt/response capture requires consent. Visualise observable events, not claimed hidden reasoning. Trace schema/adapter should tolerate incomplete runs and unsupported fields. The existing Recorder can be evaluated for reuse; do not couple MVP to it.

Phase ordering is a proposed implementation sequence after the extension; the product owner can reprioritise backend/WebApp/gateway/inspector separately.

## 12. Implementation milestones for Codex

Each milestone is a reviewable increment, not a calendar estimate. Codex must implement only the milestone requested, run its checks, update `docs/development-status.md` and stop for review. Do not report a milestone complete if a required test has not run; mark blocked checks explicitly. Begin from the actual repository state (if empty, scaffold; if nonempty, preserve existing work).

| Milestone | Build | Exit gate |
|---|---|---|
| M0 — Foundation | TypeScript extension skeleton, F5 launch, activity bar, command wiring, build/lint/test scripts, placeholder-free bundled demo catalogue | F5 opens Extension Development Host; Viveka icon and actual fixture lesson visible; compile and smoke test pass |
| M1 — Content and project | Versioned manifest schema, Markdown lesson view, safe materialisation, local project identity, 3 initial real lessons (01, 05, 08) | Validate good/bad manifest; create project in path with spaces; preserve edited file on reopen; reject traversal; show lessons without backend |
| M2 — Runtime | Python discovery, venv setup, reviewed dependencies, task runner, stop and diagnostics | On Windows/macOS, select 3.12, prepare environment, run deterministic lesson 08; graph import checks; test failure and cancellation; no security-policy changes |
| M3 — Provider integration | Ollama and OpenRouter BYOK, masked credential storage, test connection, provider-aware lesson 02 | Run 03/05/06 with available models on both provider types; fake network tests for 401/429/timeout; no credential in logs/project/VSIX |
| M4 — Learning flow | Migrate all 15 lessons, optional embedding prerequisite, interactive approval, tests, local progress, artifact links | Complete course flow, verify required checks, persist across reload; reject/approve cases produce correct file behavior; run capstone with MCP |
| M5 — Release candidate | Docs, accessibility, hardening, CI matrix, licence review, dependency locks, local VSIX | Fresh-install acceptance on Windows and macOS; run all required tests; package scan; product owner sign-off |

### First sprint: start with M0 only

1. Inspect repository and supplied implementation specification; record assumptions and actual tools available.
2. Scaffold extension under `extension/` with TypeScript strict mode, `package.json` contribution points and `engines.vscode`, activation/disposal, F5 debug configuration and scripts.
3. Implement `viveka` activity view with a course/lesson tree backed by a small bundled JSON fixture and a lesson detail command. Include real lesson title and content, not a fake backend or hardcoded UI-specific data structures. No Python, web service or key required yet.
4. Add pure unit tests for catalogue parsing and ordering plus one extension-host test for activation/command registration (if host execution unavailable, document exact command and blocker).
5. Run build, lint and tests; document F5/manual smoke steps and actual results. Update development status. Stop before M1.

Proposed standard scripts from `extension/`: `npm ci`, `npm run compile`, `npm run lint`, `npm run test:unit`, `npm run test:integration`, `npm run package`. Define scripts in M0 as applicable; if packaging comes in M5, label it as planned, not working. Commit package lock; use `npm ci` after initial dependency selection. Package via `@vscode/vsce` at release. CI should never require an Ollama model or paid API key by default.

## 13. Testing and release checklist

### Automated tests

| Layer | Tests |
|---|---|
| Domain/content | Valid, malformed, duplicate and future schema versions; missing files; unknown module; path and URL rejection; generic second course fixture |
| Workspace | New copy, partial failure cleanup, existing edits preserved, spaces/Unicode paths, symlink/path escape, copied project ID detection |
| Runtime | Windows and POSIX path construction, interpreter selection, env assembly, concurrent start, process exit, cancellation and stale state |
| Providers | Injected fake transport and fake secret store; auth header only to expected host; success, timeout, 401, 429; no key leakage; no live call by default |
| Progress | Persist/reload, version/project isolation, explicit completion requirements, reset, skipped checks |
| Extension host | Activation with no workspace, tree/commands, restricted mode guards, open lesson/project, task result integration |
| Python course | Run `python -m pytest -q` from the isolated course root. Require graph tests to execute for release; do not silently count skipped modules as passing. |

Use temporary project roots and fake secrets in tests. Do not call real remote APIs in CI. Test fixtures must not use uploaded author traces with real keys or external user IDs. Live inference smoke tests are separately opt-in and report model, date, provider and cost if available.

### Manual acceptance matrix

| Scenario | Windows | macOS |
|---|---|---|
| Install VSIX and open catalogue offline | Required | Required |
| Create/open course in path with spaces | Required | Required |
| Missing Python gives actionable guidance | Required | Required |
| Python 3.12 venv and locked install | Required | Required |
| Run local deterministic lesson and pytest | Required | Required |
| Stop interactive or long-running task | Required | Required |
| Ollama, selected installed model | If supported on test machine; at least one live local run across matrix | If supported on test machine; at least one live local run across matrix |
| OpenRouter BYOK (explicit budget) | Required | Required |
| Bad API key and rate-limit handling | Required (fake or controlled live) | Required (fake or controlled live) |
| Human rejection / approval and MCP capstone | Required | Required |
| Progress survives restart; code preserved | Required | Required |
| Restricted mode and path/credential controls | Required | Required |

Linux smoke tests are desirable before advertising Linux support. Low-memory devices, model availability and inference limits need additional real-world validation. The MVP does not promise all model features on every provider.

### Definition of done (release)

- All MUST requirements in section 5 satisfied and mapped to evidence. All required automated tests pass and any skipped tests are listed with reasons.
- Two clean VS Code Desktop environments (Windows/macOS) install the VSIX and execute representative labs, including a hosted call, deterministic graph, approval and MCP. At least one live local Ollama path tested.
- Required dependency locks committed and installations reproduced; secret/artefact scan clean; no unused backend or placeholder UI.
- README explains setup, provider cost/privacy, trust, Windows troubleshooting, supported versions, offline limitations and recovery. Learner retains editable code and artifacts without extension.
- Product owner reviews milestone M5 before publishing. Marketplace publisher ID, brand assets, licence, pricing and terms are separate launch decisions.

## 14. Product and engineering success measures

MVP success is a completed first lab, not number of screens or installations. Record manual pilot observations: time from install to first successful deterministic lab, time to first LLM call, failed setup reasons, ability to rerun after editing, course completion and capstone correctness. Keep measurements local during MVP. Do not invent baseline conversion or performance numbers. Future analytics need an explicit consent and data-retention policy. After pilot, prioritise the largest onboarding blocker rather than new infrastructure.

## 15. Decisions and open questions

| Item | Working decision / unresolved question |
|---|---|
| Development order | Extension first; backend/WebApp/gateway/inspector later (product direction). |
| Content source | Bundle reviewed versioned local package first; remote adapter later (proposed to remove dependency). |
| Provider | OpenRouter BYOK and Ollama; no managed credit distribution or custom simulator initially. |
| Runtime | Python 3.12, one venv per cumulative project; exact locks still to generate. |
| UI | Native tree + lightweight Markdown webview; no React unless justified. |
| Progress | Local records, manual + automated evidence, no account. |
| First course | Existing Sales Intelligence examples; actual learner instructions/exercises need authoring. |
| External release | Local VSIX first; publisher ID, licensing, privacy terms and subscription model not decided. |
| Reliability | Free upstream rate limits observed; paid model choice, latency, cost and student concurrency not benchmarked. |
| Original workspace | Reviewed supplied ZIP; user's local fixes and model tags may differ. Codex should inspect the current working tree before migration. |

## 16. References for implementation

Existing inputs: `Viveka_Labs_Agentic_AI_Source_Workspace.zip`, `Viveka_Labs_Agentic_AI_Ollama_Developer_Guide.pdf` (course authoring reference), `Viveka_Recorder_v0.1.zip` (future optional recording). The original source ZIP was inspected for entry points, provider configuration, tests and the optional embedding/setup constraints. This specification does not modify the original workspace or implement the extension.

Official technical references (checked 12 December 2026; verify against selected versions when implementing):

- VS Code Extension API: https://code.visualstudio.com/api/
- Workspace Trust: https://code.visualstudio.com/api/extension-guides/workspace-trust
- Task Provider and process execution: https://code.visualstudio.com/api/extension-guides/task-provider
- Webview API and security: https://code.visualstudio.com/api/extension-guides/webview
- Extension testing: https://code.visualstudio.com/api/working-with-extensions/testing-extension
- Continuous integration: https://code.visualstudio.com/api/working-with-extensions/continuous-integration
- Packaging and publishing: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
- Codex repository instructions and planning: https://developers.openai.com/cookbook/articles/codex_exec_plans

---

**Immediate implementation directive:** Start M0, not the entire platform. Preserve the provider seam, content schema and native VS Code experience. The next milestone should be a working extension skeleton, not a service architecture diagram or a generated mock UI.
