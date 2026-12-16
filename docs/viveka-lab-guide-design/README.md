# Viveka Labs — Lab Guide visual implementation reference

Use this pack together with `Viveka_Labs_Lab_Guide_Requirements.md` (included). The requirements document defines production behaviour; these screenshots and CSS define the visual target. If a demo interaction differs from the requirements, the requirements win. This is a visual prototype, not a replacement for the existing extension or an implementation of its trace engine.

## Start here

1. Open `preview.html` in a browser; select a screen and resize the preview. No network or package installation is required.
2. Inspect `mockups/` for the browser-rendered PNG screenshots (2x device scale; dimensions in the table below are CSS px).
3. Reuse `tokens.css` and `ui.css` as a design reference; `index.html` and `demo.js` show the structure and illustrative behaviour.
4. Implement in the actual existing Webview stack. Preserve the runtime contracts and all acceptance criteria in the requirements document. Do not copy static fixture data into production.

## Visual states

| Screenshot | State | Width × height (CSS px) | What to match |
|---|---|---|---|
| 01-learning.png | Guide expanded | 360 × 860 | Native-style header, objective, numbered steps, Observe callout, expected outcome |
| 02-video.png | Video expanded | 360 × 860 | 16:9 preview, optional duration, external fallback |
| 03-flow-replay.png | Second LLM invocation | 360 × 960 | Separate request/return channels, earlier paths green, active path blue, pending grey, call ordinal |
| 04-flow-completed.png | Completed run | 360 × 960 | All six visited channels green, no active path, final state |
| 05-error.png | Tool failed without observed return | 360 × 1220 | Failed path/node red, previous paths green, pending return grey, educational diagnostics and captured exception |
| 06-multi-agent.png | Shared LLM, call #4 | 420 × 1130 | Stable seven-node topology, distinct directions, one shared model, observed replay order |
| 07-summary-grouped.png | Grouped summary | 360 × 1140 | Branch hierarchy, expandable agents, request/return event links |
| 08-summary-chronological.png | Chronological summary | 360 × 920 | Two actor labels per row, global ordinal, vertical scrolling |
| 09-usage.png | Regular lesson usage | 360 × 860 | Run totals, coverage, individual invocation rows, precise estimated cost |
| 10-capstone-simulator.png | Capstone Usage | 360 × 1490 | Editable workload assumptions and projected monthly cost; no simulator in a regular lesson |
| 11-narrow-240.png | Narrow sidebar | 240 × 900 | Compact connections fallback; no horizontal scroll |
| 12-light-theme.png | Light theme | 360 × 960 | Equivalent semantic states using light-theme reference colours |
| 13-live.png | Running snapshot | 360 × 960 | Follow-live visual state |
| 14-ready.png | Ready | 360 × 860 | No graph before a trace is captured |
| 15-summary-full.png | Full chronological summary | 360 × 1760 | All 18 illustrative interactions in observed order |

Tall screenshots deliberately show the entire vertically scrolling area for reference; do not hardcode these heights in the extension. The mock sidebar header stands in for VS Code's native title and actions; do not render a second title in production. All mockups use sample lesson metadata, example icons and fixture traces.

## Design tokens (dark reference)

| Token | Hex | Usage |
|---|---|---|
| Panel | #181818 | Sidebar background |
| Surface | #222222 | Node and detail background |
| Section header | #252526 | Collapsible section header |
| Border | #383838 | Subtle separator |
| Foreground | #CCCCCC | Body text |
| Heading | #DDDDDD | Primary text |
| Muted | #AAAAAA | Metadata |
| Button | #0078D4 | Primary action fallback |
| Button text | #FFFFFF | Button label |
| User | #BDBDBD | User component identity |
| Agent | #BCA5E6 | Agent component identity |
| Model | #83BAF1 | LLM component identity |
| Tool | #DEBA7A | Tool/API identity |
| Active | #60A5FA | Current direction / focus |
| Visited | #55B58B | Previously traversed successful channel |
| Pending | #555555 | Expected, not observed |
| Failed | #EF6868 | Failed attempt/edge/node |
| Selected | #202A34 | Active tab and current interaction background |
| Error background | #2B2020 | Error card |
| Error border | #713939 | Error card border |
| Hint background | #20262C | Observe callout |
| Hint border | #3A4148 | Observe border |

Use VS Code semantic theme variables for host surfaces, fonts, foreground, borders, buttons and focus, with the above dark fallbacks. The CSS provides a light reference palette; production must additionally honour high-contrast themes. Use accessible text and symbols alongside colors. Component type colours and execution-state colours must not be confused. Pending may use a muted line but preserve enough contrast and textual accessibility. Request = solid; return = dashed; both have arrowheads at their real destination. Recovered failures retain a failure indicator/count. Do not change the user's VS Code theme.

## Geometry and typography

- Sidebar width is controlled by VS Code. Target 320–420 px; test 240, 280, 320, 360, 420, 600 px. No horizontal scrollbar.
- Base font 13 px using `--vscode-font-family`; title 16 px, section title 12 px, node title 12 px, small metadata 10–11 px. Keep node labels readable rather than shrinking diagrams.
- Spacing grid 4/8/12/16 px; 12 px main padding, 9 px in narrow mode. Sections about 34 px; controls at least 28 px. Border 1 px; corner radius 3–6 px.
- Sticky lesson metadata, one main vertically scrolling content area and optional compact footer. Footer only shows actual runtime status when known.
- Use native local Codicons or existing icon assets. Mockup icons are small inline SVG approximations.
- Graph: stable component IDs; two distinct directed links per request/return pair when observed or declared; independent execution and identity colours. Production layout must measure actual HTML node bounds and route SVG with ResizeObserver. The demo uses fixture coordinates and is not a general layout engine. For large graphs collapse groups and drill down as specified in the requirements. For narrow widths use the compact connection list fallback or a readable stacked layout.
- Summary row wraps long actor names; use only vertical scrolling. Default grouped view; chronological view available. Click a request/return row to replay its actual event. Summary is not a conventional multi-column lifeline diagram.
- A failed result may still have a recorded return edge. Screenshot 05 illustrates no observed return, not every error case. Never make up a source line or request/return. Preserve original sanitized diagnostic data.
- Basic usage stays secondary and the simulator is strictly capstone-only. Reasoning and cache counts are subsets where provider semantics say so. Example prices are synthetic test rates, not current rates. The full implementation must support per-model pricing, missing data, retries, comparisons and export according to the requirements.

## Prototype limitations / engineering decisions

The offline demo has local fixture data, partial interactions (section toggles, tabs, replay, branch expansion and summary jumps, illustrative usage inspection, simple simulator inputs), not live execution, real video playback, real source navigation, a working trace engine or an actual VS Code host. The live screenshot is a snapshot, not real-time animation. The simulator is a single-model layout example; complete comparison and multi-model logic must be implemented separately. No production source code was inspected. Screenshots are design references rather than a pixel-perfect test across platforms; native VS Code font and theme variations are expected. The CSS palette, geometry and presentation choices are the intended reference.

## Prompt for Codex

Read `Viveka_Labs_Lab_Guide_Requirements.md` and this README before changing code. Use `mockups/` and `tokens.css` as the visual baseline; open `preview.html` for interactive reference. Preserve native VS Code theming and existing webview stack. Reuse the visual structure, not the fixture runner or fixed graph coordinates. Use HTML/CSS/TypeScript and lightweight SVG only. No React Flow. Follow LG0–LG6 and implement real trace-driven states, dynamic layout, error capture, usage, and capstone-only simulation. Compare screenshots at 360 px and 420 px and check the 240 px fallback. Report any intentional deviation and show screenshots of your implementation for review. Do not introduce backend, CMS, gateway or standalone Agent Inspector in this milestone.
