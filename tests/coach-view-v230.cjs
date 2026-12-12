"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { context } = require("./helpers/longitudinal-fixture.cjs");
const c = context();
for (const name of ["metric-semantics", "comparison", "horizontal", "team", "coach-view"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/ringside-" + name + ".js"), "utf8"), c);
}
const M = c.RingsideModel, C = c.RingsideComparison, View = c.MBCoachView;
const copy = data => JSON.parse(JSON.stringify(data));
const date = "2026-12-10";
const settings = { mode: "coach", scope: "team", columns: ["value", "asym", "standard", "mean", "rank", "distribution", "previous", "change"] };
const metric = (result, id) => result.snapshot.rows.find(row => row.id === id);
function trial(id, time, day = date, sex = "男", group = "first") {
  const input = M.defaults();
  input.demo = false;
  input.recordId = id + "-" + day;
  input.athleteId = id;
  Object.assign(input.athlete, { date: day, sex, name: "合成运动员" + id, birthDate: "2004-01-13", sportId: "s", subdivisionId: "striker" });
  Object.keys(input.enabled).forEach(key => input.enabled[key] = false);
  input.enabled.running = true;
  input.customTests.push({ id: "running", name: "短跑<测试>", primaryMetricId: "running_time", category: "performance", selectionDirection: "lower" });
  for (const [metricId, label, unit, direction] of [
    ["running_time", "完成用时", "s", "lower"], ["running_pct", "比例", "%", "none"], ["running_speed", "平均速度", "m/s", "higher"]
  ]) input.definitions.push({ id: metricId, testId: "running", name: label, unit, entryScope: "attempt", category: "performance",
    direction, directionStatus: "confirmed", resultMeaning: "numeric", measurementScale: "ratio", ranges: [], referenceEnabled: false });
  input.data.running = [{ id: "a", metrics: { running_time: time, running_pct: 50 - time, running_speed: 30 / time } },
    { id: "b", metrics: { running_time: time + .2, running_pct: 62, running_speed: 99 } }];
  const record = M.normalizeRecord(input);
  record._team = group;
  return record;
}
function library(records) {
  const owners = [...new Set(records.map(row => row.athleteId))];
  return { groups: [{ id: "first", name: "合成队" }, { id: "second", name: "另一队" }],
    classifications: { sports: [{ id: "s", name: "合成专项" }], subdivisions: [{ id: "striker", name: "合成位置" }] },
    athletes: owners.map(id => {
      const selected = records.filter(record => record.athleteId === id);
      return { id, groupId: selected[0]._team, profile: selected[0].athlete, records: selected };
    }) };
}
const host = records => ({ library: library(records), loadRecord: async id => records.find(item => item.recordId === id) });
const create = source => C.prepareRecord(source, { mode: "best" }).report;
function row(html, id) {
  const start = html.indexOf('<tr data-coach-metric="' + id + '">');
  assert.ok(start >= 0, "missing row " + id);
  return html.slice(start, html.indexOf("</tr>", start));
}
async function main() {
  const own = trial("one", 5), peer = trial("two", 4.5);
  const records = [own, peer, trial("three", 5.0001), trial("four", 6),
    trial("one", 6.1, "2026-11-20"), trial("two", 3, "2026-09-30"), trial("five", 1, date, "女"),
    trial("six", 4.1, date, "男", "second"), trial("seven", 2.1, "2026-12-11")];
  const report = create(own), before = JSON.stringify(records), summary = c.RingsideReport.summary(report);
  const professional = c.RingsideReport.render(report);
  assert.equal(View.render(report, { print: true }), professional);
  assert.equal(View.render(report).endsWith(professional), true);
  const saved = await View.buildSettings(report, settings, host(records));
  assert.deepEqual(copy(metric(saved, "running_time").values), [4.5, 5, 5.0001, 6]);
  assert.equal(metric(saved, "running_pct").previous, 43.9);
  assert.equal(saved.snapshot.previousDate, "2026-11-20");
  assert.ok(!JSON.stringify(saved).includes("合成运动员two"));
  assert.ok(!JSON.stringify(saved).includes("two-2026"));
  assert.equal(JSON.stringify(records), before);
  report.record.views.coach = saved;
  const html = View.render(report, { print: true });
  assert.equal(c.RingsideReport.summary(report), summary);
  assert.doesNotMatch(html, /mb-coach-tools|<测试>|左右不对称性|<script/);
  assert.match(html, /短跑&lt;测试&gt;/);
  assert.match(row(html, "running_time"), /mb-coach-rank">2\/4</);
  assert.match(row(html, "running_time"), /mb-coach-change">-1.10</);
  assert.match(row(html, "running_pct"), /mb-coach-change">\+1.1 个百分点/);
  assert.doesNotMatch(row(html, "running_pct"), /mb-coach-rank">\d/);
  assert.match(row(html, "running_speed"), /mb-coach-value">6.00</);
  assert.match(row(html, "running_time"), /mb-coach-spread/);
  const normalized = create(M.normalizeRecord({ ...own, views: { ...own.views, coach: copy(saved) } }));
  assert.match(View.render(normalized, { print: true }), /mb-coach-rank">2\/4/);
  report.record.mode = "mean";
  assert.match(View.render(report), /请在成绩表设置中重新计算/);
  assert.doesNotMatch(View.render(report), /mb-coach-rank">2\/4/);
  report.record.mode = "best";
  console.log("PASS coach columns, prior result, ranking, ties, isolation, stale state, unchanged summary and professional output");

  const reference = host(records);
  reference.loadSources = async ({ window, recordIds }) => {
    assert.equal(window.to, date);
    assert.deepEqual(copy(recordIds), ["one-2026-11-20"]);
    return { library: reference.library, records };
  };
  const external = await View.buildSettings(report, { ...settings, teamId: "second" }, reference);
  assert.deepEqual(copy(metric(external, "running_time").values), [4.1]);
  assert.equal(metric(external, "running_time").member, false);
  report.record.views.coach = external;
  assert.doesNotMatch(View.render(report), /mb-coach-rank"/);
  const periodMean = await View.buildSettings(report, { ...settings, sampling: "period-mean" }, reference);
  assert.deepEqual(copy(metric(periodMean, "running_time").values), [3.75, 5, 5.0001, 6]);
  const batch = await View.buildSettings(report, { ...settings, scope: "batch" }, host([own, peer]));
  assert.deepEqual(copy(metric(batch, "running_time").values), [4.5, 5]);
  const team = c.RingsideTeam.build([own, peer], { participants: [own, peer].map(({ recordId, athleteId }) => ({ recordId, athleteId })),
    athletes: reference.library.athletes, mode: "best", profile: null });
  const frozen = View.forTeam(report, team);
  assert.deepEqual(copy(metric(frozen, "running_time").values), [4.5, 5]);
  assert.equal(metric(frozen, "running_time").teamRank, 2);
  assert.throws(() => View.forTeam(report, { ...team, mode: "mean" }), /不一致/);
  assert.doesNotMatch(JSON.stringify(frozen), /合成运动员|two-2026/);
  console.log("PASS stable source read, population membership, person weighting, anonymous batch snapshot");

  const another = trial("one", 4.9, "2026-11-20");
  another.recordId += "-duplicate";
  await assert.rejects(View.buildSettings(report, settings, host([...records, another])), /多条记录/);
  await assert.rejects(View.buildSettings(report, settings, { ...host(records), isCurrent: () => false }), /取消/);
  await assert.rejects(View.buildSettings(report, { ...settings, from: "2027-01-01" }, host(records)), /日期/);
  const selected = await View.buildSettings(report, { ...settings, previousId: another.recordId }, host([...records, another]));
  assert.equal(metric(selected, "running_time").previous, 4.9);
  console.log("PASS date filters, ambiguous prior selection, cancellation");

  const iso = trial("iso", 6);
  iso.enabled.iso = true;
  const knee = iso.data.iso.find(item => item.id === "iso_knee_extension");
  Object.assign(knee, { left: 400, right: null });
  const render = () => {
    const record = create(iso);
    record.record.views.coach = { mode: "coach" };
    return View.render(record);
  };
  const oneSide = render();
  assert.match(row(oneSide, "iso:iso_knee_extension:L"), /左侧.*400.0/);
  assert.match(row(oneSide, "iso:iso_knee_extension:R"), /右侧.*mb-coach-value">—/);
  assert.doesNotMatch(oneSide, /左右不对称性|侧较低/);
  knee.right = 500;
  const bothSides = render();
  assert.match(row(bothSides, "iso:iso_knee_extension:L"), /20.0% 左侧较低/);
  assert.match(row(bothSides, "iso:iso_knee_extension:R"), /右侧.*500.0/);
  console.log("PASS missing side, paired side and direction");

  const transfer = [1, 2].map(index => {
    const source = M.sampleRecord();
    source.demo = false;
    source.athleteId = "sample-athlete-" + index;
    source.recordId = "sample-record-" + index;
    source.athlete.date = date;
    source.athlete.name = "合成迁移测试" + index;
    return source;
  });
  const frozenTeam = c.RingsideTeam.build(transfer, { participants: transfer.map(({recordId, athleteId}) =>
      ({recordId, athleteId})), athletes: library(transfer).athletes, mode: "best", profile: null });
  transfer[0].views.coach = View.forTeam(create(transfer[0]), frozenTeam);
  const payload = c.RingsideEvaluation.migrate(M.recordEnvelope(transfer[0]));
  const imported = M.normalizeRecord(payload.athletes[0].records[0]);
  imported.recordId += "-remap";
  imported.athleteId += "-remap";
  const moved = c.RingsideReport.build(c.RingsideEvaluation.resolve(imported,
    payload.evaluationProfiles.find(profile => profile.id === imported.evaluationProfileId)));
  const output = View.render(moved);
  assert.match(output, /mb-coach-rank">1\/2/);
  assert.doesNotMatch(output, /单项 · 单项|本次记录已变更/);
  moved.record.athlete.name = "另一名运动员";
  assert.doesNotMatch(View.render(moved), /mb-coach-rank">1\/2/);
  console.log("PASS exported record import, ID reassignment, changed athlete invalidation");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
