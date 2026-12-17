import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, lstat, writeFile, appendFile } from 'node:fs/promises';
import { join, relative, isAbsolute } from 'node:path';
import { normalizeEvent } from './normalizer';
import { TraceStore } from './store';
import type { RunStatus } from './types';

const runIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const lessonIdPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
function traceDirectory(root: string, lessonId: string): string {
  if (!lessonIdPattern.test(lessonId)) throw new Error('Invalid lesson trace identity.');
  return join(root, '.viveka', 'traces', lessonId);
}
function within(root: string, path: string): boolean { const rel = relative(root, path); return rel !== '..' && !rel.startsWith('..\\') && !rel.startsWith('../') && !isAbsolute(rel); }
async function checkedDirectory(root: string, lessonId: string, create: boolean): Promise<string> {
  const dir = traceDirectory(root, lessonId);
  if (create) await mkdir(dir, { recursive: true });
  const [base, resolved] = await Promise.all([realpath(root), realpath(dir)]);
  if (!within(base, resolved)) throw new Error('Trace directory escapes the project.');
  return dir;
}
function lifecycle(runId: string, type: 'run.started' | 'run.ended', fields: object): string {
  return JSON.stringify({ schemaVersion: 1, eventId: randomUUID(), runId, producerId: 'extension', producerSequence: type === 'run.started' ? 1 : 2, timestampMs: Date.now(), type, ...fields }) + '\n';
}
export async function createRunTrace(root: string, lessonId: string, runId: string): Promise<string> {
  if (!runIdPattern.test(runId)) throw new Error('Invalid run trace identity.');
  const dir = await checkedDirectory(root, lessonId, true);
  const path = join(dir, `${runId}.jsonl`);
  await writeFile(path, lifecycle(runId, 'run.started', { lessonKey: lessonId }), { flag: 'wx' });
  return path;
}
export async function finishRunTrace(path: string, runId: string, status: Exclude<RunStatus, 'starting' | 'running'>): Promise<void> {
  if (!runIdPattern.test(runId)) throw new Error('Invalid run trace identity.');
  await appendFile(path, lifecycle(runId, 'run.ended', { status }));
}
export async function loadLessonTraces(root: string, lessonId: string, store: TraceStore, warn: (message: string) => void): Promise<void> {
  let dir: string;
  try { dir = await checkedDirectory(root, lessonId, false); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; warn(`Trace history unavailable for ${lessonId}.`); return; }
  let names: string[];
  try { names = await readdir(dir); } catch { warn(`Trace history unavailable for ${lessonId}.`); return; }
  const files = names.filter(name => runIdPattern.test(name.replace(/\.jsonl$/, '')) && name.endsWith('.jsonl'));
  const results = await Promise.allSettled(files.map(async name => ({ name, info: await lstat(join(dir, name)) })));
  const entries = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  entries.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs);
  for (const { name, info } of entries.slice(0, 10).reverse()) {
    const runId = name.slice(0, -6);
    if (store.getRun(runId)) continue;
    if (!info.isFile() || info.size > 10_000_000) { warn(`Skipped oversized or invalid trace for ${lessonId}.`); continue; }
    try {
      const lines = (await readFile(join(dir, name), 'utf8')).split(/\r?\n/).filter(Boolean);
      const first = lines.length ? JSON.parse(lines[0]) as Record<string, unknown> : {};
      if (first.type !== 'run.started' || first.lessonKey !== lessonId || first.runId !== runId) { warn(`Skipped unverified trace for ${lessonId}.`); continue; }
      store.startRun(runId, lessonId, typeof first.timestampMs === 'number' ? first.timestampMs : info.birthtimeMs);
      for (const line of lines) {
        try { const event = normalizeEvent(JSON.parse(line) as unknown, runId).event; if (event) store.ingest(runId, event, info.mtimeMs); }
        catch { warn(`Skipped malformed event in ${lessonId} trace.`); }
      }
      if (store.getRun(runId)?.status === 'running' || store.getRun(runId)?.status === 'starting') store.finalizeRun(runId, 'interrupted', info.mtimeMs);
    } catch { warn(`Could not read trace for ${lessonId}.`); }
  }
}
