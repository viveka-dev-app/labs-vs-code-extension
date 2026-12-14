import { runTests } from '@vscode/test-electron';
import { join } from 'node:path';

async function main(): Promise<void> {
  // Some agent shells set this for their own Electron process; the VS Code GUI must start normally.
  delete process.env.ELECTRON_RUN_AS_NODE;
  await runTests({ extensionDevelopmentPath: join(__dirname, '..', '..'), extensionTestsPath: join(__dirname, 'suite', 'index'), launchArgs: ['--disable-extensions'] });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
