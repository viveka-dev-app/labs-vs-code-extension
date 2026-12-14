# Viveka Labs extension (M1)

Open the repository root in VS Code Desktop. Press **F5** and select **Run Viveka Labs Extension**. Open the Viveka Labs activity view. Select a lesson to see its Markdown preview using the VS Code theme. The package works offline.

Use **Viveka Labs: Create Project** and select an empty local folder. The extension copies the reviewed starter assets and records `.viveka/project.json`, then opens the folder. **Viveka Labs: Open Project** validates that identity before opening a prior project. Creation refuses any nonempty folder, so it does not merge or overwrite student edits. If a copy fails partway, choose a new empty folder; inspect the partial folder before deleting anything.

Development uses Node 26.10.0 here and targets VS Code 1.100 or newer. Dependencies are pinned in `package.json` and `package-lock.json`. From `extension/`, run `npm.cmd ci`, `npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit`, and `npm.cmd run test:integration`.

This milestone contains reading and editable starter files only. It does not run Python, configure providers or record progress.
# M2 local Python workflow

Open a trusted local project created by **Viveka Labs: Create Project**. Run **Select Python Interpreter** and choose Python 3.12 or newer, then **Setup Environment**. Python 3.12 is the minimum and initial recommendation; newer Python 3 versions still need dependency and import checks on the student's machine. Setup creates `.venv` in that project and installs the manifest's reviewed requirements there. **Check Environment** writes version, dependency and import diagnostics to **Viveka Labs Execution**. Use **Repair Environment** to retry installation without deleting the existing environment. **Run Lesson** opens a native terminal for a reviewed module; **Stop Execution**, **Restart Lesson** and **View Execution Logs** are available from the Command Palette. The status bar shows the latest environment or run state.

The bundled M2 package has executable lessons 08 and 10. Its dependency file pins direct versions of `langgraph` and `xxhash`; it is not yet a complete cross-platform transitive lock. If `.venv` is incompatible or unexpectedly linked, inspect and move it aside manually before setup. Windows Application Control or native DLL failures require an administrator-approved repair; the extension does not disable OS controls. Python runs as your local user and editable lesson code has that user's filesystem access. No provider key is injected in M2.
