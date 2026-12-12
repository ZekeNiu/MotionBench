"use strict";
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const assert = require("node:assert/strict");
const {chromium} = require("./helpers/playwright.cjs");

(async () => {
  const browser = await chromium.launch(process.argv.includes("--edge") ? {channel:"msedge"} : process.argv.includes("--chrome") ? {channel:"chrome"} : {});
  const errors = [];
  try {
    const page = await browser.newPage({viewport:{width:1280,height:920}});
    page.setDefaultTimeout(9000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", dialog => dialog.accept());
    await page.goto(pathToFileURL(path.resolve(__dirname,"../MotionBench.html")).href);
    await page.evaluate(async () => {
      await App.ready;
      if (!App.getState()) await App.importPayload(RingsideModel.recordEnvelope(RingsideModel.sampleRecord()));
      await App.showReport(false);
      await App.openEntry("narrative");
    });
    const area = page.locator("#adviceEditor");
    await area.waitFor();
    const op = name => area.locator('[data-advice-op="' + name + '"]');
    const field = name => area.locator('[data-advice-field="' + name + '"]');
    const cards = () => page.evaluate(() => App.getState().views.adviceCards);
    const narrative = "教练原文\n分腿蹲：强度 RPE 6；组次 3 组 × 8 次；组间休息 90 秒；要点 躯干稳定。";
    await page.locator("#interpEditor").fill("教练原文");
    await page.locator("#trainingEditor").fill(narrative.split("\n")[1]);
    await op("draft").click();
    await area.locator("[data-advice-choice]").first().click();
    assert.equal((await cards())[0].exercise, "分腿蹲");
    await op("add").click();
    await field("exercise").last().fill("单腿下阶");
    assert.equal(await field("retest").count(),0);
    await field("progression").last().fill("动作稳定后增加台阶高度");
    await field("load").last().fill("自重");
    await op("up").last().click();
    assert.equal((await cards())[0].progression,"动作稳定后增加台阶高度");
    assert.equal((await cards())[0].retest,undefined);
    assert.ok((await page.locator("#interpEditor").innerText()).includes("教练原文"));
    await op("replace").last().click();
    await area.locator("[data-advice-choice]").first().click();
    assert.notEqual((await cards())[1].exercise, "分腿蹲");
    await op("remove").last().click();
    assert.equal((await cards()).length,1);
    await op("local").click();
    await area.locator("[data-advice-choice]").first().click();
    assert.ok((await cards())[1].dose);
    const expected = await cards();
    assert.ok(await page.evaluate(() => App.saveNow()));
    await page.setViewportSize({width:390,height:800});
    // A desktop-to-phone resize animates the sidebar and workspace margins.
    // Inspect the settled layout, not the width during that transition.
    await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const transitions = document.getAnimations().filter(a => a instanceof CSSTransition);
      await Promise.allSettled(transitions.map(a => a.finished));
    });
    assert.equal(await area.evaluate(el => el.scrollWidth <= el.clientWidth+1),true);
    await page.setViewportSize({width:1280,height:920});
    await page.evaluate(() => App.showReport(false));
    assert.equal(await page.locator("#adviceCardView [data-pdf-atomic]").count(),2);
    assert.equal(await page.locator("#interpretation #adviceCardView").count(),0);
    assert.equal(await page.locator("#training #adviceCardView").count(),1);
    const visible = await page.locator("#adviceCardView").innerText();
    assert.match(visible,/动作稳定后增加台阶高度/);
    assert.doesNotMatch(visible,/复测安排/);
    const standalone = await page.evaluate(() => {
      const doc = new DOMParser().parseFromString(App.exportHTMLString(), "text/html");
      return {leak:!!doc.querySelector("#adviceEditor,#adviceAudit"), payload:JSON.parse(doc.getElementById("embedded-data").textContent).record.views.adviceCards};
    });
    assert.equal(standalone.leak,false);
    assert.deepEqual(standalone.payload,expected);
    await page.reload();
    await page.evaluate(async()=> {await App.ready; await App.showReport(false);});
    assert.deepEqual(await cards(),expected);
    assert.ok((await page.locator("#narrativeView").innerText()).includes("教练原文"));
    await page.evaluate(() => {
      const preview = document.getElementById("aiPreview");
      preview.textContent = "CMJ 跳跃高度 999 cm。";
      MBAdvice.preview(App.effectiveRecord());
    });
    assert.ok((await page.locator("#adviceAudit").textContent()).includes("999"));
    await page.evaluate(() => MBAdvice.preview(null));
    assert.equal(await page.locator("#adviceAudit").count(),0);
    assert.deepEqual(errors, []);
    console.log("PASS advice editor: add / extract / import / reorder / replace / remove / save / reopen / export / narrow screen / review");
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
