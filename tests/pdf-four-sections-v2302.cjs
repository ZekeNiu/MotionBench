"use strict";
// Reader-facing sections only. Test the shared A4 paginator with synthetic data.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");
const { ready } = require("./helpers/pdf-browser.cjs");

async function main() {
  const browser = await chromium.launch({ channel: process.env.MB_BROWSER || "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 850 }, locale: "zh-CN" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, "../MotionBench.html")).href);
    await ready(page);
    const result = await page.evaluate(async () => {
      const live = document.getElementById("reportView");
      const exercise = '<div data-pdf-section="advice"><article class="advice-card" data-pdf-atomic><h4>单侧深蹲</h4><p>每侧做 3 组，每组 5 次。</p></article></div>';
      function fixture(interpretation, training, cards, groups) {
        const doc = document.createElement("main");
        const content = { summary:"<p>优先练习快速起跳。</p>", data:"<p>跳跃高度 39.2 cm</p>", interpretation, training };
        for (const [id, body] of Object.entries(content)) {
          const section = document.createElement("section");
          section.id = id;
          section.append(live.querySelector("#" + id + " .section-heading").cloneNode(true));
          section.insertAdjacentHTML("beforeend", id === "training" || id === "interpretation"
            ? '<article class="card narrative-card"><div class="narrative">' + body +
              '</div><span class="no-print">待填写内容</span>' + (id === "training" ? cards : "") + '</article>'
            : body);
          if (id === "training") section.insertAdjacentHTML("beforeend", '<div id="teamTrainingContent">' + groups + '</div>');
          doc.append(section);
        }
        return doc;
      }
      async function inspect(interpretation, training, cards = "", groups = "") {
        const report = fixture(interpretation, training, cards, groups);
        const original = report.innerHTML;
        const preview = await RingsidePDF.preview({}, report);
        try {
          const scope = document.querySelector("dialog.mb-pdf-preview");
          const sheets = [...scope.querySelectorAll(".ringside-pdf-content")];
          const headings = sheets.flatMap(sheet => [...sheet.querySelectorAll(".section-number")]);
          const section = id => '[data-pdf-narrative-section="' + id + '"]';
          // A continued table repeats its header. Compare each data row
          // once in display order without changing the preview.
          const body = id => [...scope.querySelectorAll(section(id) + ":not(.section-heading)")].map(block =>
            block.matches(".mb-training-table") ? block.tBodies[0].textContent : block.textContent
          ).join("");
          const headers = [...scope.querySelectorAll(".mb-training-table thead")].map(h => h.textContent);
          const plain = html => { const div = document.createElement("div"); div.innerHTML = html; return div.textContent; };
          return {
            numbers: headings.map(n => n.textContent.trim()).join(","),
            orphans: headings.filter(n => !n.closest(".section-heading").nextElementSibling ||
              n.closest(".section-heading").nextElementSibling.matches(".section-heading")).length,
            first: body("interpretation") === plain(interpretation),
            second: body("training") === plain(training + cards + groups.replace(/<thead>.*?<\/thead>/g,"")),
            rows: scope.querySelectorAll(".mb-training-table tbody tr").length,
            headers,
            blank: sheets.filter(s => !s.textContent.trim()).length,
            placeholders: sheets.some(s => s.textContent.includes("待填写内容")),
            untouched: report.innerHTML === original,
            bold: [...scope.querySelectorAll(section("interpretation") + " strong")].map(n => n.textContent).join("").length,
            list: [...scope.querySelectorAll(section("training") + " li em")].map(n => n.textContent).join("").length,
            narrativePages: RingsidePDF.lastDiagnostics.narrativePages.length,
            layout: preview.layoutIssues,
            pages: preview.pageCount
          };
        } finally { preview.dispose(); }
      }
      const words = "屈膝后快速蹬地，保持躯干稳定。".repeat(320);
      const first = "<p><strong>" + words + "</strong></p>";
      const second = "<ol><li><em>" + words + "</em></li><li>组间休息两分钟。</li></ol>";
      const groupRows = Array.from({length:53}, (_,i) => "<tr><td>分组 " + (i+1) + "</td><td>40 cm</td></tr>").join("");
      const groups = '<details class="details-group team-details mb-training" data-pdf-section="teams" open>' +
        '<summary>训练分组与专项分析</summary><div class="quality-group">' +
        '<table class="mb-training-table"><thead><tr><th>组别</th><th>跳跃高度</th></tr></thead><tbody>' +
        groupRows + '</tbody></table></div></details>';
      const report = await inspect(first, second);
      const measured = RingsidePDF.measureNarrative("<h3>数据解读</h3>" + first + "<h3>训练建议</h3>" + second);
      const interpretation = "<p>起跳表现稳定。</p>", training = "<p>保持跳跃训练。</p>";
      return {
        report, measured, length: words.length,
        both: await inspect(interpretation, training, exercise),
        onlyInterpretation: await inspect(interpretation, "<p><br></p>"),
        onlyTraining: await inspect("", training),
        onlyExercise: await inspect("", "", exercise),
        onlyGroups: await inspect("", "", "", groups),
        neither: await inspect("", ""),
        stages: document.querySelectorAll(".ringside-pdf-stage,.mb-pdf-preview").length,
      };
    });
    const {report, measured, length, stages, ...cases} = result;
    for (const item of [report,...Object.values(cases)]) {
      assert.deepEqual(item.layout,[]);
      assert.equal(item.blank,0);
      assert.equal(item.orphans,0);
      assert.equal(item.placeholders,false);
      assert.ok(item.untouched && item.first && item.second, JSON.stringify(item));
    }
    assert.equal(report.numbers,"01,02,03,04");
    assert.equal(report.bold,length);
    assert.equal(report.list,length);
    assert.ok(report.narrativePages > 2);
    assert.equal(report.narrativePages,measured);
    assert.equal(cases.both.numbers,"01,02,03,04");
    assert.equal(cases.both.narrativePages,1);
    assert.equal(cases.onlyInterpretation.numbers,"01,02,03");
    assert.equal(cases.onlyTraining.numbers,"01,02,04");
    assert.equal(cases.onlyExercise.numbers,"01,02,04");
    assert.equal(cases.onlyGroups.numbers,"01,02,04");
    assert.equal(cases.onlyGroups.rows,53);
    assert.ok(cases.onlyGroups.headers.length > 1);
    assert.ok(cases.onlyGroups.headers.every(text => text === "组别跳跃高度"));
    assert.equal(cases.neither.numbers,"01,02");
    assert.equal(cases.neither.narrativePages,0);
    assert.equal(stages,0);
    assert.deepEqual(errors,[]);
    console.log("PASS four sections, blank and exercise-only reports, long formatted text,",measured,"narrative pages.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
