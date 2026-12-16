import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCourse } from '../../content/catalogue';
import { importFailure, probe, processResult, PythonRuntimeProvider, safeProjectFile, supportsPython, venvPython } from '../../runtime/python';

test('missing interpreter and path with spaces', async () => {
  await assert.rejects(probe('definitely-not-a-python-command'));
  const root = await mkdtemp(join(tmpdir(), 'viveka runtime space '));
  await mkdir(join(root, 'lessons'));
  await writeFile(join(root, 'lessons', 'safe.py'), 'print(1)');
  assert.equal(await safeProjectFile(root, 'lessons/safe.py'), join(root, 'lessons', 'safe.py'));
  await assert.rejects(safeProjectFile(root, '../outside.py'));
  assert.match(venvPython(root), /\.venv/);
});

test('symlink escape is rejected', async () => {
  const root = await mkdtemp(join(tmpdir(), 'viveka-safe-'));
  const outside = await mkdtemp(join(tmpdir(), 'viveka-outside-'));
  await writeFile(join(outside, 'entry.py'), 'print(1)');
  await symlink(outside, join(root, 'lessons'), 'junction');
  await assert.rejects(safeProjectFile(root, 'lessons/entry.py'));
});

test('run entry must be declared among reviewed files', () => {
  const raw = { schemaVersion: 1, id: 'test', version: '1.0.0', title: 'Test', description: '', overview: 'content/overview.md', projectRoot: 'project', runtime: { kind: 'python', minMajorMinor: '3.12', requirements: null, imports: [] }, lessons: [{ id: 'one', title: 'One', content: 'content/one.md', objectives: [], instructions: [], prerequisites: [], videoUrl: null, files: ['lessons/safe.py'], datasets: [], expectedBehaviour: '', hints: [], run: { kind: 'pythonModule', module: 'lessons.bad', args: [], interactive: false } }] };
  assert.throws(() => parseCourse(JSON.stringify(raw)), /not a reviewed lesson file/);
  raw.runtime.minMajorMinor = '3.14';
  assert.throws(() => parseCourse(JSON.stringify(raw)), /Invalid or unsupported/);
});

test('Python 3.12 is the minimum, with newer Python 3 accepted', () => {
  for (const version of ['3.12.0', '3.13.7', '3.14.8', '3.15.0']) assert.equal(supportsPython(version), true);
  for (const version of ['3.11.9', '2.7.18', '4.0.0', '3.12', 'bad']) assert.equal(supportsPython(version), false);
});

test('bounded process is cancelled on timeout and failure is surfaced', async () => {
  const failed = await processResult(process.execPath, ['-e', 'process.exit(7)']);
  assert.equal(failed.code, 7);
  const stopped = await processResult(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], undefined, 200);
  assert.notEqual(stopped.code, 0);
});

test('import diagnostics distinguish policy block, native failure and missing package', () => {
  const blocked = importFailure('langgraph.graph', 'ImportError: DLL load failed while importing meteorjson: An Application Control policy has blocked this file.');
  assert.match(blocked, /blocked the native meteorjson module/);
  assert.match(blocked, /Repair Environment cannot override this policy/);
  assert.match(blocked, /CodeIntegrity/);
  assert.doesNotMatch(blocked, /Run Repair Environment/);
  assert.match(importFailure('xxhash', "ModuleNotFoundError: No module named 'xxhash'"), /xxhash is missing/);
  assert.match(importFailure('langgraph.graph', 'ImportError: DLL load failed while importing meteorjson: missing dependency'), /Run Repair Environment/);
});
test('environment diagnostics stream a missing venv result immediately', async () => {
  const root=await mkdtemp(join(tmpdir(),'viveka-check-stream-'));
  const emitted: string[]=[];
  const runtime=new PythonRuntimeProvider({appendLine:()=>undefined} as never);
  const course=parseCourse(JSON.stringify({schemaVersion:1,id:'test',version:'1.0.0',title:'Test',description:'',overview:'content/intro.md',projectRoot:'project',lessons:[{id:'intro',title:'Intro',content:'content/intro.md',objectives:[],instructions:[],prerequisites:[],videoUrl:null,files:[],datasets:[],expectedBehaviour:'',hints:[]}]}));
  const results=await runtime.check(root,course,item=>emitted.push(item.message));
  assert.equal(results.length,1);
  assert.match(emitted[0],/Virtual environment missing/);
  assert.equal(emitted[0],results[0].message);
});
