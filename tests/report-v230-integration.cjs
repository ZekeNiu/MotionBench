"use strict";
// Regression check: build the same synthetic individual and team with both
// artifacts. Never use the daily profile, real names or external AI services.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("./helpers/playwright.cjs");
const {createFixture} = require("./helpers/longitudinal-fixture.cjs");
const applyReportTheme = require("./helpers/report-v2292-theme.cjs");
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
        r.narrative={text:"人工复核内容\n训练建议\n分侧力量练习",html:"<p>人工复核内容</p><h3>训练建议</h3><p>分侧力量练习</p>",origin:"manual",revision:2};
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
  return frame;
}
capture.id=0;
// Only the personal closing card and the body-map markers/neutral legend changed.
// Compare text across themes and pixels across independent renders of the same theme.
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
async function run(browser,file,old,checkDetails=false){
  const page=await browser.newPage({viewport:{width:1440,height:1800},locale:"zh-CN"});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(file)).href);
  if(old) await applyReportTheme(page);
  const team=await seed(page);
  // The asynchronous save toast floats over the report but is not part of it.
  // The independently tested toolbar above the summary is 13px shorter in
  // 2.30.1. Exclude it so both captures have the same absolute raster origin.
  await page.addStyleTag({content:"#toast {visibility:hidden!important} #reportView>.hero {display:none!important}"});
  const headings=await page.locator("#microCards > .micro-card h3").allTextContents();
  assert.equal(headings.length,4);
  assert.equal(headings[3],old ? "优势" : "训练方向");
  // Check the unmasked summary on an independent page. Repainting an SVG
  // after changing the comparison mask can change subpixel rasterization.
  if(checkDetails){
    assert.equal(await page.locator("#reportAssessment,.mb-assessment,[data-coach-mode],.mb-coach-options,.mb-coach-table").count(),0);
    assert.equal(await page.evaluate(()=>typeof window.MBCoachView),"undefined");
    assert.equal(await page.locator("#interpretation #narrativeView").innerText(),"人工复核内容");
    assert.equal(await page.locator("#training #trainingView").innerText(),"分侧力量练习");
    assert.doesNotMatch(await page.locator("#data").textContent(),/人工复核内容|分侧力量练习|综合能力判读|能力综合判读|成绩表设置|教练版/);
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
    const details=page.locator("#performanceDetail");
    const wasOpen=await details.evaluate(n=>n.open);
    // Native activation keeps the summary in the same viewport, avoiding
    // subpixel changes from scrolling the SVGs offscreen and back.
    const toggle=()=>details.locator(":scope > summary").evaluate(node=>node.click());
    await toggle();
    assert.equal(await details.evaluate(n=>n.open),!wasOpen);
    await toggle();
    assert.equal(await details.evaluate(n=>n.open),wasOpen);
    const currentSummary=await capture(page);
    assert.equal(currentSummary.text,fullSummary.text);
    if (currentSummary.pixels!==fullSummary.pixels)
      console.log("same summary DOM",initialSummaryMarkup===await page.locator("#summary").innerHTML());
    assert.deepEqual(currentSummary,fullSummary);
    const html=await page.evaluate(()=>App.exportHTMLString());
    assert.equal(html.includes("合成队员2"),false);
    assert.ok(html.includes("人工复核内容") && html.includes("分侧力量练习"));
    console.log("PASS evaluation settings, measurement preservation, single-report isolation, distinct narratives and summary after chart toggles");
    assert.deepEqual(errors,[]);
    await page.close();
    return;
  }
  const person=await stableSummary(page);
  const selected=await page.evaluate(async opts=>App.selectTeam(opts),team);
  assert.ok(selected,"team report not selected");
  await page.waitForFunction(()=>App.getTeam()?.people.length===3);
  const group=await stableSummary(page);
  if(!old){
    assert.equal(await page.locator("#reportAssessment,.mb-assessment,[data-coach-mode],.mb-coach-options,.mb-coach-table").count(),0);
    assert.equal(await page.locator("#interpretation #narrativeView, #training #trainingView").count(),2);
    assert.doesNotMatch(await page.locator("#interpretation,#training").allTextContents().then(t=>t.join("")),/人工复核内容|分侧力量练习/);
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
  // Chrome's GPU rasterizer can round antialiased SVG marker edges differently
  // on consecutive captures of an idle page. Use software rendering for both
  // builds so we can compare every decoded pixel without a tolerance.
  const browser=await chromium.launch({channel:process.env.MB_BROWSER||"chrome",headless:true,args:["--disable-gpu"]});
  try{
    const baseline=process.argv[2];
    await run(browser,path.join(root,"MotionBench.html"),false,true);
    const old=baseline?await run(browser,baseline,true):null;
    const next=await run(browser,path.join(root,"MotionBench.html"),false);
    if(old){
      for(const key of ["person","group"]) {
        // Only the explanatory captions were retired from the summary.
        const captions = ["动作质量 · 双侧差异 · 关节平衡","按评价方案给分，满分 100 分","有效维度不足 3 项，显示已有评分。"];
        let expected = old[key].text.replace(/\s/g,"");
        for (const caption of captions) {
          expected = expected.replace(caption.replace(/\s/g,""), "");
          assert.ok(!next[key].text.includes(caption));
        }
        assert.equal(next[key].text.replace(/\s/g,""),expected,key+" summary content");
        assert.ok(next[key].size.every(n=>n>0));
      }
      assert.deepEqual(next,await run(browser,path.join(root,"MotionBench.html"),false));
      console.log("PASS summary content across releases and deterministic graphite rendering");
    }
    console.log("summary regions SHA-256",next.person.pixels,next.group.pixels);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
