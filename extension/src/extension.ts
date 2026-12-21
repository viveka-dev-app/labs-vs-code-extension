import * as vscode from 'vscode';
import { join } from 'node:path';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { BundledContentProvider } from './content/bundled';
import { Course, Lesson, capstoneSimulatorEnabled } from './content/catalogue';
import { CoursesPanel } from './ui/coursesPanel';
import { createProject, readProject } from './workspace/project';
import { PythonRuntimeProvider } from './runtime/python';
import { configureHttpsProxy, launchEnvironment, LLMProvider, nodeFetcher, OllamaProvider, OpenRouterProvider, ModelInfo, Usage } from './providers/provider';
import { LocalProgressRepository, lessonProgress, completionPercentage, canComplete, adjacent } from './progress/progress';
import { BasicAssessmentProvider } from './assessment/assessment';
import { runPytest } from './assessment/pytest';
import { safeProjectFile } from './runtime/python';
import { TraceStore } from './trace/store';
import { TraceFileTailer } from './trace/tailer';
import { clearTraceHistory, createRunTrace, createRunTransport, finishRunTrace, loadLessonTraces } from './trace/persistence';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { summarizeUsage, UsageSummary } from './usage/usage';
import { PricingRegistry } from './cost/pricing';
import { buildCapstoneReport, compareScenarios, computeScenario, SimulatorReportInput } from './cost/simulator';
import type { RunSnapshot } from './trace/types';
import { LessonPanel } from './ui/lessonPanel';
import { SetupPanel } from './ui/setupTree';

function list(items: string[]): string { return items.length ? items.map(item => `- ${item.replace(/[<>]/g, '')}`).join('\n') : '_None_'; }
function lessonMarkdown(lesson: Lesson, body: string): string {
  return `# ${lesson.title}\n\n## Objectives\n${list(lesson.objectives)}\n\n## Prerequisites\n${list(lesson.prerequisites)}\n\n## Instructions\n${list(lesson.instructions)}\n\n## Starter files\n${list(lesson.files)}\n\n## Datasets\n${list(lesson.datasets)}\n\n## Expected behaviour\n${lesson.expectedBehaviour}\n\n## Hints\n${list(lesson.hints)}\n\n${lesson.videoUrl ? `[Watch video](${lesson.videoUrl})\n\n` : ''}---\n\n${body}`;
}
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const courseRoots = (await readdir(join(context.extensionPath, 'resources', 'courses'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const providers = new Map(courseRoots.map(id => [id, new BundledContentProvider(join(context.extensionPath, 'resources', 'courses', id))]));
  const courses: Course[] = [];
  for (const [id, bundled] of providers) {
    try { const loaded = await bundled.listCourses(); if (loaded[0]?.id !== id) throw new Error('Course identity does not match bundle directory.'); courses.push(...loaded); }
    catch (error) { void vscode.window.showErrorMessage(`Viveka Labs could not load ${id}: ${String(error)}`); }
  }
  const lessonIds = courses.flatMap(c => c.lessons.map(l => l.id));
  if (new Set(lessonIds).size !== lessonIds.length) throw new Error('Bundled lesson IDs must be unique across courses.');
  let course = courses[0];
  const openFolder = vscode.workspace.workspaceFolders?.[0];
  if (vscode.workspace.isTrusted && vscode.workspace.workspaceFolders?.length === 1 && openFolder?.uri.scheme === 'file') {
    for (const candidate of courses) { try { await readProject(openFolder.uri.fsPath, candidate); course = candidate; break; } catch { /* another course or no project */ } }
  }
  let provider = providers.get(course?.id ?? '') ?? providers.values().next().value!;
  const progressRepo = new LocalProgressRepository(context.globalState);
  const assessments = new BasicAssessmentProvider();
  const traceStore = new TraceStore();
  const activeTailers = new Map<string, TraceFileTailer>();
  const traceTransports = new Map<string, { dispose: () => Promise<void> }>();
  const tracePaths = new Map<string, string>();
  let pricingRegistry: PricingRegistry = { registryVersion: 'none', currency: 'USD', entries: [] };
  try { pricingRegistry = JSON.parse(readFileSync(join(context.extensionPath, 'resources', 'pricing', 'registry.json'), 'utf8')) as PricingRegistry; } catch { /* usage cost unavailable */ }
  const publicPricing = (): PricingRegistry => pricingRegistry;
  function usageForRun(runId: string): UsageSummary | null {
    const id = runId || traceStore.storeSnapshot().selectedRunId;
    if (!id) return null;
    const run = traceStore.getRun(id);
    if (!run) return null;
    return summarizeUsage(traceStore.getEvents(id).map(e => e.event), pricingRegistry, run);
  }
  function snapshotMessage(lessonId: string, snap: RunSnapshot | undefined, runs: string[]): Record<string, unknown> | null {
    if (!snap) return null;
    const lesson = course?.lessons.find(l => l.id === lessonId);
    return { type: 'snapshot', lessonId, run: snap.run, events: snap.events.map(e => e.event), revision: snap.revision,
      usageSummary: summarizeUsage(snap.events.map(e => e.event), pricingRegistry, snap.run),
      runs: runs.map(id => traceStore.getRun(id)), pricing: publicPricing(), simulatorCapable: lesson ? capstoneSimulatorEnabled(lesson) : false };
  }
  function refreshTracePreview(lessonId: string): void {
    const lesson = course?.lessons.find(l => l.id === lessonId);
    const runs = traceStore.listRuns(lessonId);
    const selected = traceStore.storeSnapshot().selectedRunId;
    const runId = selected && runs.includes(selected) ? selected : runs[0];
    const msg = runId ? snapshotMessage(lessonId, traceStore.snapshot(runId), runs) : { type: 'snapshot', lessonId, run: null, events: [], revision: 0, usageSummary: null, runs: [], pricing: publicPricing(), simulatorCapable: lesson ? capstoneSimulatorEnabled(lesson) : false };
    if (msg) panel.postTraceMessage(msg);
  }
  let environmentState='Not checked';
  let connectionState='Not tested';
  const panel = new LessonPanel(async (action, lessonId) => {
    if (!course?.lessons.some(l => l.id === lessonId)) return;
    if (action === 'retryGuide') { await vscode.commands.executeCommand('viveka.openLesson', lessonId); return; }
    await vscode.commands.executeCommand(`viveka.${action}`, lessonId);
    if (!['openSource','viewReference','nextLesson','previousLesson'].includes(action)) await refreshLessonPanel(false);
  }, async (url, lessonId) => {
    const lesson = course?.lessons.find(l => l.id === lessonId);
    if (lesson?.videoUrl === url || ((lesson?.video?.kind === 'external' || lesson?.video?.kind === 'approvedEmbed') && lesson.video.uri === url)) await vscode.env.openExternal(vscode.Uri.parse(url));
  }, join(context.extensionPath, 'resources', 'courses', course?.id ?? courseRoots[0] ?? ''));
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(LessonPanel.viewId,panel));
  panel.onTraceAction = (message) => {
    const m = message as Record<string, unknown>;
    const lesson = typeof m.lessonId === 'string' ? m.lessonId : panel.currentLessonId;
    const runs = lesson ? traceStore.listRuns(lesson) : [];
    const requestedRun = typeof m.runId === 'string' ? m.runId : undefined;
    const selected=traceStore.storeSnapshot().selectedRunId;
    const runId = requestedRun && runs.includes(requestedRun) ? requestedRun : selected && runs.includes(selected) ? selected : runs[0];
    if (m.type === 'ready' || m.type === 'resync') {
      if (runId) { const msg = lesson ? snapshotMessage(lesson, traceStore.snapshot(runId), runs) : null; if (msg) panel.postTraceMessage(msg); }
      else if (lesson) refreshTracePreview(lesson);
      return;
    }
    if (m.type === 'selectRun' && typeof m.runId === 'string') {
      if (runs.includes(m.runId) && traceStore.selectRun(m.runId)) { const msg = lesson ? snapshotMessage(lesson, traceStore.snapshot(m.runId), runs) : null; if (msg) panel.postTraceMessage(msg); }
      return;
    }
    if (m.type === 'simulatorExport' && lesson) {
      void (async () => {
        try {
          const currentLesson = course.lessons.find(l => l.id === lesson);
          if (!currentLesson || !capstoneSimulatorEnabled(currentLesson)) throw new Error('The Enterprise Simulator is available only for capstone lessons with explicit simulator capability.');
          if (!m.input || typeof m.input !== 'object') throw new Error('Simulator report inputs are missing.');
          const raw = m.input as Record<string, unknown>;
          let projectId = typeof raw.projectId === 'string' ? raw.projectId.slice(0, 120) : undefined;
          if (!projectId && course) {
            try { projectId = (await readProject(await projectRoot(), course)).projectId; } catch { /* project identity is optional for the report */ }
          }
          const input: SimulatorReportInput = {
            projectId,
            runId: typeof raw.runId === 'string' && runId === raw.runId ? raw.runId : runId,
            baseline: raw.baseline as SimulatorReportInput['baseline'],
            optimized: raw.optimized as SimulatorReportInput['optimized'],
            hypothesis: typeof raw.hypothesis === 'string' ? raw.hypothesis.slice(0, 4000) : '',
            evaluationNotes: typeof raw.evaluationNotes === 'string' ? raw.evaluationNotes.slice(0, 4000) : '',
            observedCoverage: usageForRun(runId ?? '')?.coverage,
          };
          const baseline = computeScenario(input.baseline, pricingRegistry);
          const optimized = computeScenario(input.optimized, pricingRegistry);
          if (!baseline.valid && !optimized.valid) throw new Error('Fix simulator input errors before exporting the report.');
          const comparison = compareScenarios(baseline, optimized, input.baseline, input.optimized);
          const report = buildCapstoneReport(input, pricingRegistry, comparison);
          if (m.format === 'copy') {
            await vscode.env.clipboard.writeText(report);
            panel.postTraceMessage({ type: 'simulatorExportResult', lessonId: lesson, ok: true, message: 'Capstone report Markdown copied to the clipboard.' });
          } else {
            if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace to export the capstone report.');
            const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(join(await projectRoot(), '.viveka', 'reports', `${runId ?? 'simulation'}-capstone-report.md`)), filters: { Markdown: ['md'] }, saveLabel: 'Export capstone report' });
            if (!target) return;
            await mkdir(join(target.fsPath, '..'), { recursive: true });
            await vscode.workspace.fs.writeFile(target, Buffer.from(report, 'utf8'));
            panel.postTraceMessage({ type: 'simulatorExportResult', lessonId: lesson, ok: true, message: `Capstone report exported to ${target.fsPath}.` });
          }
        } catch (error) {
          panel.postTraceMessage({ type: 'simulatorExportResult', lessonId: lesson, ok: false, message: error instanceof Error ? error.message : 'Could not export the capstone report.' });
        }
      })();
      return;
    }
    if (m.type === 'inspect') {
      const snap = runId ? traceStore.snapshot(runId) : undefined;
      const found = snap?.events.find(e => e.event.eventId === m.eventId || (typeof m.invocationId === 'string' && e.event.invocationId === m.invocationId));
      panel.postTraceMessage({ type: 'inspectResult', requestId: m.requestId, details: found ? found.event : null });
    }
    if (m.type === 'openSource') {
      void (async () => {
        try {
          if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace to open captured source.');
          if (!lesson || typeof m.eventId !== 'string') return;
          const snap = runId ? traceStore.snapshot(runId) : undefined;
          const found = snap?.events.find(e => e.event.eventId === m.eventId)?.event;
          const source = found && 'error' in found ? found.error?.source : undefined;
          if (!source) throw new Error('No source location was captured for this error.');
          const root = await projectRoot();
          const file = await safeProjectFile(root, source.workspaceRelativePath);
          const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
          const line = Math.min(Math.max(0, (source.line ?? 1) - 1), Math.max(0, document.lineCount - 1));
          const column = Math.min(Math.max(0, (source.column ?? 1) - 1), document.lineAt(line).text.length);
          await vscode.window.showTextDocument(document, { selection: new vscode.Range(line, column, line, column) });
        } catch (error) {
          void vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not open the captured source location.');
        }
      })();
      return;
    }
  };
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openLabGuide', async () => vscode.commands.executeCommand(`${LessonPanel.viewId}.focus`)));
  const coursesPanel = new CoursesPanel(courses, context.workspaceState, () => panel.currentLessonId,
    async (courseId, lessonId) => { if (selectCourse(courseId)) await vscode.commands.executeCommand('viveka.openLesson', lessonId); },
    async (courseId, lessonId) => { if (selectCourse(courseId)) { await vscode.commands.executeCommand('viveka.openLesson', lessonId); await vscode.commands.executeCommand('viveka.runLesson', lessonId); } });
  function selectCourse(id: string): boolean {
    const selected = courses.find(candidate => candidate.id === id);
    const source = providers.get(id);
    if (!selected || !source) { void vscode.window.showErrorMessage('Unknown or unavailable Viveka course.'); return false; }
    if (course && course.id !== id && activeTailers.size) {
      void vscode.window.showWarningMessage('Wait for the current lesson run to finish before switching courses.');
      return false;
    }
    course = selected; provider = source;
    panel.setAssetRoot(join(context.extensionPath, 'resources', 'courses', id));
    coursesPanel.refresh();
    return true;
  }
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(CoursesPanel.viewId, coursesPanel));
  async function progress() { if (!course) throw new Error('Course unavailable.'); const root=await projectRoot(); const identity=await readProject(root,course); return progressRepo.load(course,identity.projectId); }
  async function selectedLesson(id?: string) { if (!course) throw new Error('Course unavailable.'); let last: string|undefined; try{last=(await progress()).lastLesson;}catch{/* first lesson remains available without a project */}return course.lessons.find(l=>l.id===(id??panel.currentLessonId??last)) ?? course.lessons[0]; }
  async function saveProgress(record: Awaited<ReturnType<typeof progress>>) { await progressRepo.save(record); coursesPanel.setProgress(record); if(panel.currentLessonId) await refreshLessonPanel(false); }
  async function refreshLessonPanel(reveal: boolean): Promise<void> {
    const lesson=course?.lessons.find(l=>l.id===panel.currentLessonId); if(!lesson)return;
    let record: Awaited<ReturnType<typeof progress>>|undefined;
    try{record=await progress();}catch{/* read-only catalogue */}
    const hints=context.workspaceState.get<number>(`viveka.hint.${course.version}.${lesson.id}`)??0;
    await panel.show(course,lesson,await provider.readText(course,lesson.content),{projectReady:!!record,trusted:vscode.workspace.isTrusted,provider:describe(),progress:record,revealedHints:hints},reveal);
  }
  const log = vscode.window.createOutputChannel('Viveka Labs Execution');
  context.subscriptions.push(log);
  async function liveOperation<T>(title: string, action: () => Promise<T>): Promise<T> {
    const started=Date.now();
    log.show(false);
    log.appendLine(`${title} started.`);
    const heartbeat=setInterval(()=>log.appendLine(`${title} is still running (${Math.round((Date.now()-started)/1000)} seconds).`),15000);
    try {
      const value=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title,cancellable:false},action);
      log.appendLine(`${title} finished in ${Math.round((Date.now()-started)/1000)} seconds.`);
      return value;
    } catch(error) {
      log.appendLine(`${title} failed after ${Math.round((Date.now()-started)/1000)} seconds: ${String(error)}`);
      throw error;
    } finally {clearInterval(heartbeat);}
  }
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 10);
  status.text = '$(circle-outline) Viveka: environment unchecked'; status.command = 'viveka.diagnostics'; status.show(); context.subscriptions.push(status);
  const runtime = new PythonRuntimeProvider(log, (message, lessonId, exitCode, runId, cancelled) => {
    status.text = message;
    void (async()=>{
      try{const record=await progress();const lesson=course.lessons.find(l=>l.id===lessonId);if(lesson){const p=lessonProgress(record,lesson);p.lastRun=exitCode===0&&!cancelled?'succeeded':cancelled||exitCode===undefined?'cancelled':'failed';if(exitCode===0&&!cancelled)p.lastSuccessfulExecution=new Date().toISOString();p.updatedAt=new Date().toISOString();record.lessons[lessonId]=p;await saveProgress(record);}}catch{/* project may have closed */}
    })();
    if(runId)void (async()=>{
      const terminal=cancelled?'cancelled':exitCode===0?'succeeded':exitCode===undefined?'interrupted':'failed';
      const tailer=activeTailers.get(runId);
      await tailer?.stop();
      activeTailers.delete(runId);
      const tracePath=tracePaths.get(runId);
      if(tracePath){try{const event=await finishRunTrace(tracePath,runId,terminal,exitCode);traceStore.ingest(runId,event,Date.now());}catch{log.appendLine('Trace warning: could not persist run completion.');}tracePaths.delete(runId);}
      const transport=traceTransports.get(runId);if(transport){try{await transport.dispose();}catch{log.appendLine('Trace warning: could not remove incoming trace.');}traceTransports.delete(runId);}
      const endedAt=Date.now();
      traceStore.finalizeRun(runId,terminal,endedAt);
      const snap=traceStore.snapshot(runId);
      if(snap){const msg=snapshotMessage(lessonId,snap,traceStore.listRuns(lessonId));if(msg)panel.postTraceMessage(msg);}
    })();
  });
  const llms: Record<'ollama'|'openrouter', LLMProvider> = { ollama: new OllamaProvider(), openrouter: new OpenRouterProvider() };
  const providerKey = 'viveka.llm.provider';
  const modelKey = (id: string): string => `viveka.llm.model.${id}`;
  const secretKey = 'viveka.openrouter.key';
  const active = (): LLMProvider | undefined => { const id = context.globalState.get<'ollama'|'openrouter'>(providerKey); return id ? llms[id] : undefined; };
  const selectedModel = (id: string): string | undefined => context.globalState.get<string>(modelKey(id));
  const accessKey = async (llm: LLMProvider): Promise<string | undefined> => llm.id === 'ollama' ? 'ollama' : context.secrets.get(secretKey);
  const describe = (): string => { const llm = active(); return llm ? `${llm.id} / ${selectedModel(llm.id) ?? 'no model selected'}` : 'No LLM provider selected'; };
  let autoPythonProject: string|undefined;
  let pythonDiscovery: Promise<void>|undefined;
  let ollamaModelsPromise: Promise<void>|undefined;
  function discoverPythonForSetup(): Promise<void> {
    if(pythonDiscovery)return pythonDiscovery;
    pythonDiscovery=(async()=>{
      let root: string;
      try { root=await projectRoot(); } catch { return; }
      if(autoPythonProject===root)return;
      const selected=context.workspaceState.get<string>('viveka.python.selected');
      if(!selected){environmentState='Discovering Python';setupTree.refresh();}
      try {
        const found=(await runtime.discover()).filter(p=>p.compatible);
        setupTree.setPythonChoices(found);
        const current=context.workspaceState.get<string>('viveka.python.selected');
        if(!current&&found[0]){await context.workspaceState.update('viveka.python.selected',found[0].executable);await context.workspaceState.update('viveka.python.version',found[0].version);}
        if(!selected)environmentState='Not checked';
        autoPythonProject=found.length?root:undefined;
      } catch { if(!selected)environmentState='Failed'; autoPythonProject=undefined; }
      setupTree.refresh();
    })().finally(()=>{pythonDiscovery=undefined;});
    return pythonDiscovery;
  }
  function loadOllamaModels(): Promise<void> {
    if(ollamaModelsPromise)return ollamaModelsPromise;
    ollamaModelsPromise=(async()=>{
      setupTree.setModelsLoading('ollama');connectionState='Listing models';setupTree.refresh();
      try {
        const models=await llms.ollama.listModels();
        if(!active())await context.globalState.update(providerKey,'ollama');
        if(active()?.id==='ollama'){setupTree.setModels('ollama',models.map(m=>({id:m.id,label:m.id})));connectionState='Not tested';}
        else setupTree.clearModels();
      } catch(error) {
        if(active()?.id==='ollama'){connectionState='Failed';setupTree.setModelsError('ollama',String(error));}
        else {setupTree.clearModels();if(!active())connectionState='Not tested';}
      }
      setupTree.refresh();
    })().finally(()=>{ollamaModelsPromise=undefined;});
    return ollamaModelsPromise;
  }
  async function autoSetupChoices(): Promise<void> {
    try { await discoverPythonForSetup(); }
    catch(error) { environmentState='Failed'; void vscode.window.showErrorMessage(String(error)); }
    if(active()?.id==='openrouter')return;
    await loadOllamaModels();
  }
  const setupTree=new SetupPanel(()=>{const llm=active();const folders=vscode.workspace.workspaceFolders;return {python:context.workspaceState.get<string>('viveka.python.selected'),pythonVersion:context.workspaceState.get<string>('viveka.python.version'),environment:environmentState,provider:llm?.id??'Not selected',model:llm&&selectedModel(llm.id),connection:connectionState,embeddingModel:context.globalState.get<string>('viveka.embedding.model'),projectReady:folders?.length===1&&folders[0].uri.scheme==='file',trusted:vscode.workspace.isTrusted};},async (action,value)=>{
    if(action==='saveKeyInline') {
      if(!value?.trim())return;
      await context.secrets.store(secretKey,value.trim());connectionState='Not tested';setupTree.refresh();return;
    }
    if(action==='forgetKeyInline') {await context.secrets.delete(secretKey);connectionState='Not tested';setupTree.refresh();return;}
    if(action==='discoverPythonInline') {
      await projectRoot();environmentState='Discovering Python';setupTree.refresh();
      try {setupTree.setPythonChoices((await runtime.discover()).filter(p=>p.compatible));environmentState='Not checked';}
      catch(error){environmentState='Failed';throw error;}
      setupTree.refresh();return;
    }
    if(action==='selectPythonInline') {
      const choice=value&&setupTree.availablePython(value);if(!choice)return;
      await projectRoot();await context.workspaceState.update('viveka.python.selected',choice.executable);await context.workspaceState.update('viveka.python.version',choice.version);environmentState='Not checked';setupTree.refresh();return;
    }
    if(action==='browsePythonInline') {
      await projectRoot();const uris=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,openLabel:'Select Python executable'});
      if(!uris?.[0]||uris[0].scheme!=='file')return;
      const found=await runtime.discover(uris[0].fsPath);if(!found[0]?.compatible)throw new Error('Select a working Python 3.12 or newer interpreter.');
      await context.workspaceState.update('viveka.python.selected',found[0].executable);await context.workspaceState.update('viveka.python.version',found[0].version);environmentState='Not checked';setupTree.refresh();return;
    }
    if(action==='selectProviderInline') {
      if(value!=='ollama'&&value!=='openrouter')return;
      await context.globalState.update(providerKey,value);connectionState='Not tested';setupTree.clearModels();if(value==='ollama')await loadOllamaModels();return;
    }
    if(action==='loadModelsInline') {
      const llm=active();if(!llm)return;
      const started=Date.now();
      log.appendLine(`${llm.id} model list started.`);
      setupTree.setModelsLoading(llm.id);connectionState='Listing models';setupTree.refresh();
      let timer: NodeJS.Timeout|undefined;
      try {
        const key=await accessKey(llm);
        log.appendLine(llm.id==='openrouter'?`OpenRouter key ${key?'found':'missing'} in SecretStorage.`:'Local Ollama needs no key.');
        if(llm.id==='openrouter'){
          const proxy=vscode.workspace.getConfiguration('http').get<string>('proxy') || process.env.HTTPS_PROXY || process.env.https_proxy;
          configureHttpsProxy(proxy);
          log.appendLine(`OpenRouter model transport: ${process.platform==='win32'?'Windows curl':proxy?'configured HTTPS proxy':'direct HTTPS'}.`);
        }
        const models=await Promise.race([
          llm.listModels(key),
          new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Loading models timed out after 20 seconds.')),20000);})
        ]);
        log.appendLine(`${llm.id} model list returned ${models.length} models in ${Date.now()-started} ms.`);
        if(active()?.id===llm.id){setupTree.setModels(llm.id,models.map(m=>({id:m.id,label:`${m.id}${llm.id==='openrouter'?(m.free?' (free)':' (check pricing)'):''}`})));connectionState='Not tested';setupTree.refresh();}
      }
      catch(error){log.appendLine(`${llm.id} model list failed after ${Date.now()-started} ms: ${String(error)}`);if(active()?.id===llm.id){connectionState='Failed';const proxy=vscode.workspace.getConfiguration('http').get<string>('proxy') || process.env.HTTPS_PROXY || process.env.https_proxy;setupTree.setModelsError(llm.id,llm.id==='openrouter'&&process.platform!=='win32'&&!proxy&&String(error).toLowerCase().includes('timed out')?'Direct HTTPS timed out. Check access to openrouter.ai:443 or configure the network proxy in VS Code http.proxy.':String(error));}}
      finally {if(timer)clearTimeout(timer);if(active()?.id===llm.id&&setupTree.snapshot().modelsLoading){connectionState='Failed';setupTree.setModelsError(llm.id,'Model loading did not finish. Check the Viveka Labs Execution output and retry.');}}
      return;
    }
    if(action==='selectModelInline') {
      const llm=active();if(!llm||!value||!setupTree.availableModel(llm.id,value))return;
      await context.globalState.update(modelKey(llm.id),value);connectionState='Not tested';setupTree.refresh();return;
    }
    if(action==='loadEmbeddingsInline') {await projectRoot();setupTree.setEmbeddingChoices((await llms.ollama.listModels()).map(m=>m.id));return;}
    if(action==='selectEmbeddingInline') {
      if(!value||!setupTree.availableEmbedding(value))return;
      await projectRoot();const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
      try {const response=await nodeFetcher('http://127.0.0.1:11434/api/embed',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model:value,input:['test']})});if(!response.ok)throw new Error('This model does not support local embeddings.');const data=await response.json() as {embeddings?:unknown};if(!Array.isArray(data.embeddings))throw new Error('Ollama returned no embeddings.');await context.globalState.update('viveka.embedding.model',value);setupTree.refresh();}
      finally{clearTimeout(timer);}return;
    }
    await vscode.commands.executeCommand(`viveka.${action}`);
  },autoSetupChoices);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(SetupPanel.viewId,setupTree,{webviewOptions:{retainContextWhenHidden:true}}));
  let lastUsage: { provider: string; model: string; usage: Usage } | undefined;
  context.subscriptions.push(vscode.commands.registerCommand('viveka.selectProvider', () => report(async () => {
    const picked = await vscode.window.showQuickPick([{ label: 'Ollama (local)', id: 'ollama' as const }, { label: 'OpenRouter (personal key; remote)', id: 'openrouter' as const }], { placeHolder: 'Select LLM provider' });
    if (picked) { await context.globalState.update(providerKey, picked.id); connectionState='Not tested'; void vscode.window.showInformationMessage(`Selected ${describe()}.`); }
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.configureApiKey', () => report(async () => {
    const choice = await vscode.window.showQuickPick(['Enter or replace personal OpenRouter key', 'Forget stored key']);
    if (choice?.startsWith('Forget')) { await context.secrets.delete(secretKey); void vscode.window.showInformationMessage('OpenRouter key forgotten.'); return; }
    if (!choice) return;
    const key = await vscode.window.showInputBox({ prompt: 'Personal OpenRouter API key', password: true, ignoreFocusOut: true });
    if (key) { await context.secrets.store(secretKey, key.trim()); void vscode.window.showInformationMessage('OpenRouter key stored in VS Code SecretStorage.'); }
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.selectModel', () => report(async () => {
    const llm = active(); if (!llm) throw new Error('Select an LLM provider first.');
    const key=await accessKey(llm);
    connectionState='Listing models';setupTree.refresh();
    let models: ModelInfo[];
    try { models=await liveOperation(`Loading ${llm.id} models`,()=>llm.listModels(key)); }
    catch(error){connectionState='Failed';throw error;}
    connectionState='Not tested';setupTree.refresh();
    const choices = models.map(m => ({ label: m.id, description: llm.id === 'ollama' ? 'local' : m.free ? 'free' : m.promptPrice === undefined || m.completionPrice === undefined ? 'pricing unavailable' : `paid: $${m.promptPrice} input / $${m.completionPrice} output per token`, detail: `${m.contextLength ?? 'Unknown'} context tokens${m.tools === undefined ? '' : m.tools ? ', tools' : ', no tools'}${m.json === undefined ? '' : m.json ? ', JSON' : ', no JSON'}`, model: m }));
    if (!choices.length) throw new Error(llm.id === 'ollama' ? 'No local models found. Pull a model with Ollama, then retry.' : 'No models returned. Check your key and provider status.');
    const picked = await vscode.window.showQuickPick(choices, { placeHolder: 'Choose a model; paid models may charge your account' });
    if (picked) { await context.globalState.update(modelKey(llm.id), picked.model.id); connectionState='Not tested'; }
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.testProvider', () => report(async () => {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before testing a provider.');
    connectionState='Not tested';const llm = active(), model = llm && selectedModel(llm.id); if (!llm || !model) throw new Error('Select an LLM provider and model first.');
    const key = await accessKey(llm);
    connectionState='Checking model';setupTree.refresh();
    let models: ModelInfo[];
    try { models=await liveOperation(`Checking ${llm.id} model`,()=>llm.listModels(key)); }
    catch(error){connectionState='Failed';throw error;}
    const chosen = models.find(m => m.id === model); if (!chosen) throw new Error(`Selected model ${model} is unavailable. Select a model again.`);
    const remote = llm.id === 'openrouter';
    const consent = await vscode.window.showWarningMessage(`Send a short test prompt to ${llm.id} / ${model}? ${remote ? 'This sends data outside your machine and may charge your personal account.' : 'This runs local inference.'}`, { modal: true }, 'Test');
    if (consent !== 'Test') return;
    connectionState='Testing';setupTree.refresh();
    let response;
    try { response = await liveOperation(`Testing ${llm.id} / ${model}`,()=>llm.infer(model,key)); connectionState='Connected'; }
    catch(error){connectionState='Failed';throw error;}
    if (response.usage) lastUsage = { provider: llm.id, model, usage: response.usage };
    void vscode.window.showInformationMessage(`${llm.id} / ${model} responded: ${response.text.slice(0, 100)}. Use View Usage for provider-reported usage.`);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.viewProviderStatus', () => report(async () => {
    const llm = active(); if (!llm) { void vscode.window.showInformationMessage('No LLM provider selected. Deterministic lessons remain available.'); return; }
    const key = await accessKey(llm); const list = await llm.listModels(key); const model = selectedModel(llm.id);
    void vscode.window.showInformationMessage(`${llm.id}: reachable; ${list.length} models; selected ${model ?? 'none'}${model && !list.some(m => m.id === model) ? ' (unavailable)' : ''}.`);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.viewUsage', () => { const u = lastUsage; void vscode.window.showInformationMessage(u ? `${u.provider} / ${u.model}: ${u.usage.promptTokens ?? '?'} input tokens, ${u.usage.completionTokens ?? '?'} output tokens, ${u.usage.cost === undefined ? 'cost not reported' : `reported cost $${u.usage.cost}`}. Lesson Python usage is recorded in local trace files.` : 'No provider test usage reported in this session. Lesson Python usage may be in local trace files.'); }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.configureEmbeddingProvider', () => report(async () => {
    const choice = await vscode.window.showQuickPick(['Ollama local embeddings', 'Disable optional embeddings']); if (!choice) return;
    if (choice.startsWith('Disable')) { await context.globalState.update('viveka.embedding.model', undefined); return; }
    const list = await llms.ollama.listModels(); const picked = await vscode.window.showQuickPick(list.map((m: ModelInfo) => m.id), { placeHolder: 'Choose a locally installed embedding model' });
    if (picked) {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch('http://127.0.0.1:11434/api/embed', { method: 'POST', redirect: 'error', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: picked, input: ['test'] }) });
        if (!response.ok) throw new Error('The selected model does not support Ollama embeddings. Choose an installed embedding model.');
        const value = await response.json() as { embeddings?: unknown };
        if (!Array.isArray(value.embeddings)) throw new Error('Ollama did not return embeddings. Choose another model.');
        await context.globalState.update('viveka.embedding.model', picked);
      } finally { clearTimeout(timer); }
    }
  })));
  const selectionKey = 'viveka.python.selected';
  async function projectRoot(): Promise<string> {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before installing or running code.');
    if (!course) throw new Error('Bundled course unavailable.');
    const folders = vscode.workspace.workspaceFolders;
    if (folders?.length !== 1 || folders[0].uri.scheme !== 'file') throw new Error('Open one local Viveka project folder.');
    await readProject(folders[0].uri.fsPath, course);
    return folders[0].uri.fsPath;
  }
  void (async()=>{try{coursesPanel.setProgress(await progress());}catch{/* no managed project is open */}})();
  async function report(action: () => Promise<void>): Promise<void> { try { await action(); } catch (error) { log.appendLine(String(error)); void vscode.window.showErrorMessage(String(error)); } finally { setupTree?.refresh(); } }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.selectPython', () => report(async () => {
    await projectRoot();
    const discovered = await liveOperation('Finding local Python interpreters',()=>runtime.discover());
    const choices = discovered.map(p => ({ label: `${p.compatible ? '$(check)' : '$(warning)'} Python ${p.version}`, description: p.executable, path: p.executable }));
    const picked = await vscode.window.showQuickPick([...choices, { label: 'Browse to Python executable…', description: '', path: '' }], { placeHolder: 'Python 3.12 or newer is supported' });
    if (!picked) return;
    let path = picked.path;
    if (!path) { const uri = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false }); if (!uri?.[0] || uri[0].scheme !== 'file') return; path = uri[0].fsPath; }
    const found = await runtime.discover(path);
    if (!found[0]?.compatible) throw new Error('Select a working Python 3.12 or newer interpreter.');
    await context.workspaceState.update(selectionKey, found[0].executable);
    await context.workspaceState.update('viveka.python.version',found[0].version);
    void vscode.window.showInformationMessage(`Selected Python ${found[0].version}: ${found[0].executable}`);
  })));
  async function setup(repair: boolean): Promise<void> { await report(async () => {
    const root = await projectRoot();
    const selected = context.workspaceState.get<string>(selectionKey) ?? (await runtime.discover()).find(p => p.compatible)?.executable;
    if (!selected) throw new Error('Python 3.12 or newer was not found. Install it or use Select Python Interpreter.');
    const answer = await vscode.window.showWarningMessage(`Create or ${repair ? 'repair' : 'prepare'} .venv in ${root} and install ${course.runtime?.requirements ?? 'no dependencies'} using ${selected}?`, { modal: true }, 'Continue');
    if (answer !== 'Continue') return;
    environmentState='Preparing';setupTree.refresh();
    try { await liveOperation('Viveka environment setup', () => runtime.setup(root, course, selected, repair)); environmentState='Prepared'; }
    catch(error){environmentState='Failed';throw error;}
    status.text = '$(check) Viveka: environment prepared';
    void vscode.window.showInformationMessage('Environment setup complete. Run Check Environment for diagnostics.');
  }); }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.prepareEnvironment', () => setup(false)));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.repairEnvironment', () => setup(true)));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.diagnostics', () => report(async () => {
    const root = await projectRoot();environmentState='Checking';setupTree.refresh();
    let checks;
    try { checks = await liveOperation('Viveka environment check', () => runtime.check(root, course, check=>log.appendLine(`${check.ok?'OK':'ACTION'} ${check.message}`))); }
    catch(error){environmentState='Failed';throw error;}
    environmentState=checks.every(check => check.ok)?'Ready':'Needs attention';status.text = checks.every(check => check.ok) ? '$(check) Viveka: environment ready' : '$(warning) Viveka: environment needs attention';
    log.show(true);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.guidedSetup',()=>report(async()=>{
    const root=await projectRoot();
    const consent=await vscode.window.showWarningMessage(`Set up ${root}? Viveka will inspect local Python, create or reuse .venv, install reviewed dependencies, then check the environment.`,{modal:true},'Start setup');
    if(consent!=='Start setup')return;
    environmentState='Discovering Python';setupTree.refresh();
    const discovered=await liveOperation('Viveka guided setup: finding Python',()=>runtime.discover());
    const selected=context.workspaceState.get<string>(selectionKey)??discovered.find(p=>p.compatible)?.executable;
    if(!selected)throw new Error('No compatible Python 3.12 or newer interpreter found. Use Python interpreter in the Setup panel to browse to one.');
    await context.workspaceState.update(selectionKey,selected);
    await context.workspaceState.update('viveka.python.version',discovered.find(p=>p.executable===selected)?.version);
    setupTree?.refresh();
    environmentState='Preparing';setupTree.refresh();
    try { await liveOperation('Viveka guided setup: preparing Python',()=>runtime.setup(root,course,selected));environmentState='Prepared'; }
    catch(error){environmentState='Failed';throw error;}
    setupTree.refresh();environmentState='Checking';setupTree.refresh();
    let checks;
    try { checks=await liveOperation('Viveka guided setup: checking environment',()=>runtime.check(root,course,check=>log.appendLine(`${check.ok?'OK':'ACTION'} ${check.message}`))); }
    catch(error){environmentState='Failed';throw error;}
    environmentState=checks.every(check=>check.ok)?'Ready':'Needs attention';setupTree?.refresh();
    if(!checks.every(check=>check.ok)){throw new Error('Environment needs attention. Review the Viveka Labs Execution log, then retry Guided Setup.');}
    void vscode.window.showInformationMessage('Python is ready. Choose your provider and model in the Viveka Setup panel, then use Test connection.');
  })));
  let lastLesson: string | undefined;
  context.subscriptions.push(vscode.commands.registerCommand('viveka.runLesson', (id?: string) => report(async () => {
    const root = await projectRoot();
    const lesson = id ? course.lessons.find(l => l.id === id) : (await vscode.window.showQuickPick(course.lessons.filter(l => l.run).map(l => ({ label: l.title, lesson: l })), { placeHolder: 'Choose a runnable lesson' }))?.lesson;
    if (!lesson?.run) throw new Error('Choose a lesson with a reviewed run entry point.');
    const llm = active(), model = llm && selectedModel(llm.id);
    if (lesson.run.requiresLlm && (!llm || !model)) throw new Error('Select an LLM provider and model before this lesson.');
    const embedding = context.globalState.get<string>('viveka.embedding.model');
    if (lesson.run.requiresEmbedding && !embedding) throw new Error('Configure a local embedding model first.');
    const key = lesson.run.requiresLlm && llm ? await accessKey(llm) : undefined;
    if (lesson.run.requiresLlm && !key) throw new Error('Configure your personal OpenRouter key before this lesson.');
    const answer = await vscode.window.showWarningMessage(`Run editable ${lesson.run.module} in ${root} using the course .venv? ${lesson.run.requiresLlm ? `Provider: ${describe()}. ${llm?.id === 'openrouter' ? 'Prompts, context and tool results leave this machine; inference may be paid. ' : ''}Editable Python can access the injected key. Local traces may contain input and tool metadata.` : 'No LLM credentials will be injected.'}`, { modal: true }, 'Run');
    if (answer !== 'Run') return;
    const runId = randomUUID();
    const tracePath = await createRunTrace(root, lesson.id, runId);
    const transport = await createRunTransport(runId);
    traceTransports.set(runId, transport);
    tracePaths.set(runId, tracePath);
    const env = launchEnvironment(process.env, lesson.run.requiresLlm ? llm : undefined, model, key);
    if (lesson.run.requiresEmbedding && embedding) env.VIVEKA_EMBED_MODEL = embedding;
    env.VIVEKA_RUN_ID = runId;
    env.VIVEKA_TRACE_PATH = transport.path;
    if (lesson.run.requiresLlm && llm) env.VIVEKA_PROVIDER_ID = llm.id;
    traceStore.startRun(runId, lesson.id, Date.now());
    const tailer = new TraceFileTailer(traceStore, runId, transport.path, (w) => log.appendLine(`Trace warning: ${w}`), (r, event, revision) => {
      const run = traceStore.getRun(r);
      const usageSummary = summarizeUsage(traceStore.getEvents(r).map(e=>e.event), pricingRegistry, run);
      panel.postTraceMessage({ type: 'trace.batch', lessonId: lesson.id, baseRevision: revision - 1, revision, events: [event], usageSummary });
    },tracePath);
    activeTailers.set(runId, tailer);
    tailer.start();
    const startSnap = traceStore.snapshot(runId);
    if (startSnap) { const msg = snapshotMessage(lesson.id, startSnap, traceStore.listRuns(lesson.id)); if (msg) panel.postTraceMessage(msg); }
    const record=await progress(); const p=lessonProgress(record,lesson); p.status=p.status==='completed'?'completed':'inProgress'; p.attempts++; p.updatedAt=new Date().toISOString(); record.lessons[lesson.id]=p; record.lastLesson=lesson.id; await saveProgress(record);
    try { await runtime.run(root, course, lesson, env, runId); }
    catch (error) {
      await tailer.stop(); activeTailers.delete(runId);
      try { const ended=await finishRunTrace(tracePath,runId,'failed');traceStore.ingest(runId,ended,Date.now()); } catch { log.appendLine('Trace warning: could not persist failed start.'); }
      tracePaths.delete(runId);
      await transport.dispose(); traceTransports.delete(runId);
      throw error;
    }
    panel.runAccepted(lesson.id); lastLesson = lesson.id; status.text = `$(play) Viveka: running ${lesson.title}`;
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.runTreeLesson',(node: unknown)=>report(async()=>{const value=node as {kind?:unknown;lesson?:{id?:unknown}}|undefined;const id=value?.kind==='lesson'&&typeof value.lesson?.id==='string'?value.lesson.id:undefined;if(!id||!course.lessons.some(l=>l.id===id))throw new Error('Choose a course lesson.');await vscode.commands.executeCommand('viveka.openLesson',id);await vscode.commands.executeCommand('viveka.runLesson',id);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.stopRun', () => report(async () => runtime.stop(await projectRoot()))));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.restartLesson', () => report(async () => {
    const root = await projectRoot(); if (!lastLesson) throw new Error('Run a lesson first.');
    try { await runtime.stop(root); } catch { /* already finished */ }
    await vscode.commands.executeCommand('viveka.runLesson', lastLesson);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.viewExecutionLogs', () => log.show(true)));
  const documents = new Map<string, string>();
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('viveka-lesson', { provideTextDocumentContent: uri => documents.get(uri.path) ?? '' }));
  async function show(path: string, title: string, markdown: string): Promise<void> {
    const uri = vscode.Uri.from({ scheme: 'viveka-lesson', path });
    documents.set(path, markdown);
    // The built-in Markdown preview uses workbench theme colours and a narrow responsive layout.
    await vscode.commands.executeCommand('markdown.showPreview', uri, { sideBySide: false, locked: true }, title);
  }
  async function defaultCourseLesson(): Promise<Lesson | undefined> {
    if (!course) return undefined;
    try {
      const record = await progress();
      const inProgress = course.lessons.find(lesson => lessonProgress(record, lesson).status === 'inProgress');
      if (inProgress) return inProgress;
    } catch { /* no managed project is open */ }
    return course.lessons[0];
  }
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openCourse', async (id?: string) => {
    if (id && !selectCourse(id)) return;
    if (!course) { void vscode.window.showErrorMessage('Unknown or unavailable Viveka course.'); return; }
    try { await show(`/course/${course.id}`, course.title, `# ${course.title}\n\n${course.description}\n\n${await provider.readText(course, course.overview)}`); }
    catch (error) { void vscode.window.showErrorMessage(`Could not open course: ${String(error)}`); }
    const lesson = await defaultCourseLesson();
    if (lesson) await vscode.commands.executeCommand('viveka.openLesson', lesson.id);
  }));
  let pendingLessonId: string | undefined;
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openLesson', async (id?: string) => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    if (id && !course.lessons.some(candidate => candidate.id === id)) {
      const owner = courses.find(candidate => candidate.lessons.some(lesson => lesson.id === id));
      if (owner) selectCourse(owner.id);
    }
    let lesson = id ? course.lessons.find(candidate => candidate.id === id) : undefined;
    if (!id) lesson = (await vscode.window.showQuickPick(course.lessons.map(candidate => ({ label: candidate.title, lesson: candidate })), { placeHolder: 'Choose a Viveka lesson' }))?.lesson;
    if (!lesson) { if (id) void vscode.window.showErrorMessage('Unknown Viveka lesson.'); return; }
    pendingLessonId = lesson.id;
    try {
      const requestedLessonId = lesson.id;
      let record: Awaited<ReturnType<typeof progress>>|undefined;
      try { record=await progress(); record.lastLesson=lesson.id; const p=lessonProgress(record,lesson); if(p.status==='notStarted')p.status='inProgress'; p.updatedAt=new Date().toISOString(); record.lessons[lesson.id]=p; await saveProgress(record); } catch { /* catalogue remains readable without a project */ }
      const body=await provider.readText(course,lesson.content);
      if (requestedLessonId !== pendingLessonId) return;
      if(record && lesson.execution?.enabled) await loadLessonTraces(await projectRoot(),lesson.id,traceStore,w=>log.appendLine(w));
      documents.set(`/lesson/${lesson.id}`,lessonMarkdown(lesson,body));
      await panel.show(course,lesson,body,{projectReady:!!record,trusted:vscode.workspace.isTrusted,provider:describe(),progress:record,revealedHints:context.workspaceState.get<number>(`viveka.hint.${course.version}.${lesson.id}`)??0});
      if (record && lesson.files?.length) {
        try {
          const root = await projectRoot();
          const file = await safeProjectFile(root, lesson.files[0]);
          await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
        } catch { /* source opens only when a valid project is available */ }
      }
      coursesPanel.refresh();
    }    catch (error) { if(lesson.id===pendingLessonId) await panel.showContentError(course,lesson,String(error)); void vscode.window.showErrorMessage(`Could not open lesson: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.createProject', async () => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    if (!vscode.workspace.isTrusted) { void vscode.window.showErrorMessage('Trust this workspace before creating a project.'); return; }
    const selected = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Choose empty project folder' });
    if (!selected?.[0]) return;
    if (selected[0].scheme !== 'file') { void vscode.window.showErrorMessage('Choose a local folder.'); return; }
    try {
      const identity=await createProject(provider, course, selected[0].fsPath);
      await context.globalState.update('viveka.pendingSetupProject',identity.projectId);
      await vscode.commands.executeCommand('vscode.openFolder', selected[0], { forceNewWindow: false });
    } catch (error) { void vscode.window.showErrorMessage(`Could not create project: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openProject', async () => {
    if (!course) { void vscode.window.showErrorMessage('The bundled course is unavailable.'); return; }
    const selected = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Open Viveka project' });
    if (!selected?.[0]) return;
    if (selected[0].scheme !== 'file') { void vscode.window.showErrorMessage('Choose a local folder.'); return; }
    try { await readProject(selected[0].fsPath, course); await vscode.commands.executeCommand('vscode.openFolder', selected[0], { forceNewWindow: false }); }
    catch (error) { void vscode.window.showErrorMessage(`Could not open project: ${String(error)}`); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.continueLearning', () => report(async()=>{const l=await selectedLesson(); await vscode.commands.executeCommand('viveka.openLesson',l.id);} )));
  for(const [command,offset] of [['viveka.previousLesson',-1],['viveka.nextLesson',1]] as const) context.subscriptions.push(vscode.commands.registerCommand(command,()=>report(async()=>{const l=await selectedLesson(); const next=adjacent(course,l.id,offset as -1|1); if(next) await vscode.commands.executeCommand('viveka.openLesson',next.id);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openSource',()=>report(async()=>{const l=await selectedLesson(); const root=await projectRoot(); const file=await safeProjectFile(root,l.files[0]); await vscode.window.showTextDocument(vscode.Uri.file(file));})));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.viewReference',()=>report(async()=>{const l=await selectedLesson(); if(!l.reference)throw new Error('No reference available.'); await vscode.window.showTextDocument(vscode.Uri.file(join(context.extensionPath,'resources','courses',course.id,l.reference)),{preview:true});})));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.revealHint',()=>report(async()=>{const l=await selectedLesson(); const key=`viveka.hint.${course.version}.${l.id}`; const n=context.workspaceState.get<number>(key)??0; if(n>=l.hints.length){void vscode.window.showInformationMessage('No more hints.');return;} await context.workspaceState.update(key,n+1); void vscode.window.showInformationMessage(`Hint ${n+1}: ${l.hints[n]}`);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.assessLesson',()=>report(async()=>{const l=await selectedLesson();const record=await progress();const p=lessonProgress(record,l);for(const a of l.assessments??[]){if(a.kind==='pytest')continue;let answer:unknown;if(a.kind==='manual'){answer=(await vscode.window.showQuickPick(['I reviewed the evidence','Not yet']))==='I reviewed the evidence';}else if(a.kind==='multipleChoice'){answer=(await vscode.window.showQuickPick(a.options.map((label,i)=>({label,i}))))?.i;}else answer=await vscode.window.showInputBox({prompt:a.kind==='json'?'Paste JSON for structural validation':'Paste deterministic output for validation'});if(answer===undefined)return;const result=await assessments.evaluate(a,answer);p.results[a.id]=result.passed;void vscode.window.showInformationMessage(result.feedback);}p.updatedAt=new Date().toISOString();record.lessons[l.id]=p;await saveProgress(record);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.runChecks',()=>report(async()=>{const l=await selectedLesson();const root=await projectRoot();const record=await progress();const p=lessonProgress(record,l);for(const a of l.assessments??[]){if(a.kind!=='pytest')continue;const result=await runPytest(root,a.targets);p.results[a.id]=result.passed;void vscode.window.showInformationMessage(result.feedback);}p.updatedAt=new Date().toISOString();record.lessons[l.id]=p;await saveProgress(record);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.markComplete',()=>report(async()=>{const l=await selectedLesson();const record=await progress();const p=lessonProgress(record,l);if(!canComplete(l,p))throw new Error('Complete all required assessments before marking this lesson complete.');p.status='completed';p.updatedAt=new Date().toISOString();record.lessons[l.id]=p;await saveProgress(record);void vscode.window.showInformationMessage(`${l.title} complete. Course ${completionPercentage(course,record)}%.`);const next=adjacent(course,l.id,1);if(next)await vscode.commands.executeCommand('viveka.openLesson',next.id);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.courseProgress',()=>report(async()=>{let record: Awaited<ReturnType<typeof progress>>;try{record=await progress();}catch{void vscode.window.showInformationMessage('Create or open a Viveka project to track course progress.');return;}void vscode.window.showInformationMessage(`${course.title}: ${completionPercentage(course,record)}% complete. Capstone: ${lessonProgress(record,course.lessons.at(-1)!).status}.`);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.resetProgress',()=>report(async()=>{const l=await selectedLesson();const answer=await vscode.window.showWarningMessage(`Reset progress for ${l.title}?`,{modal:true},'Reset');if(answer!=='Reset')return;const record=await progress();delete record.lessons[l.id];await saveProgress(record);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.resetLesson',()=>report(async()=>{const l=await selectedLesson();if(!l.reference)throw new Error('No reviewed starter copy available.');const root=await projectRoot();const target=await safeProjectFile(root,l.files[0]);const answer=await vscode.window.showWarningMessage(`Back up and restore ${l.files[0]} from the bundled starter? Current edits will be copied to .viveka/backups.`,{modal:true},'Back Up and Reset');if(answer!=='Back Up and Reset')return;const backup=join(root,'.viveka','backups',`${l.id}-${Date.now()}.py`);await mkdir(join(root,'.viveka','backups'),{recursive:true});await copyFile(target,backup);await copyFile(join(context.extensionPath,'resources','courses',course.id,l.reference),target);void vscode.window.showInformationMessage(`Starter restored. Backup: ${backup}`);} )));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.clearTraceHistory',()=>report(async()=>{
    if(!vscode.workspace.isTrusted)throw new Error('Trust this workspace to clear trace history.');
    const root=await projectRoot();
    const answer=await vscode.window.showWarningMessage('Clear local Viveka trace history for this project? Only extension-owned .viveka/traces files are removed. Student source, artifacts and active run traces are kept.',{modal:true},'Clear trace history');
    if(answer!=='Clear trace history')return;
    const result=await clearTraceHistory(root,undefined,new Set(tracePaths.keys()));
    traceStore.clearLesson(undefined);
    const current=panel.currentLessonId;if(current)refreshTracePreview(current);
    void vscode.window.showInformationMessage(`Cleared ${result.removed} saved trace file${result.removed===1?'':'s'}${result.kept?`; kept ${result.kept} active or non-trace entries`:''}.`);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('viveka.openArtifacts',()=>report(async()=>{const root=await projectRoot();let names:string[];try{names=await readdir(join(root,'artifacts'));}catch{throw new Error('No local artifacts yet. Run a lesson first.');}const files=names.filter(n=>/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(n));const picked=await vscode.window.showQuickPick(files,{placeHolder:'Open a local artifact'});if(!picked)return;const file=await safeProjectFile(root,`artifacts/${picked}`);await vscode.window.showTextDocument(vscode.Uri.file(file));} )));
  async function offerNewProjectSetup(): Promise<void> {
    const pending=context.globalState.get<string>('viveka.pendingSetupProject');
    const folder=vscode.workspace.workspaceFolders?.[0];
    if(!pending||!course||vscode.workspace.workspaceFolders?.length!==1||folder?.uri.scheme!=='file'||!vscode.workspace.isTrusted)return;
    let identity;try{identity=await readProject(folder.uri.fsPath,course);}catch{return;}
    if(identity.projectId!==pending)return;
    await context.globalState.update('viveka.pendingSetupProject',undefined);
    const choice=await vscode.window.showInformationMessage('Project created. Set up Python and an LLM provider now?',{modal:true},'Start guided setup','Later');
    if(choice==='Start guided setup')await vscode.commands.executeCommand('viveka.guidedSetup');
  }
  context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(()=>{void offerNewProjectSetup();}));
  void offerNewProjectSetup();
}
export function deactivate(): void {}

