const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');const ctx={};vm.runInNewContext(fs.readFileSync('program-runner.js','utf8'),ctx);
(async()=>{
let time=0,calls=0,active=0,max=0;const starts=[],feedbacks=[],deadlines=[];let stop=false;
const result=await ctx.EhProgrammingRun({maxAttempts:5,now:()=>time,sleep:async ms=>{time+=ms},isStopped:()=>stop,status:()=>{},saveCooldown:t=>deadlines.push(t),generate:async feedback=>{feedbacks.push(feedback);time+=2000;return {code:'trial'}},evaluate:async()=>{starts.push(time);max=Math.max(max,++active);time+=1200;active--;return ++calls>=3?{passed:true}:{passed:false,feedback:'编译错误 '+calls};}});
assert.equal(result.attempts,3);assert.ok(starts[1]-starts[0]>=32200);assert.ok(starts[2]-starts[1]>=32200);assert.equal(max,1);assert.equal(feedbacks[1],'编译错误 1');assert.equal(deadlines.at(-1),0);
let generated=0,evaluated=0;await assert.rejects(ctx.EhProgrammingRun({maxAttempts:1,isStopped:()=>false,status:()=>{},generate:async()=>{generated++;return{}},evaluate:async()=>{evaluated++;return {passed:false,feedback:'失败'}}}),/重试上限/);assert.equal(generated,1);assert.equal(evaluated,1);
let stopped=false,evals=0;await assert.rejects(ctx.EhProgrammingRun({nextAllowed:10000,now:()=>0,sleep:async()=>{stopped=true},isStopped:()=>stopped,status:()=>{},generate:async()=>({}),evaluate:async()=>{evals++;return{passed:true}}}),/停止/);assert.equal(evals,0);
const snapshot={files:[{path:'Main.java',code:'class Main {}'}]};
let clock=0,generations=0;
const submissions=[],generationTimes=[];
const options={repeats:2,dwellSeconds:4,now:()=>clock,sleep:async ms=>{clock+=ms;},isStopped:()=>false,status(){},
 generate:async()=>{generations++;generationTimes.push(clock);return snapshot;},
 evaluate:async written=>{assert.equal(written,snapshot);submissions.push(clock);return {passed:true};}
};
const repeated=await ctx.EhProgrammingRun(options);
assert.equal(generations,1);assert.equal(repeated.repeats,2);
assert.deepEqual(generationTimes,[4000]);
assert.deepEqual(submissions,[4000,35000,66000]);assert.equal(clock,66000);
await ctx.EhProgrammingRun({...options,alreadyPassed:true,passedCode:snapshot,repeats:1});
assert.equal(generations,1);assert.equal(submissions.length,4);
assert.equal(clock,101000);
await ctx.EhProgrammingRun({...options,alreadyPassed:true,repeats:0});
assert.equal(clock,101000,'已有通过结果且无需复测时直接结束');
const rebuilt={files:[{path:'Main.java',code:'class Main { int answer = 1; }'}]};
const redoAttempts=[],redoEvaluations=[];
const redoStart=clock;
const redone=await ctx.EhProgrammingRun({...options,alreadyPassed:true,redoPassed:true,passedCode:snapshot,repeats:1,
  generate:async feedback=>{redoAttempts.push([clock,feedback]);return rebuilt;},
  evaluate:async written=>{assert.equal(written,rebuilt);redoEvaluations.push(clock);return{passed:true};}
});
assert.equal(redone.attempts,1);
assert.deepEqual(redoAttempts,[[redoStart+4000,'']]);
assert.deepEqual(redoEvaluations,[redoStart+4000,redoStart+35000]);
await assert.rejects(ctx.EhProgrammingRun({...options,alreadyPassed:true,redoPassed:true,repeats:0,maxAttempts:1,
  evaluate:async()=>({passed:false})
}),/重试上限/,'重做失败时不得沿用旧的通过记录');
evals=0;
await assert.rejects(ctx.EhProgrammingRun({...options,evaluate:async()=>({passed:++evals===1})}),/复测未通过/);
assert.equal(evals,2);
stopped=false;
const beforeStop=generations;
await assert.rejects(ctx.EhProgrammingRun({...options,repeats:0,sleep:async()=>{stopped=true;},isStopped:()=>stopped}),/停止/);
assert.equal(generations,beforeStop,'做题前停留时停止，不生成也不评测');
console.log('通过：失败后从最终结果起至少31秒再评测、反馈修复、单次在途、重试上限、冷却中停止不提交。');
})().catch(e=>{console.error(e);process.exitCode=1});
