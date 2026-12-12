// Read-only interpretation of one effective measurement record. The report,
// team grouping and advice editors share these findings, never parsed prose.
(function (root) {
  "use strict";
  const finite = Number.isFinite;
  const defaults = Object.freeze({ low: .6, high: .8, inclusive: false });
  const dsiHints = {
    low: "发展弹道与快速力量", middle: "并行发展最大力量与快速力量", high: "发展最大力量",
  };
  function dsi(value, settings = defaults) {
    const valid = !!settings && finite(settings.low) && finite(settings.high)
      && settings.low > 0 && settings.high > settings.low
      && (settings.inclusive === undefined || typeof settings.inclusive === "boolean");
    const { low, high, inclusive = false } = valid ? settings : defaults;
    function classify(x) {
      if (!finite(x) || x <= 0) return null;
      if (inclusive ? x <= low : x < low) return "low";
      if (inclusive ? x >= high : x > high) return "high";
      return "middle";
    }
    const band = classify(value);
    let display = band ? value.toFixed(3) : "";
    for (let places = 4; band && classify(+display) !== band && places <= 8; places++) display = value.toFixed(places);
    if (band && classify(+display) !== band) display = String(value);
    const boundary = n => Number(n.toFixed(2)) === n ? n.toFixed(2) : String(n);
    const a = boundary(low), b = boundary(high);
    const description = inclusive
      ? `DSI ≤ ${a} 时侧重快速力量，DSI ≥ ${b} 时侧重最大力量，其间两者兼顾。`
      : `DSI < ${a} 时侧重快速力量，DSI > ${b} 时侧重最大力量，其间含边界，两者兼顾。`;
    return { low, high, inclusive, valid, band, display, hint: dsiHints[band] || "", description };
  }

  const directions = Object.freeze({
    maxStrength: "下肢最大力量", rapidForce: "快速发力", jump: "双腿起跳爆发力",
    reactive: "反应力量", sprint: "冲刺速度", aerobic: "有氧能力",
    intermittent: "间歇耐力", upperStrength: "上肢最大力量",
    singleLegJump: "单腿起跳爆发力", hamstringEccentric: "腘绳肌离心力量",
    iso_knee_flexion: "屈膝力量", iso_knee_extension: "伸膝力量",
    iso_hip_abduction: "髋外展力量", iso_hip_adduction: "髋内收力量",
  });
  const sideKeys = { L: "left", R: "right" };
  const sideNames = { left: "左侧", right: "右侧", both: "双侧" };
  const format = (value, places = 2) => String(Number(value.toFixed(places)));
  const marked = status => status === "red" || status === "amber";
  const severity = { red: 2, amber: 1, gray: 0, green: 0 };
  const labelOf = m => m.label + " " + format(m.value, 3) + (m.unit && m.unit !== "比值" ? " " + m.unit : "");
  const describe = metrics => metrics.filter(Boolean).map(labelOf).join("，");
  const evidence = (id, label, value, unit, side = null) => ({ id, label, value, unit, side });
  function finding(id, text, metrics, title = directions[id], side = null) {
    return { id, title, side, text, evidence: metrics.filter(m => finite(m?.value)).map(m =>
      evidence(m.id, m.label, m.value, m.unit, m.side)) };
  }

  // Only calibrated grades affect priorities. Targets, population means,
  // projection outputs and the DSI band are not additional votes.
  function readMetrics(record, stats) {
    const index = new Map();
    for (const item of stats.evaluationResults || []) {
      if (!item.metricId || !finite(item.value) || record.enabled?.[item.testId] === false) continue;
      if (root.RingsideTests ? !root.RingsideTests.isNative(record, item.testId)
        : record.customTests?.some(test => test.id === item.testId)
          || record.projectSnapshots?.some(test => test.legacyCustom && test.id === item.testId)) continue;
      const grade = item.applicable === false ? "gray" : item.grade?.status || "gray";
      index.set(item.metricId, {
        ...evidence(item.metricId, item.name, item.value, item.unit),
        grade, direction: item.direction, level: severity[grade] || 0,
      });
    }
    return (id, label) => {
      const item = index.get(id);
      return item && label ? { ...item, label } : item;
    };
  }
  const low = metric => !!metric?.level;
  const good = metric => metric?.grade === "green";
  const evaluated = metric => low(metric) || good(metric);
  const worst = metrics => metrics.filter(low).sort((a, b) => b.level - a.level)[0];
  const statusText = m => m.grade === "red" ? "列为重点关注" : "需要关注";

  function strength({ record, stats, get, suggest, keep, observe, review, blocked }) {
    const force = blocked.has("imtp") ? null : get("imtp_peak_force", "等长大腿中部拉峰值力");
    const relative = blocked.has("imtp") ? null : get("imtp_relative_force", "等长大腿中部拉相对峰值力");
    // Normalising a result by mass does not create an independent test.
    const max = evaluated(relative) ? relative : force;
    const height = get("cmj_height", "反向纵跳的跳跃高度");
    const sj = get("sj_height", "静蹲跳的跳跃高度");
    const efficiency = get("cmj_rsi_modified", "反向纵跳修正反应力量指数");
    const jumps = [height, sj], jump = worst(jumps) || jumps.find(good);
    const rates = blocked.has("imtp") ? [] : (stats.imtpTimeResults || [])
      .filter(t => t.kind === "rfd" && t.evaluationValid && t.timeMs > 0 && t.timeMs <= 250)
      .map(t => get(t.id, `等长大腿中部拉前 ${t.timeMs} 毫秒的力发展速率`));
    const rate = worst(rates) || rates.find(good);
    const rm = (stats.lvpSeries || []).filter(s => s.est?.valid && !s.side)
      .map(s => get(s.id + "_1rm", s.label + "预估最大负荷与体重之比")).filter(Boolean);
    const lower = rm.filter(m => ["squat_1rm", "deadlift_1rm"].includes(m.id));
    const bench = rm.find(m => m.id === "bench_1rm");
    const lvp = worst(lower) || lower.find(good);
    const base = evaluated(max) ? max : lvp;
    if (low(base)) {
      const others = [rate, jump].filter(low);
      const affected = [low(rate) && "快速发力", low(jump) && "起跳表现"].filter(Boolean).join("和");
      const explanation = good(force) && base === relative ? "绝对力量较好，按体重折算后仍有差距。"
        : good(jump) ? "保持现有起跳表现，重点增加力量储备。"
        : affected ? affected + "也有差距，增加力量储备时可兼顾快速练习。" : "可增加下肢力量储备。";
      const support = low(lvp) && base !== lvp ? lvp : null;
      suggest(finding("maxStrength", `${labelOf(base)}，${statusText(base)}。${explanation}`,
        [base, base === relative && force, rate, jump, lvp]), base.grade, !!support || others.length > 0);
    } else if (good(base)) {
      keep(finding("maxStrength", `${labelOf(base)}，现有力量水平可以保持。`, [base]));
    }
    if (low(rate)) {
      const message = good(base) ? "最大力量较好，重点是更快地发挥已有力量。" : "需提高短时间内建立力量的能力。";
      suggest(finding("rapidForce", `${labelOf(rate)}。${message}`, [rate, base]), rate.grade, good(base));
    } else if (good(rate)) {
      keep(finding("rapidForce", `${labelOf(rate)}，可保持这一时段的发力能力。`, [rate]));
    }
    if (low(jump)) {
      const message = good(base) ? "最大力量较好，重点改善起跳时的快速蹬伸。"
        : low(base) ? "增加力量储备的同时，保留快速起跳练习。"
        : "可加强快速蹬伸，提高离地速度。";
      suggest(finding("jump", `${labelOf(jump)}，${statusText(jump)}。${message}`, [jump, base, efficiency]),
        jump.grade, good(base) || jumps.every(low));
    } else if (low(efficiency)) {
      const message = good(height) ? "跳跃高度已有保障，可着重缩短起跳用时。" : "起跳时兼顾蹬伸速度与跳跃高度。";
      suggest(finding("jump", `${labelOf(efficiency)}，${statusText(efficiency)}。${message}`, [efficiency, height]), efficiency.grade);
    } else if (good(jump)) {
      keep(finding("jump", `${labelOf(jump)}，可保持起跳爆发力。`, [jump]));
    }
    if (low(bench)) {
      suggest(finding("upperStrength", `${labelOf(bench)}，可加强卧推力量。`, [bench]), bench.grade);
    } else if (good(bench)) keep(finding("upperStrength", `${labelOf(bench)}，可保持卧推力量。`, [bench]));
    const diverge = evaluated(lvp) && evaluated(max) && low(max) !== low(lvp);
    const ungraded = rm.filter(m => !evaluated(m));
    if (diverge || ungraded.length) {
      const supporting = diverge ? [lvp, max] : ungraded;
      const message = diverge ? "负重动作与等长大腿中部拉的评价不同，需分别安排练习。"
        : "可结合杠铃速度选择合适的训练负荷。";
      observe(finding("lvp", `${describe(supporting)}。${message}`, supporting, "负荷与速度"));
    }
    const eur = stats.derived?.results?.find(r => r.id === "eur" && r.available);
    if (eur && height && sj) {
      const action = eur.directionHint?.replace("利用 SSC 的能力", "下蹲后迅速转入向上蹬伸的能力");
      observe(finding("eur", `${describe([height, sj])}。${action ? action + "。" : ""}`,
        [height, sj, evidence("eur", "反向纵跳与静蹲跳的跳跃高度比", eur.value, "比值")], "两种起跳方式的表现"));
    }
    const ratio = stats.derived?.results?.find(r => r.id === "fdsi" && r.available);
    if (!ratio || record.derivedEnabled?.fdsi === false || blocked.has("imtp")) return;
    const [a, b] = ratio.components || [];
    if (![a?.value, b?.value, ratio.value].every(n => finite(n) && n > 0)) return;
    const manual = record.dsi?.source === "manual";
    const band = dsi(ratio.value, record.rules?.dsi);
    if (!band.valid) review.push("动态力量指数的分界值无效，请核对评价方案。");
    const numerator = evidence("cmj_peak_force", "反向纵跳推进期峰值力", a.value, a.unit);
    const denominator = evidence(manual ? "dsi_manual_force" : "imtp_peak_force", manual ? "等长峰值力" : "等长大腿中部拉峰值力", b.value, b.unit);
    const interpretation = !manual && low(max) && low(jump) ? "最大力量和起跳表现都需提高。"
      : !manual && good(max) && low(jump) ? "已有力量基础，可重点改善快速蹬伸。"
      : !manual && low(max) && good(jump) ? "起跳表现较好，仍需增加最大力量储备。"
      : band.band === "high" ? "可优先核对最大力量储备。" : band.band === "low" ? "可优先核对快速发力和起跳表现。"
      : "结合两项力量和起跳表现确定训练侧重。";
    observe(finding("fdsi", `${describe([numerator, denominator])}，比值为 ${band.display}。${interpretation}`,
      [evidence("fdsi", "动态力量指数", ratio.value, "比值"), numerator, denominator, !manual && relative, height], "动态力量指数"));
  }

  function rebound({ get, suggest, keep, observe }) {
    for (const [id, label] of [["dj", "下落跳"], ["hop", "连续反应跳"], ["cmrj", "反向反弹跳"]]) {
      const rsi = get(id + "_rsi", label + "反应力量指数");
      const height = get(id + "_height", "反弹跳跃高度");
      const time = get(id + "_contact_time", "触地时间");
      const parts = [rsi, height, time].filter(Boolean);
      if (!rsi) continue;
      if (low(rsi)) {
        const message = low(height) && good(time) ? "触地时间符合要求，应提高短时间内的反弹高度。"
          : good(height) && low(time) && time.direction === "lower" ? "反弹高度已有保障，可着重缩短触地时间。"
          : low(height) ? "反弹高度也需提高，可重点改善触地后的快速蹬伸。"
          : "可加强落地后迅速再次起跳的能力。";
        suggest(finding("reactive", `${describe(parts)}。${message}`, parts), rsi.grade);
      } else if (good(rsi)) {
        keep(finding("reactive", `${labelOf(rsi)}，可保持该动作的反弹表现。`, parts));
      } else if (parts.length > 1) observe(finding(id, describe(parts) + "。", parts, label));
    }
  }

  function running({ stats, get, suggest, keep, observe, review, blocked }) {
    const sprint = get("mss_speed", "最大冲刺速度"), aerobic = get("mas_speed", "最大有氧速度");
    const mismatch = sprint && aerobic && sprint.value < aerobic.value;
    if (mismatch) review.push("最大冲刺速度低于最大有氧速度，请复核两项测试的单位和协议。");
    const oxygen = !blocked.has("cpet") && get("cpet_vo2_relative", "相对摄氧量");
    const endurance = [!mismatch && aerobic, oxygen];
    const items = [
      ["sprint", !mismatch && sprint, !mismatch && aerobic],
      ["aerobic", worst(endurance) || endurance.find(good), !mismatch && sprint],
      ["intermittent", get("ift_shuttle", "30-15 间歇体能测试末级速度") || get("ift_treadmill", "跑台测试末级速度")],
    ];
    for (const [direction, m, other] of items) {
      if (low(m)) {
        const contrast = good(other) ? `${other.label}可以保持，` : "";
        suggest(finding(direction, `${labelOf(m)}。${contrast}可加强${directions[direction]}训练。`, [m, other]), m.grade);
      } else if (good(m)) keep(finding(direction, `${labelOf(m)}，可保持现有水平。`, [m]));
    }
    const asr = stats.derived?.results?.find(r => r.id === "asr" && r.available);
    if (asr && sprint && aerobic && !mismatch) observe(finding("asr",
      `${describe([sprint, aerobic])}，无氧速度储备为 ${format(asr.value)} m/s。`,
      [sprint, aerobic, evidence("asr", "无氧速度储备", asr.value, "m/s")], "速度储备"));
  }

  function profiles({ stats, get, observe }) {
    for (const [id, name, result] of [
      ["fvp_cmj", "反向纵跳", stats.fvp?.fvp_cmj], ["fvp_sj", "静蹲跳", stats.fvp?.fvp_sj],
      ["sprint_fvp", "冲刺", stats.sprintFvp],
    ]) {
      if (!result?.enabled || !result.valid || !result.imbalance || !finite(result.imbalancePct)) continue;
      const sprint = id === "sprint_fvp";
      const target = sprint && finite(result.targetDistanceM) ? result.targetDistanceM + " 米" : "";
      const emphasis = { force: "力量", velocity: "速度", balanced: "整体功率" }[result.imbalance.direction];
      const power = get(id + "_pmax", "模型估算的最大相对功率");
      const outcome = sprint
        ? finite(result.selected?.endDistanceM) && finite(result.selected.endTimeS)
          && evidence("sprint_fvp:time", `${result.selected.endDistanceM} 米累计用时`, result.selected.endTimeS, "s")
        : get(id.slice(4) + "_height", "实测跳跃高度");
      const imbalance = evidence(id + "_imbalance", name + "力–速度剖面不平衡度", result.imbalancePct, "%");
      if (emphasis) observe(finding(id, `${describe([power, outcome, imbalance])}。按当前目标，模型提示可侧重发展${emphasis}。`,
        [imbalance, power, outcome, sprint && get("sprint_fvp_rfmax"), sprint && get("sprint_fvp_drf")], target + name + "力–速度剖面"));
    }
  }

  // Side-specific targets and asymmetry are separate questions. In particular,
  // a ratio can describe a pair but cannot identify a weak muscle on its own.
  const central = row => ["neck", "trunk"].includes(row.region);
  const sideLabel = (row, side) => !side ? "" : central(row) ? sideNames[side].replace("侧", "向") : sideNames[side];
  function movement(row) {
    const region = root.RingsideModel?.REG?.[row.region] || ({
      neck: "颈", trunk: "躯干", shoulder: "肩", scapula: "肩胛带", elbow: "肘", forearm: "前臂",
      wrist: "腕", hip: "髋", knee: "膝", ankle: "踝足" })[row.region] || "";
    return Object.hasOwn(directions, row.id) ? directions[row.id] : region + row.direction + "力量";
  }
  function localStrength({ record, stats, suggest, keep, observe, review }) {
    const rows = stats.isoAnalyses || [];
    const byId = new Map(rows.map(r => [r.id, r]));
    const usable = row => row.sides.filter(s => finite(s.value));
    const below = s => finite(s.target) && (s.referenceComparison ? s.referenceComparison.status === "amber" : s.value < s.target);
    const measured = (row, s) => evidence(row.id, movement(row), s.value, row.unit, sideKeys[s.side] || null);
    const pain = new Set();
    for (const row of rows) {
      const title = movement(row);
      const painful = row.sides.filter(s => s.pain);
      if (painful.length) {
        pain.add(row.id);
        const sides = painful.map(s => sideLabel(row, sideKeys[s.side])).join("、");
        review.push(`${sides}${title}测试出现疼痛，请先复核该动作的训练安排。`);
        continue;
      }
      const sides = usable(row);
      if (!sides.length) continue;
      const readings = sides.map(s => measured(row, s));
      const values = readings.map(m => [sideLabel(row, m.side), format(m.value), m.unit].filter(Boolean).join(" ")).join("，");
      const complete = row.paired && sides.length === 2;
      const asymmetry = complete && row.weakSide && finite(row.asym) && marked(row.asymStatus);
      const weaker = sideKeys[row.weakSide];
      const selected = sides.filter(s => below(s) || (asymmetry && s.side === row.weakSide));
      if (!selected.length) {
        if (complete && sides.every(s => finite(s.target))) {
          keep(finding(row.id, `${values}，两边均达到对应参考值。`, readings, title, "both"));
        }
        continue;
      }
      const side = selected.length === 2 ? "both" : sideKeys[selected[0].side] || null;
      const deficient = sides.filter(below);
      const messages = [];
      if (deficient.length === 2) messages.push("两边均低于对应参考值，应同时加强");
      else if (deficient.length) messages.push(sideLabel(row, sideKeys[deficient[0].side]) + "低于对应参考值");
      if (asymmetry) {
        readings.push(evidence(row.id + ":asymmetry", title + "左右不对称性", row.asym, "%", weaker));
        const same = deficient.length === 1 && deficient[0].side === row.weakSide;
        messages.push(`${same ? "" : sideLabel(row, weaker) + "较低，"}左右差异为 ${format(row.asym, 1)}%`);
      }
      if (row.paired && !complete) messages.push("另一边缺测，暂不判断左右差异");
      // An explicit no-profile record retains the legacy screen's display
      // flags. Do not silently turn its default cut-offs into training groups.
      const item = finding(row.id, `${values}。${messages.join("。")}。`, readings, title, side);
      if (record.evaluationProfileId === "" && !deficient.length) observe(item);
      else suggest(item, asymmetry ? row.asymStatus : "amber", !!asymmetry && !!deficient.length);
    }
    for (const pair of stats.balanceResults || []) {
      const a = byId.get(pair.numeratorId), b = byId.get(pair.denominatorId);
      if (!a || !b || !pair.valid || pain.has(a.id) || pain.has(b.id)) continue;
      for (const ratio of pair.results) {
        if (!marked(ratio.status) || !finite(ratio.value)) continue;
        const numerator = usable(a).find(s => s.side === ratio.side);
        const denominator = usable(b).find(s => s.side === ratio.side);
        if (!numerator || !denominator || denominator.value <= 0) continue;
        const side = sideKeys[ratio.side] || null;
        const parts = [measured(a, numerator), measured(b, denominator)];
        const deficient = [numerator, denominator].flatMap((s, i) => below(s) ? [parts[i].label] : []);
        const reason = deficient.length ? deficient.join("和") + "低于参考值。" : "需结合两项力量各自的参考值确定训练侧重。";
        const title = sideLabel(a, side) + movement(a).replace(/力量$/, "") + "与" + movement(b) + "比";
        observe(finding(pair.id, `${describe(parts)}，比值为 ${format(ratio.value, 3)}。${reason}`,
          [evidence(pair.id, title, ratio.value, "比值", side), ...parts], title, side));
      }
    }
  }

  function analyze(record, stats) {
    const candidates = new Map(), strengths = new Map(), observations = [], review = [];
    const blocked = new Set((stats.qualityIssues || []).map(issue => issue.testId));
    for (const motion of stats.raw?.fms?.items || []) {
      if (motion.value === 0) review.push(`${motion.name}出现疼痛，请复核相关训练安排。`);
    }
    // Priority is ordinal, not a calculated injury probability: first the
    // active scheme's severity, then corroboration; ties preserve rule order.
    const order = (a, b) => b.level - a.level || Number(b.supported) - Number(a.supported);
    function suggest(item, grade, supported = false) {
      const next = { item, level: severity[grade], supported }, previous = candidates.get(item.id);
      if (!previous || order(next, previous) < 0) candidates.set(item.id, next);
    }
    function keep(item) {
      if (!strengths.has(item.id)) strengths.set(item.id, item);
    }
    const ctx = { record, stats, blocked, get: readMetrics(record, stats), suggest, keep,
      observe: item => observations.push(item), review };
    localStrength(ctx);
    if (record.rules?.pairedMetrics && root.MBPairing) {
      const paired = root.MBPairing.analyze(record, stats);
      review.push(...paired.review);
      for (const { id, side, grade, supported, evidence, text } of paired.findings) {
        const item = finding(id, text, evidence, directions[id], side);
        if (marked(grade)) suggest(item, grade, supported);
        else ctx.observe(item);
      }
    }
    if (blocked.has("imtp")) review.push("等长大腿中部拉数据需要复核，暂未用于选择训练重点。");
    strength(ctx);
    rebound(ctx);
    running(ctx);
    profiles(ctx);
    const ranked = [...candidates.values()].sort(order).map(c => c.item);
    return {
      primary: ranked.shift() || null, secondary: ranked,
      maintain: [...strengths.values()].filter(item => !candidates.has(item.id)),
      observations, review: [...new Set(review)],
    };
  }

  const escape = s => String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function directionTitle(item) {
    const side = item.side && (item.id.startsWith("iso_") || ["singleLegJump", "hamstringEccentric"].includes(item.id))
      ? sideNames[item.side] : "";
    const prefix = /^(iso_neck_|iso_trunk_)/.test(item.id) ? side.replace("侧", "向") : side;
    return prefix + item.title;
  }
  function render(assessment) {
    if (!assessment) return "";
    const { primary, secondary, maintain, observations, review } = assessment;
    const row = (label, item, focus = false) => {
      return `<article class="mb-assessment-row${focus ? " mb-assessment-focus" : ""}" data-pdf-atomic>
        <div class="mb-assessment-label">${label}</div><div><strong>${escape(directionTitle(item))}</strong><p>${escape(item.text)}</p></div>
      </article>`;
    };
    const sections = [["补充训练", secondary], ["维持", maintain], ["结合分析", observations]];
    const main = (primary ? row("优先训练", primary, true) : "")
      + sections.flatMap(([label, items]) => items.slice(0, 2).map(item => row(label, item))).join("");
    const more = sections.flatMap(([label, items]) => items.slice(2).map(item => row(label, item)));
    const detail = more.length ? `<details class="mb-assessment-more no-print"><summary>其余 ${more.length} 项</summary>${more.join("")}</details>` : "";
    const checks = review.length ? `<aside class="mb-assessment-review no-print"><strong>待复核</strong>${review.map(t => `<p>${escape(t)}</p>`).join("")}</aside>` : "";
    if (!main && !checks) return "";
    return `<section class="mb-assessment${main ? "" : " no-print"}" data-pdf-section="assessment">
      <h3>能力综合判读</h3>${checks}${main}${detail}
    </section>`;
  }
  const api = Object.freeze({ directions, dsi, analyze, directionTitle, render });
  root.MBAssessment = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
