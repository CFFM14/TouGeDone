// Shared, bounded extraction of source context and public evaluation diagnostics.
globalThis.EhContext = {
  compileStatus(value) {
    return value===false||value===0||value==='0'?false:value===true||value===1||value==='1'?true:null;
  },
  evaluationWait(text) {
    const seconds=Number(/本关最大执行时间\s*[：:]\s*(\d+)\s*秒/.exec(text)?.[1]);
    return seconds>0?Math.max(180000,Math.min(600000,(seconds+45)*1000)):180000;
  },
  sparkProject(path,source) {
    const step=/^(step[1-9]\d{0,2})\/src\/(?:main|test)\/(?:java|scala)\/(?:[\w.-]+\/)*[\w.-]+\.scala$/.exec(path||'')?.[1];
    return step&&/\borg\.apache\.spark\b/.test(source||'')?step:null;
  },
  mavenCommands(step) {
    if(!/^step[1-9]\d{0,2}$/.test(step||''))return null;
    const project='cd /data/workspace/myshixun/'+step+' && test -f pom.xml';
    return {
      probe:project+' && timeout 120 mvn -o -B -DskipTests package',
      configure:project+' && mkdir -p .mvn && (grep -qxF -e "-o" -e "--offline" .mvn/maven.config 2>/dev/null || printf "\\n%s\\n" "-o" >> .mvn/maven.config) && timeout 120 mvn -B -DskipTests package'
    };
  },
  sparkDiagnosis(state,terminalLog='') {
    const tests=(state?.tests||[]).filter(test=>test.result===false||test.result===0||test.compile===false);
    const outputs=[terminalLog.slice(0,16000),state?.message?.text??state?.message,
      ...(state?.compileLogs||[]).map(log=>log.text),...tests.flatMap(test=>[test.actual,...(test.logs||[]).map(log=>log.text)])];
    const log=outputs.filter(value=>typeof value==='string').join('\n');
    if(/Cannot access .*offline mode|(?:artifact|plugin).{0,180}has not been downloaded/i.test(log)){
      return {kind:'cache',message:'离线编译缺少缓存依赖。请先让课程环境补齐依赖，再启用项目离线模式。'};
    }
    if(/Downloading from|Downloading:/.test(log)&&/maven-metadata\.xml|Could not transfer artifact|Connect timed out|Connection timed out/i.test(log)){
      return {kind:'maven',message:'Maven 正在访问远程依赖。先验证离线构建，成功后可启用项目离线模式，再重新评测。'};
    }
    for(const test of tests){
      if(typeof test.expected!=='string'||typeof test.actual!=='string'||test.truncated?.expected||test.truncated?.actual)continue;
      const sample=value=>/查看后\s*\d+\s*行数据[：:]\s*([\s\S]+?)\n\s*(\d+)\s*$/.exec(value);
      const expected=sample(test.expected),actual=sample(test.actual);
      if(expected&&actual&&expected[2]===actual[2]&&expected[1]!==actual[1]){
        return {kind:'order',message:'总行数与预期一致，差异出现在抽查的尾行。核对去重分区、合并分区和排序，再检查这些记录的字段值。'};
      }
    }
    if(/代码评测超时|评测超时|限定时间为[：:]/.test(log)){
      return {kind:'timeout',message:'平台评测超时，日志未指明卡在哪一步。请在命令行先验证 Maven 离线构建与 Spark 运行。'};
    }
    if(terminalLog&&/BUILD SUCCESS/.test(log)){
      return {kind:'built',message:'终端构建成功。若这是离线验证的结果，可以启用项目离线模式并重新评测。'};
    }
    return null;
  },
  text(value, limit=32000) {
    let text='';
    if(typeof value==='string')text=value;
    else if(value!==undefined&&value!==null){try{text=JSON.stringify(value);}catch{text='[无法序列化]';}}
    return {text:text.slice(0,limit),truncated:text.length>limit};
  },
  compare(expected,actual) {
    if(typeof expected!=='string'||typeof actual!=='string')return {available:false};
    let i=0;while(i<Math.min(expected.length,actual.length)&&expected[i]===actual[i])i++;
    const visible=s=>s.replace(/ /g,'·').replace(/\t/g,'\\t').replace(/\r/g,'\\r').replace(/\n/g,'\\n\n');
    return {available:true,equal:expected===actual,whitespaceOnly:expected!==actual&&expected.replace(/\s/g,'')===actual.replace(/\s/g,''),firstDifference:i,expectedLength:expected.length,actualLength:actual.length,expectedExcerpt:visible(expected.slice(Math.max(0,i-60),i+160)),actualExcerpt:visible(actual.slice(Math.max(0,i-60),i+160))};
  },
  tests(tests) {
    return (tests||[]).map((test,index)=>{
      const readable=test.is_public===true&&!test.show_lock&&!test.is_invisible;
      const input=readable&&test.input!=null?this.text(test.input,12000):null;
      const expected=readable&&test.output!=null?this.text(test.output,12000):null;
      const actual=(readable||test.actual_output_visible===true)&&test.actual_output!=null?this.text(test.actual_output,12000):null;
      const compile=this.compileStatus(test.compile_success);
      const logs=(readable||compile===false)?['compile_output','compile_error','error_message','error'].filter(k=>test[k]!=null).map(k=>({source:k,...this.text(test[k],24000)})):[];
      return {number:index+1,public:readable,result:test.result,compile,input:input?.text??null,expected:expected?.text??null,actual:actual?.text??null,truncated:{input:!!input?.truncated,expected:!!expected?.truncated,actual:!!actual?.truncated},comparison:this.compare(expected?String(test.output):undefined,actual?String(test.actual_output):undefined),logs,unavailable:!readable?'测试输入和预期输出未公开，不猜测':null};
    });
  },
  feedback(state) {
    const failed=(state.tests||[]).filter(test=>test.compile===false||test.result===false||test.result===0);
    const ordered=[...failed,...(state.tests||[]).filter(test=>!failed.includes(test))];
    const result={status:state.status,message:state.message,compileLogs:[],omittedLogs:0,tests:[],omittedTests:0};
    for(const log of state.compileLogs||[]){result.compileLogs.push(log);if(JSON.stringify(result).length>96000){result.compileLogs.pop();result.omittedLogs++;}}
    for(const test of ordered){result.tests.push(test);if(JSON.stringify(result).length>155000){result.tests.pop();result.omittedTests++;}}
    return result;
  }
};
