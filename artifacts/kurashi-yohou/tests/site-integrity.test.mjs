import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const publicDir=join(root,'public');
const read=(path)=>readFileSync(join(root,path),'utf8');
const htmlDirs=readdirSync(publicDir,{withFileTypes:true}).filter(x=>x.isDirectory()&&existsSync(join(publicDir,x.name,'index.html'))).map(x=>x.name);
const known=new Set(['/','/index.html',...htmlDirs.map(x=>'/'+x+'/')]);
test('all pages include common analytics script; no financial values transmitted',()=>{
 for(const file of ['index.html',...htmlDirs.map(x=>'public/'+x+'/index.html')]){
  assert.match(read(file),/<script[^>]+src=["']\/analytics\.js["']/,'missing GA4 script: '+file);
 }
 assert.doesNotMatch(read('public/analytics.js'),/event\.target\.value/);
});
test('all internal anchor links resolve to an existing page or asset',()=>{
 const broken=[];
 for(const file of ['index.html',...htmlDirs.map(x=>'public/'+x+'/index.html')]){
  const html=read(file);
  for(const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/g)){
   const href=match[1].split('#')[0].split('?')[0];
   if(!href.startsWith('/')||href.startsWith('//')||href==='/')continue;
   if(!known.has(href)&&!existsSync(join(publicDir,href.slice(1))))broken.push(file+' -> '+href);
  }
 }
 assert.deepEqual(broken,[],'fix missing internal links before deployment');
});
test('sitemap lists all pages exactly once',()=>{
 const sitemap=read('public/sitemap.xml');
 const urls=[...sitemap.matchAll(/<loc>https:\/\/kurashi-yoho\.vercel\.app(\/[^<]*)<\/loc>/g)].map(x=>x[1]);
 assert.equal(new Set(urls).size,urls.length);
 for(const path of known)if(path!=='/index.html')assert.ok(urls.includes(path),'missing '+path);
});
test('demo inputs are available on all dedicated calculators and never counted as real completions',()=>{
 const tool=read('public/compare/tools.js');
 for(const slug of ['moving-value-calculator','repair-or-replace-calculator','car-or-no-car-calculator']){
  const html=read('public/'+slug+'/index.html');
  assert.ok(html.includes('id="sample-calculator"'),'sample button missing: '+slug);
 }
 assert.ok(tool.includes("send('comparison_sample_preview')"),'demo analytics event not recorded');
 assert.ok(tool.includes("const calc=invalidInputs().length ? null : calculator()"),'invalid results must be hidden');
 assert.ok(tool.includes("started=false;completed=false;current=null;"),'demo must not count as real completion');
});
test('comparison OGP has compatible PNG dimensions and build generator',()=>{
 const html=read('index.html');
 assert.ok(html.includes('ogp-compare.png'));
 assert.ok(html.includes('og:image:width" content="1200"'));
 assert.ok(html.includes('og:image:height" content="630"'));
 assert.ok(read('scripts/build-ogp.mjs').includes('build-social-card.mjs'));
});

test('search-intent landing pages answer the query with trustworthy references',()=>{
 const targets=[
  {slug:'car-inspection-when', title:'車検の見積もりはいつから？', section:'id="inspection-estimate-guide"', term:'見積もり・予約', official:'https://www.mlit.go.jp/report/press/jidosha02_hh_000645.html'},
  {slug:'earthquake-insurance-renewal', title:'地震保険の更新はいつ？', section:'id="earthquake-renewal-checklist"', term:'自動継続', official:'https://soudanguide.sonpo.or.jp/home/q064.html'},
  {slug:'car-cost-guide', title:'車の維持費はいくら？', section:'id="car-tax-guide"', term:'車の税金は年間いくら？', official:'/car-tax-savings/'}
 ];
 for(const page of targets){
  const html=read('public/'+page.slug+'/index.html');
  assert.ok(html.includes(page.title),page.slug+' search title missing');
  assert.ok(html.includes(page.section),page.slug+' answer section missing');
  assert.ok(html.includes(page.term),page.slug+' answer incomplete');
  assert.ok(html.includes(page.official),page.slug+' source or internal link missing');
  assert.equal((html.match(/rel="canonical"/g)||[]).length,1,page.slug+' duplicate canonical');
  assert.ok(html.includes('href="/seo/styles.css"'),page.slug+' lost original styles');
 }
 assert.ok(read('public/car-inspection-when/index.html').includes('id="inspection-expiry"'));
 assert.ok(read('public/earthquake-insurance-renewal/index.html').includes('id="insurance-expiry"'));
});

test('appliance guide provides a real worked comparison and direct calculator routes',()=>{
 const hub=read('public/appliance-replacement-guide/index.html');
 assert.ok(hub.includes('id="real-cost-comparison"'));
 assert.ok(hub.includes('105,000円')&&hub.includes('140,000円'));
 assert.ok(hub.includes('架空の入力例'),'never portray examples as national averages');
 assert.equal(35000+14000*5,105000);
 assert.equal(95000+9000*5,140000);
 for(const route of ['refrigerator-lifespan','washing-machine-lifespan','aircon-lifespan']){
  const page=read('public/'+route+'/index.html');
  assert.ok(page.includes('href="/repair-or-replace-calculator/"'),route+' direct calculator route missing');
 }
});

test('next-expense redesign keeps existing routes and adds clear next-step links',()=>{
 const home=read('index.html');
 const hub=read('src/DecisionHub.tsx');
 const planner=read('src/NextExpensePlanner.tsx');
 assert.ok(home.includes('車検・保険の更新はいつ？'),'homepage must answer the new intent');
 assert.ok(home.includes('既存URLは維持')===false,'do not show technical redirect copy');
 assert.ok(hub.includes('<NextExpensePlanner />'),'functional planner must be on homepage');
 for(const id of ['inspection','auto-insurance','car-tax','fire-insurance','earthquake','refrigerator','washing','aircon']){
  assert.ok(planner.includes("id:'"+id+"'"),'missing plan '+id);
 }
 for(const slug of ['car-inspection-when','car-insurance-renewal','car-tax-savings','car-annual-cost',
  'fire-insurance-renewal','earthquake-insurance-renewal','refrigerator-lifespan',
  'washing-machine-lifespan','aircon-lifespan','appliance-replacement-guide']){
   const html=read('public/'+slug+'/index.html');
   assert.ok(html.includes('data-planner-entry='),'missing new planner route for '+slug);
   assert.equal((html.match(/rel="canonical"/g)||[]).length,1,'canonical must be preserved for '+slug);
 }
 assert.ok(read('public/analytics.js').includes('planner_article_click'),'planner entry conversion must be measurable');
 assert.ok(read('public/life-cost-tools/index.html').includes('id="update-tools"'));
 assert.ok(planner.includes('kurashi-yoho-next-expense-v1'),'storage must be separate from old user data');
 assert.ok(hub.includes('data-testid="compare-select-move"'),'old comparison tool should remain accessible');
});
