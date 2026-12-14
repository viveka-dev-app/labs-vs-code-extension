# Viveka Labs extension (M0)

Open the repository root in VS Code Desktop. Press **F5** and choose **Run Viveka Labs Extension**. In the Extension Development Host, select the Viveka Labs activity icon, expand the course, and open either lesson. The course overview and lessons are bundled Markdown shown in the native editor. The catalogue is available without a workspace folder or network service.

Development uses Node 26.10.0 here and targets VS Code 1.100 or newer. Dependency versions are pinned in `package.json` and `package-lock.json`. From `extension/`, run `npm.cmd ci`, `npm.cmd run compile`, `npm.cmd run lint`, `npm.cmd run test:unit`, and `npm.cmd run test:integration`. On machines where `npm` works normally, `npm` can replace `npm.cmd`.

M0 is read-only. Project creation, execution, providers, progress and full course migration belong to later milestones.
