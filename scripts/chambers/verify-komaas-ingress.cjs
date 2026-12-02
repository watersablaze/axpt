const assert=require('node:assert/strict');const fs=require('node:fs');const s=fs.readFileSync('app/chambers/komaas/page.tsx','utf8');
for(const token of ['getSessionFromCookie()','getPrincipal()','resolveKomaasChamberAdmissionWithClient({','if (!admission.allowed) notFound()','force-dynamic']) assert(s.includes(token),token);
assert(s.indexOf('if (!admission.allowed)')<s.indexOf('return <KomaasChamberClient'));
console.log('PASS static route guard order; mounted runtime NOT tested');
