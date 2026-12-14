import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BundledContentProvider } from '../../content/bundled';
import { createProject, readProject } from '../../workspace/project';

const root = join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai');
test('creates in Unicode path, records identity, and refuses overwrite', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'viveka test '));
  try {
    const provider = new BundledContentProvider(root);
    const course = (await provider.listCourses())[0];
    const dest = join(temp, 'learner café');
    await createProject(provider, course, dest);
    assert.equal((await readProject(dest, course)).courseVersion, course.version);
    const edited = join(dest, 'lessons', 'l05_tools.py');
    await writeFile(edited, 'my edit');
    assert.equal((await readProject(dest, course)).projectId.length, 36);
    await assert.rejects(() => createProject(provider, course, dest), /empty project folder/);
    assert.equal(await readFile(edited, 'utf8'), 'my edit');
  } finally { await rm(temp, { recursive: true, force: true }); }
});
test('existing destination is preserved', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'viveka existing '));
  try {
    const provider = new BundledContentProvider(root);
    const course = (await provider.listCourses())[0];
    const dest = join(temp, 'project');
    await mkdir(dest);
    await writeFile(join(dest, 'own.txt'), 'keep');
    await assert.rejects(() => createProject(provider, course, dest), /empty project folder/);
    assert.equal(await readFile(join(dest, 'own.txt'), 'utf8'), 'keep');
  } finally { await rm(temp, { recursive: true, force: true }); }
});
