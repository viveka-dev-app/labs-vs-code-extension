import * as vscode from 'vscode';
import { Course, Lesson } from '../content/catalogue';
import { CourseProgress, completionPercentage, lessonProgress } from '../progress/progress';

type Node = { kind: 'course'; course: Course } | { kind: 'lesson'; course: Course; lesson: Lesson };
export class CourseTree implements vscode.TreeDataProvider<Node> {
  constructor(private readonly courses: Course[]) {}
  private progress?: CourseProgress;
  private readonly changed = new vscode.EventEmitter<Node|undefined>();
  readonly onDidChangeTreeData = this.changed.event;
  setProgress(progress: CourseProgress): void { this.progress=progress; this.changed.fire(undefined); }
  getChildren(element?: Node): Node[] {
    if (!element) return this.courses.map(course => ({ kind: 'course', course }));
    return element.kind === 'course' ? element.course.lessons.map(lesson => ({ kind: 'lesson', course: element.course, lesson })) : [];
  }
  getTreeItem(element: Node): vscode.TreeItem {
    const item = new vscode.TreeItem(element.kind === 'course' ? element.course.title : element.lesson.title, element.kind === 'course' ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
    item.id = element.kind === 'course' ? element.course.id : `${element.course.id}/${element.lesson.id}`;
    item.contextValue = element.kind === 'course' ? 'viveka.course' : 'viveka.lesson';
    item.description = element.kind === 'course' ? `${element.course.version}${this.progress?` · ${completionPercentage(element.course,this.progress)}%`:''}` : this.progress ? lessonProgress(this.progress,element.lesson).status : undefined;
    if(element.kind==='lesson') item.iconPath = new vscode.ThemeIcon(this.progress && lessonProgress(this.progress,element.lesson).status==='completed'?'pass':'circle-outline');
    item.command = { command: element.kind === 'course' ? 'viveka.openCourse' : 'viveka.openLesson', title: 'Open', arguments: [element.kind === 'course' ? element.course.id : element.lesson.id] };
    return item;
  }
}
