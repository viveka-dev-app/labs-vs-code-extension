# Development status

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
