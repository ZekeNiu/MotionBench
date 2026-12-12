"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("./helpers/playwright.cjs");
const { createFixture } = require("./helpers/longitudinal-fixture.cjs");
const source = name => path.join(__dirname, "../src", name);
async function main() {
  const browser = await chromium.launch({ channel: process.argv.includes("--edge") ? "msedge" : "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  try {
    await page.route("https://motionbench.test/**", route => route.fulfill({
      contentType: "text/html", body: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body><main id="reportView" class="wrap report-view"><section id="summary"></section><section id="data"><div id="detailContent"></div></section></main></body></html>'
    }));
    await page.goto("https://motionbench.test/");
    for (const file of ["ringside", "ringside-workflow", "ringside-management-refinement", "ringside-report-refinement",
        "ringside-generic-report-ui", "ringside-excel", "ringside-fvp", "ringside-longitudinal", "ringside-horizontal",
        "ringside-report-selection", "ringside-team", "ringside-team-selection", "coach-view"])
      await page.addStyleTag({ path: source(file + ".css") });
    for (const file of ["calc","fvp","sprint-fvp","sprint-elasticity","sprint-fvp-confidence","sources","cpet-reference",
        "iso-reference","definitions","calculations","tests","metric-semantics","scoring","generic-report","model",
        "evaluation","interventions","report-appearance","viz","report","result-display","longitudinal","comparison",
        "horizontal","team","assessment","coach-view"])
      await page.addScriptTag({ path: source("ringside-" + file + ".js") });
    const fixture = await page.evaluate(createFixture, undefined);
    await page.evaluate(({ records, catalog, profile }) => {
      // Only synthetic fixture data and in-memory source reads.
      const athlete = records.at(-1), other = structuredClone(records[0]);
      other.athleteId = "synthetic-other";
      other.athlete.name = "合成对照运动员";
      other.recordId = "other-test";
      other.athlete.date = athlete.athlete.date;
      const rows = [...records, other];
      const library = { groups: [{ id: "football", name: "合成队" }], catalog,
        athletes: [athlete, other].map(row => ({ id: row.athleteId, groupId: "football", profile: row.athlete,
          records: rows.filter(item => item.athleteId === row.athleteId) })) };
      const area = document.getElementById("detailContent");
      window.errors = [];
      window.current = RingsideComparison.prepareRecord(athlete, { mode: "best", catalog, profile }).report;
      document.getElementById("summary").innerHTML = RingsideReport.summary(current);
      function mount() {
        area.innerHTML = MBCoachView.render(current);
        MBCoachView.bind(area, current, { library, isCurrent: () => true,
          loadSources: async () => ({ library, records: rows }),
          onSave: async next => { current.record.views.coach = next; mount(); },
          error: message => window.errors.push(message) });
      }
      mount();
    }, fixture);
    const initial = await page.locator("#summary").innerHTML();
    await page.locator('[data-coach-mode="coach"]').click();
    await page.locator(".mb-coach-options summary").click();
    await page.locator('[name="scope"]').selectOption("team");
    assert.equal(await page.locator('[name="rank"]').isChecked(), true);
    await page.locator('[name="previous"]').check();
    await page.locator('[name="change"]').check();
    await page.locator(".mb-coach-form button[type=submit]").click();
    await page.locator('[data-coach-metric="cmj_height"] .mb-coach-rank').waitFor();
    assert.equal(await page.locator('[data-coach-metric="cmj_height"] .mb-coach-rank').textContent(), "1/2");
    assert.equal(await page.locator('[data-coach-metric="cmj_height"] .mb-coach-previous').textContent(), "44.0");
    assert.equal(await page.locator("#summary").innerHTML(), initial);
    assert.doesNotMatch(await page.locator(".mb-coach-results").innerText(), /合成对照运动员|跳高/);
    const layout = async () => page.evaluate(() => {
      const overflow = [...document.querySelectorAll(".mb-coach-table td,.mb-coach-table th")]
        .filter(cell => cell.scrollWidth > cell.clientWidth + 1 || cell.scrollHeight > cell.clientHeight + 1);
      const tables = [...document.querySelectorAll(".mb-coach-wrap")];
      return { columns: overflow.map(cell => cell.innerText), count: tables.length,
        tablesWider: tables.some(node => node.scrollWidth > node.clientWidth + 1),
        pageWider: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    const wide = await layout();
    assert.ok(wide.count > 8);
    assert.deepEqual(wide.columns, []);
    assert.equal(wide.tablesWider, false);
    await page.setViewportSize({ width: 390, height: 844 });
    const mobile = await layout();
    assert.ok(mobile.tablesWider);
    assert.deepEqual(mobile.columns, []);
    assert.equal(mobile.pageWider, false);
    await page.locator(".mb-coach-options summary").click();
    await page.locator(".mb-coach-form").waitFor();
    assert.equal((await layout()).pageWider, false);
    await page.locator("[data-coach-cancel]").click();
    await page.setViewportSize({ width: 700, height: 960 });
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".mb-coach-tools").isVisible(), false);
    const print = await layout();
    assert.deepEqual(print.columns, []);
    assert.equal(print.tablesWider, false);
    await page.emulateMedia({ media: "screen" });
    await page.locator('[data-coach-mode="professional"]').click();
    await page.locator(".mb-coach-results").waitFor({ state: "detached" });
    assert.equal(await page.locator("#summary").innerHTML(), initial);
    assert.deepEqual(await page.evaluate(() => window.errors), []);
    assert.deepEqual(errors, []);
    console.log("PASS professional/coach switches, group columns, prior record, no summary mutations, desktop/mobile/print widths");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
