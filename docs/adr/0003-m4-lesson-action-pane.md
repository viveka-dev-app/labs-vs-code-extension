# ADR 0003: M4 lesson action pane

**Accepted:** 14 December 2026

M1 used VS Code's Markdown preview for read-only lesson content. M4's specified learning flow requires visible actions, assessment state, hints and navigation. A small extension-owned lesson webview now presents these controls while source files remain in the native editor and execution remains in native tasks/terminal. The course overview continues to use the built-in Markdown preview. The existing `viveka.*` commands remain the sole action handlers and stay available from the Command Palette and tree.

The pane renders validated bundled content with pinned markdown-it 14.1.0 and raw HTML disabled. It uses VS Code theme tokens, a restrictive CSP, no remote scripts or images, and accepts only a fixed list of action messages for the currently displayed lesson. The extension revalidates project identity, trust and run permissions in command handlers. A video click opens only the manifest's validated URL. No Python execution occurs from opening a lesson. The added webview is a focused lesson pane, not a replacement IDE.

**Follow-up:** The Lab Guide is contributed as a WebviewView in the Viveka view container rather than an editor WebviewPanel. Students can move this view to VS Code's Secondary Side Bar for the requested three-column layout; VS Code owns and remembers view placement. Opening a lesson focuses the view without replacing the source editor.

