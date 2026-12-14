import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import MarkdownIt from 'markdown-it';
import { Course, Lesson } from '../content/catalogue';
import { adjacent, LessonProgress, completionPercentage, CourseProgress, lessonProgress, canComplete } from '../progress/progress';

export const lessonActions = new Set(['createProject','openProject','selectPython','prepareEnvironment','diagnostics','selectProvider','selectModel','testProvider','configureEmbeddingProvider','openSource','runLesson','stopRun','runChecks','assessLesson','markComplete','revealHint','viewReference','openArtifacts','resetLesson','previousLesson','nextLesson']);
const renderer = new MarkdownIt({ html: false, linkify: false, typographer: false });
renderer.validateLink = url => { try { const value = new URL(url); return value.protocol === 'https:' && ['youtube.com','www.youtube.com','youtu.be'].includes(value.hostname); } catch { return false; } };
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const button = (action: string, label: string, disabled = false, secondary = false): string => `<button type="button" data-action="${action}"${disabled?' disabled':''}${secondary?' class="secondary"':''}>${escape(label)}</button>`;
const section = (heading: string, items: string[]): string => `<section><h2>${heading}</h2>${items.length ? `<ul>${items.map(item=>`<li>${escape(item)}</li>`).join('')}</ul>` : '<p>None</p>'}</section>`;
export interface LessonViewState { projectReady: boolean; trusted: boolean; provider: string; progress?: CourseProgress; revealedHints: number }
export function renderLessonHtml(course: Course, lesson: Lesson, body: string, state: LessonViewState, nonce: string): string {
  const current: LessonProgress | undefined = state.progress && lessonProgress(state.progress,lesson);
  const prev=adjacent(course,lesson.id,-1), next=adjacent(course,lesson.id,1);
  const canRun=state.projectReady&&state.trusted&&!!lesson.run;
  const checks=(lesson.assessments??[]).filter(a=>a.kind==='pytest');
  const results=(lesson.assessments??[]).map(a=>`<li>${escape(a.kind==='manual'?a.label:a.id)}: <strong>${current?.results[a.id]===true?'Passed':current?.results[a.id]===false?'Needs work':'Pending'}</strong></li>`).join('');
  const video=lesson.videoUrl ? `<p><a href="${escape(lesson.videoUrl)}">Watch on YouTube</a></p>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><title>${escape(lesson.title)}</title><style nonce="${nonce}">
  body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background);max-width:880px;margin:0 auto;padding:16px;line-height:1.5}h1{line-height:1.2}h2{font-size:1.15rem;margin-top:1.4rem}button{font:inherit;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:1px solid transparent;border-radius:3px;padding:6px 10px;cursor:pointer}button:hover{background:var(--vscode-button-hoverBackground)}button.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}button:disabled{opacity:.55;cursor:not-allowed}button:focus-visible,a:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:2px}.actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.card{border:1px solid var(--vscode-panel-border);padding:12px;margin:14px 0;border-radius:4px}.muted{color:var(--vscode-descriptionForeground)}.content{overflow-wrap:anywhere}pre{overflow:auto;padding:8px;background:var(--vscode-textCodeBlock-background)}code{font-family:var(--vscode-editor-font-family)}a{color:var(--vscode-textLink-foreground)}
  </style></head><body><p class="muted">${escape(course.title)} · ${state.progress?completionPercentage(course,state.progress):0}% complete</p><h1>${escape(lesson.title)}</h1><p>${escape(String(lesson.durationMinutes??'?'))} minutes · ${escape(current?.status??'Not started')} · ${escape(state.provider)}</p>
  ${!state.projectReady?`<div class="card"><strong>Start a local project</strong><p>Open an existing ${escape(course.version)} project or create a new one to run this lesson.</p><div class="actions">${button('createProject','Create project',!state.trusted)}${button('openProject','Open project',false,true)}</div></div>`:''}
  ${state.projectReady&&!state.trusted?'<div class="card">Trust this workspace to prepare an environment or run code.</div>':''}
  <div class="card" aria-label="Lesson actions"><strong>Learn by building</strong><p class="muted">${current?`${current.attempts} runs · last run: ${escape(current.lastRun??'none')}`:'Open a project to track runs and checks.'}</p><div class="actions">${button('openSource','Open source',!state.projectReady)}${button('runLesson','Run lesson',!canRun)}${button('stopRun','Stop run',!state.projectReady,true)}${button('runChecks','Run checks',!state.projectReady||!state.trusted||!checks.length)}${button('assessLesson','Assess',!state.projectReady||!state.trusted)}${button('markComplete','Mark complete',!state.projectReady||!state.trusted||!current||!canComplete(lesson,current))}</div><div class="actions">${button('revealHint','Reveal next hint',state.revealedHints>=lesson.hints.length,true)}${button('viewReference','View reference',!lesson.reference,true)}${button('openArtifacts','Open artifacts',!state.projectReady,true)}${button('resetLesson','Reset with backup',!state.projectReady||!state.trusted,true)}</div></div>
  <div class="card"><strong>Setup and diagnostics</strong><div class="actions">${button('selectPython','Select Python',!state.projectReady||!state.trusted,true)}${button('prepareEnvironment','Prepare environment',!state.projectReady||!state.trusted,true)}${button('diagnostics','Check environment',!state.projectReady||!state.trusted,true)}${button('selectProvider','Select provider',false,true)}${button('selectModel','Select model',false,true)}${button('testProvider','Test connection',!state.trusted,true)}${lesson.run?.requiresEmbedding?button('configureEmbeddingProvider','Set up embeddings',!state.trusted,true):''}</div></div>
  ${section('Objectives',lesson.objectives)}${section('Prerequisites',lesson.prerequisites)}${video}${section('Steps',lesson.instructions)}${section('Starter files',lesson.files)}${section('Datasets',lesson.datasets)}<section><h2>Expected behaviour</h2><p>${escape(lesson.expectedBehaviour)}</p></section>
  <div class="content">${renderer.render(body)}</div><section><h2>Hints</h2>${state.revealedHints?`<ol>${lesson.hints.slice(0,state.revealedHints).map(h=>`<li>${escape(h)}</li>`).join('')}</ol>`:'<p>Reveal hints as you need them.</p>'}</section>
  <section><h2>Assessment</h2><ul>${results||'<li>No assessment declared.</li>'}</ul><p class="muted">A successful run does not complete an assessment. Manual checks are learner declarations, not accredited grades.</p></section>
  <nav class="actions" aria-label="Lesson navigation">${button('previousLesson',prev?'Previous lesson':'First lesson',!prev,true)}${button('nextLesson',next?'Next lesson':'Final lesson',!next)}</nav>
  <script nonce="${nonce}">const api=acquireVsCodeApi();document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const button=target.closest('button[data-action]');if(button&&!button.disabled){api.postMessage({type:'action',action:button.dataset.action,lessonId:${JSON.stringify(lesson.id)}});return}const link=target.closest('a[href]');if(link){event.preventDefault();api.postMessage({type:'video',url:link.getAttribute('href'),lessonId:${JSON.stringify(lesson.id)}})}});</script></body></html>`;
}
export class LessonPanel implements vscode.WebviewViewProvider {
  static readonly viewId = 'viveka.lessonGuide';
  private view?: vscode.WebviewView;
  private current?: {course: Course; lesson: Lesson; body: string; state: LessonViewState};
  constructor(private readonly onAction: (action: string, lessonId: string) => Promise<void>, private readonly onVideo: (url: string, lessonId: string) => Promise<void>) {}
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view=view;
    view.webview.options={enableScripts:true,localResourceRoots:[]};
    view.onDidDispose(()=>{if(this.view===view)this.view=undefined;});
    view.webview.onDidReceiveMessage((message: unknown)=>{
      if(!message||typeof message!=='object')return;
      const m=message as Record<string,unknown>, lessonId=this.current?.lesson.id;
      if(!lessonId||m.lessonId!==lessonId)return;
      if(m.type==='action'&&typeof m.action==='string'&&lessonActions.has(m.action))void this.onAction(m.action,lessonId).catch(error=>void vscode.window.showErrorMessage(String(error)));
      if(m.type==='video'&&typeof m.url==='string')void this.onVideo(m.url,lessonId).catch(error=>void vscode.window.showErrorMessage(String(error)));
    });
    this.render();
  }
  private render(): void {
    if(!this.view)return;
    const current=this.current;
    this.view.webview.html=current?renderLessonHtml(current.course,current.lesson,current.body,current.state,randomBytes(16).toString('hex')):'<!doctype html><html lang="en"><body><p>Select a lesson in the Viveka Labs course explorer.</p></body></html>';
  }
  async show(course: Course, lesson: Lesson, body: string, state: LessonViewState, reveal = true): Promise<void> {
    this.current={course,lesson,body,state};
    this.render();
    if(reveal){
      if(this.view)this.view.show(true);
      else await vscode.commands.executeCommand(`${LessonPanel.viewId}.focus`);
    }
  }
  get currentLessonId(): string|undefined{return this.current?.lesson.id;}
}
