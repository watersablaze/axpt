const {chromium}=require("playwright-core"),assert=require("node:assert/strict"),fs=require("node:fs");
const base=process.env.DOC_UX_LOCAL_URL;assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base??""));assert(fs.existsSync(chromium.executablePath()));
const secret="c".repeat(64),sample={name:"fixture.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4 fixture")};
(async()=>{
 const browser=await chromium.launch({executablePath:chromium.executablePath(),headless:true});
 try{
  const ctx=await browser.newContext({serviceWorkers:"block"});let leaks=0,checks=0,reserves=0,finalizes=0,providerAttempts=0,id="";
  await ctx.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),headers=await req.allHeaders(),body=req.postData()??"";
   if(req.url().includes(secret)||body.includes(secret)||Object.entries(headers).some(([k,v])=>v.includes(secret)&&!(k==="authorization"&&url.origin===base&&url.pathname==="/api/document-drop"&&v==="Bearer "+secret)))leaks++;
   if(url.origin!==base){providerAttempts++;return route.abort();}
   if(url.pathname!=="/api/document-drop"){if(!["GET","HEAD"].includes(req.method()))return route.abort();return route.continue();}
   assert.equal(headers.authorization,"Bearer "+secret);assert(!headers.referer?.includes(secret));assert.equal(req.method(),"POST");
   const data=req.postDataJSON(),reply=(v,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(v)});
   if(data.operation==="check"){checks++;return reply({available:true,institution:{reference:"FIX-A",name:"Fixture Institution",capacity:"Representative",recipientName:"Fixture Representative"}});}
   if(data.operation==="reserve"){if(!id)id=data.file.id;assert.equal(data.file.id,id);reserves++;return reply({existing:true,received:false,token:null});}
   if(data.operation==="finalize"){assert.equal(data.id,id);finalizes++;return reply(finalizes===1?{received:false,uploadRequired:true}:{id,received:true});}
   return reply({error:"Unexpected"},400);
  });
  const page=await ctx.newPage();page.setDefaultTimeout(30000);
  await page.goto(base+"/document-drop#"+secret,{waitUntil:"domcontentloaded"});
  await page.locator("button[data-dragging]").waitFor({state:"visible"});assert(checks>0);assert.equal(new URL(page.url()).hash,"");
  const state=await page.evaluate(async()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage},cookie:document.cookie,history:history.state,databases:await indexedDB.databases()}));assert(!state.includes(secret));assert(!(await ctx.cookies()).some(c=>c.value.includes(secret)));assert.equal(leaks,0);console.log("PASS fragment stripped and bearer confined to exact same-origin API; no observed storage exposure");
  await page.locator('input[type="file"]').setInputFiles(sample);await page.getByText("fixture.pdf",{exact:true}).waitFor({state:"visible"});
  const providerBefore=providerAttempts;
  await page.getByRole("button",{name:"Send files",exact:true}).click();await page.getByText(/Not confirmed — retry/).waitFor({state:"visible"});assert.equal(reserves,1);assert.equal(finalizes,1);assert.equal(providerAttempts,providerBefore);console.log("PASS suspended missing reservation cannot initiate provider upload");
  await page.getByRole("button",{name:"Retry remaining files",exact:true}).click();await page.getByRole("heading",{name:"Files received",exact:true}).waitFor({state:"visible"});assert.equal(reserves,2);assert.equal(finalizes,2);assert.equal(providerAttempts,providerBefore);assert.equal(leaks,0);console.log("PASS recovery-only replay preserves original file and synthetic receipt");
  await ctx.close();console.log("AXPT_DROP_01H1_BROWSER_PASS 3");
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e.message??e).replace(/[a-f0-9]{64}/gi,"[REDACTED]"));process.exitCode=1;});
