"use strict";
// Read the original release from git. All contexts are temporary, offline, and synthetic.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { chromium } = require("./helpers/playwright.cjs");
const { createFixture } = require("./helpers/longitudinal-fixture.cjs");
const applyReportTheme = require("./helpers/report-v2292-theme.cjs");
const root = path.resolve(__dirname,".."), out = path.join(root,"output/v2302/detail");
const baseline = "36e4b3e008520ec2af41c93b0b4dfb84cca12297";
const legacy = { mode:"coach", showTable:true, columns:["value","standard","rank"], scope:"team", teamId:"group", sameSex:true };
const issues = [];

async function load(browser, file) {
  const page = await browser.newPage({locale:"zh-CN",offline:true,viewport:{width:1440,height:960}});
  page.on("pageerror", e=>issues.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(()=>window.App?.ready);
  assert.equal(await page.evaluate(()=>App.ready), true);
  return page;
}

async function seed(page) {
  await page.evaluate(async ({code, legacy})=>{
    const f = (0,eval)("("+code+")")(window,2), M=RingsideModel, lib=M.libraryDefaults();
    const profile = RingsideEvaluation.serializeProfile(f.profile);
    Object.assign(lib,{ schema:3, catalog:f.catalog, groups:[{id:"group",name:"合成组"}],
      evaluationProfiles:[profile],defaultEvaluationProfileId:profile.id });
    lib.athletes=f.records.map((r,i)=>{
      const id="person-"+i, name=i===0?"合成甲":"合成乙";
      Object.assign(r,{athleteId:id,recordId:"fixture-"+i, evaluationProfileId:profile.id,mode:"best"});
      Object.assign(r.athlete,{name,sex:"男",date:"2026-12-01"});
      r.views.coach=structuredClone(legacy);
      r.narrative={text:"数据解读\n合成测试正文\n训练建议\n合成训练项目",html:"<h3>数据解读</h3><p>合成测试正文</p><h3>训练建议</h3><p>合成训练项目</p>",origin:"manual"};
      return {id,name,profile:M.profileFromRecord(r),groupId:"group",records:[r],archived:false,deletedAt:null};
    });
    lib.activeAthleteId="person-0";
    lib.activeRecordId="fixture-0";
    await App.importPayload(lib,"replace-library");
    await App.showReport(false);
  }, {code:createFixture.toString(),legacy});
}

async function inspect(page) {
  await page.locator("#data #detailContent #screenDetail").waitFor();
  // On the 390px viewport the sidebar collapses over 200ms. Fonts and
  // the sidebar transition must settle before the chart resize check.
  await page.evaluate(async()=>{
    await document.fonts.ready;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    await frame();
    await Promise.allSettled(document.getAnimations()
      .filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime))
      .map(a=>a.finished));
    await frame(); await frame();
  });
  // ResizeObserver redraws charts on the next animation frame. Compare the
  // completed layout at each viewport, never a mixture of two sizes.
  await page.waitForFunction(()=>!window.RingsideReport || [...document.querySelectorAll("#data [data-chart-kind]")].every(n=>{
    const width=Math.round(n.getBoundingClientRect().width);
    return !n.closest(".detail-pair") || width<100 || Number(n.dataset.chartLayout?.split(":")[0])===width;
  }));
  return page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const root=document.querySelector("#data");
    const list=(s,node=root)=>[...node.querySelectorAll(s)];
    // The two 2.29.2 FVP headers used a shortened term. Only normalize those
    // headers for comparison, keeping the corrected wording in the new report.
    const clean=value=>value.replace(/\s+/g," ").replace(/\s*⌄/g,"")
      .replace(/%\s*·\s*(?=(?:左侧|右侧|一致))/g,"% ").replace(/^(采用|垂直)跳高(?=\s*cm$)/,"$1跳跃高度").trim();
    const text=n=>clean(n.textContent);
    const rect=n=>n.getBoundingClientRect();
    const charts=list("[data-chart-kind]");
    return {
      groups:list(".details-group").map(n=>[n.id,n.open,text(n.querySelector("summary").firstChild)]),
      panels:list("[data-test-ids],.lvp-card,.fvp-analysis-card").map(n=>[n.id,n.dataset.testIds,n.querySelector("h4")?.textContent]),
      tables:list("table").map(table=>list("tr",table).map(row=>list("th,td",row).map(text))),
      raw:list("[data-raw-trials]").flatMap(el=>{
        const actions=list("[data-raw-action]",el);
        return actions.length?actions.map(a=>a.dataset.rawAction):[el.dataset.rawTrials];
      }),
      inputs:charts.map(n=>JSON.parse(n.dataset.chartInput||"null",(k,v)=>
        k==="id" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v)?null:v)),


      controls:list("input,button,select").map(n=>[n.tagName,n.type,n.id,n.value,n.checked,n.disabled,text(n)]),
      charts:charts.map(n=>[n.dataset.chartKind, list("svg",n).length,list("path,line,rect,circle,polygon,polyline",n).length, list("text",n).map(text)]),
      layout:list(".detail-pair, .detail-pair > .detail-data, [data-chart-kind]").map(n=>[
        Math.round(rect(n).left-rect(root).left),Math.round(rect(n).width),rect(n).top-rect(n.closest(".detail-pair")||n).top
      ]),
      heights:charts.map(n=>Math.round(rect(n).height)),
      svg:list("svg:not(.ui-icon)").map(n=>[n.getAttribute("viewBox"),[...n.querySelectorAll("path,line,rect,circle,polygon,polyline")].map(e=>["d","points","x","y","cx","cy","x1","x2","y1","y2","width","height"].map(k=>e.getAttribute(k)).filter(Boolean))])
    };
  });
}

async function reopenStatic(browser,page) {
  const selected=await page.evaluate(async()=>{
    const lib=App.getLibrary();
    return !!await App.selectTeam({ title:"合成筛查",groupId:"group",mode:"best",window:{kind:"all"},
      participants:lib.athletes.map(a=>({athleteId:a.id,recordId:a.records[0].recordId})),
      profileId:lib.defaultEvaluationProfileId });
  });
  assert.ok(selected, "selecting a synthetic team failed");
  await page.locator("[data-team-batch]").click();
  const person=page.locator('#batchDialog [data-batch-row="1"]');
  await person.click();
  await page.waitForFunction(()=>document.querySelector('#batchDialog [data-batch-row="1"][aria-current=true]') &&
    document.querySelector('#batchDialog [data-batch="close"]:enabled'));
  // The review iframe receives the same complete static file as the batch export.
  const html=await page.locator("#batchDialog .batch-frame").getAttribute("srcdoc");
  assert.ok(html?.startsWith("<!doctype html>"),"missing static report");
  const file=path.join(out,"individual-static.html");
  fs.writeFileSync(file,html);
  const report=await browser.newPage({offline:true,locale:"zh-CN",viewport:{width:1440,height:960}});
  report.on("pageerror",error=>issues.push(error.message));
  await report.goto(pathToFileURL(file).href);
  return report;
}

async function originalView(page) {
  const original = await inspect(page);
  assert.deepEqual(original.groups.map(g=>g[0]),["screenDetail","performanceDetail","capabilityDetail"]);
  assert.deepEqual(original.charts.map(c=>c[0]),[
    "fms","isoRadar","generic","jumpBars","forceTime","lactate","speed","lvp","lvp",
    "jumpFvp","jumpElasticity","sprintFvp","sprintElasticity"
  ]);
  assert.ok(original.charts.every(([,svg,marks])=>svg===1 && marks>0));
  assert.ok(original.heights.every(h=>h>0) && original.tables.length>=30);
  assert.ok(original.raw.includes("cmj") && original.raw.includes("sprint_fvp"));
  return original;
}

async function checkRemoved(page) {
  const report=page.locator("#reportView");
  assert.equal(await report.locator("#reportAssessment,.mb-coach-tools,.mb-coach-table,[data-coach-mode],.mb-coach-options").count(),0);
  assert.doesNotMatch(await report.innerText(),/能力综合判读|综合能力判读|教练版|专业版|成绩表设置/);
  assert.doesNotMatch(await report.locator("#detailContent").textContent(),/(采用|垂直)跳高\s*cm/);
  assert.deepEqual(await report.locator(":scope > section").evaluateAll(nodes=>nodes.map(n=>n.id)),
    ["summary","data","interpretation","training"]);
}

async function checkGraphite(page) {
  const data=page.locator("#detailContent");
  assert.equal(await page.locator("#reportView").getAttribute("data-report-appearance"),"graphite-v1");
  assert.ok(await data.locator(".quality-group > .quality-heading > h3").count()>0);
  assert.ok(await data.locator(".quality-group .test-title h4").count()>0);
  assert.equal(await data.locator(".quality-heading > span, .test-title > small, .test-context[open]").count(),0);
  const raw=data.locator("#trials-cmj");
  assert.equal(await raw.locator("summary").count(),1);
  assert.equal(await raw.locator("xpath=ancestor::*[@data-test-ids][1]").locator("details[data-raw-trials]").count(),1);
  const actions=await raw.locator("[data-raw-action]").evaluateAll(nodes=>nodes.map(n=>n.dataset.rawAction));
  assert.deepEqual(actions,["cmj","sj","dj","hop"]);
  assert.equal(await raw.locator("table").count(),actions.length);
  const summary=raw.locator(":scope > summary");
  await summary.press("Enter");
  assert.equal(await raw.locator("table:visible").count(),actions.length);
  const styles=await raw.evaluate(n=>{
    const style=selector=>getComputedStyle(n.querySelector(selector));
    const cell=style("td.mb-value");
    return [style("th.mb-value").textAlign,cell.textAlign,style("td.mb-status").textAlign,
      +((parseFloat(cell.lineHeight)/parseFloat(cell.fontSize)).toFixed(2))];
  });
  assert.deepEqual(styles,["right","right","center",1.5]);
  await summary.press("Space");
  assert.equal(await raw.locator("table:visible").count(),0);
  console.log("PASS graphite hierarchy, shared keyboard disclosure and aligned trial columns");
}

async function interact(page) {
  const trials=page.locator("#trials-cmj");
  await trials.locator(":scope > summary").click();
  assert.match(await trials.innerText(),/38\.00[\s\S]*40\.00[\s\S]*42\.00/);
  await page.locator("#aggMode").selectOption("mean");
  await page.waitForFunction(()=>App.getState().mode==="mean");
  await page.locator("#data [data-fvp-protocol]").first().selectOption("fvp_cmj");
  await page.locator('#data [data-fvp-panel="fvp_cmj"]').first().waitFor();
  assert.deepEqual(await page.evaluate(()=>App.getState().views.coach),legacy);
  return inspect(page);
}

// The graphite release intentionally changes spacing and the SVG key. Compare
// the plotted inputs and chart types across releases, full geometry within one.
function compareLegacy(before,after,label) {
  for(const key of ["groups","panels","tables","raw","controls","inputs"])
    assert.deepEqual(after[key],before[key],label+" "+key);
  assert.deepEqual(after.charts.map(c=>c.slice(0,2)),before.charts.map(c=>c.slice(0,2)));
  assert.ok(after.charts.every(([,svg,marks])=>svg===1 && marks>0));
  assert.ok(after.heights.every(h=>h>0));
  assert.ok(after.layout.every(([x,w])=>x>=0 && w>0));
}

function compare(before,after,label) {
  for (const key of Object.keys(before)) {
    assert.equal(after[key].length,before[key].length,label+" count: "+key);
    before[key].forEach((item,i)=>{
      const actual=after[key][i], context=label+" "+key+"["+i+"]";
      if(key==="layout" && label==="narrow layout") {
        // The vertical offset below a stacked table can straddle a CSS pixel
        // boundary on Windows. Check the unrounded distance and keep the
        // horizontal position, width, chart contents and SVG geometry exact.
        assert.deepEqual(actual.slice(0,2),item.slice(0,2),context);
        const dy=Math.abs(actual[2]-item[2]);
        if(dy) console.log(context,"vertical offset",item[2],actual[2]);
        assert.ok(dy<=1, context+" vertical offset changed by "+dy+"px");
      } else assert.deepEqual(actual,item,context);
    });
  }
}

async function main() {
  fs.mkdirSync(out,{recursive:true});
  // The optional baseline path also supports an archive in a shallow checkout.
  const original=process.argv[2] ? path.resolve(process.argv[2]) : path.join(out,"2.29.2.html");
  if (!process.argv[2]) fs.writeFileSync(original,execFileSync("git",["show",baseline+":MotionBench.html"],
    {cwd:root,maxBuffer:25*1024*1024}));
  const browser=await chromium.launch({channel:process.env.MB_BROWSER || "chrome",headless:true});
  try {
    const old=await load(browser,original);
    assert.equal(await old.evaluate(()=>RingsideBuild.version),"2.29.2");
    await applyReportTheme(old);
    await seed(old);
    const baselineView=await originalView(old), changed=await interact(old);
    await old.setViewportSize({width:390,height:900});
    const narrow=await inspect(old);
    await old.close();
    const current=await load(browser,path.resolve(process.argv[3]||path.join(root,"MotionBench.html")));
    await seed(current);
    await checkRemoved(current);
    const graphite=await originalView(current);
    compareLegacy(baselineView,graphite,"default screen");
    console.log("PASS original detail groups, raw attempts, statistics, controls, table cells, chart inputs and types");

    await checkGraphite(current);
    const editFile=path.join(out,"individual-editable.html");
    fs.writeFileSync(editFile,await current.evaluate(()=>App.exportHTMLString()));
    const reopened=await load(browser,editFile);
    await reopened.evaluate(()=>App.showReport(false));
    await checkRemoved(reopened);
    assert.deepEqual(await reopened.evaluate(()=>App.getState().views.coach),legacy);
    compare(graphite,await inspect(reopened),"editable HTML");
    compareLegacy(changed,await interact(reopened),"mean plus CMJ protocol");
    await reopened.setViewportSize({width:390,height:900});
    compareLegacy(narrow,await inspect(reopened),"narrow layout");
    assert.ok(await reopened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await reopened.locator("#trials-cmj td.mb-value").first().evaluate(n=>getComputedStyle(n).textAlign),"right");
    await reopened.close();
    console.log("PASS editable HTML, retained legacy preferences, mean and jump protocol switch");

    const report=await reopenStatic(browser,current);
    await checkRemoved(report);
    const details=await inspect(report);
    assert.equal(await report.locator("details.test-context[open]").count(),0);
    assert.deepEqual(details.groups,baselineView.groups);
    assert.deepEqual(details.tables,baselineView.tables);
    assert.deepEqual(details.raw,baselineView.raw);
    assert.deepEqual(details.charts.map(c=>c[0]),baselineView.charts.map(c=>c[0]));
    assert.ok(details.charts.every(([,svg,n])=>svg===1 && n>0) && details.heights.every(h=>h>0));
    assert.equal(await report.locator("script,input,select,textarea,button,[contenteditable]").count(),0);
    assert.match(await report.locator("#trials-cmj").innerText(),/38\.00[\s\S]*40\.00[\s\S]*42\.00/);
    assert.doesNotMatch(await report.locator("body").innerText(),/合成乙/);
    assert.deepEqual(issues,[]);
    console.log("PASS standalone static batch HTML retains all original charts, table cells and attempt groups with no interactive controls");
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
