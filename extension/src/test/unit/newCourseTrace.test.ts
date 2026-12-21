import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BundledContentProvider } from '../../content/bundled';
import { createProject, readProject } from '../../workspace/project';
import { createRunTrace, finishRunTrace, loadLessonTraces } from '../../trace/persistence';
import { TraceFileTailer } from '../../trace/tailer';
import { TraceStore } from '../../trace/store';
import { replaySteps, summaryModel } from '../../trace/projection';

const fixture = join(__dirname, '..', '..', '..', 'resources', 'courses', 'data-basics');

test('second course packages helper and saved success/error traces drive Flow and Summary', async t => {
  const python = ['python3.14', 'python3.13', 'python3.12', 'python3', 'python'].find(command => spawnSync(command, ['--version'], { encoding: 'utf8' }).status === 0);
  if (!python) { t.skip('No working Python interpreter available.'); return; }
  const provider = new BundledContentProvider(fixture);
  const [course] = await provider.listCourses();
  assert.equal(course.id, 'data-basics');
  assert.equal(course.lessons[0].execution?.enabled, true);
  const files = await provider.projectFiles(course);
  assert.ok(files.some(file => file.path === 'lessons/intro.py'));
  const helper = files.find(file => file.path === 'viveka_trace/__init__.py');
  assert.ok(helper);
  const canonical = readFileSync(join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai', 'project', 'viveka_trace', '__init__.py'));
  assert.deepEqual(helper.data, canonical, 'second course helper copy has drifted');
  const validator = join(__dirname, '..', '..', '..', 'scripts', 'validate_course_trace.py');
  for (const args of [[], ['--module-arg=--fail', '--expect-failure']]) {
    const check: ReturnType<typeof spawnSync> = spawnSync(python, [validator, fixture, 'intro', ...args], { encoding: 'utf8' });
    assert.equal(check.status, 0, String(check.stderr));
    assert.equal(JSON.parse(String(check.stdout)).calls, 1);
  }
  const root = mkdtempSync(join(tmpdir(), 'viveka-second-course-'));
  try {
    for (const [index, failure] of [false, true].entries()) {
      const runId = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${index}`;
      const incoming = join(root, `incoming-${index}.jsonl`);
      const saved = await createRunTrace(root, 'intro', runId);
      const result: ReturnType<typeof spawnSync> = spawnSync(python, ['-m', 'lessons.intro', ...(failure ? ['--fail'] : [])], {
        cwd: join(fixture, 'project'), encoding: 'utf8',
        env: { ...process.env, VIVEKA_RUN_ID: runId, VIVEKA_TRACE_PATH: incoming, PYTHONDONTWRITEBYTECODE: '1' },
      });
      assert.equal(result.status, failure ? 1 : 0, String(result.stderr));
      const live = new TraceStore();
      live.startRun(runId, 'intro', Date.now());
      const tailer = new TraceFileTailer(live, runId, incoming, undefined, undefined, saved);
      tailer.start(1000);
      await tailer.stop();
      assert.equal(live.getEvents(runId).length, failure ? 7 : 8);
      await finishRunTrace(saved, runId, failure ? 'failed' : 'succeeded', result.status ?? undefined);
      const restored = new TraceStore();
      await loadLessonTraces(root, 'intro', restored, () => {});
      const run = restored.getRun(runId);
      assert.equal(run?.status, failure ? 'failed' : 'succeeded');
      const events = restored.getEvents(runId).map(item => item.event);
      const steps = replaySteps(events);
      assert.equal(steps.filter(step => !step.diagnostic).length, failure ? 1 : 2);
      const summary = summaryModel(events, run);
      assert.equal(summary.roots.length, 1);
      assert.equal(summary.roots[0].targetId, 'tool:catalogue');
      assert.equal(summary.failedAttempts, failure ? 1 : 0);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('second course creates a distinct project identity and reviewed files', async () => {
  const root = mkdtempSync(join(tmpdir(), 'viveka-data-basics-project-'));
  try {
    const provider = new BundledContentProvider(fixture);
    const [course] = await provider.listCourses();
    const identity = await createProject(provider, course, root);
    assert.equal(identity.courseId, 'data-basics');
    assert.equal((await readProject(root, course)).projectId, identity.projectId);
    assert.equal(readFileSync(join(root, 'lessons', 'intro.py'), 'utf8').includes('recorder.observed_call'), true);
    const agentic = (await new BundledContentProvider(join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai')).listCourses())[0];
    await assert.rejects(readProject(root, agentic), /does not match/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
