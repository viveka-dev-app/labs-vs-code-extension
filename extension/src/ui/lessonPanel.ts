import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import MarkdownIt from 'markdown-it';
import { Course, Lesson, checkedFile, youtubeVideoId } from '../content/catalogue';
import { adjacent, LessonProgress, completionPercentage, CourseProgress, lessonProgress, canComplete } from '../progress/progress';

export const lessonActions = new Set(['createProject','openProject','selectPython','prepareEnvironment','diagnostics','selectProvider','selectModel','testProvider','configureEmbeddingProvider','openSource','runLesson','stopRun','runChecks','assessLesson','markComplete','revealHint','viewReference','openArtifacts','resetLesson','previousLesson','nextLesson','retryGuide']);
const renderer = new MarkdownIt({ html: false, linkify: false, typographer: false });
renderer.validateLink = url => { try { const value = new URL(url); return value.protocol === 'https:' && ['youtube.com','www.youtube.com','youtu.be'].includes(value.hostname); } catch { return false; } };
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const button = (action: string, label: string, disabled = false, secondary = false): string => `<button type="button" data-action="${action}"${disabled?' disabled':''}${secondary?' class="secondary"':''}>${escape(label)}</button>`;
const section = (heading: string, items: string[]): string => items.length ? `<section><h2>${heading}</h2><ul>${items.map(item=>`<li>${escape(item)}</li>`).join('')}</ul></section>` : '';
export interface LessonViewState { projectReady: boolean; trusted: boolean; provider: string; progress?: CourseProgress; revealedHints: number; contentError?: string }
export function renderLessonHtml(course: Course, lesson: Lesson, body: string, state: LessonViewState, nonce: string, expanded: ReadonlySet<string> = new Set(['guide']), localVideoUri?: string, cspSource = ''): string {
  const current: LessonProgress | undefined = state.progress && lessonProgress(state.progress, lesson);
  const prev = adjacent(course,lesson.id,-1), next = adjacent(course,lesson.id,1);
  const canRun = state.projectReady && state.trusted && !!lesson.run;
  const checks = (lesson.assessments??[]).filter(a=>a.kind==='pytest');
  const results = (lesson.assessments??[]).map(a=>`<li>${escape(a.kind==='manual'?a.label:a.id)}: <strong>${current?.results[a.id]===true?'Passed':current?.results[a.id]===false?'Needs work':'Pending'}</strong></li>`).join('');
  const videoUrl = lesson.video?.kind==='external'||lesson.video?.kind==='approvedEmbed' ? lesson.video.uri : lesson.videoUrl;
  const embedId = lesson.video?.kind==='approvedEmbed' ? youtubeVideoId(lesson.video.uri) : undefined;
  const embedUri = embedId ? `https://www.youtube-nocookie.com/embed/${embedId}` : undefined;
  const video = localVideoUri ? `<video controls preload="none" aria-label="${escape(lesson.video?.title??lesson.title)}"><source src="${escape(localVideoUri)}"></video>` : lesson.video?.kind==='local' ? '<p>Video asset unavailable. Check the bundled course and reopen this lesson.</p>' : embedUri ? `<div class="video-preview" data-player><span aria-hidden="true">â–·</span><strong>${escape(lesson.video?.title??lesson.title)}</strong><button type="button" class="secondary" data-embed="${embedUri}">Play in panel</button></div><button type="button" class="secondary" data-video="${escape(videoUrl??'')}">Open on YouTube â†—</button>` : videoUrl ? `<div class="video-preview" role="img" aria-label="Video tutorial preview"><span aria-hidden="true">â–·</span><strong>${escape(lesson.video?.title??lesson.title)}</strong></div><button type="button" class="secondary" data-video="${escape(videoUrl)}">Open video â†—</button>` : '';
  const accordion = (id:string,title:string,content:string,detail=''):string => `<section class="accordion"><button type="button" class="section-head" data-section="${id}" aria-expanded="${expanded.has(id)}"><span aria-hidden="true">${expanded.has(id)?'âŒ„':'â€º'}</span><span class="grow">${title}</span><span class="muted">${detail}</span></button><div class="section-body"${expanded.has(id)?'':' hidden'}>${content}</div></section>`;
  const guide = state.contentError ? `<p>Guide could not load: ${escape(state.contentError)}</p><button type="button" class="secondary" data-action="retryGuide">Retry guide</button>` : `${section('Objectives',lesson.objectives)}${section('Prerequisites',lesson.prerequisites)}${section('Steps',lesson.instructions)}${section('Starter files',lesson.files)}${section('Datasets',lesson.datasets)}<section><h2>Expected behaviour</h2><p>${escape(lesson.expectedBehaviour)}</p></section><div class="content">${renderer.render(body)}</div><section><h2>Hints</h2>${state.revealedHints?`<ol>${lesson.hints.slice(0,state.revealedHints).map(h=>`<li>${escape(h)}</li>`).join('')}</ol>`:'<p>Reveal hints as you need them.</p>'}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; media-src ${cspSource||"'none'"}; frame-src ${embedUri?'https://www.youtube-nocookie.com':"'none'"};"><title>${escape(lesson.title)}</title><style nonce="${nonce}">
  :root{--panel:var(--vscode-sideBar-background,#181818);--surface:var(--vscode-editorWidget-background,#222222);--section:var(--vscode-sideBarSectionHeader-background,#252526);--border:var(--vscode-widget-border,#383838);--fg:var(--vscode-sideBar-foreground,#ccc);--heading:var(--vscode-foreground,#ddd);--muted:var(--vscode-descriptionForeground,#aaa);--button:var(--vscode-button-background,#0078d4);--button-fg:var(--vscode-button-foreground,#fff);--focus:var(--vscode-focusBorder,#60a5fa)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font:var(--vscode-font-size,13px)/1.45 var(--vscode-font-family);color:var(--fg);background:var(--panel)}.shell{height:100%;display:flex;flex-direction:column;min-width:0;min-height:0}.lesson-header{flex:none;padding:14px 12px 12px;border-bottom:1px solid var(--border);background:var(--panel)}.eyebrow{font-size:10px;font-weight:600;letter-spacing:.65px;text-transform:uppercase;color:var(--muted)}h1{font-size:16px;line-height:1.3;margin:6px 0 8px;font-weight:600;color:var(--heading);overflow-wrap:anywhere}h2{font-size:13px;margin:14px 0 5px;color:var(--heading)}p{margin:5px 0 10px}.muted{color:var(--muted);font-size:11px}.scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overflow-wrap:anywhere}.section-head{width:100%;min-height:34px;padding:7px 10px;display:flex;align-items:center;gap:8px;text-align:left;background:var(--section);border:0;border-top:1px solid var(--border);color:var(--heading);font-weight:600;font-size:12px}.grow{flex:1;min-width:0}.section-body{padding:12px;min-width:0}.section-body[hidden]{display:none}.section-body section:first-child h2{margin-top:0}.section-body ul,.section-body ol{padding-left:20px;margin:4px 0 10px}.section-body li{margin:3px 0}.content{overflow-wrap:anywhere}.content pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:8px;background:var(--vscode-textCodeBlock-background,var(--surface));border-radius:4px}.content code{font-family:var(--vscode-editor-font-family,monospace);overflow-wrap:anywhere}.content table{width:100%;border-collapse:collapse;display:block;overflow-wrap:anywhere}.content tr{display:block;border-bottom:1px solid var(--border);padding:4px 0}.content td,.content th{display:block;text-align:left}.content img,video{max-width:100%;height:auto}video{width:100%;aspect-ratio:16/9;background:#222b35}.content a{color:var(--vscode-textLink-foreground)}button{font:inherit;cursor:pointer}button:disabled{opacity:.55;cursor:default}button:focus-visible,a:focus-visible{outline:2px solid var(--focus);outline-offset:2px}.actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.actions button,.secondary{min-height:28px;border-radius:3px;padding:5px 9px;font-size:12px}.actions button{color:var(--button-fg);background:var(--button);border:1px solid transparent}.actions button.secondary,.secondary{color:var(--vscode-button-secondaryForeground,var(--fg));background:var(--vscode-button-secondaryBackground,var(--surface));border:1px solid var(--border)}.card{border:1px solid var(--border);padding:10px;margin:12px 0;border-radius:5px;background:var(--surface)}.video-preview{aspect-ratio:16/9;background:#222b35;color:#dceaf6;border:1px solid #3a4148;border-radius:5px;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;text-align:center;padding:10px;margin-bottom:10px}.video-preview span{font-size:30px}.flow-empty{text-align:center;padding:25px 8px;color:var(--muted)}.footer{flex:none;padding:5px 12px;border-top:1px solid var(--border);font-size:10px;color:var(--muted)}@media(max-width:319px){.lesson-header{padding:12px 9px}.section-body{padding:9px}.section-head{padding:7px 9px}}@media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important}}
  .video-preview iframe{width:100%;height:100%;border:0}.video-preview:has(iframe){padding:0}.video-preview:has(iframe)>:not(iframe){display:none}
  
.flow-root{display:flex;flex-direction:column;gap:8px}
.tabs{display:flex;gap:6px;margin:8px 0}
.tab{min-height:24px;padding:4px 8px;border:1px solid var(--border);background:var(--surface);color:var(--fg);border-radius:3px;cursor:pointer}
.tab.active{background:var(--button);color:var(--button-fg);border-color:transparent}
.tab-panel{min-width:0}
.map-wrap{position:relative;min-height:120px;margin:8px 0}
.flow-map{display:flex;flex-direction:column;gap:12px;align-items:center;min-width:0}
.rank{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.node{min-width:90px;padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--surface);text-align:center}
.node-title{font-size:12px;font-weight:600;color:var(--heading)}
.node-sub{font-size:10px;color:var(--muted)}
.node.pending{opacity:.6}
.node.active{border-color:#60a5fa;box-shadow:0 0 0 1px #60a5fa}
.node.failed{border-color:#ef6868}
.node.visited{border-color:#55b58b}
.flow-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.legend{font-size:10px;color:var(--muted);margin:6px 0}
.current-interaction{font-size:12px;padding:6px 8px;background:var(--surface);border:1px solid var(--border);border-radius:4px;margin:6px 0}
.replay-controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.replay-controls button{min-height:24px;padding:4px 8px;font-size:12px}
.inspector{font-size:11px;padding:8px;border:1px solid var(--border);border-radius:4px;background:var(--surface);margin:6px 0}
.error-card{padding:8px;border:1px solid #713939;background:#2b2020;border-radius:4px;margin:6px 0}

.flow-root{display:flex;flex-direction:column;gap:8px}
.tabs{display:flex;gap:6px;margin:8px 0}
.tab{min-height:24px;padding:4px 8px;border:1px solid var(--border);background:var(--surface);color:var(--fg);border-radius:3px;cursor:pointer}
.tab.active{background:var(--button);color:var(--button-fg);border-color:transparent}
.tab-panel{min-width:0}
.map-wrap{position:relative;min-height:120px;margin:8px 0}
.flow-map{display:flex;flex-direction:column;gap:12px;align-items:center;min-width:0}
.rank{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
.node{min-width:90px;padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--surface);text-align:center}
.node-title{font-size:12px;font-weight:600;color:var(--heading)}
.node-sub{font-size:10px;color:var(--muted)}
.node.pending{opacity:.6}
.node.active{border-color:#60a5fa;box-shadow:0 0 0 1px #60a5fa}
.node.failed{border-color:#ef6868}
.node.visited{border-color:#55b58b}
.flow-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.legend{font-size:10px;color:var(--muted);margin:6px 0}
.current-interaction{font-size:12px;padding:6px 8px;background:var(--surface);border:1px solid var(--border);border-radius:4px;margin:6px 0}
.replay-controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.replay-controls button{min-height:24px;padding:4px 8px;font-size:12px}
.inspector{font-size:11px;padding:8px;border:1px solid var(--border);border-radius:4px;background:var(--surface);margin:6px 0}
.error-card{padding:8px;border:1px solid #713939;background:#2b2020;border-radius:4px;margin:6px 0}

.summary-tabs{display:flex;gap:6px;margin:6px 0}
.summary-view{font-size:12px}
.summary-row{padding:4px 6px;border-bottom:1px solid var(--border);cursor:pointer}
.summary-row:hover{background:var(--surface)}
.summary-group{margin:6px 0;padding-left:8px;border-left:2px solid var(--border)}
.summary-title{font-weight:600;color:var(--heading)}
.muted-small{font-size:10px;color:var(--muted)}
.sim-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin:6px 0}
.sim-grid label{display:flex;flex-direction:column;font-size:11px}
</style></head><body><div class="shell"><header class="lesson-header"><div class="eyebrow">${escape(course.title)}</div><h1>${escape(lesson.title)}</h1><div class="muted">${lesson.durationMinutes?`${lesson.durationMinutes} min Â· `:''}${escape(current?.status??'Not started')} Â· ${state.progress?completionPercentage(course,state.progress):0}% complete</div>${lesson.run?`<div class="actions">${button('runLesson','Run lesson',!canRun)}</div>`:''}</header><main class="scroll">
  ${!state.projectReady?`<div class="card"><strong>Start a local project</strong><p>Open an existing ${escape(course.version)} project or create a new one to run this lesson.</p><div class="actions">${button('createProject','Create project',!state.trusted)}${button('openProject','Open project',false,true)}</div></div>`:''}
  ${state.projectReady&&!state.trusted?'<div class="card">Trust this workspace to prepare an environment or run code.</div>':''}
  ${video?accordion('video','Video Tutorial',video,lesson.video?.durationSeconds?`${Math.floor(lesson.video.durationSeconds/60)}:${String(lesson.video.durationSeconds%60).padStart(2,'0')}`:''):''}
  ${lesson.content?accordion('guide','Guide',guide):''}
  ${lesson.execution?.enabled?accordion('flow','Execution Flow','<div id="flow-root" class="flow-root"><div class="run-header" id="run-header">Ready. Run the lesson to capture an execution trace.</div><div class="tabs"><button type="button" class="tab active" data-tab="flow">Flow</button><button type="button" class="tab" data-tab="summary">Summary</button><button type="button" class="tab" data-tab="usage" id="usage-tab" hidden>Usage</button></div><div class="tab-panel" id="tab-flow"><div class="map-wrap"><div id="flow-map" class="flow-map"></div><svg id="flow-svg" class="flow-svg"></svg></div><div class="legend" id="legend">Pending grey · Visited green · Active blue · Failed red</div><div class="current-interaction" id="current-interaction"></div><div class="replay-controls"><button type="button" id="prev-step">Prev</button><button type="button" id="next-step">Next</button><button type="button" id="restart-step">Restart</button><button type="button" id="follow-live">Follow live</button><span id="step-counter"></span></div><div class="inspector" id="inspector"></div><div class="error-card" id="error-card" hidden></div></div><div class="tab-panel" id="tab-summary" hidden><div class="summary-tabs"><button type="button" class="tab active" data-summary="grouped">Grouped</button><button type="button" class="tab" data-summary="chronological">Chronological</button></div><div id="summary-grouped" class="summary-view"></div><div id="summary-chronological" class="summary-view" hidden></div></div><div class="tab-panel" id="tab-usage" hidden><div id="usage-summary" class="inspector"></div><div id="usage-models"></div><div id="usage-cost" class="inspector"></div><div id="simulator" class="inspector" hidden></div></div></div>','Ready'):''}
  <div class="section-body"><div class="card" aria-label="Lesson actions"><strong>Learn by building</strong><p class="muted">${current?`${current.attempts} runs Â· last run: ${escape(current.lastRun??'none')}`:'Open a project to track runs and checks.'}</p><div class="actions">${button('openSource','Open source',!state.projectReady)}${button('stopRun','Stop run',!state.projectReady,true)}${button('runChecks','Run checks',!state.projectReady||!state.trusted||!checks.length)}${button('assessLesson','Assess',!state.projectReady||!state.trusted)}${button('markComplete','Mark complete',!state.projectReady||!state.trusted||!current||!canComplete(lesson,current))}</div><div class="actions">${button('revealHint','Reveal next hint',state.revealedHints>=lesson.hints.length,true)}${button('viewReference','View reference',!lesson.reference,true)}${button('openArtifacts','Open artifacts',!state.projectReady,true)}${button('resetLesson','Reset with backup',!state.projectReady||!state.trusted,true)}</div></div><section><h2>Assessment</h2><ul>${results||'<li>No assessment declared.</li>'}</ul><p class="muted">A successful run does not complete an assessment. Manual checks are learner declarations, not accredited grades.</p></section><nav class="actions" aria-label="Lesson navigation">${button('previousLesson',prev?'Previous lesson':'First lesson',!prev,true)}${button('nextLesson',next?'Next lesson':'Final lesson',!next)}</nav></div>
  </main><footer class="footer">Viveka Labs</footer></div><script nonce="${nonce}">const api=acquireVsCodeApi(),scroll=document.querySelector('.scroll'),saved=api.getState();if(saved?.lessonId===${JSON.stringify(lesson.id)})scroll.scrollTop=saved.scrollTop||0;scroll.addEventListener('scroll',()=>api.setState({lessonId:${JSON.stringify(lesson.id)},scrollTop:scroll.scrollTop}));document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const section=target.closest('button[data-section]');if(section){const open=section.getAttribute('aria-expanded')!=='true';section.setAttribute('aria-expanded',String(open));section.firstElementChild.textContent=open?'âŒ„':'â€º';section.nextElementSibling.hidden=!open;if(!open){section.nextElementSibling.querySelector('video')?.pause();section.nextElementSibling.querySelector('iframe')?.remove()}api.postMessage({type:'section',section:section.dataset.section,open,lessonId:${JSON.stringify(lesson.id)}});return}const button=target.closest('button[data-action]');if(button&&!button.disabled){api.postMessage({type:'action',action:button.dataset.action,lessonId:${JSON.stringify(lesson.id)}});return}const embed=target.closest('button[data-embed]');if(embed){const src=embed.dataset.embed;if(src===${JSON.stringify(embedUri||"")}){const frame=document.createElement('iframe');frame.title='Video tutorial';frame.src=src;frame.allow='encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');embed.closest('[data-player]').append(frame)}return}const video=target.closest('button[data-video]');if(video){api.postMessage({type:'video',url:video.dataset.video,lessonId:${JSON.stringify(lesson.id)}});return}const link=target.closest('a[href]');if(link){event.preventDefault();api.postMessage({type:'link',url:link.getAttribute('href'),lessonId:${JSON.stringify(lesson.id)}})}});
let traceState={run:null,events:[],revision:0,cursor:-1,followLive:true,selectedInvocation:null,usageSummary:null};
function interactions(){return (traceState.events||[]).filter(e=>e.type==='interaction');}
function components(){const r=traceState.run;const comps=r&&r.topology&&r.topology.components?r.topology.components:[];const seen=new Set();const out=[];for(const c of comps){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='component.discovered'&&e.component&&!seen.has(e.component.id)){seen.add(e.component.id);out.push(e.component);}}return out;}
function channels(){const r=traceState.run;const chs=r&&r.topology&&r.topology.channels?r.topology.channels:[];const seen=new Set();const out=[];for(const c of chs){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='channel.discovered'&&e.channel&&!seen.has(e.channel.id)){seen.add(e.channel.id);out.push(e.channel);}}return out;}
function rankOf(kind){if(kind==='user')return 0;if(kind==='agent'||kind==='orchestrator')return 1;return 2;}
function channelState(ch){const ints=interactions();const prefix=ints.slice(0,traceState.cursor+1).filter(i=>i.channelId===ch.id);if(prefix.length===0)return 'pending';const cur=ints[traceState.cursor];const active=cur&&cur.channelId===ch.id;if(active)return 'active';if(prefix.some(i=>i.outcome==='error')){return prefix.some(i=>i.outcome==='ok')?'recovered':'failed';}return 'visited';}
function renderTrace(){
  const root=document.getElementById('flow-root'); if(!root) return;
  const header=document.getElementById('run-header');
  if(header){header.textContent=traceState.run? (traceState.run.status+' · '+interactions().length+' interactions'):'Ready. Run the lesson to capture an execution trace.';}
  const map=document.getElementById('flow-map'); const svg=document.getElementById('flow-svg');
  if(map){map.innerHTML='';const groups=[[],[],[]];for(const c of components()){groups[rankOf(c.kind)].push(c);}for(const g of groups){if(g.length===0)continue;const row=document.createElement('div');row.className='rank';for(const c of g){const calls=(traceState.events||[]).filter(e=>e.type==='invocation.started'&&e.targetId===c.id&&interactions().slice(0,traceState.cursor+1).length>=0).length;const node=document.createElement('div');node.className='node';node.dataset.component=c.id;node.innerHTML='<div class="node-title">'+escapeHtml(c.label)+'</div><div class="node-sub">'+calls+' calls</div>';row.appendChild(node);}map.appendChild(row);}}
  // draw svg after layout
  if(svg&&map){requestAnimationFrame(()=>drawEdges(map,svg));}
  const ci=document.getElementById('current-interaction');
  const ints=interactions();const cur=traceState.cursor>=0&&traceState.cursor<ints.length?ints[traceState.cursor]:null;
  if(ci){ci.textContent=cur?(cur.sourceId+' → '+cur.targetId+' · '+cur.label):'No current interaction';}
  const sc=document.getElementById('step-counter');
  if(sc){sc.textContent=(traceState.cursor+2>ints.length?ints.length:traceState.cursor+1)+' / '+ints.length;}
  const err=document.getElementById('error-card');
  if(err){const errors=(traceState.events||[]).filter(e=>e.type==='invocation.ended'&&e.error);if(errors.length){err.hidden=false;err.textContent='Errors: '+errors.length;}else{err.hidden=true;err.textContent='';}}
  const insp=document.getElementById('inspector');
  if(insp){insp.textContent=traceState.selectedInvocation?('Selected: '+traceState.selectedInvocation):'Select an invocation to inspect.';}
}
function drawEdges(map,svg){
  const rect=map.getBoundingClientRect();
  svg.setAttribute('width',rect.width);svg.setAttribute('height',rect.height);
  svg.innerHTML='<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#888"/></marker></defs>';
  for(const ch of channels()){
    const sNode=map.querySelector('[data-component="'+ch.sourceId+'"]');const tNode=map.querySelector('[data-component="'+ch.targetId+'"]');
    if(!sNode||!tNode)continue;
    const sr=sNode.getBoundingClientRect();const tr=tNode.getBoundingClientRect();
    const x1=sr.left-rect.left+sr.width/2;const y1=sr.top-rect.top+sr.height/2;
    const x2=tr.left-rect.left+tr.width/2;const y2=tr.top-rect.top+tr.height/2;
    const line=document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1',x1);line.setAttribute('y1',y1);line.setAttribute('x2',x2);line.setAttribute('y2',y2);
    line.setAttribute('stroke', colorForState(channelState(ch)));
    line.setAttribute('stroke-width','2');
    if(ch.kind==='return')line.setAttribute('stroke-dasharray','6 4');
    line.setAttribute('marker-end','url(#arrow)');
    svg.appendChild(line);
  }
}
function colorForState(st){if(st==='active')return '#60a5fa';if(st==='visited'||st==='recovered')return '#55b58b';if(st==='failed')return '#ef6868';return '#555555';}
function escapeHtml(v){return String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
window.addEventListener('message',event=>{
  const msg=event.data;if(!msg||typeof msg!=='object')return;
  if(msg.type==='snapshot'){traceState.run=msg.run||null;traceState.events=msg.events||[];traceState.revision=msg.revision||0;traceState.usageSummary=msg.usageSummary||null;if(traceState.followLive){const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;}renderTrace();}
  if(msg.type==='trace.batch'){if(msg.baseRevision!==undefined&&msg.baseRevision!==traceState.revision){api.postMessage({type:'resync',lastRevision:traceState.revision,lessonId:msg.lessonId});return;}traceState.events=traceState.events.concat(msg.events||[]);traceState.revision=msg.revision||traceState.revision;if(msg.usageSummary)traceState.usageSummary=msg.usageSummary;if(traceState.followLive){const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;}renderTrace();}
});
// controls
document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  const tab=t.closest('button[data-tab]');if(tab){document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));tab.classList.add('active');document.querySelectorAll('.tab-panel').forEach(p=>p.hidden=true);const panel=document.getElementById('tab-'+tab.dataset.tab);if(panel)panel.hidden=false;return;}
  if(t.id==='prev-step'){traceState.followLive=false;traceState.cursor=Math.max(-1,traceState.cursor-1);renderTrace();return;}
  if(t.id==='next-step'){traceState.followLive=false;const ints=interactions();traceState.cursor=Math.min(ints.length-1,traceState.cursor+1);renderTrace();return;}
  if(t.id==='restart-step'){traceState.followLive=false;traceState.cursor=-1;renderTrace();return;}
  if(t.id==='follow-live'){traceState.followLive=true;const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;renderTrace();return;}
},true);
api.postMessage({type:'ready'});
const simulatorEnabled = ${lesson.execution?.simulatorEnabled?'true':'false'};
function renderSummary(){
  const grouped=document.getElementById('summary-grouped');
  const chrono=document.getElementById('summary-chronological');
  if(!grouped||!chrono) return;
  const ints=interactions();
  let html='';
  const pageSize=100;
  const rows=ints.slice(0,Math.min(ints.length,pageSize));
  rows.forEach((it,idx)=>{ html+='<div class="summary-row" data-step="'+idx+'"><span class="muted-small">#'+(idx+1)+'</span> '+escapeHtml(it.sourceId)+' -> '+escapeHtml(it.targetId)+' <span class="muted-small">'+escapeHtml(it.label)+'</span></div>'; });
  if(ints.length>pageSize) html+='<div class="muted-small">Showing '+pageSize+' of '+ints.length+' interactions</div>'
  chrono.innerHTML=html||'<div class="muted-small">No interactions yet.</div>'
  const groups=new Map();
  for(const it of ints){ const key=it.parentInvocationId||it.sourceId; if(!groups.has(key)) groups.set(key,[]); groups.get(key).push(it); }
  let ghtml='';
  for(const [key,items] of groups){ ghtml+='<div class="summary-group"><div class="summary-title">'+escapeHtml(key)+'</div>'; for(const it of items){ const step=ints.indexOf(it); ghtml+='<div class="summary-row" data-step="'+step+'">#'+(step+1)+' '+escapeHtml(it.sourceId)+' -> '+escapeHtml(it.targetId)+' '+escapeHtml(it.label)+'</div>'; } ghtml+='</div>'; }
  grouped.innerHTML=ghtml||'<div class="muted-small">No interactions yet.</div>'
  document.querySelectorAll('.summary-row').forEach(row=>{ row.addEventListener('click',()=>{const step=Number(row.getAttribute('data-step'));if(!isNaN(step)){traceState.followLive=false;traceState.cursor=step;renderTrace();}}); });
}
function renderUsage(){
  const summaryEl=document.getElementById('usage-summary');
  const modelsEl=document.getElementById('usage-models');
  const costEl=document.getElementById('usage-cost');
  const u=traceState.usageSummary;
  if(!u){ if(summaryEl) summaryEl.textContent='No usage yet.'; return; }
  if(summaryEl) summaryEl.innerHTML='Attempts with usage: '+u.attemptsWithUsage+' / '+u.totalAttempts+'<br/>Input: '+u.inputTokens+' · Output: '+u.outputTokens+' · Reasoning: '+u.reasoningTokens+' · Cached read: '+u.cachedReadTokens+'<br/>Total tokens: '+u.totalTokens+'<br/>Coverage: '+escapeHtml(u.coverage);
  if(modelsEl){ let html=''; for(const key of Object.keys(u.byModel||{})){ const m=u.byModel[key]; html+='<div class="summary-row"><strong>'+escapeHtml(m.model)+'</strong> ('+escapeHtml(m.provider)+') - '+m.attempts+' attempts, '+m.inputTokens+' in / '+m.outputTokens+' out, '+m.totalTokens+' total, cost: '+(m.costUsd===null?'unavailable':'$'+m.costUsd.toFixed(6))+'</div>'; } modelsEl.innerHTML=html||'<div class="muted-small">No model usage.</div>'; }
  if(costEl) costEl.textContent='Estimated cost uses the bundled pricing registry. Missing rates show unavailable.';
}
function renderSimulator(){
  const el=document.getElementById('simulator'); if(!el) return;
  if(!simulatorEnabled){ el.hidden=true; return; }
  el.hidden=false;
  if(el.dataset.initialized) return;
  el.dataset.initialized='1';
  el.innerHTML = '<strong>Enterprise Simulator (capstone only)</strong>'
    + '<div class="sim-grid">'
    + '<label>Daily users <input type="number" id="sim-users" value="1000" min="0"></label>'
    + '<label>Requests/user/day <input type="number" id="sim-req" value="5" min="0" step="0.1"></label>'
    + '<label>Days/month <input type="number" id="sim-days" value="30" min="1" max="31"></label>'
    + '<label>Calls/request <input type="number" id="sim-calls" value="6" min="0" step="0.1"></label>'
    + '<label>Extra attempts/call <input type="number" id="sim-extra" value="0" min="0" step="0.1"></label>'
    + '<label>Avg input tokens <input type="number" id="sim-in" value="4000" min="0"></label>'
    + '<label>Avg output tokens <input type="number" id="sim-out" value="1000" min="0"></label>'
    + '<label>Input rate $/M <input type="number" id="sim-ratein" value="2" min="0" step="0.000001"></label>'
    + '<label>Output rate $/M <input type="number" id="sim-rateout" value="10" min="0" step="0.000001"></label>'
    + '</div>'
    + '<button type="button" id="sim-calc">Calculate</button>'
    + '<div id="sim-result" class="muted-small"></div>'
    + '<textarea id="sim-report" rows="8" style="width:100%" readonly></textarea>'
  const calc=()=>{
    const users=Number(document.getElementById('sim-users').value)||0;
    const req=Number(document.getElementById('sim-req').value)||0;
    const days=Number(document.getElementById('sim-days').value)||1;
    const calls=Number(document.getElementById('sim-calls').value)||0;
    const extra=Number(document.getElementById('sim-extra').value)||0;
    const inp=Number(document.getElementById('sim-in').value)||0;
    const out=Number(document.getElementById('sim-out').value)||0;
    const rin=Number(document.getElementById('sim-ratein').value)||0;
    const rout=Number(document.getElementById('sim-rateout').value)||0;
    const monthlyRequests=users*req*days;
    const attemptsPerRequest=calls*(1+extra);
    const monthlyAttempts=monthlyRequests*attemptsPerRequest;
    const costPerAttempt=(inp*rin+out*rout)/1e6;
    const llmMonthly=monthlyAttempts*costPerAttempt;
    const llmDaily=days?llmMonthly/days:0;
    const llmAnnual=llmMonthly*12;
    const llmPerRequest=attemptsPerRequest*costPerAttempt;
    const res=document.getElementById('sim-result');
    if(res) res.textContent='Monthly requests: '+monthlyRequests+' | Attempts: '+monthlyAttempts+' | Cost/attempt: $'+costPerAttempt.toFixed(6)+' | Monthly: $'+llmMonthly.toFixed(2)+' | Daily: $'+llmDaily.toFixed(2)+' | Annual: $'+llmAnnual.toFixed(2)+' | Cost/request: $'+llmPerRequest.toFixed(6);
    const report=document.getElementById('sim-report');
    if(report) report.value='Viveka capstone simulator (synthetic scenario) Monthly requests: '+monthlyRequests+'; Attempts: '+monthlyAttempts+'; Cost/attempt: $'+costPerAttempt.toFixed(6)+'; Monthly: $'+llmMonthly.toFixed(2)+'; Daily: $'+llmDaily.toFixed(2)+'; Annual: $'+llmAnnual.toFixed(2)+'; Cost/request: $'+llmPerRequest.toFixed(6)+'; Rates are user-entered assumptions, not live quotes.';
  };
  document.getElementById('sim-calc')?.addEventListener('click',calc);
  calc();
}
const _renderTrace2=renderTrace;
renderTrace=function(){_renderTrace2();renderSummary();renderUsage();renderSimulator();};
// summary tab toggle
document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  const b=t.closest('button[data-summary]');if(!b)return;
  document.querySelectorAll('button[data-summary]').forEach(x=>x.classList.remove('active'));
  b.classList.add('active');
  const grouped=document.getElementById('summary-grouped');const chrono=document.getElementById('summary-chronological');
  if(grouped&&chrono){grouped.hidden=b.dataset.summary!=='grouped';chrono.hidden=b.dataset.summary!=='chronological';}
},true);
// initial
renderTrace();
</script></body></html>`;
}

export class LessonPanel implements vscode.WebviewViewProvider {
  static readonly viewId = 'viveka.lessonGuide';
  private view?: vscode.WebviewView;
  private current?: {course: Course; lesson: Lesson; body: string; state: LessonViewState};
  private expanded = new Set<string>(['guide']);
  public onTraceAction?: (message: Record<string, unknown>) => void;
  constructor(private readonly onAction: (action: string, lessonId: string) => Promise<void>, private readonly onVideo: (url: string, lessonId: string) => Promise<void>, private readonly assetRoot?: string) {}
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view=view;
    view.webview.options={enableScripts:true,localResourceRoots:this.assetRoot?[vscode.Uri.file(this.assetRoot)]:[]};
    view.onDidDispose(()=>{if(this.view===view)this.view=undefined;});
    view.webview.onDidReceiveMessage((message: unknown)=>{
      if(!message||typeof message!=='object')return;
      const m=message as Record<string,unknown>, lessonId=this.current?.lesson.id;
      if(!lessonId||m.lessonId!==lessonId)return;
      if(m.type==='section'&&typeof m.section==='string'&&['video','guide','flow'].includes(m.section)&&typeof m.open==='boolean') { if(m.open)this.expanded.add(m.section);else this.expanded.delete(m.section); }
      if(m.type==='action'&&typeof m.action==='string'&&lessonActions.has(m.action))void this.onAction(m.action,lessonId).catch(error=>void vscode.window.showErrorMessage(String(error)));
      if(m.type==='video'&&typeof m.url==='string')void this.onVideo(m.url,lessonId).catch(error=>void vscode.window.showErrorMessage(String(error)));
      if(m.type==='link'&&typeof m.url==='string')void this.onVideo(m.url,lessonId).catch(error=>void vscode.window.showErrorMessage(String(error)));
      if(['ready','resync','selectRun','inspect','openSource'].includes(String(m.type))) this.onTraceAction?.(m as Record<string,unknown>);
    });
    this.render();
  }
  private render(): void {
    if(!this.view)return;
    const current=this.current;
    let localVideoUri: string|undefined;
    if(current?.lesson.video?.kind==='local'&&this.assetRoot){
      try { localVideoUri=this.view.webview.asWebviewUri(vscode.Uri.file(checkedFile(this.assetRoot,current.lesson.video.uri))).toString(); }
      catch { /* section displays a missing asset fallback below */ }
    }
    const content=current?.lesson.video?.kind==='local'&&!localVideoUri?{...current,body:current.body}:current;
    this.view.webview.html=content?renderLessonHtml(content.course,content.lesson,content.body,content.state,randomBytes(16).toString('hex'),this.expanded,localVideoUri,this.view.webview.cspSource):'<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\';"></head><body><p>Select a lesson in the Viveka Labs course explorer.</p></body></html>';
  }
  async show(course: Course, lesson: Lesson, body: string, state: LessonViewState, reveal = true): Promise<void> {
    if(this.current?.lesson.id!==lesson.id)this.expanded=new Set([lesson.content?'guide':lesson.videoUrl||lesson.video?'video':lesson.execution?.enabled?'flow':'guide']);
    this.current={course,lesson,body,state};
    this.render();
    if(reveal){if(this.view)this.view.show(true);else await vscode.commands.executeCommand(`${LessonPanel.viewId}.focus`);}
  }
  async showContentError(course: Course, lesson: Lesson, error: string): Promise<void> { await this.show(course,lesson,'',{projectReady:false,trusted:vscode.workspace.isTrusted,provider:'',revealedHints:0,contentError:error}); }
  runAccepted(lessonId: string): void { if(this.current?.lesson.id===lessonId&&this.current.lesson.execution?.enabled){this.expanded=new Set(['flow']);this.render();} }
  postTraceMessage(message: unknown): void { if (this.view) void this.view.webview.postMessage(message); }
  get currentLessonId(): string|undefined{return this.current?.lesson.id;}
}
