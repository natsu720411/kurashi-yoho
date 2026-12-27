import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateSitemap } from '../scripts/update-sitemap.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const input=readFileSync(resolve(root,'public/sitemap.xml'),'utf8');
const lastmod=path=>input.split('<loc>https://kurashi-yoho.vercel.app'+path+'</loc><lastmod>')[1]?.slice(0,10);
test('sitemap uses source modification dates, not deployment dates',()=>{
 const xml=updateSitemap(input,path=>path==='/car-inspection-when/'?'2026-12-28':null).xml;
 assert.ok(xml.includes('<loc>https://kurashi-yoho.vercel.app/car-inspection-when/</loc><lastmod>2026-12-28</lastmod>'));
 assert.equal(updateSitemap(xml,()=>null).xml,xml,'without git history keep baseline');
 assert.equal(updateSitemap(xml,path=>path==='/car-inspection-when/'?'2026-12-20':null).xml,xml,'older commit must not regress');
});
test('invalid Git dates are rejected',()=>assert.throws(()=>updateSitemap(input,()=> 'not-a-date'),/Invalid Git lastmod date/));
test('sitemap baseline uses confirmed substantive commit dates',()=>{
 assert.equal(lastmod('/car-inspection-when/'),'2026-12-27');
 assert.equal(lastmod('/earthquake-insurance-renewal/'),'2026-12-27');
 assert.equal(lastmod('/appliance-5year-cost/'),'2026-12-23');
});
