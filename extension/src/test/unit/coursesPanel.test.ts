import { test } from 'node:test';import { strict as assert } from 'node:assert';import { join } from 'node:path';
import { loadBundledCourse } from '../../content/catalogue';
import { CoursesViewOptions, lessonLabel, renderCoursesHtml } from '../../ui/coursesView';
const course = loadBundledCourse(join(__dirname,'..','..','..','resources','courses','agentic-ai'));
const second = loadBundledCourse(join(__dirname,'..','..','..','resources','courses','data-basics'));
const open: CoursesViewOptions = { expanded: {} };
const record = { schemaVersion: 1 as const, courseId: course.id, courseVersion: course.version, projectId: 'p', lessons: {
  'l01-concepts': { status: 'completed' as const, attempts: 1, results: {}, updatedAt: '' },
  'l02-setup': { status: 'inProgress' as const, attempts: 1, results: {}, updatedAt: '' },
  'l09-embeddings': { status: 'completed' as const, attempts: 1, results: {}, updatedAt: '' }
} };
test('courses panel renders the bundled course with local progress', () => {
  const html = renderCoursesHtml([course], record, { ...open, selectedLessonId: 'l02-setup' }, 'nonce123');
  assert.match(html, /Agentic AI Engineering/);
  assert.match(html, new RegExp(`v${course.version.replace(/\./g,'\\.')}`));
  assert.equal((html.match(/class="lesson /g) ?? []).length, 16);
  assert.equal(course.lessons.length, 16);
  assert.match(html, /1 of 15 done/);
  assert.match(html, />7%</);
  assert.match(html, /stroke-dashoffset="93"/);
  assert.match(html, /\.fill\.p7\{width:7%\}/);
  assert.match(html, /data-lesson="l01-concepts"[^>]*aria-pressed="false".*?<span class="chip green">Done<\/span>/s);
  assert.match(html, /data-lesson="l02-setup"[^>]*aria-pressed="true"/);
  assert.match(html, /<span class="chip amber">In progress<\/span>/);
  assert.match(html, /data-lesson="l09-embeddings".*?class="opt".*?class="chip green">Done/s);
  assert.match(html, /data-play="l02-setup"/);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'nonce-nonce123'; script-src 'nonce-nonce123';"/);
  assert.doesNotMatch(html, /style="/);
  assert.ok(!html.includes('undefined'));
});
test('courses panel shows zero progress without a project and keeps collapse state', () => {
  const html = renderCoursesHtml([course], undefined, { expanded: { [course.id]: false } }, 'n');
  assert.match(html, /0 of 15 done/);
  assert.match(html, />0%</);
  assert.match(html, /class="course is-collapsed"/);
  assert.match(html, /data-course="agentic-ai" aria-expanded="false"/);
  assert.doesNotMatch(html, /class="lesson[^"]*is-selected"/);
  assert.doesNotMatch(html, /aria-pressed="true"/);
  assert.doesNotMatch(html, /chip green|chip amber/);
});
test('courses panel exposes the second course and routes lesson messages with course identity', () => {
  const html = renderCoursesHtml([course, second], record, open, 'n');
  assert.match(html, /data-course="agentic-ai"/);
  assert.match(html, /data-course="data-basics"/);
  assert.match(html, /Local lookup/);
  assert.match(html, /courseId:courseId\(row\)/);
  assert.match(html, /courseId:courseId\(play\)/);
});
test('courses panel escapes titles and labels lessons without a number', () => {
  const unsafe = { ...course, title: 'Course <script>alert(1)</script>', lessons: [{ ...course.lessons[3], title: 'Intro & "basics" <b>x</b>' }] };
  const html = renderCoursesHtml([unsafe as typeof course], undefined, open, 'n');
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /Course &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Intro &amp; &quot;basics&quot; &lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(html, /caption/);
  assert.deepEqual(lessonLabel({ title: '09a Optional local embeddings' }), { number: '09a', title: 'Optional local embeddings' });
  assert.deepEqual(lessonLabel({ title: 'No number' }), { number: '', title: 'No number' });
});
test('courses panel omits the run button for lessons without a run entry', () => {
  const noRun = { ...course.lessons[0] }; delete noRun.run;
  const html = renderCoursesHtml([{ ...course, lessons: [noRun] } as typeof course], undefined, open, 'n');
  assert.doesNotMatch(html, /data-play=/);
});
