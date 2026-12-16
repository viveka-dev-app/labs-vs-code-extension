import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath, stat, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import type * as vscode from 'vscode';
import { Course, Lesson } from '../content/catalogue';

export interface Probe { executable: string; version: string; compatible: boolean }
export const MIN_PYTHON_VERSION = '3.12';
export function supportsPython(version: string): boolean {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return !!parts && Number(parts[1]) === 3 && Number(parts[2]) >= 12;
}
export interface Diagnostic { ok: boolean; message: string }
export function importFailure(name: string, output: string): string {
  const blocked = /Application Control policy has blocked this file/i.test(output);
  const native = /DLL load failed/i.test(output);
  const module = /while importing ([A-Za-z_][\w.]*)/.exec(output)?.[1] ?? name;
  if (blocked) return `${name} cannot import because Windows Application Control blocked the native ${module} module. The package may be installed correctly; Repair Environment cannot override this policy. Ask your device administrator to review the ${module} block in Event Viewer > Applications and Services Logs > Microsoft > Windows > CodeIntegrity > Operational, or use an approved development environment. Do not disable the policy.\nDetails:\n${output}`;
  if (native) return `${name} cannot import because a native DLL for ${module} failed to load. Run Repair Environment, then retry Check Environment. If it still fails, check the DLL dependency and device policy with your administrator.\nDetails:\n${output}`;
  const missing = /No module named ['"]([^'"]+)['"]/.exec(output)?.[1];
  if (missing) return `${name} cannot import because ${missing} is missing. Run Repair Environment, then retry Check Environment.\nDetails:\n${output}`;
  return `${name} import failed. Review the traceback and repair the environment or lesson source as appropriate.\nDetails:\n${output}`;
}
export interface RuntimeProvider { discover(selected?: string): Promise<Probe[]>; check(root: string, course: Course, onDiagnostic?: (diagnostic: Diagnostic) => void): Promise<Diagnostic[]>; setup(root: string, course: Course, selected: string, repair?: boolean): Promise<void>; run(root: string, course: Course, lesson: Lesson, env?: Record<string, string | null>, runId?: string): Promise<void>; stop(root: string): Promise<void> }
export const venvPython = (root: string): string => join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const versionCode = 'import json,sys; print(json.dumps({"executable":sys.executable,"version":"%d.%d.%d"%sys.version_info[:3]}))';
export async function processResult(exe: string, args: string[], cwd?: string, timeout = 10000, onOutput?: (text: string) => void): Promise<{ code: number | null; output: string }> {
  return new Promise((done, fail) => {
    const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^VIVEKA_|.*(?:KEY|TOKEN|SECRET|PASSWORD|AUTH|CREDENTIAL)$/i.test(name)));
    const child = spawn(exe, args, { cwd, shell: false, windowsHide: true, env: { ...cleanEnv, PYTHONNOUSERSITE: '1', PYTHONUNBUFFERED: '1' } });
    let output = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('error', error => { clearTimeout(timer); fail(error); });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { const text = String(chunk); output = (output + text).slice(-100_000); onOutput?.(text); });
    child.on('close', code => { clearTimeout(timer); done({ code, output }); });
  });
}
export async function probe(exe: string, prefix: string[] = []): Promise<Probe> {
  const result = await processResult(exe, [...prefix, '-c', versionCode]);
  if (result.code !== 0) throw new Error(result.output || `Python probe failed: ${exe}`);
  const data = JSON.parse(result.output.trim()) as { executable: string; version: string };
  return { ...data, compatible: supportsPython(data.version) };
}
export async function safeProjectFile(root: string, name: string): Promise<string> {
  if (!name || name.includes('\\') || name.includes(':') || name.split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Invalid project path: ${name}`);
  const base = await realpath(root);
  const path = resolve(base, name);
  if (relative(base, path).startsWith('..')) throw new Error(`Project path escapes workspace: ${name}`);
  const segments = name.split('/');
  let current = base;
  for (const segment of segments) { current = join(current, segment); if ((await lstat(current)).isSymbolicLink()) throw new Error(`Symlink not permitted: ${name}`); }
  if (relative(base, await realpath(path)).startsWith('..')) throw new Error(`Project path escapes workspace: ${name}`);
  return path;
}
export class PythonRuntimeProvider implements RuntimeProvider {
  private readonly active = new Map<string, { task: vscode.Task; started: number; lesson: string; runId?: string; cancelled?: boolean }>();
  constructor(private readonly log: vscode.OutputChannel, private readonly onRunEnd?: (message: string, lessonId: string, exitCode: number | undefined, runId?: string, cancelled?: boolean) => void) {}
  async discover(selected?: string): Promise<Probe[]> {
    const candidates: { exe: string; prefix: string[] }[] = selected ? [{ exe: selected, prefix: [] }] : process.platform === 'win32' ? ['3.12', '3.13', '3.14', '3.15'].map(version => ({ exe: 'py', prefix: [`-${version}`] })).concat([{ exe: 'python', prefix: [] }]) : ['python3.12', 'python3.13', 'python3.14', 'python3.15', 'python3'].map(exe => ({ exe, prefix: [] }));
    const found = await Promise.all(candidates.map(async c => { try { return await probe(c.exe, c.prefix); } catch { return undefined; } }));
    return [...new Map(found.filter((p): p is Probe => !!p).map(p => [p.executable, p])).values()];
  }
  async check(root: string, course: Course, onDiagnostic?: (diagnostic: Diagnostic) => void): Promise<Diagnostic[]> {
    const result: Diagnostic[] = [];
    const emit = (diagnostic: Diagnostic): void => { result.push(diagnostic); onDiagnostic?.(diagnostic); };
    const python = venvPython(root);
    try {
      if ((await lstat(join(root, '.venv'))).isSymbolicLink() || (await lstat(python)).isSymbolicLink()) throw new Error('Unexpected environment symlink.');
      const p = await probe(python);
      emit({ ok: p.compatible, message: `Python ${p.version} at ${p.executable}${p.compatible ? '' : '; select Python 3.12 or newer and repair the environment'}` });
    } catch (error) { emit({ ok: false, message: `Virtual environment missing or invalid: ${String(error)}. Run Setup Environment.` }); return result; }
    try { await stat(join(root, '.viveka', 'project.json')); emit({ ok: true, message: 'Project identity is readable.' }); }
    catch { emit({ ok: false, message: 'Project metadata is inaccessible; check workspace permissions.' }); }
    if (course.runtime?.requirements) {
      try {
        const file = await safeProjectFile(root, course.runtime.requirements);
        const lines = (await readFile(file, 'utf8')).split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
        for (const line of lines) {
          const match = /^([A-Za-z0-9_.-]+)==([A-Za-z0-9_.+-]+)$/.exec(line);
          if (!match) { emit({ ok: false, message: `Unsupported or unlocked requirement ${line}; review the dependency file.` }); continue; }
          const found = await processResult(python, ['-c', 'import importlib.metadata,sys; print(importlib.metadata.version(sys.argv[1]))', match[1]], root);
          const version = found.output.trim();
          emit({ ok: found.code === 0 && version === match[2], message: found.code === 0 && version === match[2] ? `${match[1]} ${version} installed.` : `${match[1]} requires ${match[2]}, found ${found.code === 0 ? version : 'missing'}; run Repair Environment.` });
        }
        const check = await processResult(python, ['-m', 'pip', 'check'], root, 30000);
        emit({ ok: check.code === 0, message: check.code === 0 ? `No conflicts among installed packages (${file}); required packages checked separately.` : `Dependency conflict: ${check.output}. Run Repair Environment.` });
      } catch (error) { emit({ ok: false, message: `Dependency check failed: ${String(error)}` }); }
    }
    for (const name of course.runtime?.imports ?? []) {
      const check = await processResult(python, ['-c', `import ${name}`], root);
      const ok = check.code === 0;
      emit({ ok, message: ok ? `${name} imports.` : importFailure(name, check.output) });
    }
    for (const lesson of course.lessons) if (lesson.run) {
      try { await safeProjectFile(root, `${lesson.run.module.replaceAll('.', '/')}.py`); }
      catch { emit({ ok: false, message: `${lesson.title}: entry point missing or unsafe; restore the reviewed project file.` }); }
    }
    return result;
  }
  async setup(root: string, course: Course, selected: string, repair = false): Promise<void> {
    const p = await probe(selected);
    if (!p.compatible) throw new Error(`Python ${p.version} is unsupported. Select Python 3.12 or newer.`);
    const python = venvPython(root);
    let exists = false;
    try { await lstat(join(root, '.venv')); exists = true; } catch { /* absent */ }
    if (exists) { if ((await lstat(join(root, '.venv'))).isSymbolicLink() || (await lstat(python)).isSymbolicLink()) throw new Error('Existing .venv contains an unexpected symlink.'); const current = await probe(python); if (!current.compatible) throw new Error('Existing .venv is incompatible. Move it aside manually before setup.'); }
    else {
      this.log.appendLine(`Creating .venv with ${p.executable}`);
      const created = await processResult(p.executable, ['-m', 'venv', join(root, '.venv')], root, 120000, text => this.log.append(text));
      if (created.code !== 0) throw new Error('Virtual environment creation failed. See execution logs.');
    }
    if (course.runtime?.requirements) {
      const file = await safeProjectFile(root, course.runtime.requirements);
      const hash = createHash('sha256').update(await readFile(file)).digest('hex');
      const stamp = join(root, '.viveka', 'requirements.sha256');
      let previous = ''; try { previous = await readFile(stamp, 'utf8'); } catch { /* first setup */ }
      if (repair || previous !== hash) {
        this.log.appendLine(`Installing reviewed dependencies from ${file}`);
        const installed = await processResult(python, ['-u', '-m', 'pip', 'install', '--progress-bar', 'off', '-r', file], root, 600000, text => this.log.append(text));
        if (installed.code !== 0) throw new Error('Dependency installation failed. See execution logs and use Repair Environment.');
        const consistency = await processResult(python, ['-m', 'pip', 'check'], root, 30000);
        if (consistency.code !== 0) throw new Error(`Dependency conflict: ${consistency.output}`);
        await mkdir(join(root, '.viveka'), { recursive: true });
        await writeFile(stamp, hash);
      } else this.log.appendLine('Requirements unchanged; installation skipped.');
    }
  }
  async run(root: string, course: Course, lesson: Lesson, env?: Record<string, string | null>, runId?: string): Promise<void> {
    const vscode = await import('vscode');
    if (!lesson.run || !course.runtime) throw new Error('This lesson has no reviewed run entry point.');
    if (this.active.has(root)) throw new Error('A Viveka task is already running in this project.');
    await safeProjectFile(root, `${lesson.run.module.replaceAll('.', '/')}.py`);
    const p = await probe(venvPython(root));
    if (!p.compatible) throw new Error('Prepare a Python 3.12 or newer environment first.');
    const task = new vscode.Task({ type: 'viveka', lesson: lesson.id }, vscode.TaskScope.Workspace, `Run ${lesson.title}`, 'Viveka Labs', new vscode.ProcessExecution(venvPython(root), ['-m', lesson.run.module, ...lesson.run.args], { cwd: root, env: { ...env, PYTHONNOUSERSITE: '1' } }));
    task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, panel: vscode.TaskPanelKind.Dedicated, clear: false };
    const started = Date.now(); this.active.set(root, { task, started, lesson: lesson.id, runId });
    this.log.appendLine(`Running ${lesson.run.module} in ${root}`);
    const listener = vscode.tasks.onDidEndTaskProcess(event => {
      if (event.execution.task !== task) return;
      const activeEntry = this.active.get(root);
      const cancelled = activeEntry?.cancelled === true;
      const runId = activeEntry?.runId;
      listener.dispose(); this.active.delete(root);
      this.log.appendLine(`${lesson.title}: ${event.exitCode === undefined ? 'cancelled or unknown exit' : `exit ${event.exitCode}`} after ${((Date.now() - started) / 1000).toFixed(1)}s`);
      this.onRunEnd?.(event.exitCode === 0 && !cancelled ? '$(check) Viveka: run exited 0' : `$(warning) Viveka: ${cancelled ? 'run stopped' : event.exitCode === undefined ? 'run stopped' : `exit ${event.exitCode}`}`,lesson.id,event.exitCode,runId,cancelled);
    });
    try { await vscode.tasks.executeTask(task); } catch (error) { listener.dispose(); this.active.delete(root); throw error; }
  }
  async stop(root: string): Promise<void> {
    const vscode = await import('vscode');
    const active = this.active.get(root); if (!active) throw new Error('No Viveka lesson is running.');
    const activeEntry = this.active.get(root); if (activeEntry) activeEntry.cancelled = true;
    const executions = vscode.tasks.taskExecutions.filter(e => e.task === active.task);
    for (const execution of executions) execution.terminate();
    this.log.appendLine(`Stop requested for ${active.lesson}; verify child processes have exited.`);
  }
}

