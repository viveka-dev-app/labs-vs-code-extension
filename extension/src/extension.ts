import * as vscode from 'vscode';
import { join } from 'node:path';
import { BundledContentProvider } from './content/bundled';
import { Course, Lesson } from './content/catalogue';
import { CourseTree } from './ui/courseTree';
import { createProject, readProject } from './workspace/project';
import { PythonRuntimeProvider } from './runtime/python';

function list(items: string[]): string { return items.length ? items.map(item => `- ${item.replace(/[<>]/g, '')}`).join('\n') : '_None_'; }
function lessonMarkdown(lesson: Lesson, body: string): string {
  return `# ${lesson.title}\n\n## Objectives\n${list(lesson.objectives)}\n\n## Prerequisites\n${list(lesson.prerequisites)}\n\n## Instructions\n${list(lesson.instructions)}\n\n## Starter files\n${list(lesson.files)}\n\n## Datasets\n${list(lesson.datasets)}\n\n## Expected behaviour\n${lesson.expectedBehaviour}\n\n## Hints\n${list(lesson.hints)}\n\n${lesson.videoUrl ? `[Watch video](${lesson.videoUrl})\n\n` : ''}---\n\n${body}`;
}
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const provider = new BundledContentProvider(join(context.extensionPath, 'resources', 'courses', 'agentic-ai'));
  let courses: Course[] = [];
  try { courses = await provider.listCourses(); }
  catch (error) { void vscode.window.showErrorMessage(`Viveka Labs could not load its bundled course: ${String(error)}`); }
  context.subscriptions.push(vscode.window.createTreeView('viveka.courses', { treeDataProvider: new CourseTree(courses) }));
  const course = courses[0];
  const log = vscode.window.createOutputChannel('Viveka Labs Execution');
  context.subscriptions.push(log);
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 10);
  status.text = '$(circle-outline) Viveka: environment unchecked'; status.command = 'viveka.diagnostics'; status.show(); context.subscriptions.push(status);
  const runtime = new PythonRuntimeProvider(log, message => { status.text = message; });
  const selectionKey = 'viveka.python.selected';
  async function projectRoot(): Promise<string> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before installing or running code.');
    if (!course) throw new Error('Bundled course unavailable.');
    const folders = vscode.workspace.workspaceFolders;
    if (folders?.length !== 1 || folders[0].uri.scheme !== 'file') throw new Error('Open one local Viveka project folder.');
    await readProject(folders[0].uri.fsPath, course);
    return folders[0].uri.fsPath;
  }
  async function report(action: () => Promise<void>): Promise<void> { try { await action(); } catch (error) { log.appendLine(String(error)); void vscode.window.showErrorMessage(String(error)); } }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.selectPython', () => report(async () => {
    await projectRoot();
    const discovered = await runtime.discover();
    const choices = discovered.map(p => ({ label: `${p.compatible ? '$(check)' : '$(warning)'} Python ${p.version}`, description: p.executable, path: p.executable }));
    const picked = await vscode.window.showQuickPick([...choices, { label: 'Browse to Python executable…', description: '', path: '' }], { placeHolder: 'Python 3.12 or newer is supported' });
    if (!picked) return;
    let path = picked.path;
    if (!path) { const uri = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false }); if (!uri?.[0] || uri[0].scheme !== 'file') return; path = uri[0].fsPath; }
    const found = await runtime.discover(path);
    if (!found[0]?.compatible) throw new Error('Select a working Python 3.12 or newer interpreter.');
    await context.workspaceState.update(selectionKey, found[0].executable);
    void vscode.window.showInformationMessage(`Selected Python ${found[0].version}: ${found[0].executable}`);
  })));
  async function setup(repair: boolean): Promise<void> { await report(async () => {
    const root = await projectRoot();
    const selected = context.workspaceState.get<string>(selectionKey) ?? (await runtime.discover()).find(p => p.compatible)?.executable;
    if (!selected) throw new Error('Python 3.12 or newer was not found. Install it or use Select Python Interpreter.');
    const answer = await vscode.window.showWarningMessage(`Create or ${repair ? 'repair' : 'prepare'} .venv in ${root} and install ${course.runtime?.requirements ?? 'no dependencies'} using ${selected}?`, { modal: true }, 'Continue');
    if (answer !== 'Continue') return;
    log.show(true);
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Viveka environment setup', cancellable: false }, () => runtime.setup(root, course, selected, repair));
    status.text = '$(check) Viveka: environment prepared';
    void vscode.window.showInformationMessage('Environment setup complete. Run Check Environment for diagnostics.');
  }); }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.prepareEnvironment', () => setup(false)));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.repairEnvironment', () => setup(true)));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.diagnostics', () => report(async () => {
    const root = await projectRoot(); const checks = await runtime.check(root, course);
    log.clear(); for (const check of checks) log.appendLine(`${check.ok ? 'OK' : 'ACTION'} ${check.message}`);
    status.text = checks.every(check => check.ok) ? '$(check) Viveka: environment ready' : '$(warning) Viveka: environment needs attention';
    log.show(true);
  })));
  let lastLesson: string | undefined;
  context.subscriptions.push(vscode.commands.registerCommand('viveka.runLesson', (id?: string) => report(async () => {
    const root = await projectRoot();
    const lesson = id ? course.lessons.find(l => l.id === id) : (await vscode.window.showQuickPick(course.lessons.filter(l => l.run).map(l => ({ label: l.title, lesson: l })), { placeHolder: 'Choose a runnable lesson' }))?.lesson;
    if (!lesson?.run) throw new Error('Choose a lesson with a reviewed run entry point.');
    const answer = await vscode.window.showWarningMessage(`Run editable ${lesson.run.module} in ${root} using the course .venv?`, { modal: true }, 'Run');
    if (answer !== 'Run') return;
    await runtime.run(root, course, lesson); lastLesson = lesson.id; status.text = `$(play) Viveka: running ${lesson.title}`;
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.stopRun', () => report(async () => runtime.stop(await projectRoot()))));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.restartLesson', () => report(async () => {
    const root = await projectRoot(); if (!lastLesson) throw new Error('Run a lesson first.');
    try { await runtime.stop(root); } catch { /* already finished */ }
    await vscode.commands.executeCommand('viveka.runLesson', lastLesson);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.viewExecutionLogs', () => log.show(true)));
  const documents = new Map<string, string>();
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('viveka-lesson', { provideTextDocumentContent: uri => documents.get(uri.path) ?? '' }));
  async function show(path: string, title: string, markdown: string): Promise<void> {
    const uri = vscode.Uri.from({ scheme: 'viveka-lesson', path });
    documents.set(path, markdown);
    // The built-in Markdown preview uses workbench theme colours and a narrow responsive layout.
    await vscode.commands.executeCommand('markdown.showPreview', uri, { sideBySide: false, locked: true }, title);
  }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openCourse', async (id?: string) => {
    if (!course || (id && id !== course.id)) { void vscode.window.showErrorMessage('Unknown or unavailable Viveka course.'); return; }
    try { await show(`/course/${course.id}`, course.title, `# ${course.title}\n\n${course.description}\n\n${await provider.readText(course, course.overview)}`); }
    catch (error) { void vscode.window.showErrorMessage(`Could not open course: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openLesson', async (id?: string) => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    let lesson = id ? course.lessons.find(candidate => candidate.id === id) : undefined;
    if (!id) lesson = (await vscode.window.showQuickPick(course.lessons.map(candidate => ({ label: candidate.title, lesson: candidate })), { placeHolder: 'Choose a Viveka lesson' }))?.lesson;
    if (!lesson) { if (id) void vscode.window.showErrorMessage('Unknown Viveka lesson.'); return; }
    try { await show(`/lesson/${lesson.id}`, lesson.title, lessonMarkdown(lesson, await provider.readText(course, lesson.content))); }
    catch (error) { void vscode.window.showErrorMessage(`Could not open lesson: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.createProject', async () => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    if (!vscode.workspace.isTrusted) { void vscode.window.showErrorMessage('Trust this workspace before creating a project.'); return; }
    const selected = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Choose empty project folder' });
    if (!selected?.[0]) return;
    if (selected[0].scheme !== 'file') { void vscode.window.showErrorMessage('Choose a local folder.'); return; }
    try {
      await createProject(provider, course, selected[0].fsPath);
      await vscode.commands.executeCommand('vscode.openFolder', selected[0], { forceNewWindow: false });
    } catch (error) { void vscode.window.showErrorMessage(`Could not create project: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openProject', async () => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    const selected = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Open Viveka project' });
    if (!selected?.[0]) return;
    if (selected[0].scheme !== 'file') { void vscode.window.showErrorMessage('Choose a local folder.'); return; }
    try { await readProject(selected[0].fsPath, course); await vscode.commands.executeCommand('vscode.openFolder', selected[0], { forceNewWindow: false }); }
    catch (error) { void vscode.window.showErrorMessage(`Could not open project: ${String(error)}`); }
  }));
}
export function deactivate(): void {}
