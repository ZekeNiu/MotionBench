"use strict";
// Measure Chromium content zoom inside the actual desktop renderer. No change to OS display settings.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const {_electron} = require("./helpers/playwright.cjs");
const root = path.resolve(__dirname,"..");
const out = path.join(root,"output/playwright/a-refined/electron");
const profile = fs.mkdtempSync(path.join(os.tmpdir(),"motionbench-workspace-"));
const errors = [], checks = [];
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const env = {...process.env,MOTIONBENCH_TEST_EXPORT_DIR:out};
  delete env.ELECTRON_RUN_AS_NODE;
  const packaged = process.env.MOTIONBENCH_EXECUTABLE;
  const app = await _electron.launch({executablePath:packaged || require("electron"),cwd:root,env,
    args:[...(packaged ? [] : [root]),"--motionbench-data-dir="+profile,"--motionbench-test"]});
  try {
    assert.equal(await app.evaluate(({app})=>app.getPath("userData")),profile);
    if (packaged) {
      assert.equal(await app.evaluate(({app})=>app.getVersion()),require("js-yaml").load(
        fs.readFileSync(path.join(root,"electron-builder.yml"),"utf8")).extraMetadata.version);
    }
    const page = await app.firstWindow();
    page.on("pageerror",e=>errors.push(e.message));
    await page.waitForFunction(()=>window.App?.ready);
    assert.equal(await page.evaluate(()=>App.ready),true);
    await app.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows()[0];
      win.setContentSize(1440,960);
    });
    if(!await page.evaluate(()=>!!App.getState()))await page.evaluate(()=>App.importPayload(RingsideModel.recordEnvelope(RingsideModel.sampleRecord())));
    for(const zoom of [1,1.25,1.5]) {
      await app.evaluate(({BrowserWindow},level)=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(level),zoom);
      for(const tab of ["fms","cmj","records","report"]){
        await page.evaluate(t=>t==="records"?App.openManagement("records"):t==="report"?App.showReport(false):App.openEntry(t),tab);
        await page.evaluate(async()=>{await document.fonts.ready;scrollTo({top:0,behavior:"instant"});});
        await page.waitForTimeout(300);
        const actual=await page.evaluate(()=>{
          const box=el=>el.getBoundingClientRect(),top=box(document.querySelector(".topbar")).bottom;
          const visible=selector=>[...document.querySelectorAll(selector)].filter(el=>el.checkVisibility()&&box(el).height>0);
          const clipped=visible(".topbar button, .entry-step-actions button, .workflow-step, #entryProjectTitle, #entryContent .entry-table th, #reportTitle, #managementContent h1")
            .filter(n=>n.scrollWidth>n.clientWidth+2 || n.scrollHeight>n.clientHeight+2).map(n=>n.textContent.trim().slice(0,60));
          const covered=visible(".topbar button,.topbar summary").filter(el=>{
            const home=el.closest(".workspace-home");
            if(home && getComputedStyle(home).position==="fixed"){
              const rail=box(document.querySelector(document.body.classList.contains("project-mode")?"#entryNav":"#sidebar"));
              return box(el).right>rail.right+1 || box(el).bottom>rail.top+1;
            }
            return box(el).right>innerWidth+1 || box(el).bottom>top+1;
          }).map(el=>el.textContent.trim());
          return {width:innerWidth,height:innerHeight,devicePixelRatio,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,clipped,covered};
        });
        checks.push({zoom,tab,...actual});
        const capture = await app.evaluate(async ({BrowserWindow}) => {
          const frame = await BrowserWindow.getAllWindows()[0].webContents.capturePage();
          return frame.toPNG().toString("base64");
        });
        fs.writeFileSync(path.join(out,tab+"-"+Math.round(zoom*100)+".png"),Buffer.from(capture,"base64"));
      }
    }
    assert.deepEqual(checks.filter(r=>r.overflow>1||r.clipped.length||r.covered.length),[]);
    assert.deepEqual(errors,[]);
    console.log("PASS",checks.length,"Electron report, records and entry layouts at 100%, 125% and 150%");
  } finally {
    fs.writeFileSync(path.join(out,"checks.json"),JSON.stringify({checks,errors},null,2));
    await app.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
