# ADR 0001: M1 content source and lesson preview

**Accepted:** 14 December 2026

M1 uses an asynchronous `ContentProvider` contract for course discovery, text reading and project asset enumeration. The bundled implementation reads a validated local package. A future remote adapter can satisfy the same contract after content delivery is designed, without changing the tree or lesson view. No remote source is implemented now.

The lesson view uses VS Code's built-in Markdown preview fed by a virtual text document. This follows the native theme and avoids an extension-owned HTML renderer. The manifest supplies structured objectives, instructions, prerequisites, video links, starter files, datasets, expected behaviour and hints; the view combines them with Markdown body text. The package includes three original introductory lessons and synthetic starter assets. The author's evolved working copy is at `D:\Viveka\ai-course\Viveka_Labs_Agentic_AI_Source_Workspace\viveka_course`; its lesson 01 concepts, lesson 05 agent tools and lesson 08 deterministic sales lookup were inspected as references. The full source is not migrated into M1.

Project creation requires an empty folder and uses exclusive file creation. Reopening validates `.viveka/project.json` against the bundled course identity. There is no update merge or migration in M1.
