// Optional, explicit roles on existing custom metrics. A label, an athlete's
// position or the order of the columns can never assign a side automatically.
(function (root) {
  "use strict";
  const specs = {
    jump: { name: "单腿反向纵跳的跳跃高度", units: ["cm", "m", "mm"] },
    power: { name: "单腿反向纵跳的峰值功率", units: ["W/kg", "W"] },
    eccentric: { name: "腘绳肌离心峰值力", units: ["N", "N/kg", "kgf"] },
  };
  const fieldsFor = key => [key + "Left", key + "Right"];
  const fields = Object.keys(specs).flatMap(fieldsFor);
  const scope = d => d.entryScope || "record";
  const safeId = id => typeof id === "string" && /^[A-Za-z0-9_-]+$/.test(id)
    && !["constructor", "prototype", "__proto__"].includes(id);
  function eligible(source, d, key) {
    return !!d && safeId(d.id) && safeId(d.testId) && !root.RingsideTests.isNative(source, d.testId)
      && [source.tests, source.customTests, source.projectSnapshots].some(tests => tests?.some(t => t.id === d.testId))
      && root.RingsideTests.isManualMetric(d) && !d.calculation
      && !["ordinal", "interval"].includes(d.measurementScale)
      && (!d.resultMeaning || d.resultMeaning === "numeric")
      && d.direction !== "lower" && ["record", "attempt"].includes(scope(d))
      && specs[key].units.includes(d.unit);
  }
  function validate(mapping, source) {
    if (mapping === undefined) return true;
    if (!mapping || Array.isArray(mapping) || typeof mapping !== "object"
      || Object.entries(mapping).some(([key, value]) => !fields.includes(key) || (value !== "" && !safeId(value)))) {
      throw Error("左右侧配对设置无效，请重新选择指标。");
    }
    const ids = Object.values(mapping).filter(Boolean);
    if (ids.length !== new Set(ids).size) throw Error("同一指标不能同时代表两个方向或两种测量。");
    if (mapping.powerLeft && !mapping.jumpLeft) throw Error("请先选择单腿反向纵跳左右两侧的跳跃高度。");
    const registered = new Map((source?.definitions || []).map(d => [d.id, d]));
    const tests = {};
    for (const [key, spec] of Object.entries(specs)) {
      const [l, r] = fieldsFor(key).map(k => mapping[k]);
      if (!l && !r) continue;
      if (!l || !r) throw Error(spec.name + "需要同时选择左侧与右侧指标。");
      if (!source) continue;
      const a = registered.get(l), b = registered.get(r);
      if (![a, b].every(d => eligible(source, d, key))) throw Error(spec.name + "的指标已缺失或单位不适用，请重新选择。");
      if (a.testId !== b.testId || a.unit !== b.unit || scope(a) !== scope(b)) {
        throw Error(spec.name + "必须来自同一个测试项目，左右侧的单位及录入方式须一致。");
      }
      tests[key] = a;
    }
    if (tests.power && (tests.power.testId !== tests.jump.testId || scope(tests.power) !== scope(tests.jump))) {
      throw Error("单腿反向纵跳的跳跃高度和峰值功率须来自同一测试项目，录入方式须一致。");
    }
    if (tests.eccentric && tests.eccentric.testId === tests.jump?.testId) {
      throw Error("请将单腿反向纵跳与腘绳肌离心力量分别绑定到各自的测试项目。");
    }
    return true;
  }
  function editor(profile, catalog, { field, select }) {
    const chosen = profile.settings.thresholds.pairedMetrics || {};
    const tests = new Map(catalog.tests.map(t => [t.id, t.name]));
    const pairs = Object.entries(specs).map(([key, spec]) => {
      const available = catalog.definitions.filter(d => eligible(catalog, d, key))
        .map(d => [d.id, [tests.get(d.testId), d.name, d.unit, scope(d) === "attempt" ? "试次" : "记录"].join(" · ")]);
      const controls = fieldsFor(key).map((path, i) => {
        const current = chosen[path] || "";
        const options = [["", "不使用"], ...available];
        if (current && !available.some(([id]) => id === current)) options.push([current, "原指标不可用，请重新选择"]);
        return field(i ? "右侧" : "左侧", select("settings.thresholds.pairedMetrics." + path, current, options));
      });
      return `<h4>${spec.name}</h4><div class="form-grid">${controls.join("")}</div>`;
    });
    return `<details class="project-analysis-settings"><summary>单腿纵跳与腘绳肌离心力量</summary>
      <p class="note">从自定义项目中选择同一动作、同一测试条件下的左右侧指标。单腿纵跳可同时选取峰值功率。左右差异沿用本方案的双侧差异评价阈值。</p>
      <p class="note">跳跃高度可用 cm、m 或 mm，峰值功率可用 W/kg 或 W，离心峰值力可用 N、N/kg 或 kgf。两侧单位须一致。</p>
      ${pairs.join("")}</details>`;
  }

  const finite = Number.isFinite;
  const fmt = value => String(Number(value.toFixed(3)));
  const usable = (d, value) => finite(value) && (value > 0 || (value === 0 && d.zeroValid === true));
  const sideName = { left: "左侧", right: "右侧" };
  // Do not compare two means if different selected attempts contributed.
  function readPair(record, stats, defs, key, mapping) {
    const metrics = fieldsFor(key).map(k => defs.get(mapping[k]));
    const [{ testId, unit }] = metrics;
    if (!record.enabled[testId]) return null;
    const label = key === "power" && unit === "W/kg" ? "单腿反向纵跳的相对峰值功率" : specs[key].name;
    const data = metrics.map(d => stats.evaluationResults.find(x => x.metricId === d.id && x.testId === testId && x.unit === unit));
    if (data.every(x => !finite(x?.value))) return null;
    if (data.some((x, i) => !usable(metrics[i], x?.value))) throw Error(label + "缺少一侧的有效成绩，保留已测侧。");
    if (scope(metrics[0]) === "attempt") {
      const set = stats.repetitions.find(g => g.testId === testId && metrics.every(d => Object.hasOwn(g.representatives, d.id)));
      const ids = new Set(set?.selectedIds);
      const selected = set?.attempts.filter(a => ids.has(a.id)) || [];
      if (!ids.size || selected.length !== ids.size || selected.some(a => a.pain || metrics.some(d => !usable(d, a.observations[d.id])))) {
        throw Error(label + "的代表试次没有完整、有效的左右侧配对，请核对原始记录。");
      }
    }
    const [l, r] = data.map(x => x.value);
    const difference = root.Calc.asym(l, r);
    if (!finite(difference)) throw Error(label + "无法计算左右差异，请核对两侧成绩。");
    const weaker = l === r ? null : l < r ? "left" : "right";
    const { asymRed, asymAmber } = record.rules;
    const classify = x => !weaker ? null :
      finite(asymRed) && x >= asymRed ? "red" : finite(asymAmber) && x >= asymAmber ? "amber" : null;
    const grade = classify(difference);
    let digits = 1;
    while (digits < 6 && classify(+difference.toFixed(digits)) !== grade) digits++;
    const differenceText = classify(+difference.toFixed(digits)) === grade ? difference.toFixed(digits) : String(difference);
    const evidence = data.map((item, i) => ({ id: item.metricId, label, side: i ? "right" : "left", value: item.value, unit }));
    const alerts = data.flatMap((item, i) => item.applicable !== false && ["amber", "red"].includes(item.grade.status)
      ? [{ side: evidence[i].side, grade: item.grade.status }] : []);
    if (grade) alerts.push({ side: weaker, grade });
    evidence.push({ id: "paired:" + key + ":asymmetry", label: label + "左右不对称性", side: weaker, value: difference, unit: "%" });
    const text = `${label}左侧 ${fmt(l)} ${unit}，右侧 ${fmt(r)} ${unit}。` +
      (weaker ? `${sideName[weaker]}较低，左右差异为 ${differenceText}%。` : "两侧相同。");
    return { text, evidence, alerts, weaker, grade };
  }
  function analyze(record, stats) {
    const mapping = record.rules?.pairedMetrics;
    const output = { findings: [], review: [] };
    if (!mapping || record.evaluationProfileId === "") return output;
    try { validate(mapping); }
    catch (error) { output.review.push(error.message); return output; }
    const defs = new Map(record.definitions.map(d => [d.id, d]));
    if (mapping.jumpLeft && mapping.eccentricLeft && defs.get(mapping.jumpLeft)?.testId
        && defs.get(mapping.jumpLeft).testId === defs.get(mapping.eccentricLeft)?.testId) {
      output.review.push("单腿纵跳和腘绳肌离心力量被指派为同一动作，请核对项目。");
      return output;
    }
    const available = {};
    for (const key of Object.keys(specs)) {
      if (!mapping[key + "Left"]) continue;
      const metrics = fieldsFor(key).map(k => defs.get(mapping[k]));
      if (!metrics.some(d => d && record.enabled[d.testId])) continue;
      try {
        const subset = key === "power" ? ["jump", "power"] : [key];
        validate(Object.fromEntries(subset.flatMap(fieldsFor).map(k => [k, mapping[k]])), record);
        available[key] = readPair(record, stats, defs, key, mapping);
      } catch (error) { output.review.push(error.message); }
    }
    function append(id, rows) {
      const alerts = rows.flatMap(x => x.alerts);
      const sides = new Set(alerts.map(x => x.side));
      const conflict = rows.length > 1 && rows.every(x => x.grade) && rows[0].weaker !== rows[1].weaker;
      const side = conflict ? null : sides.size > 1 ? "both" : alerts[0]?.side || null;
      const grade = !side ? null : alerts.some(x => x.grade === "red") ? "red" : "amber";
      const supported = rows.length === 2 && !conflict && rows.every(x => x.grade);
      const conclusion = conflict ? "跳跃高度和峰值功率较低的一侧不同，需分别复核。"
        : supported ? "两项差距集中在同一侧。" : side === "both" ? "两侧均有需要加强的项目。" : "";
      output.findings.push({ id, side, grade, supported, evidence: rows.flatMap(x => x.evidence),
        text: rows.map(x => x.text).join("") + conclusion });
    }
    if (available.jump) append("singleLegJump", [available.jump, available.power].filter(Boolean));
    if (available.eccentric) append("hamstringEccentric", [available.eccentric]);
    return output;
  }
  root.MBPairing = Object.freeze({ editor, validate, analyze });
})(typeof window !== "undefined" ? window : globalThis);
