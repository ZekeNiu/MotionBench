"use strict";
// All edits run in a temporary, offline browser profile with synthetic measurements.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");
const root=path.resolve(__dirname,"..");
const input=path.resolve(process.env.MOTIONBENCH_HTML || path.join(root,"MotionBench.html"));
const channel=process.argv.includes("--edge")?"msedge":"chrome";
const out=path.join(root,"output/playwright/project-intro",channel);
const description='介绍 <示例> & “项目”\n</textarea><img src=x onerror="window.untrusted=true">';
const errors=[];
async function main() {
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel,headless:true});
  const context=await browser.newContext({offline:true,locale:"zh-CN",viewport:{width:1440,height:960}});
  context.on("page", p=>p.on("pageerror",e=>errors.push(e.message)));
  const page=await context.newPage();
  page.on("dialog",d=>d.accept());
  page.setDefaultTimeout(12000);
  const ready=async p=>{
    await p.waitForFunction(()=>window.App?.ready);
    assert.equal(await p.evaluate(()=>App.ready),true);
  };
  const field=page.getByLabel("项目介绍",{exact:true});
  const click=(name,id)=>page.locator(`[data-manager-action="${name}"]${id?`[data-id="${id}"]`:""}`).first().click();
  const edit=async id=>{
    await page.evaluate(()=>App.openManagement("metrics"));
    await click("catalog-open",id);
    await click("catalog-edit",id);
    await field.waitFor();
  };
  const save=async()=>{
    await page.locator('#catalogForm [type="submit"]').click();
    await page.locator('#catalogModal').waitFor({state:"hidden"});
  };
  const show=async()=>{
    await page.locator("#workspaceBack").click();
    await page.locator("#reportView").waitFor();
  };
  const opening="#detail-cmj .test-context";
  async function readReport(p) {
    const disclosure=p.locator(opening);
    if(!(await disclosure.evaluate(n=>n.open)))await disclosure.locator("summary").press("Enter");
    await disclosure.locator(".test-introduction").waitFor();
    assert.equal(await disclosure.locator("img").count(),0);
    return disclosure.locator(".test-introduction").textContent();
  }
  try {
    await page.goto(pathToFileURL(input).href);
    await ready(page);
    const before=await page.evaluate(async()=>{
      const r=RingsideModel.sampleRecord();r.demo=false;r.athlete.name="合成运动员";
      await App.importPayload(RingsideModel.recordEnvelope(r,RingsideEvaluation.create(r)),"replace-library");
      await App.showReport(false);
      const id=App.getState().recordId, catalog=App.getLibrary().catalog;
      return {id,initial:RingsideTests.projectDescription(catalog,"cmj"),
        method:catalog.protocol.cmj,stored:RingsideEvaluation.canonical(await App.getRepository().loadRecord(id)),
        catalog:JSON.parse(JSON.stringify(catalog))};
    });
    assert.ok(before.initial);
    await edit("cmj");
    assert.equal(await field.inputValue(),before.initial);
    assert.equal(await page.locator("#catalogProtocol").inputValue(),before.method);
    await field.fill(description);
    assert.equal(await page.locator("#catalogChangePreview img").count(),0);
    await save();
    const output=page.locator('[data-catalog-description] p');
    assert.equal(await output.textContent(),description);
    assert.equal(await output.locator("img").count(),0);
    const after=await page.evaluate(async id=>{
      const catalog=(await App.getRepository().directory()).catalog;
      return {catalog,stored:RingsideEvaluation.canonical(await App.getRepository().loadRecord(id))};
    },before.id);
    assert.equal(after.stored,before.stored);
    assert.equal(after.catalog.tests.find(t=>t.id==="cmj").description,description);
    delete after.catalog.tests.find(t=>t.id==="cmj").description;
    delete before.catalog.revision;delete after.catalog.revision;
    assert.deepEqual(after.catalog,before.catalog);
    console.log("PASS editing a project updates only the description and catalog revision; saved readings, protocol and standards stay intact");
    await show();
    assert.ok((await readReport(page)).includes(description));
    assert.equal(await page.evaluate(()=>window.untrusted),undefined);
    console.log("PASS returning from the editor immediately shows safe, plain text in the original report");
    await page.reload();await ready(page);await page.evaluate(()=>App.showReport(false));
    assert.ok((await readReport(page)).includes(description));
    const html=path.join(out,"synthetic.html");
    fs.writeFileSync(html,await page.evaluate(()=>App.exportHTMLString()));
    const isolated=await browser.newPage({offline:true});
    isolated.on("pageerror",e=>errors.push(e.message));
    await isolated.goto(pathToFileURL(html).href);await ready(isolated);await isolated.evaluate(()=>App.showReport(false));
    assert.ok((await readReport(isolated)).includes(description));
    assert.equal(await isolated.evaluate(()=>window.untrusted),undefined);
    await isolated.close();
    console.log("PASS descriptions survive application reload and a clean offline HTML reopen");
    const snapshot=async()=>page.evaluate(()=>{
      const data=JSON.parse(JSON.stringify(App.getLibrary().catalog));
      delete data.revision;
      for(const test of data.tests) delete test.description;
      return data;
    });
    const initialSettings=await snapshot();
    await edit("pushup");
    await field.fill("俯卧撑说明"); await save();
    assert.deepEqual(await snapshot(),initialSettings);
    await edit("fms");
    await field.fill("");await save();await show();
    assert.deepEqual(await snapshot(),initialSettings);
    console.log("PASS description-only changes never materialize an empty protocol or a default chart view");
    assert.equal(await page.locator("#detail-fms .test-context").count(),0);
    await edit("fms");assert.equal(await field.inputValue(),"");
    await page.locator('#catalogModal [aria-label="关闭项目设置"]').click();
    await page.evaluate(()=>App.openCatalogItem("edit","cmj","cmj_height"));
    assert.equal(await page.locator("#catalogDescription").count(),0);
    await page.locator('#catalogModal [aria-label="关闭项目设置"]').click();
    console.log("PASS clearing a built-in description suppresses its icon, metric editors never edit test copy");
    await page.evaluate(()=>App.openCatalogItem("new-test"));
    await page.locator("#catalogTestName").fill("合成计时");
    await page.locator("#catalogMetricName").fill("耗时");
    await page.locator("#catalogUnit").fill("s");
    await page.locator("#catalogPerformanceDirection").selectOption("lower");
    await page.locator("#catalogSelectionDirection").selectOption("lower");
    await field.fill("在固定距离测量完成用时。");
    await save();
    const test=await page.evaluate(()=>App.getLibrary().catalog.tests.find(t=>t.name==="合成计时"));
    assert.equal(test.description,"在固定距离测量完成用时。");
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(id=>App.openCatalogItem("edit-project",id),test.id);
    assert.equal(await field.inputValue(),test.description);
    const box=await field.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=390);
    await field.fill("第二版计时介绍。");await save();
    assert.equal(await page.evaluate(id=>RingsideTests.projectDescription(App.getLibrary().catalog,id),test.id),"第二版计时介绍。");
    console.log("PASS new custom projects persist descriptions and remain editable at 390 px");
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
