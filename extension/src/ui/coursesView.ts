import { Course } from '../content/catalogue';
import { CourseProgress, LessonStatus, completionPercentage, lessonProgress } from '../progress/progress';

export interface CoursesViewOptions { selectedLessonId?: string; sectionOpen: boolean; expanded: Record<string, boolean> }
const escape = (value: string): string => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const statusLabel: Record<LessonStatus, string> = { notStarted: 'Not started', inProgress: 'In progress', completed: 'Completed' };
const emptyProgress = (course: Course): CourseProgress => ({ schemaVersion: 1, courseId: course.id, courseVersion: course.version, projectId: '', lessons: {} });

export function lessonLabel(lesson: { title: string }): { number: string; title: string } {
  const match = /^(\d+[a-z]?)\s+(.+)$/i.exec(lesson.title.trim());
  return match ? { number: match[1], title: match[2] } : { number: '', title: lesson.title };
}

function stateIcon(status: LessonStatus): string {
  if (status === 'completed') return '<svg width="17" height="17" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="7" fill="url(#doneGrad)"/><path d="M5.7 9.3l2.2 2.2 4.4-4.6" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (status === 'inProgress') return '<svg width="17" height="17" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="6.3" stroke="currentColor" stroke-opacity=".28" stroke-width="1.8"/><path d="M9 2.7a6.3 6.3 0 1 1-6.1 7.9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle class="pulse" cx="9" cy="9" r="1.9" fill="currentColor"/></svg>';
  return '<svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="9" cy="9" r="6.3" stroke-dasharray="2.2 2.5"/></svg>';
}
const PLAY = '<svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.6 2.2l6.2 3.8-6.2 3.8z" fill="currentColor"/></svg>';
const OPTIONAL = '<span class="opt" title="Optional lesson: not counted in course progress" aria-label="Optional lesson"><svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3 9l2.6-2.6v5.2zM15 9l-2.6-2.6v5.2z"/><path d="M6.5 9h5" stroke-linecap="round"/></svg></span>';

export function renderCoursesHtml(courses: Course[], progress: CourseProgress | undefined, options: CoursesViewOptions, nonce: string): string {
  const percents = new Set<number>();
  const cards = courses.map(course => {
    const record = progress && progress.courseId === course.id ? progress : emptyProgress(course);
    const percent = completionPercentage(course, record);
    percents.add(percent);
    const required = course.lessons.filter(l => !l.run?.requiresEmbedding);
    const done = required.filter(l => lessonProgress(record, l).status === 'completed').length;
    const open = options.expanded[course.id] !== false;
    const rows = course.lessons.map(lesson => {
      const status = lessonProgress(record, lesson).status;
      const { number, title } = lessonLabel(lesson);
      const optional = lesson.run?.requiresEmbedding === true;
      const selected = options.selectedLessonId === lesson.id;
      const chip = status === 'completed' ? '<span class="chip green">Done</span>' : status === 'inProgress' ? '<span class="chip amber">In progress</span>' : '';
      const play = lesson.run ? `<button class="play" data-play="${escape(lesson.id)}" title="Run lesson" aria-label="Run lesson ${escape(title)}">${PLAY}</button>` : '';
      return `<li class="lesson is-${status}${selected ? ' is-selected' : ''}" data-lesson="${escape(lesson.id)}" role="button" tabindex="0" aria-label="${escape(`${number} ${title}, ${statusLabel[status]}`)}" aria-pressed="${selected}"><span class="state ${status}" aria-hidden="true">${stateIcon(status)}</span><span class="num">${escape(number)}</span><span class="title">${escape(title)}</span>${optional ? OPTIONAL : ''}${chip}${play}</li>`;
    }).join('');
    return `<section class="course${open ? '' : ' is-collapsed'}" aria-label="${escape(course.title)}"><button class="course-head" data-course="${escape(course.id)}" aria-expanded="${open}"><span class="chev" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg></span><span class="course-title">${escape(course.title)}</span><span class="ver">v${escape(course.version)}</span><span class="ring" aria-hidden="true"><svg viewBox="0 0 34 34"><circle class="track" cx="17" cy="17" r="12.5"/><circle class="bar" cx="17" cy="17" r="12.5" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - percent}"/></svg><span class="pct">${percent}%</span></span></button><div class="course-meta"><div class="track" role="progressbar" aria-label="${escape(course.title)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><div class="fill p${percent}"></div></div><span class="meta-text">${done} of ${required.length} done</span></div><ol class="lessons">${rows}</ol></section>`;
  }).join('');
  const percentCss = [...percents].map(p => `.fill.p${p}{width:${p}%}`).join('');
  const sectionOpen = options.sectionOpen;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';"><title>Viveka courses</title><style nonce="${nonce}">
  *{box-sizing:border-box}html,body{margin:0}body{font-family:var(--vscode-font-family,"Segoe UI",system-ui,sans-serif);font-size:var(--vscode-font-size,13px);background:var(--vscode-sideBar-background,#181818);color:var(--vscode-foreground,#cccccc);padding:4px 0 16px}
  body{--viveka-accent-1:#7c5cff;--viveka-accent-2:#22d3ee;--viveka-amber:#f5a524;--viveka-green:#34d399;--viveka-card:#1d1d24;--viveka-card-2:#1f2030;--viveka-chip:rgba(255,255,255,.07);--viveka-play-fg:#0b0c12;--viveka-shadow:0 10px 26px rgba(0,0,0,.35)}
  body.vscode-light{--viveka-accent-1:#6d4aff;--viveka-accent-2:#0ea5b7;--viveka-amber:#d97706;--viveka-green:#059669;--viveka-card:#ffffff;--viveka-card-2:#f3f2ff;--viveka-chip:rgba(15,15,30,.06);--viveka-play-fg:#ffffff;--viveka-shadow:0 10px 26px rgba(40,40,90,.12)}
  body.vscode-high-contrast,body.vscode-high-contrast-light{--viveka-shadow:none}
  svg{display:block}.defs{position:absolute;width:0;height:0}
  .icon-btn{width:26px;height:26px;border:0;border-radius:8px;background:transparent;color:var(--vscode-foreground);display:grid;place-items:center;cursor:pointer;opacity:.85;transition:background .15s,opacity .15s,transform .15s}
  .icon-btn:hover{background:var(--vscode-list-hoverBackground);opacity:1}.icon-btn:active{transform:scale(.94)}
  .icon-btn:focus-visible,.lesson:focus-visible,.play:focus-visible,.course-head:focus-visible,.section-title:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:-2px}
  .section-head{display:flex;align-items:center;justify-content:space-between;padding:2px 8px 8px 8px}
  .section-title{display:flex;align-items:center;gap:6px;border:0;background:transparent;color:var(--vscode-foreground);font:inherit;font-weight:700;font-size:12px;letter-spacing:.09em;text-transform:uppercase;cursor:pointer;padding:4px 6px;border-radius:8px}
  .section-title:hover{background:var(--vscode-list-hoverBackground)}
  .section-title .chev{transition:transform .2s ease}
  .section-title[aria-expanded="false"] .chev{transform:rotate(-90deg)}
  body.is-section-collapsed #coursesBody{display:none}
  .course{margin:0 8px 8px;border-radius:14px;background:linear-gradient(165deg,var(--viveka-card-2) 0%,var(--viveka-card) 46%);border:1px solid var(--vscode-panel-border,#2a2a31);box-shadow:var(--viveka-shadow);overflow:hidden;position:relative}
  .course::before{content:"";position:absolute;inset:0 0 auto 0;height:2px;background:linear-gradient(90deg,var(--viveka-accent-1),var(--viveka-accent-2));opacity:.9}
  .course-head{width:100%;display:flex;align-items:center;gap:8px;padding:13px 12px 9px 10px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
  .course-head .chev{color:var(--vscode-descriptionForeground,#8b8b96);transition:transform .2s ease;flex:none}
  .course-head[aria-expanded="false"] .chev{transform:rotate(-90deg)}
  .course-title{font-weight:650;font-size:13.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ver{flex:none;font-size:10.5px;font-weight:600;letter-spacing:.02em;padding:2px 7px;border-radius:999px;background:var(--viveka-chip);color:var(--vscode-descriptionForeground,#8b8b96)}
  .ring{flex:none;position:relative;width:34px;height:34px}.ring svg{width:34px;height:34px;transform:rotate(-90deg)}
  .ring .track{stroke:var(--viveka-chip);fill:none;stroke-width:3}
  .ring .bar{stroke:url(#ringGrad);fill:none;stroke-width:3;stroke-linecap:round}
  .ring .pct{position:absolute;inset:0;display:grid;place-items:center;font-size:9px;font-weight:700;letter-spacing:-.02em;color:var(--vscode-foreground)}
  .course-meta{display:flex;align-items:center;gap:8px;padding:0 12px 10px 30px;font-size:11px;color:var(--vscode-descriptionForeground,#8b8b96)}
  .course-meta .track{height:4px;border-radius:4px;flex:1;min-width:30px;background:var(--viveka-chip);overflow:hidden}
  .fill{height:100%;border-radius:4px;background:linear-gradient(90deg,var(--viveka-accent-1),var(--viveka-accent-2))}
  .meta-text{white-space:nowrap}
  .lessons{list-style:none;margin:0;padding:0 6px 8px}
  .lesson{position:relative;display:flex;align-items:center;gap:7px;min-height:30px;padding:4px 4px 4px 6px;border-radius:9px;cursor:pointer;transition:background .15s ease}
  .lesson:hover{background:var(--vscode-list-hoverBackground)}
  .lesson.is-selected{background:var(--vscode-list-activeSelectionBackground)}
  .lesson.is-selected::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:2.5px;border-radius:3px;background:linear-gradient(180deg,var(--viveka-accent-1),var(--viveka-accent-2))}
  .lesson .state{flex:none;width:17px;height:17px;display:grid;place-items:center}
  .lesson .num{flex:none;width:24px;font-size:10.5px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--vscode-descriptionForeground,#8b8b96);opacity:.85}
  .lesson .title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}
  .lesson.is-completed .title{color:var(--vscode-descriptionForeground,#8b8b96)}
  .lesson.is-selected .title{font-weight:600;color:var(--vscode-foreground)}
  .state.notStarted{color:var(--vscode-descriptionForeground,#8b8b96);opacity:.8}
  .state.inProgress{color:var(--viveka-amber)}
  .state.completed{color:var(--viveka-green)}
  .state .pulse{transform-origin:center;animation:pulse 1.8s ease-in-out infinite}
  @keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
  @media (prefers-reduced-motion:reduce){.state .pulse{animation:none}}
  .chip{flex:none;font-size:10px;font-weight:650;letter-spacing:.02em;padding:2px 7px;border-radius:999px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
  .chip.amber{color:var(--viveka-amber);background:color-mix(in srgb,var(--viveka-amber) 15%,transparent)}
  .chip.green{color:var(--viveka-green);background:color-mix(in srgb,var(--viveka-green) 15%,transparent)}
  .opt{flex:none;display:grid;place-items:center;width:16px;height:16px;color:var(--vscode-descriptionForeground,#8b8b96);opacity:.7}
  .play{flex:none;width:22px;height:22px;border:0;border-radius:50%;cursor:pointer;background:linear-gradient(135deg,var(--viveka-accent-1),var(--viveka-accent-2));color:var(--viveka-play-fg);display:grid;place-items:center;opacity:0;transform:scale(.8);pointer-events:none;transition:opacity .15s ease,transform .15s ease;box-shadow:0 3px 10px color-mix(in srgb,var(--viveka-accent-1) 45%,transparent)}
  .lesson:hover .play,.lesson:focus-within .play,.lesson.is-selected .play{opacity:1;transform:scale(1);pointer-events:auto}
  .lesson:hover .chip,.lesson:focus-within .chip,.lesson.is-selected .chip{opacity:0}
  .play:hover{transform:scale(1.1)!important}.play:active{transform:scale(.95)!important}
  .course.is-collapsed .lessons,.course.is-collapsed .course-meta{display:none}
  body.vscode-high-contrast .play,body.vscode-high-contrast-light .play{outline:1px solid var(--vscode-contrastBorder,currentColor)}
  ${percentCss}
  </style></head><body class="${sectionOpen ? '' : 'is-section-collapsed'}">
  <svg class="defs" width="0" height="0" aria-hidden="true"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient><linearGradient id="doneGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#059669"/></linearGradient></defs></svg>
  <div class="section-head"><button class="section-title" id="sectionToggle" aria-expanded="${sectionOpen}"><span class="chev" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg></span>Courses</button></div>
  <div id="coursesBody">${cards || '<p class="course-meta">No courses available.</p>'}</div>
  <script nonce="${nonce}">const api=acquireVsCodeApi();document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;const play=target.closest('button[data-play]');if(play&&!play.disabled){api.postMessage({type:'runLesson',lessonId:play.dataset.play});return}const section=target.closest('#sectionToggle');if(section){const open=section.getAttribute('aria-expanded')!=='true';section.setAttribute('aria-expanded',String(open));document.body.classList.toggle('is-section-collapsed',!open);api.postMessage({type:'setOpen',scope:'section',id:'',open});return}const head=target.closest('.course-head');if(head){const open=head.getAttribute('aria-expanded')!=='true';head.setAttribute('aria-expanded',String(open));head.closest('.course').classList.toggle('is-collapsed',!open);api.postMessage({type:'setOpen',scope:'course',id:head.dataset.course,open});return}const row=target.closest('.lesson');if(row)api.postMessage({type:'openLesson',lessonId:row.dataset.lesson})});document.addEventListener('keydown',event=>{if(event.key!=='Enter'&&event.key!==' ')return;const target=event.target;if(!(target instanceof Element)||target.closest('button'))return;const row=target.closest('.lesson');if(row){event.preventDefault();api.postMessage({type:'openLesson',lessonId:row.dataset.lesson})}});</script></body></html>`;
}
