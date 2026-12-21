import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import Ajv from 'ajv';

export interface Lesson { id: string; title: string; content: string; objectives: string[]; instructions: string[]; prerequisites: string[]; videoUrl: string | null; video?: { uri: string; kind: 'external' | 'local' | 'approvedEmbed'; title?: string; durationSeconds?: number; captionsUri?: string }; kind?: 'lesson' | 'capstone'; execution?: { enabled: boolean; usageEnabled?: boolean; simulatorEnabled?: boolean }; files: string[]; datasets: string[]; expectedBehaviour: string; hints: string[]; durationMinutes?: number; difficulty?: string; moduleLabel?: string; lessonLabel?: string; reference?: string; assessments?: Assessment[]; run?: { kind: 'pythonModule'; module: string; args: string[]; interactive: boolean; requiresLlm?: boolean; requiresEmbedding?: boolean } }
export type Assessment = { id: string; kind: 'manual'; label: string } | { id: string; kind: 'multipleChoice'; question: string; options: string[]; answer: number } | { id: string; kind: 'pytest'; targets: string[] } | { id: string; kind: 'expectedOutput'; text: string } | { id: string; kind: 'json'; requiredKeys: string[] };
/** Explicit capability gate: capstone kind AND execution enabled AND simulator capability enabled. */
export function capstoneSimulatorEnabled(lesson: Pick<Lesson, 'kind' | 'execution'>): boolean {
  return lesson.kind === 'capstone' && lesson.execution?.enabled === true && lesson.execution?.simulatorEnabled === true;
}
export interface Course { schemaVersion: 1; id: string; version: string; title: string; description: string; overview: string; projectRoot: string; lessons: Lesson[]; runtime?: { kind: 'python'; minMajorMinor: '3.12'; requirements: string | null; imports: string[] } }
export interface ContentProvider { listCourses(): Promise<Course[]>; readText(course: Course, path: string): Promise<string>; projectFiles(course: Course): Promise<{ path: string; data: Buffer }[]> }

const strings = { type: 'array', items: { type: 'string' } };
const runSchema = { type: 'object', additionalProperties: false, required: ['kind','module','args','interactive'], properties: { kind: { const: 'pythonModule' }, module: { type: 'string', pattern: '^[A-Za-z_][A-Za-z_0-9]*(\\.[A-Za-z_][A-Za-z_0-9]*)+$' }, args: { type: 'array', maxItems: 16, items: { type: 'string', maxLength: 200 } }, interactive: { type: 'boolean' }, requiresLlm: { type: 'boolean' }, requiresEmbedding: { type: 'boolean' } } };
const assessmentSchema = { oneOf: [{ type:'object', additionalProperties:false, required:['id','kind','label'], properties:{id:{type:'string'},kind:{const:'manual'},label:{type:'string'}} },{type:'object',additionalProperties:false,required:['id','kind','question','options','answer'],properties:{id:{type:'string'},kind:{const:'multipleChoice'},question:{type:'string'},options:strings,answer:{type:'integer',minimum:0}}},{type:'object',additionalProperties:false,required:['id','kind','targets'],properties:{id:{type:'string'},kind:{const:'pytest'},targets:strings}},{type:'object',additionalProperties:false,required:['id','kind','text'],properties:{id:{type:'string'},kind:{const:'expectedOutput'},text:{type:'string'}}},{type:'object',additionalProperties:false,required:['id','kind','requiredKeys'],properties:{id:{type:'string'},kind:{const:'json'},requiredKeys:strings}}] };
const lessonSchema = { type: 'object', additionalProperties: false, required: ['id','title','content','objectives','instructions','prerequisites','videoUrl','files','datasets','expectedBehaviour','hints'], properties: { id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' }, title: { type: 'string', minLength: 1 }, content: { type: 'string' }, objectives: strings, instructions: strings, prerequisites: strings, videoUrl: { type: ['string','null'] }, video: { type:'object', additionalProperties:false, required:['uri','kind'], properties:{uri:{type:'string'},kind:{enum:['external','local','approvedEmbed']},title:{type:'string'},durationSeconds:{type:'integer',minimum:0},captionsUri:{type:'string'}} }, kind:{enum:['lesson','capstone']}, execution:{type:'object',additionalProperties:false,required:['enabled'],properties:{enabled:{type:'boolean'},usageEnabled:{type:'boolean'},simulatorEnabled:{type:'boolean'}}}, files: strings, datasets: strings, expectedBehaviour: { type: 'string' }, hints: strings, durationMinutes:{type:'integer',minimum:1},difficulty:{type:'string'},moduleLabel:{type:'string'},lessonLabel:{type:'string'},reference:{type:'string'},assessments:{type:'array',items:assessmentSchema}, run: runSchema } };
const schema = { type: 'object', additionalProperties: false, required: ['schemaVersion','id','version','title','description','overview','projectRoot','lessons'], properties: { schemaVersion: { const: 1 }, id: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' }, version: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' }, title: { type: 'string', minLength: 1 }, description: { type: 'string' }, overview: { type: 'string' }, projectRoot: { type: 'string' }, runtime: { type: 'object', additionalProperties: false, required: ['kind','minMajorMinor','requirements','imports'], properties: { kind: { const: 'python' }, minMajorMinor: { const: '3.12' }, requirements: { type: ['string','null'] }, imports: strings } }, lessons: { type: 'array', minItems: 1, maxItems: 100, items: lessonSchema } } };
const validate = new Ajv({ allErrors: true }).compile(schema);
export function safeRelative(path: string): string {
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes(':') || path.split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Unsafe package path: ${path}`);
  return path;
}
export function youtubeVideoId(uri: string): string | undefined {
  try {
    const url = new URL(uri);
    if (url.protocol !== 'https:' || url.username || url.password) return undefined;
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) : ['youtube.com','www.youtube.com'].includes(url.hostname) && url.pathname === '/watch' ? url.searchParams.get('v') : undefined;
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
  } catch { return undefined; }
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
    for (const path of [lesson.content, ...lesson.files, ...lesson.datasets, ...(lesson.reference ? [lesson.reference] : [])]) safeRelative(path);
    const assessmentIds = new Set<string>();
    for (const assessment of lesson.assessments ?? []) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(assessment.id) || assessmentIds.has(assessment.id)) throw new Error(`Invalid or duplicate assessment ID: ${assessment.id}`);
      assessmentIds.add(assessment.id);
      if (assessment.kind === 'pytest') for (const target of assessment.targets) safeRelative(target);
      if (assessment.kind === 'multipleChoice' && (assessment.options.length < 2 || assessment.answer >= assessment.options.length)) throw new Error(`Invalid multiple choice assessment: ${assessment.id}`);
    }
    if (!lesson.content.endsWith('.md')) throw new Error(`Lesson content must be Markdown: ${lesson.id}`);
    if (lesson.run) {
      if (!course.runtime) throw new Error(`Run requires a course runtime: ${lesson.id}`);
      if (lesson.run.args.some(arg => [...arg].some(char => char.charCodeAt(0) < 32))) throw new Error(`Invalid run arguments: ${lesson.id}`);
      const modulePath = `${lesson.run.module.replaceAll('.', '/')}.py`;
      if (!lesson.files.includes(modulePath)) throw new Error(`Run module is not a reviewed lesson file: ${modulePath}`);
    }
    if (lesson.videoUrl !== null) {
      let url: URL;
      try { url = new URL(lesson.videoUrl); } catch { throw new Error(`Invalid video URL in ${lesson.id}`); }
      if (url.protocol !== 'https:' || !['youtube.com','www.youtube.com','youtu.be'].includes(url.hostname) || url.username || url.password) throw new Error(`Unsafe video URL in ${lesson.id}`);
    }
    if (lesson.video) {
      if (lesson.video.kind === 'local') {
        safeRelative(lesson.video.uri);
        if (lesson.video.captionsUri) safeRelative(lesson.video.captionsUri);
      } else {
        let url: URL;
        try { url = new URL(lesson.video.uri); } catch { throw new Error(`Invalid video URL in ${lesson.id}`); }
        if (url.protocol !== 'https:' || !['youtube.com','www.youtube.com','youtu.be'].includes(url.hostname) || url.username || url.password) throw new Error(`Unsafe video URL in ${lesson.id}`);
        if (lesson.video.kind === 'approvedEmbed' && !youtubeVideoId(lesson.video.uri)) throw new Error(`Unsupported embed URL in ${lesson.id}`);
      }
    }
    if (lesson.execution?.simulatorEnabled && (lesson.kind !== 'capstone' || !lesson.execution.enabled)) throw new Error(`Simulator requires an execution-enabled capstone: ${lesson.id}`);
  }
  safeRelative(course.overview); safeRelative(course.projectRoot);
  if (course.runtime?.requirements) safeRelative(course.runtime.requirements);
  if (course.runtime?.imports.some(name => !/^[A-Za-z_][A-Za-z_0-9]*(\.[A-Za-z_][A-Za-z_0-9]*)*$/.test(name))) throw new Error('Invalid import diagnostic.');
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
