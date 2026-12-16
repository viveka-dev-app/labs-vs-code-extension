# Viveka Labs v0.1.0 Release Readiness

## Acceptance criteria checklist

- [x] TypeScript extension compiles in strict mode.
- [x] ESLint passes.
- [x] Unit tests pass.
- [x] Extension-host integration smoke test passes on Windows.
- [x] Bundled course loads and lessons render.
- [x] Courses, Lab Guide and Setup webviews render.
- [x] SecretStorage is used for OpenRouter keys; keys are not rendered in HTML.
- [x] Webviews use a restrictive CSP and escaped state.
- [x] Path validation and containment checks exist for project and course files.
- [x] VSIX package generated.
- [ ] Live Ollama integration manually verified.
- [ ] Live OpenRouter integration manually verified.
- [ ] macOS and Linux validated.
- [ ] Clean-profile installation manually verified.

## Automated test results

From `extension/` on Windows (Node v26.10.0, VS Code 1.151.0 host):

- `npm run compile`: passed.
- `npm run lint`: passed.
- `npm run test:unit`: passed, 25 tests, 0 failures, 0 skipped.
- `npm run test:integration`: passed, exit code 0.

## Manual test results

- Visual sidebar rendering and button click-through were not manually verified in this session.
- Python environment preparation was not live-tested because Python is not installed in this environment.

## Live LLM integration results

- Not run. Ollama and OpenRouter live calls remain opt-in and were not executed.

## Cross-platform validation status

- Windows: extension-host smoke test passed.
- macOS: not tested.
- Linux: not tested.
- Python interpreter discovery, venv paths and native dependency failures: not live-tested.

## Security audit findings

- Reviewed project creation and course loading: containment checks, symlink rejection and size limits are present.
- Webview messages are validated by type and known action sets.
- Setup and lesson HTML escape state and use a restrictive CSP.
- OpenRouter keys are stored in SecretStorage and are not rendered back.
- No backend, gateway or cloud execution code is included.
- No critical issue found in code review. Automated security scanning was not run.

## Known defects

- Lesson 03 previously showed a timeout in live Ollama testing; not retested.
- Visual rendering of Setup and Lab Guide panels still needs a manual F5 check.
- macOS and Linux are untested.

## Outstanding release blockers

- Manual clean-profile VSIX installation test.
- Live provider smoke tests on at least one supported platform.
- macOS/Linux validation if those platforms are to be advertised.

## VSIX package location

`extension/viveka-labs-0.1.0.vsix`
