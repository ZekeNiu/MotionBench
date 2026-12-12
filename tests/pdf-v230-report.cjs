"use strict";
// Integration check against the built application, including its export menu.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");
const { ready, openExport, downloadFromReport } = require("./helpers/pdf-browser.cjs");

async function main() {
  const browser = await chromium.launch({channel:process.env.MB_BROWSER || "chrome", headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1200,height:860}, locale:"zh-CN"});
    const errors = [];
    page.on("pageerror",error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname,"../MotionBench.html")).href);
    await ready(page);
    const before = await page.evaluate(async () => {
      for (let i = 4; i >= 0; i--) {
        const r = RingsideModel.sampleRecord();
        r.demo = false;
        r.athleteId = "pdf-person-" + i;
        r.recordId = "pdf-test-" + i;
        Object.assign(r.athlete,{name:"合成测试" + i, mass:73 + i, date:"2026-11-01", birthDate:"2000-01-01", sex:"男"});
        for (const key of Object.keys(r.enabled)) r.enabled[key] = ["iso","cmj","imtp","dj"].includes(key);
        if (i === 0) {
          r.views.adviceCards = [{exercise:"单腿屈膝",dose:"3 组 × 4 次",execution:"保持动作幅度一致，组间充分休息。"}];
          const text = "【数据解读】\n起跳时的发力速度有待提高。\n\n【训练建议】\n热身后先练习低负荷快速起跳。";
          r.narrative = {html:RingsideModel.textToHTML(text),text};
          // Old display preferences may be present in a previously saved case.
          r.views.coach = {mode:"coach",columns:["value","rank"]};
        }
        await App.importPayload(RingsideModel.recordEnvelope(RingsideModel.normalizeRecord(r)));
      }
      await App.showReport();
      return document.querySelector("#reportView .micro-cards").textContent;
    });
    assert.equal(await page.locator("#reportView :is([data-coach-mode],.mb-coach-options,.mb-coach-table,.mb-assessment-row,#reportAssessment)").count(),0);
    assert.match(await page.locator("#narrativeView").innerText(),/起跳时的发力速度有待提高/);
    assert.match(await page.locator("#trainingView").innerText(),/热身后先练习低负荷快速起跳/);
    assert.equal(await page.locator("#training .advice-card").count(),1);
    await openExport(page);
    await page.locator('#reportExportMenu button[onclick="App.previewPDF()"]').click();
    await page.locator("dialog.mb-pdf-preview").waitFor();
    const view = await page.evaluate(() => {
      const content = root => ({
        sections:[...root.querySelectorAll(".section-heading .section-number")].map(el=>el.textContent.trim()),
        details:[...root.querySelectorAll(".test-title h4")].map(el=>el.textContent.trim()),
        actions:root.querySelectorAll(".advice-card").length,
        summary:root.querySelector(".micro-cards").textContent,
        text:["起跳时的发力速度有待提高。","热身后先练习低负荷快速起跳。","单腿屈膝"].map(t=>root.textContent.split(t).length-1),
      });
      const p = document.querySelector("dialog.mb-pdf-preview");
      return {screen:content(document.getElementById("reportView")), print:content(p),
        pages:p.querySelectorAll(".ringside-pdf-page").length, issues:RingsidePDF.lastDiagnostics.layoutIssues};
    });
    assert.equal(view.screen.summary,before);
    assert.deepEqual(view.print,view.screen);
    assert.deepEqual(view.print.sections,["01","02","03","04"]);
    assert.ok(view.print.details.length > 0);
    assert.deepEqual(view.print.text,[1,1,1]);
    assert.equal(view.print.actions,1);
    assert.deepEqual(view.issues,[]);
    await page.locator(".mb-pdf-bar button").last().click();
    const download = await downloadFromReport(page,"downloadPDF");
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
    const diagnostics = await page.evaluate(() => RingsidePDF.lastDiagnostics);
    assert.equal(diagnostics.bytes,bytes.length);
    assert.equal(diagnostics.pageCount,view.pages);
    assert.deepEqual(diagnostics.layoutIssues,[]);
    assert.ok(diagnostics.rowCount > 0 && diagnostics.rowCount === diagnostics.renderedRowCount);
    assert.ok(diagnostics.chartCount > 0 && diagnostics.chartCount === diagnostics.sourceChartCount);
    assert.deepEqual(errors,[]);
    console.log("PASS four-section A4 preview and PDF match",view.pages,"pages,",diagnostics.rowCount,"rows,",diagnostics.chartCount,"charts,",bytes.length,"bytes");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
