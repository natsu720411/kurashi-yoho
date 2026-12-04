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
