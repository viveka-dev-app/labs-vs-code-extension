import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { contentPath, loadBundledCourse, parseCourse, youtubeVideoId } from '../../content/catalogue';
import { BundledContentProvider } from '../../content/bundled';

const root = join(__dirname, '..', '..', '..', 'resources', 'courses', 'agentic-ai');
test('bundled manifest has ordered lessons and reviewed files', async () => {
  const course = loadBundledCourse(root);
  assert.deepEqual(course.lessons.map(l => l.id), ['l01-concepts', 'l02-setup', 'l03-api', 'l04-agent', 'l05-tool-calling', 'l06-json', 'l07-memory', 'l08-database', 'l09-rag', 'l09-embeddings', 'l10-graph', 'l11-multiagent', 'l12-mcp', 'l13-approval', 'l14-eval', 'l15-capstone']);
  const files = await new BundledContentProvider(root).projectFiles(course);
  assert.ok(files.length >= 20);
  assert.ok(files.some(file => file.path === 'viveka_trace/__init__.py'));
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
test('optional guide capabilities are validated without changing legacy lessons', () => {
  const course = loadBundledCourse(root);
  assert.equal(course.lessons[0].execution?.enabled, true);
  const capstone = { ...course.lessons[0], kind: 'capstone', execution: { enabled: true, simulatorEnabled: true } };
  assert.equal(parseCourse(JSON.stringify({ ...course, lessons: [capstone] })).lessons[0].kind, 'capstone');
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [{ ...capstone, kind: 'lesson' }] })), /Simulator requires/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [{ ...capstone, video: { kind: 'local', uri: '../bad.mp4' } }] })), /Unsafe/);
  assert.throws(() => parseCourse(JSON.stringify({ ...course, lessons: [{ ...capstone, video: { kind: 'external', uri: 'https://evil.test/a' } }] })), /Unsafe video/);
});
test('every runnable lesson exposes captured execution flow', () => {
  const course = loadBundledCourse(root);
  const runnable = course.lessons.filter(lesson => lesson.run);
  assert.deepEqual(runnable.map(lesson => lesson.execution?.enabled), Array(runnable.length).fill(true));
});
test('tool calling lesson has a reviewed approved embed for LG1 playback check', () => {
  const lesson = loadBundledCourse(root).lessons.find(l => l.id === 'l05-tool-calling');
  assert.ok(lesson);
  assert.equal(lesson.video?.kind, 'approvedEmbed');
  assert.equal(lesson.video?.uri, lesson.videoUrl);
  assert.equal(new URL(lesson.videoUrl!).hostname, 'www.youtube.com');
  assert.equal(youtubeVideoId(lesson.videoUrl!), 'I1qOfbNVur0');
  assert.equal(youtubeVideoId('https://evil.test/watch?v=I1qOfbNVur0'),undefined);
});
