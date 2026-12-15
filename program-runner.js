// Serial programming workflow; no overlapping evaluation requests.
globalThis.EhProgrammingRun = async function(options) {
  const {generate,evaluate,status,isStopped,saveCooldown=()=>{},now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}=options;
  const limit=Math.max(1,Math.min(30,Number(options.maxAttempts)||10));
  let nextAllowed=Number(options.nextAllowed)||0,feedback='';
  const guard=()=>{if(isStopped())throw Error('已停止编程题自动流程。');};
  const waitUntil=async(deadline,label)=>{
    while(now()<deadline){
      guard();
      status(label+'，剩余 '+Math.ceil((deadline-now())/1000)+' 秒…');
      await sleep(Math.min(500,deadline-now()));
    }
    guard();
  };
  const repeats=Math.max(0,Math.min(5,Math.trunc(Number(options.repeats)||0)));
  const dwellSeconds=Math.max(0,Math.min(600,Math.trunc(Number(options.dwellSeconds)||0)));
  const redo=options.alreadyPassed&&options.redoPassed;
  const alreadyPassed=options.alreadyPassed&&!redo;
  let passedCode=redo?undefined:options.passedCode,attempts=0;
  if(!alreadyPassed||repeats)await waitUntil(now()+dwellSeconds*1000,'做题前停留');
  else guard();
  for(;!passedCode&&!alreadyPassed&&attempts<limit;){
    attempts++;
    guard();status('DeepSeek Flash 生成/修正代码：'+attempts+'/'+limit);
    const written=await generate(feedback);guard();
    await waitUntil(nextAllowed,'评测冷却中');
    status('自动评测：'+attempts+'/'+limit);
    const result=await evaluate(written);guard();
    if(result.passed){
      saveCooldown(0);
      passedCode=written;
      break;
    }
    nextAllowed=now()+31000;saveCooldown(nextAllowed);
    feedback=result.feedback||{message:'评测未通过，请根据题目要求检查代码。'};
  }
  if(!passedCode&&!alreadyPassed)throw Error('已达本关 AI 重试上限 '+limit+' 次，保留最后代码并停止。');
  for(let index=1;index<=repeats;index++){
    if(!passedCode)throw Error('未确认已通过的源码，停止复测。');
    await waitUntil(Math.max(nextAllowed,now()+31000),'通过后复测等待');
    status('沿用当前代码复测 '+index+'/'+repeats);
    const result=await evaluate(passedCode);guard();
    if(!result.passed){
      saveCooldown(now()+31000);
      throw Error('复测未通过，已保留原代码并停止后续提交。');
    }
    saveCooldown(0);
  }
  return {passed:true,attempts,repeats};
};
