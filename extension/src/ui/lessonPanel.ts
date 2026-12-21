import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import MarkdownIt from 'markdown-it';
import { Course, Lesson, checkedFile, youtubeVideoId, capstoneSimulatorEnabled } from '../content/catalogue';
import { LessonProgress, CourseProgress, lessonProgress, canComplete } from '../progress/progress';
import { previewTraces } from './previewTraces';
import { visibleInteractions, replaySteps, eventsAtCursor, flowChannelState, flowNodeStats, flowCallInfo, summaryModel, chronologicalRows } from '../trace/projection';
import { computeScenario, compareScenarios, observedScenarioRows, defaultScenario, validateScenario, simulatorFiniteNonNegative, simulatorPricingLookup, simulatorCostPerAttempt } from '../cost/simulator';

export const lessonActions = new Set(['createProject','openProject','selectPython','prepareEnvironment','diagnostics','selectProvider','selectModel','testProvider','configureEmbeddingProvider','openSource','runLesson','stopRun','runChecks','assessLesson','markComplete','revealHint','viewReference','openArtifacts','resetLesson','previousLesson','nextLesson','retryGuide']);
const renderer = new MarkdownIt({ html: false, linkify: false, typographer: false });
renderer.validateLink = url => { try { const value = new URL(url); return value.protocol === 'https:' && ['youtube.com','www.youtube.com','youtu.be'].includes(value.hostname); } catch { return false; } };
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const button = (action: string, label: string, disabled = false, secondary = false): string => `<button type="button" data-action="${action}"${disabled?' disabled':''}${secondary?' class="secondary"':''}>${escape(label)}</button>`;
export interface LessonViewState { projectReady: boolean; trusted: boolean; provider: string; progress?: CourseProgress; revealedHints: number; contentError?: string }
export function renderLessonHtml(course: Course, lesson: Lesson, body: string, state: LessonViewState, nonce: string, expanded: ReadonlySet<string> = new Set(['guide']), localVideoUri?: string, cspSource = ''): string {
  const paths: Record<string,string> = { book:'M3 3h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H3z M21 3h-5a3 3 0 0 0-3 3v14a3 3 0 0 1 3-3h5z', play:'M8 5l12 7-12 7z', video:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M10 8l6 4-6 4z', flow:'M5 3h5v5H5z M14 16h5v5h-5z M14 3h5v5h-5z M10 5.5h4 M7.5 8v10.5H14', down:'M6 9l6 6 6-6', right:'M9 6l6 6-6 6', left:'M15 6l-6 6 6 6', check:'M4 12l5 5L20 6', stop:'M6 6h12v12H6z', alert:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v7 M12 17h.01', clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2', bulb:'M9 18h6 M10 22h4 M8 15a7 7 0 1 1 8 0l-1 2H9z', reset:'M3 11a9 9 0 1 1 3 7 M3 4v7h7', close:'M6 6l12 12 M18 6L6 18', code:'M8 6l-6 6 6 6 M16 6l6 6-6 6' };
  const ico = (name: string): string => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] ?? paths.flow}"/></svg>`;
  const eyebrow = (text: string): string => `<div class="eyebrow">${escape(text)}</div>`;
  const headerLabel = lesson.kind === 'capstone' ? 'CAPSTONE PROJECT' : [lesson.moduleLabel, lesson.lessonLabel].filter(Boolean).join(' / ') || `LESSON ${String(course.lessons.findIndex(l => l.id === lesson.id) + 1).padStart(2, '0')}`;
  const current: LessonProgress | undefined = state.progress && lessonProgress(state.progress, lesson);
  const canRun = state.projectReady && state.trusted && !!lesson.run;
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
.usage-attempt{border:1px solid var(--border);border-radius:4px;margin:6px 0;padding:6px 8px;background:var(--surface);font-size:11px;min-width:0}.usage-attempt summary{cursor:pointer;overflow-wrap:anywhere;min-height:24px}.usage-detail{display:flex;flex-direction:column;gap:3px;margin-top:6px;overflow-wrap:anywhere}.usage-detail a{color:var(--vscode-textLink-foreground);overflow-wrap:anywhere}.usage-issues{margin:4px 0 0;padding-left:18px;color:var(--failed);font-size:11px;overflow-wrap:anywhere}.usage-metric strong{overflow-wrap:anywhere;font-size:14px}.sim-block{border:1px solid var(--border);border-radius:5px;padding:8px;margin:8px 0;background:var(--surface);min-width:0}.sim-block h4,.sim-row-head{font-size:12px;margin:0 0 6px;color:var(--heading)}.sim-observed-list{margin:4px 0 0;padding-left:16px;font-size:11px;overflow-wrap:anywhere}.sim-mode,.sim-switch,.sim-export{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}.sim-mode button.active,.sim-switch button.active{background:var(--selected);border-color:var(--active)}.sim-row{border:1px solid var(--border);border-radius:5px;padding:8px;margin:8px 0;background:var(--surface);min-width:0;display:flex;flex-direction:column;gap:6px}.sim-row label,.sim-notes{display:flex;flex-direction:column;gap:3px;font-size:11px;min-width:0}.sim-row input,.sim-row select,.sim-notes textarea,.sim-hint input,.sim-block input{max-width:100%;min-width:0;background:var(--panel);color:var(--fg);border:1px solid var(--border);padding:5px;border-radius:3px;font:inherit}.sim-notes textarea{width:100%;resize:vertical}.sim-errors{color:var(--failed);font-size:11px;overflow-wrap:anywhere}.sim-errors ul{margin:4px 0;padding-left:18px}.sim-row-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.sim-result-rows{border-top:1px solid var(--border);margin-top:6px;padding-top:6px}.sim-export .muted-small{flex:1 1 100%;overflow-wrap:anywhere}.sim-result p{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.sim-result p span,.sim-result p b{overflow-wrap:anywhere}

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
  .header-actions{gap:4px;flex:none}
  .header-actions .icon-btn{min-height:28px;padding:5px 8px;display:inline-flex;align-items:center;justify-content:center}
  .footer{flex:none;min-height:29px;padding:5px 12px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--muted)}
  .dot{width:6px;height:6px;border-radius:100%;background:var(--visited);display:inline-block;margin-right:5px;flex:none}
  #preview-select{display:block;max-width:100%;margin-top:4px;padding:5px;background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:3px}#preview-banner{font-size:11px}#preview-banner[hidden]{display:none}
  .preview-run-header{display:flex;justify-content:space-between;align-items:center;gap:8px}.preview-run-header strong{font-weight:500;padding:5px 8px;border:1px solid var(--border);border-radius:3px}.preview-run-header small{color:var(--muted)}
  .preview-active.preview-multi .map-wrap{max-width:420px}.preview-active.preview-multi .flow-map{gap:44px;padding-bottom:20px}.preview-active.preview-multi .rank:nth-child(1) .node{width:118px}.preview-active.preview-multi .rank:nth-child(2) .node{width:154px}.preview-active.preview-multi .rank:nth-child(3) .node{width:calc((100% - 18px)/2);max-width:none;min-height:54px}.preview-active.preview-multi .rank:nth-child(4){gap:9px}.preview-active.preview-multi .rank:nth-child(4) .node{width:calc((100% - 18px)/3);max-width:none;min-height:55px}.preview-active.preview-multi .node-sub{line-height:1.25}.preview-active.preview-multi .node[data-kind="orchestrator"] .node-title{color:#bca5e6}
  .preview-active .summary-tabs{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:5px;gap:0;padding:2px}.preview-active .summary-tabs .tab{border:0;background:transparent}.preview-active .summary-tabs .tab.active{background:var(--selected);color:var(--heading)}.summary-meta{display:flex;justify-content:space-between;color:var(--muted);font-size:11px;margin:10px 0 16px}.summary-tree h3{font-size:13px;margin:14px 0 8px}.summary-tree p{color:var(--muted);font-size:12px}.summary-parallel{border:1px solid var(--border);border-radius:5px;padding:10px;background:var(--surface)}.summary-parallel-title{color:var(--muted);font-size:11px;letter-spacing:.5px;font-weight:600;margin-bottom:8px}.summary-branch{border:1px solid var(--border);border-radius:5px;margin:8px 0;padding:8px}.summary-branch-head{width:100%;display:flex;align-items:center;gap:8px;text-align:left;border:0;background:transparent;color:var(--heading);padding:3px}.summary-branch-head strong{display:block;color:#bca5e6}.summary-branch-head small{display:block;color:var(--muted)}.summary-branch-head .grow{flex:1}.summary-branch-content{border-left:1px solid var(--border);margin:8px 0 0 7px;padding-left:9px}.summary-call{border:1px solid var(--border);border-radius:5px;padding:8px;margin:8px 0;background:var(--panel)}.summary-call strong{color:#83baf1}.summary-call.tool strong{color:#deba7a}.summary-call p{margin:6px 0}.summary-jumps{display:grid;grid-template-columns:1fr 1fr;gap:8px}.summary-jumps button{min-height:28px}.summary-finished{color:var(--visited);font-size:11px;margin:8px 0}
  .chrono-event{display:grid;grid-template-columns:22px minmax(0,1fr);column-gap:7px;width:100%;border:0;border-bottom:1px solid var(--border);border-radius:0;background:transparent;color:var(--fg);padding:12px 0;text-align:left}.chrono-event:hover{background:var(--surface)}.chrono-number{color:var(--muted);font-size:11px;padding-top:8px}.chrono-body{min-width:0}.chrono-actors{display:grid;grid-template-columns:minmax(0,1fr) 18px minmax(0,1fr);align-items:center;gap:5px}.chrono-actor{display:block;min-width:0;padding:5px 3px;background:var(--surface);border-radius:3px;text-align:center;font-size:11px;font-weight:600;overflow-wrap:anywhere}.chrono-actor.agent,.chrono-actor.orchestrator{color:#bca5e6}.chrono-actor.llm,.chrono-actor.model{color:#83baf1}.chrono-actor.tool,.chrono-actor.api{color:#deba7a}.chrono-arrow{text-align:center;color:var(--active);font-size:16px}.chrono-arrow.return{color:var(--visited)}.chrono-action{display:block;margin-top:5px;color:var(--muted);font-size:11px;overflow-wrap:anywhere}.chrono-meta{display:block;color:var(--muted);font-size:10px;margin-top:2px}
  .summary-status{font-size:11px;color:var(--muted);flex:none}.summary-status.succeeded{color:var(--visited)}.summary-status.failed,.summary-status.timed_out{color:var(--failed)}.summary-status.running{color:var(--active)}
  .summary-partial{margin:0 0 8px;font-size:11px}
  .summary-call-node{border:1px solid var(--border);border-radius:5px;margin:6px 0;padding:6px;background:var(--panel);min-width:0}
  .summary-depth-1,.summary-depth-2{margin-left:8px}
  .summary-branch-head{display:flex;gap:6px;align-items:flex-start;width:100%;min-width:0;border:0;background:transparent;color:var(--heading);text-align:left;padding:3px;min-height:26px}
  .summary-branch-head strong{display:block;color:var(--heading);overflow-wrap:anywhere}
  .summary-branch-head small{display:block;color:var(--muted);font-size:10px;overflow-wrap:anywhere}
  .summary-branch-head .grow{flex:1;min-width:0}
  .summary-branch-head:focus-visible,.summary-jump:focus-visible,.chrono-more:focus-visible,.summary-filters select:focus-visible,.summary-filters input:focus-visible{outline:2px solid var(--focus);outline-offset:1px}
  .summary-badges{display:flex;flex-wrap:wrap;gap:4px}
  .summary-badge-failed{color:var(--failed)}.summary-badge-parallel{color:#bca5e6}
  .summary-attempt{border-top:1px solid var(--border);margin-top:5px;padding-top:5px;display:flex;flex-direction:column;gap:3px;min-width:0}
  .summary-attempt-error{color:var(--failed);font-size:11px;overflow-wrap:anywhere}
  .summary-attempt button{min-height:26px;font-size:11px;padding:3px 6px}
  .summary-jump{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--border);background:transparent;color:var(--fg);padding:7px 2px;min-height:28px;overflow-wrap:anywhere}
  .summary-jump small{display:block;color:var(--muted);font-size:11px}
  .summary-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
  .summary-filters select{max-width:100%;background:var(--surface);color:var(--fg);border:1px solid var(--border);border-radius:3px;padding:3px;font-size:11px}
  .summary-check{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--muted)}
  .chrono-row{border-bottom:1px solid var(--border);padding:4px 0;min-width:0}
  .chrono-row .chrono-event{border-bottom:0;padding:6px 0}
  .chrono-more{font-size:10px;min-height:22px;padding:2px 6px;margin:0 0 4px}
  .chrono-detail{display:flex;flex-direction:column;gap:2px;margin:0 0 6px;padding:6px;font-size:11px}
  .chrono-diag .summary-row{border-left:2px solid var(--failed)}
  #chrono-load-more{margin:10px 0;width:100%}
  .preview-usage .inspector{border:0;background:transparent;padding:0}.preview-usage .eyebrow{font-size:11px;margin:8px 0 10px}.preview-usage .usage-metrics{gap:8px}.preview-usage .usage-metric{min-height:75px}.preview-usage .usage-metric strong{display:block;font-size:17px;color:var(--heading);margin-top:5px}.preview-usage .usage-metric small{font-size:11px}.preview-usage .usage-footnote{display:block;color:var(--muted);font-size:11px;margin:9px 0 16px}.preview-usage .usage-heading{font-size:14px;margin:16px 0 10px}.preview-usage .usage-call{display:flex;align-items:center;gap:8px;width:100%;min-height:56px;padding:10px;margin:8px 0;background:var(--surface);border:1px solid var(--border);border-radius:5px;text-align:left}.preview-usage .usage-call .grow{flex:1}.preview-usage .usage-call strong{display:block;color:#83baf1}.preview-usage .usage-call small{display:block;color:var(--muted)}.preview-usage .usage-call .usage-values{text-align:right}.preview-usage #simulator{border-top:1px solid var(--border);margin-top:18px;padding-top:16px}.preview-usage .sim-title{display:flex;justify-content:space-between;align-items:center;gap:8px}.preview-usage .sim-title h3{font-size:14px}.preview-usage .sim-hint{padding:10px;background:var(--hint-bg);border:1px solid var(--hint-border);border-radius:5px;color:var(--muted);font-size:11px;margin:12px 0}.preview-usage .sim-switch{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:4px;padding:2px;gap:2px}.preview-usage .sim-switch button{border:0;background:transparent;min-height:28px}.preview-usage .sim-switch button.active{background:var(--selected)}.preview-usage .sim-grid{display:block;margin:14px 0}.preview-usage .sim-grid label{display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:10px;font-size:12px;margin:8px 0}.preview-usage .sim-grid input{width:78px;text-align:right;padding:6px}.preview-usage .sim-result{background:var(--selected);border:0;padding:14px;margin:16px 0}.preview-usage .sim-result small{display:block;color:var(--muted)}.preview-usage .sim-result strong{display:block;font-size:24px;margin:10px 0;color:#83baf1}.preview-usage .sim-result p{display:flex;justify-content:space-between;gap:8px;color:var(--muted);margin:8px 0}.preview-usage .sim-result p b{color:var(--heading)}
  .preview-active .replay-controls{display:flex;align-items:center;gap:8px}.preview-active #restart-step{order:0}.preview-active #replay-scrub{order:1;flex:1;min-width:80px;accent-color:var(--active)}.preview-active #step-counter{order:2;margin-left:0}.preview-active #prev-step{order:3;margin-top:6px}.preview-active #next-step{order:4;margin:6px 0 0 auto;background:var(--button);color:var(--button-fg);border-color:transparent}.preview-active #follow-live{display:none}.preview-active .inspector:empty{display:none}
  .flow-root{gap:12px}.flow-map{position:relative;gap:40px;padding:12px 4px}.rank{width:100%}.node{position:relative;z-index:1;cursor:pointer}.flow-svg{overflow:hidden}.legend{display:flex;flex-wrap:wrap;gap:8px}.legend i{display:inline-block;width:15px;border-top:2px solid var(--legend-color);vertical-align:middle;margin-right:3px}.legend .return i{border-top-style:dashed}.current-interaction{padding:9px 10px}.current-interaction strong{display:block;color:var(--heading);margin-bottom:3px}.current-interaction small{color:var(--muted)}.summary-row{display:block;width:100%;padding:8px 6px;border:0;border-bottom:1px solid var(--border);border-radius:0;background:transparent;text-align:left;overflow-wrap:anywhere}.summary-row small{display:block;color:var(--muted)}.sim-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.sim-grid input{max-width:100%;min-width:0;background:var(--panel);color:var(--fg);border:1px solid var(--border);padding:5px}.usage-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.usage-metric{padding:10px;border:1px solid var(--border);border-radius:5px;background:var(--surface)}.usage-metric small{display:block;color:var(--muted)}.usage-metric strong{font-size:16px}.error-card h3{color:var(--failed);margin-bottom:6px}.error-card p{margin:5px 0}.error-card pre{white-space:pre-wrap;overflow-wrap:anywhere}.sim-result strong{font-size:22px;color:var(--vscode-textLink-foreground,#83baf1)}.sim-result p{margin:5px 0}
  .flow-stage{display:flex;justify-content:space-between;align-items:center;margin:8px 0 0;color:var(--muted);font-size:11px;letter-spacing:.5px;text-transform:uppercase}.flow-stage span:last-child{letter-spacing:0;font-size:12px}.preview-active .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;border-bottom:1px solid var(--border)}.preview-active .tabs .tab{background:transparent;border:0;border-radius:0;min-height:34px}.preview-active .tabs .tab.active{color:var(--vscode-textLink-foreground,#83baf1);border-bottom:2px solid var(--active);background:var(--selected)}.preview-active .map-wrap{max-width:360px;margin:12px auto 4px;min-height:0}.preview-active .flow-map{gap:46px;padding:8px 2px 18px}.preview-active .rank{flex-wrap:nowrap;gap:12px}.preview-active .node{width:132px;min-width:0;max-width:48%;min-height:45px}.preview-active .rank:nth-child(2) .node{width:158px}.preview-active .node-title{font-size:12px}.preview-active .node-sub{font-size:10px}.preview-active .node[data-kind="agent"] .node-title{color:#bca5e6}.preview-active .node[data-kind="llm"] .node-title{color:#83baf1}.preview-active .node[data-kind="tool"] .node-title,.preview-active .node[data-kind="api"] .node-title{color:#deba7a}.preview-active .node.active{border-color:var(--active);box-shadow:0 0 0 2px var(--active)}.preview-active .current-interaction{background:var(--selected);border:0;padding:12px}.preview-active .current-interaction strong{font-size:13px;margin:6px 0}.preview-active .legend{justify-content:center}.preview-active .replay-controls{display:flex;align-items:center}.preview-active .replay-controls #step-counter{margin-left:auto}.preview-active .inspector:empty{display:none}
  .breadcrumb{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0;font-size:11px;min-width:0}
  .breadcrumb button{min-height:24px;padding:3px 7px;font-size:11px}
  .group-node{border-style:dashed}
  .node.selected{outline:2px solid var(--focus);outline-offset:1px}
  .node:focus-visible,.group-node:focus-visible,.connection-row:focus-visible,.chrono-event:focus-visible,.summary-row:focus-visible{outline:2px solid var(--focus);outline-offset:1px}
  .node-badge{display:inline-block;margin-top:3px;font-size:10px;color:var(--muted)}
  .node.failed .node-badge{color:var(--failed)}
  .connection-list{display:flex;flex-direction:column;gap:4px;width:100%;min-width:0}
  .connection-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;width:100%;min-width:0;padding:5px 7px;font-size:11px;text-align:left;background:var(--surface);border:1px solid var(--border);border-radius:3px;color:var(--fg);overflow-wrap:anywhere}
  .connection-row.failed{border-color:var(--failed)}
  .inspector .summary-row{border-bottom:1px solid var(--border);padding:6px 0;overflow-wrap:anywhere}
  .inspector .call-actions,.error-card .call-actions{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
  .inspector .call-actions button,.error-card .call-actions button{min-height:24px;padding:3px 7px;font-size:11px}
  .inspector pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:10px}
  .flow-empty{font-size:12px;color:var(--muted);padding:8px;text-align:center;width:100%}
  @media(max-width:319px){.lesson-header{padding:12px 9px}.section-body{padding:9px}.section-head{padding:7px 9px}.flow-map{gap:28px;padding:8px 0}.rank{flex-wrap:wrap;gap:8px}.node{width:100%;max-width:100%;min-width:0}.tabs{flex-wrap:wrap}.replay-controls{flex-wrap:wrap}.replay-controls input{width:100%;min-width:0}.map-wrap{overflow:hidden}.summary-jumps{grid-template-columns:1fr}.chrono-actors{grid-template-columns:minmax(0,1fr) 14px minmax(0,1fr)}}
  @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body><div class="shell"><header class="lesson-header"><div class="eyebrow">${escape(headerLabel)}</div><h1>${escape(lesson.title)}</h1><div class="row between meta-row"><span class="row muted meta">${lesson.durationMinutes?`${ico('clock')}<span>${lesson.durationMinutes} min${lesson.difficulty?` · ${escape(lesson.difficulty)}`:''}</span>`:lesson.difficulty?`<span>${escape(lesson.difficulty)}</span>`:''}</span>${lesson.run?`<div class="row header-actions" role="group" aria-label="Lesson actions">${lesson.run?`<button type="button" data-action="runLesson"${canRun?'':' disabled'} class="secondary icon-btn" aria-label="Run lesson" title="Run lesson">${ico('play')}</button>`:''}<button type="button" data-action="openSource"${state.projectReady?'':' disabled'} class="secondary icon-btn" aria-label="Open source" title="Open source">${ico('code')}</button><button type="button" data-action="stopRun"${state.projectReady?'':' disabled'} class="secondary icon-btn" aria-label="Stop run" title="Stop run">${ico('stop')}</button><button type="button" data-action="markComplete"${state.projectReady&&state.trusted&&current&&canComplete(lesson,current)?'':' disabled'} class="secondary icon-btn" aria-label="Mark complete" title="Mark complete">${ico('check')}</button></div>`:''}</div></header><main class="scroll">
  ${!state.projectReady?`<div class="card"><strong>Start a local project</strong><p>Open an existing ${escape(course.version)} project or create a new one to run this lesson.</p><div class="actions">${button('createProject','Create project',!state.trusted)}${button('openProject','Open project',false,true)}</div></div>`:''}
  ${state.projectReady&&!state.trusted?'<div class="card">Trust this workspace to prepare an environment or run code.</div>':''}
  ${video?accordion('video','Video Tutorial','video',video,lesson.video?.durationSeconds?`${Math.floor(lesson.video.durationSeconds/60)}:${String(lesson.video.durationSeconds%60).padStart(2,'0')}`:''):''}
  ${lesson.content?accordion('guide','Guide','book',guide):''}
  ${lesson.execution?.enabled?accordion('flow','Execution Flow','flow','<div id="flow-root" class="flow-root"><label class="muted">Design preview <select id="preview-select" aria-label="Design preview scenario"><option value="">Actual lesson runs</option><option value="replay">Flow replay · synthetic</option><option value="completed">Flow completed · synthetic</option><option value="error">Tool error · synthetic</option><option value="multi">Multi-agent · synthetic</option><option value="capstone">Capstone usage · synthetic</option></select></label><div id="preview-banner" class="hint" hidden>Synthetic design preview. No lesson ran, no usage was billed, and no progress was recorded.</div><div class="run-header" id="run-header">Ready. Run the lesson to capture an execution trace.</div><div class="tabs"><button type="button" class="tab active" data-tab="flow">Flow</button><button type="button" class="tab" data-tab="summary">Summary</button><button type="button" class="tab" data-tab="usage" id="usage-tab" hidden>Usage</button></div><div class="tab-panel" id="tab-flow"><div id="flow-breadcrumb" class="breadcrumb" hidden></div><div class="map-wrap"><div id="flow-map" class="flow-map"></div><svg id="flow-svg" class="flow-svg"></svg></div><div id="flow-connections" class="connection-list" hidden></div><div class="legend" id="legend">Pending grey · Visited green · Active blue · Failed red</div><div class="current-interaction" id="current-interaction"></div><div class="replay-controls"><button type="button" id="prev-step">Prev</button><button type="button" id="next-step">Next</button><button type="button" id="restart-step">Restart</button><button type="button" id="play-step" aria-pressed="false">Play</button><button type="button" id="follow-live">Follow live</button><span id="step-counter"></span></div><div class="inspector" id="inspector"></div><div class="error-card" id="error-card" hidden></div></div><div class="tab-panel" id="tab-summary" hidden><div class="summary-tabs"><button type="button" class="tab active" data-summary="grouped">Grouped</button><button type="button" class="tab" data-summary="chronological">Chronological</button></div><div id="summary-grouped" class="summary-view"></div><div id="summary-chronological" class="summary-view" hidden></div></div><div class="tab-panel" id="tab-usage" hidden><div id="usage-summary" class="inspector"></div><div id="usage-models"></div><div id="usage-cost" class="inspector"></div><div id="simulator" class="inspector" hidden></div></div></div>','Ready'):''}
  </main><footer class="footer"><span class="row">${state.provider&&!/^No /i.test(state.provider)?'<i class="dot"></i>':''}${escape(state.provider||'')}</span><span>Viveka Labs</span></footer></div><script nonce="${nonce}">const api=acquireVsCodeApi(),scroll=document.querySelector('.scroll'),saved=api.getState();if(saved?.lessonId===${JSON.stringify(lesson.id)})scroll.scrollTop=saved.scrollTop||0;scroll.addEventListener('scroll',()=>api.setState({lessonId:${JSON.stringify(lesson.id)},scrollTop:scroll.scrollTop}));document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const section=target.closest('button[data-section]');if(section){const open=section.getAttribute('aria-expanded')!=='true';section.setAttribute('aria-expanded',String(open));section.nextElementSibling.hidden=!open;if(!open){section.nextElementSibling.querySelector('video')?.pause();section.nextElementSibling.querySelector('iframe')?.remove()}api.postMessage({type:'section',section:section.dataset.section,open,lessonId:${JSON.stringify(lesson.id)}});return}const button=target.closest('button[data-action]');if(button&&!button.disabled){api.postMessage({type:'action',action:button.dataset.action,lessonId:${JSON.stringify(lesson.id)}});return}const embed=target.closest('button[data-embed]');if(embed){const src=embed.dataset.embed;if(src===${JSON.stringify(embedUri||"")}){const frame=document.createElement('iframe');frame.title='Video tutorial';frame.src=src;frame.allow='encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');embed.closest('[data-player]').append(frame)}return}const video=target.closest('button[data-video]');if(video){api.postMessage({type:'video',url:video.dataset.video,lessonId:${JSON.stringify(lesson.id)}});return}const link=target.closest('a[href]');if(link){event.preventDefault();api.postMessage({type:'link',url:link.getAttribute('href'),lessonId:${JSON.stringify(lesson.id)}})}});
const previews=${JSON.stringify(previewTraces).replace(/</g,'\\u003c')};
${visibleInteractions.toString()}
${replaySteps.toString()}
${eventsAtCursor.toString()}
${flowChannelState.toString()}
${flowNodeStats.toString()}
${flowCallInfo.toString()}
${summaryModel.toString()}
${chronologicalRows.toString()}
${simulatorFiniteNonNegative.toString()}
${simulatorPricingLookup.toString()}
${simulatorCostPerAttempt.toString()}
${validateScenario.toString()}
${computeScenario.toString()}
${compareScenarios.toString()}
${observedScenarioRows.toString()}
${defaultScenario.toString()}
let expandedGroup=null,playTimer=null,summaryToggled=new Map(),summaryRunKey='',summaryChildLimit={},summaryRootLimit=50,chronoExpanded=new Set(),chronoLimit=100,chronoFilter={component:'',branch:'',error:false,model:false};
let traceState={run:null,runs:[],events:[],revision:0,cursor:-1,followLive:true,selectedInvocation:null,usageSummary:null,pricing:null,simulatorCapable:${capstoneSimulatorEnabled(lesson)?'true':'false'}};let actualState={...traceState};let previewKey='';
const lessonHeading=document.querySelector('.lesson-header h1'),lessonEyebrow=document.querySelector('.lesson-header .eyebrow'),lessonMeta=document.querySelector('.lesson-header .meta');const originalHeading=lessonHeading?.textContent,originalEyebrow=lessonEyebrow?.textContent,originalMeta=lessonMeta?.innerHTML;
function interactions(){return visibleInteractions(traceState.events||[]);}
function stepsFor(events){return previewKey?visibleInteractions(events||[]):replaySteps(events||[]);}
function steps(){return stepsFor(traceState.events||[]);}
function isTerminal(status){return ['succeeded','failed','cancelled','timed_out','interrupted'].includes(status);}
function projectedEvents(){return eventsAtCursor(traceState.events||[],traceState.cursor);}
function safeSource(s){if(!s||typeof s.workspaceRelativePath!=='string')return false;const p=s.workspaceRelativePath;return !!p&&p.length<300&&!/^([/\\\\]|[A-Za-z]:)/.test(p)&&!p.split(/[/\\\\]/).includes('..');}
function stopPlay(){if(playTimer){clearInterval(playTimer);playTimer=null;}}
function startPlay(){if(playTimer){stopPlay();renderTrace();return;}if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;const total=steps().length;if(total===0)return;traceState.followLive=false;if(traceState.cursor>=total-1)traceState.cursor=-1;playTimer=setInterval(()=>{const count=steps().length;if(traceState.cursor>=count-1){traceState.cursor=count;stopPlay();renderTrace();return;}traceState.cursor++;renderTrace();},900);renderTrace();}
function components(){const r=traceState.run;const comps=r&&r.topology&&r.topology.components?r.topology.components:[];const seen=new Set();const out=[];for(const c of comps){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='component.discovered'&&e.component&&!seen.has(e.component.id)){seen.add(e.component.id);out.push(e.component);}}return out;}
function channels(){const r=traceState.run;const chs=r&&r.topology&&r.topology.channels?r.topology.channels:[];const seen=new Set();const out=[];for(const c of chs){if(!seen.has(c.id)){seen.add(c.id);out.push(c);}}for(const e of (traceState.events||[])){if(e.type==='channel.discovered'&&e.channel&&!seen.has(e.channel.id)){seen.add(e.channel.id);out.push(e.channel);}}return out;}
function rankOf(kind){if(kind==='user'||kind==='orchestrator')return 0;if(kind==='agent')return 1;return 2;}
function topologyGroups(){const r=traceState.run;const declared=r&&r.topology&&r.topology.groups?r.topology.groups:[];const out=[];const seen=new Set();for(const g of declared){if(g&&typeof g.id==='string'&&!seen.has(g.id)){seen.add(g.id);out.push({id:g.id,label:g.label||g.id});}}const unknown=new Set();for(const c of components()){if(c.groupId&&!seen.has(c.groupId))unknown.add(c.groupId);}if(unknown.size)out.push({id:'__other',label:'Other components'});return out;}
function groupMembers(groupId){if(groupId==='__other'){const declared=new Set(topologyGroups().map(g=>g.id));return components().filter(c=>c.groupId&&!declared.has(c.groupId));}return components().filter(c=>c.groupId===groupId);}
function groupOf(component){if(!component.groupId)return null;return topologyGroups().some(g=>g.id===component.groupId)?component.groupId:topologyGroups().some(g=>g.id==='__other')?'__other':null;}
function nodeStats(id){return flowNodeStats(id,traceState.events||[],traceState.cursor);}
function makeNode(c){const st=nodeStats(c.id);const node=document.createElement('button');node.type='button';node.className='node';node.dataset.component=c.id;node.dataset.kind=c.kind;if(!st.visited)node.classList.add('pending');const cur=currentInteraction();const previewActive=!!previewKey&&!!cur&&(cur.sourceId===c.id||cur.targetId===c.id)&&!traceState.followLive;const active=previewKey?previewActive:st.active;if(active)node.classList.add('active');if(st.failed>0)node.classList.add('failed');if(st.visited)node.classList.add('visited');if(traceState.selectedInvocation===c.id)node.classList.add('selected');const failedNote=st.failed?' · '+st.failed+' failed':'';node.setAttribute('aria-label',c.label+', '+st.calls+' calls started'+failedNote);const subtitle=previewKey==='multi'&&c.kind==='orchestrator'?'Orchestrator':previewKey==='multi'&&c.kind==='agent'?'Worker agent':previewKey&&c.kind==='agent'?'Coordinates model & tools':c.kind==='user'?'Request / response':st.calls?'Call #'+st.calls+' · '+st.calls+' started':'0 started';node.innerHTML='<div class="node-title">'+escapeHtml(c.label)+'</div><div class="node-sub">'+escapeHtml(subtitle)+'</div>'+(st.failed?'<span class="node-badge">⚠ '+st.failed+' failed</span>':'');return node;}
function currentInteraction(){const list=steps();const cur=traceState.cursor>=0&&traceState.cursor<list.length?list[traceState.cursor]:null;return cur&&!cur.diagnostic?cur:null;}
function makeGroupNode(g){const members=groupMembers(g.id);let calls=0,failed=0,active=false;for(const c of members){const st=nodeStats(c.id);calls+=st.calls;failed+=st.failed;if(st.active)active=true;}const node=document.createElement('button');node.type='button';node.className='node group-node';if(!calls)node.classList.add('pending');if(active)node.classList.add('active');if(failed>0)node.classList.add('failed');else if(calls)node.classList.add('visited');node.dataset.group=g.id;node.setAttribute('aria-expanded','false');node.setAttribute('aria-label',g.label+', '+members.length+' components, '+calls+' calls started'+(failed?', '+failed+' failed':'')+'. Expand group.');node.innerHTML='<div class="node-title">'+escapeHtml(g.label)+'</div><div class="node-sub">'+members.length+' components · '+calls+' calls</div>'+(failed?'<span class="node-badge">⚠ '+failed+' failed</span>':'');return node;}
function appendRanks(target,list){const buckets=[[],[],[]];for(const c of list)buckets[rankOf(c.kind)].push(c);for(const bucket of buckets){if(!bucket.length)continue;const row=document.createElement('div');row.className='rank';for(const c of bucket)row.appendChild(makeNode(c));target.appendChild(row);}}
function renderCompact(node,target,list,note){node.innerHTML='';const visible=new Set(list.map(c=>c.id));const list_=document.createElement('div');list_.className='connection-list';if(note){const n=document.createElement('div');n.className='muted-small';n.textContent=note;list_.appendChild(n);}let count=0;for(const ch of channels()){if(!visible.has(ch.sourceId)&&!visible.has(ch.targetId))continue;count++;const st=channelState(ch);const row=document.createElement('button');row.type='button';row.className='connection-row';row.dataset.component=ch.targetId;const labels=new Map(list.map(c=>[c.id,c.label]));row.innerHTML='<span>'+escapeHtml(labels.get(ch.sourceId)||ch.sourceId)+' '+(ch.kind==='return'?'⇢':'→')+' '+escapeHtml(labels.get(ch.targetId)||ch.targetId)+'</span><span class="muted-small">'+escapeHtml(ch.kind)+' · '+escapeHtml(st)+'</span>';if(st==='failed')row.classList.add('failed');list_.appendChild(row);}if(!count){const e=document.createElement('div');e.className='muted-small';e.textContent='No connections captured.';list_.appendChild(e);}target.appendChild(list_);}
 function channelState(ch){return flowChannelState(ch.id,traceState.events||[],traceState.cursor);}
function renderTrace(){
  const root=document.getElementById('flow-root'); if(!root) return;
  if(lessonHeading)lessonHeading.textContent=previewKey==='capstone'?'Retail Intelligence Capstone':previewKey==='multi'?'Multi-agent Retail Intelligence':originalHeading;
  if(lessonEyebrow)lessonEyebrow.textContent=previewKey==='capstone'?'CAPSTONE PROJECT':previewKey==='multi'?'MODULE 03 / LESSON 02':originalEyebrow;
  if(lessonMeta)lessonMeta.innerHTML=previewKey==='capstone'?'20 min · Intermediate':previewKey==='multi'?'35 min · Intermediate':originalMeta;
  root.classList.toggle('preview-active',!!previewKey);
  root.classList.toggle('preview-multi',previewKey==='multi');
  let stage=document.getElementById('flow-stage');if(!stage){stage=document.createElement('div');stage.id='flow-stage';stage.className='flow-stage';document.getElementById('tab-flow')?.prepend(stage);}
  const total=steps().length;stage.innerHTML=previewKey?'<strong>'+ (traceState.followLive?'EXECUTION COMPLETE':'EXECUTION REPLAY') +'</strong><span>'+Math.min(total,Math.max(0,traceState.cursor+1))+' / '+total+'</span>':'';
  const header=document.getElementById('run-header');
   const status=traceState.run?.status||'Ready';
  const usageTab=document.getElementById('usage-tab');if(usageTab)usageTab.hidden=!(usageEnabled||!!previewKey);
  const statusLabel=document.querySelector('[data-section="flow"] .muted');if(statusLabel)statusLabel.textContent=previewKey?(status==='succeeded'?'✓ Completed':status==='failed'?'⚠ Failed':status):status;
  if(header){header.classList.toggle('preview-run-header',!!previewKey);if(previewKey){header.innerHTML='<strong>Run #001</strong><small>'+(previewKey==='capstone'?'1.24 s · 8 steps':total+' interactions')+'</small>';}else{header.textContent=traceState.run? (status+' · '+total+' interactions'):'Ready. Run the lesson to capture an execution trace.';if(traceState.runs.length){const select=document.createElement('select');select.id='trace-run-select';select.setAttribute('aria-label','Select lesson run');for(const run of traceState.runs){const option=document.createElement('option');option.value=run.runId;option.textContent=new Date(run.startedAt).toLocaleString()+' · '+run.status;option.selected=run.runId===traceState.run?.runId;select.appendChild(option);}header.appendChild(select);}}}
  const map=document.getElementById('flow-map'); const svg=document.getElementById('flow-svg');
  const breadcrumb=document.getElementById('flow-breadcrumb'); const connections=document.getElementById('flow-connections');
  if(connections){connections.hidden=true;connections.innerHTML='';}
  if(breadcrumb){breadcrumb.hidden=true;breadcrumb.innerHTML='';}
  let compactMap=false;
  if(map){
    map.innerHTML='';if(svg)svg.innerHTML='';
    const all=components();
    if(all.length===0){const empty=document.createElement('div');empty.className='flow-empty';empty.textContent=traceState.run?'No instrumented interactions were captured for this run.':'Run this lesson to capture a new execution trace.';map.appendChild(empty);}
    else if(previewKey==='multi'){const buckets=[['user'],['supervisor'],['sales','inventory'],['salesApi','shared','inventoryApi']].map(ids=>ids.map(id=>all.find(c=>c.id===id)).filter(Boolean));for(const g of buckets){if(!g.length)continue;const row=document.createElement('div');row.className='rank';for(const c of g)row.appendChild(makeNode(c));map.appendChild(row);}}
    else{
      const groups=topologyGroups();
      if(groups.length&&expandedGroup){
        const g=groups.find(x=>x.id===expandedGroup)||{id:expandedGroup,label:expandedGroup};
        if(breadcrumb){breadcrumb.hidden=false;breadcrumb.innerHTML='<button type="button" data-group="">Overview</button><span aria-hidden="true">/</span><strong>'+escapeHtml(g.label)+'</strong>';}
        const members=groupMembers(expandedGroup);
        if(members.length>10){compactMap=true;renderCompact(connections,map,members,'Compact view · '+members.length+' components');}
        else appendRanks(map,members);
        if(connections&&!compactMap){const inside=new Set(members.map(c=>c.id));const boundary=channels().filter(ch=>(inside.has(ch.sourceId)&&!inside.has(ch.targetId))||(inside.has(ch.targetId)&&!inside.has(ch.sourceId)));if(boundary.length){connections.hidden=false;connections.innerHTML='<div class="muted-small">Boundary connections</div>'+boundary.map(ch=>{const st=channelState(ch);return '<div class="connection-row"><span>'+escapeHtml(ch.sourceId)+' '+(ch.kind==='return'?'⇢':'→')+' '+escapeHtml(ch.targetId)+'</span><span class="muted-small">'+escapeHtml(ch.kind)+' · '+escapeHtml(st)+'</span></div>';}).join('');}}
      }else if(groups.length){
        const roots=all.filter(c=>!groupOf(c));
        if(roots.length>10){compactMap=true;renderCompact(connections,map,roots,'Compact view · '+roots.length+' components');}
        else if(roots.length)appendRanks(map,roots);
        const row=document.createElement('div');row.className='rank';for(const g of groups)row.appendChild(makeGroupNode(g));map.appendChild(row);
      }else{
        if(all.length>10){compactMap=true;renderCompact(connections,map,all,'Compact view · '+all.length+' components');}
        else appendRanks(map,all);
      }
    }
  }
  // draw svg after layout
  if(svg&&map&&!compactMap&&map.children.length){requestAnimationFrame(()=>drawEdges(map,svg));}
  const ci=document.getElementById('current-interaction');
  const ints=interactions();const cur=traceState.cursor>=0&&traceState.cursor<total?steps()[traceState.cursor]:null;
  if(ci){const labels=new Map(components().map(c=>[c.id,c.label]));if(cur&&cur.diagnostic){ci.innerHTML='<small>DIAGNOSTIC · #'+(traceState.cursor+1)+' · '+escapeHtml(cur.status)+'</small><strong>Run '+escapeHtml(cur.status)+'</strong><div>'+escapeHtml(cur.label)+'</div><small>No interaction was recorded for this failure.</small>';}else if(cur){const callInfo=cur.invocationId?flowCallInfo(traceState.events||[],traceState.cursor,cur.invocationId,cur.attemptId):{ordinal:0,attemptNumber:0};const attemptNumber=cur.attemptNumber||callInfo.attemptNumber||0;const callText=callInfo.ordinal?' · Call #'+callInfo.ordinal+(attemptNumber>1?' · Attempt '+attemptNumber:''):'';ci.innerHTML='<small>CURRENT INTERACTION · #'+(traceState.cursor+1)+callText+'</small><strong>'+escapeHtml(labels.get(cur.sourceId)||cur.sourceId)+' → '+escapeHtml(labels.get(cur.targetId)||cur.targetId)+'</strong><div>'+escapeHtml(cur.label)+(cur.outcome==='error'?' · failed':'')+'</div>';}else{ci.innerHTML=traceState.run&&traceState.cursor>=total?'<strong>Execution '+escapeHtml(traceState.run.status)+'</strong><small>All recorded interactions are available in Summary.</small>':'<small>Select an interaction to inspect.</small>';}}
  const sc=document.getElementById('step-counter');
  if(sc){sc.textContent=traceState.cursor>=total?'Complete · '+total+' / '+total:Math.max(0,traceState.cursor+1)+' / '+total;}
  let scrub=document.getElementById('replay-scrub');if(!scrub&&root){scrub=document.createElement('input');scrub.id='replay-scrub';scrub.type='range';scrub.setAttribute('aria-label','Replay position');document.querySelector('.replay-controls')?.insertBefore(scrub,document.getElementById('next-step'));}if(scrub){scrub.min='0';scrub.max=String(total+1);scrub.value=String(Math.max(0,traceState.cursor+1));scrub.hidden=total===0;}
  const playBtn=document.getElementById('play-step');if(playBtn){const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;playBtn.disabled=total===0||reduced;playBtn.textContent=playTimer?'Pause':'Play';playBtn.setAttribute('aria-pressed',String(!!playTimer));}
  const followBtn=document.getElementById('follow-live');if(followBtn){followBtn.textContent=!traceState.followLive&&traceState.run&&!isTerminal(traceState.run.status)?'Return to live':'Follow live';}
  const err=document.getElementById('error-card');
  if(err){const errors=projectedEvents().filter(e=>e.error);const last=errors[errors.length-1];if(last){err.hidden=false;const issue=last.error;const start=projectedEvents().find(e=>e.type==='invocation.started'&&last.attemptId&&e.attemptId===last.attemptId);const callInfo=last.invocationId?flowCallInfo(traceState.events||[],traceState.cursor,last.invocationId,last.attemptId):{ordinal:0};const target=start?.targetId||last.targetId;const labels=new Map(components().map(c=>[c.id,c.label]));const hint=issue.httpStatus===401?'The endpoint rejected authentication. Check credentials and authorization.':issue.httpStatus===429?'The provider limited requests. Check its rate limit and retry later.':'Inspect the captured exception and source location.';const source=issue.source&&safeSource(issue.source)?issue.source:null;const sourceButton=source?'<button type="button" class="secondary source-button" data-open-source="'+escapeHtml(last.eventId)+'">Open '+escapeHtml(source.workspaceRelativePath)+(source.line?':'+source.line:'')+'</button>':'<span class="muted-small">Source location not captured.</span>';err.innerHTML='<h3>Execution error · '+errors.length+' captured</h3>'+(target?'<small>'+escapeHtml(labels.get(target)||target)+(callInfo.ordinal?' · Call #'+callInfo.ordinal:'')+(last.attemptId?' · Attempt '+(start?start.attemptNumber:'?'):'')+'</small>':'')+'<strong>'+escapeHtml((issue.type||issue.category||'Error')+(issue.httpStatus?' · HTTP '+issue.httpStatus:''))+'</strong><p>'+escapeHtml(issue.message)+'</p><div class="call-actions">'+sourceButton+'</div><small>WHAT TO CHECK</small><p>'+escapeHtml(hint)+'</p><details><summary>Captured details</summary><pre>'+escapeHtml(issue.stack||'No stack captured')+'</pre></details>';}else{err.hidden=true;err.textContent='';}}
  const insp=document.getElementById('inspector');
  if(insp){if(traceState.selectedInvocation){const c=components().find(x=>x.id===traceState.selectedInvocation);const facts=projectedEvents();const allSteps=steps();const calls=new Map();for(const s of facts.filter(e=>e.type==='invocation.started'&&(e.targetId===traceState.selectedInvocation||e.sourceId===traceState.selectedInvocation))){if(!calls.has(s.invocationId))calls.set(s.invocationId,[]);calls.get(s.invocationId).push(s);}let html='<strong>'+escapeHtml(c?.label||traceState.selectedInvocation)+'</strong><small> · '+calls.size+' calls started</small>';if(!calls.size)html+='<div class="muted-small">No calls captured for this component at this step.</div>';let callNumber=0;for(const [invocationId,attempts] of calls){callNumber++;html+='<div class="summary-row"><strong>Call #'+callNumber+'</strong>';for(const a of attempts){const end=facts.find(e=>e.type==='invocation.ended'&&e.attemptId===a.attemptId);const usage=facts.filter(e=>e.type==='usage.updated'&&e.attemptId===a.attemptId).map(e=>e.usage).pop();const ret=facts.find(e=>e.type==='interaction'&&e.attemptId===a.attemptId&&e.kind==='return');const requestStep=allSteps.findIndex(s=>!s.diagnostic&&s.eventId===a.eventId);const returnStep=ret?allSteps.findIndex(s=>!s.diagnostic&&s.eventId===ret.eventId):-1;html+='<small>Attempt '+a.attemptNumber+' · '+escapeHtml(a.operation)+' · '+escapeHtml(a.sourceId)+' → '+escapeHtml(a.targetId)+' · '+escapeHtml(end?.status||'running')+(end?.durationMs!==undefined?' · '+end.durationMs+' ms':'')+'</small>';if(a.parentInvocationId||a.branchId)html+='<small>Parent '+escapeHtml(a.parentInvocationId||'Not captured')+(a.branchId?' · Branch '+escapeHtml(a.branchId):'')+'</small>';html+='<small>Input: '+(a.input?escapeHtml(a.input.text)+(a.input.truncated?' [truncated]':'')+(a.input.redacted?' [redacted]':''):'Not captured')+'</small>';if(end?.output)html+='<small>Output: '+escapeHtml(end.output.text)+(end.output.truncated?' [truncated]':'')+(end.output.redacted?' [redacted]':'')+'</small>';if(end?.error)html+='<small>Error: '+escapeHtml(end.error.message)+'</small>';if(usage)html+='<small>Model '+escapeHtml(usage.provider+' / '+usage.model)+' · input '+(usage.inputTokens===null?'Not reported':usage.inputTokens)+' · output '+(usage.outputTokens===null?'Not reported':usage.outputTokens)+' · reasoning '+(usage.reasoningTokens===null?'Not reported':usage.reasoningTokens)+'</small>';html+='<div class="call-actions">'+(requestStep>=0?'<button type="button" data-step="'+requestStep+'">↗ Request step '+(requestStep+1)+'</button>':'')+(returnStep>=0?'<button type="button" data-step="'+returnStep+'">↩ Return step '+(returnStep+1)+'</button>':'<span class="muted-small">Return not observed</span>')+(end?.error?.source&&safeSource(end.error.source)?'<button type="button" data-open-source="'+escapeHtml(end.eventId)+'">Open source</button>':'')+'</div>';}html+='</div>';}insp.innerHTML=html;}else insp.textContent='Select a component to inspect its calls.';}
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
  if(msg.type==='snapshot'){actualState={...actualState,run:msg.run||null,runs:msg.runs||[],events:msg.events||[],revision:msg.revision||0,usageSummary:msg.usageSummary||null,pricing:msg.pricing||actualState.pricing,simulatorCapable:msg.simulatorCapable===undefined?actualState.simulatorCapable:!!msg.simulatorCapable};if(previewKey)return;stopPlay();if((traceState.run?.runId)!==(actualState.run?.runId))expandedGroup=null;traceState={...traceState,...actualState};if(traceState.followLive){const list=steps();traceState.cursor=isTerminal(traceState.run?.status)?list.length:list.length-1;}renderTrace();}
  if(msg.type==='trace.batch'){if(msg.baseRevision!==undefined&&msg.baseRevision!==actualState.revision){api.postMessage({type:'resync',lastRevision:actualState.revision,lessonId:msg.lessonId});return;}actualState={...actualState,events:actualState.events.concat(msg.events||[]),revision:msg.revision||actualState.revision,usageSummary:msg.usageSummary||actualState.usageSummary};if(previewKey)return;stopPlay();traceState={...traceState,...actualState};if(traceState.followLive){const list=steps();traceState.cursor=isTerminal(traceState.run?.status)?list.length:list.length-1;}renderTrace();}
  if(msg.type==='simulatorExportResult'){const el=document.getElementById('sim-export-status');if(el)el.textContent=msg.message||'';}
});
// controls
document.addEventListener('click',e=>{
  const t=e.target;if(!(t instanceof Element))return;
  const sumBtn=t.closest('button[data-summary-step]');if(sumBtn){const step=Number(sumBtn.getAttribute('data-summary-step'));if(!isNaN(step)){stopPlay();traceState.followLive=false;traceState.cursor=Math.max(0,Math.min(steps().length,step));const group=sumBtn.getAttribute('data-group');expandedGroup=group&&topologyGroups().some(g=>g.id===group)?group:null;const comp=sumBtn.getAttribute('data-select-component');if(comp)traceState.selectedInvocation=comp;const flowBtn=document.querySelector('button[data-tab="flow"]');if(flowBtn)flowBtn.click();renderTrace();}return;}
  const sumToggle=t.closest('button[data-summary-toggle]');if(sumToggle){const id=sumToggle.dataset.summaryToggle||'';const cur=summaryToggled.has(id)?summaryToggled.get(id):sumToggle.getAttribute('aria-expanded')==='true';summaryToggled.set(id,!cur);renderSummary();return;}
  const chronoToggle=t.closest('button[data-chrono-toggle]');if(chronoToggle){const id=chronoToggle.dataset.chronoToggle||'';if(chronoExpanded.has(id))chronoExpanded.delete(id);else chronoExpanded.add(id);renderSummary();return;}
  const moreCalls=t.closest('button[data-summary-more-calls]');if(moreCalls){const id=moreCalls.dataset.summaryMoreCalls||'';summaryChildLimit[id]=(summaryChildLimit[id]||50)+50;renderSummary();return;}
  const moreRoots=t.closest('button[data-summary-more-roots]');if(moreRoots){summaryRootLimit=(summaryRootLimit||50)+50;renderSummary();return;}
  const chronoMore=t.closest('button[data-chrono-more]');if(chronoMore){chronoLimit=(chronoLimit||100)+100;renderSummary();return;}
  const node=t.closest('button[data-component]');if(node){traceState.selectedInvocation=node.dataset.component;renderTrace();return;}
  const groupBtn=t.closest('button[data-group]');if(groupBtn){expandedGroup=groupBtn.dataset.group||null;renderTrace();return;}
  const stepBtn=t.closest('#inspector button[data-step]');if(stepBtn){const step=Number(stepBtn.getAttribute('data-step'));if(!isNaN(step)){stopPlay();traceState.followLive=false;traceState.cursor=Math.max(-1,Math.min(steps().length,step));const flowBtn=document.querySelector('button[data-tab="flow"]');if(flowBtn)flowBtn.click();renderTrace();}return;}
  const sourceBtn=t.closest('button[data-open-source]');if(sourceBtn){stopPlay();api.postMessage({type:'openSource',lessonId:${JSON.stringify(lesson.id)},runId:traceState.run?.runId,eventId:sourceBtn.dataset.openSource});return;}
  const tab=t.closest('button[data-tab]');if(tab){document.querySelectorAll('.tabs .tab').forEach(b=>b.classList.remove('active'));tab.classList.add('active');document.querySelectorAll('.tab-panel').forEach(p=>p.hidden=true);const panel=document.getElementById('tab-'+tab.dataset.tab);if(panel)panel.hidden=false;return;}
  if(t.id==='prev-step'){stopPlay();traceState.followLive=false;traceState.cursor=Math.max(-1,traceState.cursor-1);renderTrace();return;}
  if(t.id==='next-step'){stopPlay();traceState.followLive=false;traceState.cursor=Math.min(steps().length,traceState.cursor+1);renderTrace();return;}
  if(t.id==='restart-step'){stopPlay();traceState.followLive=false;traceState.cursor=-1;renderTrace();return;}
  if(t.id==='play-step'){startPlay();return;}
  if(t.id==='follow-live'){stopPlay();traceState.followLive=true;const list=steps();traceState.cursor=isTerminal(traceState.run?.status)?list.length:list.length-1;renderTrace();return;}
},true);
document.addEventListener('change',e=>{const t=e.target;if(t instanceof HTMLInputElement&&t.dataset.chronoFilter){chronoFilter={...chronoFilter,[t.dataset.chronoFilter]:t.checked};chronoLimit=100;renderSummary();return;}if(!(t instanceof HTMLSelectElement))return;if(t.id==='chrono-component'){chronoFilter={...chronoFilter,component:t.value};chronoLimit=100;renderSummary();return;}if(t.id==='chrono-branch'){chronoFilter={...chronoFilter,branch:t.value};chronoLimit=100;renderSummary();return;}if(t.id==='preview-select'){stopPlay();expandedGroup=null;previewKey=t.value;document.getElementById('preview-banner').hidden=!previewKey;if(previewKey){const p=previews[previewKey];const count=visibleInteractions(p.events).length;const replayStep=previewKey==='replay'?5:previewKey==='multi'?12:count;traceState={run:p.run,runs:[p.run],events:p.events,revision:0,cursor:replayStep,followLive:previewKey!=='replay'&&previewKey!=='multi',selectedInvocation:null,usageSummary:p.usageSummary};}else{const count=stepsFor(actualState.events).length;traceState={...actualState,followLive:true,selectedInvocation:null,cursor:isTerminal(actualState.run?.status)?count:count-1};}renderTrace();return;}if(t.id==='trace-run-select'&&!previewKey)api.postMessage({type:'selectRun',lessonId:${JSON.stringify(lesson.id)},runId:t.value});});
document.addEventListener('input',e=>{const t=e.target;if(t instanceof HTMLInputElement&&t.id==='replay-scrub'){stopPlay();traceState.followLive=false;traceState.cursor=Number(t.value)-1;renderTrace();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlay();});
api.postMessage({type:'ready',lessonId:${JSON.stringify(lesson.id)}});
const simulatorEnabled = ${capstoneSimulatorEnabled(lesson)?'true':'false'};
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
function fmtDuration(ms){if(ms===undefined||ms===null||!isFinite(ms))return '';if(ms<1000)return Math.round(ms)+' ms';return (ms/1000).toFixed(2)+' s';}
function statusSymbol(status){return status==='succeeded'?'✓':status==='failed'||status==='timed_out'?'⚠':status==='cancelled'?'⊘':status==='interrupted'?'⏸':status==='running'?'●':'·';}
function statusText(status){return status==='succeeded'?'succeeded':status==='failed'?'failed':status==='timed_out'?'timed out':status==='cancelled'?'cancelled':status==='interrupted'?'interrupted':status==='running'?'running':status||'unknown';}
function summaryGroupFor(componentId){const c=components().find(x=>x.id===componentId);if(!c)return '';const g=groupOf(c);return g||'';}
function summaryJumpButton(row,labels,componentId){const target=labels.get(componentId||row.targetId)||componentId||row.targetId;return '<button type="button" class="summary-row summary-jump" data-summary-step="'+row.step+'" data-group="'+escapeHtml(summaryGroupFor(componentId||row.targetId))+'" data-select-component="'+escapeHtml(componentId||row.targetId)+'"><span class="muted-small">Step '+(row.step+1)+' · '+escapeHtml(row.kind)+(row.outcome==='error'?' · failed':'')+'</span> <strong>'+escapeHtml(target)+'</strong><small>'+escapeHtml(row.label)+'</small></button>';}
function summaryCallHtml(call,labels){
  const expanded=summaryToggled.has(call.invocationId)?summaryToggled.get(call.invocationId):call.depth<=1;
  const name=labels.get(call.targetId)||call.targetId;
  const childCalls=call.subtreeCalls-1;
  const meta=[];
  if(childCalls>0) meta.push(childCalls+' child call'+(childCalls===1?'':'s'));
  meta.push(call.subtreeInteractions+' interaction'+(call.subtreeInteractions===1?'':'s'));
  const dur=fmtDuration(call.durationMs);
  if(dur) meta.push(dur);
  if(call.firstStep>=0) meta.push('Steps '+(call.firstStep+1)+(call.lastStep>call.firstStep?'–'+(call.lastStep+1):''));
  let badges='';
  if(call.subtreeFailed) badges+='<span class="node-badge summary-badge-failed">⚠ '+call.subtreeFailed+' failed attempt'+(call.subtreeFailed===1?'':'s')+'</span>';
  if(call.relationship==='parent-not-captured') badges+='<span class="node-badge">Parent invocation not captured</span>';
  if(call.concurrency==='parallel') badges+='<span class="node-badge summary-badge-parallel">Parallel branch'+(call.branchId?' · '+escapeHtml(call.branchId):'')+'</span>';
  if(call.concurrency==='unknown') badges+='<span class="node-badge">Concurrency unknown</span>';
  let html='<div class="summary-call-node summary-depth-'+Math.min(call.depth,2)+'">';
  html+='<button type="button" class="summary-branch-head" data-summary-toggle="'+escapeHtml(call.invocationId)+'" aria-expanded="'+expanded+'"><span aria-hidden="true">'+(expanded?'▾':'▸')+'</span><span class="grow"><strong>'+escapeHtml(name)+'</strong><small>'+escapeHtml(call.operation)+(call.branchId?' · Branch '+escapeHtml(call.branchId):'')+'</small><small class="summary-meta-line">'+escapeHtml(meta.join(' · '))+'</small></span><span class="summary-status '+escapeHtml(call.status)+'" title="'+escapeHtml(statusText(call.status))+'">'+statusSymbol(call.status)+'</span></button>';
  html+='<div class="summary-badges">'+badges+'</div>';
  if(expanded){
    html+='<div class="summary-branch-content">';
    const shownAttempts=call.attempts.slice(0,20);
    for(const a of shownAttempts){
      const group=summaryGroupFor(a.targetId);
      const req=a.requestStep>=0?'<button type="button" class="secondary" data-summary-step="'+a.requestStep+'" data-group="'+escapeHtml(group)+'" data-select-component="'+escapeHtml(a.targetId)+'">↗ Step '+(a.requestStep+1)+' · Request</button>':'<span class="muted-small">Request not observed</span>';
      const ret=a.returnStep>=0?'<button type="button" class="secondary" data-summary-step="'+a.returnStep+'" data-group="'+escapeHtml(group)+'" data-select-component="'+escapeHtml(a.targetId)+'">↩ Step '+(a.returnStep+1)+' · Return'+(a.returnOutcome==='error'?' (failed)':'')+'</button>':'<span class="muted-small">Return not observed</span>';
      html+='<div class="summary-attempt"><div class="muted-small">Attempt '+a.attemptNumber+' · '+escapeHtml(statusText(a.status))+' · '+escapeHtml(a.operation)+(a.durationMs!==undefined?' · '+fmtDuration(a.durationMs):'')+'</div><div class="summary-jumps">'+req+ret+'</div>';
      if(a.error) html+='<div class="summary-attempt-error">⚠ '+escapeHtml((a.error.type||a.error.category||'Error')+(a.error.httpStatus?' · HTTP '+a.error.httpStatus:''))+': '+escapeHtml(a.error.message)+'</div>';
      if(a.input) html+='<div class="muted-small">Input: '+escapeHtml(a.input.text)+(a.input.truncated?' [truncated]':'')+(a.input.redacted?' [redacted]':'')+'</div>';
      if(a.output) html+='<div class="muted-small">Output: '+escapeHtml(a.output.text)+(a.output.truncated?' [truncated]':'')+(a.output.redacted?' [redacted]':'')+'</div>';
      html+='</div>';
    }
    if(call.attempts.length>shownAttempts.length) html+='<div class="muted-small">Showing '+shownAttempts.length+' of '+call.attempts.length+' attempts.</div>';
    const limit=summaryChildLimit[call.invocationId]||50;
    for(const child of call.children.slice(0,limit)) html+=summaryCallHtml(child,labels);
    if(call.children.length>limit) html+='<button type="button" class="secondary" data-summary-more-calls="'+escapeHtml(call.invocationId)+'">Show more calls ('+(call.children.length-limit)+' remaining)</button>';
    html+='</div>';
  }
  html+='</div>';
  return html;
}
function chronoRowHtml(r){
  if(r.diagnostic) return '<div class="chrono-row chrono-diag"><button type="button" class="summary-row" data-summary-step="'+r.step+'" data-select-component=""><span class="muted-small">Step '+(r.step+1)+' · Diagnostic</span> <strong>'+escapeHtml(statusText(r.status||'failed'))+'</strong><small>'+escapeHtml(r.label)+'</small></button></div>';
  const arrow=r.kind==='return'?'⇢':'→';
  const ordinal=r.callOrdinal?' · Call #'+r.callOrdinal:'';
  const attempt=r.attemptNumber?' · Attempt '+r.attemptNumber:'';
  const dur=fmtDuration(r.durationMs);
  const expanded=chronoExpanded.has(r.eventId);
  const group=summaryGroupFor(r.targetId);
  let html='<div class="chrono-row"><button type="button" class="chrono-event" data-summary-step="'+r.step+'" data-group="'+escapeHtml(group)+'" data-select-component="'+escapeHtml(r.targetId)+'">';
  html+='<span class="chrono-number">'+String(r.number).padStart(2,'0')+'</span>';
  html+='<span class="chrono-body"><span class="chrono-actors"><span class="chrono-actor '+escapeHtml(r.sourceKind)+'">'+escapeHtml(r.sourceLabel)+'</span><span class="chrono-arrow '+(r.kind==='return'?'return':'')+'" aria-label="'+(r.kind==='return'?'return':'request')+'">'+arrow+'</span><span class="chrono-actor '+escapeHtml(r.targetKind)+'">'+escapeHtml(r.targetLabel)+'</span></span>';
  html+='<span class="chrono-action">'+escapeHtml(r.label)+(r.outcome==='error'||r.status==='failed'?' · failed':'')+'</span>';
  html+='<span class="chrono-meta">Step '+(r.step+1)+' · '+escapeHtml(r.kind)+(r.outcome==='error'?' · failed':'')+ordinal+attempt+(dur?' · '+dur:'')+' · '+escapeHtml(new Date(r.timestampMs).toLocaleTimeString())+'</span></span></button>';
  html+='<button type="button" class="chrono-more secondary" data-chrono-toggle="'+escapeHtml(r.eventId)+'" aria-expanded="'+expanded+'" aria-label="Toggle details for step '+(r.step+1)+'">'+(expanded?'Hide':'Details')+'</button>';
  if(expanded) html+='<div class="inspector chrono-detail"><small>Event '+escapeHtml(r.eventId)+'</small>'+(r.invocationId?'<small>Invocation '+escapeHtml(r.invocationId)+(r.parentInvocationId?' · Parent '+escapeHtml(r.parentInvocationId):'')+(r.branchId?' · Branch '+escapeHtml(r.branchId):'')+'</small>':'')+(r.outcome?'<small>Outcome: '+escapeHtml(r.outcome)+'</small>':'')+(r.error?'<small>Error '+escapeHtml((r.error.type||r.error.category||'Error')+(r.error.httpStatus?' · HTTP '+r.error.httpStatus:''))+': '+escapeHtml(r.error.message)+'</small>':'')+'</div>';
  html+='</div>';
  return html;
}
function renderPreviewSummary(grouped,chrono){
  const ints=interactions();
  let html='';
  const pageSize=100;
  const rows=ints.slice(0,Math.min(ints.length,pageSize));
  const labels=new Map(components().map(c=>[c.id,c.label]));
  const kinds=new Map(components().map(c=>[c.id,c.kind]));
  const chronoRow=(it,idx)=>{const sourceKind=kinds.get(it.sourceId)||'other',targetKind=kinds.get(it.targetId)||'other';const request=it.kind==='request'?it:[...ints.slice(0,idx)].reverse().find(x=>x.kind==='request'&&x.sourceId===it.targetId&&x.targetId===it.sourceId);const target=request?.targetId;const ordinal=target?ints.slice(0,idx+1).filter(x=>x.kind==='request'&&x.targetId===target&&(!request||x.timestampMs<=request.timestampMs)).length:0;const callType=target&&['llm','model'].includes(kinds.get(target))?'LLM':target&&['api','tool'].includes(kinds.get(target))?'API':'';return '<button type="button" class="chrono-event" data-step="'+idx+'"><span class="chrono-number">'+String(idx+1).padStart(2,'0')+'</span><span class="chrono-body"><span class="chrono-actors"><span class="chrono-actor '+escapeHtml(sourceKind)+'">'+escapeHtml(labels.get(it.sourceId)||it.sourceId)+'</span><span class="chrono-arrow '+(it.kind==='return'?'return':'')+'">'+(it.kind==='return'?'⇢':'→')+'</span><span class="chrono-actor '+escapeHtml(targetKind)+'">'+escapeHtml(labels.get(it.targetId)||it.targetId)+'</span></span><span class="chrono-action">'+escapeHtml(it.label)+(callType&&ordinal?' · '+callType+' #'+ordinal:'')+'</span></span></button>';};
  rows.forEach((it,idx)=>{ html+=chronoRow(it,idx); });
  if(ints.length>pageSize) html+='<div class="muted-small">Showing '+pageSize+' of '+ints.length+' interactions</div>';
  chrono.innerHTML='<div class="summary-meta"><span>'+ints.length+' interactions</span><span>Observed order</span></div>'+(html||'<div class="muted-small">No interactions yet.</div>');
  grouped.innerHTML=previewKey==='multi'?renderMultiGrouped(ints):renderSimpleGrouped(ints);
  document.querySelectorAll('[data-step]').forEach(row=>{ row.addEventListener('click',()=>{const step=Number(row.getAttribute('data-step'));if(!isNaN(step)){stopPlay();traceState.followLive=false;traceState.cursor=step;const flow=document.querySelector('button[data-tab="flow"]');flow?.click();renderTrace();}}); });
}
function renderSummary(){
  const grouped=document.getElementById('summary-grouped');
  const chrono=document.getElementById('summary-chronological');
  if(!grouped||!chrono) return;
  if(previewKey){ renderPreviewSummary(grouped,chrono); return; }
  const labels=new Map(components().map(c=>[c.id,c.label]));
  const model=summaryModel(traceState.events||[],traceState.run);
  const runKey=traceState.run?.runId||'';
  if(summaryRunKey!==runKey){ summaryRunKey=runKey; summaryToggled=new Map(); summaryChildLimit={}; summaryRootLimit=50; chronoExpanded=new Set(); chronoLimit=100; chronoFilter={component:'',branch:'',error:false,model:false}; }
  // Grouped view
  const duration=fmtDuration(model.durationMs);
  let ghtml='<div class="summary-meta"><span class="summary-status '+escapeHtml(model.status)+'">'+statusSymbol(model.status)+' '+escapeHtml(statusText(model.status))+(duration?' · '+duration:'')+'</span><span>'+model.interactions+' interaction'+(model.interactions===1?'':'s')+'</span></div>';
  if(model.partial) ghtml+='<div class="hint summary-partial">Partial trace · run status: '+escapeHtml(statusText(model.status))+'. Later events or interactions may be missing.</div>';
  if(model.userRequest){ const row=model.userRequest; ghtml+='<div class="summary-tree"><h3>User request</h3>'+summaryJumpButton(row,labels,row.sourceId)+'</div>'; }
  if(model.roots.length){
    ghtml+='<div class="summary-tree"><h3>Invocations</h3>';
    const rootLimit=summaryRootLimit||50;
    for(const root of model.roots.slice(0,rootLimit)) ghtml+=summaryCallHtml(root,labels);
    if(model.roots.length>rootLimit) ghtml+='<button type="button" class="secondary" data-summary-more-roots="1">Show more groups ('+(model.roots.length-rootLimit)+' remaining)</button>';
    ghtml+='</div>';
  }
  if(model.unmatched.length){
    ghtml+='<div class="summary-group"><div class="summary-title">Unassociated interactions</div>';
    for(const row of model.unmatched.slice(0,100)) ghtml+=summaryJumpButton(row,labels,row.targetId);
    if(model.unmatched.length>100) ghtml+='<div class="muted-small">Showing 100 of '+model.unmatched.length+' unassociated interactions.</div>';
    ghtml+='</div>';
  }
  if(model.diagnostics.length){
    ghtml+='<div class="summary-group"><div class="summary-title">Run diagnostics</div>';
    for(const d of model.diagnostics.slice(0,100)) ghtml+='<button type="button" class="summary-row" data-summary-step="'+d.step+'" data-select-component=""><span class="muted-small">Step '+(d.step+1)+' · Diagnostic</span> <strong>'+escapeHtml(statusText(d.status))+'</strong><small>'+escapeHtml(d.label)+'</small></button>';
    if(model.diagnostics.length>100) ghtml+='<div class="muted-small">Showing 100 of '+model.diagnostics.length+' diagnostics.</div>';
    ghtml+='</div>';
  }
  if(model.finalResponse){ const row=model.finalResponse; ghtml+='<div class="summary-tree"><h3>Final response</h3>'+summaryJumpButton(row,labels,row.sourceId)+'</div>'; }
  if(!model.roots.length && !model.userRequest && !model.unmatched.length && !model.diagnostics.length) ghtml+='<div class="muted-small">No interactions yet.</div>';
  grouped.innerHTML=ghtml;
  // Chronological view
  const allRows=chronologicalRows(traceState.events||[],traceState.run);
  const componentOptions=[...new Set(allRows.filter(r=>!r.diagnostic).flatMap(r=>[r.sourceId,r.targetId]))];
  const branchOptions=[...new Set(allRows.map(r=>r.branchId).filter(Boolean))];
  const f=chronoFilter;
  const isModelCall=r=>!r.diagnostic&&r.kind!=='return'&&(r.targetKind==='llm'||r.targetKind==='model');
  const filtered=allRows.filter(r=>{
    if(r.diagnostic){ if(f.component||f.branch||f.model) return false; return true; }
    if(f.component&&r.sourceId!==f.component&&r.targetId!==f.component) return false;
    if(f.branch&&r.branchId!==f.branch) return false;
    if(f.error&&r.outcome!=='error'&&r.status!=='failed') return false;
    if(f.model&&!isModelCall(r)) return false;
    return true;
  });
  const totalInteractions=allRows.filter(r=>!r.diagnostic).length;
  const shownInteractions=filtered.filter(r=>!r.diagnostic).length;
  let chtml='<div class="summary-filters">';
  chtml+='<label class="muted-small">Component <select id="chrono-component" aria-label="Filter chronological rows by component"><option value="">All components</option>'+componentOptions.map(id=>'<option value="'+escapeHtml(id)+'"'+(f.component===id?' selected':'')+'>'+escapeHtml(labels.get(id)||id)+'</option>').join('')+'</select></label>';
  chtml+='<label class="muted-small">Branch <select id="chrono-branch" aria-label="Filter chronological rows by branch"><option value="">All branches</option>'+branchOptions.map(id=>'<option value="'+escapeHtml(id)+'"'+(f.branch===id?' selected':'')+'>'+escapeHtml(id)+'</option>').join('')+'</select></label>';
  chtml+='<label class="summary-check"><input type="checkbox" data-chrono-filter="error"'+(f.error?' checked':'')+'> Errors only</label>';
  chtml+='<label class="summary-check"><input type="checkbox" data-chrono-filter="model"'+(f.model?' checked':'')+'> Model calls</label>';
  chtml+='</div>';
  chtml+='<div class="summary-meta"><span>'+shownInteractions+' of '+totalInteractions+' interactions</span><span>Observed order</span></div>';
  const traceNotice=traceState.run&&traceState.run.traceQuality&&traceState.run.traceQuality!=='full'?'<div class="hint summary-partial">Trace quality: '+escapeHtml(traceState.run.traceQuality)+'. Some events may be missing.</div>':'';
  const limit=chronoLimit||100;
  const visible=filtered.slice(0,limit);
  let rowsHtml='';
  for(const r of visible) rowsHtml+=chronoRowHtml(r);
  chtml+=traceNotice+(rowsHtml||'<div class="muted-small">No interactions match these filters.</div>');
  if(filtered.length>visible.length) chtml+='<button type="button" class="secondary" id="chrono-load-more" data-chrono-more="1">Load more ('+(filtered.length-visible.length)+' remaining)</button>';
  chrono.innerHTML=chtml;
}
let usageLimit=100,simState=null,simInitKey='';
function fmtUsd(v){if(v===null||v===undefined||!isFinite(v))return 'unavailable';if(v===0)return '$0';const a=Math.abs(v);const sign=v<0?'-':'';if(a<0.000001)return sign+'<$0.000001';if(a<0.01)return sign+'$'+a.toFixed(6);if(a<1)return sign+'$'+a.toFixed(4);return sign+'$'+a.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:4});}
function usageValue(v){return v===null||v===undefined?'Not reported':escapeHtml(Number(v).toLocaleString());}
function renderUsage(){
  document.getElementById('tab-usage')?.classList.toggle('preview-usage',previewKey==='capstone');
  const summaryEl=document.getElementById('usage-summary');
  const modelsEl=document.getElementById('usage-models');
  const costEl=document.getElementById('usage-cost');
  const u=traceState.usageSummary;
  if(previewKey==='capstone'){
    if(summaryEl)summaryEl.innerHTML='<div class="eyebrow">RUN-LEVEL RESOURCE USAGE</div><div class="usage-metrics">'+[['Total tokens','2,500',''],['Estimated LLM cost','$0.00900','USD · synthetic rates'],['LLM invocations','2','2 attempts'],['Reasoning tokens','300','Included in output']].map(([label,value,detail])=>'<div class="usage-metric"><small>'+label+'</small><strong>'+value+'</strong><small>'+detail+'</small></div>').join('')+'</div><small class="usage-footnote">Usage coverage: 2 / 2 attempts reported · illustrative fixture</small>';
    if(modelsEl)modelsEl.innerHTML='<div class="rule"></div><h3 class="usage-heading">Model invocations</h3>'+[['1','Tool selection','1,000','$0.00396'],['2','Response generation','1,500','$0.00504']].map(([n,title,tokens,cost])=>'<button type="button" class="usage-call" data-usage-call="'+n+'"><span class="grow"><strong>LLM · Call #'+n+'</strong><small>'+title+'</small></span><span class="usage-values"><b>'+tokens+'</b><small>'+cost+'</small></span><span aria-hidden="true">›</span></button>').join('');
    if(costEl)costEl.innerHTML='<small class="usage-footnote">Reference rates: synthetic test fixture, not actual model pricing or invoice.</small>';
    return;
  }
  if(!u||!Array.isArray(u.attempts)){
    if(summaryEl)summaryEl.textContent='No usage captured for this run yet.';
    if(modelsEl)modelsEl.innerHTML='';
    if(costEl)costEl.textContent='Estimated LLM cost unavailable until usage is reported and priced.';
    return;
  }
  const dataQuality=(u.dataQuality||[]).map(x=>'<li>'+escapeHtml(x)+'</li>').join('');
  const missing=Object.entries(u.missingFieldCounts||{}).filter(([,n])=>n>0).map(([k,n])=>escapeHtml(k)+': '+n+' attempt'+(n===1?'':'s')).join(' · ');
  const costText=u.costStatus==='complete'?fmtUsd(u.totalCostUsd):u.costStatus==='partial'?'unavailable · partial subtotal '+fmtUsd(u.knownCostUsd)+' ('+u.pricedAttempts+' of '+u.attemptsWithUsage+' reporting attempts priced'+(u.unattributedAttempts?'; '+u.unattributedAttempts+' attempt'+(u.unattributedAttempts===1?'':'s')+' reported no usage':'')+')':u.costStatus==='unavailable'?'unavailable':'not applicable';
  if(summaryEl)summaryEl.innerHTML='<div class="eyebrow">RUN-LEVEL RESOURCE USAGE</div><div class="usage-metrics">'+[
    ['Total tokens',usageValue(u.totalTokens),'known fields only'],
    ['Input tokens',usageValue(u.inputTokens),''],
    ['Output tokens',usageValue(u.outputTokens),'includes reasoning where reported'],
    ['Reasoning (subset of output)',usageValue(u.reasoningTokens),''],
    ['Cached read (subset of input)',usageValue(u.cachedReadTokens),''],
    ['Cache write',usageValue(u.cacheWriteTokens),''],
  ].map(([label,value,detail])=>'<div class="usage-metric"><small>'+label+'</small><strong>'+value+'</strong><small>'+escapeHtml(detail)+'</small></div>').join('')+'</div>'
    +'<small>Usage coverage: '+escapeHtml(u.coverage)+' · '+u.logicalCalls+' logical LLM call'+(u.logicalCalls===1?'':'s')+' · '+u.totalAttempts+' attempt'+(u.totalAttempts===1?'':'s')+'</small>'
    +(missing?'<small class="usage-footnote">Not reported (missing data is not zero): '+missing+'</small>':'')
    +(dataQuality?'<ul class="usage-issues">'+dataQuality+'</ul>':'');
  if(modelsEl){
    let html='<div class="rule"></div><h3 class="usage-heading">Models and attempts</h3>';
    for(const key of Object.keys(u.byModel||{})){
      const m=u.byModel[key];
      const cost=m.costStatus==='complete'?fmtUsd(m.knownCostUsd):m.costStatus==='partial'?'partial subtotal '+fmtUsd(m.knownCostUsd)+' · '+(m.attempts-m.pricedAttempts)+' unpriced':'unavailable';
      html+='<div class="summary-row"><strong>'+escapeHtml(m.model)+'</strong> ('+escapeHtml(m.provider)+') - '+m.attempts+' attempt'+(m.attempts===1?'':'s')+', '+m.pricedAttempts+' priced · '+m.inputTokens.toLocaleString()+' in / '+m.outputTokens.toLocaleString()+' out / '+m.totalTokens.toLocaleString()+' total · cost: '+escapeHtml(cost)+'</div>';
    }
    if(!Object.keys(u.byModel||{}).length)html+='<div class="muted-small">No model usage reported.</div>';
    html+='<h3 class="usage-heading">Attempt details</h3>';
    if(!u.attempts.length)html+='<div class="muted-small">No attempt reported token usage.</div>';
    const shown=u.attempts.slice(0,usageLimit);
    for(const a of shown){
      const issues=(a.qualityIssues||[]).map(x=>'<li>'+escapeHtml(x)+'</li>').join('');
      const pricing=a.pricing?'<small>Rate: registry '+escapeHtml(a.pricing.registryVersion)+' · as of '+escapeHtml(a.pricing.asOf)+' · tier '+escapeHtml(a.pricing.tier)+' · '+escapeHtml(a.pricing.modality)+(a.pricing.fixture?' · fixture rate':'')+' · <a href="'+escapeHtml(a.pricing.sourceUrl)+'" target="_blank" rel="noopener noreferrer">source</a></small>':'';
      const cost=a.costStatus==='priced'?fmtUsd(a.costUsd):a.costStatus==='zero_local'?'$0 · local provider, no token charge':'unavailable'+(a.costReason?' — '+escapeHtml(a.costReason):'');
      html+='<details class="usage-attempt"><summary><strong>'+escapeHtml(a.provider)+' / '+escapeHtml(a.model)+'</strong> · attempt '+escapeHtml(String(a.attemptId).slice(0,8))+' · '+escapeHtml(a.completeness)+' · '+escapeHtml(a.source)+' · cost '+cost+'</summary>'
        +'<div class="usage-detail">'
        +'<small>Requested model: '+escapeHtml(a.requestedModel||a.model)+'</small>'
        +(a.requestId?'<small>Request ID: '+escapeHtml(a.requestId)+'</small>':'')
        +'<small>Input: '+usageValue(a.inputTokens)+' · Output: '+usageValue(a.outputTokens)+' · Reasoning (subset): '+usageValue(a.reasoningTokens)+' · Cached read (subset): '+usageValue(a.cachedReadTokens)+' · Cache write: '+usageValue(a.cacheWriteTokens)+' · Total: '+usageValue(a.totalTokens)+(a.totalDerived?' (derived from input + output)':'')+'</small>'
        +(a.durationMs!==undefined?'<small>Latency: '+escapeHtml(fmtDuration(a.durationMs))+'</small>':'')
        +'<small>Usage revision: '+a.revision+' · Pricing tier: '+escapeHtml(a.pricingTier)+' · Modality: '+escapeHtml(a.modality)+'</small>'
        +'<small>Cost: '+cost+(a.uncachedAssumption?' · assumes uncached input where cache counts were not reported':'')+'</small>'
        +pricing
        +((a.missingFields||[]).length?'<small>Not reported: '+escapeHtml(a.missingFields.join(', '))+'</small>':'')
        +(issues?'<ul class="usage-issues">'+issues+'</ul>':'')
        +'</div></details>';
    }
    if(u.attempts.length>shown.length)html+='<button type="button" class="secondary" data-usage-more="1">Show more attempts ('+(u.attempts.length-shown.length)+' remaining)</button>';
    modelsEl.innerHTML=html;
  }
  if(costEl)costEl.innerHTML='<div><small>Estimated LLM cost (USD): <strong>'+escapeHtml(costText)+'</strong></small></div><small class="usage-footnote">'+escapeHtml(u.costProvenance||'')+' Rates apply only to exact provider, model, tier and modality matches. Provider invoices may differ due to discounts, tiers, tools, subscriptions and other charges. Infrastructure costs are excluded.</small>';
}
function simRegistry(){return traceState.pricing&&Array.isArray(traceState.pricing.entries)?traceState.pricing:{registryVersion:'unavailable',currency:'USD',entries:[]};}
function simObservedRequestInfo(){
  const model=summaryModel(traceState.events||[],traceState.run);
  if(model.userRequest&&!model.finalResponse)return {confirmed:true,count:1,note:'One observed user request captured in this run.'};
  if(model.userRequest&&model.finalResponse)return {confirmed:true,count:1,note:'One observed user request and final response captured in this run.'};
  return {confirmed:false,count:0,note:'The selected run does not confirm the number of user requests. Enter an observed request count to copy usage, or use Custom workload.'};
}
function simEnsureState(){
  const registry=simRegistry();
  const runKey=(traceState.run?.runId||'none');
  const key=(previewKey||'actual')+':'+runKey+':'+registry.registryVersion;
  if(!simState||simInitKey!==key){
    simInitKey=key;
    const observed=simObservedRequestInfo();
    simState={scenario:'baseline',mode:'custom',observedRequests:observed.confirmed?1:0,observedNote:observed.note,baseline:defaultScenario('baseline',registry),optimized:defaultScenario('optimized',registry),hypothesis:'',evaluationNotes:'',exportStatus:''};
    if(observed.confirmed){const rows=observedScenarioRows(traceState.usageSummary,registry,1);simState.copyObservedNote=rows.note;}
  }
}
function simScenario(){return simState[simState.scenario];}
function simInputValue(value){return typeof value==='number'&&isFinite(value)?String(value):'';}
function simRowOptions(registry,row){
  const entries=Array.isArray(registry.entries)?registry.entries:[];
  const options=entries.map((e,i)=>({value:e.provider+'|'+(e.tier||'standard')+'|'+(e.modality||'text')+'|'+e.modelId,label:e.provider+' / '+e.modelId+' ('+(e.tier||'standard')+', '+(e.modality||'text')+')'+(e.fixture?' · fixture rate':'')}));
  const currentValue=row.provider+'|'+(row.tier||'standard')+'|'+(row.modality||'text')+'|'+row.modelId;
  if(!options.some(o=>o.value===currentValue))options.unshift({value:currentValue,label:row.provider+' / '+row.modelId+' (rate unavailable)'});
  return options.map(o=>'<option value="'+escapeHtml(o.value)+'"'+(o.value===currentValue?' selected':'')+'>'+escapeHtml(o.label)+'</option>').join('');
}
function simScenarioHtml(scenario,registry,isActive){
  let html='<div class="sim-scenario" data-scenario="'+scenario.id+'"'+(isActive?'':' hidden')+'>';
  html+='<div class="sim-grid">'
    +'<label>Daily active users <input type="number" min="0" step="1" data-sim-field="dailyActiveUsers" value="'+simInputValue(scenario.workload.dailyActiveUsers)+'"></label>'
    +'<label>Requests / user / day <input type="number" min="0" step="0.1" data-sim-field="requestsPerUserPerDay" value="'+simInputValue(scenario.workload.requestsPerUserPerDay)+'"></label>'
    +'<label>Days per month <input type="number" min="1" max="31" step="1" data-sim-field="daysPerMonth" value="'+simInputValue(scenario.workload.daysPerMonth)+'"></label>'
    +'<label>Other monthly costs (USD, excluded unless entered) <input type="number" min="0" step="0.01" data-sim-field="otherMonthlyCostUsd" value="'+simInputValue(scenario.workload.otherMonthlyCostUsd)+'"></label>'
    +'</div>';
  html+='<div class="sim-rows">';
  scenario.rows.forEach((row,index)=>{
    html+='<div class="sim-row" data-row-index="'+index+'">'
      +'<div class="sim-row-head"><strong>Row '+(index+1)+'</strong>'+(scenario.rows.length>1?'<button type="button" class="secondary" data-sim-remove-row="'+index+'">Remove</button>':'')+'</div>'
      +'<label>Role label <input type="text" maxlength="80" data-sim-row-field="role" value="'+escapeHtml(row.role)+'"></label>'
      +'<label>Model / rate entry <select data-sim-row-field="model">'+simRowOptions(registry,row)+'</select></label>'
      +'<div class="sim-grid">'
      +'<label>Logical calls / request <input type="number" min="0" step="0.1" data-sim-row-field="logicalCallsPerRequest" value="'+simInputValue(row.logicalCallsPerRequest)+'"></label>'
      +'<label>Extra attempts / call <input type="number" min="0" step="0.1" data-sim-row-field="extraAttemptsPerLogicalCall" value="'+simInputValue(row.extraAttemptsPerLogicalCall)+'"></label>'
      +'<label>Avg input tokens / attempt <input type="number" min="0" data-sim-row-field="avgInputTokensPerAttempt" value="'+simInputValue(row.avgInputTokensPerAttempt)+'"></label>'
      +'<label>Avg output tokens / attempt <input type="number" min="0" data-sim-row-field="avgOutputTokensPerAttempt" value="'+simInputValue(row.avgOutputTokensPerAttempt)+'"></label>'
      +'<label>Cached read share % <input type="number" min="0" max="100" step="0.1" data-sim-row-field="cachedReadSharePct" value="'+simInputValue(row.cachedReadSharePct)+'"></label>'
      +'<label>Cache write share % <input type="number" min="0" max="100" step="0.1" data-sim-row-field="cacheWriteSharePct" value="'+simInputValue(row.cacheWriteSharePct)+'"></label>'
      +'</div></div>';
  });
  html+='</div><button type="button" class="secondary" data-sim-add-row="1">Add model row</button></div>';
  return html;
}
function simObservedHtml(u){
  if(!u||!Array.isArray(u.attempts)||u.attemptsWithUsage===0)return '<div class="sim-block"><h4>Observed lab usage</h4><p class="muted-small">No observed model usage was reported by the selected run. Custom workload still works.</p></div>';
  let html='<div class="sim-block"><h4>Observed lab usage <small class="muted">· immutable, from selected run</small></h4><p class="muted-small">Coverage: '+escapeHtml(u.coverage)+' · total tokens '+usageValue(u.totalTokens)+' · estimated cost '+(u.costStatus==='complete'?fmtUsd(u.totalCostUsd):u.costStatus==='partial'?'partial '+fmtUsd(u.knownCostUsd):'unavailable')+'</p><ul class="sim-observed-list">';
  for(const key of Object.keys(u.byModel||{})){
    const m=u.byModel[key];
    html+='<li>'+escapeHtml(m.provider)+' / '+escapeHtml(m.model)+' · '+m.attempts+' attempt'+(m.attempts===1?'':'s')+' · '+m.inputTokens.toLocaleString()+' in / '+m.outputTokens.toLocaleString()+' out</li>';
  }
  html+='</ul></div>';
  return html;
}
function renderSimulator(){
  const el=document.getElementById('simulator'); if(!el) return;
  if(!simulatorEnabled&&previewKey!=='capstone'){ el.hidden=true; return; }
  el.hidden=false;
  if(previewKey==='capstone'){
    if(el.dataset.mode==='preview')return;
    el.dataset.mode='preview';el.dataset.initialized='1';
    el.innerHTML='<div class="sim-title"><h3>▦ &nbsp; Enterprise Simulator</h3><small>Capstone only · synthetic preview</small></div><div class="sim-hint">Synthetic design preview. Editable assumptions, not measured usage or industry benchmarks.</div><div class="sim-switch"><button type="button" class="active" data-sim-preview-mode="baseline">Baseline</button><button type="button" data-sim-preview-mode="optimized">Optimized</button></div><div class="sim-grid">'
      +'<label>Daily active users <input type="number" id="sim-users" value="1000" min="0"></label>'
      +'<label>Requests / user / day <input type="number" id="sim-req" value="5" min="0" step="0.1"></label>'
      +'<label>Days per month <input type="number" id="sim-days" value="30" min="1" max="31"></label>'
      +'<label>LLM calls / request <input type="number" id="sim-calls" value="6" min="0" step="0.1"></label>'
      +'<label>Avg input tokens / call <input type="number" id="sim-in" value="4000" min="0"></label>'
      +'<label>Avg output tokens / call <input type="number" id="sim-out" value="1000" min="0"></label>'
      +'<input type="hidden" id="sim-extra" value="0"><input type="hidden" id="sim-ratein" value="2"><input type="hidden" id="sim-rateout" value="10"></div>'
      +'<small class="usage-footnote">Synthetic reference: $2/M input · $10/M output · no caching or retries</small><div id="sim-result" class="sim-result current"></div><small class="usage-footnote">Excludes infrastructure, external APIs and taxes. Production rates must be verified.</small>';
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
      const llmPerRequest=attemptsPerRequest*costPerAttempt;
      const res=document.getElementById('sim-result');
      if(res) res.innerHTML='<small>ESTIMATED MONTHLY LLM COST</small><strong>$'+llmMonthly.toLocaleString(undefined,{maximumFractionDigits:2})+'</strong><p><span>Monthly requests</span><b>'+monthlyRequests.toLocaleString()+'</b></p><p><span>Monthly model calls</span><b>'+monthlyAttempts.toLocaleString()+'</b></p><p><span>Cost / request</span><b>$'+llmPerRequest.toFixed(3)+'</b></p>';
    };
    el.querySelectorAll('input[type="number"]').forEach(input=>input.addEventListener('input',calc));
    el.querySelectorAll('button[data-sim-preview-mode]').forEach(button=>button.addEventListener('click',()=>{el.querySelectorAll('button[data-sim-preview-mode]').forEach(x=>x.classList.remove('active'));button.classList.add('active');document.getElementById('sim-calls').value=button.dataset.simPreviewMode==='optimized'?'5':'6';document.getElementById('sim-in').value=button.dataset.simPreviewMode==='optimized'?'2500':'4000';calc();}));
    calc();
    return;
  }
  el.dataset.mode='actual';
  simEnsureState();
  const registry=simRegistry();
  const observedInfo=simObservedRequestInfo();
  el.innerHTML='<h3>Enterprise Simulator <small class="muted">· Capstone only</small></h3><p class="muted">Observed lab usage below is immutable. Production assumptions are editable estimates. Projected cost is calculated scenario output, not measured usage or a provider invoice.</p>'
    +simObservedHtml(traceState.usageSummary)
    +'<div class="sim-mode"><button type="button" class="secondary'+(simState.mode==='custom'?' active':'')+'" data-sim-usemode="custom" aria-pressed="'+(simState.mode==='custom')+'">Custom workload</button><button type="button" class="secondary'+(simState.mode==='observed'?' active':'')+'" data-sim-usemode="observed" aria-pressed="'+(simState.mode==='observed')+'"'+((!traceState.usageSummary||traceState.usageSummary.attemptsWithUsage===0)?' disabled':'')+'>From selected run</button></div>'
    +(simState.mode==='observed'?'<div class="sim-hint"><label>Observed request count <input type="number" min="1" step="1" id="sim-observed-requests" value="'+simInputValue(simState.observedRequests)+'"></label><p class="muted-small">'+escapeHtml(observedInfo.note)+'</p><button type="button" class="secondary" id="sim-apply-observed">Copy observed run usage into '+(simState.scenario==='optimized'?'Optimized':'Baseline')+' rows</button><p class="muted-small">'+escapeHtml(simState.copyObservedNote||'')+'</p></div>':'')
    +'<div class="sim-switch"><button type="button" class="'+(simState.scenario==='baseline'?'active':'')+'" data-sim-scenario="baseline">Baseline</button><button type="button" class="'+(simState.scenario==='optimized'?'active':'')+'" data-sim-scenario="optimized">Optimized</button></div>'
    +simScenarioHtml(simState.baseline,registry,simState.scenario==='baseline')
    +simScenarioHtml(simState.optimized,registry,simState.scenario==='optimized')
    +'<div id="sim-validation" class="sim-errors"></div>'
    +'<div id="sim-result" class="sim-result current"></div>'
    +'<div id="sim-compare" class="inspector"></div>'
    +'<h4>Reflection notes (included in export)</h4>'
    +'<label class="sim-notes">Optimization hypothesis <textarea id="sim-hypothesis" rows="3" maxlength="4000">'+escapeHtml(simState.hypothesis)+'</textarea></label>'
    +'<label class="sim-notes">Quality and evaluation notes <textarea id="sim-evaluation" rows="3" maxlength="4000">'+escapeHtml(simState.evaluationNotes)+'</textarea></label>'
    +'<div class="sim-export"><button type="button" class="secondary" data-sim-export="copy">Copy Markdown report</button><button type="button" class="secondary" data-sim-export="save">Export Markdown file</button><span id="sim-export-status" class="muted-small">'+escapeHtml(simState.exportStatus||'')+'</span></div>'
    +'<small class="usage-footnote">Excludes infrastructure, external APIs, taxes and provider discounts unless entered as other monthly costs. Rates come from the local versioned pricing registry; unknown rates stay unavailable. No live provider calls, load tests or billing occur here.</small>';
  const syncOutput=()=>{
    const baseScenario=simState.baseline,optScenario=simState.optimized;
    const baseResult=computeScenario(baseScenario,registry);
    const optResult=computeScenario(optScenario,registry);
    const comparison=compareScenarios(baseResult,optResult,baseScenario,optScenario);
    const activeResult=simState.scenario==='optimized'?optResult:baseResult;
    const activeScenario=simState.scenario==='optimized'?optScenario:baseScenario;
    const validation=document.getElementById('sim-validation');
    if(validation)validation.innerHTML=(activeResult.valid?'':'<ul>'+activeResult.errors.slice(0,10).map(e=>'<li>'+escapeHtml(e.message)+'</li>').join('')+'</ul>')+(optResult.valid?'':'<p class="muted-small">Optimized scenario has '+optResult.errors.length+' input error'+(optResult.errors.length===1?'':'s')+'.</p>');
    const res=document.getElementById('sim-result');
    if(res){
      if(!activeResult.valid){res.innerHTML='<small>PROJECTED COST</small><strong>Unavailable</strong><p>Fix the highlighted assumption errors to calculate.</p>';}
      else{
        const monthly=activeResult.llmMonthlyUsd===null?(activeResult.costStatus==='partial'?'partial subtotal '+fmtUsd(activeResult.knownLlmMonthlyUsd):'unavailable'):fmtUsd(activeResult.llmMonthlyUsd);
        let rows='<div class="sim-result-rows">';
        for(const row of activeResult.rows){
          rows+='<p><span>'+escapeHtml(row.role)+' · '+escapeHtml(row.provider)+' / '+escapeHtml(row.modelId)+'</span><b>'+(row.monthlyCostUsd===null?(row.costStatus==='zero_local'?'$0 local · no token charge':'unavailable'):fmtUsd(row.monthlyCostUsd))+'</b></p>';
        }
        rows+='</div>';
        res.innerHTML='<small>PROJECTED MONTHLY LLM COST · '+escapeHtml(activeResult.label.toUpperCase())+'</small><strong>'+escapeHtml(monthly)+'</strong>'+rows
          +'<p><span>Projected monthly requests</span><b>'+activeResult.monthlyRequests.toLocaleString()+'</b></p>'
          +'<p><span>Projected monthly model attempts</span><b>'+activeResult.monthlyAttempts.toLocaleString()+'</b></p>'
          +'<p><span>Projected monthly input / output tokens</span><b>'+(activeResult.tokenTotals.inputTokens===null||activeResult.tokenTotals.outputTokens===null?'unavailable':activeResult.tokenTotals.inputTokens.toLocaleString()+' / '+activeResult.tokenTotals.outputTokens.toLocaleString())+'</b></p>'
          +'<p><span>Cost per request (LLM)</span><b>'+(activeResult.llmPerRequestUsd===null?'unavailable':fmtUsd(activeResult.llmPerRequestUsd))+'</b></p>'
          +'<p><span>Daily (LLM)</span><b>'+(activeResult.llmDailyUsd===null?'unavailable':fmtUsd(activeResult.llmDailyUsd))+'</b></p>'
          +'<p><span>Annual (LLM, 12 equal months)</span><b>'+(activeResult.llmAnnualUsd===null?'unavailable':fmtUsd(activeResult.llmAnnualUsd))+'</b></p>'
          +'<p><span>Other monthly costs</span><b>'+fmtUsd(activeResult.otherMonthlyCostUsd)+'</b></p>'
          +'<p><span>Estimated total monthly (LLM + other)</span><b>'+(activeResult.estimatedTotalMonthlyUsd===null?'unavailable':fmtUsd(activeResult.estimatedTotalMonthlyUsd))+'</b></p>'
          +'<small class="usage-footnote">Projected cost status: '+escapeHtml(activeResult.costStatus)+' · registry '+escapeHtml(registry.registryVersion)+'</small>';
      }
    }
    const cmp=document.getElementById('sim-compare');
    if(cmp){
      const savings=comparison.savingsMonthlyUsd===null?'unavailable':fmtUsd(comparison.savingsMonthlyUsd);
      const percent=comparison.savingsPercent===null?'not defined':comparison.savingsPercent.toFixed(2)+'%';
      const rateNotes=Array.from(new Set([...baseResult.rows,...optResult.rows].filter(r=>r.pricing).map(r=>'{0} · as of {1} · {2}'.replace('{0}',r.pricing.registryVersion).replace('{1}',r.pricing.asOf).replace('{2}',r.pricing.sourceUrl))));
      cmp.innerHTML='<h4>Baseline vs Optimized comparison</h4><p><span>Baseline total monthly</span><b>'+(baseResult.estimatedTotalMonthlyUsd===null?'unavailable':fmtUsd(baseResult.estimatedTotalMonthlyUsd))+'</b></p><p><span>Optimized total monthly</span><b>'+(optResult.estimatedTotalMonthlyUsd===null?'unavailable':fmtUsd(optResult.estimatedTotalMonthlyUsd))+'</b></p><p><span>Projected monthly savings</span><b>'+savings+'</b></p><p><span>Projected savings percentage</span><b>'+percent+'</b></p>'
        +'<p class="muted-small">'+escapeHtml(comparison.workloadNote)+' '+escapeHtml(comparison.pricingNote)+'</p>'
        +(comparison.notes.length?'<ul>'+comparison.notes.map(n=>'<li>'+escapeHtml(n)+'</li>').join('')+'</ul>':'')
        +(rateNotes.length?'<small class="usage-footnote">Rates used: '+rateNotes.map(escapeHtml).join(' · ')+'</small>':'');
    }
  };
  const markExportDone=message=>{simState.exportStatus=message||'';const statusEl=document.getElementById('sim-export-status');if(statusEl)statusEl.textContent=message||'';};
  el.querySelectorAll('button[data-sim-scenario]').forEach(button=>button.addEventListener('click',()=>{simState.scenario=button.dataset.simScenario;el.dataset.mode='';renderSimulator();}));
  el.querySelectorAll('button[data-sim-usemode]').forEach(button=>button.addEventListener('click',()=>{simState.mode=button.dataset.simUsemode;if(simState.mode==='observed'){simState.observedRequests=simState.observedRequests|| (observedInfo.confirmed?1:0);}el.dataset.mode='';renderSimulator();}));
  el.querySelectorAll('input[data-sim-field], input[data-sim-row-field], input[data-sim-row-field], select[data-sim-row-field], textarea#sim-hypothesis, textarea#sim-evaluation').forEach(input=>{
    const handler=()=>{
      if(input.id==='sim-hypothesis'){simState.hypothesis=input.value;return;}
      if(input.id==='sim-evaluation'){simState.evaluationNotes=input.value;return;}
      const scenarioEl=input.closest('.sim-scenario');
      const scenario=scenarioEl?simState[scenarioEl.dataset.scenario]:null;
      if(!scenario)return;
      if(input.dataset.simField){
        scenario.workload[input.dataset.simField]=input.value===''?NaN:Number(input.value);
      }else if(input.dataset.simRowField){
        const rowEl=input.closest('.sim-row');if(!rowEl)return;
        const row=scenario.rows[Number(rowEl.dataset.rowIndex)];if(!row)return;
        const field=input.dataset.simRowField;
        if(field==='role'){row.role=input.value;return;}
        if(field==='model'){const parts=String(input.value).split('|');if(parts.length>=4){const modelId=parts.slice(3).join('|');row.provider=parts[0];row.tier=parts[1];row.modality=parts[2];row.modelId=modelId;}syncOutput();return;}
        row[field]=input.value===''?NaN:Number(input.value);
      }
      syncOutput();
    };
    input.addEventListener('input',handler);input.addEventListener('change',handler);
  });
  el.querySelectorAll('button[data-sim-add-row]').forEach(button=>button.addEventListener('click',()=>{
    const scenario=simScenario();if(scenario.rows.length>=20)return;
    const template=scenario.rows[scenario.rows.length-1];
    scenario.rows.push({...template,id:'row-'+Date.now()+'-'+scenario.rows.length,role:'Additional model'});
    el.dataset.mode='';renderSimulator();
  }));
  el.querySelectorAll('button[data-sim-remove-row]').forEach(button=>button.addEventListener('click',()=>{
    const scenario=simScenario();if(scenario.rows.length<=1)return;
    scenario.rows.splice(Number(button.dataset.simRemoveRow),1);
    el.dataset.mode='';renderSimulator();
  }));
  const applyObserved=document.getElementById('sim-apply-observed');if(applyObserved)applyObserved.addEventListener('click',()=>{
    const input=document.getElementById('sim-observed-requests');const count=input?Number(input.value):0;simState.observedRequests=count;
    const result=observedScenarioRows(traceState.usageSummary,registry,count);simState.copyObservedNote=result.note;
    if(result.rows.length){simScenario().rows=result.rows;el.dataset.mode='';renderSimulator();}
  });
  el.querySelectorAll('button[data-sim-export]').forEach(button=>button.addEventListener('click',()=>{
    const input={projectId:undefined,runId:traceState.run?.runId,baseline:simState.baseline,optimized:simState.optimized,hypothesis:simState.hypothesis,evaluationNotes:simState.evaluationNotes};
    markExportDone(button.dataset.simExport==='copy'?'Copying report…':'Requesting export location…');
    api.postMessage({type:'simulatorExport',lessonId:${JSON.stringify(lesson.id)},format:button.dataset.simExport,input});
  }));
  syncOutput();
}

const _renderTrace2=renderTrace;
renderTrace=function(){_renderTrace2();renderSummary();renderUsage();renderSimulator();};
document.addEventListener('click',e=>{const t=e.target;if(t instanceof Element&&t.closest('button[data-usage-more]')){usageLimit+=100;renderUsage();}},true);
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
  constructor(private readonly onAction: (action: string, lessonId: string) => Promise<void>, private readonly onVideo: (url: string, lessonId: string) => Promise<void>, private assetRoot?: string) {}
  setAssetRoot(root: string): void {
    this.assetRoot = root;
    if (this.view) this.view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(root)] };
  }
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
