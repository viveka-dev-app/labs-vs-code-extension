# Viveka Labs extension (M1)

Open the repository root in VS Code Desktop. Press **F5** and select **Run Viveka Labs Extension**. Open the Viveka Labs activity view. Select a lesson to see its Markdown preview using the VS Code theme. The package works offline.

Use **Viveka Labs: Create Project** and select an empty local folder. The extension copies the reviewed starter assets and records `.viveka/project.json`, then opens the folder. **Viveka Labs: Open Project** validates that identity before opening a prior project. Creation refuses any nonempty folder, so it does not merge or overwrite student edits. If a copy fails partway, choose a new empty folder; inspect the partial folder before deleting anything.

Development uses Node 26.10.0 here and targets VS Code 1.100 or newer. Dependencies are pinned in `package.json` and `package-lock.json`. From `extension/`, run `npm.cmd ci`, `npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit`, and `npm.cmd run test:integration`.

This milestone contains reading and editable starter files only. It does not run Python, configure providers or record progress.
