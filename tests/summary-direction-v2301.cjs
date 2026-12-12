"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const assert = require("node:assert/strict");
const c = vm.createContext({ console, Intl, crypto: require("node:crypto").webcrypto });
c.window = c;
for (const name of ["calc", "fvp", "sprint-fvp", "sources", "cpet-reference", "iso-reference", "definitions",
  "tests", "scoring", "model", "evaluation", "pairing", "assessment", "interventions", "viz", "report"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/ringside-" + name + ".js"), "utf8"), c, {filename:name});
}
const M = c.RingsideModel, R = c.RingsideReport, E = c.RingsideEvaluation;
let passed = 0;
function test(title, run) { run(); console.log("PASS " + title); passed++; }
function record(...enabled) {
  const rec = M.defaults();
  for (const key of Object.keys(rec.enabled)) rec.enabled[key] = enabled.includes(key);
  rec.athlete.mass = 75;
  return rec;
}
function jump(height, peakForce, rfd100) {
  const rec = record("cmj", "imtp");
  rec.data.cmj = [{id:"jump", height, force:peakForce*.75}];
  rec.data.imtp = [{id:"pull", peakForce, rfd100}];
  rec.dsi.confirmed = true;
  for (const [id,target] of [["cmj_height",40],["imtp_relative_force",30],["imtp_rfd100",3500]])
    Object.assign(rec.definitions.find(item=>item.id===id), {target, ranges:[], referenceEnabled:true, direction:"higher"});
  return rec;
}
function summary(rec) {
  const original = JSON.stringify(rec), report = R.build(rec);
  const before = JSON.stringify(report);
  const cards = R.summary(report).match(/<article\b.*?<\/article>/gs);
  assert.equal(cards.length,4);
  assert.deepEqual(Array.from(cards,card=>card.match(/<h3>(.*?)<\/h3>/)[1]), ["运动员信息","预警","关注","训练方向"]);
  assert.equal(JSON.stringify(rec),original);
  assert.equal(JSON.stringify(report),before);
  return cards[3].replace(/<[^>]*>/g," ").trim();
}
test("equal DSI does not override the actual strength and jump results",()=>{
  assert.match(summary(jump(25,1600,1800)),/提高下肢最大力量/);
  assert.match(summary(jump(25,2400,4000)),/提高双腿起跳爆发力.*保持下肢最大力量/);
  assert.match(summary(jump(42,2500,1800)),/提高快速发力能力/);
});
test("retained abilities are described as maintenance, not deficits",()=>{
  const text=summary(jump(42,2500,4200));
  assert.match(text,/维持现有水平/);
  assert.doesNotMatch(text,/提高|待加强/);
});
test("no usable data and disabled grading cannot prescribe a priority",()=>{
  assert.match(summary(record()),/待确定/);
  const rec = jump(25,1600,1800);
  assert.match(summary(E.resolve({...rec,evaluationProfileId:""},null)),/待确定/);
});
test("side, movement direction and both-side weakness match the priority used for training",()=>{
  for(const [id,left,right,target,expected] of [
    ["iso_knee_flexion",110,180,150,"左侧屈膝力量"],
    ["iso_knee_extension",320,215,280,"右侧伸膝力量"],
    ["iso_knee_flexion",205,205,260,"双侧屈膝力量"],
    ["iso_trunk_rotation",200,300,"","左向躯干旋转力量"]]) {
    const rec=record("iso");
    Object.assign(rec.data.iso.find(row=>row.id===id), {left,right,target});
    assert.ok(summary(rec).includes(expected));
    const {primary} = c.MBAssessment.analyze(rec,M.stats(rec));
    assert.equal(c.MBAssessment.directionTitle(primary),expected);
  }
});
test("the training card escapes both the training direction and its supporting text",()=>{
  const assessment = c.MBAssessment;
  const sample = jump(25,1600,1800), report = R.build(sample);
  try {
    const primary = {...assessment.analyze(sample, report.stats).primary, title:"<span>方向</span>", text:"<img src=x onerror=oops()>"};
    c.MBAssessment = {...assessment, analyze:()=>({primary,secondary:[],maintain:[],review:[]})};
    const html = R.summary(report);
    assert.match(html,/&lt;span&gt;方向&lt;\/span&gt;/);
    assert.match(html,/&lt;img src=x onerror=oops\(\)&gt;/);
    assert.doesNotMatch(html,/<img|<span>方向/);
  } finally { c.MBAssessment = assessment; }
});
test("current pain or training restrictions trigger review without a new prescription",()=>{
  const rec=record("iso");
  Object.assign(rec.data.iso.find(row=>row.id==="iso_knee_flexion"), {left:110,right:180,painLeft:true,target:210});
  assert.match(summary(rec),/先核对训练限制.*左侧屈膝力量测试出现疼痛/);
  const r=jump(25,1600,1800);
  r.athlete.injury="左膝疼痛"; assert.match(summary(r),/先核对训练限制/);
  r.athlete.injury="无"; assert.match(summary(r),/提高下肢最大力量/);
});
console.log(passed+" training direction checks passed");
