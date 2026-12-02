'use strict';
// Offline proposal, not an application validator or writer.
const { createHash } = require('node:crypto');
const sets = new Set(['authority','objectives','capacity','documents']);
const optional = new Set(['registration','telephone','intention','quantity','origin','location','valuation','additional','supply']);
const affirmations = new Set(['ethicalAffirmation','accuracyAffirmation','nonBindingAffirmation']);
const required = new Set(['legalName','jurisdiction','representative','position','email','mission','classification','ownership','readiness','valuationStatus']);
function string(s) {
  if (typeof s !== 'string') throw Error('STRING_REQUIRED');
  for (let i=0;i<s.length;i++) {
    let c=s.charCodeAt(i);
    if(c>=0xd800&&c<=0xdbff){ const d=s.charCodeAt(++i); if(!(d>=0xdc00&&d<=0xdfff)) throw Error('INVALID_UNICODE'); }
    else if(c>=0xdc00&&c<=0xdfff) throw Error('INVALID_UNICODE');
  }
  return s;
}
function canonical(v) {
  if(v===null||typeof v==='boolean')return JSON.stringify(v);
  if(typeof v==='string')return JSON.stringify(string(v));
  if(typeof v==='number'){if(!Number.isSafeInteger(v)||Object.is(v,-0))throw Error('NUMBER_OUTSIDE_LOE_DOMAIN');return JSON.stringify(v);}
  if(Array.isArray(v)){if(Object.keys(v).length!==v.length||Array.from({length:v.length},(_,i)=>Object.hasOwn(v,i)).some(x=>!x))throw Error('ARRAY_SHAPE');return '['+v.map(canonical).join(',')+']';}
  if(v&&[Object.prototype,null].includes(Object.getPrototypeOf(v))){return '{'+Object.keys(v).sort().map(k=>JSON.stringify(string(k))+':'+canonical(v[k])).join(',')+'}';}
  throw Error('UNSUPPORTED_VALUE');
}
function quantity(s){
  if(!/^\d+(?:\.\d+)?$/.test(s)||s.length>500||!Number.isFinite(Number(s))||Number(s)<=0)throw Error('INVALID_QUANTITY');
  let [a,b='']=s.split('.');a=a.replace(/^0+(?=\d)/,'');b=b.replace(/0+$/,'');return a+(b?'.'+b:'');
}
// Input must already be a successful canonical validateLoeParticulars result.
// This stage does not replace field-choice validation, conditional validation, or authorization.
function normalizeValidated(v){
  if(!v||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw Error('INVALID_PARTICULARS');
  const out=Object.create(null);
  for(const [k,x] of Object.entries(v)){
    if(sets.has(k)){if(!Array.isArray(x)||!x.length||x.some(y=>!/^[_A-Z]+$/.test(string(y)))||new Set(x).size!==x.length)throw Error('INVALID_SET');out[k]=[...x].sort();}
    else if(affirmations.has(k)){if(x!==true)throw Error('AFFIRMATION_REQUIRED');out[k]=true;}
    else if(required.has(k)||optional.has(k)){if(x===undefined&&optional.has(k))continue;let y=string(x).trim();if(!y){if(optional.has(k))continue;throw Error('REQUIRED');}out[k]=k==='quantity'?quantity(y):y;}
    else throw Error('UNKNOWN_FIELD');
  }
  for(const k of [...required,...sets,...affirmations])if(!Object.hasOwn(out,k))throw Error('MISSING_FIELD');
  return out;
}
function digest(v){return createHash('sha256').update(canonical(v),'utf8').digest('hex');}
module.exports={canonical,normalizeValidated,digest,quantity};
