import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import MarkdownIt from 'markdown-it';
import { Course, Lesson, checkedFile, youtubeVideoId } from '../content/catalogue';
import { adjacent, LessonProgress, CourseProgress, lessonProgress, canComplete } from '../progress/progress';
import { previewTraces } from './previewTraces';

export const lessonActions = new Set(['createProject','openProject','selectPython','prepareEnvironment','diagnostics','selectProvider','selectModel','testProvider','configureEmbeddingProvider','openSource','runLesson','stopRun','runChecks','assessLesson','markComplete','revealHint','viewReference','openArtifacts','resetLesson','previousLesson','nextLesson','retryGuide']);
const renderer = new MarkdownIt({ html: false, linkify: false, typographer: false });
renderer.validateLink = url => { try { const value = new URL(url); return value.protocol === 'https:' && ['youtube.com','www.youtube.com','youtu.be'].includes(value.hostname); } catch { return false; } };
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const button = (action: string, label: string, disabled = false, secondary = false): string => `<button type="button" data-action="${action}"${disabled?' disabled':''}${secondary?' class="secondary"':''}>${escape(label)}</button>`;
export interface LessonViewState { projectReady: boolean; trusted: boolean; provider: string; progress?: CourseProgress; revealedHints: number; contentError?: string }
export function renderLessonHtml(course: Course, lesson: Lesson, body: string, state: LessonViewState, nonce: string, expanded: ReadonlySet<string> = new Set(['guide']), localVideoUri?: string, cspSource = ''): string {
  const paths: Record<string,string> = { book:'M3 3h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H3z M21 3h-5a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h5z', play:'M8 5l12 7-12 7z', video:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M10 8l6 4-6 4z', flow:'M5 3h5v5H5z M14 16h5v5h-5z M14 3h5v5h-5z M10 5.5h4 M7.5 8v10.5H14', down:'M6 9l6 6 6-6', right:'M9 6l6 6-6 6', left:'M15 6l-6 6 6 6', check:'M4 12l5 5L20 6', alert:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v7 M12 17h.01', clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2', bulb:'M9 18h6 M10 22h4 M8 15a7 7 0 1 1 8 0l-1 2H9z', reset:'M3 11a9 9 0 1 1 3 7 M3 4v7h7', close:'M6 6l12 12 M18 6L6 18', code:'M8 6l-6 6 6 6 M16 6l6 6-6 6' };
  const ico = (name: string): string => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] ?? paths.flow}"/></svg>`;
  const eyebrow = (text: string): string => `<div class="eyebrow">${escape(text)}</div>`;
  const headerLabel = lesson.kind === 'capstone' ? 'CAPSTONE PROJECT' : [lesson.moduleLabel, lesson.lessonLabel].filter(Boolean).join(' / ') || `LESSON ${String(course.lessons.findIndex(l => l.id === lesson.id) + 1).padStart(2, '0')}`;
  const current: LessonProgress | undefined = state.progress && lessonProgress(state.progress, lesson);
  const prev = adjacent(course,lesson.id,-1), next = adjacent(course,lesson.id,1);
  const canRun = state.projectReady && state.trusted && !!lesson.run;
  const checks = (lesson.assessments??[]).filter(a=>a.kind==='pytest');
  const results = (lesson.assessments??[]).map(a=>`<li>${escape(a.kind==='manual'?a.label:a.id)}: <strong>${current?.results[a.id]===true?'Passed':current?.results[a.id]===false?'Needs work':'Pending'}</strong></li>`).join('');
  const videoUrl = lesson.video?.kind==='external'||lesson.video?.kind==='approvedEmbed' ? lesson.video.uri : lesson.videoUrl;
  const embedId = lesson.video?.kind==='approvedEmbed' ? youtubeVideoId(lesson.video.uri) : undefined;
  const embedUri = embedId ? `https://www.youtube-nocookie.com/embed/${embedId}` : undefined;
  const video = localVideoUri ? `<video controls preload="none" aria-label="${escape(lesson.video?.title??lesson.title)}"><source src="${escape(localVideoUri)}"></video>` : lesson.video?.kind==='local' ? '<p>Video asset unavailable. Check the bundled course and reopen this lesson.</p>' : embedUri ? `<div class="video-preview" data-player>${ico('video')}<strong>${escape(lesson.video?.title??lesson.title)}</strong><button type="button" class="secondary" data-embed="${embedUri}">Play in panel</button></div><button type="button" class="secondary" data-video="${escape(videoUrl??'')}">${ico('play')} Open on YouTube ↗</button>` : videoUrl ? `<div class="video-preview" role="img" aria-label="Video tutorial preview">${ico('video')}<strong>${escape(lesson.video?.title??lesson.title)}</strong></div><button type="button" class="secondary" data-video="${escape(videoUrl)}">${ico('play')} Open video ↗</button>` : '';
  const accordion = (id:string,title:string,icon:string,content:string,detail=''):string => `<section class="accordion"><button type="button" class="section-head" data-section="${id}" aria-expanded="${expanded.has(id)}"><span class="chev" aria-hidden="true">${ico('right')}</span>${ico(icon)}<span class="grow">${title}</span>${detail?`<span class="muted">${detail}</span>`:''}</button><div class="section-body"${expanded.has(id)?'':' hidden'}>${content}</div></section>`;
  const guide = state.contentError ? `<p>Guide could not load: ${escape(state.contentError)}</p><button type="button" class="secondary" data-action="retryGuide">Retry guide</button>` : [
    lesson.objectives.length ? `${eyebrow('LEARNING OBJECTIVE')}${lesson.objectives.map(o=>`<p class="lead">${escape(o)}</p>`).join('')}` : '',
    lesson.objectives.length || lesson.instructions.length ? '<div class="rule"></div>' : '',
    lesson.instructions.length ? `${eyebrow('IMPLEMENTATION')}<div class="steps">${lesson.instructions.map((x,i)=>`<div class="step"><span class="stepNum">${i+1}</span><span>${escape(x)}</span></div>`).join('')}</div>` : '',
    lesson.hints.length ? `<div class="hint stack"><h3 class="hint-title row"><span class="hint-icon">${ico('bulb')}</span><span>Observe</span></h3>${state.revealedHints?`<div class="stack hint-list">${lesson.hints.slice(0,state.revealedHints).map(h=>`<p>${escape(h)}</p>`).join('')}</div>`:'<p class="muted">Reveal a hint when you need one.</p>'}<button type="button" class="secondary" data-action="revealHint"${state.revealedHints>=lesson.hints.length?' disabled':''}>${state.revealedHints>=lesson.hints.length?'All hints shown':state.revealedHints?'Reveal next hint':'Reveal hint'}</button></div>` : '',
    lesson.expectedBehaviour ? `${eyebrow('EXPECTED OUTCOME')}<p>${escape(lesson.expectedBehaviour)}</p>` : '',
    body ? `<div class="content">${renderer.render(body)}</div>` : '',
    (lesson.prerequisites.length||lesson.files.length||lesson.datasets.length) ? `<div class="rule"></div><div class="stack resources">${lesson.prerequisites.length?`${eyebrow('PREREQUISITES')}<p class="muted">${lesson.prerequisites.map(escape).join(' · ')}</p>`:''}${lesson.files.length?`${eyebrow('STARTER FILES')}<div class="chips">${lesson.files.map(f=>`<code>${escape(f)}</code>`).join('')}</div>`:''}${lesson.datasets.length?`${eyebrow('DATASETS')}<div class="chips">${lesson.datasets.map(f=>`<code>${escape(f)}</code>`).join('')}</div>`:''}</div>` : '',
    lesson.run ? `<button type="button" class="primary wide" data-action="runLesson"${canRun?'':' disabled'}>${ico('play')} Run lesson</button>` : '',
    `<details class="lesson-tools"><summary>Lesson tools &amp; assessment</summary><div class="stack"><div class="actions"><button type="button" data-action="openSource"${state.projectReady?'':' disabled'}>Open source</button><button type="button" class="secondary" data-action="stopRun"${state.projectReady?'':' disabled'}>Stop run</button><button type="button" class="secondary" data-action="runChecks"${state.projectReady&&state.trusted&&checks.length?'':' disabled'}>Run checks</button><button type="button" class="secondary" data-action="assessLesson"${state.projectReady&&state.trusted?'':' disabled'}>Assess</button><button type="button" class="secondary" data-action="markComplete"${state.projectReady&&state.trusted&&current&&canComplete(lesson,current)?'':' disabled'}>Mark complete</button></div><div class="actions"><button type="button" class="secondary" data-action="viewReference"${lesson.reference?'':' disabled'}>View reference</button><button type="button" class="secondary" data-action="openArtifacts"${state.projectReady?'':' disabled'}>Open artifacts</button><button type="button" class="secondary" data-action="resetLesson"${state.projectReady&&state.trusted?'':' disabled'}>Reset with backup</button></div><div class="tools-block">${eyebrow('ASSESSMENT')}<ul class="plain-list">${results||'<li>No assessment declared.</li>'}</ul><p class="muted">A successful run does not complete an assessment. Manual checks are learner declarations, not accredited grades.</p></div><p class="muted">${current?`${current.attempts} runs · last run: ${escape(current.lastRun??'none')}`:'Open a project to track runs and checks.'}</p><nav class="actions" aria-label="Lesson navigation"><button type="button" class="secondary" data-action="previousLesson"${prev?'':' disabled'}>${prev?'Previous lesson':'First lesson'}</button><button type="button" data-action="nextLesson"${next?'':' disabled'}>${next?'Next lesson':'Final lesson'}</button></nav></div></details>`
  ].filter(Boolean).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; media-src ${cspSource||"'none'"}; frame-src ${embedUri?'https://www.youtube-nocookie.com':"'none'"};"><title>${escape(lesson.title)}</title><style nonce="${nonce}">
  :root{--panel:var(--vscode-sideBar-background,#181818);--surface:var(--vscode-editorWidget-background,#222222);--section:var(--vscode-sideBarSectionHeader-background,#252526);--border:var(--vscode-widget-border,#383838);--fg:var(--vscode-sideBar-foreground,#ccc);--heading:var(--vscode-foreground,#ddd);--muted:var(--vscode-descriptionForeground,#aaa);--button:var(--vscode-button-background,#0078d4);--button-fg:var(--vscode-button-foreground,#fff);--focus:var(--vscode-focusBorder,#60a5fa)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font:var(--vscode-font-size,13px)/1.45 var(--vscode-font-family);color:var(--fg);background:var(--panel)}.shell{height:100%;display:flex;flex-direction:column;min-width:0;min-height:0}.lesson-header{flex:none;padding:14px 12px 12px;border-bottom:1px solid var(--border);background:var(--panel)}.eyebrow{font-size:10px;font-weight:600;letter-spacing:.65px;text-transform:uppercase;color:var(--muted)}h1{font-size:16px;line-height:1.3;margin:6px 0 8px;font-weight:600;color:var(--heading);overflow-wrap:anywhere}h2{font-size:13px;margin:14px 0 5px;color:var(--heading)}p{margin:5px 0 10px}.muted{color:var(--muted);font-size:11px}.scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overflow-wrap:anywhere}.section-head{width:100%;min-height:34px;padding:7px 10px;display:flex;align-items:center;gap:8px;text-align:left;background:var(--section);border:0;border-top:1px solid var(--border);color:var(--heading);font-weight:600;font-size:12px}.grow{flex:1;min-width:0}.section-body{padding:12px;min-width:0}.section-body[hidden]{display:none}.section-body section:first-child h2{margin-top:0}.section-body ul,.section-body ol{padding-left:20px;margin:4px 0 10px}.section-body li{margin:3px 0}.content{overflow-wrap:anywhere}.content pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:8px;background:var(--vscode-textCodeBlock-background,var(--surface));border-radius:4px}.content code{font-family:var(--vscode-editor-font-family,monospace);overflow-wrap:anywhere}.content table{width:100%;border-collapse:collapse;display:block;overflow-wrap:anywhere}.content tr{display:block;border-bottom:1px solid var(--border);padding:4px 0}.content td,.content th{display:block;text-align:left}.content img,video{max-width:100%;height:auto}video{width:100%;aspect-ratio:16/9;background:#222b35}.content a{color:var(--vscode-textLink-foreground)}button{font:inherit;cursor:pointer}button:disabled{opacity:.55;cursor:default}button:focus-visible,a:focus-visible{outline:2px solid var(--focus);outline-offset:2px}.actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.actions button,.secondary{min-height:28px;border-radius:3px;padding:5px 9px;font-size:12px}.actions button{color:var(--button-fg);background:var(--button);border:1px solid transparent}.actions button.secondary,.secondary{color:var(--vscode-button-secondaryForeground,var(--fg));background:var(--vscode-button-secondaryBackground,var(--surface));border:1px solid var(--border)}.card{border:1px solid var(--border);padding:10px;margin:12px 0;border-radius:5px;background:var(--surface)}.video-preview{aspect-ratio:16/9;background:#222b35;color:#dceaf6;border:1px solid #3a4148;border-radius:5px;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;text-align:center;padding:10px;margin-bottom:10px}.video-preview span{font-size:30px}.flow-empty{text-align:center;padding:25px 8px;color:var(--muted)}.footer{flex:none;padding:5px 12px;border-top:1px solid var(--border);font-size:10px;color:var(--muted)}@media(max-width:319px){.lesson-header{padding:12px 9px}.section-body{padding:9px}.section-head{padding:7px 9px}}@media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important}}
  .video-preview iframe{width:100%;height:100%;border:0}.video-preview:has(iframe){padding:0}.video-preview:has(iframe)>:not(iframe){display:none}
  
  .flow-root{display:flex;flex-direction:column;gap:12px}
.run-header select{display:block;max-width:100%;margin-top:6px;padding:4px;background:var(--surface);color:var(--fg);border:1px solid var(--border)}
.tabs{display:flex;gap:6px;margin:8px 0}
.tab{min-height:24px;padding:4px 8px;border:1px solid var(--border);background:var(--surface);color:var(--fg);border-radius:3px;cursor:pointer}
.tab.active{background:var(--button);color:var(--button-fg);border-color:transparent}
.tab-panel{min-width:0}
.map-wrap{position:relative;min-height:120px;margin:8px 0}
  .flow-map{display:flex;flex-direction:column;gap:40px;align-items:center;min-width:0;position:relative;padding:12px 4px}
  .rank{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;width:100%}
  .node{min-width:90px;max-width:180px;padding:8px 10px;border:1px solid var(--border);border-radius:6px;background:var(--surface);text-align:center;position:relative;z-index:1;cursor:pointer}
.node-title{font-size:12px;font-weight:600;color:var(--heading)}
.node-sub{font-size:10px;color:var(--muted)}
.node.pending{opacity:.6}
.node.active{border-color:#60a5fa;box-shadow:0 0 0 1px #60a5fa}
.node.failed{border-color:#ef6868}
.node.visited{border-color:#55b58b}
  .flow-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden}
  .legend{font-size:10px;color:var(--muted);margin:6px 0;display:flex;flex-wrap:wrap;gap:8px}.legend i{display:inline-block;width:15px;border-top:2px solid var(--legend-color);vertical-align:middle;margin-right:3px}.legend .return i{border-top-style:dashed}
  .current-interaction{font-size:12px;padding:9px 10px;background:var(--surface);border:1px solid var(--border);border-radius:4px;margin:6px 0}.current-interaction strong{display:block;color:var(--heading);margin-bottom:3px}.current-interaction small{color:var(--muted)}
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
.flow-map{display:flex;flex-direction:column;gap:36px;align-items:center;min-width:0}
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
  .summary-row{display:block;width:100%;padding:8px 6px;border:0;border-bottom:1px solid var(--border);border-radius:0;background:transparent;text-align:left;cursor:pointer;overflow-wrap:anywhere}.summary-row small{display:block;color:var(--muted)}
.summary-row:hover{background:var(--surface)}
  .summary-group{margin:6px 0;padding-left:8px;border-left:2px solid var(--border)}
.summary-title{font-weight:600;color:var(--heading)}
.muted-small{font-size:10px;color:var(--muted)}
  .sim-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.sim-grid input{max-width:100%;min-width:0;background:var(--panel);color:var(--fg);border:1px solid var(--border);padding:5px}
.sim-grid label{display:flex;flex-direction:column;font-size:11px}

  :root{--visited:#55b58b;--pending:#555;--failed:#ef6868;--active:#60a5fa;--selected:#202a34;--error-bg:#2b2020;--error-border:#713939;--hint-bg:#20262c;--hint-border:#3a4148}
  body{font:var(--vscode-font-size,13px)/1.45 var(--vscode-font-family,'Segoe UI',Arial,sans-serif);font-variant-numeric:tabular-nums}
  button{background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:3px}
  .ico{width:15px;height:15px;flex:none;vertical-align:middle;stroke:currentColor;fill:none;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
  .lesson-header{padding:14px 12px 12px;border-bottom:0;background:var(--panel)}
  .eyebrow{font-size:10px;font-weight:600;letter-spacing:.65px;text-transform:uppercase;color:var(--muted)}
  h1{font-size:16px;line-height:1.3;margin:6px 0 8px;font-weight:600;color:var(--heading)}
  h2,h3,p{margin:0}
  h3{font-size:13px;font-weight:600;color:var(--heading)}
  .row{display:flex;align-items:center;gap:8px;min-width:0}.between{justify-content:space-between}.meta-row{margin-top:2px}.meta{gap:5px}
  .section-head{gap:7px;padding:7px 10px;font-weight:600;font-size:12px;color:var(--heading);background:var(--section);border:0;border-top:1px solid var(--border);min-height:34px}
  .chev{display:inline-flex;flex:none}.chev .ico{width:13px;height:13px;transition:transform .12s ease}
  .section-head[aria-expanded="true"] .chev .ico{transform:rotate(90deg)}
  .section-head .muted{font-weight:400}
  .section-body{padding:12px;display:flex;flex-direction:column;gap:12px;min-width:0}
  .section-body p{margin:0}
  .rule{height:1px;background:var(--border);width:100%;flex:none}
  .lead{font-size:13px}
  .steps{display:grid;gap:10px}
  .step{display:flex;align-items:start;gap:9px}
  .stepNum{display:grid;place-items:center;width:22px;height:22px;background:var(--section);border-radius:3px;font-size:11px;flex:none}
  .hint,.current,.error,.tile{border-radius:5px;padding:10px;background:var(--surface);border:1px solid var(--border)}
  .hint{background:var(--vscode-textBlockQuote-background,var(--hint-bg));border-color:var(--vscode-textBlockQuote-border,var(--hint-border))}
  .stack{display:flex;flex-direction:column;gap:8px;min-width:0}
  .hint-title{font-size:13px;font-weight:600;color:var(--heading)}
  .hint-icon{display:inline-flex;color:var(--vscode-editorWarning-foreground,#deba7a)}
  .hint-icon .ico{width:16px;height:16px}
  .hint-list p{margin:0}
  .primary,.secondary{min-height:28px;border-radius:3px;padding:5px 9px;display:inline-flex;justify-content:center;align-items:center;gap:5px;font-size:12px;cursor:pointer}
  .primary{background:var(--button);color:var(--button-fg);border:1px solid transparent}
  button.secondary,.secondary{color:var(--fg);background:var(--surface);border:1px solid var(--border)}
  .wide{width:100%}
  .actions button{background:var(--button);color:var(--button-fg);border:1px solid transparent}
  .actions button.secondary{background:var(--surface);color:var(--fg);border:1px solid var(--border)}
  .card{border:1px solid var(--border);border-radius:5px;padding:10px;margin:12px 12px 0;background:var(--surface)}
  .video-preview{margin-bottom:0;gap:8px}.video-preview .ico{width:30px;height:30px}
  .content p{margin:5px 0 8px}.content h1{font-size:14px;margin:0 0 6px}.content h2,.content h3{font-size:13px;margin:10px 0 4px}
  .resources{gap:6px}
  .chips{display:flex;flex-wrap:wrap;gap:5px}
  .chips code{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;background:var(--surface);border:1px solid var(--border);border-radius:3px;padding:2px 5px}
  .plain-list{padding-left:18px;margin:0}
  .lesson-tools{border-top:1px solid var(--border);padding-top:10px;font-size:11px}
  .lesson-tools summary{cursor:pointer;color:var(--muted);margin-bottom:6px}
  .tools-block .muted{margin:0}
  .footer{flex:none;min-height:29px;padding:5px 12px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--muted)}
  .dot{width:6px;height:6px;border-radius:100%;background:var(--visited);display:inline-block;margin-right:5px;flex:none}
  #preview-select{display:block;max-width:100%;margin-top:4px;padding:5px;background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:3px}#preview-banner{font-size:11px}#preview-banner[hidden]{display:none}
  .preview-run-header{display:flex;justify-content:space-between;align-items:center;gap:8px}.preview-run-header strong{font-weight:500;padding:5px 8px;border:1px solid var(--border);border-radius:3px}.preview-run-header small{color:var(--muted)}
  .preview-active.preview-multi .map-wrap{max-width:420px}.preview-active.preview-multi .flow-map{gap:44px;padding-bottom:20px}.preview-active.preview-multi .rank:nth-child(1) .node{width:118px}.preview-active.preview-multi .rank:nth-child(2) .node{width:154px}.preview-active.preview-multi .rank:nth-child(3) .node{width:calc((100% - 18px)/2);max-width:none;min-height:54px}.preview-active.preview-multi .rank:nth-child(4){gap:9px}.preview-active.preview-multi .rank:nth-child(4) .node{width:calc((100% - 18px)/3);max-width:none;min-height:55px}.preview-active.preview-multi .node-sub{line-height:1.25}.preview-active.preview-multi .node[data-kind="orchestrator"] .node-title{color:#bca5e6}
  .preview-active .summary-tabs{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:5px;gap:0;padding:2px}.preview-active .summary-tabs .tab{border:0;background:transparent}.preview-active .summary-tabs .tab.active{background:var(--selected);color:var(--heading)}.summary-meta{display:flex;justify-content:space-between;color:var(--muted);font-size:11px;margin:10px 0 16px}.summary-tree h3{font-size:13px;margin:14px 0 8px}.summary-tree p{color:var(--muted);font-size:12px}.summary-parallel{border:1px solid var(--border);border-radius:5px;padding:10px;background:var(--surface)}.summary-parallel-title{color:var(--muted);font-size:11px;letter-spacing:.5px;font-weight:600;margin-bottom:8px}.summary-branch{border:1px solid var(--border);border-radius:5px;margin:8px 0;padding:8px}.summary-branch-head{width:100%;display:flex;align-items:center;gap:8px;text-align:left;border:0;background:transparent;color:var(--heading);padding:3px}.summary-branch-head strong{display:block;color:#bca5e6}.summary-branch-head small{display:block;color:var(--muted)}.summary-branch-head .grow{flex:1}.summary-branch-content{border-left:1px solid var(--border);margin:8px 0 0 7px;padding-left:9px}.summary-call{border:1px solid var(--border);border-radius:5px;padding:8px;margin:8px 0;background:var(--panel)}.summary-call strong{color:#83baf1}.summary-call.tool strong{color:#deba7a}.summary-call p{margin:6px 0}.summary-jumps{display:grid;grid-template-columns:1fr 1fr;gap:8px}.summary-jumps button{min-height:28px}.summary-finished{color:var(--visited);font-size:11px;margin:8px 0}
  .chrono-event{display:grid;grid-template-columns:22px minmax(0,1fr);column-gap:7px;width:100%;border:0;border-bottom:1px solid var(--border);border-radius:0;background:transparent;color:var(--fg);padding:12px 0;text-align:left}.chrono-event:hover{background:var(--surface)}.chrono-number{color:var(--muted);font-size:11px;padding-top:8px}.chrono-body{min-width:0}.chrono-actors{display:grid;grid-template-columns:minmax(0,1fr) 18px minmax(0,1fr);align-items:center;gap:5px}.chrono-actor{display:block;min-width:0;padding:5px 3px;background:var(--surface);border-radius:3px;text-align:center;font-size:11px;font-weight:600;overflow-wrap:anywhere}.chrono-actor.agent,.chrono-actor.orchestrator{color:#bca5e6}.chrono-actor.llm,.chrono-actor.model{color:#83baf1}.chrono-actor.tool,.chrono-actor.api{color:#deba7a}.chrono-arrow{text-align:center;color:var(--active);font-size:16px}.chrono-arrow.return{color:var(--visited)}.chrono-action{display:block;margin-top:5px;color:var(--muted);font-size:11px;overflow-wrap:anywhere}.chrono-meta{display:block;color:var(--muted);font-size:10px;margin-top:2px}
  .preview-usage .inspector{border:0;background:transparent;padding:0}.preview-usage .eyebrow{font-size:11px;margin:8px 0 10px}.preview-usage .usage-metrics{gap:8px}.preview-usage .usage-metric{min-height:75px}.preview-usage .usage-metric strong{display:block;font-size:17px;color:var(--heading);margin-top:5px}.preview-usage .usage-metric small{font-size:11px}.preview-usage .usage-footnote{display:block;color:var(--muted);font-size:11px;margin:9px 0 16px}.preview-usage .usage-heading{font-size:14px;margin:16px 0 10px}.preview-usage .usage-call{display:flex;align-items:center;gap:8px;width:100%;min-height:56px;padding:10px;margin:8px 0;background:var(--surface);border:1px solid var(--border);border-radius:5px;text-align:left}.preview-usage .usage-call .grow{flex:1}.preview-usage .usage-call strong{display:block;color:#83baf1}.preview-usage .usage-call small{display:block;color:var(--muted)}.preview-usage .usage-call .usage-values{text-align:right}.preview-usage #simulator{border-top:1px solid var(--border);margin-top:18px;padding-top:16px}.preview-usage .sim-title{display:flex;justify-content:space-between;align-items:center;gap:8px}.preview-usage .sim-title h3{font-size:14px}.preview-usage .sim-hint{padding:10px;background:var(--hint-bg);border:1px solid var(--hint-border);border-radius:5px;color:var(--muted);font-size:11px;margin:12px 0}.preview-usage .sim-switch{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:4px;padding:2px;gap:2px}.preview-usage .sim-switch button{border:0;background:transparent;min-height:28px}.preview-usage .sim-switch button.active{background:var(--selected)}.preview-usage .sim-grid{display:block;margin:14px 0}.preview-usage .sim-grid label{display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:10px;font-size:12px;margin:8px 0}.preview-usage .sim-grid input{width:78px;text-align:right;padding:6px}.preview-usage .sim-result{background:var(--selected);border:0;padding:14px;margin:16px 0}.preview-usage .sim-result small{display:block;color:var(--muted)}.preview-usage .sim-result strong{display:block;font-size:24px;margin:10px 0;color:#83baf1}.preview-usage .sim-result p{display:flex;justify-content:space-between;gap:8px;color:var(--muted);margin:8px 0}.preview-usage .sim-result p b{color:var(--heading)}
  .preview-active .replay-controls{display:flex;align-items:center;gap:8px}.preview-active #restart-step{order:0}.preview-active #replay-scrub{order:1;flex:1;min-width:80px;accent-color:var(--active)}.preview-active #step-counter{order:2;margin-left:0}.preview-active #prev-step{order:3;margin-top:6px}.preview-active #next-step{order:4;margin:6px 0 0 auto;background:var(--button);color:var(--button-fg);border-color:transparent}.preview-active #follow-live{display:none}.preview-active .inspector:empty{display:none}
  .flow-root{gap:12px}.flow-map{position:relative;gap:40px;padding:12px 4px}.rank{width:100%}.node{position:relative;z-index:1;cursor:pointer}.flow-svg{overflow:hidden}.legend{display:flex;flex-wrap:wrap;gap:8px}.legend i{display:inline-block;width:15px;border-top:2px solid var(--legend-color);vertical-align:middle;margin-right:3px}.legend .return i{border-top-style:dashed}.current-interaction{padding:9px 10px}.current-interaction strong{display:block;color:var(--heading);margin-bottom:3px}.current-interaction small{color:var(--muted)}.summary-row{display:block;width:100%;padding:8px 6px;border:0;border-bottom:1px solid var(--border);border-radius:0;background:transparent;text-align:left;overflow-wrap:anywhere}.summary-row small{display:block;color:var(--muted)}.sim-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.sim-grid input{max-width:100%;min-width:0;background:var(--panel);color:var(--fg);border:1px solid var(--border);padding:5px}.usage-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.usage-metric{padding:10px;border:1px solid var(--border);border-radius:5px;background:var(--surface)}.usage-metric small{display:block;color:var(--muted)}.usage-metric strong{font-size:16px}.error-card h3{color:var(--failed);margin-bottom:6px}.error-card p{margin:5px 0}.error-card pre{white-space:pre-wrap;overflow-wrap:anywhere}.sim-result strong{font-size:22px;color:var(--vscode-textLink-foreground,#83baf1)}.sim-result p{margin:5px 0}
  .flow-stage{display:flex;justify-content:space-between;align-items:center;margin:8px 0 0;color:var(--muted);font-size:11px;letter-spacing:.5px;text-transform:uppercase}.flow-stage span:last-child{letter-spacing:0;font-size:12px}.preview-active .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;border-bottom:1px solid var(--border)}.preview-active .tabs .tab{background:transparent;border:0;border-radius:0;min-height:34px}.preview-active .tabs .tab.active{color:var(--vscode-textLink-foreground,#83baf1);border-bottom:2px solid var(--active);background:var(--selected)}.preview-active .map-wrap{max-width:360px;margin:12px auto 4px;min-height:0}.preview-active .flow-map{gap:46px;padding:8px 2px 18px}.preview-active .rank{flex-wrap:nowrap;gap:12px}.preview-active .node{width:132px;min-width:0;max-width:48%;min-height:45px}.preview-active .rank:nth-child(2) .node{width:158px}.preview-active .node-title{font-size:12px}.preview-active .node-sub{font-size:10px}.preview-active .node[data-kind="agent"] .node-title{color:#bca5e6}.preview-active .node[data-kind="llm"] .node-title{color:#83baf1}.preview-active .node[data-kind="tool"] .node-title,.preview-active .node[data-kind="api"] .node-title{color:#deba7a}.preview-active .node.active{border-color:var(--active);box-shadow:0 0 0 2px var(--active)}.preview-active .current-interaction{background:var(--selected);border:0;padding:12px}.preview-active .current-interaction strong{font-size:13px;margin:6px 0}.preview-active .legend{justify-content:center}.preview-active .replay-controls{display:flex;align-items:center}.preview-active .replay-controls #step-counter{margin-left:auto}.preview-active .inspector:empty{display:none}
  @media(max-width:319px){.lesson-header{padding:12px 9px}.section-body{padding:9px}.section-head{padding:7px 9px}}
</style></head><body><div class="shell"><header class="lesson-header"><div class="eyebrow">${escape(headerLabel)}</div><h1>${escape(lesson.title)}</h1><div class="row between meta-row"><span class="row muted meta">${lesson.durationMinutes?`${ico('clock')}<span>${lesson.durationMinutes} min${lesson.difficulty?` · ${escape(lesson.difficulty)}`:''}</span>`:lesson.difficulty?`<span>${escape(lesson.difficulty)}</span>`:''}</span>${lesson.run?`<button type="button" data-action="runLesson"${canRun?'':' disabled'} class="secondary">${ico('play')} Run</button>`:''}</div></header><main class="scroll">
  ${!state.projectReady?`<div class="card"><strong>Start a local project</strong><p>Open an existing ${escape(course.version)} project or create a new one to run this lesson.</p><div class="actions">${button('createProject','Create project',!state.trusted)}${button('openProject','Open project',false,true)}</div></div>`:''}
  ${state.projectReady&&!state.trusted?'<div class="card">Trust this workspace to prepare an environment or run code.</div>':''}
  ${video?accordion('video','Video Tutorial','video',video,lesson.video?.durationSeconds?`${Math.floor(lesson.video.durationSeconds/60)}:${String(lesson.video.durationSeconds%60).padStart(2,'0')}`:''):''}
  ${lesson.content?accordion('guide','Guide','book',guide):''}
  ${lesson.execution?.enabled?accordion('flow','Execution Flow','flow','<div id="flow-root" class="flow-root"><label class="muted">Design preview <select id="preview-select" aria-label="Design preview scenario"><option value="">Actual lesson runs</option><option value="replay">Flow replay · synthetic</option><option value="completed">Flow completed · synthetic</option><option value="error">Tool error · synthetic</option><option value="multi">Multi-agent · synthetic</option><option value="capstone">Capstone usage · synthetic</option></select></label><div id="preview-banner" class="hint" hidden>Synthetic design preview. No lesson ran, no usage was billed, and no progress was recorded.</div><div class="run-header" id="run-header">Ready. Run the lesson to capture an execution trace.</div><div class="tabs"><button type="button" class="tab active" data-tab="flow">Flow</button><button type="button" class="tab" data-tab="summary">Summary</button><button type="button" class="tab" data-tab="usage" id="usage-tab" hidden>Usage</button></div><div class="tab-panel" id="tab-flow"><div class="map-wrap"><div id="flow-map" class="flow-map"></div><svg id="flow-svg" class="flow-svg"></svg></div><div class="legend" id="legend">Pending grey · Visited green · Active blue · Failed red</div><div class="current-interaction" id="current-interaction"></div><div class="replay-controls"><button type="button" id="prev-step">Prev</button><button type="button" id="next-step">Next</button><button type="button" id="restart-step">Restart</button><button type="button" id="follow-live">Follow live</button><span id="step-counter"></span></div><div class="inspector" id="inspector"></div><div class="error-card" id="error-card" hidden></div></div><div class="tab-panel" id="tab-summary" hidden><div class="summary-tabs"><button type="button" class="tab active" data-summary="grouped">Grouped</button><button type="button" class="tab" data-summary="chronological">Chronological</button></div><div id="summary-grouped" class="summary-view"></div><div id="summary-chronological" class="summary-view" hidden></div></div><div class="tab-panel" id="tab-usage" hidden><div id="usage-summary" class="inspector"></div><div id="usage-models"></div><div id="usage-cost" class="inspector"></div><div id="simulator" class="inspector" hidden></div></div></div>','Ready'):''}
  </main><footer class="footer"><span class="row">${state.provider&&!/^No /i.test(state.provider)?'<i class="dot"></i>':''}${escape(state.provider||'')}</span><span>Viveka Labs</span></footer></div><script nonce="${nonce}">const api=acquireVsCodeApi(),scroll=document.querySelector('.scroll'),saved=api.getState();if(saved?.lessonId===${JSON.stringify(lesson.id)})scroll.scrollTop=saved.scrollTop||0;scroll.addEventListener('scroll',()=>api.setState({lessonId:${JSON.stringify(lesson.id)},scrollTop:scroll.scrollTop}));document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const section=target.closest('button[data-section]');if(section){const open=section.getAttribute('aria-expanded')!=='true';section.setAttribute('aria-expanded',String(open));section.nextElementSibling.hidden=!open;if(!open){section.nextElementSibling.querySelector('video')?.pause();section.nextElementSibling.querySelector('iframe')?.remove()}api.postMessage({type:'section',section:section.dataset.section,open,lessonId:${JSON.stringify(lesson.id)}});return}const button=target.closest('button[data-action]');if(button&&!button.disabled){api.postMessage({type:'action',action:button.dataset.action,lessonId:${JSON.stringify(lesson.id)}});return}const embed=target.closest('button[data-embed]');if(embed){const src=embed.dataset.embed;if(src===${JSON.stringify(embedUri||"")}){const frame=document.createElement('iframe');frame.title='Video tutorial';frame.src=src;frame.allow='encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');embed.closest('[data-player]').append(frame)}return}const video=target.closest('button[data-video]');if(video){api.postMessage({type:'video',url:video.dataset.video,lessonId:${JSON.stringify(lesson.id)}});return}const link=target.closest('a[href]');if(link){event.preventDefault();api.postMessage({type:'link',url:link.getAttribute('href'),lessonId:${JSON.stringify(lesson.id)}})}});
const previews=${JSON.stringify(previewTraces).replace(/</g,'\\u003c')};
let traceState={run:null,runs:[],events:[],revision:0,cursor:-1,followLive:true,selectedInvocation:null,usageSummary:null};let actualState={...traceState};let previewKey='';
const lessonHeading=document.querySelector('.lesson-header h1'),lessonEyebrow=document.querySelector('.lesson-header .eyebrow'),lessonMeta=document.querySelector('.lesson-header .meta');const originalHeading=lessonHeading?.textContent,originalEyebrow=lessonEyebrow?.textContent,originalMeta=lessonMeta?.innerHTML;
function interactions(){return (traceState.events||[]).filter(e=>e.type==='interaction');}
 function projectedEvents(){const all=traceState.events||[];if(traceState.followLive)return all;let seen=-1;return all.filter(e=>{if(e.type==='interaction')seen++;return seen<=traceState.cursor;});}
function components(){const r=traceState.run;const comps=r&&r.topology&&r.topology.components?r.topology.components:[];const seen=new Set();const out=[];for(const c of comps){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='component.discovered'&&e.component&&!seen.has(e.component.id)){seen.add(e.component.id);out.push(e.component);}}return out;}
function channels(){const r=traceState.run;const chs=r&&r.topology&&r.topology.channels?r.topology.channels:[];const seen=new Set();const out=[];for(const c of chs){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='channel.discovered'&&e.channel&&!seen.has(e.channel.id)){seen.add(e.channel.id);out.push(e.channel);}}return out;}
function rankOf(kind){if(kind==='user')return 0;if(kind==='agent'||kind==='orchestrator')return 1;return 2;}
 function channelState(ch){const ints=interactions();const prefix=ints.slice(0,traceState.cursor+1).filter(i=>i.channelId===ch.id);if(prefix.length===0)return 'pending';const cur=ints[traceState.cursor];const finished=traceState.followLive&&['succeeded','failed','cancelled','timed_out','interrupted'].includes(traceState.run?.status);const active=!finished&&cur&&cur.channelId===ch.id;if(active)return cur.outcome==='error'?'failed':'active';if(prefix.some(i=>i.outcome==='error')){return prefix.some(i=>i.outcome==='ok')?'recovered':'failed';}return 'visited';}
function renderTrace(){
  const root=document.getElementById('flow-root'); if(!root) return;
  if(lessonHeading)lessonHeading.textContent=previewKey==='capstone'?'Retail Intelligence Capstone':previewKey==='multi'?'Multi-agent Retail Intelligence':originalHeading;
  if(lessonEyebrow)lessonEyebrow.textContent=previewKey==='capstone'?'CAPSTONE PROJECT':previewKey==='multi'?'MODULE 03 / LESSON 02':originalEyebrow;
  if(lessonMeta)lessonMeta.innerHTML=previewKey==='capstone'?'20 min · Intermediate':previewKey==='multi'?'35 min · Intermediate':originalMeta;
  root.classList.toggle('preview-active',!!previewKey);
  root.classList.toggle('preview-multi',previewKey==='multi');
  let stage=document.getElementById('flow-stage');if(!stage){stage=document.createElement('div');stage.id='flow-stage';stage.className='flow-stage';document.getElementById('tab-flow')?.prepend(stage);}
  const total=interactions().length;stage.innerHTML=previewKey?'<strong>'+ (traceState.followLive?'EXECUTION COMPLETE':'EXECUTION REPLAY') +'</strong><span>'+Math.max(0,traceState.cursor+1)+' / '+total+'</span>':'';
  const header=document.getElementById('run-header');
   const status=traceState.run?.status||'Ready';
  const usageTab=document.getElementById('usage-tab');if(usageTab)usageTab.hidden=!(usageEnabled||!!previewKey);
  const statusLabel=document.querySelector('[data-section="flow"] .muted');if(statusLabel)statusLabel.textContent=previewKey?(status==='succeeded'?'✓ Completed':status==='failed'?'⚠ Failed':status):status;
  if(header){header.classList.toggle('preview-run-header',!!previewKey);if(previewKey){header.innerHTML='<strong>Run #001</strong><small>'+(previewKey==='capstone'?'1.24 s · 8 steps':interactions().length+' interactions')+'</small>';}else{header.textContent=traceState.run? (status+' · '+interactions().length+' interactions'):'Ready. Run the lesson to capture an execution trace.';if(traceState.runs.length){const select=document.createElement('select');select.id='trace-run-select';select.setAttribute('aria-label','Select lesson run');for(const run of traceState.runs){const option=document.createElement('option');option.value=run.runId;option.textContent=new Date(run.startedAt).toLocaleString()+' · '+run.status;option.selected=run.runId===traceState.run?.runId;select.appendChild(option);}header.appendChild(select);}}}
  const map=document.getElementById('flow-map'); const svg=document.getElementById('flow-svg');
   if(map){map.innerHTML='';const groups=previewKey==='multi'?[['user'],['supervisor'],['sales','inventory'],['salesApi','shared','inventoryApi']].map(ids=>ids.map(id=>components().find(c=>c.id===id)).filter(Boolean)):[[],[],[]];if(previewKey!=='multi')for(const c of components()){groups[rankOf(c.kind)].push(c);}if(groups.every(g=>g.length===0)){const empty=document.createElement('div');empty.className='flow-empty';empty.textContent=traceState.run?'No instrumented interactions were captured for this run.':'Run this lesson to capture a new execution trace.';map.appendChild(empty);}for(const g of groups){if(g.length===0)continue;const row=document.createElement('div');row.className='rank';for(const c of g){const calls=projectedEvents().filter(e=>e.type==='invocation.started'&&e.targetId===c.id).length;const node=document.createElement('button');node.type='button';node.className='node';node.dataset.component=c.id;node.dataset.kind=c.kind;const current=interactions()[traceState.cursor];if(current&&(current.sourceId===c.id||current.targetId===c.id)&&!traceState.followLive)node.classList.add('active');node.setAttribute('aria-label',c.label+', '+calls+' calls');const subtitle=previewKey==='multi'&&c.kind==='orchestrator'?'Orchestrator':previewKey==='multi'&&c.kind==='agent'?'Worker agent':previewKey&&c.kind==='agent'?'Coordinates model & tools':c.kind==='user'?'Request / response':calls+' '+(calls===1?'call':'calls')+' started';node.innerHTML='<div class="node-title">'+escapeHtml(c.label)+'</div><div class="node-sub">'+subtitle+'</div>';row.appendChild(node);}map.appendChild(row);}}
  // draw svg after layout
  if(svg&&map){requestAnimationFrame(()=>drawEdges(map,svg));}
  const ci=document.getElementById('current-interaction');
  const ints=interactions();const cur=traceState.cursor>=0&&traceState.cursor<ints.length?ints[traceState.cursor]:null;
   if(ci){const labels=new Map(components().map(c=>[c.id,c.label]));ci.innerHTML=cur?'<small>CURRENT INTERACTION · #'+(traceState.cursor+1)+'</small><strong>'+escapeHtml(labels.get(cur.sourceId)||cur.sourceId)+' → '+escapeHtml(labels.get(cur.targetId)||cur.targetId)+'</strong><div>'+escapeHtml(cur.label)+'</div>':(traceState.run&&ints.length&&traceState.run.status==='succeeded'?'<strong>Execution complete</strong><small>All recorded interactions are available in Summary.</small>':'<small>Select an interaction to inspect.</small>');}
  const sc=document.getElementById('step-counter');
  if(sc){sc.textContent=(traceState.cursor+2>ints.length?ints.length:traceState.cursor+1)+' / '+ints.length;}
  let scrub=document.getElementById('replay-scrub');if(!scrub&&root){scrub=document.createElement('input');scrub.id='replay-scrub';scrub.type='range';scrub.setAttribute('aria-label','Replay position');document.querySelector('.replay-controls')?.insertBefore(scrub,document.getElementById('next-step'));}if(scrub){scrub.min='0';scrub.max=String(ints.length);scrub.value=String(Math.max(0,traceState.cursor+1));scrub.hidden=!previewKey;}
  const err=document.getElementById('error-card');
   if(err){const errors=(traceState.events||[]).filter(e=>e.error);const last=errors[errors.length-1];if(last){err.hidden=false;const issue=last.error;const hint=issue.httpStatus===401?'The endpoint rejected authentication. Check credentials and authorization.':issue.httpStatus===429?'The provider limited requests. Check its rate limit and retry later.':'Inspect the captured exception and source location.';err.innerHTML='<h3>Execution error · '+errors.length+' captured</h3><strong>'+escapeHtml(issue.type||issue.category||'Error')+(issue.httpStatus?' · HTTP '+issue.httpStatus:'')+'</strong><p>'+escapeHtml(issue.message)+'</p><small>WHAT TO CHECK</small><p>'+escapeHtml(hint)+'</p><details><summary>Captured details</summary><pre>'+escapeHtml(issue.stack||'No stack captured')+'</pre></details>';}else{err.hidden=true;err.textContent='';}}
  const insp=document.getElementById('inspector');
  if(insp){if(traceState.selectedInvocation){const c=components().find(x=>x.id===traceState.selectedInvocation);const attempts=projectedEvents().filter(e=>e.type==='invocation.started'&&e.targetId===traceState.selectedInvocation);insp.innerHTML='<strong>'+escapeHtml(c?.label||traceState.selectedInvocation)+'</strong><small> · '+attempts.length+' calls started</small>'+attempts.map((a,i)=>'<div class="summary-row">Call #'+(i+1)+' · '+escapeHtml(a.operation)+'<small>Attempt '+a.attemptNumber+' · from '+escapeHtml(a.sourceId)+'</small></div>').join('');}else insp.textContent='Select a component to inspect its calls.';}
}
function drawEdges(map,svg){
  const rect=map.getBoundingClientRect();
  svg.setAttribute('width',rect.width);svg.setAttribute('height',rect.height);
   svg.innerHTML='<defs>'+['active','visited','pending','failed'].map(st=>'<marker id="arrow-'+st+'" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="'+colorForState(st)+'"/></marker>').join('')+'</defs>';
  for(const ch of channels()){
    const sNode=map.querySelector('[data-component="'+ch.sourceId+'"]');const tNode=map.querySelector('[data-component="'+ch.targetId+'"]');
    if(!sNode||!tNode)continue;
    const sr=sNode.getBoundingClientRect();const tr=tNode.getBoundingClientRect();
    const vertical=Math.abs((sr.top+sr.height/2)-(tr.top+tr.height/2))>=Math.abs((sr.left+sr.width/2)-(tr.left+tr.width/2));
    const offset=ch.kind==='return'?-14:14;
    const down=sr.top<tr.top;
    const right=sr.left<tr.left;
    const x1=vertical?sr.left-rect.left+sr.width/2+offset:(right?sr.right:sr.left)-rect.left;
    const y1=vertical?(down?sr.bottom:sr.top)-rect.top:sr.top-rect.top+sr.height/2+offset;
    const x2=vertical?tr.left-rect.left+tr.width/2+offset:(right?tr.left:tr.right)-rect.left;
    const y2=vertical?(down?tr.top:tr.bottom)-rect.top:tr.top-rect.top+tr.height/2+offset;
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    const middle=(y1+y2)/2;
    path.setAttribute('d',vertical?'M '+x1+' '+y1+' V '+middle+' H '+x2+' V '+y2:'M '+x1+' '+y1+' H '+((x1+x2)/2)+' V '+y2+' H '+x2);
    path.setAttribute('fill','none');
    path.setAttribute('stroke', colorForState(channelState(ch)));
    path.setAttribute('stroke-width','2');
    if(ch.kind==='return')path.setAttribute('stroke-dasharray','6 4');
    path.setAttribute('marker-end','url(#arrow-'+(channelState(ch)==='recovered'?'visited':channelState(ch))+')');
    svg.appendChild(path);
  }
}
function colorForState(st){if(st==='active')return '#60a5fa';if(st==='visited'||st==='recovered')return '#55b58b';if(st==='failed')return '#ef6868';return '#555555';}
function escapeHtml(v){return String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
window.addEventListener('message',event=>{
  const msg=event.data;if(!msg||typeof msg!=='object')return;
  if(msg.lessonId!==${JSON.stringify(lesson.id)})return;
  if(msg.type==='snapshot'){actualState={...actualState,run:msg.run||null,runs:msg.runs||[],events:msg.events||[],revision:msg.revision||0,usageSummary:msg.usageSummary||null};if(previewKey)return;traceState={...traceState,...actualState};if(traceState.followLive){const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;}renderTrace();}
  if(msg.type==='trace.batch'){if(msg.baseRevision!==undefined&&msg.baseRevision!==actualState.revision){api.postMessage({type:'resync',lastRevision:actualState.revision,lessonId:msg.lessonId});return;}actualState={...actualState,events:actualState.events.concat(msg.events||[]),revision:msg.revision||actualState.revision,usageSummary:msg.usageSummary||actualState.usageSummary};if(previewKey)return;traceState={...traceState,...actualState};if(traceState.followLive){const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;}renderTrace();}
});
// controls
document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  const node=t.closest('button[data-component]');if(node){traceState.selectedInvocation=node.dataset.component;renderTrace();return;}
  const tab=t.closest('button[data-tab]');if(tab){document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.remove('active'));tab.classList.add('active');document.querySelectorAll('.tab-panel').forEach(p=>p.hidden=true);const panel=document.getElementById('tab-'+tab.dataset.tab);if(panel)panel.hidden=false;return;}
  if(t.id==='prev-step'){traceState.followLive=false;traceState.cursor=Math.max(-1,traceState.cursor-1);renderTrace();return;}
  if(t.id==='next-step'){traceState.followLive=false;const ints=interactions();traceState.cursor=Math.min(ints.length-1,traceState.cursor+1);renderTrace();return;}
  if(t.id==='restart-step'){traceState.followLive=false;traceState.cursor=-1;renderTrace();return;}
  if(t.id==='follow-live'){traceState.followLive=true;const ints=interactions();traceState.cursor=ints.length?ints.length-1:-1;renderTrace();return;}
},true);
document.addEventListener('change',e=>{const t=e.target;if(!(t instanceof HTMLSelectElement))return;if(t.id==='preview-select'){previewKey=t.value;document.getElementById('preview-banner').hidden=!previewKey;if(previewKey){const p=previews[previewKey];const count=p.events.filter(x=>x.type==='interaction').length;const replayStep=previewKey==='replay'?5:previewKey==='multi'?12:count-1;traceState={run:p.run,runs:[p.run],events:p.events,revision:0,cursor:replayStep,followLive:previewKey!=='replay'&&previewKey!=='multi',selectedInvocation:null,usageSummary:p.usageSummary};}else traceState={...actualState,followLive:true,selectedInvocation:null,cursor:actualState.events.filter(x=>x.type==='interaction').length-1};renderTrace();return;}if(t.id==='trace-run-select'&&!previewKey)api.postMessage({type:'selectRun',lessonId:${JSON.stringify(lesson.id)},runId:t.value});});
document.addEventListener('input',e=>{const t=e.target;if(t instanceof HTMLInputElement&&t.id==='replay-scrub'){traceState.followLive=false;traceState.cursor=Number(t.value)-1;renderTrace();}});
api.postMessage({type:'ready',lessonId:${JSON.stringify(lesson.id)}});
const simulatorEnabled = ${lesson.execution?.simulatorEnabled?'true':'false'};
const usageEnabled = ${lesson.execution?.usageEnabled?'true':'false'};
const usageTab=document.getElementById('usage-tab');if(usageTab)usageTab.hidden=!usageEnabled;
const openPreviewBranches=new Set(['sales']);
function renderMultiGrouped(ints){
  const jump=(number,label)=>'<button type="button" data-step="'+(number-1)+'">'+escapeHtml(label)+' Step '+number+'</button>';
  const call=(title,kind,requestStep,returnStep)=>{const request=ints[requestStep-1];return '<div class="summary-call '+kind+'"><strong>'+escapeHtml(title)+'</strong><p>'+escapeHtml(request?.label||'Not captured')+'</p><div class="summary-jumps">'+jump(requestStep,'↗')+jump(returnStep,'↩')+'</div></div>';};
  const branch=(id,name,delegateStep,returnStep,calls)=>'<div class="summary-branch"><button type="button" class="summary-branch-head" data-branch="'+id+'" aria-expanded="'+openPreviewBranches.has(id)+'"><span>'+ (openPreviewBranches.has(id)?'⌄':'›') +'</span><span class="grow"><strong>'+escapeHtml(name)+'</strong><small>3 child calls · 8 interactions</small></span><span class="summary-finished">✓</span></button>'+(openPreviewBranches.has(id)?'<div class="summary-branch-content"><p>'+String(delegateStep).padStart(2,'0')+' · Delegated by Supervisor</p>'+calls.map(x=>call(...x)).join('')+'<p>'+returnStep+' · Return report</p></div>':'')+'</div>';
  return '<div class="summary-meta"><span>'+ints.length+' interactions</span><span>Observed order</span></div><div class="summary-tree"><h3>User request</h3><p>01 · '+escapeHtml(ints[0]?.label||'Not captured')+'</p><h3 style="color:#bca5e6">Supervisor Agent</h3><div class="summary-parallel"><div class="summary-parallel-title">PARALLEL EXECUTION</div>'+
    branch('sales','Sales Agent',2,15,[['LLM · Call #1','model',4,6],['Sales API · Call #1','tool',7,10],['LLM · Call #3','model',11,14]])+
    branch('inventory','Inventory Agent',3,17,[['LLM · Call #2','model',5,8],['Inventory API · Call #1','tool',9,12],['LLM · Call #4','model',13,16]])+
    '<div class="summary-finished">✓ Both branches completed</div></div><h3>Final response</h3><p>18 · '+escapeHtml(ints[17]?.label||'Not captured')+'</p></div>';
}
function renderSimpleGrouped(ints){
  const jump=(number,label)=>'<button type="button" data-step="'+(number-1)+'">'+escapeHtml(label)+' Step '+number+'</button>';
  const call=(title,kind,requestStep,returnStep)=>{const request=ints[requestStep-1],returned=ints[returnStep-1];if(!request)return '';const hasReturn=returned&&returned.kind==='return'&&returned.sourceId===request.targetId&&returned.targetId===request.sourceId;return '<div class="summary-call '+kind+'"><strong>'+escapeHtml(title)+'</strong><p>'+escapeHtml(request.label)+'</p><div class="summary-jumps">'+jump(requestStep,'↗')+(hasReturn?jump(returnStep,'↩'):'<span class="muted-small">Return not observed</span>')+'</div></div>';};
  const complete=ints.length>=8;
  return '<div class="summary-meta"><span>'+ints.length+' interactions</span><span>Observed order</span></div><div class="summary-tree"><h3>User request</h3><p>01 · '+escapeHtml(ints[0]?.label||'Not captured')+'</p><h3 style="color:#bca5e6">Agent Orchestrator</h3><div class="summary-parallel"><div class="summary-parallel-title">MODEL &amp; TOOL CALLS</div>'+
    call('LLM · Call #1','model',2,3)+call('Sales API · Call #1','tool',4,5)+call('LLM · Call #2','model',6,7)+
    (complete?'<div class="summary-finished">✓ All observed calls completed</div>':'<div class="muted-small">Partial run · later calls or returns may be absent</div>')+'</div>'+
    (complete?'<h3>Final response</h3><p>08 · '+escapeHtml(ints[7].label)+'</p>':'')+'</div>';
}
function renderSummary(){
  const grouped=document.getElementById('summary-grouped');
  const chrono=document.getElementById('summary-chronological');
  if(!grouped||!chrono) return;
  const ints=interactions();
  let html='';
  const pageSize=100;
  const rows=ints.slice(0,Math.min(ints.length,pageSize));
   const labels=new Map(components().map(c=>[c.id,c.label]));
   const kinds=new Map(components().map(c=>[c.id,c.kind]));
   const rowHtml=(it,idx)=>'<button type="button" class="summary-row" data-step="'+idx+'"><span class="muted-small">#'+(idx+1)+' · '+escapeHtml(it.kind||'interaction')+(it.outcome==='error'?' · failed':'')+'</span> '+escapeHtml(labels.get(it.sourceId)||it.sourceId)+' → '+escapeHtml(labels.get(it.targetId)||it.targetId)+'<small>'+escapeHtml(it.label)+'</small></button>';
   const chronoRow=(it,idx)=>{const sourceKind=kinds.get(it.sourceId)||'other',targetKind=kinds.get(it.targetId)||'other';const request=it.kind==='request'?it:[...ints.slice(0,idx)].reverse().find(x=>x.kind==='request'&&x.sourceId===it.targetId&&x.targetId===it.sourceId);const target=request?.targetId;const ordinal=target?ints.slice(0,idx+1).filter(x=>x.kind==='request'&&x.targetId===target&&(!request||x.timestampMs<=request.timestampMs)).length:0;const callType=target&&['llm','model'].includes(kinds.get(target))?'LLM':target&&['api','tool'].includes(kinds.get(target))?'API':'';return '<button type="button" class="chrono-event" data-step="'+idx+'"><span class="chrono-number">'+String(idx+1).padStart(2,'0')+'</span><span class="chrono-body"><span class="chrono-actors"><span class="chrono-actor '+escapeHtml(sourceKind)+'">'+escapeHtml(labels.get(it.sourceId)||it.sourceId)+'</span><span class="chrono-arrow '+(it.kind==='return'?'return':'')+'">'+(it.kind==='return'?'⇢':'→')+'</span><span class="chrono-actor '+escapeHtml(targetKind)+'">'+escapeHtml(labels.get(it.targetId)||it.targetId)+'</span></span><span class="chrono-action">'+escapeHtml(it.label)+(callType&&ordinal?' · '+callType+' #'+ordinal:'')+'</span></span></button>';};
   rows.forEach((it,idx)=>{ html+=chronoRow(it,idx); });
  if(ints.length>pageSize) html+='<div class="muted-small">Showing '+pageSize+' of '+ints.length+' interactions</div>'
  chrono.innerHTML=(previewKey?'<div class="summary-meta"><span>'+ints.length+' interactions</span><span>Observed order</span></div>':'')+(html||'<div class="muted-small">No interactions yet.</div>')
  const groups=new Map();
  for(const it of ints){ const key=it.parentInvocationId||it.sourceId; if(!groups.has(key)) groups.set(key,[]); groups.get(key).push(it); }
  let ghtml='';
   for(const [key,items] of groups){ ghtml+='<div class="summary-group"><div class="summary-title">'+escapeHtml(labels.get(key)||key)+'</div>'; for(const it of items){ ghtml+=rowHtml(it,ints.indexOf(it)); } ghtml+='</div>'; }
  grouped.innerHTML=previewKey==='multi'?renderMultiGrouped(ints):previewKey?renderSimpleGrouped(ints):ghtml||'<div class="muted-small">No interactions yet.</div>'
   document.querySelectorAll('[data-step]').forEach(row=>{ row.addEventListener('click',()=>{const step=Number(row.getAttribute('data-step'));if(!isNaN(step)){traceState.followLive=false;traceState.cursor=step;const flow=document.querySelector('button[data-tab="flow"]');flow?.click();renderTrace();}}); });
}
function renderUsage(){
  document.getElementById('tab-usage')?.classList.toggle('preview-usage',previewKey==='capstone');
  const summaryEl=document.getElementById('usage-summary');
  const modelsEl=document.getElementById('usage-models');
  const costEl=document.getElementById('usage-cost');
  const u=traceState.usageSummary;
  if(!u){ if(summaryEl) summaryEl.textContent='No usage yet.'; return; }
  if(previewKey==='capstone'){
    if(summaryEl)summaryEl.innerHTML='<div class="eyebrow">RUN-LEVEL RESOURCE USAGE</div><div class="usage-metrics">'+[['Total tokens','2,500',''],['Estimated LLM cost','$0.00900','USD · synthetic rates'],['LLM invocations','2','2 attempts'],['Reasoning tokens','300','Included in output']].map(([label,value,detail])=>'<div class="usage-metric"><small>'+label+'</small><strong>'+value+'</strong><small>'+detail+'</small></div>').join('')+'</div><small class="usage-footnote">Usage coverage: 2 / 2 attempts reported · illustrative fixture</small>';
    if(modelsEl)modelsEl.innerHTML='<div class="rule"></div><h3 class="usage-heading">Model invocations</h3>'+[['1','Tool selection','1,000','$0.00396'],['2','Response generation','1,500','$0.00504']].map(([n,title,tokens,cost])=>'<button type="button" class="usage-call" data-usage-call="'+n+'"><span class="grow"><strong>LLM · Call #'+n+'</strong><small>'+title+'</small></span><span class="usage-values"><b>'+tokens+'</b><small>'+cost+'</small></span><span aria-hidden="true">›</span></button>').join('');
    if(costEl)costEl.innerHTML='<small class="usage-footnote">Reference rates: synthetic test fixture, not actual model pricing or invoice.</small>';
    return;
  }
   if(summaryEl) summaryEl.innerHTML='<div class="eyebrow">RUN-LEVEL RESOURCE USAGE</div><div class="usage-metrics">'+[['Total tokens',u.totalTokens],['Input tokens',u.inputTokens],['Output tokens',u.outputTokens],['Reasoning (subset)',u.reasoningTokens]].map(([label,value])=>'<div class="usage-metric"><small>'+label+'</small><strong>'+Number(value).toLocaleString()+'</strong></div>').join('')+'</div><small>Usage coverage: '+escapeHtml(u.coverage)+' · Cached read: '+Number(u.cachedReadTokens).toLocaleString()+'</small>';
  if(modelsEl){ let html=''; for(const key of Object.keys(u.byModel||{})){ const m=u.byModel[key]; html+='<div class="summary-row"><strong>'+escapeHtml(m.model)+'</strong> ('+escapeHtml(m.provider)+') - '+m.attempts+' attempts, '+m.inputTokens+' in / '+m.outputTokens+' out, '+m.totalTokens+' total, cost: '+(m.costUsd===null?'unavailable':'$'+m.costUsd.toFixed(6))+'</div>'; } modelsEl.innerHTML=html||'<div class="muted-small">No model usage.</div>'; }
  if(costEl) costEl.textContent='Estimated cost uses the bundled pricing registry. Missing rates show unavailable.';
}
function renderSimulator(){
  const el=document.getElementById('simulator'); if(!el) return;
  if(!simulatorEnabled&&previewKey!=='capstone'){ el.hidden=true; return; }
  el.hidden=false;
  const mode=previewKey==='capstone'?'preview':'actual';
  if(el.dataset.initialized&&el.dataset.mode===mode) return;
  el.dataset.initialized='1';
  el.dataset.mode=mode;
  el.innerHTML = previewKey==='capstone'?'<div class="sim-title"><h3>▦ &nbsp; Enterprise Simulator</h3><small>Capstone only</small></div><div class="sim-hint">Custom workload · editable assumptions, not measured usage or industry benchmarks.</div><div class="sim-switch"><button type="button" class="active" data-sim-mode="baseline">Baseline</button><button type="button" data-sim-mode="optimized">Optimized</button></div><div class="sim-grid">'
    + '<label>Daily active users <input type="number" id="sim-users" value="1000" min="0"></label>'
    + '<label>Requests / user / day <input type="number" id="sim-req" value="5" min="0" step="0.1"></label>'
    + '<label>Days per month <input type="number" id="sim-days" value="30" min="1" max="31"></label>'
    + '<label>LLM calls / request <input type="number" id="sim-calls" value="6" min="0" step="0.1"></label>'
    + '<label>Avg input tokens / call <input type="number" id="sim-in" value="4000" min="0"></label>'
    + '<label>Avg output tokens / call <input type="number" id="sim-out" value="1000" min="0"></label>'
    + '<input type="hidden" id="sim-extra" value="0"><input type="hidden" id="sim-ratein" value="2"><input type="hidden" id="sim-rateout" value="10"></div>'
    + '<small class="usage-footnote">Synthetic reference: $2/M input · $10/M output · no caching or retries</small><div id="sim-result" class="sim-result current"></div><small class="usage-footnote">Excludes infrastructure, external APIs and taxes. Production rates must be verified.</small>'
    :'<h3>Enterprise Simulator <small class="muted">· Capstone only</small></h3><p class="muted">Production assumptions are editable estimates. Projected cost is separate from observed lab usage.</p>'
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
     + '<div id="sim-result" class="sim-result current"></div>'
    + '<textarea id="sim-report" rows="8" style="width:100%" readonly></textarea>';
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
     if(res) res.innerHTML=previewKey==='capstone'?'<small>ESTIMATED MONTHLY LLM COST</small><strong>$'+llmMonthly.toLocaleString(undefined,{maximumFractionDigits:2})+'</strong><p><span>Monthly requests</span><b>'+monthlyRequests.toLocaleString()+'</b></p><p><span>Monthly model calls</span><b>'+monthlyAttempts.toLocaleString()+'</b></p><p><span>Cost / request</span><b>$'+llmPerRequest.toFixed(3)+'</b></p>':'<small>ESTIMATED MONTHLY LLM COST</small><strong>$'+llmMonthly.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+'</strong><p>Monthly requests: '+monthlyRequests.toLocaleString()+'</p><p>Monthly model attempts: '+monthlyAttempts.toLocaleString()+'</p><p>Daily: $'+llmDaily.toFixed(2)+' · Annual: $'+llmAnnual.toFixed(2)+'</p><p>Cost per request: $'+llmPerRequest.toFixed(6)+'</p><small>Uses entered rates; excludes infrastructure, external APIs and taxes.</small>';
    const report=document.getElementById('sim-report');
    if(report) report.value='Viveka capstone simulator (synthetic scenario) Monthly requests: '+monthlyRequests+'; Attempts: '+monthlyAttempts+'; Cost/attempt: $'+costPerAttempt.toFixed(6)+'; Monthly: $'+llmMonthly.toFixed(2)+'; Daily: $'+llmDaily.toFixed(2)+'; Annual: $'+llmAnnual.toFixed(2)+'; Cost/request: $'+llmPerRequest.toFixed(6)+'; Rates are user-entered assumptions, not live quotes.';
  };
  document.getElementById('sim-calc')?.addEventListener('click',calc);
  if(previewKey==='capstone'){
    el.querySelectorAll('input[type="number"]').forEach(input=>input.addEventListener('input',calc));
    el.querySelectorAll('button[data-sim-mode]').forEach(button=>button.addEventListener('click',()=>{el.querySelectorAll('button[data-sim-mode]').forEach(x=>x.classList.remove('active'));button.classList.add('active');document.getElementById('sim-calls').value=button.dataset.simMode==='optimized'?'5':'6';document.getElementById('sim-in').value=button.dataset.simMode==='optimized'?'2500':'4000';calc();}));
  }
  calc();
}
const _renderTrace2=renderTrace;
renderTrace=function(){_renderTrace2();renderSummary();renderUsage();renderSimulator();};
// summary tab toggle
document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  const usageCall=t.closest('button[data-usage-call]');if(usageCall){const next=usageCall.nextElementSibling;if(next?.classList.contains('usage-call-detail')){next.remove();return;}document.querySelectorAll('.usage-call-detail').forEach(x=>x.remove());const detail=document.createElement('div');detail.className='usage-call-detail inspector';detail.textContent=usageCall.dataset.usageCall==='1'?'Synthetic call #1 · 1,000 tokens · estimated $0.00396':'Synthetic call #2 · 1,500 tokens · estimated $0.00504';usageCall.after(detail);return;}
  const branch=t.closest('button[data-branch]');if(branch){if(openPreviewBranches.has(branch.dataset.branch))openPreviewBranches.delete(branch.dataset.branch);else openPreviewBranches.add(branch.dataset.branch);renderSummary();return;}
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
