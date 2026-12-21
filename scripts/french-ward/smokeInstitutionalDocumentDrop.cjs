const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const base=process.env.DOC_UX_LOCAL_URL;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base??""));
assert(fs.existsSync(chromium.executablePath()));
const secret="c".repeat(64);
const contextInfo={reference:"FIX-A",name:"Fixture Institution A",capacity:"Recognized representative",recipientName:"Fixture Representative"};
const sample=name=>({name,mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4 synthetic fixture")});
(async()=>{
 const browser=await chromium.launch({executablePath:chromium.executablePath(),headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  let checks=0,attempts=0,reservedId="",confirmed=0;
  const pass=label=>console.log("PASS INSTITUTION "+label);
  await ctx.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==base)return route.abort();
    if(url.pathname!=="/api/document-drop"){
      if(!["GET","HEAD"].includes(req.method())||url.pathname.startsWith("/api/admin/"))return route.abort();
      return route.continue();
    }
    assert.equal(req.method(),"POST");assert.equal(req.headers().authorization,"Bearer "+secret);
    const data=req.postDataJSON();
    const reply=(body,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
    if(data.operation==="check"){assert.deepEqual(data,{operation:"check"});checks++;return reply({available:true,institution:contextInfo});}
    if(data.operation==="reserve"){
      assert.deepEqual(Object.keys(data).sort(),["file","operation"]);
      assert.deepEqual(Object.keys(data.file).sort(),["context","id","name","notes","size"]);
      assert.equal(data.file.context,"");assert.equal(data.file.notes,"");
      if(!reservedId)reservedId=data.file.id;
      assert.equal(data.file.id,reservedId);attempts++;
      return reply({existing:true,received:false});
    }
    if(data.operation==="finalize"){
      assert.deepEqual(data,{operation:"finalize",id:reservedId});confirmed++;
      return attempts===1?reply({error:"Synthetic interruption"},409):reply({id:reservedId,received:true});
    }
    return reply({error:"Unexpected operation"},400);
  });
  const page=await ctx.newPage();page.setDefaultTimeout(30000);
  const picker=page.locator("button[data-dragging]");
  const input=page.locator('input[type="file"]');
  const button=name=>page.getByRole("button",{name,exact:true});
  const visible=locator=>locator.waitFor({state:"visible"});
  await page.goto(base+"/document-drop",{waitUntil:"domcontentloaded"});
  await visible(page.getByText("Open your private AXPT reception link.",{exact:true}));
  assert.equal(await picker.count(),0);pass("MISSING_INVITATION_FAILS_CLOSED");
  await page.goto(base+"/document-drop#"+secret,{waitUntil:"domcontentloaded"});
  await visible(picker);await visible(page.getByText(contextInfo.name,{exact:true}));
  await visible(page.getByText(/Invitation assigned to Fixture Representative/));
  assert.equal(new URL(page.url()).hash,"");assert(checks>0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  pass("NEUTRAL_ENTRANCE_SERVER_RESOLVED_CONTEXT_AND_FRAGMENT_REMOVAL");
  // Picker is a native multiple input; no classification required.
  await input.setInputFiles([sample("first.pdf"),sample("second.pdf")]);
  await visible(page.getByText("first.pdf",{exact:true}));await visible(page.getByText("second.pdf",{exact:true}));
  await button("Remove").last().click();await visible(page.getByText("first.pdf",{exact:true}));
  assert.equal(await page.getByText("second.pdf",{exact:true}).count(),0);pass("MOBILE_MULTIPLE_SELECTION_AND_REMOVAL");
  await button("Send files").click();await visible(page.getByText(/Not confirmed — retry/));
  assert.equal(await button("Remove").count(),0);
  await button("Retry remaining files").click();await visible(page.getByRole("heading",{name:"Files received",exact:true}));
  assert.equal(attempts,2);assert.equal(confirmed,2);
  await page.getByText("Receipt details",{exact:true}).click();await visible(page.getByText(reservedId,{exact:true}));
  pass("NO_MANDATORY_CLASSIFICATION_AND_RETRY_RETENTION_AND_RECEIPT");
  await button("Send more files").click();await visible(picker);assert(await button("Send files").isDisabled());
  await visible(page.getByText(contextInfo.name,{exact:true}));pass("NEW_DELIVERY_RETAINS_INSTITUTIONAL_CONTEXT");
  await ctx.close();console.log("AXPT_INSTITUTIONAL_DROP_BROWSER_PASS 5");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
