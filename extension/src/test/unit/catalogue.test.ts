import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { contentPath, loadBundledCourse, parseCourse } from '../../content/catalogue';
import { BundledContentProvider } from '../../content/bundled';

const root = join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai');
test('bundled manifest has ordered lessons and reviewed files', async () => {
  const course = loadBundledCourse(root);
  assert.deepEqual(course.lessons.map(l => l.id), ['l01-concepts', 'l05-tool-calling', 'l08-database', 'l10-graph']);
  assert.equal((await new BundledContentProvider(root).projectFiles(course)).length, 7);
});
test('malformed, future, duplicate and missing fields fail', () => {
  const course = loadBundledCourse(root);
  assert.throws(() => parseCourse('{'), /malformed JSON/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, schemaVersion: 2 })), /unsupported/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [course.lessons[0], course.lessons[0]] })), /Duplicate lesson/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, overview: undefined })), /overview/);
});
test('unsafe paths and URLs fail', () => {
  const course = loadBundledCourse(root);
  assert.throws(() => contentPath(root, '../secret.md'), /Unsafe/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [{ ...course.lessons[0], files: ['../secret'] }] })), /Unsafe/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [{ ...course.lessons[0], videoUrl: 'https://evil.test/x' }] })), /Unsafe video/);
});
test('second course uses same contract', () => {
  const course = loadBundledCourse(root);
  const second = parseCourse(JSON.stringify({ ...course, id: 'data-engineering', lessons: [{ ...course.lessons[0], id: 'intro' }] }));
  assert.equal(second.lessons[0].id, 'intro');
});
