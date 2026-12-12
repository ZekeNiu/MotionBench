/* A personal report can use a compact results table or keep the analysis view.
 * Measurements, standards and comparability come from the existing report models.
 * A saved view holds no other participant's identity or source record.
 */
(function (root) {
  "use strict";
  const C = root.RingsideComparison, M = root.RingsideModel;
  const escape = value => String(value ?? "").replace(/[&<>"']/g, key => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[key]);
  const number = value => root.Calc.num(value);
  const valid = Number.isFinite;
  const columns = {
    value: "本次成绩", asym: "左右不对称性", standard: "参考值", mean: "群体均值",
    rank: "群体名次", distribution: "群体分布", previous: "上次成绩", change: "变化值"
  };
  const groupColumns = ["mean", "rank", "distribution"];
  const personalColumns = ["value", "asym", "standard"];
  const scopes = { off: "不使用群体参照", team: "队伍", sport: "相同专项", subdivision: "相同专项及位置", all: "全部运动员", batch: "本批参测人员" };
  const samplings = { latest: "最近可比测试", "period-record": "期间最佳成绩", "period-mean": "期间均值" };
  const isAvailable = row => row && !row.deletedAt && !row.deleted && !row.sample && !row.demo;
  const valuesOf = value => Array.isArray(value) ? value : [];
  const normalizeSex = sex => ({ male: "男", female: "女", any: "" })[sex] || sex;
  // Importing an independent report may remap local IDs and evaluation profiles.
  // The comparison belongs to the athlete, test protocol and observed results.
  function basis(report) {
    const { athlete, mode } = report.record;
    return C.contentHash(JSON.stringify([athlete.name, athlete.sex, athlete.date, athlete.birthDate || "", mode]));
  }
  function observationBasis(cell) {
    return C.contentHash(JSON.stringify([cell.testId, cell.id, cell.unit, cell.value, cell.contextKey,
      cell.definition?.direction, cell.definition?.directionStatus]));
  }
  function normalize(input = {}) {
    input ||= {};
    const requested = Array.isArray(input.columns) ? input.columns : personalColumns;
    return {
      mode: input.mode === "coach" ? "coach" : "professional",
      showTable: input.showTable === true,
      columns: Object.keys(columns).filter(key => key === "value" || requested.includes(key)),
      scope: Object.hasOwn(scopes, input.scope) ? input.scope : "off",
      teamId: String(input.teamId || ""), sameSex: input.sameSex !== false,
      sampling: Object.hasOwn(samplings, input.sampling) ? input.sampling : "latest",
      ageBandId: String(input.ageBandId || ""), from: String(input.from || ""), to: String(input.to || ""),
      previousId: String(input.previousId || ""), snapshot: input.snapshot?.version === 1 ? input.snapshot : null
    };
  }

  // Each cell keeps its stable identity, including side, load and time window.
  // Never pair columns by a translated name or the order of their rows.
  function observations(report, catalog) {
    const period = { record: report.record, source: report.record, report, stats: report.stats };
    const cells = new Map();
    for (const [key, raw] of C.observations(period)) {
      if (["scenario", "optimum"].includes(raw.sourceKind) || raw.section === "elasticity" ||
          key.startsWith("lvp-zone:")) continue;
      const cell = C.horizontalCell(raw, period, catalog);
      cells.set(key, cell);
    }
    return cells;
  }
  function previousTests(person, current) {
    return valuesOf(person?.records).filter(row => isAvailable(row) && row.recordId !== current.recordId &&
      C.validDate(row.athlete?.date) && row.athlete.date < current.athlete.date)
      .sort((a, b) => b.athlete.date.localeCompare(a.athlete.date) || a.recordId.localeCompare(b.recordId));
  }
  function referenceSpec(settings, library, owner, record) {
    const scope = settings.scope, profile = owner?.profile || record.athlete;
    const kind = scope === "batch" ? "all" : scope === "subdivision" ? "sport" : scope;
    const spec = { id: "coach", label: scopes[scope], scope: kind, sampling: settings.sampling };
    if (scope === "batch") return spec;
    if (scope === "team") {
      spec.teamId = settings.teamId || owner?.groupId;
      const group = valuesOf(library.groups).find(item => item.id === spec.teamId && !item.deletedAt);
      if (!spec.teamId || !group) throw Error("请选择可用的参照队伍。");
      spec.label = group.name;
    }
    if (kind === "sport") {
      spec.sportId = profile.sportId;
      if (!spec.sportId) throw Error("请先在运动员档案中设置专项。");
      spec.label = library.classifications?.sports?.find(item => item.id === spec.sportId)?.name || profile.sport || scopes.sport;
      if (scope === "subdivision") {
        if (!profile.subdivisionId) throw Error("这名运动员还未设置专项细分或位置。");
        spec.subdivisionId = profile.subdivisionId;
        spec.label += " · " + (library.classifications?.subdivisions?.find(item => item.id === spec.subdivisionId)?.name || "相同位置");
      }
    }
    if (settings.sameSex) {
      spec.sex = normalizeSex(profile.sex);
      if (!["男", "女"].includes(spec.sex)) throw Error("请先设置运动员性别，或取消仅比较同性别运动员。");
      spec.label += " · " + spec.sex + "子";
    }
    if (settings.ageBandId) {
      const band = library.classifications?.ageBands?.find(item => item.id === settings.ageBandId && !item.disabled);
      if (!band) throw Error("参照年龄段已变更，请重新选择。");
      Object.assign(spec, { ageBandId: band.id, ageMin: band.min, ageMax: band.max });
      spec.label += " · " + band.name;
    }
    return spec;
  }
  // Project only the chosen subject's comparisons. Sorted values discard the
  // original roster order, so rows cannot be joined into another athlete's file.
  function projectComparison(cell, own, metric, values, member, rankable) {
    const factor = root.RingsideTeam.unitFactor(metric.unit || "", cell.unit || "");
    if (!own || factor === null || cell.testId !== metric.testId || own.id !== cell.id ||
        own.value == null || cell.value == null ||
        Math.abs(own.value * factor - cell.value) > 1e-8 * Math.max(1, Math.abs(cell.value))) return null;
    const sample = values.filter(valid).map(n => n * factor).filter(valid).sort((a, b) => a - b);
    if (!sample.length) return null;
    const direction = rankable && member && metric.meaning !== "category" &&
      !own.semantics?.conflict && ["higher", "lower"].includes(metric.direction) ? metric.direction : null;
    return { values: sample, direction, member, numeric: metric.meaning === "numeric" };
  }
  function comparisons(report, catalog, model, previous, teamIndex = -1) {
    const cells = observations(report, catalog), rows = new Map();
    for (const project of model?.projects || []) for (const metric of project.metrics) {
      const own = metric.cells[Math.max(0, teamIndex)], cell = own && cells.get(own.id);
      if (!cell || cell.section === "asymmetry") continue;
      const team = teamIndex !== -1;
      const participants = team ? metric.cells : metric.benchmark?.contributors;
      const member = team || participants?.some(entry => entry.athleteId === report.record.athleteId);
      const rankable = team ? metric.rankable : !own.evaluation?.scoreContributions?.some(item => item.transform?.shape === "range");
      const result = projectComparison(cell, own, metric, valuesOf(participants).map(row => row?.value), member, rankable);
      if (result) {
        // The team report orders the original measurements. Retain that exact
        // rank and show more digits when two close results would otherwise tie.
        if (team && result.direction) result.teamRank = metric.ranking?.find(item =>
          item.athleteId === report.record.athleteId)?.rank || null;
        rows.set(cell.id, result);
      }
    }
    if (previous) {
      const prev = C.prepareRecord(previous, { mode: report.record.mode, catalog });
      prev.source = previous;
      const prior = C.observations(prev);
      for (const [key, cell] of cells) {
        if (!prior.has(key) || !valid(cell.value) || cell.section === "asymmetry") continue;
        const old = C.horizontalCell(prior.get(key), prev, catalog, cell.unit);
        if (old.contextKey === cell.contextKey && old.testId === cell.testId && valid(old.value)) {
          rows.set(key, { ...rows.get(key), previous: old.value });
        }
      }
    }
    return [...rows.entries()].map(([id, data]) => ({ id, basis: observationBasis(cells.get(id)), ...data }));
  }
  function forTeam(report, teamModel, options = {}) {
    const record = report.record;
    const index = teamModel.participants.findIndex(p => p.recordId === record.recordId && p.athleteId === record.athleteId);
    if (index < 0 || teamModel.mode !== record.mode) throw Error("个人记录或代表成绩与所选批次不一致。");
    const settings = normalize({ mode: "coach", columns: [...personalColumns, ...groupColumns], ...options,
      scope: "batch", sameSex: false, sampling: "latest" });
    settings.snapshot = { version: 1, basis: basis(report), label: scopes.batch,
      rows: comparisons(report, teamModel.catalog, teamModel, null, index) };
    return settings;
  }

  async function buildSettings(report, options, host) {
    const record = report.record, settings = normalize(options);
    const group = settings.scope !== "off" && settings.columns.some(key => groupColumns.includes(key));
    const wantsPrevious = settings.columns.some(key => key === "previous" || key === "change");
    settings.snapshot = null;
    if (!group && !wantsPrevious) return settings;
    const lib = host.library;
    const current = () => !host.isCurrent || host.isCurrent();
    const guard = () => { if (!current()) throw Error("当前报告已切换，本次计算已取消。"); };
    guard();
    if (!C.validDate(record.athlete.date)) throw Error("请先填写有效的测试日期。");
    if (!isAvailable(record)) throw Error("示例或已删除的记录不能参与群体比较。");
    const owner = lib.athletes.find(item => item.id === record.athleteId);
    const history = wantsPrevious ? previousTests(owner, record) : [];
    const latest = history.filter(item => item.athlete.date === history[0]?.athlete.date);
    const chosen = settings.previousId ? history.find(item => item.recordId === settings.previousId) : latest[0];
    if (wantsPrevious && settings.previousId && !chosen) throw Error("上次测试已不可用，请重新选择。");
    if (!settings.previousId && latest.length > 1) throw Error("上次测试日期有多条记录，请指定其中一条。");
    const spec = group ? referenceSpec(settings, lib, owner, record) : null;
    const from = group ? settings.from || null : null;
    const to = group ? settings.to || (settings.scope === "batch" ? null : record.athlete.date) : null;
    const window = root.RingsideHorizontal.normalizeWindow({ kind: "all", from, to });
    const selectedIds = chosen ? [chosen.recordId] : [];
    let catalog = lib.catalog, athletes = lib.athletes, candidates = [];
    if (group && host.loadSources && settings.scope !== "batch") {
      const read = await host.loadSources({ window, recordIds: selectedIds });
      guard();
      catalog = read.library.catalog;
      athletes = read.library.athletes;
      candidates = read.records;
    } else {
      const ids = new Set(selectedIds);
      if (group) for (const person of athletes.filter(isAvailable)) {
        if (person.id === record.athleteId || spec.teamId && person.groupId !== spec.teamId ||
            spec.sportId && person.profile?.sportId !== spec.sportId) continue;
        for (const row of valuesOf(person.records).filter(isAvailable)) {
          if ((!from || row.athlete.date >= from) && (!to || row.athlete.date <= to)) ids.add(row.recordId);
        }
      }
      for (const id of ids) {
        const item = await host.loadRecord(id);
        guard();
        if (!item || item.recordId !== id) throw Error("参照记录已变更，请重新计算。");
        candidates.push(item);
      }
    }
    const previous = chosen && candidates.find(item => item.recordId === chosen.recordId);
    if (chosen && (!isAvailable(previous) || previous.athleteId !== record.athleteId ||
        previous.athlete?.date !== chosen.athlete.date)) throw Error("上次测试已变更，请重新选择。");
    let model = null;
    if (group) {
      // The displayed test is always the only observation allowed for the focal
      // participant. Other athletes are sampled by the selected horizontal rule.
      const records = [record, ...candidates.filter(row => row.athleteId !== record.athleteId)];
      model = await root.RingsideHorizontal.buildAsync(records, {
        participants: [{ athleteId: record.athleteId, recordId: record.recordId }], references: [spec],
        athletes, catalog, window, mode: record.mode
      }, { isCancelled: () => !current(), yieldControl: () => root.setTimeout ?
          new Promise(resolve => root.setTimeout(resolve, 0)) : Promise.resolve() });
      guard();
      if (!model) throw Error("未完成参照计算。");
    }
    const rows = comparisons(report, catalog, model, previous);
    const label = spec ? [spec.label, settings.scope === "batch" ? "" : samplings[spec.sampling],
      from && to ? (from === to ? from : from + " 至 " + to) : to ? "截至 " + to : ""].filter(Boolean).join(" · ") : "";
    settings.teamId = spec?.teamId || settings.teamId;
    settings.snapshot = { version: 1, basis: basis(report), label, previousDate: previous?.athlete.date || "", rows };
    return settings;
  }

  // Display rounding never changes the reference assessment. Increase precision
  // when a target, boundary or genuine change would otherwise be indistinguishable.
  function decimals(cell, previous) {
    const declared = cell.definition?.digits;
    let digits = Number.isInteger(declared) ? Math.min(6, Math.max(0, declared))
      : cell.meaning === "ordinal" ? 0 : /rsi|dsi/i.test(cell.id) || cell.unit === "比值" ? 3
      : ["cm", "%", "N", "ms", "N/s"].includes(cell.unit) ? 1 : 2;
    const ref = cell.display?.reference;
    const boundaries = [0, previous, ref?.target, ...valuesOf(ref?.ranges).flatMap(r => [r.min, r.max])];
    if (valid(cell.value)) while (digits < 6 && boundaries.some(n => valid(n) && n !== cell.value &&
      Math.abs(n - cell.value) > 1e-9 && n.toFixed(digits) === cell.value.toFixed(digits))) digits++;
    return digits;
  }
  const format = (n, digits = 2) => !valid(n) ? "—" : n !== 0 && Number(n.toFixed(digits)) === 0
    ? n.toPrecision(2) : n.toFixed(digits);
  function referenceLabel(cell, digits) {
    const ref = cell.display?.reference;
    if (!ref || cell.resolvedStandard?.enabled === false || cell.resolvedStandard?.applicable === false) return "";
    const nice = n => valid(n) ? String(Number(format(n, digits))) : "";
    if (valid(ref.target)) {
      const qualifier = ref.basis?.kind === "reference-mean" ? "均值 " : ref.direction === "lower" ? "≤" :
        ref.direction === "higher" ? "≥" : "";
      return qualifier + nice(ref.target);
    }
    const ranges = [];
    for (const row of valuesOf(ref.ranges).filter(r => r.status === "green")) {
      const last = ranges.at(-1);
      if (last && last.max === row.min && (last.includeMax || row.includeMin)) {
        last.max = row.max; last.includeMax = row.includeMax;
      } else ranges.push({ ...row });
    }
    return ranges.map(row => {
      if (row.max == null) return (row.includeMin ? "≥" : ">") + nice(row.min);
      if (row.min == null) return (row.includeMax ? "≤" : "<") + nice(row.max);
      return (row.includeMin ? "[" : "(") + nice(row.min) + ", " + nice(row.max) + (row.includeMax ? "]" : ")");
    }).join(" 或 ");
  }
  function comparison(cell, data) {
    const previous = valid(data?.previous) ? data.previous : null;
    let digits = decimals(cell, previous);
    const values = valuesOf(data?.values).filter(valid);
    const mean = data?.numeric && values.length ? root.Calc.descriptive(values, false).mean : null;
    let rank = null;
    if (valid(cell.value) && values.length > 1 && data?.member && ["higher", "lower"].includes(data.direction)) {
      const sign = data.direction === "higher" ? 1 : -1;
      const own = Number(format(cell.value, digits));
      rank = 1 + values.filter(value => sign * (Number(format(value, digits)) - own) > 0).length;
      if (Number.isInteger(data.teamRank) && data.teamRank > 0 && data.teamRank <= values.length) {
        rank = data.teamRank;
        while (digits < 6 && values.some(v => Math.abs(v - cell.value) > 1e-9 &&
            format(v, digits) === format(cell.value, digits))) digits++;
      }
    }
    const delta = cell.meaning === "category" ? null : C.difference(cell.value, previous, cell.measurementScale, cell.unit);
    const change = delta?.available ? (delta.delta > 0 ? "+" : "") + format(delta.delta, digits) +
      (delta.kind === "percentage-point" ? " 个百分点" : "") : "";
    return { digits, previous, change, mean, rank, values, standard: referenceLabel(cell, digits) };
  }
  function distribution(values, current, digits) {
    if (!values.length || !valid(current)) return "—";
    const sorted = [...values].sort((a, b) => a - b);
    const low = sorted[0], high = sorted.at(-1), min = Math.min(low, current), max = Math.max(high, current);
    const position = n => min === max ? "50" : (100 * (n - min) / (max - min)).toFixed(2);
    const label = `${values.length} 人，最低 ${format(low, digits)}，最高 ${format(high, digits)}，本人 ${format(current, digits)}`;
    const bins = new Map();
    for (const v of sorted) {
      const x = Math.round(Number(position(v)));
      bins.set(x, (bins.get(x) || 0) + 1);
    }
    const dots = [...bins].map(([x, count]) =>
      `<i style="left:${x}%;height:${Math.min(12, 4 + (count - 1) * 2)}px"></i>`).join("");
    return `<span class="mb-coach-spread" role="img" aria-label="${label}" title="${label}">${dots}<b style="left:${position(current)}%"></b></span>`;
  }
  function metricLabel(cell, report) {
    const labels = {
      cmj_height: "跳跃高度", sj_height: "跳跃高度", cmj_rsi_modified: "修正反应力量指数",
      sj_rsi_modified: "修正反应力量指数", dj_rsi: "反应力量指数", hop_rsi: "反应力量指数",
      cmrj_rsi: "反应力量指数", imtp_relative_force: "相对峰值力", imtp_peak_force: "峰值力"
    };
    if (cell.section === "balance") {
      const find = id => report.stats.isoAnalyses.find(row => row.id === id)?.direction;
      const left = find(cell.balance?.numeratorId), right = find(cell.balance?.denominatorId);
      if (left && right) return (M.REG[cell.region] || cell.region) + " · " + left + "／" + right + "力量比";
    }
    const original = String(cell.name || cell.id);
    if (!root.RingsideTests.isNative(report.record, cell.testId)) return original;
    if (Object.hasOwn(labels, cell.id)) return labels[cell.id];
    if (cell.section === "force") return original.replace(/ · (L|R|左侧|右侧|中线|单项)$/, "");
    return original.replace(/^(DJ|HOP|CMJ|SJ|CMRJ|IMTP) /, "").replace("RSI-modified", "修正反应力量指数");
  }
  function projectRows(report, cells, map) {
    const projects = new Map(report.projects.map(test => [test.id, { ...test, rows: [] }]));
    for (const cell of cells.values()) {
      if (cell.section === "asymmetry" || !projects.has(cell.testId)) continue;
      if (cell.section === "balance" && !valid(cell.value) && ![...cells.values()].some(other =>
          other.pairId === cell.pairId && valid(other.value))) continue;
      const summary = comparison(cell, map.get(cell.id));
      let side = cell.context?.side === "L" ? "左侧" : cell.context?.side === "R" ? "右侧" : "";
      let asymmetry = "";
      if (cell.section === "force") {
        const direction = report.stats.isoAnalyses.find(row => row.id === cell.directionId);
        if (direction?.paired && valid(direction.left) && valid(direction.right) && valid(direction.asym)) {
          asymmetry = format(direction.asym, 1) + "% " + (direction.weakSide === "L" ? "左侧较低" :
            direction.weakSide === "R" ? "右侧较低" : "左右相同");
        }
        const label = direction?.sides?.find(item => item.side === cell.context.side)?.sideLabel;
        if (label && !["L", "R", "中线", "单项"].includes(label)) side = label;
      }
      const fms = cell.testId === "fms" && cell.id.startsWith("fms:") ? report.stats.raw.fms?.items?.[Number(cell.id.split(":")[1])] : null;
      const detail = fms?.bilateral ? `左侧 ${format(number(fms.left), 0)} · 右侧 ${format(number(fms.right), 0)}` : "";
      const label = metricLabel(cell, report) + (side ? " · " + side : "");
      projects.get(cell.testId).rows.push({ cell, summary, label, asymmetry, detail });
    }
    return [...projects.values()].filter(project => project.rows.length).flatMap(project => {
      if (project.id !== "iso") return [project];
      const regions = new Map();
      for (const row of project.rows) {
        const key = row.cell.region || "";
        if (!regions.has(key)) {
          const region = M.REG[key] || key;
          const joint = ["hip", "knee", "shoulder", "elbow", "wrist"].includes(key) ? "关节" : "";
          regions.set(key, { ...project, id: regions.size ? "iso-" + key : "iso",
            name: region ? region + joint + "等长力量" : project.name, rows: [] });
        }
        regions.get(key).rows.push(row);
      }
      return [...regions.values()];
    });
  }
  const widths = { label: 26, value: 13, asym: 14, standard: 12, mean: 13, rank: 10, distribution: 17, previous: 12, change: 11 };
  function table(project, requested) {
    const rows = project.rows;
    const visible = ["label", ...requested].filter(key => {
      if (key === "asym") return rows.some(row => row.asymmetry);
      if (key === "standard") return rows.some(row => row.summary.standard);
      if (key === "rank") return rows.some(row => row.summary.rank);
      if (key === "mean") return rows.some(row => valid(row.summary.mean));
      if (key === "distribution") return rows.some(row => row.summary.values.length);
      if (key === "previous" || key === "change") return rows.some(row => valid(row.summary.previous));
      return true;
    });
    const weight = visible.reduce((sum, key) => sum + widths[key], 0);
    const colgroup = visible.map(key => `<col style="width:${(widths[key] / weight * 100).toFixed(2)}%">`).join("");
    const title = visible.map(key => `<th scope="col" class="mb-coach-${key}">${key === "label" ? "指标及单位" : columns[key]}</th>`).join("");
    const body = rows.map(({ cell, summary, label, asymmetry, detail }) => {
      const { values, digits, previous, standard, change, mean, rank } = summary;
      const n = values.length, sample = n ? `<small>${n} 人</small>` : "";
      const output = {
        label: escape(label) + (cell.unit && cell.unit !== "比值" ? `<small>${escape(cell.unit)}</small>` : "") +
          (detail ? `<small>${escape(detail)}</small>` : ""),
        value: format(cell.value, digits) + (cell.pain ? '<small class="mb-coach-pain">疼痛</small>' : ""),
        asym: escape(asymmetry), standard: escape(standard),
        mean: valid(mean) ? format(mean, digits) + (rank && visible.includes("rank") ? "" : sample) : "",
        rank: rank ? rank + "/" + n : "",
        distribution: distribution(values, cell.value, digits) +
          ((!valid(mean) || !visible.includes("mean")) && (!rank || !visible.includes("rank")) ? sample : ""),
        previous: format(previous, digits), change
      };
      return `<tr data-coach-metric="${escape(cell.id)}">${visible.map(key =>
        `<td class="mb-coach-${key}">${output[key] || "—"}</td>`).join("")}</tr>`;
    }).join("");
    return `<div class="table-wrap mb-coach-wrap"><table class="mb-coach-table" style="--coach-width:${Math.max(360, weight * 6)}px"><colgroup>${colgroup}</colgroup><thead><tr>${title}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  const testNames = { CMJ: "反向纵跳（CMJ）", SJ: "静蹲跳（SJ）", IMTP: "等长大腿中部拉（IMTP）" };
  function matchedRows(report, cells, snapshot) {
    const changed = !!snapshot && snapshot.basis !== basis(report);
    const rows = changed ? [] : valuesOf(snapshot?.rows).filter(item =>
      item && cells.has(item.id) && observationBasis(cells.get(item.id)) === item.basis);
    return { rows, changed, stale: changed || rows.length !== valuesOf(snapshot?.rows).length };
  }
  function results(report, settings) {
    const snapshot = settings.snapshot, cells = observations(report);
    const { rows: comparisonRows, stale, changed } = matchedRows(report, cells, snapshot);
    const map = new Map(comparisonRows.map(item => [item.id, item]));
    const projects = projectRows(report, cells, map);
    const coach = settings.mode === "coach";
    const intro = [];
    if (!changed && snapshot?.label) {
      const available = comparisonRows.some(row => row?.values?.length);
      intro.push(escape(snapshot.label) + (!available ? " · 暂无可比成绩" : ""));
      if (available && !comparisonRows.some(row => row.member)) intro.push("本人不在参照群体内，不列名次");
      if (available && settings.columns.includes("distribution")) intro.push("深色圆点为本人，数值从左向右递增");
    }
    if (!changed && settings.columns.some(key => ["previous", "change"].includes(key))) {
      intro.push(snapshot?.previousDate ? "上次测试 " + escape(snapshot.previousDate) +
        (comparisonRows.some(row => valid(row.previous)) ? "" : " · 无同条件成绩") : "暂无可比的上次测试");
    }
    const sections = ["screen", "performance"].map(category => {
      const selected = projects.filter(item => (item.category === "screen") === (category === "screen"));
      if (!selected.length) return "";
      const id = (coach ? "" : "coach-") + category + "Detail";
      const cards = selected.map(project => {
        const title = Object.hasOwn(testNames, project.name) ? testNames[project.name] : project.name;
        return `<article class="test-block"${coach ? ` id="detail-${escape(project.id)}" data-test-ids="${escape(project.id)}"` : ""}><div class="test-title"><h4>${escape(title)}</h4></div>${table(project, settings.columns)}</article>`;
      }).join("");
      return `<details class="details-group" id="${id}" open><summary>${category === "screen" ? "损伤风险筛查" : "运动表现测试"}${coach ? "" : " · 成绩对照"}</summary><div class="quality-group">${cards}</div></details>`;
    }).join("");
    const derived = valuesOf(report.stats.derived?.results).filter(row => row.enabled && row.available && valid(row.value));
    const derivedValue = row => row.id === "fdsi" && root.MBAssessment?.dsi
      ? escape(root.MBAssessment.dsi(row.value, report.record.rules?.dsi).display)
      : format(row.value, row.unit === "比值" ? 3 : 2);
    const formulaDetail = row => {
      const components = valuesOf(row.components).filter(part => valid(part?.value));
      const inputs = components.map(part => escape(part.label) + " " + format(part.value, part.unit === "比值" ? 3 : 2) +
        (part.unit === "比值" ? "" : " " + escape(part.unit)));
      return escape(row.formula) + (inputs.length ? "<small>" + inputs.join(" · ") + "</small>" : "");
    };
    const formula = coach && derived.length ? `<article class="test-block"><div class="test-title"><h4>组合指标</h4></div>
      <div class="table-wrap mb-coach-wrap"><table class="mb-coach-table"><colgroup><col style="width:30%"><col style="width:24%"><col style="width:46%"></colgroup>
      <thead><tr><th class="mb-coach-label" scope="col">指标</th><th scope="col">本次成绩</th><th class="mb-coach-formula" scope="col">计算方法</th></tr></thead>
      <tbody>${derived.map(row => `<tr><td class="mb-coach-label">${escape(row.name)}</td><td>${derivedValue(row)} ${row.unit === "比值" ? "" : escape(row.unit)}</td><td class="mb-coach-formula">${formulaDetail(row)}</td></tr>`).join("")}</tbody></table></div></article>` : "";
    return `<article data-pdf-section="coach" class="mb-coach-results">
      ${stale ? '<p class="mb-coach-notice no-print">本次记录已变更。请在成绩表设置中重新计算对照。</p>' : ""}
      ${intro.length ? `<p class="mb-coach-caption">${intro.join("　·　")}</p>` : ""}
      ${sections || '<div class="empty">暂无可展示的测试成绩</div>'}${formula}</article>`;
  }

  function render(report, { print = false } = {}) {
    const settings = normalize(report.record.views?.coach);
    const professional = settings.mode === "professional";
    const controls = print ? "" : `<div class="mb-coach-tools no-print">
      <div role="group" class="mb-coach-modes" aria-label="个人报告版式">
        <button type="button" data-coach-mode="professional" aria-pressed="${professional}">专业版</button>
        <button type="button" data-coach-mode="coach" aria-pressed="${!professional}">教练版</button>
      </div>
      <details class="mb-coach-options"><summary><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z"/></svg>成绩表设置</summary><div data-coach-options></div></details>
    </div>`;
    const tables = !professional || settings.showTable ? results(report, settings) : "";
    return controls + tables + (professional ? root.RingsideReport.render(report) : "");
  }
  function choices(list, current) {
    return list.map(([id, label]) => `<option value="${escape(id)}"${current === id ? " selected" : ""}>${escape(label)}</option>`).join("");
  }
  function formHTML(report, settings, library) {
    const owner = library.athletes.find(row => row.id === report.record.athleteId);
    const testDate = report.record.athlete.date;
    const groups = valuesOf(library.groups).filter(item => !item.deletedAt).map(row => [row.id, row.name]);
    const bands = valuesOf(library.classifications?.ageBands).filter(row => !row.disabled).map(row => [row.id, row.name]);
    const history = previousTests(owner, report.record).map((row, i) =>
      [row.recordId, row.athlete.date + " · " + (row.name || row.title || row.recordName || "第 " + (i + 1) + " 条记录")]);
    const check = (key, label, checked, fixed = false) => `<label class="mb-coach-checkbox"><input type="checkbox" name="${key}"${checked ? " checked" : ""}${fixed ? " disabled" : ""}>${label}</label>`;
    const select = (name, label, list, current) => `<label>${label}<select name="${name}">${choices(list, current)}</select></label>`;
    const scopesList = Object.entries(scopes).filter(([key]) => key !== "batch" || settings.scope === "batch");
    return `<form class="mb-coach-form" autocomplete="off">
      ${settings.mode === "professional" ? check("showTable", "专业版中显示成绩对照表", settings.showTable) : ""}
      <fieldset><legend>显示列</legend><div class="mb-coach-checks">${Object.entries(columns).map(([key, title]) =>
        check(key, title, settings.columns.includes(key), key === "value")).join("")}</div></fieldset>
      <div class="mb-coach-fields">
        ${select("scope", "参照范围", scopesList, settings.scope)}
        ${select("teamId", "参照队伍", [["", "选择队伍"], ...groups], settings.teamId || owner?.groupId)}
        ${select("sampling", "群体取样", Object.entries(samplings), settings.sampling)}
        ${select("ageBandId", "测试时年龄", [["", "所有年龄段"], ...bands], settings.ageBandId)}
        <label>起始日期<input type="date" name="from" value="${escape(settings.from)}"></label>
        <label>结束日期<input type="date" name="to" value="${escape(settings.to || testDate)}"></label>
        ${check("sameSex", "仅比较同性别运动员", settings.sameSex)}
      </div>
      ${select("previousId", "上次测试", [["", "最近的上一次测试"], ...history], settings.previousId)}
      <p class="mb-coach-help" data-coach-help></p>
      <div class="mb-coach-actions"><span role="status" aria-live="polite"></span>
        <button type="button" class="btn small" data-coach-cancel>取消</button>
        <button type="submit" class="btn primary small">应用设置</button></div>
    </form>`;
  }
  function bind(container, report, host) {
    const tools = container.querySelector(".mb-coach-tools");
    if (!tools || tools.dataset.bound) return;
    tools.dataset.bound = "true";
    const settings = normalize(report.record.views?.coach);
    const current = () => tools.isConnected && (!host.isCurrent || host.isCurrent());
    const options = tools.querySelector(".mb-coach-options"), target = tools.querySelector("[data-coach-options]");
    let busy = false;
    async function save(make) {
      if (busy || !current()) return;
      busy = true;
      const status = tools.querySelector('[role="status"]');
      const buttons = [...tools.querySelectorAll("button:not([disabled]),select:not([disabled]),input:not([disabled])")];
      buttons.forEach(button => { button.disabled = true; });
      if (status) status.textContent = "正在核对成绩…";
      try {
        const next = await make();
        if (current()) {
          const ok = await host.onSave(next);
          if (ok === false) throw Error("成绩表设置未能保存，请重试。");
          if (current()) options.open = false;
        }
      } catch (error) {
        if (current()) {
          if (status) status.textContent = error.message;
          host.error?.(error.message);
        }
      } finally {
        if (current()) buttons.forEach(button => { button.disabled = false; });
        busy = false;
      }
    }
    for (const button of tools.querySelectorAll("[data-coach-mode]")) {
      button.addEventListener("click", () => {
        if (button.dataset.coachMode !== settings.mode) save(() => ({ ...settings, mode: button.dataset.coachMode }));
      });
    }
    options.addEventListener("toggle", () => {
      if (!options.open || busy || !current()) return;
      target.innerHTML = formHTML(report, settings, host.library);
      const form = target.querySelector("form"), fields = form.elements;
      function refresh(changed) {
        if (changed === "scope" && fields.scope.value === "off") {
          for (const key of groupColumns) fields[key].checked = false;
        }
        if (groupColumns.includes(changed) && fields[changed].checked && fields.scope.value === "off") {
          fields.scope.value = fields.teamId.value ? "team" : "all";
        }
        const scope = fields.scope.value, grouped = scope !== "off", batch = scope === "batch";
        const show = (key, condition) => { fields[key].closest("label").hidden = !condition; };
        for (const key of ["sampling", "ageBandId", "from", "to", "sameSex"]) show(key, grouped && !batch);
        show("teamId", scope === "team");
        if (changed === "scope" && grouped && !groupColumns.some(key => fields[key].checked)) {
          for (const key of groupColumns) fields[key].checked = true;
        }
        if (fields.showTable && changed && changed !== "showTable") fields.showTable.checked = true;
        show("previousId", fields.previous.checked || fields.change.checked);
        const help = form.querySelector("[data-coach-help]");
        help.textContent = batch ? "本批参照沿用团队报告选定的记录。" :
          grouped ? "本人取本次成绩，其他运动员每人取一个代表值。仅在本人属于参照群体且指标有明确优劣方向时排名。" :
          "如需显示群体均值、名次和分布，请先选择参照范围。";
      }
      form.addEventListener("change", event => refresh(event.target.name));
      refresh();
      form.querySelector("[data-coach-cancel]").addEventListener("click", () => { options.open = false; });
      form.addEventListener("submit", event => {
        event.preventDefault();
        const next = normalize({ ...settings, ...Object.fromEntries(new FormData(form)),
          columns: Object.keys(columns).filter(key => fields[key].checked), sameSex: fields.sameSex.checked,
          showTable: fields.showTable?.checked ?? settings.showTable });
        save(async () => {
          if (next.scope === "batch") {
            if (!settings.snapshot || matchedRows(report, observations(report), settings.snapshot).stale)
              throw Error("本次记录已变更，请重新生成批次或改用其他参照范围。");
            if (next.columns.some(key => ["previous", "change"].includes(key)) && !settings.snapshot.previousDate)
              throw Error("批次中没有上次测试。请改用其他参照范围，或取消上次成绩和变化值。");
            return next;
          }
          if (next.scope === "off" && next.columns.some(key => groupColumns.includes(key))) {
            throw Error("请指定群体参照范围，或取消群体相关列。");
          }
          return buildSettings(report, next, { ...host, isCurrent: current });
        });
      });
    });
  }
  root.MBCoachView = { render, bind, normalize, buildSettings, forTeam };
})(typeof window !== "undefined" ? window : globalThis);
