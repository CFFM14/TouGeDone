const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
async function run({delay=0,same=true,empty=false,forever=false,changeUrl=false,cancel=false,menu=false,html=false}={}){
 let time=0,clicks=0,menuOpen=false,preview=false,sourceClicks=0;
 const target=html?'src/chart.html':'src/Main.java',code=html?'<p>比赛</p>\n':empty?'':'class Main {\n}\n';
 const location={href:'https://trustie.educoder.net/tasks/test'};
 const data={currentPath:same?target:'src/A.java',paths:[target,'src/A.java'],get content(){const value=code.replace(/\n/g,'\r\n');return html?Buffer.from(value).toString('base64'):value;}};
 const props={taskData:{game:{},test_sets:[]},evaluateLoading:false,codeRepData:data,get codeLoading(){return forever||time<delay;}};
 const node={getClientRects:()=>[1],__reactFiberTest:{memoizedProps:props}};
 const row={getClientRects:()=>[1],__reactFiberTest:{memoizedProps:{data:{path:target}}},querySelector:()=>({click:()=>{clicks++;data.currentPath=target;}})};
 const model={uri:'inmemory://model/1',getValue:()=>code,getLanguageId:()=> 'java'};
 const editor={getModel:()=>preview?null:model,getDomNode:()=>node,getRawOptions:()=>({readOnly:true}),hasTextFocus:()=>true};
 const menuItem={getClientRects:()=>[1],innerText:target,click:()=>{clicks++;data.currentPath=target;preview=html;}};
 const trigger={classList:{contains:className=>className==='ant-dropdown-open'&&menuOpen},dispatchEvent:event=>{assert.equal(event.type,'mouseover');menuOpen=true;}};
 const codeTab={textContent:'代码',click:()=>{sourceClicks++;preview=false;}};
 const previewFrame={getClientRects:()=>preview?[1]:[],parentElement:{parentElement:{querySelector:()=>({querySelectorAll:()=>[codeTab]})}}};
 const doc=new EventTarget();
 doc.querySelectorAll=selector=>{
   if(selector==='[role=treeitem]')return menu?[]:[row];
   if(selector==='.ant-dropdown-menu-item')return menu?[menuItem]:[];
   return [node];
 };
 doc.querySelector=selector=>{
   if(menu&&selector==='[title="代码编辑器"]')return {parentElement:{querySelector:()=>trigger}};
   if(html&&selector==='iframe[title="HTML预览容器"]')return previewFrame;
   return null;
 };
 const ctx={window:{monaco:{editor:{getEditors:()=>[editor]}}},document:doc,location,CustomEvent,MouseEvent:Event,TextDecoder,Uint8Array,atob,Date:class extends Date{static now(){return time;}},setTimeout:fn=>{time+=100;if(changeUrl&&time>=500)location.href+='changed';if(cancel&&time>=500)doc.dispatchEvent(new CustomEvent('eh-editor-v5-request',{detail:JSON.stringify({id:'open',op:'cancel',url:location.href})}));queueMicrotask(fn);}};
 vm.runInNewContext(fs.readFileSync('solution-policy.js','utf8')+fs.readFileSync('editor-bridge.js','utf8'),ctx);
 const result=await new Promise(resolve=>{doc.addEventListener('eh-editor-v5-result',e=>resolve(JSON.parse(e.detail)),{once:true});doc.dispatchEvent(new CustomEvent('eh-editor-v5-request',{detail:JSON.stringify({id:'open',op:'open',path:target,url:location.href})}));});
 return {result,time,clicks,sourceClicks};
}
(async()=>{
 let r=await run();assert.equal(r.result.ok,true);assert.equal(r.clicks,0,'already selected path must not be toggled');
 r=await run({delay:12000});assert.equal(r.result.ok,true);assert.ok(r.time>=12300);assert.equal(r.clicks,0);
 r=await run({delay:12000,same:false});assert.equal(r.result.ok,true);assert.equal(r.clicks,1);
 r=await run({empty:true});assert.equal(r.result.ok,true);assert.ok(r.time>=300,'empty source still needs stable confirmation');
 r=await run({forever:true});assert.equal(r.result.ok,false);assert.match(r.result.error,/30秒/);assert.equal(r.clicks,0);
 r=await run({delay:12000,changeUrl:true});assert.equal(r.result.ok,false);assert.match(r.result.error,/关卡已变化/);
 r=await run({delay:12000,cancel:true});assert.equal(r.result.ok,false);assert.match(r.result.error,/取消/);assert.ok(r.time<12000);assert.equal(r.clicks,0);
 r=await run({same:false,menu:true,html:true});assert.equal(r.result.ok,true);assert.equal(r.result.code,'<p>比赛</p>\n');assert.equal(r.clicks,1);assert.equal(r.sourceClicks,1);
 console.log('通过：trustie页面文件读取、CRLF/LF匹配、12秒慢加载、只点击新路径一次、空文件稳定等待、30秒超时和跳关停止。');
})().catch(e=>{console.error(e);process.exitCode=1;});
