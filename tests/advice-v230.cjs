"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = vm.createContext({crypto: require("node:crypto").webcrypto, console, Intl});
ctx.window = ctx;
for (const name of ["calc","fvp","cpet-reference","definitions","tests","scoring","model","pairing","assessment","interventions","advice"])
  vm.runInContext(fs.readFileSync("src/ringside-" + name + ".js", "utf8"), ctx, {filename:name});
const {RingsideInterventions:I, RingsideModel:M, MBAdvice:A, MBAssessment:Assess} = ctx;
let checks = 0;
function test(title, fn) { fn(); console.log("PASS", title); checks++; }
const row = (r, id) => r.data.iso.find(x => x.id === id);
const fake = () => {
  const r = M.defaults();
  r.data.cmj = [{height:32.05,force:1850}]; r.data.imtp = [{peakForce:2400}];
  r.athlete.mass = 80; r.dsi.confirmed = true;
  Object.assign(row(r, "iso_knee_extension"), {left:240,right:172,target:200});
  return r;
};
test("draft extraction handles AI and local doses without deriving actions from measurements", () => {
  const s = "## 力量训练\n- **分腿蹲**：强度 RPE 6；组次 3 组 × 6 次；组间休息 90 秒；要点 保持躯干稳定；每周 2 次；进阶 稳定后增加次数；复测 伸膝力量。";
  const [c] = A.parseDraft(s);
  assert.equal(c.exercise,"分腿蹲"); assert.equal(c.frequency,"每周 2 次");
  assert.equal(c.load, "RPE 6"); assert.equal(c.dose,"3 组 × 6 次");
  assert.equal(c.rest,"90 秒"); assert.equal(c.execution,"保持躯干稳定");
  assert.equal(c.progression, "稳定后增加次数。"); assert.equal(c.retest,undefined);
  assert.doesNotMatch(JSON.stringify(c), /复测|伸膝力量/);
  const parsed = A.parseDraft(M.localText(fake()));
  assert.ok(parsed.some(c => c.side === "右侧" && c.load.includes("RPE") && c.dose.includes("每次10秒")));
  assert.equal(A.parseDraft("反向纵跳：跳跃高度 35 cm，等长拉 2000 N。").length,0);
});
test("side, numeric and unit checks use this athlete's representative result and display precision", () => {
  const r = fake();
  const stats = M.stats(r);
  assert.ok(Number.isFinite(stats.raw.dsi));
  assert.equal(A.audit("CMJ 跳跃高度为 32.1 cm，等长拉相对峰值力 30 N/kg。右侧伸膝力量较低。DSI 0.771。",r,stats).length,0);
  const warnings = A.audit("反向纵跳的跳跃高度 36 cm。IMTP 峰值力 1,999 N。左侧等长伸膝峰值力 172 N。左侧伸膝力量较弱。DSI 为 0.9。",r,stats);
  assert.equal(warnings.length,5, JSON.stringify(warnings));
  assert.ok(warnings.some(x => x.includes("实测右侧较低")));
  assert.ok(A.audit("IMTP 相对峰值力是 30 N。",r,stats).length);
  assert.equal(A.audit("上次 CMJ 跳跃高度为 31 cm，训练目标 CMJ 42 cm。iDSI 0.62。",r,stats).length,0);
  assert.equal(A.audit("IMTP 0–100 ms RFD 1234 N/s。",r,{...stats,imtpTimeResults:[{id:"imtp_rfd100",name:"0–100 ms RFD",timeMs:100,kind:"rfd",value:1111,unit:"N/s"}]}).length,1);
  const focus = Assess.analyze(r,stats).primary;
  assert.ok(focus);
  const other = Object.values(Assess.directions).find(x=>x!==focus.title);
  assert.ok(A.audit("首要训练方向为"+other,r,stats).some(x => x.includes("取舍")));
});
test("target checks respect disabled evaluation, the stored target, and comparison direction", () => {
  const r = fake();
  const height = r.definitions.find(d => d.id === "cmj_height");
  Object.assign(height,{referenceEnabled:true,target:50});
  const review = A.audit("CMJ 跳跃高度 32.05 cm，高于目标 30 cm。",r);
  assert.ok(review.some(x => x.includes("目标写为")));
  assert.ok(review.some(x => x.includes("比较方向")));
  assert.equal(A.audit("CMJ 跳跃高度 32.05 cm，低于目标值 50 cm。",r).length,0);
  height.referenceEnabled = false;
  assert.ok(A.audit("CMJ 跳跃高度 32.05 cm，低于目标值 50 cm。",r).some(x => x.includes("未匹配")));
});
test("missing side, both sides below target, and a ratio without independent evidence have distinct outcomes", () => {
  const r = fake(), knee = row(r, "iso_knee_extension");
  knee.right = ""; knee.left = 100;
  assert.ok(A.audit("左侧伸膝力量较弱。",r).some(x => x.includes("缺测")));
  assert.doesNotMatch(M.localText(r),/右侧较低|左侧较低|双侧均练/);
  knee.right = 101;
  const both = A.fromPlan(I.build(r)).find(c => c.goal.includes("膝"));
  assert.equal(both.side, "双侧");
  const balanced = M.defaults();
  Object.assign(row(balanced, "iso_shoulder_internalRotation"), {left:200, right:200});
  Object.assign(row(balanced, "iso_shoulder_externalRotation"), {left:100, right:100});
  Object.assign(balanced.balancePairs.find(p => p.id === "shoulder_IR_ER"), {
    referenceEnabled:true, ranges:[{min:0,max:.66,includeMax:false,status:"red",label:"关注"},{min:.66,max:null,status:"green",label:"平衡"}]
  });
  assert.match(M.localText(balanced), /分别核对同侧/);
  assert.equal(A.fromPlan(I.build(balanced)).length,0);
});
test("local suggestions preserve pain exclusions, time restrictions and the original narrative", () => {
  const r = fake();
  r.narrative.text = "教练手写内容";
  row(r,"iso_knee_extension").painRight = true;
  const before = JSON.stringify(r);
  assert.ok(!A.fromPlan(I.build(r)).some(c => c.goal.includes("膝")));
  assert.equal(JSON.stringify(r), before);
  row(r,"iso_knee_extension").painRight = false;
  r.athlete.injury = "左膝在深蹲时疼痛";
  assert.equal(A.fromPlan(I.build(r)).length,0);
  r.athlete.injury = "当前无疼痛，无已知训练限制";
  assert.ok(A.fromPlan(I.build(r)).length);
  r.trainingContext.weeklySessions = 0;
  assert.equal(A.fromPlan(I.build(r)).length,0);
});
test("card rendering is inert, survives record round trips and leaves the data fingerprint alone", () => {
  const r = fake(), before = M.fingerprint(r);
  r.views.adviceCards = A.normalize([null, "text", [], {exercise:'测试<img src=x onerror="alert(1)">', goal:"<script>1</script>",extra:1}, {}]);
  assert.equal(r.views.adviceCards.length,2); assert.equal(r.views.adviceCards[0].extra,undefined);
  assert.equal(M.fingerprint(r), before);
  const restored = M.normalizeRecord(JSON.parse(JSON.stringify(r)));
  assert.equal(A.html(restored.views.adviceCards),A.html(r.views.adviceCards));
  const html = A.html(restored.views.adviceCards);
  assert.doesNotMatch(html, /<img|<script/); assert.match(html,/&lt;img/);
  assert.equal((html.match(/data-pdf-atomic/g)||[]).length,1);
  assert.equal(A.html([{}]),"");
});
test("shared templates cover the main group directions and never suggest an unknown exercise", () => {
  for (const id of Object.keys(Assess.directions)) {
    const card = A.suggestion(id);
    assert.ok(card?.goal && card.exercise && card.dose && card.rest && card.execution && card.load, id);
  }
  assert.equal(A.suggestion("unrecognized"),null); assert.equal(A.suggestion("__proto__"),null);
});
test("explicit paired custom tests feed the correct side into cards and never borrow bilateral CMJ", () => {
  const r = M.defaults();
  r.athlete.mass = 80; r.data.cmj = [{height:40}];
  r.rules.pairedMetrics = {jumpLeft:"leftJ",jumpRight:"rightJ",eccentricLeft:"leftE",eccentricRight:"rightE"};
  for (const [testId, unit, l, v, a, b] of [["single","cm","leftJ","rightJ",12,20],["ecc","N","leftE","rightE",500,300]]) {
    r.customTests.push({id:testId,name:testId,category:"performance"});
    r.enabled[testId] = true;
    for (const [id,value] of [[l,a],[v,b]]) {
      r.definitions.push({id,testId,name:id,category:"performance",unit,referenceEnabled:false,entryScope:"record",direction:"higher",ranges:[]});
      r.customValues[id] = {value,notes:""};
    }
  }
  const cards = A.fromPlan(I.build(r));
  assert.equal(cards.find(x=>x.goal==="单腿起跳爆发力")?.side,"左侧");
  assert.equal(cards.find(x=>x.goal==="腘绳肌离心力量")?.side,"右侧");
  assert.equal(A.audit("左侧单腿反向纵跳的跳跃高度 12 cm。右侧腘绳肌离心峰值力 300 N。",r).length,0);
  assert.equal(A.audit("左侧单腿反向纵跳的跳跃高度 20 cm。右侧腘绳肌离心峰值力 500 N。",r).length,2);
});
test("legacy plans stay intact in storage without exposing the retired field or changing the dose", () => {
  const old = {exercise:"提踵", dose:"3 组 × 8 次", retest:"四周后复测踝周力量。"};
  const [saved] = A.normalize([old]);
  assert.equal(saved.retest, old.retest);
  assert.doesNotMatch(A.html([saved]),/复测|踝周力量/);
  assert.match(A.html([saved]), /3 组 × 8 次/);
  assert.doesNotMatch(JSON.stringify(A.fromPlan({items:[{actions:[old]}]})),/复测|retest/);
  assert.doesNotMatch(JSON.stringify(I.build(fake())),/复测|retest/);
  assert.equal(A.normalize([{}])[0].retest,undefined);
});
test("new AI suggestions and card extraction omit future test schedules and keep actual results", () => {
  const paragraph = "本次复测的跳跃高度为 38 cm。重复测量有波动，先核对数据。若出现疼痛，暂停练习并请队医评估。";
  assert.equal(I.validateAI(paragraph),paragraph);
  const draft = "提踵：强度 自重；组次 3 组 × 8 次；4 周后复测踝周力量；要点 缓慢下放。\n" +
    "## 复测安排\n第 4 周检查踝关节。\n## 训练调整\n动作稳定后增加 1 次。";
  const clean = I.validateAI(draft);
  assert.doesNotMatch(clean,/复测|检查踝关节/);
  assert.match(clean,/缓慢下放/); assert.match(clean,/增加 1 次/);
  const [parsed] = A.parseDraft(draft);
  assert.equal(parsed.dose,"3 组 × 8 次");assert.equal(parsed.execution,"缓慢下放。");
  assert.equal(I.validateAI("每周练习两次，四周后按相同流程复测，比较跳跃高度。"),"每周练习两次。");
  assert.equal(I.validateAI("| 动作 | 复测时间 | 组次 |\n|---|---|---|\n| 深蹲 | 第4周 | 3组 |"),"| 动作 | 组次 |\n|---|---|\n| 深蹲 | 3组 |");
  assert.equal(I.validateAI("每次 3 组。\n## 复测计划\n4 周后复测。\n若出现疼痛，请暂停训练。"),"每次 3 组。\n若出现疼痛，请暂停训练。");
  assert.equal(I.validateAI("四周后复测，观察疼痛变化，疼痛加重时停止训练。"),"观察疼痛变化，疼痛加重时停止训练。");
  assert.match(I.systemPrompt,/训练建议均不安排复测/);
});
test("generated jump terminology stays precise without renaming an athletics discipline", () => {
  const prose = I.validateAI("跳高运动员的 CMJ 跳高为 40 cm。");
  assert.equal(prose,"跳高运动员的 CMJ 跳跃高度为 40 cm。");
  assert.equal(I.validateAI("反向纵跳的跳跃高度为 37 cm。"),"反向纵跳的跳跃高度为 37 cm。");
  assert.equal(I.validateAI("反向纵跳高度为 37 cm。"),"反向纵跳的跳跃高度为 37 cm。");
});
console.log(checks, "advice module checks passed");
