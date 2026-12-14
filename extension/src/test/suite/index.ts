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
  await vscode.commands.executeCommand('viveka.openLesson', 'l01-concepts');
  assert.match(vscode.window.activeTextEditor?.document.getText() ?? '', /Agentic AI concepts/);
  await vscode.commands.executeCommand('viveka.openCourse');
  assert.match(vscode.window.activeTextEditor?.document.getText() ?? '', /This bundled preview introduces two ideas/);
}
