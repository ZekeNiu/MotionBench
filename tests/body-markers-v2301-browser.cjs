"use strict";
const assert = require("node:assert/strict");
const {pathToFileURL} = require("node:url");
const path = require("node:path");
const {chromium} = require("./helpers/playwright.cjs");

// Confirm the displayed grades, print serialization and editable standalone HTML
// from an isolated synthetic record, including measured-but-ungraded body areas.
(async () => {
  const browser = await chromium.launch({channel: process.env.MB_BROWSER || "chrome", headless:true});
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1390,height:940}});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    const file = process.argv[2] || path.join(__dirname,"../MotionBench.html");
    await page.goto(pathToFileURL(path.resolve(file)).href);
    await page.waitForFunction(() => window.App?.ready);
    assert.equal(await page.evaluate(() => App.ready),true);

    const first = await page.evaluate(async () => {
      await App.importPayload(RingsideModel.libraryDefaults(),"replace-library");
      const record = RingsideModel.defaults();
      Object.assign(record,{recordId:"screening-a",athleteId:"synthetic-a",demo:false});
      record.athlete.name = "合成测试一";
      for (const id of Object.keys(record.enabled)) record.enabled[id] = ["iso","fms"].includes(id);
      Object.assign(record.data.iso.find(row => row.region==="neck" && row.directionCode==="flexion"),
        {center:0,target:null,reference:null});
      record.data.iso.find(row => row.region==="shoulder" && row.directionCode==="externalRotation").painLeft = true;
      Object.assign(record.data.fms.find(row => row.bilateral),{left:0,right:"",location:"scapula_l"});
      await App.importPayload(RingsideModel.recordEnvelope(record));
      await App.showReport();
      const regions = App.stats().signals.regions;
      return ["neck","scapula_l","shoulder_l"].map(key => [regions[key].hasMeasured,regions[key].status]);
    });
    assert.deepEqual(first,[[true,"gray"],[true,"gray"],[true,"red"]]);
    assert.equal(await page.locator("#bodyChart circle").count(),1);
    assert.equal(await page.locator("#bodyChart [data-region], #bodyChart line").count(),1);
    const pain = page.locator('#bodyChart [data-region="shoulder_l"]');
    await pain.click();
    assert.match(await page.locator("#bodyRegionTooltip").innerText(),/疼痛/);
    await page.mouse.move(0,0);
    await page.evaluate(() => App.renderReport());
    assert.equal(await page.locator("#bodyRegionTooltip").isVisible(),false);
    console.log("PASS ungraded measurements remain in the record, no blank markers or orphaned details");

    const result = await page.evaluate(async () => {
      const sample = RingsideModel.sampleRecord();
      Object.assign(sample,{recordId:"screening-b",athleteId:"synthetic-b",demo:false});
      Object.assign(sample.athlete,{name:"合成测试二",birthDate:"2000-01-01"});
      await App.importPayload(RingsideModel.recordEnvelope(sample));
      await App.showReport();
      const keys = svg => [...svg.querySelectorAll("[data-body-detail]")].map(g => {
        const status = JSON.parse(g.dataset.bodyDetail).status;
        const dot = g.querySelector("circle");
        return [g.dataset.region,status,dot.getAttribute("fill"),g.querySelectorAll("circle").length];
      });
      const body = document.querySelector("#bodyChart svg");
      const palette = ["red","amber","green"];
      const legend = body.closest(".card").querySelector(".legend");
      const accepted = Object.fromEntries(palette.map(status => [status,getComputedStyle(legend.querySelector(".dot."+status)).backgroundColor]));
      const solid = [...body.querySelectorAll("[data-body-detail]")].every(g => {
        const style = getComputedStyle(g.querySelector("circle"));
        return style.fill===accepted[JSON.parse(g.dataset.bodyDetail).status] && style.opacity==="1";
      });
      const screen = keys(body);
      const expected = Object.entries(App.stats().signals.regions)
        .filter(([,r]) => r.hasMeasured && palette.includes(r.status)).map(([k])=>k).sort();
      const serialized = [], original = XMLSerializer.prototype.serializeToString;
      XMLSerializer.prototype.serializeToString = function(node) {
        if (node.matches?.('svg[aria-label="身体区域筛查"]')) serialized.push(keys(node));
        return original.call(this,node);
      };
      try { await RingsidePDF.preflight(App.getState(), document.getElementById("reportView")); }
      finally { XMLSerializer.prototype.serializeToString = original; }
      return {screen,expected,serialized,solid,legend:legend.querySelectorAll(".dot").length};
    });
    assert.equal(result.legend,3);
    assert.ok(result.solid);
    assert.equal(new Set(result.screen.map(row=>row[1])).size,3);
    assert.ok(result.screen.every(row=>row[3]===1));
    assert.deepEqual(result.screen.map(row=>row[0]).sort(),result.expected);
    assert.deepEqual(result.serialized,[result.screen]);
    const html = await page.evaluate(() => App.exportHTMLString());
    const standalone = await browser.newPage({offline:true});
    standalone.on("pageerror",error=>errors.push(error.message));
    await standalone.route("**/*", route=>route.fulfill({body:html,contentType:"text/html; charset=utf-8"}));
    await standalone.goto("http://127.0.0.1:51319/standalone.html");
    await standalone.waitForFunction(()=>window.App?.ready);
    assert.equal(await standalone.evaluate(()=>App.ready),true);
    await standalone.evaluate(()=>App.showReport());
    const reopened = await standalone.locator("#bodyChart [data-body-detail]").evaluateAll(nodes=>nodes.map(g=>[
      g.dataset.region,JSON.parse(g.dataset.bodyDetail).status,g.querySelector("circle").getAttribute("fill"),g.querySelectorAll("circle").length
    ]));
    assert.deepEqual(reopened,result.screen);
    assert.deepEqual(errors,[]);
    console.log("PASS one solid marker per graded area, matching red/yellow/green legend, PDF and standalone HTML");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
