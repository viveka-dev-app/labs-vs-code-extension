import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import Ajv from 'ajv';

export interface Lesson { id: string; title: string; content: string; objectives: string[]; instructions: string[]; prerequisites: string[]; videoUrl: string | null; files: string[]; datasets: string[]; expectedBehaviour: string; hints: string[] }
export interface Course { schemaVersion: 1; id: string; version: string; title: string; description: string; overview: string; projectRoot: string; lessons: Lesson[] }
export interface ContentProvider { listCourses(): Promise<Course[]>; readText(course: Course, path: string): Promise<string>; projectFiles(course: Course): Promise<{ path: string; data: Buffer }[]> }

const strings = { type: 'array', items: { type: 'string' } };
const lessonSchema = { type: 'object', additionalProperties: false, required: ['id','title','content','objectives','instructions','prerequisites','videoUrl','files','datasets','expectedBehaviour','hints'], properties: { id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' }, title: { type: 'string', minLength: 1 }, content: { type: 'string' }, objectives: strings, instructions: strings, prerequisites: strings, videoUrl: { type: ['string','null'] }, files: strings, datasets: strings, expectedBehaviour: { type: 'string' }, hints: strings } };
const schema = { type: 'object', additionalProperties: false, required: ['schemaVersion','id','version','title','description','overview','projectRoot','lessons'], properties: { schemaVersion: { const: 1 }, id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' }, version: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' }, title: { type: 'string', minLength: 1 }, description: { type: 'string' }, overview: { type: 'string' }, projectRoot: { type: 'string' }, lessons: { type: 'array', minItems: 1, maxItems: 100, items: lessonSchema } } };
const validate = new Ajv({ allErrors: true }).compile(schema);
export function safeRelative(path: string): string {
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes(':') || path.split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Unsafe package path: ${path}`);
  return path;
}
export function contentPath(root: string, path: string): string {
  safeRelative(path);
  const target = resolve(root, path);
  if (relative(root, target).startsWith('..')) throw new Error(`Path escapes package: ${path}`);
  return target;
}
export function parseCourse(raw: string): Course {
  if (Buffer.byteLength(raw) > 256_000) throw new Error('Course manifest is too large.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Course manifest is malformed JSON.'); }
  if (!validate(value)) throw new Error(`Invalid or unsupported course manifest: ${validate.errors?.map(e => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  const course = value as unknown as Course;
  const ids = new Set<string>();
  for (const lesson of course.lessons) {
    if (ids.has(lesson.id)) throw new Error(`Duplicate lesson ID: ${lesson.id}`);
    ids.add(lesson.id);
    for (const path of [lesson.content, ...lesson.files, ...lesson.datasets]) safeRelative(path);
    if (!lesson.content.endsWith('.md')) throw new Error(`Lesson content must be Markdown: ${lesson.id}`);
    if (lesson.videoUrl !== null) {
      let url: URL;
      try { url = new URL(lesson.videoUrl); } catch { throw new Error(`Invalid video URL in ${lesson.id}`); }
      if (url.protocol !== 'https:' || !['youtube.com','www.youtube.com','youtu.be'].includes(url.hostname) || url.username || url.password) throw new Error(`Unsafe video URL in ${lesson.id}`);
    }
  }
  safeRelative(course.overview); safeRelative(course.projectRoot);
  return course;
}
export function checkedFile(root: string, path: string): string {
  const full = contentPath(root, path);
  if (lstatSync(full).isSymbolicLink()) throw new Error(`Symlink not permitted: ${path}`);
  const realRoot = realpathSync(root);
  const real = realpathSync(full);
  if (relative(realRoot, real).startsWith('..')) throw new Error(`Path escapes package: ${path}`);
  return full;
}
export function loadBundledCourse(root: string): Course {
  const course = parseCourse(readFileSync(checkedFile(root, 'course.json'), 'utf8'));
  for (const path of [course.overview, ...course.lessons.map(l => l.content)]) {
    if (readFileSync(checkedFile(root, path)).byteLength > 1_000_000) throw new Error(`Content file too large: ${path}`);
  }
  return course;
}
