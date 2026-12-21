# LG2 manual trace checks

Use a disposable Viveka project created from this build. Keep any existing student project and keys untouched. Launch the extension with F5, trust the disposable workspace, and prepare its Python environment. A local Ollama model is sufficient for the LLM cases; use OpenRouter only if you choose to make a paid request. The normal VS Code terminal remains the source of stdout and stderr.

Saved traces are under `.viveka/traces/<lesson-id>/<run-id>.jsonl` in the disposable project. Each file should begin with `run.started` and end with `run.ended`; every row should be JSON with schema version 1, a run ID, event ID, producer ID, sequence, and timestamp. The Design preview selector is synthetic and should not create a trace file.

| Case | Action | Expected evidence |
|---|---|
| 1. No fabricated run | Open a lesson, then select each Design preview without pressing Run. | Preview is labelled synthetic. No new saved trace file or progress/assessment result is created. |
| 2. Simple LLM | Run Lesson 01 with a configured local model. | A new lesson-scoped file has the runner lifecycle and observed LLM invocation, response interaction when returned, attempt end, and usage only if the provider reported it. Terminal output stays visible. No unobserved User → Agent edge appears. |
| 3. Agent and tool | Run Lesson 05 with a tool-capable local model. | The file contains a lesson-program → agent invocation; LLM and `get_sales` calls reference its `parentInvocationId`. Request and return are separate observed events. If the model never calls the tool, no tool call appears. |
| 4. Graph ownership | Run Lesson 11 with a local model. | Actual graph nodes appear as `workflow` → `node:*` calls. Planner/writer model calls use the owning node as caller and parent. Analyst sales and researcher retrieval calls are observed. An approval pause is not recorded as a failure. |
| 5. Provider failure | In a disposable project, configure an invalid local model and run an LLM lesson. | Run status is failed; the provider attempt has a captured sanitized error, and no successful return edge is invented. No API key appears in saved JSONL or Lab Guide details. |
| 6. Failure before Python emits | In the disposable project only, introduce a syntax error in the selected lesson entry point, then Run. Restore the file afterward. | `run.ended` records a runner-origin failure and exit code. There is no fabricated component or interaction. Terminal shows the Python diagnostic. |
| 7. Stop | Start a long running lesson and use Stop run. | The saved run ends as cancelled, retains events recorded before stopping, and does not become succeeded. No return appears for a call that never returned. |
| 8. Hide and reopen | Hide the Lab Guide while a run is active, then reopen it after completion. | The same run ID, events, status, and usage reappear from host state or saved history. No duplicate calls are added. |
| 9. Run and lesson isolation | Run the same lesson twice, then open a different lesson and return. Restart the Extension Development Host. | Each run has a distinct file and ID under its lesson directory; the run selector shows the right lesson history. Events from one run do not appear in another. |
| 10. Usage provenance | Compare the Usage section with `usage.updated` rows in one saved run. | Token counts appear only when provider-reported. A missing field or unknown price is shown as unavailable, not as a measured zero or invoice. Design preview `$0.00900` is never shown as live usage. |
| 11. Local stub | From the repository root run `python3.14 extension/src/test/python/trace_stub.py`, or use another installed Python 3.12+ executable. | The script exits 0 and prints event, agent, child, and failed-attempt counts. It makes no provider request. |
| 12. Graph stub | With the course dependencies installed, run `python3.14 extension/src/test/python/graph_trace_stub.py` using that environment's Python executable. | The script exits 0 and reports observed graph nodes and child tool/retrieval calls. It makes no provider request or publication. |

Record the lesson, run ID, provider/model, result, and any screenshot or sanitized trace excerpt for each case. Avoid sharing a trace before checking it for personal data: redaction is best effort and editable Python runs as your local user.
