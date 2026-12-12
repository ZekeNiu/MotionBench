"use strict";
// Exercise the source directly. No real athlete records or output files.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");
const { ready } = require("./helpers/pdf-browser.cjs");
const root = path.resolve(__dirname, "..");

async function main() {
  const browser = await chromium.launch({ channel:process.env.MB_BROWSER || "chrome", headless:true });
  try {
    const page = await browser.newPage({ viewport:{width:1366,height:900}, locale:"zh-CN" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root,"MotionBench.html")).href);
    await ready(page);
    await page.addScriptTag({path:path.join(root,"src/ringside-pdf.js")});
    const baseline = await page.evaluate(async () => {
      await App.showReport();
      const report = document.getElementById("reportView");
      const original = report.querySelector(".micro-cards")?.textContent;
      const result = await RingsidePDF.preflight(App.getState(),report);
      return {issues:result.layoutIssues,unchanged:original === report.querySelector(".micro-cards")?.textContent};
    });
    assert.equal(baseline.unchanged,true);
    assert.deepEqual(baseline.issues.filter(i => i.severity === "error"),[]);

    const prepared = await page.evaluate(async () => {
      const fixture = document.createElement("main");
      fixture.hidden = true;
      const rows = Array.from({length:53}, (_,i) =>
        '<tr><td>髋关节等长外展 ' + (i + 1) + '</td><td>左右两侧</td><td>185 N</td><td>—</td><td>211 N</td><td>11/23</td><td>—</td><td>180 N</td><td>+5 N</td></tr>').join("");
      fixture.innerHTML =
        '<section data-pdf-section="summary"><h2>快速摘要</h2><article data-pdf-atomic><p>保留当前最大力量训练量。</p></article></section>' +
        '<article data-pdf-section="results"><section class="test-block"><h3>具体测试结果</h3>' +
        '<table style="min-width:1250px"><thead><tr><th>指标</th><th>侧别</th><th>本次</th><th>标准</th><th>均值</th><th>名次</th><th>分布</th><th>上次</th><th>变化</th></tr></thead><tbody>' +
        rows + '</tbody></table></section><div class="no-print">内部编辑</div></article>' +
        '<section data-pdf-section="teams"><h3>训练分组</h3><p>膝关节屈肌力量组 · 2 人</p></section>' +
        '<section data-pdf-section="advice"><h3>针对性训练建议</h3><article data-pdf-atomic><h4>双腿纵跳</h4><p>3 组，每组 4 次。</p></article></section>' +
        '<section data-pdf-section="advice" hidden><table><tbody><tr><td>不应显示</td></tr></tbody></table></section>';
      window.previewFixture = fixture;
      const report = await RingsidePDF.preflight({},fixture);
      const preview = await RingsidePDF.preview({},fixture);
      const dialog = document.querySelector("dialog.mb-pdf-preview");
      return {pages:report.pageCount, rows:report.rowCount, previewPages:preview.pageCount, issues:report.layoutIssues,
        tableCount:dialog.querySelectorAll("table").length, headers:dialog.querySelectorAll("thead").length,
        renderedRows:dialog.querySelectorAll("tbody tr").length, text:dialog.textContent, hidden:fixture.hidden,
        originalRows:fixture.querySelectorAll("tbody tr").length, leaked:document.querySelectorAll(".ringside-pdf-stage").length};
    });
    assert.equal(prepared.leaked,0);
    assert.equal(prepared.previewPages,prepared.pages);
    assert.ok(prepared.pages > 1);
    assert.equal(prepared.headers,prepared.tableCount);
    assert.ok(prepared.tableCount > 1);
    assert.equal(prepared.rows,53);
    assert.equal(prepared.renderedRows,53);
    assert.equal(prepared.originalRows,54);
    assert.equal(prepared.hidden,true);
    assert.deepEqual(prepared.issues,[]);
    for (const term of ["保留当前最大力量","髋关节等长外展 53","膝关节屈肌力量组","双腿纵跳"]) assert.ok(prepared.text.includes(term));
    assert.doesNotMatch(prepared.text,/内部编辑|不应显示/);
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(() => document.querySelector(".mb-pdf-sheet").getBoundingClientRect().width < 390);
    await page.locator(".mb-pdf-bar select").selectOption("1");
    assert.ok(await page.locator(".mb-pdf-scroll").evaluate(element => element.scrollTop > 0));
    await page.keyboard.press("Escape");
    await page.locator(".mb-pdf-preview").waitFor({state:"detached"});
    const failure = await page.evaluate(async () => {
      const fixture = document.createElement("main");
      fixture.innerHTML = '<article data-pdf-atomic data-pdf-section="results"><p style="position:relative;top:1030px">页脚越界</p></article>' +
        '<table><tbody><tr><td><strong style="white-space:nowrap">' + "数据".repeat(48) + '</strong></td><td>2 N</td></tr></tbody></table>';
      const {layoutIssues} = await RingsidePDF.preflight({},fixture);
      let message = "";
      try { await RingsidePDF.build({},fixture); } catch (e) { message = e.message; }
      return {layoutIssues,message,stages:document.querySelectorAll(".ringside-pdf-stage").length};
    });
    assert.ok(failure.layoutIssues.some(issue => issue.kind === "footer"));
    assert.ok(failure.layoutIssues.some(issue => issue.kind === "collision"));
    assert.match(failure.message,/PDF 第 1 页/);
    assert.equal(failure.stages,0);
    assert.deepEqual(errors,[]);
    console.log("PASS A4 preview, group and advice cards, 53-row pagination, narrow screen, isolated layout errors and cleanup.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
