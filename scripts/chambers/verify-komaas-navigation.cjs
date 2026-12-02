const assert=require('node:assert/strict');const fs=require('node:fs');const p=fs.readFileSync('app/chambers/komaas/KomaasChamberClient.tsx','utf8');const m=fs.readFileSync('app/chambers/rehearsal/KomaasMattersStage.tsx','utf8');
for(const name of ['KomaasHomeStage','KomaasNetworkStage','KomaasMattersStage','SharedChamberShell']) assert(p.includes(name));
assert(!p.includes('ChamberDevelopmentControls'));assert(!m.includes('/french-ward/loe-intake'));assert(m.includes('Request invitation'));assert([...m.matchAll(/<(?:input|textarea)\b[^>]*>/g)].every(x=>/\bdisabled\b/.test(x[0])));
console.log('PASS static navigation and disabled writer checks; mounted navigation NOT tested');
