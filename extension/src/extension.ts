import * as vscode from 'vscode';
import { join } from 'node:path';
import { Course, contentPath, loadBundledCourse } from './content/catalogue';
import { CourseTree } from './ui/courseTree';

export function activate(context: vscode.ExtensionContext): void {
  const root = join(context.extensionPath, 'resources', 'courses', 'agentic-ai');
  let course: Course | undefined;
  try { course = loadBundledCourse(root); }
  catch (error) { void vscode.window.showErrorMessage(`Viveka Labs could not load its bundled course: ${error instanceof Error ? error.message : String(error)}`); }
  context.subscriptions.push(vscode.window.createTreeView('viveka.courses', { treeDataProvider: new CourseTree(course ? [course] : []) }));
  async function open(relative: string): Promise<void> {
    try {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.file(contentPath(root, relative)));
      await vscode.window.showTextDocument(document, { preview: false });
    } catch (error) { void vscode.window.showErrorMessage(`Viveka Labs could not open the content: ${error instanceof Error ? error.message : String(error)}`); }
  }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openCourse', async (id?: string) => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    if (id !== undefined && id !== course.id) { void vscode.window.showErrorMessage('Unknown Viveka course.'); return; }
    await open(course.overview);
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openLesson', async (id?: string) => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    let lesson = typeof id === 'string' ? course.lessons.find(candidate => candidate.id === id) : undefined;
    if (id === undefined) {
      const picked = await vscode.window.showQuickPick(course.lessons.map(candidate => ({ label: candidate.title, description: candidate.id, lesson: candidate })), { placeHolder: 'Choose a Viveka Labs lesson' });
      lesson = picked?.lesson;
    }
    if (!lesson) {
      if (id !== undefined) void vscode.window.showErrorMessage('Unknown Viveka lesson.');
      return;
    }
    await open(lesson.content);
  }));
}
export function deactivate(): void {}
