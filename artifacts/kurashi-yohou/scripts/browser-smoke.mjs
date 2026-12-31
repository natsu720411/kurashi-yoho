import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist=resolve(dirname(fileURLToPath(import.meta.url)),'../dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url||'/', 'http://localhost').pathname);
  const file=resolve(dist,'.'+path,path.endsWith('/')?'index.html':'');
  if(!file.startsWith(dist+sep))throw Error('invalid path');
  const filename=(await stat(file)).isDirectory()?resolve(file,'index.html'):file;
  res.writeHead(200,{'content-type':types[extname(filename)]||'application/octet-stream'});
  res.end(await readFile(filename));
 }catch{res.writeHead(404);res.end('Not found')}
});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function command(method,path,body){
 const res=await fetch('http://127.0.0.1:9515'+path,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await res.json();
 if(!res.ok||data.value?.error)throw Error('ChromeDriver '+JSON.stringify(data).slice(0,600));
 return data.value;
}
async function execute(session,script){return command('POST','/session/'+session+'/execute/sync',{script,args:[]})}
async function main(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 const driver=spawn('chromedriver',['--port=9515'],{stdio:'ignore'});
 let session=null;
 try{
  let ready=false;
  for(let i=0;i<60;i++){try{await command('GET','/status');ready=true;break;}catch{await delay(200)}}
  assert.ok(ready,'ChromeDriver failed to start');
  const result=await command('POST','/session',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=390,844']}}}});
  session=result.sessionId;
  // Force an actual 390px CSS viewport; headless Chrome otherwise enforces a wider minimum window.
  await command('POST','/session/'+session+'/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
  const checks=[
   ['/moving-value-calculator/',{oldRent:'80000',newRent:'65000',moveFee:'300000'},'20か月'],
   ['/repair-or-replace-calculator/',{repair:'30000',replacement:'120000',oldPower:'20000',newPower:'12000'},'90,000円'],
   ['/car-or-no-car-calculator/',{fuel:'10000',parking:'5000',insurance:'60000',purchase:'1000000',transit:'120000',taxi:'20000',carshare:'20000'},'440,000円']
  ];
  for(const [path,fields,expected] of checks){
   await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+path});
   await delay(500);
   // The demo shows meaningful results but must not count as a real completed form.
   const demo=await execute(session,
    'document.querySelector("#sample-calculator").click();'+
    'return {text:document.querySelector("#result-area")?.textContent||"",status:document.querySelector("#action-status")?.textContent||"",events:Array.from(window.dataLayer||[],entry=>Array.from(entry)[1])};');
   assert.ok(demo.text.includes(expected),'demo sample not calculated at '+path);
   assert.ok(demo.status.includes('仮の金額'),'sample explanation missing at '+path);
   assert.ok(demo.events.includes('comparison_sample_preview'),'demo event missing');
   assert.ok(!demo.events.includes('comparison_calculation_complete'),'sample erroneously counted as real completion');
   const cleared=await execute(session,
    'window.confirm=()=>true;document.querySelector("#clear-calculator").click();'+
    'return {empty:document.querySelector("#result-content").hidden,stored:localStorage.getItem("kurashi-yoho-detail-v1-"+document.body.dataset.compareTool)};');
   assert.ok(cleared.empty,'clear must hide the previous calculation at '+path);
   assert.equal(cleared.stored,null,'clear must remove saved form values');
   const js='const f='+JSON.stringify(fields)+';'+
    'for(const [key,value] of Object.entries(f)){const el=document.querySelector(\'[data-input="\'+key+\'"]\');if(!el)return {error:key};el.value=value;el.dispatchEvent(new Event("input",{bubbles:true}));}'+
    'return {width:document.documentElement.scrollWidth,viewport:window.innerWidth,text:document.querySelector("#result-area")?.textContent||""};';
   const state=await execute(session,js);
   assert.ok(!state.error,'missing form field '+state.error);
   assert.ok(state.text.includes(expected),'wrong calculated result at '+path+': '+state.text.slice(0,250));
   assert.ok(state.width<=state.viewport+3,'horizontal overflow in mobile viewport at '+path);
   // The user must never see a result generated from invalid financial inputs.
   const invalidField=path.includes('car-or-no-car')?'holdingYears':path.includes('repair-or-replace')?'repairYears':'oldRent';
   const invalidValue=invalidField==='oldRent'?'-1':'0';
   const invalidState=await execute(session,
    'const el=document.querySelector(\'[data-input="'+invalidField+'"]\');el.value="'+invalidValue+'";'+
    'el.dispatchEvent(new Event("input",{bubbles:true}));'+
    'return {hidden:document.querySelector("#result-content").hidden,flag:el.getAttribute("aria-invalid"),text:document.querySelector("#input-warning").textContent};');
   assert.equal(invalidState.flag,'true','bad input must be announced at '+path);
   assert.ok(invalidState.hidden,'bad input must hide result at '+path);
   const real=await execute(session,
    'const field=document.querySelector(\'[data-input="'+invalidField+'"]\');'+
    'field.value="'+(invalidField==='oldRent'?'80000':invalidField==='repairYears'?'5':'5')+'";'+
    'field.dispatchEvent(new Event("input",{bubbles:true}));'+
    'return {text:document.querySelector("#result-area").textContent,events:Array.from(window.dataLayer||[],entry=>Array.from(entry)[1])};');
   assert.ok(real.text.includes(expected),'valid inputs should restore result at '+path);
   assert.equal(real.events.filter(name=>name==='comparison_calculation_complete').length,1,'real completion must be recorded once');
  }
  // SEO landing pages must be readable on a phone, not just parse as HTML.
  for(const [path,section] of [
   ['/car-inspection-when/','inspection-estimate-guide'],
   ['/earthquake-insurance-renewal/','earthquake-renewal-checklist'],
   ['/car-cost-guide/','car-tax-guide']
  ]){
   await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+path});
   await delay(350);
   const view=await execute(session,
    'const sec=document.getElementById("'+section+'");'+
    'return {heading:document.querySelector("h1")?.textContent||"",section:sec?.textContent||"",'+
    'canonical:document.querySelector("link[rel=canonical]")?.href||"",'+
    'width:document.documentElement.scrollWidth,viewport:window.innerWidth};');
   assert.ok(view.heading.trim().length>0,'missing H1 at '+path);
   assert.ok(view.section.trim().length>80,'new SEO content missing at '+path);
   assert.ok(view.canonical.endsWith(path),'incorrect canonical at '+path);
   assert.ok(view.width<=view.viewport+3,'horizontal overflow at '+path);
  }
  console.log('SEO landing smoke passed: 3 priority search pages at 390px.');
  // Verify that the GA4 bootstrap is active in a real Chrome DOM and that
  // article-to-calculator clicks enter gtag's queue without any monetary input.
  // This checks browser-side dispatch; the Google backend may still be blocked
  // by client privacy settings, so it does not claim remote ingestion.
  await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+'/appliance-replacement-guide/'});
  await delay(550);
  const telemetry=await execute(session,
    'const link=document.querySelector("a[href=\\"/repair-or-replace-calculator/\\"]");'+
    'if(link)link.addEventListener("click",e=>e.preventDefault(),{once:true});'+
    'link?.click();'+
    'const entries=Array.from(window.dataLayer||[],v=>Array.from(v));'+
    'return {loaded:window.__kurashiAnalyticsLoaded===true,configured:entries.some(v=>v[0]==="config"&&v[1]==="G-3B091E5CBH"),'+
    'clicked:entries.filter(v=>v[0]==="event").some(v=>v[1]==="comparison_article_click"),'+
    'hasTagRequest:performance.getEntriesByType("resource").some(v=>v.name.includes("googletagmanager.com/gtag/js"))};');
  assert.equal(telemetry.loaded,true,'GA4 bootstrap should load in Chrome');
  assert.equal(telemetry.configured,true,'GA4 measurement ID should be configured');
  assert.equal(telemetry.clicked,true,'article-to-calculator event must reach gtag');
  if(!telemetry.hasTagRequest)console.warn('GA4 external tag request not visible; network delivery was not verified');
  console.log('GA4 browser-side tagging passed: config and article click queued without private values.');
  await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+'/refrigerator-lifespan/'});
  await delay(300);
  const guide=await execute(session,
    'return {link:!!document.querySelector("a[href=\\"/repair-or-replace-calculator/\\"]"),'+
    'width:document.documentElement.scrollWidth,viewport:window.innerWidth};');
  assert.ok(guide.link,'refrigerator guide needs a direct comparison link');
  assert.ok(guide.width<=guide.viewport+3,'refrigerator guide overflows the mobile viewport');
  console.log('Appliance guide links and GA4 smoke passed at 390px.');
  await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+'/'});
  await delay(1500);
  const homepage=await execute(session,
   'return {width:document.documentElement.scrollWidth,viewport:window.innerWidth,title:document.querySelector("h1")?.textContent||"",tools:document.querySelectorAll(\'[data-testid^="compare-select-"]\').length};');
  assert.equal(homepage.tools,3,'homepage calculator cards missing');
  assert.ok(homepage.title.includes('次の出費'),'homepage heading missing');
  assert.ok(homepage.width<=homepage.viewport+3,'homepage overflows a mobile viewport');

  // Verify the new planning flow without changing pre-existing forecast storage.
  const select=await execute(session,
   'return {categories:document.querySelectorAll("[data-testid^=planner-select-]").length,'+
   'selected:document.querySelector("[data-testid=planner-select-inspection]")?.getAttribute("aria-pressed"),'+
   'forecastStorage:localStorage.getItem("kurashi-yohou-v1")};');
  assert.equal(select.categories,8,'eight planner categories required');
  assert.equal(select.selected,'true','default category must be car inspection');
  const amount=await execute(session,
   'const future=new Date(new Date().getFullYear(),new Date().getMonth()+6,1);'+
   'const due=future.getFullYear()+"-"+String(future.getMonth()+1).padStart(2,"0");'+
   'for(const [id,value] of [["next-due",due],["next-amount","120000"],["next-reserved","0"]]){'+
   ' const el=document.getElementById(id);const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set;'+
   ' setter.call(el,value);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));}'+
   'return {due,scroll:document.documentElement.scrollWidth,viewport:window.innerWidth};');
  assert.ok(amount.scroll<=amount.viewport+3,'new planner has horizontal overflow');
  await delay(250);
  const plannerResult=await execute(session,
   'return {monthly:document.querySelector("[data-testid=planner-monthly]")?.textContent,'+
   'amount:document.getElementById("next-amount")?.value,'+
   'due:document.getElementById("next-due")?.value};');
  assert.equal(plannerResult.amount,'120000','planner input failed to update');
  assert.equal(plannerResult.due,amount.due,'planner date failed to update');
  assert.equal(plannerResult.monthly,'20,000円','planner should divide the amount by 6 months');
  const saved=await execute(session,
   'document.querySelector(".next-expense-actions button").click();'+
   'return {saved:localStorage.getItem("kurashi-yoho-next-expense-v1"),message:document.querySelector(".next-expense-message")?.textContent||""};');
  assert.ok(saved.saved&&saved.saved.includes('120000'),'planner data should be saved only after user click');
  await delay(150);
  const savedStatus=await execute(session,
   'return document.querySelector(".next-expense-message")?.textContent||"";');
  assert.ok(savedStatus.includes('保存'),'saved action should report success');
  await command('POST','/session/'+session+'/url',{url:'http://127.0.0.1:'+port+'/?plan=inspection#next-expense'});
  await delay(700);
  const restored=await execute(session,
   'return {monthly:document.querySelector("[data-testid=planner-monthly]")?.textContent,'+
   'selected:document.querySelector("[data-testid=planner-select-inspection]")?.getAttribute("aria-pressed"),'+
   'width:document.documentElement.scrollWidth,viewport:window.innerWidth};');
  assert.equal(restored.monthly,'20,000円','saved calculator result should survive reload');
  assert.equal(restored.selected,'true','query-selected plan should load');
  assert.ok(restored.width<=restored.viewport+3,'reloaded planner overflows mobile viewport');
  console.log('New homepage planner passed: 8 categories, 6-month budget, save and restore, 390px.');
  console.log('Mobile smoke passed: 3 calculators and homepage at 390px.');
 }finally{
  if(session)await command('DELETE','/session/'+session).catch(()=>{});
  driver.kill();
  server.close();
 }
}
main().catch(err=>{console.error(err);process.exitCode=1});
