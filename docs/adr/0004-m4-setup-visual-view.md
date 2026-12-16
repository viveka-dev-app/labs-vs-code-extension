# ADR 0004: Setup sidebar visual view

**Accepted:** 16 December 2026

The product owner supplied a visual design for Setup with a progress bar, separate Python and LLM cards, provider/model controls and an optional embeddings disclosure. The initial Setup TreeView was replaced by a small Webview View in the existing Viveka view container. This is a presentation change within M4. The existing `viveka.*` commands remain the action handlers; the webview sends only fixed allowlisted action IDs and cannot directly install packages or call providers.

The view uses VS Code theme tokens, a restrictive CSP, no remote assets or scripts, escaped state strings and no secret values. Provider and model controls launch native Quick Picks. The OpenRouter key remains in SecretStorage. Execution consent, Workspace Trust and project validation remain in command handlers. The webview is responsive in a narrow sidebar and may be moved by the learner with VS Code's view layout controls.
