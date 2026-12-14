import { Assessment } from '../content/catalogue';
export interface AssessmentResult { passed: boolean; feedback: string; deterministic: boolean }
export interface AssessmentProvider { evaluate(assessment: Assessment, answer: unknown): Promise<AssessmentResult> }
export class BasicAssessmentProvider implements AssessmentProvider {
 async evaluate(a: Assessment, answer: unknown): Promise<AssessmentResult> {
  if(a.kind==='multipleChoice') return {passed:answer===a.answer,feedback:answer===a.answer?'Correct.':'Review the lesson evidence and try another option.',deterministic:true};
  if(a.kind==='manual') return {passed:answer===true,feedback:answer===true?'Marked reviewed by learner. This is not an accredited grade.':'Complete the check after inspecting evidence.',deterministic:false};
  if(a.kind==='expectedOutput') {const passed=typeof answer==='string'&&answer.includes(a.text);return {passed,feedback:passed?'Expected stable output found.':`Expected stable output fragment: ${a.text}`,deterministic:true};}
  if(a.kind==='json') {try {const v=typeof answer==='string'?JSON.parse(answer):answer;const missing=a.requiredKeys.filter(k=>!v||typeof v!=='object'||!(k in v));return {passed:missing.length===0,feedback:missing.length?`Missing JSON keys: ${missing.join(', ')}`:'JSON structure validated.',deterministic:true};}catch{return {passed:false,feedback:'Enter valid JSON.',deterministic:true};}}
  return {passed:false,feedback:'Run the declared Python checks in the trusted course project.',deterministic:true};
 }
}
