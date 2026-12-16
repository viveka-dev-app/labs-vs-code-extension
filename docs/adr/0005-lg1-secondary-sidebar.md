# ADR 0005: Native secondary sidebar for Lab Guide

Status: Accepted for LG1, 2026-12-16.

The Lab Guide is one `WebviewView` in a dedicated `viewsContainers.secondarySidebar` container. Course navigation and Setup stay in the left Viveka activity container. The existing guide view ID and `viveka.runLesson` command are retained. VS Code's stable secondary-sidebar contribution requires version 1.106, so `engines.vscode` is raised from `^1.100.0` to `^1.106.0`. Users on VS Code 1.100–1.105 must update VS Code to use this extension version. No proposed API or workbench manipulation is used.

LG1 renders an Execution Flow section only for lessons that explicitly declare `execution.enabled`; the bundled course currently declares no such capability. LG2 must supply observed run data before any real flow is shown. Approved YouTube videos can be embedded after an explicit Play in panel click using the exact `youtube-nocookie.com` frame origin; a host-validated Open on YouTube action remains available. Reviewed local media uses a bounded Webview resource root. No remote script is added to the parent Webview.
