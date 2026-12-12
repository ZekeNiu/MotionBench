"use strict";
const assert = require("node:assert/strict");
const {pathToFileURL} = require("node:url");
const fs = require("node:fs"), path = require("node:path");
const {chromium} = require("./helpers/playwright.cjs");
const root = path.resolve(__dirname,".."), out = path.join(root,"output/v2302/editor");
const html = path.join(root,"MotionBench.html");
const errors=[];
async function check(){
  const browser = await chromium.launch({channel:"chrome"});
  fs.mkdirSync(out,{recursive:true});
  try {
    const page = await browser.newPage({viewport:{width:1350,height:920},locale:"zh-CN",offline:true});
    page.setDefaultTimeout(14000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",dialog=>dialog.accept());
    await page.goto(pathToFileURL(html).href);
    await page.evaluate(async()=>{
      await App.ready;
      const record=RingsideModel.sampleRecord();
      record.narrative.html="<h3>主要发现</h3><p><strong>原始解读</strong>保留格式。</p><h3>训练优先级</h3><ol><li>原始训练建议</li></ol>";
      record.narrative.text=RingsideModel.htmlToText(record.narrative.html);
      record.narrative.origin="manual";
      await App.importPayload(RingsideModel.recordEnvelope(record));
      await App.showReport(false);
    });
    const by=id=>page.locator("#"+id);
    const state=()=>page.evaluate(()=>App.getState().narrative);
    const first=await state();
    const show=()=>page.evaluate(async()=>{await App.saveNow();await App.showReport(false);});
    assert.match(first.html,/原始解读/);
    assert.equal(await by("narrativeView").locator("strong").textContent(),"原始解读");
    assert.equal(await by("trainingView").locator("li").textContent(),"原始训练建议");
    await by("reportTrainingButton").click();
    await show();
    assert.deepEqual(await state(),first,"opening the editors must not migrate stored text");
    await by("reportTrainingButton").click();
    await by("trainingEditor").fill("");
    await by("trainingEditor").pressSequentially("单腿蹲，每侧完成 3 组，每组 6 次。");
    await page.evaluate(()=>{
      const s=getSelection(),r=document.createRange();
      r.selectNodeContents(document.getElementById("trainingEditor"));s.removeAllRanges();s.addRange(r);App.format("bold");
    });
    await show();
    assert.equal(await by("narrativeView").locator("strong").textContent(),"原始解读");
    assert.match(await by("trainingView").innerHTML(),/<(?:b|strong)>单腿蹲/);
    await by("reportNarrativeButton").click();
    await by("interpEditor").fill("双侧起跳时，左侧发力小于右侧。");
    await show();
    const edited=await state();
    assert.equal((await by("trainingView").innerText()).trim(),"单腿蹲，每侧完成 3 组，每组 6 次。");
    assert.doesNotMatch(await by("narrativeView").innerText(),/单腿蹲/);
    const file=path.join(out,"reopened.html");
    fs.writeFileSync(file,await page.evaluate(()=>App.exportHTMLString()));
    for(const location of [html,file]){
      await page.goto(pathToFileURL(location).href + "?r=check");
      await page.evaluate(async()=>{await App.ready;await App.showReport(false);});
      assert.match(await by("narrativeView").innerHTML(),/双侧起跳/);
      assert.match(await by("trainingView").innerHTML(),/<(?:b|strong)>单腿蹲/);
      assert.equal((await state()).html,edited.html);
      assert.equal(await page.locator("#reportView .narrative-card:visible").count(),2);
    }
    await by("reportTrainingButton").click();
    await by("trainingEditor").fill("");
    await show();
    assert.match(await by("narrativeView").innerHTML(),/双侧起跳/);
    assert.equal((await by("trainingView").innerText()).trim(),"");
    assert.doesNotMatch((await state()).html,/训练建议|单腿蹲/);
    await page.evaluate(()=>App.localDraft());
    await by("applyDraftButton").click();
    await show();
    assert.match(await by("narrativeView").innerText(),/主要发现/);
    assert.doesNotMatch(await by("narrativeView").innerText(),/训练优先级|执行建议/);
    assert.match(await by("trainingView").innerText(),/执行建议/);
    assert.equal(await page.locator("#interpretation #adviceCardView").count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS unchanged legacy text, independent editing, rich formatting, clearing, reload, editable HTML and local draft");
  } finally {await browser.close();}
}
check().catch(e=>{console.error(e);process.exitCode=1;});
