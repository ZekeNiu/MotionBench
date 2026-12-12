"use strict";
// Exercise the production team builder and store with fabricated records only.
const assert = require("node:assert/strict"), {readFileSync}=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const c = require("./helpers/longitudinal-fixture.cjs").context();
for(const name of ["metric-semantics","classifications","comparison","assessment","advice","team-training","team","team-view","team-store"]) vm.runInContext(readFileSync(path.join(__dirname, "../src/ringside-"+name+".js"),"utf8"), c);
const {RingsideModel:M, RingsideTeam:T, MBTeamTraining:A}=c;
const records=[10,35,45,45].map((height,index)=>{
 const r=M.defaults();r.demo=false;r.athleteId="test-"+index;r.recordId="r-"+index;r.athlete.name="P"+index;r.athlete.date="2026-11-01";r.athlete.sex="男";r.athlete.mass=75;r.mode="best";
 Object.keys(r.enabled).forEach(k=>r.enabled[k]=["cmj","iso"].includes(k));
 r.data.cmj=[{id:"test",height}];
 const knee=r.data.iso.find(row=>row.id==="iso_knee_extension");knee.left=index===1?50:420;knee.right=430;if(index===3)knee.painLeft=true;
 return M.normalizeRecord(r);
});
const profile=c.RingsideEvaluation.create(records[0],"Test");

const classifications={version:1,sports:[{id:"soccer",name:"足球",subdivisionLabel:"位置"}],
 subdivisions:[{id:"a",sportId:"soccer",name:"前锋"},{id:"b",sportId:"soccer",name:"中场"}]};
const participants=records.map(r=>({athleteId:r.athleteId,recordId:r.recordId})).concat({athleteId:"test-empty",recordId:""});
const athletes=participants.map((p,i)=>({id:p.athleteId,profile:{name:i<2?"同名":"合成队员 "+i,sportId:"soccer",subdivisionId:i<2?"a":"b"}}));
Object.assign(profile.standards.find(item=>item.metricId==="cmj_height"),{enabled:true,targetEnabled:true,target:40,rangesEnabled:false,ranges:[]});
const model=T.build(records,{participants,profile,athletes,classifications});


const copy = value => JSON.parse(JSON.stringify(value));
const original = JSON.stringify(model);
const plan = A.plan(model), jump = plan.options.find(item => item.row.metricId === "cmj_height");
const left = plan.options.find(item => item.row.metricId.endsWith(":L"));
const checks = [
  {key:jump.key, op:"lt", basis:"target"},
  {key:left.key, op:"lt", basis:"median"}
];
const query = { match: "all", conditions: checks };
const members = data => data.matched.map(match => match.person.index).join(",");
const filtered = A.filter(plan.people, plan.options, query);
assert.equal(filtered.valid,4);
assert.equal(members(filtered),"1");
assert.equal(members(A.filter(plan.people,plan.options,{...query, match:"any"})),"0,1");
assert.equal(filtered.missing[0].id,"test-empty");
assert.equal(filtered.matched[0].results[0].limit,40);
assert.equal(filtered.matched[0].results[1].limit,420);
assert.equal(plan.people[0].main,"jump");
assert.ok(plan.groups.find(group=>group.id==="jump").text.includes("组间休息"));
assert.equal(plan.people[1].main,"iso_knee_extension");
assert.equal(plan.people[1].supplement.join(","),"jump");
assert.equal(plan.people[3].allowed,false);
assert.notEqual(plan.people[0].name,plan.people[1].name);
assert.equal(plan.groups.reduce((n,g)=>n+g.members.length,0)+plan.pending.length,5);
assert.equal(plan.strata.groups[0].median,22.5);
assert.equal(plan.strata.groups[1].n,2);
assert.equal(plan.strata.groups[1].total,3);
assert.equal(plan.strata.groups[1].label,"足球 · 中场");
console.log("PASS team model, side, one primary per member, pain, missing, duplicate names and position medians");
const changed = copy(model), metric = changed.projects.find(project=>project.id==="cmj").metrics.find(row=>row.metricId==="cmj_height");
metric.cells[1].resolvedStandard.applicable = false;
metric.cells[2].resolvedStandard.targetEnabled = false;
metric.cells[3].resolvedStandard.enabled = false;
const subset = A.plan(changed, {training: {query}});
assert.equal(subset.result.valid,1);
assert.equal(subset.result.matched.length,0);
metric.contextKey += " changed";
assert.equal(A.plan(changed, {training:{query}}).result,null);
assert.equal(A.plan(changed, {training:{position:{key:jump.key}}}).strata,null);
assert.equal(A.filter(plan.people,plan.options,{conditions:[{key:jump.key,op:"lt",basis:"value",value:null}]}),null);
const zero = copy(model);
zero.projects.find(project=>project.id==="cmj").metrics.find(row=>row.metricId==="cmj_height").cells[0].value = 0;
const zeroFilter = A.plan(zero, {training:{query:{conditions:[{key:jump.key,op:"eq",basis:"value",value:0}]}}});
assert.equal(members(zeroFilter.result),"0");
console.log("PASS common denominator, individual target applicability, exact zero, changed protocols and invalid filters");
const training = {
  query, custom:[{id:"custom_1",title:'<b>自定义</b>'}], position:{key:jump.key,field:"subdivision",include:true},
  overrides:[{athleteId:"test-0",basis:model.fingerprint,main:"custom_1",supplement:["custom_1","jump","jump"]}],
  advice:[{id:"custom_1",text:"<script>不要执行</script>"}]
};
const saved = c.RingsideTeamStore.normalize({id:"synthetic",configuration:model.configuration,snapshot:model,views:{training}});
const modified = A.plan(saved.snapshot, saved.views);
assert.equal(modified.people[0].main,"custom_1");
assert.equal(modified.people[0].supplement.join(","),"jump");
const stale = A.plan({...model,fingerprint:"new"},saved.views);
assert.equal(stale.people[0].main,"jump");
assert.ok(stale.people[0].stale);
const output = c.RingsideTeamView.render(model,{views:saved.views,print:true});
assert.ok(!output.details.includes('id="team-training"'));
const html = output.training;
assert.ok(html.includes('id="team-training"'));
assert.ok(html.includes("专项与位置比较") && html.includes("交叉筛选") && html.includes("&lt;script&gt;"));
assert.ok(!html.includes("<script>") && !html.includes("data-training-action"));
assert.equal(A.render({...model, training:null}),"");
assert.equal(A.render({...model, analysisMode:"horizontal"}),"");
const ai = T.facts(model, saved.views);
assert.ok(!JSON.stringify(ai.views.training).includes("不要执行"));
assert.equal(ai.views.training.filter.n,4);
assert.ok(T.localText(model,saved.views).includes("1/4"));
assert.equal(A.remap(training,{"test-0":"remapped"}).overrides[0].athleteId,"remapped");
assert.equal(training.overrides[0].athleteId,"test-0");
assert.equal(JSON.stringify(model),original);
console.log("PASS advice escaping, saved snapshots, explicit overrides, stale review, remapping, generic AI facts, print and immutability");

async function browser() {
  const {chromium} = require("./helpers/playwright.cjs");
  const channel = process.argv.includes("--edge") ? "msedge" : "chrome";
  const browser = await chromium.launch({channel,headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:960}});
    const errors = [];
    page.on("pageerror",error=>errors.push(error.message));
    await page.setContent('<main id="reportView" class="wrap report-view" data-team="true" data-report-appearance="ink-teal-history-v1"><div id="detailContent"></div></main>');
    for(const file of ["ringside.css","ringside-report-refinement.css","ringside-team.css","team-training.css"])
      await page.addStyleTag({path:path.join(__dirname,"../src",file)});
    page.setDefaultTimeout(5000);
    for(const name of ["calc","longitudinal","comparison","team","team-training"]) {
      await page.addScriptTag({path:path.join(__dirname,"../src/ringside-"+name+".js")});
    }
    await page.evaluate(source=>{
      const container = document.querySelector("#detailContent");
      window.source = source;
      window.views = {};
      window.mount = () => {
        container.innerHTML = MBTeamTraining.render(source,window.views);
        MBTeamTraining.bind(container,source,window.views,delta=>{
          window.views={...window.views,...delta};
          window.mount();
          return true;
        });
      };
      window.mount();
    }, model);
    const click = action => page.locator('[data-training-action="'+action+'"]').first().click();
    await page.locator('[data-training-panel="filter"]>summary').click();
    await page.locator('[data-filter="key"]').selectOption(jump.key);
    await page.locator('[data-filter="basis"]').selectOption("target");
    await click("add");
    await page.locator('[data-filter="key"]').nth(1).selectOption(left.key);
    assert.match(await page.locator("[data-filter-results]").innerText(),/1\/4/);
    await page.locator("[data-match]").selectOption("any");
    assert.match(await page.locator("[data-filter-results]").innerText(),/2\/4/);
    await page.locator("[data-match]").selectOption("all");
    await page.locator("[data-group-name]").fill("分侧练习");
    await page.locator("[data-group-role]").selectOption("main");
    await click("group-filter");
    await page.waitForSelector('[data-training-group^="custom_"]');
    const group=page.locator('[data-training-group^="custom_"]');
    assert.match(await group.innerText(),/分侧练习/);
    await group.locator(".mb-training-edit>summary").click();
    await group.locator("textarea").fill("先确认动作幅度，再调整负荷。");
    await group.locator('[data-training-action="advice"]').click();
    await page.evaluate(()=>window.mount());
    assert.match(await group.innerText(),/先确认动作/);
    await group.locator("[data-member]").first().click();
    assert.equal(await page.locator("[data-roster]").inputValue(),"1");
    await page.locator("[data-main]").selectOption("jump");
    await click("assign");
    assert.equal(await page.locator("[data-main]").inputValue(),"jump");
    await click("auto");
    assert.equal(await page.locator("[data-main]").inputValue(),"iso_knee_extension");
    await page.locator('[data-training-panel="position"]>summary').click();
    await page.locator('[data-position="include"]').check();
    await page.setViewportSize({width:375,height:800});
    const fits = await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1 &&
      [...document.querySelectorAll(".mb-training-panel")].every(node=>node.scrollWidth<=node.clientWidth+1));
    assert.ok(fits);
    const printed = await page.evaluate(()=>MBTeamTraining.render(window.source,window.views,true));
    assert.ok(printed.includes("专项与位置比较") && printed.includes("1/4") && !printed.includes("<button"));
    assert.deepEqual(errors,[]);
    console.log("PASS "+channel+" filter editor, manual grouping, action editing, re-render, reset, print, narrow viewport");
  } finally { await browser.close(); }
}
if(process.argv.includes("--browser"))browser().catch(error=>{console.error(error);process.exitCode=1;});
