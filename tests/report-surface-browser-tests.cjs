"use strict";
// Isolated synthetic reports; never opens the installed application or its profile.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto"),{execFileSync}=require("node:child_process"),{pathToFileURL}=require("node:url");
const {chromium}=require("./helpers/playwright.cjs"),{createFixture}=require("./helpers/longitudinal-fixture.cjs");
const root=path.resolve(__dirname,".."),arg=(key,fallback)=>{const i=process.argv.indexOf(key);return i<0?fallback:process.argv[i+1];},channel=process.argv.includes("--edge")?"msedge":"chrome",pdfRequested=process.argv.includes("--pdf"),source=path.resolve(arg("--source",path.join(root,"MotionBench.html"))),out=path.resolve(arg("--artifact-dir",path.join(root,"output/playwright/report-surface",channel)));
const relative=path.relative(path.join(root,"output"),out);assert.ok(relative&&!relative.startsWith("..")&&!path.isAbsolute(relative),"Artifacts must stay within output");fs.mkdirSync(out,{recursive:true});
const hash=file=>createHash("sha256").update(fs.readFileSync(file)).digest("hex"),git=(revision,file)=>execFileSync("git",["show",revision+":"+file],{cwd:root,encoding:"utf8",maxBuffer:16*1024*1024});
// Preserve the last released four-section report as an independent content
// reference. Its palette, legend layout and page breaks predate graphite.
const fontFamily = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', 'Source Han Sans SC', DengXian, sans-serif";
const revision="64cb956cf76f5dcbdbf789eb6e5b614e830992b4";
const baseline=path.join(out,"baseline-2.31.0.html"),isolated=path.join(out,"isolated.html");
fs.writeFileSync(baseline,git(revision,"MotionBench.html"));fs.copyFileSync(source,isolated);
const cssFiles=["ringside.css","ringside-workflow.css","ringside-management-refinement.css","ringside-report-refinement.css","ringside-generic-report-ui.css","ringside-excel.css","ringside-fvp.css","ringside-longitudinal.css","ringside-horizontal.css","ringside-report-selection.css","report-controls.css","workspace.css","entry-fields.css","management-polish.css"];
const palette={
  ink:"rgb(35, 36, 39)",muted:"rgb(99, 101, 107)",accent:"rgb(72, 79, 92)",
  soft:"rgb(247, 247, 248)",paper:"rgb(238, 239, 242)",white:"rgb(255, 255, 255)",clear:"rgba(0, 0, 0, 0)",
  green:"rgb(66, 105, 81)",amber:"rgb(137, 89, 20)",red:"rgb(173, 57, 61)",gray:"rgb(102, 104, 112)"
};
const protectedFiles=["src/ringside-report-appearance.js","src/ringside-viz.js"],sourceFiles=[...cssFiles.map(file=>"src/"+file),"src/report-polish.css","src/ringside-shell.html","src/ringside-pdf.js","src/ringside-longitudinal-view.js","src/ringside-horizontal-view.js","src/ringside-result-display.js",...protectedFiles];
const result={synthetic:true,channel,sourceHash:hash(isolated),runnerSha256:hash(__filename),fixtureSha256:hash(path.join(root,"tests/helpers/longitudinal-fixture.cjs")),baselineHash:hash(baseline),historicalRevision:revision,sourceHashes:Object.fromEntries(sourceFiles.map(file=>[file,hash(path.join(root,file))])),pdfRequested,checks:[],artifacts:[],pdf:[],errors:[],pass:false};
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
async function content(){
  return page.evaluate(()=>{
    const report=document.querySelector("#reportView"),text=node=>node.textContent.trim();
    return {
      sections:[...report.querySelectorAll(":scope>section")].map(node=>[node.id,text(node.querySelector(".section-title h2"))]),
      headers:[...report.querySelectorAll(".section-number")].map(text),
      tables:[...report.querySelectorAll("table")].map(table=>[...table.rows].map(row=>[...row.cells].map(text))),
      narrative:[...report.querySelectorAll(".narrative")].map(text),
      charts:[...report.querySelectorAll("svg:not(.ui-icon)")].map(e=>[e.getAttribute("aria-label"),e.querySelector("desc")?.textContent]),
      statuses:[...report.querySelectorAll(".pill.red,.pill.amber,.pill.green,.pill.gray")].map(e=>[text(e),e.className]),
      headings:[...report.querySelectorAll("h1,h2,h3,h4,h5,h6")].map(e=>[e.tagName,e.className,text(e)])
    };
  });
}
function expectedContent(kind,old){
  const expected=structuredClone(old);
  if(kind==="personal"){
    const after=expected.headings.findIndex(h=>h[2]==="跳跃测试");
    assert.ok(after>=0);
    expected.headings.splice(after+1,0,["H4","raw-action-title","CMJ"],["H4","raw-action-title","SJ"]);
  }else if(kind==="longitudinal"){
    for(const heading of expected.headings)if(heading[1]==="longitudinal-period-heading")
      heading[2]=heading[2].replace(/ · 原始试次 · 共 3 次$/,"");
  }else{
    // Names and dates occupy two separate lines in the comparison header.
    const names=["Synthetic report surface A","Synthetic report surface B"];
    assert.deepEqual(expected.tables[0][0],["能力",...names.map(n=>n+" · 2026-01-20")]);
    expected.tables[0][0]=["能力",...names.map(n=>n+"2026-01-20")];
    const groups={"合成通用测试":"冲刺速度",CMJ:"下肢爆发力",SJ:null};
    expected.headings=expected.headings.flatMap(h=>{
      if(h[0]!=="H4"||!Object.hasOwn(groups,h[2]))return [h];
      return [...(groups[h[2]]?[["H3","",groups[h[2]]]]:[]),h,
        ...names.map(n=>["H5","longitudinal-period-heading",n+" · 2026-01-20 · "+h[2]])];
    });
  }
  return expected;
}
async function graphite(kind,view){
  const audit=await page.evaluate(()=>{
    const root=document.querySelector("#reportView");
    const cells=[...root.querySelectorAll("th,td")].map(e=>{
      const c=getComputedStyle(e);
      return {role:e.matches(".mb-status")?"status":e.matches(".mb-value")?"value":"label",
        align:c.textAlign,line:Number((parseFloat(c.lineHeight)/parseFloat(c.fontSize)).toFixed(2)),
        text:e.textContent.trim().slice(0,32)};
    });
    const workspace=document.querySelector("#workspace"),surface=getComputedStyle(workspace);
    return {theme:root.dataset.reportAppearance,canvas:getComputedStyle(document.body).backgroundColor,cells,
      workspace:[workspace.offsetLeft,workspace.offsetTop,innerWidth-workspace.offsetLeft-workspace.offsetWidth,
        surface.backgroundColor,surface.borderRadius,surface.boxShadow!=="none"],
      shadows:[...root.querySelectorAll(".micro-card")].map(e=>getComputedStyle(e).boxShadow),
      subtitles:[...root.querySelectorAll("#summary .card-head p")].map(e=>e.textContent),
      introductions:[...root.querySelectorAll(".test-context")].map(e=>[
        e.open,e.querySelector("summary").title,e.querySelector(".test-introduction").textContent.trim()]),
      comparison:[...root.querySelectorAll(".longitudinal-overview-table tr")].map(row=>
        [...row.cells].map(cell=>getComputedStyle(cell).textAlign)),
      surfaces:[...root.querySelectorAll(".micro-card")].map(e=>getComputedStyle(e).backgroundColor),
      headings:[...root.querySelectorAll(".micro-card h3")].map(e=>e.textContent.trim()),
      metrics:[...root.querySelectorAll("svg:not(.ui-icon)")].map(svg=>[
        svg.querySelectorAll("text").length,svg.querySelectorAll("circle,polygon,path,line,rect").length])};
  });
  assert.equal(audit.theme,"graphite-v1");assert.equal(audit.canvas,palette.paper);
  assert.deepEqual(audit.workspace,[224,14,14,palette.white,"22px",true]);
  assert.equal(audit.shadows.length,kind==="horizontal"?2:4);
  assert.ok(audit.shadows.every(shadow=>shadow!=="none"&&shadow===audit.shadows[0]));
  assert.doesNotMatch(audit.subtitles.join(" "),/动作质量 · 双侧差异 · 关节平衡|按评价方案给分，满分 100 分/);
  assert.equal(audit.introductions.length,kind==="horizontal"?2:1);
  assert.ok(audit.introductions.every(([open,title,description])=>!open&&title==="项目介绍"&&description));
  const descriptions=audit.introductions.map(entry=>entry[2]).join(" ");
  assert.match(descriptions,/反向纵跳/);assert.match(descriptions,/静蹲跳/);
  if(kind!=="personal"){
    // Two scored axes produce a table. Align the dates / names with their scores.
    const expected=["left",...Array(kind==="longitudinal"?3:2).fill("right")];
    assert.deepEqual(audit.comparison,[expected,expected,expected],kind+" overview headings and scores");
  }
  assert.ok(audit.surfaces.length>0);assert.ok(audit.surfaces.every(c=>c===palette.white));
  assert.ok(audit.cells.some(c=>c.role==="value"));assert.ok(audit.cells.some(c=>c.role==="status"));
  for(const cell of audit.cells){
    if(cell.role!=="label")assert.equal(cell.align,cell.role==="value"?"right":"center",JSON.stringify(cell));
    assert.equal(cell.line,1.5,JSON.stringify(cell));
  }
  const roles=await htmlRoles();
  for(const e of roles){
    const muted=e.cls==="section-number"||e.cls==="generic-chart-heading"||(e.tag==="H3"&&audit.headings.includes(e.text));
    assert.equal(e.color,muted?palette.muted:palette.ink,kind+" "+e.tag+" "+e.text);
    assert.equal(e.background,e.cls==="longitudinal-direction-period"?palette.soft:palette.clear,kind+" "+e.cls+" "+e.text);
  }
  for(const status of view.statuses){
    const role=status.cls.split(" ").find(key=>["green","amber","red","gray"].includes(key));
    assert.equal(status.color,palette[role],JSON.stringify(status));
    assert.equal(status.bg,role==="gray"?palette.soft:status.cls.includes("no-print")?"rgb(250, 245, 234)":palette.clear,JSON.stringify(status));
  }
  const expectedIdentity={personal:[],longitudinal:Array(2).fill(["#8d949f","#6d4d7c","#282a31"]).flat(),horizontal:Array(4).fill(["#414856","#986531"]).flat()};
  assert.deepEqual(view.identity,expectedIdentity[kind].map(color=>"background:"+color));
  const marks={personal:[[2,0],[6,6],[8,6]],longitudinal:[[11,13],[7,13],[7,13],[7,13],[26,16],[7,13],[7,13],[7,13],[7,12],[7,12],[7,12],[7,13]],horizontal:[[13,9],[12,7],[12,7]]};
  assert.deepEqual(audit.metrics,marks[kind],kind+" SVG labels and plotted marks");
  // Freeze the desktop SVG attributes (coordinates, strokes, fills, opacity)
  // separately from the browser-dependent font metrics in the geometry test.
  const paint={
    personal:"4a6f849d60b646ae17817dcf986d3f3fb94393d736ace35f8f1714cff0e8d402",
    longitudinal:"7c47e5616a22aafba4b70d3d6b9a4a147ad19621c9ff88007996a7628f4d56fd",
    horizontal:"fddf7b9c9a3b44e805207afe3bf5519f7650a7afed608e44a1d8394e1bb41d14"
  };
  assert.equal(createHash("sha256").update(JSON.stringify(view.drawing)).digest("hex"),paint[kind],kind+" workspace SVG paint");
}
async function checkPreviousPlotWidth(kind) {
  // Compare the original graphite paint at its original 1152 px content width.
  // Only the test page's horizontal inset changes. Revert before the PDF run.
  const paint={
    personal:"f6c6095ca9c21b36e1d00e5660d9cad0970e182ce7ee1887a78f6edfbc01e4a5",
    longitudinal:"a8c9b5bfac4c014eeb0c09cf9fa28ba6b7b0eb01ec9606404551715253e5a8a7",
    horizontal:"2b98ec7fb8d76c3744430dc9ba3ea2ba70b5a2388c9537bc4f0fad2912044443"
  };
  const inset=await page.addStyleTag({content:"#workspace #reportView{padding-inline:25px!important}"});
  try {
    await settle();await settle();
    const view=await snapshot();
    assert.equal(view.reportWidth-50,1152);
    assert.equal(createHash("sha256").update(JSON.stringify(view.drawing)).digest("hex"),paint[kind],kind+" graphite SVG paint");
  } finally {
    await inset.evaluate(el=>el.remove());await settle();await settle();
  }
}
async function screenshot(name,selector){await settle();const file=path.join(out,name+".png");if(selector)await page.locator(selector).screenshot({path:file,animations:"disabled",style:".topbar,#toast{visibility:hidden!important}"});else await page.screenshot({path:file,animations:"disabled",style:"#toast{visibility:hidden!important}"});artifact(file,"screenshot");}
const baselinePDFCharts={},baselinePDFSources={};
async function exportPDF(kind,baselineRun=false){
  await page.evaluate(()=>{window.__surfacePDFPages=[];window.__surfaceCanvas=html2canvas;window.html2canvas=async(node,options)=>{const body=node.querySelector(".ringside-pdf-content"),b=body.getBoundingClientRect();__surfacePDFPages.push({foreground:getComputedStyle(node).color,text:body.textContent,charts:[...body.querySelectorAll("img[data-pdf-chart-index]")].map(e=>{const r=e.getBoundingClientRect();return{index:e.dataset.pdfChartIndex,source:e.src,box:[r.x-b.x,r.y-b.y,r.width,r.height].map(v=>Math.round(v*100)/100)};}),headings:[...body.querySelectorAll(".quality-heading,.pdf-group-heading")].map(e=>({color:getComputedStyle(e.querySelector("h3")||e).color,bg:getComputedStyle(e).backgroundColor})),numbers:[...body.querySelectorAll(".section-number")].map(e=>({text:e.textContent.trim(),color:getComputedStyle(e).color,bg:getComputedStyle(e).backgroundColor})),micro:[...body.querySelectorAll(".micro-card")].map(e=>getComputedStyle(e).backgroundColor),overflow:[...body.children].filter(e=>e.getBoundingClientRect().bottom>b.bottom+1).map(e=>e.className)});return __surfaceCanvas(node,options);};});
  const awaited=page.waitForEvent("download",{timeout:180000});awaited.catch(()=>{});await page.evaluate(()=>App.downloadPDF());const download=await awaited;assert.equal(await download.failure(),null);const file=path.join(out,(baselineRun?"baseline-":"")+kind+".pdf");await download.saveAs(file);artifact(file,"pdf");
  const captured=await page.evaluate(()=>{window.html2canvas=__surfaceCanvas;return{pages:__surfacePDFPages,diagnostics:RingsidePDF.lastDiagnostics,remaining:document.querySelectorAll(".ringside-pdf-stage").length};});assert.equal(captured.diagnostics.status,"complete");assert.equal(captured.remaining,0);for(const key of["missingRows","duplicateRows","changedRows","missingCharts","duplicateCharts"])assert.deepEqual(captured.diagnostics[key],[],key);
  const charts=captured.pages.map(p=>p.charts.map(({source,...chart})=>({...chart,sha256:createHash("sha256").update(source).digest("hex")}))),chartContent=charts.flat().map(({index,sha256,box})=>({index,sha256,width:box[2],height:box[3]}));if(baselineRun){baselinePDFCharts[kind]=chartContent;baselinePDFSources[kind]=captured.pages.flatMap(p=>p.charts);return;}
  if(JSON.stringify(chartContent)!==JSON.stringify(baselinePDFCharts[kind])){const diagnostic=path.join(out,kind+"-chart-difference.json");fs.writeFileSync(diagnostic,JSON.stringify({baseline:baselinePDFSources[kind],actual:captured.pages.flatMap(p=>p.charts)},null,2));artifact(diagnostic,"chart-difference");}
  assert.ok(chartContent.length>0);assert.deepEqual(chartContent,baselinePDFCharts[kind],kind+" PDF chart raster and dimensions independent of pagination");captured.pages.forEach((p,i)=>p.charts=charts[i]);
  const {pages,diagnostics}=captured;
  assert.ok(pages.length>0);
  assert.equal(diagnostics.pageCount,pages.length);
  assert.equal(diagnostics.sourceChartCount,chartContent.length);
  assert.equal(diagnostics.chartCount,diagnostics.sourceChartCount);
  assert.ok(diagnostics.rowCount>0);
  assert.equal(diagnostics.renderedRowCount,diagnostics.rowCount);
  assert.ok(pages.every(p=>p.overflow.length===0));
  assert.ok(pages.every(p=>p.foreground===palette.ink));
  const headings=pages.flatMap(p=>p.headings),numbers=pages.flatMap(p=>p.numbers),cards=pages.flatMap(p=>p.micro);
  assert.ok(headings.length>0);
  for(const item of headings)assert.deepEqual(item,{color:palette.ink,bg:palette.clear});
  // The paginator skips an empty narrative. This fixture has an authored
  // finding only on the personal report and no training text on any report.
  assert.deepEqual(numbers.map(item=>item.text),kind==="personal"?["01","02","03"]:["01","02"]);
  if(kind==="personal")assert.ok(pages.some(p=>p.text.includes("Synthetic paragraph.")));
  for(const {color,bg} of numbers)assert.deepEqual({color,bg},{color:palette.muted,bg:palette.clear});
  assert.ok(cards.length>0&&cards.every(c=>c===palette.white));
  const capture=path.join(out,kind+"-pdf-capture.json");fs.writeFileSync(capture,JSON.stringify(captured,null,2));artifact(capture,"pdf-capture");const dir=path.join(out,kind+"-pages");fs.mkdirSync(dir,{recursive:true});
  const rendered=JSON.parse(execFileSync("python",["-X","utf8","-c","import json,sys,pymupdf;from pathlib import Path;d=pymupdf.open(sys.argv[1]);p=Path(sys.argv[2]);images=[]\nfor i in range(len(d)):\n f=p/('page-'+str(i+1)+'.png');d[i].get_pixmap(matrix=pymupdf.Matrix(1,1)).save(f);images.append(str(f))\nprint(json.dumps({'pages':len(d),'images':images}))",file,dir],{encoding:"utf8"}));assert.equal(rendered.pages,pages.length);rendered.images.forEach(file=>artifact(file,"rendered-pdf-page"));result.pdf.push({kind,pages:rendered.pages,captureSha256:hash(capture)});
}
(async()=>{
  browser=await chromium.launch({channel,headless:true,args:["--disable-gpu"]});
  const kinds=["personal","longitudinal","horizontal"],history={},views={},screens={};
  await open(baseline);await seed();
  assert.equal(await page.evaluate(()=>RingsideBuild.version),"2.31.0");
  for(const kind of kinds){
    await activate(kind);
    history[kind]={width:(await snapshot()).reportWidth,content:expectedContent(kind,await content())};
  }
  await check("approved graphite drawing and appearance modules are intact and bundled",async()=>{
    const html=fs.readFileSync(isolated,"utf8").replaceAll("\r\n","\n");
    const approved={"src/ringside-viz.js":"2546069e769d42ae0c3ed0ec16853cbf556d11fb3650c289f57ea8b1c0182bd4",
      "src/ringside-report-appearance.js":"bcdbca78a16a99a713cf2a866911dadbcdbc75c44c5f8feea53ea13ba19d9004"};
    for(const [file,expected] of Object.entries(approved)){
      const code=fs.readFileSync(path.join(root,file),"utf8").replaceAll("\r\n","\n");
      assert.equal(createHash("sha256").update(code).digest("hex"),expected,file);
      assert.ok(html.includes(code),file+" in offline document");
    }
  });
  // Independent contexts catch stale state, chart resizing and raster drift.
  // Historical SVG labels, data and structure are verified above the pixel layer.
  for(const repeat of [false,true]){
    await open(isolated);await seed();
    for(const kind of kinds){
      await activate(kind);
      if(!repeat)await check(kind+" preserves four report sections, table cells, chart types and source text",async()=>{
        const current=await content();
        assert.deepEqual(current.headers,["01","02","03","04"]);
        assert.deepEqual(current.sections,[["summary","快速摘要"],["data","具体数据"],["interpretation","数据解读"],["training","训练建议"]]);
        assert.deepEqual(current,history[kind].content,kind+" content vs 2.31.0");
        if(kind==="personal")assert.deepEqual(current.narrative,["Synthetic findingSynthetic paragraph.",""]);
        const fonts=await page.evaluate(()=>[RingsideReportAppearance.fontFamily, ...new Set([...document.querySelectorAll("#reportView, #reportView *:is(h1,h2,h3,h4,td,svg text,select,button)")].map(node=>getComputedStyle(node).fontFamily))]);
        for(const family of fonts)assert.equal(family.replaceAll('"',"'"),fontFamily);
      });
      for(const [width,height] of [[1440,1000],[390,844]]){
        await page.setViewportSize({width,height});await settle();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        const key=kind+"-"+width,view=await snapshot();
        if(!repeat){
          if(width===1440){
            assert.equal(view.reportWidth,history[kind].width-14);
            await check(kind+" graphite colors, alignment, line spacing and SVG marks",()=>graphite(kind,view));
          }
          views[key]=view;
          await screenshot(key,"#reportView");screens[key]=hash(path.join(out,key+".png"));
        }else await check(key+" chart geometry, colors and entire report screenshot reproduce",async()=>{
          assert.deepEqual(view,views[key],key+" graph");
          await screenshot(key+"-repeat","#reportView");
          assert.equal(hash(path.join(out,key+"-repeat.png")),screens[key],key+" pixels");
        });
      }
      await page.setViewportSize({width:1440,height:1000});await settle();
      if(repeat)await check(kind+" preserves graphite SVG at the previous plot width",()=>checkPreviousPlotWidth(kind));
      if(pdfRequested){
        if(!repeat)await exportPDF(kind,true);
        else await check(kind+" actual PDF follows graphite and retains chart raster, geometry and complete content",()=>exportPDF(kind));
      }
    }
  }
  await activate("personal");
  await check("HTML data progress and chart legend keep their accepted chart accent",async()=>{const proof=await page.evaluate(()=>{const host=document.querySelector("#reportView"),temporary=document.createElement("div");temporary.innerHTML='<div class="capability-progress-track"><span style="width:50%"></span></div><p class="generic-chart-key"><span>Measured</span><span>Target</span></p>';host.append(temporary);try{return{progress:getComputedStyle(temporary.querySelector(".capability-progress-track>span")).backgroundColor,legend:getComputedStyle(temporary.querySelector(".generic-chart-key span"),"::before").backgroundColor};}finally{temporary.remove();}});assert.deepEqual(proof,{progress:palette.accent,legend:palette.accent});});
  await check("report text editor and AI draft are outside operation typography while controls retain the UI scale",async()=>{await page.evaluate(()=>App.openEntry("narrative"));await page.locator("#interpEditor").fill("### Synthetic finding\nSynthetic paragraph.");await page.evaluate(()=>{document.querySelector("#interpEditor").innerHTML='<h3>Synthetic finding</h3><p>Synthetic paragraph.</p>';document.querySelector("#interpEditor").dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText"}));});
    const editor=await page.locator("#interpEditor h3").evaluate(e=>({font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,color:getComputedStyle(e).color,operationAncestor:!!e.closest(".operation-ui")}));assert.deepEqual(editor,{font:"17px",line:"30.6px",color:"rgb(35, 36, 39)",operationAncestor:false});assert.equal(await page.locator("#entryView .entry-heading #entryProjectTitle").evaluate(e=>getComputedStyle(e).fontSize),"25px");await screenshot("editor-1440","#narrativeEditorPanel");
    await page.evaluate(()=>App.localDraft());await page.locator("#previewModal").waitFor({state:"visible"});const preview=await page.locator("#aiPreview h3").first().evaluate(e=>({font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,color:getComputedStyle(e).color,operationAncestor:!!e.closest(".operation-ui")}));assert.deepEqual(preview,editor);assert.equal(await page.locator("#previewTitle").evaluate(e=>getComputedStyle(e).fontSize),"19px");await screenshot("draft-1440","#previewModal .modal");await page.evaluate(()=>App.close("previewModal"));});
  await check("specialty detail alone has 24px desktop and 16px narrow content padding",async()=>{await page.evaluate(async()=>{await App.saveNow();await App.openManagement("sports");});await page.locator('[data-class-select="surface-sport"]').click();for(const width of[1440,390]){await page.setViewportSize({width,height:1000});await settle();if(width===390&&await page.locator('[data-class-detail="surface-sport"]').isHidden())await page.locator('[data-class-select="surface-sport"]').click();const padding=await page.locator('[data-class-detail="surface-sport"]').evaluate(e=>["paddingTop","paddingRight","paddingBottom","paddingLeft"].map(k=>getComputedStyle(e)[k]));assert.deepEqual(padding,Array(4).fill(width===1440?"24px":"16px"));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await screenshot("specialty-"+width,"#managementContent");}
    const control=await page.evaluate(()=>{const e=document.createElement("article");e.className="form-card";document.querySelector("#managementContent").append(e);const value=getComputedStyle(e).padding;e.remove();return value;});assert.equal(control,"0px");});
  assert.deepEqual(result.errors,[]);if(pdfRequested)assert.equal(result.pdf.length,3);assert.equal(hash(isolated),result.sourceHash);result.sourceUnchanged=sourceFiles.every(file=>hash(path.join(root,file))===result.sourceHashes[file]);assert.equal(result.sourceUnchanged,true);result.pass=true;
})().catch(async error=>{result.failure=error.stack||String(error);console.error(result.failure);if(page&&!page.isClosed()){const file=path.join(out,"failure.png");await page.screenshot({path:file}).catch(()=>{});if(fs.existsSync(file))artifact(file,"failure-screenshot");}}).finally(async()=>{result.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(result,null,2));await browser?.close();if(!result.pass)process.exitCode=1;});
