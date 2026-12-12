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
          r.narrative = {html:"<p>复核训练前准备动作。</p>",text:"复核训练前准备动作。"};
        }
        await App.importPayload(RingsideModel.recordEnvelope(RingsideModel.normalizeRecord(r)));
      }
      await App.showReport();
      return document.querySelector("#reportView .micro-cards").textContent;
    });
    await page.locator('[data-coach-mode="coach"]').click();
    await page.locator('[data-coach-mode="coach"][aria-pressed="true"]').waitFor();
    await page.locator(".mb-coach-options summary").click();
    await page.locator('.mb-coach-options select[name="scope"]').selectOption("all");
    await page.locator('.mb-coach-form button[type="submit"]').click();
    await page.locator("#reportView .mb-coach-spread").first().waitFor({state:"attached"});
    await openExport(page);
    await page.locator('#reportExportMenu button[onclick="App.previewPDF()"]').click();
    await page.locator("dialog.mb-pdf-preview").waitFor();
    const view = await page.evaluate(() => {
      const content = root => ({
        tables:root.querySelectorAll(".mb-coach-table tbody tr").length,
        points:root.querySelectorAll(".mb-coach-spread").length,
        findings:root.querySelectorAll(".mb-assessment-row").length,
        actions:root.querySelectorAll(".advice-card").length,
        summary:root.querySelector(".micro-cards").textContent,
        text:root.textContent.includes("复核训练前准备动作。") && root.textContent.includes("单腿屈膝"),
      });
      const p = document.querySelector("dialog.mb-pdf-preview");
      return {screen:content(document.getElementById("reportView")), print:content(p),
        pages:p.querySelectorAll(".ringside-pdf-page").length, issues:RingsidePDF.lastDiagnostics.layoutIssues};
    });
    assert.equal(view.screen.summary,before);
    assert.deepEqual(view.print,view.screen);
    assert.ok(view.print.points > 0 && view.print.findings > 0 && view.print.text);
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
    assert.deepEqual(errors,[]);
    console.log("PASS coach A4 preview and PDF match", view.pages, "pages,", view.print.points, "distributions,", bytes.length, "bytes");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
