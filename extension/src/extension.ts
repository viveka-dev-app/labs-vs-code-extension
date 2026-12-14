import * as vscode from 'vscode';
import { join } from 'node:path';
import { BundledContentProvider } from './content/bundled';
import { Course, Lesson } from './content/catalogue';
import { CourseTree } from './ui/courseTree';
import { createProject, readProject } from './workspace/project';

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
