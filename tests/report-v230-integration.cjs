"use strict";
// Regression check: build the same synthetic individual and team with both
// artifacts. Never use the daily profile, real names or external AI services.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("./helpers/playwright.cjs");
const {createFixture} = require("./helpers/longitudinal-fixture.cjs");
const root = path.resolve(__dirname, "..");

async function seed(page) {
  await page.waitForFunction(()=>window.App?.ready);
  assert.equal(await page.evaluate(()=>App.ready), true);
  return page.evaluate(async code=>{
    const f=(0,eval)("("+code+")")(window,2), lib=RingsideModel.libraryDefaults();
    Object.assign(lib,{schema:3, catalog:f.catalog, groups:[{id:"roster",name:"合成测试队"}],
      evaluationProfiles:[RingsideEvaluation.serializeProfile(f.profile)], defaultEvaluationProfileId:f.profile.id});
    lib.athletes=[0,1,2].map(i=>{
      const id="fixture-"+i, name="合成队员"+(i+1);
      const records=f.records.map((r,j)=>{
        r=structuredClone(r);
        Object.assign(r,{demo:false, recordId:id+"-r"+j,athleteId:id,evaluationProfileId:f.profile.id});
        Object.assign(r.athlete,{name,sex:"男",date:"2026-11-0"+(j+1),birthDate:"2000-01-01"});
        r.narrative={text:"人工复核内容",html:"<p>人工复核内容</p>",origin:"manual",revision:2};
        for(const k of Object.keys(r.enabled))r.enabled[k]=["iso","imtp","cmj","fms","sj","dj"].includes(k);
        r.data.cmj.forEach(t=>t.height+=i*2);
        return r;
      });
      return {id,name,profile:RingsideModel.profileFromRecord(records[0]),groupId:"roster",archived:false,deletedAt:null,records};
    });
    lib.activeAthleteId=lib.athletes[0].id;
    lib.activeRecordId=lib.athletes[0].records[1].recordId;
    await App.importPayload(lib,"replace-library");
    await App.showReport(false);
    return {profileId:f.profile.id,mode:"best",window:{kind:"custom",from:"2026-11-01",to:"2026-11-02"},
      participants:lib.athletes.map(a=>({athleteId:a.id,recordId:a.records[1].recordId})),groupId:"roster"};
  },createFixture.toString());
}

// Text, geometry and both views of a given build must agree exactly. When
// comparing two builds, keep a separate record of rasterization differences;
// a few anti-aliased pixels on Windows may change with paint order.
const captures=new WeakMap();
async function compareVersions(browser,before,after,kind) {
  const a=before[kind], b=after[kind];
  for(const key of ["text","size","origin"]) assert.deepEqual(a[key],b[key],kind+" "+key);
  if(a.pixels===b.pixels){console.log("Identical summary pixels",kind);return;}
  const page=await browser.newPage();
  try {
    const measure=await page.evaluate(async encoded=>{
      async function raw(s) {
        const img=new Image();img.src="data:image/png;base64,"+s;await img.decode();
        const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
        const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,c.width,c.height);
      }
      const [left,right]=await Promise.all(encoded.map(raw)), {width:w,height:h}=left;
      let changed=0,visible=0,minX=w,minY=h,maxX=0,maxY=0,maxDelta=0,total=0;
      for(let i=0;i<left.data.length;i+=4){
        let delta=0;
        for(let j=i;j<i+4;++j)delta=Math.max(delta,Math.abs(left.data[j]-right.data[j]));
        if(!delta)continue;
        changed++;total+=delta;maxDelta=Math.max(maxDelta,delta);
        if(delta>3)visible++;
        const x=(i/4)%w,y=Math.floor((i/4)/w);
        minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);
      }
      return {changed,visible,maxDelta,total,area:w*h,box:[minX,minY,maxX,maxY]};
    },[captures.get(a),captures.get(b)].map(buf=>buf.toString("base64")));
    console.log("Summary pixel delta",kind,JSON.stringify(measure));
    // No more than 0.005% visibly different pixels, and less than 1/100
    // of a single intensity level on average across the full image.
    assert.ok(measure.visible<=measure.area*.00005 && measure.total<=measure.area*.01,
      kind+" summary differs outside permitted regions");
  } finally {await page.close()}
}

async function capture(page){
  const block=page.locator("#summary");
  // Playwright's default scroll-into-view depends on font metrics and on
  // which control was last clicked. Keep all summary pixels in one viewport.
  await block.evaluate(node=>{
    for (let p=node.parentElement;p;p=p.parentElement) p.scrollTo({top:0,left:0,behavior:"instant"});
  });
  await block.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.mouse.move(0,0);
  await page.evaluate(()=>document.activeElement?.blur());
  await page.evaluate(async()=>{window.scrollTo({top:0,behavior:"instant"});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await page.waitForTimeout(230);
  // A font or the report sidebar may still be settling when the view
  // changes. Keep the equality check strict after two identical frames.
  let shot;
  for (let i=0;i<5;i++) {
    const current=await block.screenshot({animations:"disabled",caret:"hide"});
    if (shot?.equals(current)) break;
    assert.ok(i<4,"summary did not settle");
    shot=current;
    await page.waitForTimeout(100);
  }
  if(process.env.MB_CAPTURE)fs.writeFileSync("output/v230/"+process.env.MB_CAPTURE+(++capture.id)+".png",shot);
  const box=await block.boundingBox();
  assert.ok(box.y>=0 && box.y+box.height<=page.viewportSize().height, "summary must be fully visible");
  // Decode to real pixels, as PNG metadata and compression are not visual.
  const result=await page.evaluate(async encoded=>{
    const img=new Image();img.src="data:image/png;base64,"+encoded;await img.decode();
    const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
    const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    return {size:[c.width,c.height],hash:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data))).map(v=>v.toString(16).padStart(2,"0")).join("")};
  },shot.toString("base64"));
  console.log("summary bounds",JSON.stringify(box),result.hash);
  const frame={text:await block.innerText(),pixels:result.hash,size:result.size,origin:[box.x,box.y]};
  captures.set(frame,shot);return frame;
}
capture.id=0;
// Only the personal closing card and the body-map markers/neutral legend changed.
// Compare everything else at full resolution, and also compare the current
// coach/professional views without masking any part of the summary.
async function stableSummary(page) {
  const style=await page.addStyleTag({content:`
    #reportView:not([data-team="true"]) #summary #microCards > .micro-card:last-child > *,
    #reportView:not([data-team="true"]) #bodyChart .viz-region,
    #reportView:not([data-team="true"]) #bodyChart svg > line,
    #summary .screen-layout + .card-foot .legend > span:has(.dot.gray) {display:none!important}
    #summary .screen-layout + .card-foot .legend .dot.amber {visibility:hidden!important}
  `});
  try {return await capture(page);}
  finally {await style.evaluate(node=>node.remove());}
}
async function run(browser,file,old){
  const page=await browser.newPage({viewport:{width:1440,height:1800},locale:"zh-CN"});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(file)).href);
  const team=await seed(page);
  // The asynchronous save toast floats over the report but is not part of it.
  // The independently tested toolbar above the summary is 13px shorter in
  // 2.30.1. Exclude it so both captures have the same absolute raster origin.
  await page.addStyleTag({content:"#toast {visibility:hidden!important} #reportView>.hero {display:none!important}"});
  const headings=await page.locator("#microCards > .micro-card h3").allTextContents();
  assert.equal(headings.length,4);
  assert.equal(headings[3],old ? "优势" : "训练方向");
  const person=await stableSummary(page);
  if(!old){
    assert.equal(await page.locator('[data-coach-mode="professional"]').getAttribute("aria-pressed"),"true");
    const fullSummary=await capture(page);
    const initialSummaryMarkup=await page.locator("#summary").innerHTML();
    const result=await page.evaluate(()=>{
      const rec=App.effectiveRecord(), profile=RingsideEvaluation.serializeProfile(App.getLibrary().evaluationProfiles[0]);
      const raw=App.stats().raw.dsi;
      const a=structuredClone(profile);a.settings.thresholds.dsi={low:.5,high:.72,inclusive:true};
      RingsideEvaluation.validateProfile(a);
      const b=structuredClone(a);b.settings.thresholds.dsi.low=.72;
      let rejected=false;try{RingsideEvaluation.validateProfile(b)}catch(e){rejected=/DSI/.test(e.message)}
      const saved=RingsideEvaluation.serializeProfile(RingsideEvaluation.normalizeProfile(a));
      const copy=RingsideEvaluation.resolve(App.getState(),saved);
      const facts=App.facts();
      return {raw,after:RingsideModel.stats(copy).raw.dsi,person:rec.athlete.name,
        thresholds:copy.rules.dsi,rejected,assessment:!!facts.assessment,version:RingsideBuild.version};
    });
    assert.deepEqual(result.thresholds,{low:.5,high:.72,inclusive:true});
    assert.ok(result.rejected && result.assessment);assert.equal(result.after,result.raw);
    await page.locator('[data-coach-mode="coach"]').click();
    await page.locator('[data-coach-mode="coach"][aria-pressed="true"]').waitFor();
    const currentSummary=await capture(page);
    assert.equal(currentSummary.text,fullSummary.text);
    if (currentSummary.pixels!==fullSummary.pixels)
      console.log("same summary DOM",initialSummaryMarkup===await page.locator("#summary").innerHTML());
    assert.deepEqual(currentSummary,fullSummary);
    const html=await page.evaluate(()=>App.exportHTMLString());
    assert.equal(html.includes("合成队员2"),false);
    assert.ok(html.includes("人工复核内容"));
    console.log("PASS evaluation settings, measurement preservation, single-report isolation, summary on mode change");
  }
  const selected=await page.evaluate(async opts=>App.selectTeam(opts),team);
  assert.ok(selected,"team report not selected");
  await page.waitForFunction(()=>App.getTeam()?.people.length===3);
  const group=await stableSummary(page);
  if(!old){
    assert.equal(await page.locator("#reportAssessment").innerText(),"");
    assert.equal(await page.locator("#reportAssessment").isVisible(),false);
    assert.ok(await page.locator("[data-team-batch]").isVisible());
    assert.ok(await page.locator("[data-training-panel]").count()>0);
    const check=await page.evaluate(()=>{
      const doc=App.getTeamDocument();
      doc.views.batch={unapproved:"private-draft"};
      return JSON.stringify(RingsideTeam.facts(doc.snapshot,doc.views)).includes("private-draft");
    });
    assert.equal(check,false);
    console.log("PASS report switching, batch entry, draft isolation");
  }
  assert.deepEqual(errors,[]);
  await page.close();
  return {person,group};
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.MB_BROWSER||"chrome",headless:true});
  try{
    const baseline=process.argv[2];
    const old=baseline?await run(browser,baseline,true):null;
    const next=await run(browser,path.join(root,"MotionBench.html"),false);
    if(old){for(const kind of ["person","group"])await compareVersions(browser,old,next,kind);console.log("PASS summary text, geometry and visual regression outside the training card and markers");}
    console.log("unchanged summary regions SHA-256",next.person.pixels,next.group.pixels);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
