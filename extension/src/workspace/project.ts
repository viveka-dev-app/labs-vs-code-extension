import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, realpath, lstat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { ContentProvider, Course, safeRelative } from '../content/catalogue';

export interface ProjectIdentity { schemaVersion: 1; courseId: string; courseVersion: string; projectId: string; createdAt: string }
export async function createProject(provider: ContentProvider, course: Course, destination: string): Promise<ProjectIdentity> {
  const files = await provider.projectFiles(course);
  const root = resolve(destination);
  await mkdir(root, { recursive: true });
  const rootReal = await realpath(root);
  if ((await readdir(root)).length) throw new Error('Choose an empty project folder. Existing files are preserved.');
  for (const file of files) {
    safeRelative(file.path);
    const target = join(rootReal, file.path);
    if (relative(rootReal, target).startsWith('..')) throw new Error(`Project path escapes folder: ${file.path}`);
    await mkdir(dirname(target), { recursive: true });
    const handle = await open(target, 'wx');
    try { await handle.writeFile(file.data); } finally { await handle.close(); }
  }
  const identity: ProjectIdentity = { schemaVersion: 1, courseId: course.id, courseVersion: course.version, projectId: randomUUID(), createdAt: new Date().toISOString() };
  await mkdir(join(rootReal, '.viveka'), { recursive: true });
  const handle = await open(join(rootReal, '.viveka', 'project.json'), 'wx');
  try { await handle.writeFile(JSON.stringify(identity, null, 2)); } finally { await handle.close(); }
  return identity;
}
export async function readProject(destination: string, course: Course): Promise<ProjectIdentity> {
  const root = await realpath(destination);
  const metadata = join(root, '.viveka', 'project.json');
  if ((await lstat(metadata)).isSymbolicLink()) throw new Error('Project identity cannot be a symlink.');
  const value: unknown = JSON.parse(await readFile(metadata, 'utf8'));
  if (!value || typeof value !== 'object') throw new Error('Invalid project identity.');
  const id = value as ProjectIdentity;
  if (id.schemaVersion !== 1 || id.courseId !== course.id || id.courseVersion !== course.version || !/^[0-9a-f-]{36}$/.test(id.projectId)) throw new Error('Project identity does not match the bundled course.');
  return id;
}
