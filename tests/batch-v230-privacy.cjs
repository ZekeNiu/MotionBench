"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const {context, createFixture} = require("./helpers/longitudinal-fixture.cjs");
const c = context();
for (const name of ["metric-semantics", "comparison", "team", "team-training", "team-privacy"])
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../src/ringside-"+name+".js"),"utf8"),c);
const {prepare} = c.MBTeamPrivacy;
const plain = value=>JSON.parse(JSON.stringify(value));

const f = createFixture(c,2);
const people = ["合成陈甲","合成陈甲乙","合成陈甲"].map((name,i)=>{
  const id="roster-hidden-"+i;
  const r=f.records[i];
  if (r) {
    r.athleteId=id;r.recordId="record-hidden-"+i;
    r.athlete.name=name;r.athlete.birthDate="2000-01-01";
    r.athlete.injuryHistory="不应外发的原始病史";
    for(const key of Object.keys(r.enabled))r.enabled[key]=["cmj","sj","imtp","iso"].includes(key);
  }
  return {id,profile:{name,birthDate:"2000-01-01",phone:"保密联系方式",sex:"男",sport:"足球",sportLevel:"专业队",injuryHistory:"不应外发的原始病史"}};
});
const team=c.RingsideTeam.build(f.records,{
  participants:people.map(({id},i)=>({athleteId:id,recordId:f.records[i]?.recordId||""})),
  athletes:people,window:{kind:"all"},mode:"best",profile:f.profile,catalog:f.catalog,
  title:"包含合成陈甲姓名的标题"
});
const original=c.RingsideTeam.facts(team,{
  batch:{entries:[{text:"批次私有内容"}]},overviewAthleteIds:[people[0].id],
  reportTitle:"队名与手机号码",detailOpen:{},reportScroll:340
});
const example=original.projects[0].metrics[0];
example.cells[0].notes="合成陈甲乙 0–250 ms 内 5,084 N/s，重复 3 组，每组 6 次。";
const before=JSON.stringify(original);
const {data,restore}=prepare(original);
assert.equal(JSON.stringify(original),before,"source must not be changed");
const payload=JSON.stringify(data);
assert.doesNotMatch(payload,/合成陈甲|roster-hidden|record-hidden|2000-01-01|birthDate|injuryHistory|保密联系方式|不应外发|批次私有内容|队名与手机号码/);
assert.equal(data.people.length,3);
assert.equal(data.people[0].name,"【队员01】");
assert.equal(data.people[0].athlete.sex,"男");
assert.equal(data.people[1].athleteId,"【队员02】");
assert.equal(data.people[2].missing,true);
assert.equal(data.people[2].memberNumber,3);
assert.equal(data.configuration.participants[0].athleteId,"【队员01】");
assert.equal(data.views.overviewAthleteIds[0],"【队员01】");
assert.equal(data.projects[0].metrics[0].cells[0].notes,"【队员02】 0–250 ms 内 5,084 N/s，重复 3 组，每组 6 次。");
assert.deepEqual(plain(data.views.training),plain(original.views.training));
for(const [i,project] of original.projects.entries())for(const [j,row] of project.metrics.entries()){
  const actual=data.projects[i].metrics[j];
  assert.equal(actual.name,row.name);
  assert.equal(actual.unit,row.unit);
  assert.deepEqual(plain(actual.cells.map(cell=>cell?.value)),plain(row.cells.map(cell=>cell?.value)));
  assert.deepEqual(plain(actual.ranking.map(cell=>[cell.value,cell.rank])),plain(row.ranking.map(cell=>[cell.value,cell.rank])));
  for(const cell of actual.ranking)assert.equal(cell.name,cell.athleteId);
}
assert.equal(restore("【队员01】与【队员03】不同。【队员02】的跳跃高度为 31.2 cm。"),
  "合成陈甲（名单第 1 位）与合成陈甲（名单第 3 位）不同。合成陈甲乙的跳跃高度为 31.2 cm。");
assert.equal(restore("【队员98】与第 1 名 42 N"),"【队员98】与第 1 名 42 N");
const sentence="第 1 次 CMJ，40.1 cm，左右差 12%，3.1 N/kg，0–100 ms，编号 101。";
const collision=prepare({type:"team-report",people:["1","N","kg","CMJ","101","Anne"].map((name,i)=>({athleteId:String(i+1),name})),
  detail:{name:"CMJ",unit:"N/kg",notes:sentence+" Anne",value:101},views:{training:{groups:[{primary:[1,2]}]}}});
assert.equal(collision.data.detail.notes,sentence+" 【队员06】");
assert.equal(collision.data.detail.unit,"N/kg");
assert.equal(collision.data.detail.name,"CMJ");
assert.equal(collision.data.detail.value,101);
assert.equal(collision.restore("【队员01】 101"),"1 101");
assert.match(restore("【队员01】"),/合成陈甲/,"independent requests cannot overwrite another roster");
for(const type of ["personal","team-horizontal","team-longitudinal"]){
  const facts={type,people:[{name:"原文"}]};
  const untouched=prepare(facts);
  assert.equal(untouched.data,facts);
  assert.equal(untouched.restore("【队员01】"),"【队员01】");
}
assert.throws(()=>prepare({type:"team-report",people:[{id:"p"},{id:"p"}]}),/编号/);
console.log("PASS team AI roster privacy, duplicate names, numeric IDs, note text, real model, request isolation");
