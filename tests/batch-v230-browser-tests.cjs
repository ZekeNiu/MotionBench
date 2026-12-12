"use strict";
const path = require("node:path"), assert = require("node:assert/strict");
const {chromium} = require("./helpers/playwright.cjs");

async function main() {
  const channel = process.argv.includes("--edge") ? "msedge" : "chrome";
  const browser = await chromium.launch({channel});
  try {
    const page = await browser.newPage({viewport:{width:1320,height:800}});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    let discardEdits=true;
    page.on("dialog",dialog=>discardEdits?dialog.accept():dialog.dismiss());
    await page.route("http://localhost/batch-test",route=>route.fulfill({contentType:"text/html",body:"<!doctype html><html><body></body></html>"}));
    await page.goto("http://localhost/batch-test");
    const src = file=>path.resolve(__dirname,"../src",file);
    for (const css of ["ringside.css","batch.css"]) await page.addStyleTag({path:src(css)});
    await page.addScriptTag({path:src("ringside-batch.js")});
    await page.evaluate(async()=>{
      const seen=[], downloads=[];
      const people=["长姓名甲","长姓名甲","缺测乙"].map((name,i)=>({
        name,athleteId:"a"+i,recordId:"r"+i,date:"2026-12-12",record:i===2?null:{score:27+i}
      }));
      const source={configuration:{analysisMode:"single"},snapshot:{participants:people},views:{}};
      window.state={seen,downloads,source};
      window.openBatch=()=>RingsideBatch.open({
        document:source,save:async batch=>{source.views.batch=batch;},
        html:async item=>{
          if (item.doc.views.batch) throw Error("批次私有信息进入渲染层");
          return "<!doctype html><style>body{font-size:14px}</style><p>"+item.name+" "+(item.text||"")+"</p>";
        },
        ai:async(item,signal)=>{
          seen.push(item.index);
          if(item.index===1 && seen.filter(id=>id===1).length===1) throw Error("模拟单项失败");
          if(window.stopNext) await new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(Error("已停止"))));
          return {text:"草稿"+item.index,warnings:["需要核对本次记录"]};
        },
        local:async item=>"离线"+item.index,
        pdf:async(item,progress)=>{progress({current:1,total:1});return new Blob(["%PDF-1.4 "+item.name]);},
        download:async (body,name,mime)=>downloads.push({body,name,mime})
      });
      await window.openBatch();
    });
    const btn = action=>page.locator('[data-batch="'+action+'"]');
    const row = index=>page.locator('[data-batch-row="'+index+'"]');
    const statuses = ()=>page.locator(".batch-state").allTextContents();
    const ready = async()=>page.waitForFunction(()=>document.querySelector('[data-batch="close"]')?.disabled===false);
    const click = async action=>{await btn(action).click();if(action !== "close") await ready();};
    assert.equal(await row(3).isDisabled(),true);
    assert.equal(await btn("export").isDisabled(),true);
    await click("ai");
    assert.deepEqual(await statuses(),["待审核","待审核","待起草","缺测"]);
    assert.match(await row(2).textContent(),/模拟单项失败/);
    await click("retry");
    assert.deepEqual(await page.evaluate(()=>state.seen),[-1,0,1,1]);
    assert.equal(await btn("retry").isVisible(),false);
    await click("approve");
    assert.equal(await page.locator(".batch-subject").innerText(),"01 · 长姓名甲");
    await click("edit");
    await page.locator(".batch-editor").fill("人工校对后的正文");
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),false);
    discardEdits=false;
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".batch-editor").inputValue(),"人工校对后的正文");
    discardEdits=true;
    await click("save");
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),true);
    await click("approve");
    await click("approve");
    assert.deepEqual(await statuses(),["已确认","已确认","已确认","缺测"]);
    await click("people");
    assert.equal(await page.locator('[data-batch-check="0"]').isChecked(),false);
    await click("export");
    assert.match(await page.evaluate(()=>state.downloads[0].name),/PDF报告_2份\.zip$/);
    await page.locator(".batch-format").selectOption("coach");
    await click("export");
    const merged = await page.evaluate(()=>state.downloads[1].body);
    assert.doesNotMatch(merged,/缺测乙|草稿-1/);
    const viewer = await browser.newPage();
    await viewer.setContent(merged);
    const child = viewer.frameLocator("iframe");
    await child.locator("p").filter({hasText:"人工校对后的正文"}).waitFor();
    await viewer.selectOption("select","1");
    await child.locator("p").filter({hasText:"草稿1"}).waitFor();
    await viewer.close();
    await click("html");
    const direct = await page.evaluate(()=>state.downloads[2].body);
    assert.match(direct,/草稿1/);
    assert.doesNotMatch(direct,/人工校对后的正文/);
    await click("close");
    await page.evaluate(async()=>{state.source.snapshot.participants[0].record.score=42;await openBatch();});
    assert.deepEqual(await statuses(),["需复核","需复核","需复核","缺测"]);
    await page.setViewportSize({width:375,height:740});
    assert.equal(await page.evaluate(()=>{const d=document.querySelector("#batchDialog");return d.scrollWidth<=d.clientWidth+1;}),true);
    await page.evaluate(()=>{window.stopNext=true;});
    await btn("ai").click();
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),false);
    await click("stop");
    assert.match(await page.locator(".batch-status").innerText(),/已停止/);
    await click("local");
    assert.deepEqual(await statuses(),["待审核","待审核","待审核","缺测"]);
    await click("close");
    assert.deepEqual(errors,[]);
    console.log("PASS "+channel+" batch selection, AI retry/cancel, review/edit, separate and merged downloads, mobile layout");
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
