"use strict";
const assert = require("node:assert/strict");
const {inflateRawSync, crc32} = require("node:zlib");
const {session, filename, archive, coachHTML} = require("../src/ringside-batch.js");
const {safeFilename, exportFilters} = require("../desktop/security.cjs");

function fixture() {
  return {
    id:"team-1", configuration:{analysisMode:"single", mode:"best"},
    snapshot:{fingerprint:"initial", participants:[
      {athleteId:"a",recordId:"r1",name:"同名",date:"2026-12-12",record:{narrative:{text:"原手写解读"},score:10}},
      {athleteId:"b",recordId:"r2",name:"同名",date:"2026-12-12",record:{score:20}},
      {athleteId:"c",recordId:null,name:"缺项",missing:true}
    ]},
    views:{charts:{cmj:"bar"}}, narrative:{text:"团队原文"}
  };
}
function readZip(input) {
  const end = input.length-22;
  assert.equal(input.readUInt32LE(end),0x06054b50);
  const count = input.readUInt16LE(end+10);
  let offset = input.readUInt32LE(end+16);
  const result = new Map();
  for (let i=0; i<count; i++) {
    assert.equal(input.readUInt32LE(offset),0x02014b50);
    const local = input.readUInt32LE(offset+42);
    assert.equal(input.readUInt32LE(local),0x04034b50);
    assert.equal(input.readUInt16LE(local+6),0x800);
    const n = input.readUInt16LE(offset+28);
    const name = input.subarray(offset+46,offset+46+n).toString("utf8");
    assert.equal(name,input.subarray(local+30,local+30+n).toString("utf8"));
    const start = local+30+n;
    const body = input.subarray(start,start+input.readUInt32LE(offset+20));
    const content = input.readUInt16LE(offset+10) === 8 ? inflateRawSync(body) : body;
    assert.equal(crc32(content),input.readUInt32LE(offset+16));
    assert.equal(content.length,input.readUInt32LE(offset+24));
    result.set(name,content.toString("utf8"));
    offset += 46+n;
  }
  assert.equal(offset,end);
  return result;
}
async function main() {
  const document = fixture(), source = JSON.stringify(document.snapshot);
  const host = {document, save: async batch=>{document.views.batch = batch;}};
  const s = await session(host);
  const [team, first, second, missing] = s.rows;
  assert.deepEqual(s.rows.map(s.status),["review","review","empty","missing"]);
  assert.equal(s.material(team).index,-1);
  assert.equal(s.material(first).person.recordId,"r1");
  assert.equal(s.material(first).text,null);
  assert.notEqual(first.key,second.key);
  assert.throws(()=>s.material(missing),/缺少/);
  await assert.rejects(s.approve(missing),/缺测/);
  await s.draft(first,{text:"草稿",warnings:["核对方向"]},"ai");
  assert.equal(s.material(first).text,"草稿");
  assert.equal(s.status(first),"review");
  await s.discard(first);
  assert.equal(s.material(first).text,null);
  await s.draft(first,"定稿","manual");
  await s.approve(first);
  await s.approve(team);
  await s.draft(second,"保留的草稿","ai");
  assert.equal(JSON.stringify(document.snapshot),source);
  assert.equal(document.narrative.text,"团队原文");
  document.views.reportScroll = 1400;
  document.views.detailOpen = {"team-cmj":true};
  const reopened = await session(host);
  assert.deepEqual(reopened.rows.map(reopened.status),["approved","approved","review","missing"]);
  assert.equal(reopened.material(reopened.rows[1]).text,"定稿");
  assert.equal(reopened.material(reopened.rows[1]).doc.views.batch,undefined);
  await reopened.draft(reopened.rows[1],"改动","manual");
  assert.equal(reopened.status(reopened.rows[1]),"review");
  await reopened.discard(reopened.rows[1]);
  assert.equal(reopened.status(reopened.rows[1]),"approved");
  document.views.charts.cmj="dots";
  const teamChange = await session(host);
  assert.deepEqual(teamChange.rows.map(teamChange.status),["changed","approved","review","missing"]);
  document.snapshot.participants[0].record.score=15;
  const refreshed = await session(host);
  assert.deepEqual(refreshed.rows.map(refreshed.status),["changed","changed","changed","missing"]);
  await refreshed.approve(refreshed.rows[1]);
  await refreshed.unapprove(refreshed.rows[1]);
  assert.equal(refreshed.status(refreshed.rows[1]),"review");
  await refreshed.reset(refreshed.rows[1]);
  assert.equal(refreshed.material(refreshed.rows[1]).text,null);
  document.snapshot.participants[1].recordId="r3";
  const reassigned = await session(host);
  assert.equal(reassigned.material(reassigned.rows[2]).text,null,"a replacement test cannot inherit a draft");
  const broken = await session({document,save:async()=>false});
  await assert.rejects(broken.approve(broken.rows[0]),/未保存/);
  assert.notEqual(broken.status(broken.rows[0]),"approved");
  await assert.rejects(session({document:{...document,configuration:{analysisMode:"horizontal"}}}),/单次/);
  assert.notEqual(filename(first,"pdf"),filename(second,"pdf"));
  assert.doesNotMatch(filename({...first,name:"../a:b\\c",person:{date:"../d"}},"pdf"),/[\\/:]/);
  const entries = [{name:filename(first,"pdf"),body:new Blob(["%PDF-1.4"] )},
    {name:filename(second,"html"),body:"<!doctype html>跳跃高度".repeat(100)}];
  const zip = await archive(entries);
  assert.equal(zip.type,"application/zip");
  const unpacked = readZip(Buffer.from(await zip.arrayBuffer()));
  assert.equal(unpacked.size,2);
  assert.equal(unpacked.get(entries[0].name),"%PDF-1.4");
  assert.equal(unpacked.get(entries[1].name),entries[1].body);
  await assert.rejects(archive([]));
  assert.deepEqual(exportFilters(safeFilename("测".repeat(220)+".zip")),[{name:"报告压缩包",extensions:["zip"]}]);
  const combined = coachHTML([{label:"</script><script>alert(1)</script>",body:"<style>body{color:red}</style><p>甲</p>"},
    {label:"合成测试",body:"<style>body{color:red}</style><p>乙</p>"}]);
  assert.equal(combined.match(/<script/g).length,2);
  const data = JSON.parse(combined.match(/id="report-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.fragments.length,1);
  assert.equal(data.reports.length,2);
  console.log("PASS batch review, source changes, ZIP integrity, native file filter and merged HTML");
}
main().catch(error=>{console.error(error);process.exitCode=1;});
