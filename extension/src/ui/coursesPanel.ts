import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { Course } from '../content/catalogue';
import { CourseProgress } from '../progress/progress';
import { CoursesViewOptions, renderCoursesHtml } from './coursesView';

export class CoursesPanel implements vscode.WebviewViewProvider {
  static readonly viewId = 'viveka.courses';
  private view?: vscode.WebviewView;
  private progress?: CourseProgress;
  constructor(private readonly courses: Course[], private readonly state: vscode.Memento, private readonly selectedLessonId: () => string | undefined, private readonly onOpen: (courseId: string, lessonId: string) => Promise<void>, private readonly onRun: (courseId: string, lessonId: string) => Promise<void>) {}
  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.onDidDispose(() => { if (this.view === view) this.view = undefined; });
    view.webview.onDidReceiveMessage((message: unknown) => {
      if (!message || typeof message !== 'object') return;
      const value = message as Record<string, unknown>;
      const course = typeof value.courseId === 'string' ? this.courses.find(c => c.id === value.courseId) : undefined;
      const lessonId = typeof value.lessonId === 'string' && course?.lessons.some(l => l.id === value.lessonId) ? value.lessonId : undefined;
      if ((value.type === 'openLesson' || value.type === 'runLesson') && course && lessonId) {
        const action = value.type === 'openLesson' ? this.onOpen(course.id, lessonId) : this.onRun(course.id, lessonId);
        void action.then(() => this.refresh()).catch(error => void vscode.window.showErrorMessage(String(error)));
      }
      if (value.type === 'setOpen' && typeof value.open === 'boolean' && value.scope === 'course') {
        if (typeof value.id === 'string' && this.courses.some(c => c.id === value.id)) void this.state.update('viveka.courses.expanded', { ...(this.state.get<Record<string, boolean>>('viveka.courses.expanded') ?? {}), [value.id]: value.open });
      }
    });
    this.refresh();
  }
  setProgress(record: CourseProgress): void { this.progress = record; this.refresh(); }
  refresh(): void {
    if (!this.view) return;
    const options: CoursesViewOptions = { selectedLessonId: this.selectedLessonId(), expanded: this.state.get<Record<string, boolean>>('viveka.courses.expanded') ?? {} };
    this.view.webview.html = renderCoursesHtml(this.courses, this.progress, options, randomBytes(16).toString('hex'));
  }
}
