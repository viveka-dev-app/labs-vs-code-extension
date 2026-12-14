import * as vscode from 'vscode';
import { Course, Lesson } from '../content/catalogue';

type Node = { kind: 'course'; course: Course } | { kind: 'lesson'; course: Course; lesson: Lesson };
export class CourseTree implements vscode.TreeDataProvider<Node> {
  constructor(private readonly courses: Course[]) {}
  getChildren(element?: Node): Node[] {
    if (!element) return this.courses.map(course => ({ kind: 'course', course }));
    return element.kind === 'course' ? element.course.lessons.map(lesson => ({ kind: 'lesson', course: element.course, lesson })) : [];
  }
  getTreeItem(element: Node): vscode.TreeItem {
    const item = new vscode.TreeItem(element.kind === 'course' ? element.course.title : element.lesson.title, element.kind === 'course' ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
    item.id = element.kind === 'course' ? element.course.id : `${element.course.id}/${element.lesson.id}`;
    item.description = element.kind === 'course' ? element.course.version : undefined;
    item.command = { command: element.kind === 'course' ? 'viveka.openCourse' : 'viveka.openLesson', title: 'Open', arguments: [element.kind === 'course' ? element.course.id : element.lesson.id] };
    return item;
  }
}
