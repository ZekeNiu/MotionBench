"use strict";
// Screen controls must be accessible, remain usable on narrow screens and
// survive reopening an editable report. Use a clean offline sample profile.
const assert = require("node:assert/strict"), path = require("node:path"), fs = require("node:fs");
const {pathToFileURL} = require("node:url");
const {chromium} = require("./helpers/playwright.cjs");

async function main() {
  const browser = await chromium.launch({channel: process.env.MB_BROWSER || "chrome", headless:true});
  const out = path.resolve(__dirname, "../output/v2302/controls/test");
  fs.mkdirSync(out, {recursive:true});
  try {
    const page = await browser.newPage({locale:"zh-CN", offline:true, viewport:{width:1440,height:940}});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || path.join(__dirname,"../MotionBench.html"))).href);
    await page.evaluate(async () => {
      await App.ready;
      if (!App.getState()) await App.importPayload(RingsideModel.recordEnvelope(RingsideModel.sampleRecord()));
      await App.showReport(false);
    });
    const menu = page.locator("#reportExportMenu"), open = menu.locator(":scope > summary");
    const reportFont = await page.locator("#reportView").evaluate(n=>getComputedStyle(n).fontFamily);
    assert.match(reportFont,/Noto Sans SC.*Source Han Sans SC.*DengXian/);
    const checkFont = async selector => {
      // A resize after reopening can replace an SVG between Playwright's
      // locator lookup and style read. Query and inspect in the same task.
      const fonts = await page.evaluate(query=>[...new Set(Array.from(
        document.querySelectorAll(query), n=>getComputedStyle(n).fontFamily
      ))],selector);
      assert.deepEqual(fonts,[reportFont]);
    };
    const checkSections = async () => {
      const sections = page.locator("#reportView > section");
      assert.equal(await page.locator("#reportTitle").evaluate(n=>getComputedStyle(n).fontSize),"26px");
      assert.deepEqual(await sections.locator(":scope > .section-heading h2").evaluateAll(
        nodes=>nodes.map(n=>getComputedStyle(n).fontSize)),Array(4).fill("20px"));
      assert.deepEqual(await sections.evaluateAll(nodes=>nodes.map(node=>[
        node.id, node.querySelector(":scope > .section-heading .section-number")?.textContent.trim(),
        node.querySelector(":scope > .section-heading h2")?.textContent.trim()
      ])),[
        ["summary","01","快速摘要"],["data","02","具体数据"],
        ["interpretation","03","数据解读"],["training","04","训练建议"]
      ]);
      assert.equal(await page.locator("#interpretation #narrativeView").count(),1);
      assert.equal(await page.locator("#training #trainingView").count(),1);
      assert.equal(await page.locator("#reportAssessment,.mb-assessment,[data-coach-mode],.mb-coach-tools,.mb-coach-options,.mb-coach-table").count(),0);
      assert.doesNotMatch(await page.locator("#data").textContent(),/能力综合判读|综合能力判读|教练版|专业版|成绩表设置/);
    };
    await checkSections();
    await checkFont("#reportView, #reportView :is(h1,h2,h3,h4,td,svg text,button,select)");
    const checkMenu = async () => {
      assert.equal(await menu.locator("summary svg[aria-hidden=true]").count(),1);
      assert.equal(await menu.locator("button svg[aria-hidden=true]").count(),4);
      assert.equal(await menu.getByRole("button",{name:"报告 PDF",exact:true}).count(),1);
      assert.deepEqual(await menu.locator("summary,button").evaluateAll(nodes =>
        nodes.filter(n=>{
          const b = n.getBoundingClientRect();
          return b.left < 0 || b.right > innerWidth + 0.5 || b.height < 34 ||
            n.scrollWidth > n.clientWidth + 1 || !n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        }).map(n=>n.innerText)),[]);
    };
    const settle = async () => page.evaluate(async () => {
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      await Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
    });
    for (const width of [1440,980,768,650,390,320]) {
      await page.setViewportSize({width,height:900});
      await settle();
      await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
      assert.deepEqual(await page.locator("#reportView .iso-results td, #reportView .speed-reference-table th").evaluateAll(nodes=>
        nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.textContent)),[], "clipped report cells at "+width);
      await open.focus(); await page.keyboard.press("Enter");
      await menu.locator("button").first().waitFor();
      await checkMenu();
      await open.click();
      for (const selector of ["#interpretation #reportNarrativeButton","#training #reportTrainingButton"]) {
        const editor = page.locator(selector);
        await editor.scrollIntoViewIfNeeded();
        await settle();
        assert.ok(await editor.evaluate(n=>{
          const b=n.getBoundingClientRect(), title=n.closest(".section-heading").querySelector("h2").getBoundingClientRect();
          const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          return b.width>0 && b.height>0 && b.left>=0 && b.right<=innerWidth+0.5 &&
            (title.bottom<=b.top || title.right<=b.left) && n.contains(hit);
        }),selector+" clipped or covered at "+width);
      }
    }
    console.log("PASS four sections, toolbar, keyboard export and separate edit controls at 320–1440 px");
    await page.setViewportSize({width:1440,height:940});await settle();
    const summary = await page.locator("#summary").innerText();
    const before = await page.evaluate(()=>App.getState().narrative);
    for (const [button,editor] of [["reportNarrativeButton","interpEditor"],["reportTrainingButton","trainingEditor"]]) {
      await page.locator("#"+button).click();
      await page.locator("#"+editor).waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),editor);
      await page.evaluate(()=>App.showReport(false));
      await page.locator("#reportView").waitFor();
      assert.deepEqual(await page.evaluate(()=>App.getState().narrative),before);
    }
    console.log("PASS both edit buttons focus the intended editor without changing the saved narrative");
    await page.locator(".multi-select > summary").first().click();
    assert.ok(await page.locator(".multi-select[open] input[type=checkbox]").first().isVisible());
    await page.locator(".multi-select > summary").first().click();
    assert.equal(await page.locator("#summary").innerText(),summary);
    await open.click();
    await menu.getByRole("button",{name:"预览 A4 分页"}).click();
    await page.locator(".mb-pdf-sheet").first().waitFor({timeout:60000});
    await checkFont(".mb-pdf-bar, .mb-pdf-sheet :is(.ringside-pdf-page,h1,h2,h3,h4,td)");
    assert.equal(await page.locator(".mb-pdf-sheet :is(#reportActions,.export-options,.mb-coach-tools,.report-icon-button)").count(),0);
    await page.keyboard.press("Escape");
    await page.locator(".mb-pdf-preview").waitFor({state:"hidden"});
    await open.click();await checkMenu();
    console.log("PASS original plot controls, multi-select and PDF preview reset with no toolbars on PDF sheets");
    const copy = path.join(out,"reopen.html");
    fs.writeFileSync(copy,await page.evaluate(()=>App.exportHTMLString()),"utf8");
    await page.goto(pathToFileURL(copy).href);
    await page.waitForFunction(()=>window.App?.ready);await page.evaluate(async()=>{await App.ready;await App.showReport(false);});
    await open.click();await checkMenu();
    await checkSections();
    await checkFont("#reportView, #reportView :is(h1,h2,h3,h4,td,svg text,button,select)");
    await page.emulateMedia({media:"print"});
    await checkFont("#reportView, #reportView :is(h1,h2,h3,h4,td,svg text)");
    assert.deepEqual(await page.locator("#reportActions,.mb-coach-tools,.report-icon-button,.lvp-controls").evaluateAll(nodes=>
      nodes.filter(n=>n.getClientRects().length).map(n=>n.id||n.className)),[]);
    assert.deepEqual(errors,[]);
    console.log("PASS editable HTML reopens with all icons and a clean print projection");
  } finally { await browser.close(); }
}
main().catch(e=>{ console.error(e);process.exitCode=1; });
