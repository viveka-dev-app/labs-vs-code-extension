import { Course, Lesson } from '../content/catalogue';
export type LessonStatus = 'notStarted'|'inProgress'|'completed';
export interface LessonProgress { status: LessonStatus; attempts: number; results: Record<string, boolean>; lastRun?: 'succeeded'|'failed'|'cancelled'; lastSuccessfulExecution?: string; updatedAt: string }
export interface CourseProgress { schemaVersion: 1; courseId: string; courseVersion: string; projectId: string; lastLesson?: string; lessons: Record<string, LessonProgress> }
export interface ProgressRepository { load(course: Course, projectId: string): Promise<CourseProgress>; save(record: CourseProgress): Promise<void> }
export class LocalProgressRepository implements ProgressRepository {
  constructor(private readonly state: { get<T>(key: string): T|undefined; update(key: string, value: unknown): Thenable<void> }) {}
  private key(course: Course, projectId: string): string { return `viveka.progress.1.${course.id}.${course.version}.${projectId}`; }
  async load(course: Course, projectId: string): Promise<CourseProgress> { return this.state.get<CourseProgress>(this.key(course,projectId)) ?? {schemaVersion:1,courseId:course.id,courseVersion:course.version,projectId,lessons:{}}; }
  async save(record: CourseProgress): Promise<void> { await this.state.update(`viveka.progress.1.${record.courseId}.${record.courseVersion}.${record.projectId}`,record); }
}
export function lessonProgress(record: CourseProgress, lesson: Lesson): LessonProgress { return record.lessons[lesson.id] ?? {status:'notStarted',attempts:0,results:{},updatedAt:new Date().toISOString()}; }
export function completionPercentage(course: Course, record: CourseProgress): number { const required=course.lessons.filter(l=>!l.run?.requiresEmbedding); return Math.round(100*required.filter(l=>lessonProgress(record,l).status==='completed').length/required.length); }
export function canComplete(lesson: Lesson, progress: LessonProgress): boolean { return !!lesson.assessments?.length && lesson.assessments.every(a=>progress.results[a.id]===true); }
export function adjacent(course: Course, lessonId: string, offset: -1|1): Lesson|undefined { const i=course.lessons.findIndex(l=>l.id===lessonId); return i<0?undefined:course.lessons[i+offset]; }
