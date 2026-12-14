import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export interface Lesson { id: string; title: string; content: string }
export interface Course { schemaVersion: 1; id: string; version: string; title: string; description: string; overview: string; lessons: Lesson[] }
const idPattern = /^[a-z0-9][a-z0-9-]*$/;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function relativeMarkdown(value: unknown): value is string {
  return typeof value === 'string' && value.endsWith('.md') && !value.includes('\\') && !value.startsWith('/') && !value.split('/').some(part => part === '..' || part === '.' || part === '');
}
export function parseCourse(raw: string): Course {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Course catalogue is malformed JSON.'); }
  if (!object(value) || value.schemaVersion !== 1) throw new Error('Unsupported or missing course schema version.');
  if (typeof value.id !== 'string' || !idPattern.test(value.id) || typeof value.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(value.version) || typeof value.title !== 'string' || !value.title.trim() || typeof value.description !== 'string' || !relativeMarkdown(value.overview) || !Array.isArray(value.lessons)) throw new Error('Course catalogue has invalid fields.');
  const ids = new Set<string>();
  for (const lesson of value.lessons) {
    if (!object(lesson) || typeof lesson.id !== 'string' || !idPattern.test(lesson.id) || ids.has(lesson.id) || typeof lesson.title !== 'string' || !lesson.title.trim() || !relativeMarkdown(lesson.content)) throw new Error('Course catalogue has an invalid or duplicate lesson.');
    ids.add(lesson.id);
  }
  if (value.lessons.length === 0) throw new Error('Course catalogue has no lessons.');
  return value as unknown as Course;
}
export function contentPath(root: string, relative: string): string {
  if (!relativeMarkdown(relative)) throw new Error('Invalid content path.');
  const absolute = resolve(root, relative);
  if (!absolute.startsWith(resolve(root) + sep)) throw new Error('Content path escapes the course.');
  return absolute;
}
export function loadBundledCourse(root: string): Course {
  const course = parseCourse(readFileSync(resolve(root, 'course.json'), 'utf8'));
  for (const file of [course.overview, ...course.lessons.map(lesson => lesson.content)]) readFileSync(contentPath(root, file), 'utf8');
  return course;
}
