import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { checkedFile, ContentProvider, Course, loadBundledCourse, safeRelative } from './catalogue';

export class BundledContentProvider implements ContentProvider {
  constructor(private readonly root: string) {}
  async listCourses(): Promise<Course[]> {
    const course = loadBundledCourse(this.root);
    await this.projectFiles(course);
    return [course];
  }
  async readText(_course: Course, path: string): Promise<string> { return readFileSync(checkedFile(this.root, path), 'utf8'); }
  async projectFiles(course: Course): Promise<{ path: string; data: Buffer }[]> {
    const base = checkedFile(this.root, course.projectRoot);
    const files: { path: string; data: Buffer }[] = [];
    const visit = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__pycache__' || entry.name === '.venv' || entry.name.endsWith('.pyc')) continue;
        const path = join(dir, entry.name);
        const name = safeRelative(relative(base, path).replaceAll('\\', '/'));
        if (entry.isSymbolicLink()) throw new Error(`Symlink not permitted: ${name}`);
        if (entry.isDirectory()) visit(path);
        else if (entry.isFile()) {
          if (files.length >= 500 || statSync(path).size > 10_000_000) throw new Error('Project package exceeds safety limits.');
          files.push({ path: name, data: readFileSync(checkedFile(this.root, `${course.projectRoot}/${name}`)) });
        } else throw new Error(`Unsupported project entry: ${name}`);
      }
    };
    visit(base);
    for (const lesson of course.lessons) {
      for (const name of [...lesson.files, ...lesson.datasets, ...(lesson.assessments ?? []).flatMap(a => a.kind === 'pytest' ? a.targets : [])]) if (!files.some(f => f.path === name)) throw new Error(`Missing project asset: ${name}`);
      if (lesson.reference) checkedFile(this.root, lesson.reference);
    }
    if (course.runtime?.requirements && !files.some(f => f.path === course.runtime?.requirements)) throw new Error('Missing requirements file.');
    return files;
  }
}
