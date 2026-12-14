# ADR 0002: M3 provider boundary

**Date:** 14 December 2026  
**Status:** accepted for M3

The extension uses a small `LLMProvider` contract for model discovery and a consented connection test. Ordinary lessons keep the author's OpenAI-compatible Python client and receive `VIVEKA_BASE_URL`, `VIVEKA_MODEL`, and `VIVEKA_API_KEY` only at approved launch. Provider and model preferences live in extension global state; the OpenRouter key lives in VS Code SecretStorage. No provider settings are added to course content or project files.

The bundled course becomes version 1.0.3 because reviewed runnable modules and assets changed. Existing version 1.0.2 projects remain untouched and cannot be silently upgraded by the M1 identity contract. To preserve M2's small Lesson 08 dataset, M3 copies the author's synthetic sales data as `data/sales_author.csv` and points the imported helper at that file. Optional Lesson 09 embeddings stay local and use an independently selected Ollama model through `VIVEKA_EMBED_MODEL`.

Provider requests use fixed origins, reject redirects, have a ten-second timeout, and make no automatic retries. Model cost and capabilities are displayed only when reported; no model is automatically substituted. Python dependency probes and deterministic runs remove inherited provider credentials. Editable LLM lessons can read their injected personal key; the run confirmation discloses this limitation.
