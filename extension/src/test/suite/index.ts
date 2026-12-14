import * as vscode from 'vscode';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { loadBundledCourse } from '../../content/catalogue';
import { lessonActions, renderLessonHtml } from '../../ui/lessonPanel';

export async function run(): Promise<void> {
  const extension = vscode.extensions.getExtension('viveka-labs-local.viveka-labs');
  assert.ok(extension, 'Viveka Labs extension was not installed in test host');
  await extension.activate();
  assert.ok(extension.isActive);
  const commands = await vscode.commands.getCommands(true);
  assert.ok(commands.includes('viveka.openCourse'));
  assert.ok(commands.includes('viveka.openLesson'));
  assert.ok(commands.includes('viveka.createProject'));
  assert.ok(commands.includes('viveka.openProject'));
  for (const command of ['selectPython','prepareEnvironment','diagnostics','repairEnvironment','runLesson','stopRun','restartLesson','viewExecutionLogs']) assert.ok(commands.includes(`viveka.${command}`));
  for (const command of ['selectProvider','configureApiKey','selectModel','testProvider','configureEmbeddingProvider','viewProviderStatus','viewUsage']) assert.ok(commands.includes(`viveka.${command}`));
  for (const command of ['continueLearning','runTreeLesson','openArtifacts','openSource','runChecks','assessLesson','markComplete','nextLesson']) assert.ok(commands.includes(`viveka.${command}`));
  const course = loadBundledCourse(join(__dirname,'..','..','..','resources','courses','agentic-ai'));
  const html = renderLessonHtml(course,course.lessons[0],'## A <script>alert(1)</script>',{projectReady:false,trusted:true,provider:'No provider',revealedHints:0},'testnonce');
  assert.match(html,/data-action="createProject"/);
  assert.match(html,/data-action="runLesson" disabled/);
  assert.match(html,/data-action="nextLesson"/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(lessonActions.has('runLesson') && !lessonActions.has('unknown'));
  await vscode.commands.executeCommand('viveka.openLesson', 'l01-concepts');
  assert.equal(vscode.window.tabGroups.all.flatMap(group=>group.tabs).some(tab=>tab.input instanceof vscode.TabInputWebview && tab.label.includes('Agentic AI concepts')),false,'Lesson guide should not open a webview editor tab');
  const lesson = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: 'viveka-lesson', path: '/lesson/l01-concepts' }));
  assert.match(lesson.getText(), /Agentic AI concepts/);
  assert.match(lesson.getText(), /Starter files/);
  await vscode.commands.executeCommand('viveka.openLesson', 'l08-database');
  const databaseLesson = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: 'viveka-lesson', path: '/lesson/l08-database' }));
  assert.match(databaseLesson.getText(), /Deterministic sales data/);
  await vscode.commands.executeCommand('viveka.openCourse');
  const overview = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: 'viveka-lesson', path: '/course/agentic-ai' }));
  assert.match(overview.getText(), /Agentic AI Engineering/);
}
