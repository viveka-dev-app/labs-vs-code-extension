# AGENTS.md — Viveka Labs

## Mission and current scope

Build a local-first VS Code Desktop learning extension for Viveka Labs. The primary specification is `docs/IMPLEMENTATION.md` (copy `Viveka_Labs_Implementation_Spec.md` there). Read it before making architectural changes. Work on only the milestone explicitly requested by the product owner; if starting a new repository with no milestone selected, implement M0 only.

## Non-negotiable boundaries

- No backend, WebApp, hosted LLM gateway, Agent Inspector, custom Mock LLM, billing or cloud code execution in the extension MVP. Do not scaffold them in advance.
- Use native VS Code editor, TreeView, commands and terminal. Keep course content separate from UI and execution code. The first course is Agentic AI Engineering, but the extension must not hardcode domain-specific logic.
- TypeScript strict mode; npm lockfile; small composable modules; actual tests, not mocked success screens. Use verified official VS Code APIs. Choose supported versions, pin dependencies and document them.
- Student Python runs locally with a reviewed Python 3.12 venv. Preserve `VIVEKA_BASE_URL`, `VIVEKA_MODEL`, `VIVEKA_API_KEY` when implementing providers. Use Ollama and user-owned OpenRouter keys. Never embed a service key or commit secrets.
- Respect Workspace Trust and explicit execution consent. Validate paths/manifest/arguments, use direct process execution rather than shell interpolation, and never overwrite student work. Do not disable security controls to make tests pass.
- Use SecretStorage for BYOK credentials, avoid logs/URLs/webviews containing keys, disclose that editable child processes can access injected keys. No telemetry or silent upload. Use synthetic data in examples and tests.
- Default CI must not depend on paid providers or running Ollama. Report skipped/blocked tests accurately. Do not claim a feature works unless verified; distinguish test fixtures from live integration.

## Working protocol

1. Inspect current repository, existing changes and the specification. Preserve unrelated changes. If the repository differs from the proposed layout, adapt intentionally and document deviations.
2. State the selected milestone and acceptance criteria. Implement a minimal complete increment. Avoid speculative services and large unrelated refactors.
3. Add tests for meaningful success and failure paths. Run relevant compile, lint and test scripts. Review actual outputs and resolve failures when possible.
4. Update `docs/development-status.md` with date, selected milestone, requirements implemented, changed files, commands and actual results, unresolved issues, and next recommended milestone. Use `docs/adr/` for consequential accepted deviations.
5. Give a concise handoff with how to run, actual test status, known limitations and manual verification needed. Stop at milestone boundary for review. Do not publish, purchase API credits or deploy infrastructure without explicit instruction.

## First task (M0)

Scaffold `extension/` with a compilable TypeScript VS Code extension, F5 debug launch, Viveka activity bar/tree, a bundled fixture catalogue, and a lesson detail view that reads actual fixture content. Provide build/lint/unit test scripts and an extension-host activation smoke test. No Python runner or network integration yet. Record tested commands and any integration-test blocker. Refer to section 12 of the specification for the exit gate.

## Existing course source

The product owner has `Viveka_Labs_Agentic_AI_Source_Workspace.zip` or an evolved working copy. Inspect actual sources before migration, preserve user changes, exclude virtual environments and artifacts. The original setup lesson's `/models` request needs authentication support for remote providers; optional embeddings directly use local Ollama. Handle these in M3/M4, not M0. A lesson execution is not automatically an assessment pass. Local progress is not an accredited grade.
