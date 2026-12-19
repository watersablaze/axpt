/* Local-only synthetic client regression. The actual administrative handler stays disabled. */
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {randomUUID} = require("node:crypto");
const BASE=process.env.DOC_UX_LOCAL_URL;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE??""));
const secret="a".repeat(64);
const sample=name=>({name,mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4 synthetic fixture")});
assert(fs.existsSync(chromium.executablePath()));

async function visible(locator){await locator.waitFor({state:"visible"});}
function ui(page){
  const picker=page.locator("button[data-dragging]");
  const zone=picker.locator("..");
  const input=page.locator('input[type="file"]');
  const button=name=>page.getByRole("button",{name,exact:true});
  const filename=name=>page.getByText(name,{exact:true});
  const drop=async(names)=>{
    const transfer=await page.evaluateHandle(names=>{
      const data=new DataTransfer();
      for(const name of names)data.items.add(new File(["%PDF-1.4 synthetic fixture"],name,{type:"application/pdf"}));
      return data;
    },names);
    try{for(const event of ["dragenter","dragover","drop"])await zone.dispatchEvent(event,{dataTransfer:transfer});}
    finally{await transfer.dispose();}
  };
  const removeAll=async()=>{while(await button("Remove").count())await button("Remove").first().click();};
  return {picker,input,button,filename,drop,removeAll};
}
async function test(browser,administrative){
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block"});
  const endpoint=administrative?"/api/admin/french-ward/document-inbox/intake":"/api/french-ward/drop";
  const contextId=randomUUID();
  let releases,hold=false,reserveCount=0,openCount=0,reservedId,cancelCount=0,count=0;
  const pass=name=>{count++;console.log("PASS "+(administrative?"ADMIN ":"RECIPIENT ")+name);};
  try{
    await context.route("**/*",async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==BASE)return route.abort();
      if(url.pathname!==endpoint){
        if(!["GET","HEAD"].includes(req.method())||url.pathname.startsWith("/api/admin/"))return route.abort();
        return route.continue();
      }
      assert.equal(req.method(),"POST");
      const data=req.postDataJSON();
      if(administrative){
        assert.equal(req.headers().authorization,undefined);
        if(data.operation!=="open")assert.equal(data.contextId,contextId);
        assert.equal(data.userId,undefined);
      }else assert.equal(req.headers().authorization,"Bearer "+secret);
      const reply=(body,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
      if(data.operation==="check"&&!administrative)return reply({available:true});
      if(data.operation==="open"&&administrative){
        assert.deepEqual(data,{operation:"open"});openCount++;
        return reply({id:contextId,expiresAt:new Date(Date.now()+86400000).toISOString()});
      }
      if(data.operation==="reserve"){
        reserveCount++;
        if(!reservedId)reservedId=data.file.id;
        assert.equal(data.file.id,reservedId);
        if(hold)await new Promise(r=>{releases=r;});
        return reply({existing:true,received:false});
      }
      if(data.operation==="finalize"){
        assert.equal(data.id,reservedId);
        return reserveCount===1?reply({error:"Synthetic confirmation failure"},409):reply({received:true,id:reservedId});
      }
      if(data.operation==="cancel"&&administrative){cancelCount++;return reply({changed:true});}
      return reply({error:"Unexpected operation"},400);
    });
    const page=await context.newPage();
    page.setDefaultTimeout(30000);
    page.on("pageerror",e=>console.error("BROWSER_ERROR",e.message));
    const {picker,input,button,filename,drop,removeAll}=ui(page);
    await page.goto(BASE+(administrative?"/doc-ux-01c-fixture":"/french-ward/drop#"+secret),{waitUntil:"domcontentloaded"});
    await visible(picker);
    assert.equal(new URL(page.url()).hash,"");

    await drop(["first.pdf","second.pdf"]);
    await visible(filename("first.pdf"));await visible(filename("second.pdf"));pass("MULTIPLE_FILE_DROP");
    await removeAll();assert.equal(await filename("first.pdf").count(),0);assert.equal(await filename("second.pdf").count(),0);assert(await button("Send files").isDisabled());pass("QUEUE_REMOVAL");
    await drop(["unsupported.exe"]);await visible(page.getByText("Some files were unsupported or exceeded 250 MiB.",{exact:true}));assert.equal(await filename("unsupported.exe").count(),0);pass("UNSUPPORTED_FILE_REJECTION");
    await picker.focus();const chooser=page.waitForEvent("filechooser");await page.keyboard.press("Enter");await (await chooser).setFiles(sample("keyboard.pdf"));await visible(filename("keyboard.pdf"));pass("KEYBOARD_FILE_PICKER");
    await removeAll();await input.setInputFiles([sample("native-one.pdf"),sample("native-two.pdf")]);await visible(filename("native-one.pdf"));await visible(filename("native-two.pdf"));pass("NATIVE_MULTIPLE_SELECTION");
    await removeAll();await page.setViewportSize({width:390,height:844});await visible(picker);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));await input.setInputFiles(sample("mobile.pdf"));await visible(filename("mobile.pdf"));pass("MOBILE_VIEWPORT_AND_FILE_INPUT");
    await removeAll();await page.setViewportSize({width:1280,height:900});await drop(["recovery.pdf"]);await visible(filename("recovery.pdf"));
    hold=true;await button("Send files").click();await visible(button("Sending…"));assert(await picker.isDisabled());assert(await input.isDisabled());await visible(page.getByRole("progressbar",{name:"Transfer progress for recovery.pdf"}));await drop(["blocked.pdf"]);assert.equal(await filename("blocked.pdf").count(),0);assert.equal(await button("Remove").count(),0);pass("BUSY_SELECTION_AND_REMOVAL_RESTRICTIONS");
    for(let i=0;i<200&&!releases;i++)await new Promise(r=>setTimeout(r,50));
    assert(releases,"reservation interception missing");hold=false;releases();
    await visible(page.getByText(/Not confirmed — retry/));assert.equal(await button("Remove").count(),0);pass("UNCONFIRMED_RESERVATION_PRESERVED");
    await button("Retry remaining files").click();await visible(page.getByRole("heading",{name:"Files received",exact:true}));assert.equal(reserveCount,2);pass("RECOVERY_REUSES_ORIGINAL_FILE_ID");
    assert.equal(await page.getByRole("progressbar",{name:"Transfer progress for recovery.pdf"}).evaluate(el=>el.value),100);await page.getByText("Receipt details",{exact:true}).click();await visible(filename(reservedId));pass("SYNTHETIC_RECEIPT_PRESENTATION");
    await button("Send more files").click();await visible(picker);assert.equal(await filename("recovery.pdf").count(),0);assert(await button("Send files").isDisabled());pass("NEW_DELIVERY_RESET");
    if(administrative){
      assert.equal(openCount,1);pass("SESSION_ENDPOINT_CONTEXT_REUSED_WITHOUT_BEARER");
      page.once("dialog",d=>d.accept());
      await button("Cancel remaining intake window").click();
      await visible(page.getByRole("heading",{name:"Intake cancelled",exact:true}));
      assert.equal(cancelCount,1);assert.equal(await picker.count(),0);pass("CANCELLATION_CLOSES_SELECTION_AND_RETAINS_RECEIPT_NOTICE");
    }
    assert.equal(count,administrative?13:11);
    console.log((administrative?"ADMIN":"RECIPIENT")+"_BROWSER_ASSERTIONS_PASS "+count);
  }finally{if(releases)releases();await context.close();}
}
(async()=>{const browser=await chromium.launch({executablePath:chromium.executablePath(),headless:true});
try{await test(browser,false);await test(browser,true);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
