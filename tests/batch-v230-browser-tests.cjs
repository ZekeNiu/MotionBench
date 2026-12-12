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
    for(const module of ["calc","definitions","tests","model","sections","batch"])
      await page.addScriptTag({path:src("ringside-"+module+".js")});
    await page.evaluate(async()=>{
      const seen=[], downloads=[];
      const people=["长姓名甲","长姓名甲","缺测乙"].map((name,i)=>({
        name,athleteId:"a"+i,recordId:"r"+i,date:"2026-12-12",record:i===2?null:{score:27+i}
      }));
      const source={configuration:{analysisMode:"single"},snapshot:{participants:people},views:{},
        narrative:{text:"团队原解读",html:"<h3>数据解读</h3><p>团队<strong>原解读</strong></p><h3>训练建议</h3><ul><li>保留原练习</li></ul>"}};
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
          return {text:"【数据解读】\n草稿"+item.index+"\n\n【训练建议】\n练习"+item.index,warnings:["需要核对本次记录"]};
        },
        local:async item=>"离线"+item.index,
        pdf:async(item,progress)=>{progress({current:1,total:1});return new Blob(["%PDF-1.4 "+item.name]);},
        download:async (body,name,mime)=>downloads.push({body,name,mime})
      });
      await window.openBatch();
    });
    const btn = action=>page.locator('[data-batch="'+action+'"]');
    const row = index=>page.locator('[data-batch-row="'+index+'"]');
    const analysis = page.locator('.batch-editor[name="interpretation"]');
    const training = page.locator('.batch-editor[name="training"]');
    const statuses = ()=>page.locator(".batch-state").allTextContents();
    const ready = async()=>page.waitForFunction(()=>document.querySelector('[data-batch="close"]')?.disabled===false);
    const click = async action=>{await btn(action).click();if(action !== "close") await ready();};
    assert.equal(await row(3).isDisabled(),true);
    assert.equal(await btn("export").isDisabled(),true);
    await click("edit");
    assert.equal(await analysis.inputValue(),"团队原解读");
    assert.equal(await training.inputValue(),"保留原练习");
    await click("save");
    assert.equal(await page.evaluate(()=>state.source.views.batch),undefined,"an unchanged edit must not create a private draft");
    await click("edit");
    await training.fill("只编辑训练建议");
    await click("save");
    const teamDraft=await page.evaluate(()=>state.source.views.batch.entries[0].draft);
    assert.match(teamDraft.html,/<strong>原解读<\/strong>/);
    assert.match(teamDraft.html,/只编辑训练建议/);
    await click("discard");
    assert.match(await page.evaluate(()=>state.source.narrative.html),/<ul><li>保留原练习<\/li><\/ul>/);
    await click("ai");
    assert.deepEqual(await statuses(),["待审核","待审核","待起草","缺测"]);
    assert.match(await row(2).textContent(),/模拟单项失败/);
    await click("retry");
    assert.deepEqual(await page.evaluate(()=>state.seen),[-1,0,1,1]);
    assert.equal(await btn("retry").isVisible(),false);
    await click("approve");
    assert.equal(await page.locator(".batch-subject").innerText(),"01 · 长姓名甲");
    await click("edit");
    assert.equal(await analysis.inputValue(),"草稿0");
    assert.equal(await training.inputValue(),"练习0");
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),true);
    await training.fill("练习时保持躯干稳定。");
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),false);
    discardEdits=false;
    await page.keyboard.press("Escape");
    assert.equal(await training.inputValue(),"练习时保持躯干稳定。");
    discardEdits=true;
    await analysis.fill("人工校对后的正文");
    await click("save");
    assert.equal(await page.evaluate(()=>RingsideBatch.desktopCloseStatus().ok),true);
    await click("edit");
    assert.equal(await analysis.inputValue(),"人工校对后的正文");
    assert.equal(await training.inputValue(),"练习时保持躯干稳定。");
    await click("cancelEdit");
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
    assert.match(await child.locator("p").textContent(),/练习时保持躯干稳定/);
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
    await click("edit");
    assert.equal(await analysis.inputValue(),"离线-1");
    assert.equal(await training.inputValue(),"");
    assert.equal(await page.evaluate(()=>{
      const d=document.querySelector("#batchDialog");
      return d.scrollWidth<=d.clientWidth+1 && [...d.querySelectorAll(".batch-editor")].every(field=>field.clientHeight>32);
    }),true);
    await click("cancelEdit");
    await click("close");
    assert.deepEqual(errors,[]);
    console.log("PASS "+channel+" batch selection, AI retry/cancel, review/edit, separate and merged downloads, mobile layout");
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
