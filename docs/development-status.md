# Development status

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
