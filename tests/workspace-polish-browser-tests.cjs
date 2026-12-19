"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("./helpers/playwright.cjs");
const channel = process.argv.includes("--edge") ? "msedge" : "chrome";
const arg = (key,fallback) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key)+1] : fallback;
const out = path.resolve(__dirname,"..",arg("--artifact-dir","output/playwright/a-refined"),channel);
const url = pathToFileURL(path.resolve(__dirname,"..",arg("--source","MotionBench.html"))).href;
fs.mkdirSync(out,{recursive:true});

(async()=>{
  const browser = await chromium.launch({channel,headless:true});
  const errors=[], layout=[];
  try {
    const page = await browser.newPage({offline:true,locale:"zh-CN",reducedMotion:"reduce",viewport:{width:1440,height:960}});
    page.setDefaultTimeout(5000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{ if(/^https?:/.test(r.url())) errors.push(r.url()); });
    await page.goto(url);
    assert.equal(await page.evaluate(()=>App.ready),true);
    const $ = selector => page.locator(selector).first();
    async function snap(label,save=true) {
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
      const dims = await page.evaluate(()=>{
        const box = s=>document.querySelector(s).getBoundingClientRect();
        const top=box(".topbar").bottom, bottom=box(".entry-footer").top;
        const cells = Array.from(document.querySelectorAll("#entryContent .entry-table tbody tr"),r=>r.getBoundingClientRect());
        const header = [...document.querySelectorAll(".topbar>*,.topbar .workspace-home,.topbar .workspace-home>button,.topbar .workspace-context,.topbar .workspace-context>:not(.sr-only),.topbar .toolbar>*,#entrySteps>button,.topbar summary")].filter(e=>e.getClientRects().length);
        return {width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,
          headerFits:header.every(e=>{
            const b=e.getBoundingClientRect(),home=e.closest(".workspace-home");
            if(home && getComputedStyle(home).position==="fixed"){
              const rail=box(document.body.classList.contains("project-mode")?"#entryNav":"#sidebar");
              return b.left>=0 && b.right<=rail.right+1 && b.bottom<=rail.top+1;
            }
            return b.left>=-1 && b.right<=innerWidth+1 && b.bottom<=top+1;
          }),
          rows:cells.filter(r=>r.height&&r.top>=top&&r.bottom<=bottom+1).length};
      });
      layout.push({label,...dims});
      if(save)await page.screenshot({path:path.join(out,label+".png")});
      assert.ok(dims.overflow<=1&&dims.headerFits,JSON.stringify({label,...dims}));
      return dims;
    }
    await snap("report");
    assert.equal(await $("#reportView .hero #recordContext").count(),1);
    assert.equal(await $("#summary .card-head p").count(),0);
    const stage=await page.evaluate(()=>{
      const frame=document.getElementById("workspace"),style=getComputedStyle(frame);
      const cards=[...document.querySelectorAll("#microCards .micro-card")];
      return {background:style.backgroundColor, rail:getComputedStyle(document.body).backgroundColor,
        offset:frame.getBoundingClientRect().left, radius:parseFloat(style.borderRadius), count:cards.length,
        cards:cards.every(n=>getComputedStyle(n).boxShadow!=="none" && getComputedStyle(n).backgroundColor==="rgb(255, 255, 255)")};
    });
    assert.equal(stage.background,"rgb(255, 255, 255)");
    assert.notEqual(stage.rail,stage.background);
    assert.ok(stage.radius>=16 && stage.offset>=200 && stage.cards && stage.count===4);
    // The report scrolls behind no controls, including after the rail folds away.
    const cdp = await page.context().newCDPSession(page);
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await $("#recordContext").isVisible());
      const group = $(width>1100?".workspace-home":".workspace-tools");
      await cdp.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-transparency",value:"reduce"}]});
      assert.deepEqual(await group.evaluate(el=>{
        const style=getComputedStyle(el);
        return [style.backgroundColor,style.backdropFilter];
      }),[width>1100?"rgba(0, 0, 0, 0)":"rgb(255, 255, 255)","none"]);
      await cdp.send("Emulation.setEmulatedMedia",{features:[]});
      const overlaps = await page.evaluate(()=>{
        scrollTo({top:600,behavior:"instant"});
        const report=document.querySelector("#reportView").getBoundingClientRect();
        return [...document.querySelectorAll(".topbar button,.topbar .record-context")].filter(el=>{
          if(!el.checkVisibility())return false;
          const b=el.getBoundingClientRect();
          return b.bottom>0&&b.right>report.left&&b.left<report.right;
        }).map(el=>el.id||el.className);
      });
      assert.deepEqual(overlaps,[]);
      await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    }
    await cdp.detach();
    await page.setViewportSize({width:1440,height:960});
    await page.evaluate(()=>App.openEntry("fms"));
    for(const [width,height] of [[1440,960],[1366,768],[1152,768],[1093,614],[960,640],[900,600],[700,730],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>App.entry("fms"));
      const field = $('#entryContent [data-path="data.fms.0.score"]');
      await field.focus();
      const fms = await snap("fms-"+width);
      assert.equal(await $("#entryNav").isVisible(),width>1100);
      assert.equal(await page.locator("#entrySteps button:visible").count(),4);
      if(width===1440||width===390){
        const leading = await page.evaluate(()=>["#entryNext","#entryContent th","#entryContent .fms-scale"].map(s=>{
          const style=getComputedStyle(document.querySelector(s));
          return Number((parseFloat(style.lineHeight)/parseFloat(style.fontSize)).toFixed(2));
        }));
        assert.deepEqual(leading,[1.4,1.5,1.6]);
      }
      if(width===1440) assert.equal(fms.rows,7);
      if(width===1366) assert.ok(fms.rows>=5);
      assert.equal(await page.locator("#entryContent .fms-matrix select").count(),19);
      if(width===1440 || width===390) {
        for(let n=0;n<25;n++){
          await page.keyboard.press("Tab");
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
          const check=await page.evaluate(()=>{
            const el=document.activeElement,b=el.getBoundingClientRect();
            const center=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
            return {ok:!!el.closest("#entryContent")&&(center===el||el.contains(center)),path:el.dataset.path,y:b.y,cover:center?.className};
          });
          assert.ok(check.ok, JSON.stringify({width,n,...check}));
        }
      }
      await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
      if(width<=1100) {
        await $("#projectToggle").click();
        await $("#entryNav:popover-open").waitFor();
        if(width===390) await snap("projects-390");
      }
      await $('#entryNav [data-entry-tab="cmj"]').click();
      assert.equal(await $("#entryProjectTitle").innerText(),"CMJ");
      await $('#entryContent [data-path="data.cmj.1.height"]').focus();
      const cmj=await snap("cmj-"+width);
      if(width===1440) assert.ok(cmj.rows>=3);
      await $("#entryExcelActions summary").click();
      assert.ok(await $('[data-entry-excel-action="download"]').isVisible());
      await page.keyboard.press("Escape");
      assert.equal(await $("#entryExcelActions").evaluate(e=>e.open),false);
      await $("#sidebarToggle").click();
      assert.ok(await $("#sidebarScrim").isVisible());
      assert.ok(await $("#workspace").evaluate(e=>e.inert));
      await page.keyboard.press("Escape");
      assert.equal(await $("#workspace").evaluate(e=>e.inert),false);
    }
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:width===1440?960:844});
      for(const tab of ["iso","imtp","review","narrative"]) {
        await page.evaluate(t=>App.openEntry(t),tab);
        await snap(tab+"-"+width);
      }
      await page.evaluate(()=>App.showReport(false));
      await snap("summary-"+width);
      await page.evaluate(()=>App.openSettings("ai"));
      await snap("settings-"+width);
      await page.evaluate(()=>App.openSettings("references"));
      await snap("references-"+width);
      await page.evaluate(()=>App.openManagement("records"));
      await snap("records-"+width);
      await page.evaluate(()=>App.openReportWorkflow());
      await snap("setup-"+width);
      await page.evaluate(()=>App.cancelReportSetup());
      await page.evaluate(()=>App.startDataEntry());
      await snap("creation-"+width);
      await $("#workspaceBack").click();
    }
    assert.deepEqual(errors,[]);
    console.log(channel,layout.length,"offline layouts passed");
  } finally {
    fs.writeFileSync(path.join(out,"review.json"),JSON.stringify({layout,errors},null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
