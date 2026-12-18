"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");

// Only synthetic records in an isolated, offline browser context.
(async () => {
  const channel = process.argv.includes("--edge") ? "msedge" : "chrome";
  const browser = await chromium.launch({ channel, headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 }, offline: true, reducedMotion: "reduce", hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("dialog", dialog => dialog.accept());
    await page.goto(pathToFileURL(path.resolve(__dirname, "..", "MotionBench.html")).href);
    assert.equal(await page.evaluate(() => App.ready), true);
    await page.evaluate(async () => {
      const record = RingsideModel.sampleRecord();
      Object.assign(record, { demo: false, recordId: "entry-fields", athleteId: "entry-fields-athlete" });
      record.athlete.name = "合成测试";
      record.data.fms.forEach(row => row.notes = "");
      record.data.cmj[0].rsiModified = 0.7016666666666667;
      await App.importPayload(RingsideModel.recordEnvelope(record));
    });
    const open = tab => page.evaluate(id => App.openEntry(id), tab);
    const field = key => page.locator(`#entryContent [data-path="${key}"]`);
    const notes = page.locator('[data-entry-disclosure="fms"] summary');
    const score = () => page.evaluate(() => App.stats().raw.fms.scores[1]);
    await open("fms");
    assert.equal(await page.locator(".fms-matrix tbody tr").count(), 7);
    assert.equal(await page.locator(".fms-matrix select").count(), 19);
    assert.equal(await field("data.fms.0.right").count(), 0);
    await field("data.fms.1.right").selectOption("");
    const left = field("data.fms.1.left");
    await left.press("Home");
    assert.equal(await left.inputValue(), "");
    await left.press("ArrowDown");
    assert.equal(await left.inputValue(), "0");
    assert.equal(await score(), null);
    await field("data.fms.1.pain").check();
    assert.equal(await score(), 0);
    await field("data.fms.1.pain").uncheck();
    assert.equal(await score(), null);
    await field("data.fms.1.location").selectOption("scapula_l");
    await notes.press("Enter");
    await field("data.fms.1.notes").fill("保留单侧观察");
    await notes.press("Enter");
    assert.match(await notes.innerText(), /已填写 1 项/);
    console.log("PASS FMS native scoring, missing side, pain override and notes");

    await open("cmj");
    const rsi = field("data.cmj.0.rsiModified");
    const preview = page.locator(".rsi-preview").first();
    assert.equal(await preview.innerText(), "0.702");
    await rsi.focus();
    assert.equal(await preview.isVisible(), false);
    assert.equal(await rsi.inputValue(), "0.7016666666666667");
    await rsi.press("Tab");
    assert.equal(await preview.isVisible(), true);
    assert.equal(await page.evaluate(() => App.getState().data.cmj[0].rsiModified), 0.7016666666666667);
    assert.equal(await page.evaluate(() => App.saveNow()), true);
    await page.reload();
    assert.equal(await page.evaluate(() => App.ready), true);
    await open("cmj");
    assert.equal(await rsi.inputValue(), "0.7016666666666667");
    await open("fms");
    assert.equal(await field("data.fms.1.location").inputValue(), "scapula_l");
    assert.equal(await left.inputValue(), "0");
    assert.match(await notes.innerText(), /已填写 1 项/);
    await notes.tap();
    assert.equal(await field("data.fms.1.notes").inputValue(), "保留单侧观察");
    console.log("PASS CMJ preview preserves precision and FMS notes survive reload");

    for (const width of [1440, 900, 650, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ["fms", "cmj", "imtp", "iso"]) {
        await open(tab);
        const check = await page.locator("#entryContent").evaluate(node => {
          const fields = [...node.querySelectorAll(".fms-matrix select,.fms-matrix label,.jump-trials input")];
          return {
            fits: node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1,
            targets: fields.every(el => el.offsetWidth >= 44 && el.offsetHeight >= 44),
          };
        });
        assert.deepEqual(check, { fits: true, targets: true }, tab + " at " + width);
      }
    }
    assert.deepEqual(errors, []);
    console.log("PASS entry layout and touch targets at five widths");
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
