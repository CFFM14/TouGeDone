// Shared response validation. Model output never grants access to a new path.
globalThis.EhSolution = {
  path(value) {
    return typeof value==='string' && value.length<=500 && !/[:\\\x00-\x1f]/.test(value) && !value.startsWith('/') && value.split('/').every(p=>p && p!=='.' && p!=='..');
  },
  chartStyle(code,path,task) {
    const comparison=/(?:图像|截图|图片).{0,12}(?:对比|比对|比较)|(?:对比|比对|比较).{0,12}(?:图像|截图|图片)/;
    if(!/\.html?$/i.test(path)||!comparison.test(task||'')||!/\becharts\.init\s*\(/i.test(code))return null;
    const start=/\boption\s*=\s*\{|\.setOption\s*\(\s*\{/.exec(code);
    const options=start?code.slice(start.index):'';
    const text=options.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*|\s+\/\/[^\n]*/gm,'');
    const style=/\b(type|stack|barWidth|leafDepth|visibleMin|containLabel|inverse|animation|color|position|fontSize|fontWeight|gapWidth|borderWidth|left|right|top|bottom|z|orient|icon)\b["']?\s*:\s*(?:"([^"\n]*)"|'([^'\n]*)'|(-?\d+(?:\.\d+)?|true|false)\b)/g;
    const optionsStyle=[...text.matchAll(style)].map(([,key,double,single,value])=>[key,double??single??(value==='true'||value==='false'?value==='true':Number(value))]);
    const layout=[...text.matchAll(/\b(radius|center)["']?\s*:\s*\[([\d.%,"'\s-]+)\]/g)]
      .map(([,key,value])=>[key,value.replace(/\s/g,'').replace(/'/g,'"').replace(/,$/,'')]);
    const palettes=[...code.matchAll(/\b(?:let|var|const)\s+(\w*(?:color|palette)\w*)\s*=\s*\[([^\]]*)\]/gi)]
      .map(([,name,value])=>[name,[...value.matchAll(/["'](#[a-f0-9]{3,8}|rgba?\([^)"']+\))["']/gi)].map(match=>match[1].replace(/\s/g,'').toLowerCase())])
      .filter(([,colors])=>colors.length>0);
    const assets=[...new Set([...code.matchAll(/["']((?:(?:\.\.?\/)*static\/|\/static\/)[^"'{}\s<>]+\.(?:js|css|png|jpe?g|svg|webp|gif)(?:\?[^"'<>\s]*)?)["']/gi)].map(match=>match[1]))].sort();
    return optionsStyle.length||layout.length||palettes.length||assets.length?{options:optionsStyle,layout,palettes,assets}:null;
  },
  regions(code, path) {
    const result=[];let open=null,line=0;
    const fail=(at,reason)=>{
      const location=path?'文件 '+path+' 第 '+at+' 行':'第 '+at+' 行';
      const error=Error(location+'：'+reason+'，未写入。');
      error.code='EH_TEMPLATE';
      error.path=path;
      error.line=at;
      throw error;
    };
    for(const match of code.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)){
      if(!match[0])break;line++;
      const text=match[0].replace(/[\r\n]+$/,'');
      // Markers occupy the entire comment line. Prose such as "// end of loop" is ordinary code.
      const marker=text.match(/^\s*(?:\/\/|#|\/\*+|\*)\s*[-*=]*\s*(begin|start|end)\s*[-*=]*\s*(?:\*\/)?\s*$/i)?.[1]?.toLowerCase();
      if(marker==='begin'||marker==='start'){
        if(open)fail(line,'模板 '+marker+' 嵌套在第 '+open.beginLine+' 行的起始标记内');
        open={index:result.length+1,start:match.index+match[0].length,beginLine:line};
      }else if(marker==='end'){
        if(!open)fail(line,'模板 end 找不到对应的 begin 或 start');
        result.push({...open,end:match.index,endLine:line});
        open=null;
      }
    }
    if(open)fail(open.beginLine,'模板起始标记缺少对应的 end');
    return result;
  },
  originalTemplate(code,path,task='') {
    try{
      return {regions:this.regions(code,path),incomplete:false};
    }catch(error){
      if(error.code!=='EH_TEMPLATE')throw error;
      const restricted=/(?:只能|仅可|仅允许|只允许)\s*在[^\n。；]{0,80}(?:begin|start|区域)|(?:不得|禁止|不允许|请勿)\s*(?:修改|改动)[^\n。；]{0,50}(?:区域外|标记外|之外|以外)/i.test(task);
      if(restricted)throw error;
      return {regions:[],incomplete:true};
    }
  },
  outsideRegions(code,path,regions=this.regions(code,path)) {
    if(!regions.length)return null;
    const fixed=[];let offset=0;
    for(const region of regions){fixed.push(code.slice(offset,region.start).replace(/\r\n/g,'\n'));offset=region.end;}
    fixed.push(code.slice(offset).replace(/\r\n/g,'\n'));
    return JSON.stringify(fixed);
  },
  templateCode(file,original,regions) {
    const fail=message=>{const e=Error(message+'：'+file.path);e.code='EH_TEMPLATE';e.path=file.path;throw e;};
    if(!Array.isArray(file.regions))return file.code;
    if(typeof file.code==='string')fail('模板文件不能同时返回完整 code 与 regions');
    if(!regions.length||!file.regions.length)fail('没有可填充的模板区域');
    const seen=new Set(),edits=[];
    const eol=original.code.includes('\r\n')?'\r\n':'\n';
    for(const edit of file.regions){
      if(!edit||typeof edit!=='object'||Array.isArray(edit))fail('AI 返回了无效的模板区域条目');
      if(!Number.isInteger(edit.index)||edit.index<1||edit.index>regions.length||seen.has(edit.index)||typeof edit.code!=='string'||edit.code.length>150000)fail('AI 返回了无效或重复的模板区域编号');
      seen.add(edit.index);let text=edit.code.replace(/\r\n|\r|\n/g,eol);
      if(text&&!text.endsWith(eol))text+=eol;
      edits.push({...regions[edit.index-1],text});
    }
    let code=original.code;
    for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
    return code;
  },
  validate(result,input) {
    const fail=message=>{const error=Error(message);error.code='EH_AI_RESPONSE';throw error;};
    if(!result||typeof result!=='object'||Array.isArray(result))fail('AI 返回的 JSON 必须是对象，不能是空值、数组或文本。');
    const explanation=typeof result.explanation==='string'?result.explanation:'';
    if(!Array.isArray(input.context?.editablePaths)){
      if(typeof result.code!=='string'||!result.code.trim()||result.code.length>200000)fail('AI 未给出可写入代码。'+(explanation||'请检查题目是否需要修改另一个文件。').slice(0,500));
      return {code:result.code,explanation:explanation.slice(0,3000)};
    }
    const plan=result.plan;
    if(!plan||typeof plan.kind!=='string'||!plan.kind.trim()||typeof plan.approach!=='string'||!plan.approach.trim()||plan.approach.length>4000)fail('AI 未说明题型和解法，未写入。');
    if(!Array.isArray(result.files)||(!result.files.length&&result.ready!==true)||result.files.length>20)fail('AI 未给出有效的文件修改列表。'+explanation.slice(0,500));
    const failed=input.feedback?.matches_current_sources===true&&input.feedback?.tests?.some(test=>test.compile===false||test.result===false||test.result===0);
    if(!result.files.length&&failed)fail('当前评测失败，AI 未提供修复代码，停止重复提交。');
    const seen=new Set(),files=[];
    let budget=0;
    for(const file of result.files){
      if(!file||typeof file!=='object'||Array.isArray(file))fail('AI 文件修改列表中包含无效的条目。');
      const original=input.context.files.find(f=>f.path===file.path);
      if(!this.path(file.path)||seen.has(file.path)||!input.context.editablePaths.includes(file.path)||!original||original.truncated||original.readonly)fail('AI 请求修改未完整读取、只读或未确认的文件：'+(typeof file.path==='string'?file.path.slice(0,500):'[非文本路径]'));
      const {regions}=this.originalTemplate(original.code,file.path,input.task);
      const code=this.templateCode(file,original,regions);
      if(typeof code!=='string'||!code.trim()||code.length>150000||(budget+=code.length)>400000)fail('AI 文件内容为空或超过上限。');
      if(typeof file.reason!=='string'||!file.reason.trim()||file.reason.length>3000)fail('AI 未说明文件修改原因：'+file.path);
      const fixed=this.outsideRegions(original.code,file.path,regions);
      if(fixed!==null&&this.outsideRegions(code,file.path)!==fixed){const error=Error('AI 修改了 begin/end 区域外的模板：'+file.path);error.code='EH_TEMPLATE';error.path=file.path;throw error;}
      const chart=this.chartStyle(original.code,file.path,input.task);
      if(chart){
        const updated=this.chartStyle(code,file.path,input.task);
        const matches=updated&&chart.assets.every(asset=>updated.assets.includes(asset))&&
          ['options','layout','palettes'].every(key=>JSON.stringify(chart[key])===JSON.stringify(updated[key]));
        if(!matches){
          const error=Error('图像对比题的 ECharts 固定样式或资源路径发生改变：'+file.path+'。请保留原模板，只修改数据绑定、模型或数据排序。');
          error.code='EH_TEMPLATE';error.path=file.path;throw error;
        }
      }
      seen.add(file.path);files.push({path:file.path,code,reason:file.reason});
    }
    const changed=files.some(file=>file.code!==input.context.files.find(old=>old.path===file.path).code);
    if(failed&&!changed)fail('评测失败后 AI 没有提供实际修复，停止重复提交。');
    if(files.length&&!changed&&result.ready!==true)fail('AI 没有产生代码修改；当前代码已满足要求且评测未确认时，应返回 ready:true，否则应提供实际修复。');
    return {plan:{kind:plan.kind.slice(0,200),approach:plan.approach},files,ready:result.ready===true,explanation:explanation.slice(0,3000)};
  }
};
