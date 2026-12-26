import {open,type FileHandle} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInflateRaw} from 'node:zlib';
import {Writable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {hasSignature} from '../../documents/media-signature';

const MiB=1024*1024;
const MAX_FILE=250*MiB,MAX_EXPANDED=512*MiB,MAX_ENTRIES=10000,MAX_DIRECTORY=16*MiB;
const office:Readonly<Record<string,string>>={
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'word/document.xml',
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xl/workbook.xml',
 'application/vnd.openxmlformats-officedocument.presentationml.presentation':'ppt/presentation.xml'
};
const requireOK=(condition:unknown):void=>{if(!condition)throw Error('Unqualified media structure');};
async function read(h:FileHandle,offset:number,length:number,signal:AbortSignal){
 signal.throwIfAborted();
 requireOK(Number.isSafeInteger(offset)&&Number.isSafeInteger(length)&&offset>=0&&length>=0);
 const b=Buffer.alloc(length);let n=0;
 while(n<length){signal.throwIfAborted();const r=await h.read(b,n,length-n,offset+n);requireOK(r.bytesRead>0);n+=r.bytesRead;}
 return b;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;});
function crcUpdate(crc:number,b:Buffer){for(const v of b)crc=(crc>>>8)^crcTable[(crc^v)&255];return crc>>>0;}
type Entry={name:string;raw:Buffer;flags:number;method:number;crc:number;packed:number;size:number;offset:number};
function checkExtra(b:Buffer){
 for(let p=0;p<b.length;){
  requireOK(p+4<=b.length);
  const tag=b.readUInt16LE(p),n=b.readUInt16LE(p+2);p+=4;
  // Only ordinary timestamp/UID extras; no alternate names, ZIP64 or encryption metadata.
  requireOK([0x5455,0x7875,0x000a,0x5855].includes(tag)&&p+n<=b.length);p+=n;
 }
}
function entryName(raw:Buffer,flags:number){
 requireOK(raw.length>0&&raw.length<=1024);
 if(!(flags&0x800))requireOK(raw.every(c=>c<128));
 const name=new TextDecoder('utf-8',{fatal:true}).decode(raw);
 requireOK(!/[\x00-\x1f\x7f\\:]/.test(name)&&!name.startsWith('/')&&
  !name.replace(/\/$/,'').split('/').some(p=>!p||p==='.'||p==='..'));
 return name;
}
async function validateData(file:string,e:Entry,start:number,signal:AbortSignal,keep:boolean):Promise<Buffer|undefined>{
 let n=0,crc=0xffffffff;const parts:Buffer[]=[];
 if(keep)requireOK(e.size<=256*1024);
 if(e.packed){
  const input=createReadStream(file,{start,end:start+e.packed-1});
  const sink=new Writable({write(chunk:Buffer,_encoding,cb){
   n+=chunk.length;
   if(n>e.size){cb(Error('Archive expansion mismatch'));return;}
   crc=crcUpdate(crc,chunk);if(keep)parts.push(Buffer.from(chunk));cb();
  }});
  if(e.method===8){const inflater=createInflateRaw();await pipeline(input,inflater,sink,{signal});requireOK(inflater.bytesWritten===e.packed);}
  else await pipeline(input,sink,{signal});
 }else requireOK(e.method===0&&e.size===0);
 requireOK(n===e.size&&((crc^0xffffffff)>>>0)===e.crc);
 return keep?Buffer.concat(parts):undefined;
}
async function standardZip(file:string,h:FileHandle,size:number,media:string,signal:AbortSignal){
 requireOK(size>=22);
 const tail=await read(h,Math.max(0,size-65557),Math.min(size,65557),signal);
 const ends:number[]=[];
 for(let i=tail.length-22;i>=0;i--)if(tail.readUInt32LE(i)===0x06054b50&&i+22+tail.readUInt16LE(i+20)===tail.length)ends.push(i);
 requireOK(ends.length===1);const end=ends[0],endAt=size-tail.length+end;
 const count=tail.readUInt16LE(end+10),centralSize=tail.readUInt32LE(end+12),centralStart=tail.readUInt32LE(end+16);
 requireOK(tail.readUInt16LE(end+4)===0&&tail.readUInt16LE(end+6)===0&&tail.readUInt16LE(end+8)===count&&
  count>0&&count<=MAX_ENTRIES&&centralSize<=MAX_DIRECTORY&&centralStart+centralSize===endAt);
 const d=await read(h,centralStart,centralSize,signal);
 const entries:Entry[]=[];const names=new Map<string,string>();let p=0,total=0;
 for(let i=0;i<count;i++){
  signal.throwIfAborted();requireOK(p+46<=d.length&&d.readUInt32LE(p)===0x02014b50);
  const flags=d.readUInt16LE(p+8),method=d.readUInt16LE(p+10),crc=d.readUInt32LE(p+16),packed=d.readUInt32LE(p+20),size=d.readUInt32LE(p+24);
  const nl=d.readUInt16LE(p+28),xl=d.readUInt16LE(p+30),cl=d.readUInt16LE(p+32),offset=d.readUInt32LE(p+42),made=d.readUInt16LE(p+4);
  requireOK((flags&~0x080e)===0&&(method===0||method===8)&&(method!==0||packed===size)&&d.readUInt16LE(p+34)===0&&
   p+46+nl+xl+cl<=d.length&&size<=MAX_FILE&&packed<=MAX_FILE&&offset<centralStart);
  const raw=d.subarray(p+46,p+46+nl),name=entryName(raw,flags);checkExtra(d.subarray(p+46+nl,p+46+nl+xl));
  const key=name.replace(/\/$/,'').normalize('NFC').toLowerCase();requireOK(!names.has(key));names.set(key,name);
  if((made>>>8)===3){const mode=(d.readUInt32LE(p+38)>>>16)&0xf000;requireOK(mode===0||mode===0x8000||mode===0x4000);}
  requireOK(!name.endsWith('/')||size===0);
  total+=size;requireOK(total<=MAX_EXPANDED);
  entries.push({name,raw,flags,method,crc,packed,size,offset});p+=46+nl+xl+cl;
 }
 requireOK(p===d.length);
 const root=office[media];
 if(root){
  const exact=new Set(entries.map(e=>e.name));
  requireOK(['[Content_Types].xml','_rels/.rels',root].every(name=>entries.some(e=>e.name===name&&e.size>0)));
  requireOK(!Object.values(office).some(other=>other!==root&&exact.has(other)));
  requireOK(!entries.some(e=>/(?:^|\/)vbaProject\.bin$/i.test(e.name)));
 }else requireOK(media==='application/zip');
 // No unreferenced bytes, overlapping local records or disagreeing headers.
 let cursor=0;let manifest:Buffer|undefined;
 for(const e of entries.sort((a,b)=>a.offset-b.offset)){
  signal.throwIfAborted();requireOK(e.offset===cursor&&cursor+30<=centralStart);
  const l=await read(h,cursor,30,signal);
  const nl=l.readUInt16LE(26),xl=l.readUInt16LE(28),start=cursor+30+nl+xl,after=start+e.packed;
  requireOK(l.readUInt32LE(0)===0x04034b50&&l.readUInt16LE(6)===e.flags&&l.readUInt16LE(8)===e.method&&after<=centralStart&&nl===e.raw.length);
  const raw=await read(h,cursor+30,nl,signal);requireOK(raw.equals(e.raw));checkExtra(await read(h,cursor+30+nl,xl,signal));
  const localValues=[l.readUInt32LE(14),l.readUInt32LE(18),l.readUInt32LE(22)],expected=[e.crc,e.packed,e.size];
  if(e.flags&8){
   requireOK(localValues.every((v,i)=>v===0||v===expected[i]));
   const marker=await read(h,after,4,signal),signed=marker.readUInt32LE()===0x08074b50;
   const next=after+(signed?16:12);requireOK(next<=centralStart);
   const descriptor=await read(h,after+(signed?4:0),12,signal);
   requireOK(expected.every((v,i)=>descriptor.readUInt32LE(i*4)===v));cursor=next;
  }else{requireOK(localValues.every((v,i)=>v===expected[i]));cursor=after;}
  const data=await validateData(file,e,start,signal,!!root&&e.name==='[Content_Types].xml');
  if(data)manifest=data;
 }
 requireOK(cursor===centralStart);
 if(root){
  requireOK(manifest);
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(manifest);
  // Conservative manifest recognition; not general XML/Office validity.
  requireOK(!/<!DOCTYPE|<!ENTITY|<!\[CDATA\[|macroEnabled/i.test(xml));
  const expected=media.replace('wordprocessingml.document','wordprocessingml.document.main+xml')
   .replace('spreadsheetml.sheet','spreadsheetml.sheet.main+xml').replace('presentationml.presentation','presentationml.presentation.main+xml');
  const tags=xml.replace(/<!--[^]*?-->/g,'').match(/<(?:\w+:)?Override\b[^<>]*\/>/g)??[];
  const matched=tags.filter(t=>{const part=t.match(/\bPartName\s*=\s*(["'])([^"']+)\1/);const type=t.match(/\bContentType\s*=\s*(["'])([^"']+)\1/);
   return part?.[2]==='/'+root&&type?.[2]===expected;});
  requireOK(matched.length===1);
 }
}
async function ordinaryVideo(h:FileHandle,size:number,media:string,signal:AbortSignal){
 let p=0,n=0,ftyp=false,moov=false,mdat=false;
 async function box(at:number,limit:number){
  requireOK(at+8<=limit);
  const b=await read(h,at,8,signal);let len=b.readUInt32BE(0),head=8;
  if(len===1){const big=await read(h,at+8,8,signal);const v=big.readBigUInt64BE();requireOK(v<=BigInt(limit-at));len=Number(v);head=16;}
  requireOK(len>=head&&at+len<=limit);return {type:b.toString('ascii',4,8),end:at+len,head};
 }
 while(p<size){
  signal.throwIfAborted();requireOK(++n<=10000);const b=await box(p,size);
  requireOK(['ftyp','free','skip','wide','mdat','moov'].includes(b.type));
  if(b.type==='ftyp'){requireOK(!ftyp&&p===0&&b.end-p-b.head>=8&&b.end-p<=4096);
   const brands=await read(h,p+b.head,b.end-p-b.head,signal);
   const major=brands.toString('ascii',0,4);requireOK(media==='video/quicktime'?major==='qt  ': /^(?:isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(major));ftyp=true;
  }
  if(b.type==='mdat'){requireOK(b.end>p+b.head);mdat=true;}
  if(b.type==='moov'){requireOK(!moov);let q=p+b.head,mvhd=false,trak=false;
   while(q<b.end){requireOK(++n<=10000);const child=await box(q,b.end);if(child.type==='mvhd')mvhd=true;if(child.type==='trak')trak=true;q=child.end;}
   requireOK(mvhd&&trak);moov=true;
  }
  p=b.end;
 }
 requireOK(ftyp&&moov&&mdat);
}
// Only an eligibility gate for clean malware clearance; not a document parser,
// proof of harmlessness, codec validator or institutional admission decision.
export async function eligibleMedia(file:string,media:string,signal:AbortSignal):Promise<boolean>{
 const deadline=(AbortSignal as typeof AbortSignal & { any(signals: AbortSignal[]): AbortSignal }).any([signal,AbortSignal.timeout(60000)]);
 const h=await open(file,'r');
 try{
  const {size}=await h.stat();requireOK(size>0&&size<=MAX_FILE);
  const first=await read(h,0,Math.min(size,16),deadline);
  requireOK(hasSignature(media,first));
  if(media==='image/png'){requireOK(size>=45);return (await read(h,size-12,12,deadline)).equals(Buffer.from('0000000049454e44ae426082','hex'));}
  if(media==='image/jpeg'){requireOK(size>=32);return (await read(h,size-2,2,deadline)).equals(Buffer.from([255,217]));}
  if(media==='application/pdf'){
   requireOK(/^%PDF-[12]\.\d/.test(first.toString('ascii')));
   const tail=(await read(h,Math.max(0,size-4096),Math.min(size,4096),deadline)).toString('latin1');
   const match=tail.match(/startxref\s+(\d+)\s+%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/);requireOK(match);
   const x=Number(match?.[1]);requireOK(Number.isSafeInteger(x)&&x>0&&x<size);
   const xref=(await read(h,x,Math.min(4096,size-x),deadline)).toString('latin1');
   return /^xref\b/.test(xref)||/^\d+\s+\d+\s+obj\b[^]*?\/Type\s*\/XRef\b/.test(xref);
  }
  if(media==='application/zip'||Object.hasOwn(office,media)){await standardZip(file,h,size,media,deadline);return true;}
  if(media==='video/mp4'||media==='video/quicktime'){await ordinaryVideo(h,size,media,deadline);return true;}
  return false;
 }catch{signal.throwIfAborted();return false;}finally{await h.close();}
}
