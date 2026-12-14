import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { contentPath, loadBundledCourse, parseCourse } from '../../content/catalogue';

const root = join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai');
test('bundled lessons retain manifest order and real files', () => {
  const course = loadBundledCourse(root);
  assert.deepEqual(course.lessons.map(lesson => lesson.id), ['l01-concepts', 'l02-tools']);
});
test('malformed and unsupported catalogues fail readably', () => {
  assert.throws(() => parseCourse('{'), /malformed JSON/);
  assert.throws(() => parseCourse('{"schemaVersion":2}'), /schema version/);
});
test('duplicate lessons and traversal fail', () => {
  const course = loadBundledCourse(root);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [course.lessons[0], course.lessons[0]] })), /duplicate lesson/);
  assert.throws(() => contentPath(root, '../secret.md'), /Invalid content path/);
});
test('second course uses the same parser', () => {
  const course = loadBundledCourse(root);
  const second = parseCourse(JSON.stringify({ ...course, id: 'data-engineering', lessons: [{ id: 'intro', title: 'Introduction', content: 'content/intro.md' }] }));
  assert.equal(second.lessons[0].title, 'Introduction');
});
test('missing bundled content fails with a file error', () => {
  assert.throws(() => readFileSync(contentPath(root, 'content/missing.md')), /ENOENT/);
});
