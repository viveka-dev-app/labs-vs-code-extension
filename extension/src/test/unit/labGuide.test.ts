import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('one Lab Guide lives in the secondary sidebar and navigation stays left', () => {
  const manifest = JSON.parse(readFileSync(join(__dirname,'..','..','..','package.json'),'utf8')) as { engines:{vscode:string}; contributes:{viewsContainers:{secondarySidebar:{id:string}[]};views:Record<string,{id:string}[]>} };
  assert.equal(manifest.engines.vscode, '^1.106.0');
  assert.deepEqual(manifest.contributes.viewsContainers.secondarySidebar.map(c=>c.id),['viveka-labGuide']);
    assert.deepEqual(manifest.contributes.views['viveka-labGuide'].map(v=>v.id),['viveka.lessonGuide']);
  assert.ok(manifest.contributes.views.viveka.some(v=>v.id==='viveka.courses'));
  assert.ok(!manifest.contributes.views.viveka.some(v=>v.id==='viveka.lessonGuide'));
});
