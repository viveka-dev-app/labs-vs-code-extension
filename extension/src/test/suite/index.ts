import * as vscode from 'vscode';
import { strict as assert } from 'node:assert';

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
  await vscode.commands.executeCommand('viveka.openLesson', 'l01-concepts');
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
