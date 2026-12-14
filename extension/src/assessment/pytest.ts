import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AssessmentResult } from './assessment';
import { safeProjectFile } from '../runtime/python';
export async function runPytest(root:string, targets:string[]):Promise<AssessmentResult>{
 if(!targets.length) throw new Error('No declared test targets.');
 for(const target of targets) await safeProjectFile(root,target);
 const dir=await mkdtemp(join(tmpdir(),'viveka-check-'));const report=join(dir,'result.xml');
 const python=join(root,'.venv',process.platform==='win32'?'Scripts':'bin',process.platform==='win32'?'python.exe':'python');
 try {
  const code=await new Promise<number|undefined>((resolve,reject)=>{const child=spawn(python,['-m','pytest','-q',...targets,`--junitxml=${report}`],{cwd:root,env:{PATH:process.env.PATH,PYTHONNOUSERSITE:'1'},shell:false,stdio:'ignore'});child.on('error',reject);child.on('exit',resolve);});
  let xml='';try{xml=await readFile(report,'utf8');}catch{return {passed:false,deterministic:true,feedback:'Pytest produced no JUnit result. Check the environment and test target.'};}
  const suite=xml.match(/<testsuite\s+[^>]*>/)?.[0]??'';const attr=(name:string)=>Number(suite.match(new RegExp(`${name}="(\\d+)"`))?.[1]??NaN);
  const tests=attr('tests'),failed=attr('failures'),errors=attr('errors'),skipped=attr('skipped');const passed=code===0&&tests>0&&failed===0&&errors===0&&skipped===0;
  return {passed,deterministic:true,feedback:passed?`${tests} tests passed.`:`Checks failed: exit ${code}, tests ${tests}, failures ${failed}, errors ${errors}, skipped ${skipped}. Open the terminal and inspect the failed assertion.`};
 }finally{await rm(dir,{recursive:true,force:true});}
}
