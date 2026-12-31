import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const W=1200,H=630,p=Buffer.alloc(W*H*4,255);
const rgb=x=>[parseInt(x.slice(1,3),16),parseInt(x.slice(3,5),16),parseInt(x.slice(5,7),16)];
function box(x,y,w,h,color){const [r,g,b]=rgb(color);for(let j=Math.max(0,y);j<Math.min(H,y+h);j++)for(let i=Math.max(0,x);i<Math.min(W,x+w);i++){let k=(j*W+i)*4;p[k]=r;p[k+1]=g;p[k+2]=b;p[k+3]=255}}
function round(x,y,w,h,rad,color){const [r,g,b]=rgb(color);for(let j=Math.max(0,y);j<Math.min(H,y+h);j++)for(let i=Math.max(0,x);i<Math.min(W,x+w);i++){const cx=Math.max(x+rad,Math.min(i,x+w-rad-1)),cy=Math.max(y+rad,Math.min(j,y+h-rad-1));if((i-cx)**2+(j-cy)**2>rad**2)continue;let k=(j*W+i)*4;p[k]=r;p[k+1]=g;p[k+2]=b;p[k+3]=255}}
const font={
A:"01110/10001/10001/11111/10001/10001/10001",B:"11110/10001/10001/11110/10001/10001/11110",C:"01111/10000/10000/10000/10000/10000/01111",
D:"11110/10001/10001/10001/10001/10001/11110",E:"11111/10000/10000/11110/10000/10000/11111",F:"11111/10000/10000/11110/10000/10000/10000",
G:"01111/10000/10000/10111/10001/10001/01111",H:"10001/10001/10001/11111/10001/10001/10001",I:"11111/00100/00100/00100/00100/00100/11111",
J:"00111/00010/00010/00010/10010/10010/01100",K:"10001/10010/10100/11000/10100/10010/10001",L:"10000/10000/10000/10000/10000/10000/11111",
M:"10001/11011/10101/10101/10001/10001/10001",N:"10001/11001/10101/10011/10001/10001/10001",O:"01110/10001/10001/10001/10001/10001/01110",
P:"11110/10001/10001/11110/10000/10000/10000",Q:"01110/10001/10001/10001/10101/10010/01101",R:"11110/10001/10001/11110/10100/10010/10001",
S:"01111/10000/10000/01110/00001/00001/11110",T:"11111/00100/00100/00100/00100/00100/00100",U:"10001/10001/10001/10001/10001/10001/01110",
V:"10001/10001/10001/10001/10001/01010/00100",W:"10001/10001/10001/10101/10101/10101/01010",X:"10001/10001/01010/00100/01010/10001/10001",
Y:"10001/10001/01010/00100/00100/00100/00100",Z:"11111/00001/00010/00100/01000/10000/11111",
" ":"00000/00000/00000/00000/00000/00000/00000","?":"01110/10001/00001/00010/00100/00000/00100",
"/":"00001/00001/00010/00100/01000/10000/10000","-":"00000/00000/00000/11111/00000/00000/00000"
};
function label(text,x,y,size,color){for(const ch of text.toUpperCase()){const rows=(font[ch]||font[" "]).split('/');for(let a=0;a<7;a++)for(let b=0;b<5;b++)if(rows[a][b]==="1")box(x+b*size,y+a*size,size,size,color);x+=size*7}}
box(0,0,W,H,"#F1F9F6");
round(32,25,1136,354,35,"#145F68");
round(63,58,155,55,16,"#FFDA83");label("FREE",84,75,5,"#164F5A");
label("LIFE WEATHER",247,76,5,"#F0FCF9");
label("WHEN IS IT DUE?",76,170,8,"#FFFFFF");
label("CAR / INSURANCE / APPLIANCES",81,304,4,"#FFE5A1");
const cards=[{x:50,name:"CAR",a:.81,b:.54},{x:432,name:"INSURANCE",a:.76,b:.43},{x:814,name:"APPLIANCE",a:.68,b:.34}];
for(const c of cards){round(c.x,404,335,170,22,"#D1E9E2");round(c.x,395,335,170,22,"#FFFFFF");round(c.x+20,420,295,41,10,"#E6F4F0");label(c.name,c.x+33,429,3,"#175D68");round(c.x+24,483,Math.round(c.a*280),17,8,"#58B8AA");round(c.x+24,517,Math.round(c.b*280),17,8,"#ECC16D")}
label("NO SIGN UP / FREE TO USE",375,594,3,"#416E70");
function crc(b){let c=0xffffffff;for(const x of b){c^=x;for(let n=0;n<8;n++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function chunk(t,data){const name=Buffer.from(t),l=Buffer.alloc(4),k=Buffer.alloc(4);l.writeUInt32BE(data.length);k.writeUInt32BE(crc(Buffer.concat([name,data])));return Buffer.concat([l,name,data,k])}
const header=Buffer.alloc(13);header.writeUInt32BE(W,0);header.writeUInt32BE(H,4);header[8]=8;header[9]=6;
const raw=Buffer.alloc(H*(1+W*4));for(let y=0;y<H;y++)p.copy(raw,y*(1+W*4)+1,y*W*4,(y+1)*W*4);
const out=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
await writeFile(resolve(dirname(fileURLToPath(import.meta.url)),'../public/ogp-compare.png'),out);
console.log('Generated OGP preview: 1200x630 PNG ('+out.length+' bytes)');
