"use strict";
// Isolated synthetic reports; never opens the installed application or its profile.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{execFileSync}=require("node:child_process"),{pathToFileURL}=require("node:url");
const {chromium}=require("./helpers/playwright.cjs"),{createFixture}=require("./helpers/longitudinal-fixture.cjs");
const root=path.resolve(__dirname,".."),arg=(key,fallback)=>{const i=process.argv.indexOf(key);return i<0?fallback:process.argv[i+1];},channel=process.argv.includes("--edge")?"msedge":"chrome",pdfRequested=process.argv.includes("--pdf"),source=path.resolve(arg("--source",path.join(root,"MotionBench.html"))),out=path.resolve(arg("--artifact-dir",path.join(root,"output/playwright/report-surface",channel)));
const relative=path.relative(path.join(root,"output"),out);assert.ok(relative&&!relative.startsWith("..")&&!path.isAbsolute(relative),"Artifacts must stay within output");fs.mkdirSync(out,{recursive:true});
const hash=file=>createHash("sha256").update(fs.readFileSync(file)).digest("hex"),git=(revision,file)=>execFileSync("git",["show",revision+":"+file],{cwd:root,encoding:"utf8",maxBuffer:16*1024*1024});
// The drawing comparison needs the same available width and glyphs in both
// versions. Keep the historical plotting, data, and geometry code untouched.
const fontFamily = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC', DengXian, sans-serif";
const baseline=path.join(out,"baseline-2.27.0-with-current-font.html"),isolated=path.join(out,"isolated.html");
const baselineMarkup = git("3ba6426","MotionBench.html")
  .replace("--sidebar: 240px", "--sidebar: 224px")
  .replace("font: 14px/1.65 var(--font-sans);", "font: 15px/1.6 var(--font-sans);")
  .replace(/--font-sans: [^;]+;/, "--font-sans: " + fontFamily + ";")
  .replace("node.style.fontFamily = FONT;", "node.style.fontFamily = " + JSON.stringify(fontFamily) + "; node.style.fontVariantNumeric = computed.fontVariantNumeric;");
fs.writeFileSync(baseline,baselineMarkup);fs.copyFileSync(source,isolated);
const cssFiles=["ringside.css","ringside-workflow.css","ringside-management-refinement.css","ringside-report-refinement.css","ringside-generic-report-ui.css","ringside-excel.css","ringside-fvp.css","ringside-longitudinal.css","ringside-horizontal.css","ringside-report-selection.css"],historicalCSS=cssFiles.map(file=>git("bbf86b6^","src/"+file)).join("\n")+`
  :root { --ink:#20272e; --muted:#53616b; --line:#e1e7ec; --surface-soft:#f7f9fb; --sidebar:224px; --font-sans:${fontFamily}; }
  #reportView .section-number { color:#34495e; background:#e8eef5; }
  #reportView .quality-heading h3 { color:#20272e; }`;
const protectedFiles=["src/ringside-report-appearance.js","src/ringside-viz.js"],sourceFiles=[...cssFiles.map(file=>"src/"+file),"src/report-polish.css","src/ringside-shell.html","src/ringside-pdf.js","src/ringside-longitudinal-view.js","src/ringside-result-display.js",...protectedFiles];
const result={synthetic:true,channel,sourceHash:hash(isolated),runnerSha256:hash(__filename),fixtureSha256:hash(path.join(root,"tests/helpers/longitudinal-fixture.cjs")),baselineHash:hash(baseline),historicalRevision:"bbf86b6^",sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(path.join(root,file))])),pdfRequested,checks:[],artifacts:[],pdf:[],errors:[],pass:false};
let browser,context,page,library;
const artifact=(file,kind)=>result.artifacts.push({path:path.relative(root,file).replaceAll("\\","/"),kind,sha256:hash(file),bytes:fs.statSync(file).size});
async function check(name,run){await run();result.checks.push(name);console.log("PASS "+name);}
async function settle(){await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});}
async function open(file){await context?.close();context=await browser.newContext({offline:true,locale:"zh-CN",viewport:{width:1440,height:1000},reducedMotion:"reduce",acceptDownloads:true});page=await context.newPage();page.setDefaultTimeout(20000);page.on("pageerror",error=>result.errors.push(error.stack||error.message));page.on("dialog",dialog=>dialog.accept());await page.goto(pathToFileURL(file).href);await page.evaluate(()=>App.ready);}
async function seed(){
  if(!library)library=await page.evaluate(factory=>{const f=(0,eval)("("+factory+")")(window,3),M=RingsideModel,E=RingsideEvaluation,G=RingsideGenericReport,lib=M.libraryDefaults();
    f.records.forEach((r,i)=>{r.athlete.name="Synthetic report surface A";r.title="Synthetic record "+(i+1);r.narrative={text:"### Synthetic finding\nSynthetic paragraph.",html:"<h3>Synthetic finding</h3><p>Synthetic paragraph.</p>",origin:"manual"};for(const id of Object.keys(r.enabled))r.enabled[id]=["cmj","sj","long_generic"].includes(id);r.views.genericReports.long_generic=G.createView(r,"long_generic",{kind:"target",metricIds:["long_time"]});});
    const other=structuredClone(f.records[0]);other.recordId="surface-person-b-record";other.athleteId="surface-person-b";other.athlete.name="Synthetic report surface B";other.data.cmj.forEach(row=>row.height+=4);
    const profile=E.create(f.records[0],"Synthetic surface evaluation");profile.id="surface-evaluation";const records=[...f.records,other];records.forEach(r=>r.evaluationProfileId=profile.id);
    lib.schema=3;lib.catalog=M.mergeCatalog(null,f.records[0]);lib.catalog.reportViews||={};lib.catalog.reportViews.long_generic=G.createView(lib.catalog,"long_generic",{kind:"target",metricIds:["long_time"]});lib.evaluationProfiles=[E.serializeProfile(profile)];lib.defaultEvaluationProfileId=profile.id;
    lib.athletes=[{id:f.athleteId,name:f.records[0].athlete.name,profile:M.profileFromRecord(f.records[0]),records:f.records},{id:other.athleteId,name:other.athlete.name,profile:M.profileFromRecord(other),records:[other]}];
    lib.classifications={version:1,sports:[{id:"surface-sport",name:"Synthetic sport",subdivisionLabel:"Event",disabled:false,order:0}],subdivisions:[{id:"surface-event",sportId:"surface-sport",name:"Synthetic event",disabled:false,order:0}],ageBands:[]};lib.activeAthleteId=f.athleteId;lib.activeRecordId=f.records[0].recordId;return lib;},createFixture.toString());
  await page.evaluate(async lib=>{await App.importPayload(lib,"replace-library");await App.showReport(false);},library);await settle();
}
async function activate(kind){
  const ids=library.athletes[0].records.map(r=>r.recordId);
  const okay=await page.evaluate(async({kind,ids,lib})=>kind==="horizontal"?App.selectHorizontal({title:"Synthetic surface comparison",participants:lib.athletes.map(a=>({athleteId:a.id,recordId:a.records[0].recordId})),mode:"mean",profileId:lib.defaultEvaluationProfileId,window:{kind:"all"},references:[]}):App.selectRecords(kind==="personal"?[ids[0]]:ids),{kind,ids,lib:library});assert.equal(okay,true);await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));await settle();
}
async function snapshot(){return page.evaluate(()=>{const root=document.querySelector("#reportView"),box=e=>{const r=e.getBoundingClientRect(),chart=e.closest("svg").getBoundingClientRect();return[r.x-chart.x,r.y-chart.y,r.width,r.height].map(v=>Math.round(v*100)/100);};return{
    // Report headings and operation controls may change document flow. Every chart
    // keeps its exact rendered dimensions, internal geometry, font and paint.
    reportWidth:Math.round(root.getBoundingClientRect().width*100)/100,
    geometry:[...root.querySelectorAll("svg,svg *")].filter(e=>{const r=e.getBoundingClientRect();return !e.closest("svg.ui-icon")&&r.width&&r.height&&getComputedStyle(e).visibility!=="hidden";}).map(e=>({tag:e.tagName,cls:typeof e.className==="string"?e.className:e.className.baseVal,box:box(e),font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight})),
    drawing:[...root.querySelectorAll("svg [fill],svg [stroke]")].filter(e=>!e.closest("svg.ui-icon")).map(e=>({tag:e.tagName,computed:["fill","stroke","fillOpacity","strokeOpacity","opacity"].map(k=>getComputedStyle(e)[k]),attributes:Object.fromEntries(["fill","stroke","fill-opacity","stroke-opacity","opacity","stroke-width","x","y","cx","cy","r","width","height","d","points","viewBox"].filter(k=>e.hasAttribute(k)).map(k=>[k,e.getAttribute(k)]))})),
    identity:[...root.querySelectorAll(".horizontal-person-dot,.longitudinal-legend i,.longitudinal-curve-key i,.longitudinal-summary-dates i,.longitudinal-direction-date i")].map(e=>e.getAttribute("style")),
    statuses:[...root.querySelectorAll(".pill.red,.pill.amber,.pill.green,.pill.gray")].map(e=>({text:e.textContent,cls:e.className,color:getComputedStyle(e).color,bg:getComputedStyle(e).backgroundColor}))};});}
async function htmlRoles(){return page.evaluate(()=>{const root=document.querySelector("#reportView");return[root,...root.querySelectorAll("h1,h2,h3,h4,h5,h6,.hero-sub,.section-title>div>p,.section-number,.quality-heading,.capability-conclusion,.longitudinal-direction-period,.generic-chart-heading")].filter(e=>!e.closest("svg")).map(e=>({tag:e.tagName,cls:typeof e.className==="string"?e.className:"",text:e===root?"":e.textContent.trim().slice(0,80),color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor}));});}
async function screenshot(name,selector){await settle();const file=path.join(out,name+".png");if(selector)await page.locator(selector).screenshot({path:file,animations:"disabled",style:".topbar,#toast{visibility:hidden!important}"});else await page.screenshot({path:file,animations:"disabled",style:"#toast{visibility:hidden!important}"});artifact(file,"screenshot");}
const baselinePDFCharts={},baselinePDFSources={};
async function exportPDF(kind,baselineRun=false){
  await page.evaluate(()=>{window.__surfacePDFPages=[];window.__surfaceCanvas=html2canvas;window.html2canvas=async(node,options)=>{const body=node.querySelector(".ringside-pdf-content"),b=body.getBoundingClientRect();__surfacePDFPages.push({foreground:getComputedStyle(node).color,text:body.textContent,charts:[...body.querySelectorAll("img[data-pdf-chart-index]")].map(e=>{const r=e.getBoundingClientRect();return{index:e.dataset.pdfChartIndex,source:e.src,box:[r.x-b.x,r.y-b.y,r.width,r.height].map(v=>Math.round(v*100)/100)};}),headings:[...body.querySelectorAll(".quality-heading,.pdf-group-heading")].map(e=>({color:getComputedStyle(e.querySelector("h3")||e).color,bg:getComputedStyle(e).backgroundColor})),numbers:[...body.querySelectorAll(".section-number")].map(e=>({color:getComputedStyle(e).color,bg:getComputedStyle(e).backgroundColor})),micro:[...body.querySelectorAll(".micro-card")].map(e=>getComputedStyle(e).backgroundColor),overflow:[...body.children].filter(e=>e.getBoundingClientRect().bottom>b.bottom+1).map(e=>e.className)});return __surfaceCanvas(node,options);};});
  const awaited=page.waitForEvent("download",{timeout:180000});awaited.catch(()=>{});await page.evaluate(()=>App.downloadPDF());const download=await awaited;assert.equal(await download.failure(),null);const file=path.join(out,(baselineRun?"baseline-":"")+kind+".pdf");await download.saveAs(file);artifact(file,"pdf");
  const captured=await page.evaluate(()=>{window.html2canvas=__surfaceCanvas;return{pages:__surfacePDFPages,diagnostics:RingsidePDF.lastDiagnostics,remaining:document.querySelectorAll(".ringside-pdf-stage").length};});assert.equal(captured.diagnostics.status,"complete");assert.equal(captured.remaining,0);for(const key of["missingRows","duplicateRows","changedRows","missingCharts","duplicateCharts"])assert.deepEqual(captured.diagnostics[key],[],key);
  const charts=captured.pages.map(p=>p.charts.map(({source,...chart})=>({...chart,sha256:createHash("sha256").update(source).digest("hex")}))),chartContent=charts.flat().map(({index,sha256,box})=>({index,sha256,width:box[2],height:box[3]}));if(baselineRun){baselinePDFCharts[kind]=chartContent;baselinePDFSources[kind]=captured.pages.flatMap(p=>p.charts);return;}
  if(JSON.stringify(chartContent)!==JSON.stringify(baselinePDFCharts[kind])){const diagnostic=path.join(out,kind+"-chart-difference.json");fs.writeFileSync(diagnostic,JSON.stringify({baseline:baselinePDFSources[kind],actual:captured.pages.flatMap(p=>p.charts)},null,2));artifact(diagnostic,"chart-difference");}
  assert.deepEqual(chartContent,baselinePDFCharts[kind],kind+" PDF chart raster and dimensions independent of pagination");captured.pages.forEach((p,i)=>p.charts=charts[i]);
  assert.ok(captured.pages.length);assert.ok(captured.pages.every(p=>p.overflow.length===0));assert.ok(captured.pages.every(p=>p.foreground==="rgb(32, 39, 46)"));for(const item of captured.pages.flatMap(p=>p.headings))assert.deepEqual(item,{color:"rgb(32, 39, 46)",bg:"rgb(247, 249, 252)"});for(const item of captured.pages.flatMap(p=>p.numbers))assert.deepEqual(item,{color:"rgb(52, 73, 94)",bg:"rgb(232, 238, 245)"});assert.ok(captured.pages.flatMap(p=>p.micro).every(c=>c==="rgb(248, 249, 251)"));
  const capture=path.join(out,kind+"-pdf-capture.json");fs.writeFileSync(capture,JSON.stringify(captured,null,2));artifact(capture,"pdf-capture");const dir=path.join(out,kind+"-pages");fs.mkdirSync(dir,{recursive:true});
  const rendered=JSON.parse(execFileSync("python",["-X","utf8","-c","import json,sys,pymupdf;from pathlib import Path;d=pymupdf.open(sys.argv[1]);p=Path(sys.argv[2]);images=[]\nfor i in range(len(d)):\n f=p/('page-'+str(i+1)+'.png');d[i].get_pixmap(matrix=pymupdf.Matrix(1,1)).save(f);images.append(str(f))\nprint(json.dumps({'pages':len(d),'images':images}))",file,dir],{encoding:"utf8"}));rendered.images.forEach(file=>artifact(file,"rendered-pdf-page"));result.pdf.push({kind,pages:rendered.pages,captureSha256:hash(capture)});
}
(async()=>{browser=await chromium.launch({channel,headless:true});const baselineViews={};
  await open(baseline);await seed();for(const kind of["personal","longitudinal","horizontal"]){await activate(kind);baselineViews[kind]=await snapshot();if(pdfRequested)await exportPDF(kind,true);}
  await open(isolated);await seed();
  await check("new font leaves every non-typographic change in the approved 2.30.1 drawing code intact",async()=>{
    const viz="src/ringside-viz.js", current=fs.readFileSync(path.join(root,viz),"utf8");
    const fontLine='const FONT = appearance?.fontFamily || "DengXian, sans-serif";';
    assert.ok(current.includes(fontLine));
    const source=Buffer.from(current.replace(fontLine,`const FONT = "Segoe UI, 'Microsoft YaHei', 'PingFang SC', Arial, sans-serif";`));
    const blob=createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex");
    assert.equal(blob,"bda980c11ec20496698620ee6022dfaab3d786f3",viz);
    const appearance="src/ringside-report-appearance.js",beforeTitleHelper=value=>{
      const text=value.replace(/\r\n/g,"\n")
        .replace(/(?:  \/\/[^\n]*\n)*  const fontFamily = "[^"\n]*";\n/,"")
        .replace("Object.freeze({ fontFamily, theme,", "Object.freeze({ theme,");
      const marker=text.indexOf("  root.RingsideReportAppearance = Object.freeze(");
      assert.ok(marker>=0);return text.slice(0,text.indexOf("\n",marker));
    };
    assert.equal(beforeTitleHelper(fs.readFileSync(path.join(root,appearance),"utf8")),beforeTitleHelper(git("3ba6426",appearance)),appearance);
  });
  for(const kind of["personal","longitudinal","horizontal"]){await activate(kind);
    await check(kind+" uses the correct font and updated ink while keeping chart geometry and paint",async()=>{
      const fonts=await page.evaluate(()=>[RingsideReportAppearance.fontFamily, ...new Set([...document.querySelectorAll("#reportView, #reportView *:is(h1,h2,h3,h4,td,svg text,select,button)")].map(node=>getComputedStyle(node).fontFamily))]);
      for (const family of fonts) assert.equal(family.replaceAll('"',"'"),fontFamily);
      const actual=await snapshot();assert.deepEqual(actual,baselineViews[kind]);
      const current=await htmlRoles(),style=await page.locator("head>style").first().textContent();
      await page.locator("head>style").first().evaluate((node,css)=>node.textContent=css,historicalCSS);
      const historical=await htmlRoles();
      await page.locator("head>style").first().evaluate((node,css)=>node.textContent=css,style);await settle();
      // Only the fixture's explicit narrative heading adopts the 2.30.2 style.
      const authored=historical.filter(e=>e.tag==="H3"&&e.text==="Synthetic finding");
      if(kind==="personal")assert.equal(authored.length,1);
      for(const heading of authored)Object.assign(heading,{color:"rgb(6, 108, 100)",background:"rgb(247, 249, 251)"});
      assert.deepEqual(current,historical);const main=current[0];assert.equal(main.color,"rgb(32, 39, 46)");assert.equal(main.background,"rgba(0, 0, 0, 0)");
    });
    await screenshot(kind+"-1440","#reportView");await page.setViewportSize({width:390,height:844});await settle();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await screenshot(kind+"-390","#reportView");await page.setViewportSize({width:1440,height:1000});await settle();
    if(pdfRequested)await check(kind+" actual PDF follows new ink and retains chart raster, geometry and complete content",()=>exportPDF(kind));
  }
  await activate("personal");
  await check("HTML data progress and chart legend keep their accepted chart accent",async()=>{const proof=await page.evaluate(()=>{const host=document.querySelector("#reportView"),temporary=document.createElement("div");temporary.innerHTML='<div class="capability-progress-track"><span style="width:50%"></span></div><p class="generic-chart-key"><span>Measured</span><span>Target</span></p>';host.append(temporary);try{return{progress:getComputedStyle(temporary.querySelector(".capability-progress-track>span")).backgroundColor,legend:getComputedStyle(temporary.querySelector(".generic-chart-key span"),"::before").backgroundColor};}finally{temporary.remove();}});assert.deepEqual(proof,{progress:"rgb(6, 108, 100)",legend:"rgb(6, 108, 100)"});});
  await check("report text editor and AI draft are outside operation typography while controls retain the UI scale",async()=>{await page.evaluate(()=>App.openEntry("narrative"));await page.locator("#interpEditor").fill("### Synthetic finding\nSynthetic paragraph.");await page.evaluate(()=>{document.querySelector("#interpEditor").innerHTML='<h3>Synthetic finding</h3><p>Synthetic paragraph.</p>';document.querySelector("#interpEditor").dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText"}));});
    const editor=await page.locator("#interpEditor h3").evaluate(e=>({font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,color:getComputedStyle(e).color,operationAncestor:!!e.closest(".operation-ui")}));assert.deepEqual(editor,{font:"17px",line:"31.45px",color:"rgb(32, 39, 46)",operationAncestor:false});assert.equal(await page.locator("#entryView .entry-heading #entryProjectTitle").evaluate(e=>getComputedStyle(e).fontSize),"25px");await screenshot("editor-1440","#narrativeEditorPanel");
    await page.evaluate(()=>App.localDraft());await page.locator("#previewModal").waitFor({state:"visible"});const preview=await page.locator("#aiPreview h3").first().evaluate(e=>({font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,color:getComputedStyle(e).color,operationAncestor:!!e.closest(".operation-ui")}));assert.deepEqual(preview,editor);assert.equal(await page.locator("#previewTitle").evaluate(e=>getComputedStyle(e).fontSize),"19px");await screenshot("draft-1440","#previewModal .modal");await page.evaluate(()=>App.close("previewModal"));});
  await check("specialty detail alone has 24px desktop and 16px narrow content padding",async()=>{await page.evaluate(async()=>{await App.saveNow();await App.openManagement("sports");});await page.locator('[data-class-select="surface-sport"]').click();for(const width of[1440,390]){await page.setViewportSize({width,height:1000});await settle();if(width===390&&await page.locator('[data-class-detail="surface-sport"]').isHidden())await page.locator('[data-class-select="surface-sport"]').click();const padding=await page.locator('[data-class-detail="surface-sport"]').evaluate(e=>["paddingTop","paddingRight","paddingBottom","paddingLeft"].map(k=>getComputedStyle(e)[k]));assert.deepEqual(padding,Array(4).fill(width===1440?"24px":"16px"));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await screenshot("specialty-"+width,"#managementContent");}
    const control=await page.evaluate(()=>{const e=document.createElement("article");e.className="form-card";document.querySelector("#managementContent").append(e);const value=getComputedStyle(e).padding;e.remove();return value;});assert.equal(control,"0px");});
  assert.deepEqual(result.errors,[]);if(pdfRequested)assert.equal(result.pdf.length,3);assert.equal(hash(isolated),result.sourceHash);result.sourceUnchanged=sourceFiles.every(file=>hash(path.join(root,file))===result.sourceHashes[file]);assert.equal(result.sourceUnchanged,true);result.pass=true;
})().catch(async error=>{result.failure=error.stack||String(error);console.error(result.failure);if(page&&!page.isClosed()){const file=path.join(out,"failure.png");await page.screenshot({path:file}).catch(()=>{});if(fs.existsSync(file))artifact(file,"failure-screenshot");}}).finally(async()=>{result.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(result,null,2));await browser?.close();if(!result.pass)process.exitCode=1;});
