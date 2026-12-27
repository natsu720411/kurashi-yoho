import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// Use the last source-file change, never the time at which the build runs.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sitemap=resolve(root,'public/sitemap.xml');
const origin='https://kurashi-yoho.vercel.app';
const iso=/^\d{4}-\d{2}-\d{2}$/;
function trackedFiles(route) {
 if(route==='/')return ['index.html','src/DecisionHub.tsx','src/App.tsx'];
 const slug=route.replace(/^\/|\/$/g,'');
 if(!/^[a-z0-9-]+$/.test(slug))return [];
 const files=['public/'+slug+'/index.html'];
 if(['moving-value-calculator','repair-or-replace-calculator','car-or-no-car-calculator'].includes(slug)) {
  files.push('public/compare/math.js','public/compare/tools.js');
 }
 return files;
}
function gitChangeDate(route) {
 const files=trackedFiles(route);
 if(!files.length)return null;
 try {
  const value=execFileSync('git',['log','-1','--format=%cs','--',...files],
    {cwd:root,encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']}).trim();
  return iso.test(value)?value:null;
 }catch{return null;}
}
export function updateSitemap(xml,getChanged=gitChangeDate) {
 let count=0;
 const rewritten=xml.replace(/<url>([\s\S]*?)<\/url>/g,(block,inside)=>{
  const urlText=inside.match(/<loc>([^<]+)<\/loc>/)?.[1];
  const old=inside.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
  if(!urlText||!old||!iso.test(old))throw Error('Invalid sitemap entry');
  const u=new URL(urlText);
  if(u.origin!==origin)throw Error('Unexpected sitemap hostname');
  const newer=getChanged(u.pathname);
  if(newer!=null&&!iso.test(newer))throw Error('Invalid Git lastmod date');
  count++;
  return '<url>'+inside.replace('<lastmod>'+old+'</lastmod>','<lastmod>'+(newer&&newer>old?newer:old)+'</lastmod>')+'</url>';
 });
 if(count<30)throw Error('Sitemap is missing entries');
 const locs=[...rewritten.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
 if(new Set(locs).size!==count)throw Error('Duplicate sitemap URL');
 return {xml:rewritten,count};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const original=await readFile(sitemap,'utf8');
 const {xml,count}=updateSitemap(original);
 if(xml!==original)await writeFile(sitemap,xml);
 console.log('Sitemap checked: '+count+' URLs. Updated from Git history: '+(xml!==original)+'. No build-date inflation.');
}
