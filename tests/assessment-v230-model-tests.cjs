"use strict";
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const assert = require("node:assert/strict");
const c = vm.createContext({ console, Intl, crypto: require("node:crypto").webcrypto });
c.window = c;
for (const name of ["calc", "fvp", "sprint-fvp", "sources", "cpet-reference", "iso-reference",
  "definitions", "tests", "scoring", "model", "evaluation", "pairing", "assessment", "interventions"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/ringside-" + name + ".js"), "utf8"), c, { filename: name });
}
const M = c.RingsideModel, E = c.RingsideEvaluation, A = c.MBAssessment;
let passed = 0;
function test(name, run) { run(); console.log("PASS " + name); passed++; }
function fixture(...tests) {
  const r = M.defaults();
  for (const id of Object.keys(r.enabled)) r.enabled[id] = tests.includes(id);
  r.athlete.mass = 75;
  return r;
}
function target(r, id, value, direction = "higher") {
  const def = r.definitions.find(d => d.id === id);
  Object.assign(def, { target: value, ranges: [], referenceEnabled: true, direction });
}
function analyze(r) { return A.analyze(r, M.stats(r)); }
const find = (a, id) => [a.primary, ...a.secondary, ...a.maintain, ...a.observations].find(item => item?.id === id);
const iso = (r, id, values) => Object.assign(r.data.iso.find(x => x.id === id), values);
function jumpCase(dynamic, peak, height, rfd) {
  const r = fixture("cmj", "imtp");
  r.data.cmj = [{ id: "cmj-1", height, force: dynamic }];
  r.data.imtp = [{ id: "imtp-1", peakForce: peak, rfd100: rfd }];
  r.dsi.confirmed = true;
  target(r, "cmj_height", 40);
  target(r, "imtp_relative_force", 30);
  target(r, "imtp_rfd100", 3500);
  return r;
}
test("DSI inclusivity, custom boundaries, unrounded decisions and rejected invalid settings", () => {
  for (const [value, inclusiveBand] of [[.6, "low"], [.8, "high"]]) {
    assert.equal(A.dsi(value).band, "middle");
    assert.equal(A.dsi(value, { low: .6, high: .8, inclusive: true }).band, inclusiveBand);
  }
  assert.equal(A.dsi(.66, { low: .7, high: .9 }).band, "low");
  assert.equal(A.dsi(.80003).display, "0.80003");
  assert.equal(A.dsi(.5998).display, "0.5998");
  assert.equal(A.dsi(null).band, null);
  assert.equal(A.dsi(.7, { low: .8, high: .6 }).valid, false);
  assert.equal(A.dsi(.7, { low: .8, high: .6 }).band, "middle");
  assert.equal(A.dsi(.7, { low: "0.60", high: .8 }).valid, false);
  assert.equal(require("../src/ringside-assessment.js").dsi(.81).band, "high");
});
test("same DSI, different maximum and rapid force evidence yield different priorities", () => {
  const a = analyze(jumpCase(1200, 1600, 25, 1800)), b = analyze(jumpCase(1800, 2400, 25, 4000));
  assert.equal(find(a, "fdsi").evidence[0].value, .75);
  assert.equal(find(b, "fdsi").evidence[0].value, .75);
  assert.equal(a.primary.id, "maxStrength");
  assert.equal(b.primary.id, "jump");
  assert.ok(b.maintain.some(item => item.id === "maxStrength"));
  assert.ok(b.primary.evidence.some(m => m.id === "imtp_relative_force"));
  assert.ok(a.primary.evidence.some(m => m.id === "imtp_rfd100"));
});
test("rapid force can be a priority when both peak force and jump performance are retained", () => {
  const r = jumpCase(1800, 2500, 42, 1800), a = analyze(r);
  assert.equal(a.primary.id, "rapidForce");
  assert.equal(a.primary.evidence[0].id, "imtp_rfd100");
  assert.ok(a.maintain.some(item => item.id === "jump"));
  const s = M.stats(r);
  s.qualityIssues.push({ testId: "imtp", message: "synthetic check" });
  const conflict = A.analyze(r, s);
  assert.equal(conflict.primary, null);
  assert.ok(!find(conflict, "fdsi"));
  assert.match(conflict.review.join(""), /复核/);
});
test("an ungraded jump-height ratio stays descriptive and honors a disabled derived metric", () => {
  const r = fixture("cmj", "sj");
  r.data.cmj = [{ id: "a", height: 33 }];
  r.data.sj = [{ id: "b", height: 30 }];
  const a = analyze(r);
  assert.equal(a.primary, null);
  assert.match(find(a, "eur").text, /下蹲/);
  r.derivedEnabled.eur = false;
  assert.ok(!find(analyze(r), "eur"));
});
test("active profile and DSI boundaries are respected by the existing derived model", () => {
  const r = jumpCase(1600, 2000, 45, 4000);
  r.rules.dsi = { low: .65, high: .8, inclusive: true };
  const p = E.create(r);
  r.evaluationProfileId = p.id;
  const resolved = E.resolve(r, p);
  assert.equal(M.stats(resolved).derived.results.find(x => x.id === "fdsi").directionHint, A.dsi(.8, r.rules.dsi).hint);
  assert.equal(analyze(resolved).primary.id, "maxStrength");
});
test("best attempt, non-comparable forces and disabled derived metric never borrow other values", () => {
  const r = jumpCase(1400, 2100, 32, 2500);
  r.data.cmj.push({ id: "b", height: 43, force: "" });
  assert.ok(!find(analyze(r), "fdsi"));
  r.data.cmj[1].force = 1800;
  assert.equal(find(analyze(r), "fdsi").evidence[1].value, 1800);
  r.imtpConfig.definition = "net";
  assert.ok(!find(analyze(r), "fdsi"));
  r.imtpConfig.definition = "gross";
  r.derivedEnabled.fdsi = false;
  assert.ok(!find(analyze(r), "fdsi"));
});
test("separate manual isometric source is labelled and never attributed to IMTP", () => {
  const r = jumpCase(1600, 2100, 40, 3600);
  Object.assign(r.dsi, { source: "manual", force: 2500 });
  const finding = find(analyze(r), "fdsi");
  assert.equal(finding.evidence[2].id, "dsi_manual_force");
  assert.equal(finding.evidence[2].value, 2500);
  assert.ok(!finding.evidence.some(m => m.id.startsWith("imtp_")));
});
test("ungraded results, explicit none and missing values cannot become an automatic assignment", () => {
  const r = jumpCase(1200, 1600, 25, 1800);
  r.enabled.iso = true;
  iso(r, "iso_hip_adduction", { left: 200, right: 320, target: 400 });
  const a = analyze(E.resolve({ ...r, evaluationProfileId: "" }, null));
  assert.equal(a.primary, null);
  assert.equal(a.maintain.length, 0);
  assert.ok(find(a, "fdsi"));
  const empty = analyze(fixture());
  assert.equal(empty.primary, null);
  for (const items of [empty.secondary, empty.maintain, empty.observations, empty.review])
    assert.equal(items.length, 0);
});
test("bilateral weakness survives symmetry and a partially missing side never produces an asymmetry", () => {
  const r = fixture("iso");
  const row = iso(r, "iso_knee_flexion", { left: 205, right: 205, target: 260 });
  const a = analyze(r);
  assert.equal(a.primary.side, "both");
  assert.match(a.primary.text, /均低于/);
  row.right = "";
  const b = analyze(r);
  assert.equal(b.primary.side, "left");
  assert.doesNotMatch(b.primary.text, /%/);
  row.left = 0;
  assert.equal(analyze(r).primary.evidence[0].value, 0);
  row.target = "";
  assert.equal(analyze(r).primary, null);
});
test("opposite weak sides stay separate and a graded ratio is interpreted with its components", () => {
  const r = fixture("iso");
  iso(r, "iso_knee_extension", { left: 320, right: 215, target: 280 });
  iso(r, "iso_knee_flexion", { left: 110, right: 180, target: 150 });
  const pair = r.balancePairs.find(p => p.id === "knee_H_Q");
  pair.referenceEnabled = true;
  pair.ranges = [{ min: null, max: .6, includeMax: false, label: "关注", status: "amber" }];
  const a = analyze(r);
  assert.equal(find(a, "iso_knee_extension").side, "right");
  assert.equal(find(a, "iso_knee_flexion").side, "left");
  const ratio = find(a, pair.id);
  assert.equal(ratio.side, "left");
  assert.equal(ratio.evidence[1].value, 110);
  assert.equal(ratio.evidence[2].value, 320);
  assert.match(ratio.text, /屈膝力量低于参考值/);
  pair.confirmed = false;
  assert.ok(!find(analyze(r), pair.id));
});
test("an isolated outlying ratio or pain is not a muscle strength prescription", () => {
  const r = fixture("iso");
  const row = iso(r, "iso_knee_flexion", { left: 110, right: 110 });
  iso(r, "iso_knee_extension", { left: 300, right: 300 });
  const pair = r.balancePairs.find(p => p.id === "knee_H_Q");
  pair.referenceEnabled = true;
  pair.ranges = [{ min: null, max: .6, label: "关注", status: "amber" }];
  assert.equal(analyze(r).primary, null);
  Object.assign(row, { painLeft: true, target: 210 });
  const a = analyze(r);
  assert.equal(a.primary, null);
  assert.match(a.review.join(""), /左侧屈膝力量测试出现疼痛/);
  assert.ok(!find(a, pair.id));
});
test("leftward and rightward trunk movements are reported as directions, not limb sides", () => {
  const r = fixture("iso");
  iso(r, "iso_trunk_rotation", { left: 200, right: 300 });
  const primary = analyze(r).primary;
  assert.match(A.directionTitle(primary), /左向躯干旋转力量/);
  assert.doesNotMatch(primary.text, /左侧|右侧/);
});
test("an explicitly graded asymmetry retains the movement-specific side, not a global weakness label", () => {
  const r = jumpCase(2200, 2500, 36, 4000);
  r.enabled.iso = true;
  iso(r, "iso_knee_extension", { left: 260, right: 160 });
  const a = analyze(r);
  assert.equal(a.primary.id, "iso_knee_extension");
  assert.equal(a.primary.side, "right");
  assert.equal(a.primary.evidence[2].side, "right");
  assert.equal(find(a, "jump").side, null);
  assert.equal(find(a, "fdsi").side, null);
});
test("same reactive index, different height and contact-time findings", () => {
  const r = fixture("dj");
  target(r, "dj_rsi", 2);
  target(r, "dj_height", 28);
  target(r, "dj_contact_time", 180, "lower");
  r.data.dj = [{ id: "d", height: 30, contactTimeMs: 200 }];
  const a = analyze(r);
  assert.match(a.primary.text, /缩短触地时间/);
  r.data.dj = [{ id: "d", height: 24, contactTimeMs: 160 }];
  const b = analyze(r);
  assert.equal(a.primary.evidence[0].value, b.primary.evidence[0].value);
  assert.match(b.primary.text, /提高短时间内的反弹高度/);
});
test("speed reserve conflicts trigger review without substituting intermittent running performance", () => {
  const r = fixture("mss", "mas");
  Object.assign(r.data.mas, { speed: 5, unit: "m/s" });
  Object.assign(r.data.mss, { speed: 4, unit: "m/s" });
  target(r, "mss_speed", 9);
  target(r, "mas_speed", 4.8);
  const a = analyze(r);
  assert.equal(a.primary, null);
  assert.match(a.review.join(""), /最大冲刺速度低于最大有氧速度/);
  r.data.mss.speed = 8;
  const b = analyze(r);
  assert.equal(b.primary.id, "sprint");
  assert.equal(find(b, "asr").evidence.at(-1).value, 3);
});
test("jump and sprint force–velocity models supply context and do not invent a grade", () => {
  const r = fixture("fvp_sj", "sprint_fvp");
  r.athlete.height = 180;
  Object.assign(r.fvpConfig.fvp_sj, { distanceCm: 33, posture: "双手叉腰" });
  r.data.fvp_sj = [0, 20, 40, 60, 80].map((load, i) => ({ id: "f" + i, load, height: [33, 27, 22, 14, 10][i] }));
  const times = [1.37354, 2.10312, 3.34855, 4.50523, 5.63347];
  r.data.sprint_fvp = [{ id: "run", splits: [5, 10, 20, 30, 40].map((distanceM, i) => ({ distanceM, timeS: times[i] })) }];
  const a = analyze(r);
  assert.equal(a.primary, null);
  assert.match(find(a, "fvp_sj").text, /模型/);
  assert.ok(find(a, "sprint_fvp").evidence.some(m => m.id === "sprint_fvp_rfmax"));
});
test("load–velocity estimates stay labelled as estimates and require an active grade for grouping", () => {
  const r = fixture("bench");
  r.data.bench = M.sampleRecord().data.bench;
  assert.equal(analyze(r).primary, null);
  target(r, "bench_1rm", 1.8);
  assert.equal(analyze(r).primary, null);
  r.lvp.bench.mvt = .17;
  const a = analyze(r);
  assert.equal(a.primary.id, "upperStrength");
  assert.match(a.primary.text, /预估/);
});
test("analysis is deterministic and does not generate a separate display panel", () => {
  const r = M.sampleRecord(), stats = M.stats(r);
  const before = JSON.stringify([r, stats]), a = A.analyze(r, stats);
  assert.equal(JSON.stringify(a), JSON.stringify(A.analyze(r, stats)));
  assert.equal(JSON.stringify([r, stats]), before);
  assert.equal(A.render, undefined);
  assert.ok(a.primary);
  for (const item of [a.primary, ...a.secondary, ...a.maintain, ...a.observations])
    assert.doesNotMatch(A.directionTitle(item) + item.text, /NaN|Infinity|undefined|<script|跳高/);
});

// Explicit custom metric bindings are exercised through the actual profile,
// measurement, trial-selection and assessment implementations.
const bindings = {
  jumpLeft: "a", jumpRight: "b", powerLeft: "c", powerRight: "d",
  eccentricLeft: "e", eccentricRight: "f",
};
function custom() {
  const r = fixture();
  for (const [testId, primary, units] of [
    ["u1", "a", { a: "cm", b: "cm", c: "W/kg", d: "W/kg" }],
    ["u2", "e", { e: "N", f: "N" }],
  ]) {
    r.enabled[testId] = true;
    r.customTests.push({ id: testId, name: "模拟" + testId, category: "performance",
      primaryMetricId: primary, selectionDirection: "higher" });
    for (const [id, unit] of Object.entries(units)) r.definitions.push({ id, unit, testId, name: "模拟指标" + id,
      protocol: "同一条件", direction: "higher", category: "performance", ability: "力量",
      target: null, ranges: [], referenceEnabled: false, entryScope: "attempt", measurementScale: "ratio" });
  }
  r.data.u1 = [{ id: "paired1", metrics: { a: 20, b: 25, c: 24, d: 32 } },
    { id: "paired2", metrics: { a: 17, b: 32, c: 28, d: 35 } }];
  r.data.u2 = [{ id: "paired3", metrics: { e: 450, f: 330 } }];
  const source = M.normalizeRecord(r), catalog = M.mergeCatalog(null, source);
  const profile = E.create(source);
  profile.settings.thresholds.pairedMetrics = { ...bindings };
  source.evaluationProfileId = profile.id;
  return { source, catalog, profile, record: E.resolve(source, profile) };
}
test("binding by stable IDs survives profile round-trip, label changes and picks a complete trial", () => {
  const { source, profile, catalog } = custom();
  const saved = E.serializeProfile(profile);
  E.validateProfile(saved);
  c.MBPairing.validate(saved.settings.thresholds.pairedMetrics, catalog);
  const record = E.resolve(source, saved);
  record.definitions.find(d => d.id === "a").name = "已重命名";
  const a = analyze(record);
  assert.equal(a.primary.id, "singleLegJump");
  assert.equal(a.primary.side, "left");
  assert.match(a.primary.text, /两项差距集中在同一侧/);
  assert.equal(a.primary.evidence.find(x => x.id === "b").value, 25);
  assert.equal(a.primary.evidence.find(x => x.id === "c").value, 24);
  assert.equal(find(a, "hamstringEccentric").side, "right");
  assert.equal(find(a, "hamstringEccentric").evidence[1].value, 330);
});
test("bindings reject repeated IDs, invalid roles, incomplete selections, built-in metrics and mixed units", () => {
  const { catalog } = custom();
  const validate = change => c.MBPairing.validate({ ...bindings, ...change }, catalog);
  for (const change of [{ jumpLeft: "b" }, { unknown: "a" }, { jumpRight: "" }, { jumpLeft: "constructor" },
    { eccentricLeft: "cmj_peak_force" }, { powerRight: "unknown" }, { jumpLeft: "", jumpRight: "" }]) {
    assert.throws(() => validate(change));
  }
  catalog.definitions.find(d => d.id === "b").unit = "m";
  assert.throws(() => validate({}), /单位/);
});
test("height, power, and their individual sides cannot pull data from unrelated projects", () => {
  const { catalog, record } = custom();
  const d = id => catalog.definitions.find(x => x.id === id);
  d("c").testId = "u2";
  assert.throws(() => c.MBPairing.validate(bindings, catalog), /同一个测试项目/);
  d("d").testId = "u2";
  assert.throws(() => c.MBPairing.validate(bindings, catalog), /同一测试项目/);
  record.definitions.find(x => x.id === "b").entryScope = "record";
  assert.ok(!find(analyze(record), "singleLegJump"));
});
test("a missing side is not recovered from another attempt and disjoint means are rejected", () => {
  const { record } = custom();
  delete record.data.u1[0].metrics.b;
  const a = analyze(record);
  assert.ok(!find(a, "singleLegJump"));
  assert.match(a.review.join(""), /缺少一侧/);
  record.mode = "mean";
  const b = analyze(record);
  assert.ok(!find(b, "singleLegJump"));
  assert.ok(find(b, "hamstringEccentric"));
  assert.match(b.review.join(""), /代表试次/);
});
test("opposed jump imbalances are described separately without inventing a weak side", () => {
  const { record } = custom();
  Object.assign(record.data.u1[0].metrics, { c: 38, d: 25 });
  const a = analyze(record);
  assert.equal(a.primary.id, "hamstringEccentric");
  assert.equal(find(a, "singleLegJump").side, null);
  assert.match(find(a, "singleLegJump").text, /较低的一侧不同/);
});
test("profile asymmetry rules decide whether a measured difference warrants grouping", () => {
  const { record } = custom();
  record.rules.asymAmber = 28;
  record.rules.asymRed = 33;
  const a = analyze(record);
  assert.equal(a.primary, null);
  assert.equal(a.observations.length, 2);
  record.rules.asymAmber = 20;
  assert.equal(analyze(record).primary.id, "singleLegJump");
  delete record.rules.pairedMetrics;
  assert.equal(analyze(record).observations.length, 0);
});
test("disabled measurements, invalid negatives and an explicitly ungraded record cannot assign a side", () => {
  const { record } = custom();
  record.enabled.u2 = false;
  record.data.u1[0].metrics.b = -4;
  assert.equal(analyze(record).primary, null);
  record.data.u1[0].metrics.b = 25;
  record.evaluationProfileId = "";
  assert.equal(analyze(record).primary, null);
});
test("pairing editor exposes distinct left and right selectors only for compatible custom metrics", () => {
  const { catalog, profile } = custom(), options = new Map();
  const html = c.MBPairing.editor(profile, catalog, {
    field: (label, html) => label + html,
    select: (path, value, list) => { options.set(path, list); return path; },
  });
  assert.equal(options.size, 6);
  assert.match(html, /单腿反向纵跳的跳跃高度/);
  const eccentric = options.get("settings.thresholds.pairedMetrics.eccentricLeft");
  assert.equal(eccentric.map(x => x[0]).join(","), ",e,f");
});
console.log(passed + " assessment checks passed");
