(function (root) {
  "use strict";
  // Computed findings belong to the same frozen source as the team's tables.
  // Only choices made by the coach belong to views.training.
  const arr = items => Array.isArray(items) ? items : [];
  const str = value => typeof value === "string" ? value.trim() : "";
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const clone = value => JSON.parse(JSON.stringify(value));
  const hash = values => root.RingsideComparison.contentHash(JSON.stringify(values));
  const unique = values => [...new Set(values)];
  const num = value => typeof value === "number" && Number.isFinite(value) ? value : null;
  const fmt = value => num(value) === null ? "—" : String(+value.toPrecision(6));
  const sideName = side => ({ left: "左侧", right: "右侧", both: "双侧" })[side] || "";
  const labels = { lt: "<", lte: "≤", eq: "=", gte: "≥", gt: ">" };
  const empty = "unassigned";

  function capture(periods, people, classifications) {
    const members = people.map(({ athleteId, athlete }, index) => {
      const period = periods[index];
      const role = root.RingsideClassifications?.resolve(athlete, classifications || {});
      const { primary, secondary, review } = period && root.MBAssessment
        ? root.MBAssessment.analyze(period.record, period.stats)
        : { primary: null, secondary: [], review: [] };
      const context = period?.record.trainingContext || {};
      const pain = arr(review).some(note => /疼痛/.test(note))
        || period?.stats?.isoAnalyses?.some(item => item.sides.some(side => side.pain))
        || period?.stats?.raw?.fms?.items?.some(item => item.value === 0);
      const caution = pain ? "测试时有疼痛，相关动作先由队医评估。" :
        root.Calc.num(context.weeklySessions) === 0 ? "当前计划没有体能训练课，先确认训练时间。" : "";
      return {
        athleteId, sport: role?.sportName || athlete?.sport || "", subdivision: role?.subdivisionName || "",
        primary, secondary, review, caution
      };
    });
    const ids = unique(members.flatMap(person => [person.primary, ...arr(person.secondary)].filter(Boolean).map(item => item.id)));
    // Storing the suggestion keeps previously approved reports stable when the exercise library changes.
    const suggestions = ids.map(id => {
      const card = root.MBAdvice?.suggestion(id);
      const rest = card?.rest && (/次间|组间/.test(card.rest) ? card.rest : "组间休息 " + card.rest);
      const text = card ? [card.exercise, card.load, card.dose, rest]
        .map(str).filter(Boolean).join("，") + "。" + str(card.execution) : "";
      return { id, text };
    });
    return { version: 1, members, suggestions };
  }

  function remap(settings, athleteMap = {}) {
    const result = clone(settings);
    result.overrides = arr(result.overrides).map(item => ({
      ...item, athleteId: athleteMap?.[item.athleteId] || item.athleteId
    }));
    return result;
  }

  // Filter identity includes the measurement context, not the position of a metric
  // in a menu. A new test protocol must not inherit a previous cutoff silently.
  function metrics(model) {
    const options = [];
    for (const project of [...model.projects, ...arr(model.capability?.cards)]) {
      for (const row of project.metrics) {
        if (row.meaning !== "numeric" || !row.statistics?.n) continue;
        const key = hash([project.projectId || project.id, row.id, row.contextKey, row.unit]);
        const label = row.metricId === "cmj_height" ? "反向纵跳的跳跃高度" :
          row.metricId === "sj_height" ? "静蹲跳的跳跃高度" :
            row.name.replace(/ · L$/, " · 左侧").replace(/ · R$/, " · 右侧");
        const name = unique([project.name || project.title, label, row.contextLabel, row.unit].filter(Boolean)).join(" · ");
        options.push({ key, row, name, label });
      }
    }
    return options;
  }

  function target(cell) {
    const rule = cell?.resolvedStandard;
    return rule?.enabled === true && rule.applicable !== false && rule.targetEnabled !== false
      ? num(rule.target) : null;
  }
  function meets(value, operator, limit) {
    const sign = root.RingsideComparison.difference(value, limit).relation;
    return { lt: sign === "lower", lte: sign !== "higher", eq: sign === "equal",
      gte: sign !== "lower", gt: sign === "higher" }[operator];
  }

  function filter(people, options, query) {
    const any = query?.match === "any";
    const conditions = arr(query?.conditions).map(condition => {
      const metric = options.find(item => item.key === condition.key);
      if (!metric || !Object.hasOwn(labels, condition.op)) return null;
      const { row } = metric;
      const individual = condition.basis === "target";
      const threshold = condition.basis === "median" ? num(row.statistics.median) :
        condition.basis === "value" ? num(condition.value) : null;
      if (threshold === null && !individual) return null;
      const label = individual ? "个人目标" : (condition.basis === "median" ? "队内中位数 " : "") + fmt(threshold);
      return { row, label: metric.label, individual, threshold, op: condition.op, text: metric.name + " " + labels[condition.op] + " " + label };
    });
    if (!conditions.length || conditions.includes(null)) return null;
    const matched = [], missing = [];
    people.forEach((person, index) => {
      const results = conditions.map(condition => {
        const cell = condition.row.cells[index], value = num(cell?.value);
        const limit = condition.individual ? target(cell) : condition.threshold;
        if (value === null || limit === null) return null;
        const distinguish = value !== limit && fmt(value) === fmt(limit);
        const actual = distinguish ? String(value) : fmt(value);
        const line = condition.label + " " + actual + (condition.row.unit ? " " + condition.row.unit : "");
        return { pass: meets(value, condition.op, limit), value, limit,
          text: line + (condition.individual || distinguish ? "（" + (condition.individual ? "目标 " : "比较值 ") + (distinguish ? limit : fmt(limit)) + "）" : "") };
      });
      // A common, complete denominator makes AND and OR counts directly comparable.
      if (results.includes(null)) missing.push(person);
      else if (any ? results.some(result => result.pass) : results.every(result => result.pass)) matched.push({ person, results });
    });
    return { matched, missing, valid: people.length - missing.length,
      description: conditions.map(item => item.text).join(any ? " 或 " : " 且 ") };
  }

  function strata(people, options, settings) {
    const field = settings?.field === "sport" ? "sport" : "subdivision";
    const metric = settings?.key ? options.find(item => item.key === settings.key) :
      options.find(item => item.row.metricId === "cmj_height") || options[0];
    if (!metric) return null;
    const buckets = new Map();
    for (const [index, person] of people.entries()) {
      const label = field === "sport" ? person.sport || "专项未填写" :
        [person.sport, person.subdivision || "位置未填写"].filter(Boolean).join(" · ");
      if (!buckets.has(label)) buckets.set(label, { label, people: [], values: [] });
      const bucket = buckets.get(label), value = num(metric.row.cells[index]?.value);
      bucket.people.push(person);
      if (value !== null) bucket.values.push({ value, person });
    }
    const groups = [...buckets.values()].map(({ label, people, values }) => {
      const { median, min, max, n } = root.RingsideTeam.statistics(values);
      const counts = new Map();
      for (const member of people) if (member.main !== empty)
        counts.set(member.main, (counts.get(member.main) || 0) + 1);
      const largest = Math.max(0, ...counts.values());
      const frequent = [...counts].filter(([, value]) => value === largest).map(([id]) => id);
      return { label, n, total: people.length, median, min, max, frequent, largest, values };
    });
    return { field, metric, groups };
  }

  function plan(model, views = {}) {
    const settings = views.training || {}, options = metrics(model);
    const findings = new Map(arr(model.training?.members).map(member => [member.athleteId, member]));
    const edits = new Map(arr(settings.overrides).map(item => [item.athleteId, item]));
    const names = new Map(), titles = new Map();
    for (const member of model.people) {
      names.set(member.name, (names.get(member.name) || 0) + 1);
      const capture = findings.get(member.athleteId);
      for (const item of [capture?.primary, ...arr(capture?.secondary)]) {
        if (item?.id && item.title) titles.set(item.id, item.title);
      }
    }
    for (const group of arr(settings.custom)) if (str(group.title) && str(group.id).startsWith("custom_")) titles.set(group.id, group.title);
    const people = model.people.map((item, index) => {
      const finding = findings.get(item.athleteId) || {}, edit = edits.get(item.athleteId);
      const stale = Boolean(edit && edit.basis && edit.basis !== model.fingerprint);
      const allowed = !item.missing && !finding.caution, applied = allowed && !stale ? edit : null;
      const suggested = allowed ? finding.primary?.id || empty : empty;
      const main = applied && (titles.has(applied.main) || applied.main === empty) ? applied.main : suggested;
      const prior = [finding.primary, ...arr(finding.secondary)].filter(Boolean);
      const supplement = allowed ? unique(Array.isArray(applied?.supplement) ? applied.supplement : prior.map(entry => entry.id)).filter(id => id !== main && titles.has(id)) : [];
      return { ...finding, id: item.athleteId, index, allowed, stale, main, suggested, supplement,
        manual: !!applied, missing: item.missing, name: item.name + (names.get(item.name) > 1 ? "（名单第 " + (index + 1) + " 位）" : "") };
    });
    const groups = [...titles].map(([id, title]) => {
      const members = people.filter(person => person.main === id);
      const others = people.filter(person => person.supplement.includes(id));
      const suggestion = arr(model.training?.suggestions).find(item => item.id === id)?.text || "";
      const customText = arr(settings.advice).find(item => item.id === id)?.text;
      return { id, title, members, others, suggestion, text: customText ?? suggestion };
    }).sort((a, b) => b.members.length - a.members.length || b.others.length - a.others.length);
    return { people, options, groups, titles, pending: people.filter(person => person.main === empty),
      result: filter(people, options, settings.query), strata: strata(people, options, settings.position) };
  }

  function facts(model, views = {}) {
    if (!model.training) return null;
    const { groups, pending, result, strata } = plan(model, views);
    return {
      groups: groups.filter(group => group.members.length || group.others.length).map(group => ({
        direction: group.id.startsWith("custom_") ? "教练自定组" : group.title,
        primary: group.members.map(person => person.index + 1), supplementary: group.others.map(person => person.index + 1)
      })),
      pending: pending.length,
      filter: result && { criteria: result.description, n: result.valid, matching: result.matched.map(item => item.person.index + 1) },
      byRole: strata && { metric: strata.metric.name, groups: strata.groups.map(({ label, median, n, total }) => ({ label, median, n, total })) },
      memberNumbers: "序号从 1 开始，对应报告名单顺序。每人最多一个主训练组，补充训练可重复。"
    };
  }
  function lines(model, views = {}) {
    if (!model.training) return [];
    const { groups, pending, result } = plan(model, views);
    const assigned = groups.filter(group => group.members.length).map(group => group.title + " " + group.members.length + " 人");
    const output = [];
    if (assigned.length) output.push("主要训练方向为" + assigned.join("、") + "。" + (pending.length ? pending.length + " 人待安排。" : ""));
    if (result?.valid) output.push(result.description + "。符合条件的有 " + result.matched.length + "/" + result.valid + " 人。");
    return output;
  }

  const e = escape;
  const option = (id, label, chosen, disabled = false) =>
    `<option value="${e(id)}"${chosen === id ? " selected" : ""}${disabled ? " disabled" : ""}>${e(label)}</option>`;
  const metricOptions = (options, key) => (!options.some(item => item.key === key)
    ? option("", "重新选择指标", "", true) : "") + options.map(item => option(item.key, item.name, key)).join("");
  const action = (id, label, disabled = false) =>
    `<button type="button" class="btn small" data-training-action="${id}"${disabled ? " disabled" : ""}>${label}</button>`;
  const note = text => `<p class="mb-training-note">${e(text)}</p>`;
  const table = (columns, rows) =>
    `<div class="mb-training-scroll"><table class="mb-training-table"><thead><tr>${columns.map(label => `<th scope="col">${e(label)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

  function conditionHTML(options, condition, index) {
    const basis = condition.basis, row = options.find(item => item.key === condition.key)?.row;
    const hasTarget = row?.cells.some(cell => target(cell) !== null);
    return `<div class="mb-training-condition" data-training-condition="${index}">
      <select data-filter="key" aria-label="第 ${index + 1} 个指标">${metricOptions(options, condition.key)}</select>
      <select data-filter="op" aria-label="第 ${index + 1} 个比较符号">${Object.entries(labels).map(([id, label]) => option(id, label, condition.op)).join("")}</select>
      <select data-filter="basis" aria-label="第 ${index + 1} 个参照值">
      ${option("median", "队内中位数 " + fmt(row?.statistics.median), basis)}
      ${option("target", hasTarget ? "个人目标值" : "无适用目标", basis, !hasTarget)}
      ${option("value", "自定数值", basis)}</select>
      ${basis === "value" ? `<input data-filter="value" type="number" step="any" aria-label="第 ${index + 1} 个数值" value="${e(condition.value)}" placeholder="${e(row?.unit || "数值")}">` : ""}
      ${action("remove", "删除")}
    </div>`;
  }

  function resultsHTML(result, print) {
    if (!result) return print ? "" : note("请选择指标并填写比较值。");
    const { missing, matched, valid, description } = result;
    const rate = valid ? `（${+(100 * matched.length / valid).toFixed(1)}%）` : "";
    const header = valid ? `${matched.length}/${valid} 人符合条件${rate}` : "暂无可共同比较的成绩";
    const rows = matched.map(({ person, results }) => `<tr><th scope="row">${e(person.name)}</th><td>${results.map(item => e(item.text)).join("，")}</td></tr>`);
    return `<p class="mb-training-rule">${e(description)}</p><p class="mb-training-count"><strong>${header}</strong>${missing.length ? " · " + missing.length + " 人缺少成绩或适用目标" : ""}</p>
      ${rows.length ? table(["运动员", "实际成绩"], rows) : ""}
      ${!print && missing.length ? `<details><summary>查看未纳入名单</summary>${note(missing.map(item => item.name).join("、"))}</details>` : ""}`;
  }
  function filterHTML(data, query, print) {
    if (!data.options.length) return "";
    if (print) return data.result ? `<article class="test-block"><div class="test-title"><h4>交叉筛选</h4></div>${resultsHTML(data.result, true)}</article>` : "";
    return `<details data-training-panel="filter" class="mb-training-panel no-print"${query ? " open" : ""}>
      <summary>交叉筛选${data.result ? " · " + data.result.matched.length + " 人符合" : ""}</summary>
      <div class="mb-training-actions">
      <select data-match aria-label="筛选关系">${option("all", "满足全部条件", query?.match || "all")}${option("any", "满足任一条件", query?.match)}</select>
      ${action("add", "添加条件")}${action("clear", "清空筛选")}</div>
      <div data-conditions></div><div data-filter-results aria-live="polite"></div>
      <div class="mb-training-actions" data-filter-actions>
        ${action("save-filter", "保存筛选结果")}
        <input data-group-name maxlength="48" placeholder="训练组名称" aria-label="筛选建组名称">
        <select data-group-role aria-label="建组用途">${option("extra", "补充训练", "extra")}${option("main", "主训练组")}</select>
        ${action("group-filter", "按结果建组")}
      </div>
      ${note("只统计各项均有可比成绩的队员。保存后，筛选结果随本次报告导出。按结果建组时沿用当前名单。")}
    </details>`;
  }

  function roleHTML(data, settings, print) {
    const section = data.strata;
    if (print && (!section || !settings?.include)) return "";
    if (!data.options.length) return "";
    const controls = print ? "" : `<div class="mb-training-actions no-print">
      <select data-position="field" aria-label="分层依据">${option("subdivision", "专项细分或位置", settings?.field || "subdivision")}${option("sport", "专项", settings?.field)}</select>
      <select data-position="key" aria-label="位置比较指标">${metricOptions(data.options, section?.metric.key)}</select>
      <label><input type="checkbox" data-position="include"${settings?.include ? " checked" : ""}>纳入打印和 PDF</label></div>`;
    const content = section ? positionTable(section, data.titles, print) : note("原指标的测量条件已变，请重新选择。");
    return print ? `<article class="test-block"><div class="test-title"><h4>专项与位置比较</h4></div>${content}</article>` :
      `<details class="mb-training-panel" data-training-panel="position"><summary>专项与位置比较</summary>${controls}${content}</details>`;
  }
  function positionTable(section, titles, print) {
    const { metric, groups, field } = section;
    const rows = groups.map(group => {
      const common = group.frequent.length && group.frequent.length <= 2
        ? group.frequent.map(id => titles.get(id) + " " + group.largest + " 人").join("、")
        : group.frequent.length ? "训练需求分散" : "—";
      const rank = [...group.values].sort((a, b) => (metric.row.direction === "lower" ? 1 : -1) * (a.value - b.value));
      const detail = !print && rank.length ? `<details><summary>组内成绩</summary>
        ${note(rank.map(({ value, person }) => person.name + " " + fmt(value)).join("、"))}</details>` : "";
      return `<tr><th scope="row">${e(group.label)}${detail}</th><td class="mb-training-numeric">${group.n}/${group.total}</td>
        <td class="mb-training-numeric">${fmt(group.median)}</td>
        <td class="mb-training-numeric">${group.n > 1 ? fmt(group.min) + "–" + fmt(group.max) : "—"}</td><td>${e(common)}</td></tr>`;
    });
    return `<p class="mb-training-rule">${e(metric.name)} · 全队中位数 ${fmt(metric.row.statistics.median)}（${metric.row.statistics.n} 人）</p>` +
      table([field === "sport" ? "专项" : "专项与位置", "有效/总人数", "中位数", "范围", "组内主要训练方向"], rows);
  }

  function groupHTML(group, print) {
    const { id, title, members, others, text } = group;
    if (print && !members.length && !others.length) return "";
    const names = roster => roster.map(person => {
      const item = [person.primary, ...arr(person.secondary)].find(finding => finding?.id === id);
      const side = /^iso_(neck|trunk)_/.test(id) ? sideName(item?.side).replace("侧", "向") : sideName(item?.side);
      const label = person.name + (side ? "（" + side + "）" : "");
      return print ? e(label) : `<button type="button" class="text-btn" data-member="${person.index}">${e(label)}</button>`;
    }).join("、");
    const heading = `${e(title)} · ${members.length ? "主训练 " + members.length + " 人" : others.length ? "补充训练 " + others.length + " 人" : "尚未分配"}`;
    const editor = print ? "" : `<details class="no-print mb-training-edit" data-training-panel="advice-${e(id)}"><summary>编辑训练建议</summary>
      <textarea rows="3" maxlength="800" aria-label="${e(title)}的训练建议" placeholder="填写练习、强度、组次及组间休息">${e(text)}</textarea>
      <div class="mb-training-actions">${action("advice", "保存建议")}${group.suggestion ? action("reset-advice", "恢复推荐练习") : ""}
      ${id.startsWith("custom_") ? action("delete-group", "撤销自建分组") : ""}</div></details>`;
    return `<article class="test-block mb-training-card" data-training-group="${e(id)}">
      <div class="test-title"><h4>${heading}</h4></div>
      ${members.length ? `<p class="mb-training-list">${names(members)}</p>` : ""}
      ${others.length ? `<p class="mb-training-list">${members.length ? "补充训练（" + others.length + " 人） · " : ""}${names(others)}</p>` : ""}
      ${text ? `<p class="mb-training-advice">${e(text)}</p>` : ""}${editor}</article>`;
  }

  function personHTML(data, index) {
    const person = data.people[index];
    if (!person) return "";
    const options = data.groups.map(group => option(group.id, group.title, person.main)).join("");
    const extras = data.groups.map(group =>
      `<label><input type="checkbox" data-supplement value="${e(group.id)}"${person.supplement.includes(group.id) ? " checked" : ""}${group.id === person.main ? " disabled" : ""}>${e(group.title)}</label>`).join("");
    const assessment = [person.primary, ...arr(person.secondary)].filter(Boolean);
    const memberEvidence = assessment.map(finding => `<p><strong>${e(finding.title)}</strong>　${e(finding.text)}</p>`).join("");
    const heading = person.missing ? "本次没有测试记录。" : !person.primary ? "尚无足够依据推荐主训练方向。" : "";
    return `${heading ? note(heading) : ""}${memberEvidence}
      ${unique([...arr(person.review), person.caution].filter(Boolean)).map(note).join("")}
      ${person.stale ? note("数据已更新，原调整待复核。当前显示按新成绩推荐的方向。") : ""}
      ${person.allowed && options ? `<div class="mb-training-actions"><label>主训练组 <select data-main>${option(empty, "暂不分组", person.main)}${options}</select></label></div>
        <fieldset class="mb-training-extra"><legend>补充训练</legend>${extras}</fieldset>
        <div class="mb-training-actions">${action("assign", "保存调整")}${person.manual || person.stale ? action("auto", "恢复自动推荐") : ""}</div>` : ""}`;
  }
  function assignmentsHTML(data) {
    return `<details class="mb-training-panel no-print" data-training-panel="members"><summary>分组依据与人员调整</summary>
      <div class="mb-training-actions">
        <select data-roster aria-label="查看运动员">${data.people.map(person =>
          option(person.index, person.name + " · " + (data.titles.get(person.main) || "待安排") + (person.manual ? "（已调整）" : ""), 0)).join("")}</select>
        <input data-new-name aria-label="新建训练组名称" maxlength="48" placeholder="训练组名称">
        ${action("new", "新建训练组")}
      </div><div data-person-details>${personHTML(data, 0)}</div></details>`;
  }

  function render(model, views = {}, print = false) {
    if (!model.training || model.analysisMode && model.analysisMode !== "single") return "";
    const data = plan(model, views), settings = views.training || {};
    const grouped = data.groups.map(group => groupHTML(group, print)).join("");
    const cross = filterHTML(data, settings.query, print), positions = roleHTML(data, settings.position, print);
    if (print && !grouped && !cross && !positions) return "";
    const pending = data.pending.map(person => person.name + (person.missing ? "（缺测）" : person.caution ? "（待复核）" : ""));
    const count = data.people.length - pending.length;
    const manualCheck = data.people.filter(person => person.stale).length;
    return `<details class="details-group team-details mb-training" data-pdf-section="teams" id="team-training" open>
      <summary>训练分组与专项分析</summary><div class="quality-group">
      ${!print || grouped ? `<p class="mb-training-count">主训练组已安排 ${count}/${data.people.length} 人，另有 ${data.people.filter(person => person.supplement.length).length} 人安排补充训练。</p>` : ""}
      ${manualCheck ? note(manualCheck + " 人原先的分组调整需复核，当前按新成绩推荐。") : ""}
      ${cross}${positions}${!print ? assignmentsHTML(data) : ""}
      <div class="mb-training-groups">${grouped}</div>
      ${pending.length && (!print || grouped) ? note("待安排 · " + pending.join("、")) : ""}
      ${!print ? '<div class="mb-training-notice" role="status" aria-live="polite"></div>' : ""}
      </div></details>`;
  }


  function bind(container, model, views, updateViews, options = {}) {
    const scope = container.querySelector("#team-training");
    if (!scope || !model.training || !scope.querySelector("[data-roster]")) return;
    const data = plan(model, views), settings = clone(views.training || {});
    const get = selector => scope.querySelector(selector);
    const roster = get("[data-roster]"), member = () => data.people[Number(roster.value)];
    const showPerson = () => { get("[data-person-details]").innerHTML = personHTML(data, Number(roster.value)); };
    const announce = (element, message) => {
      get(".mb-training-notice").textContent = message;
      if (element) { element.setCustomValidity(message); element.reportValidity(); element.focus(); }
    };
    const save = async () => {
      const panels = [...scope.querySelectorAll("[data-training-panel][open]")].map(node => node.dataset.trainingPanel);
      const selected = roster.value;
      const ok = await updateViews({ training: settings });
      const fresh = container.querySelector("#team-training");
      if (!fresh || !fresh.querySelector("[data-roster]")) return;
      fresh.querySelectorAll("[data-training-panel]").forEach(node => { node.open = panels.includes(node.dataset.trainingPanel); });
      const next = fresh.querySelector("[data-roster]");
      next.value = selected;
      next.dispatchEvent(new Event("change", { bubbles: true }));
      if (ok === false) fresh.querySelector(".mb-training-notice").textContent = "未能保存本次调整。";
    };
    const current = clone(settings.query || { match: "all", conditions: [] });
    const choose = () => data.options.find(item => !current.conditions.some(rule => rule.key === item.key)) || data.options[0];
    const add = () => {
      const selected = choose();
      if (selected) current.conditions.push({ key: selected.key, basis: "median", op: "lt" });
    };
    if (!current.conditions.length) add();
    const refreshResults = () => {
      if (!get("[data-conditions]")) return;
      const result = filter(data.people, data.options, current);
      get("[data-filter-results]").innerHTML = resultsHTML(result, false);
      get('[data-training-action="group-filter"]').disabled = !result?.matched.some(item => item.person.allowed);
      get('[data-training-action="save-filter"]').disabled = !result;
    };
    const refreshRows = () => {
      if (!get("[data-conditions]")) return;
      get("[data-conditions]").innerHTML = current.conditions.map((row, index) => conditionHTML(data.options, row, index)).join("");
      get('[data-training-action="add"]').disabled = current.conditions.length >= 8;
      refreshResults();
    };
    refreshRows();

    function override(person, change) {
      settings.overrides = arr(settings.overrides).filter(item => item.athleteId !== person.id);
      if (change) settings.overrides.push({ athleteId: person.id, basis: model.fingerprint, ...change });
    }
    function create(usingFilter) {
      const input = get(usingFilter ? "[data-group-name]" : "[data-new-name]"), title = str(input.value);
      if (!title || [...data.titles.values()].includes(title)) return announce(input, "请输入未使用的训练组名称。");
      const id = "custom_" + (root.crypto?.randomUUID?.() || hash([title, Date.now(), settings.custom?.length]));
      const result = usingFilter ? filter(data.people, data.options, current) : null;
      if (usingFilter) {
        if (!result?.matched.some(item => item.person.allowed)) return;
        const primary = get("[data-group-role]").value === "main";
        for (const { person } of result.matched) {
          if (!person.allowed) continue;
          const supplement = primary ? unique([person.main, ...person.supplement]).filter(value => value !== empty)
            : [...person.supplement, id];
          override(person, { main: primary ? id : person.main, supplement });
        }
        settings.query = current;
      }
      settings.custom = [...arr(settings.custom), { id, title }];
      return save();
    }
    function erase(id) {
      if (!id.startsWith("custom_")) return;
      settings.custom = arr(settings.custom).filter(group => group.id !== id);
      settings.advice = arr(settings.advice).filter(group => group.id !== id);
      for (const edit of arr(settings.overrides)) {
        if (edit.main === id) delete edit.main;
        edit.supplement = arr(edit.supplement).filter(item => item !== id);
      }
      return save();
    }
    scope.addEventListener("input", event => {
      const input = event.target;
      if (input.matches("[data-group-name],[data-new-name]")) input.setCustomValidity("");
      if (input.dataset.filter === "value") {
        const index = Number(input.closest("[data-training-condition]").dataset.trainingCondition);
        current.conditions[index].value = num(input.valueAsNumber);
        refreshResults();
      }
    }, options);
    scope.addEventListener("change", event => {
      const input = event.target;
      if (input === roster) return showPerson();
      if (input.matches("[data-match]")) {
        current.match = input.value;
        return refreshResults();
      }
      if (input.matches("[data-main]")) {
        scope.querySelectorAll("[data-supplement]").forEach(item => {
          item.disabled = item.value === input.value;
          if (item.disabled) item.checked = false;
        });
      }
      if (input.dataset.filter && input.dataset.filter !== "value") {
        const index = Number(input.closest("[data-training-condition]").dataset.trainingCondition);
        const condition = current.conditions[index];
        condition[input.dataset.filter] = input.value;
        if (input.dataset.filter === "key") { condition.basis = "median"; delete condition.value; }
        if (input.dataset.filter === "op") refreshResults();
        else refreshRows();
      }
      if (input.dataset.position) {
        const key = get('[data-position="key"]').value;
        if (!key) return;
        settings.position = { key, field: get('[data-position="field"]').value,
          include: get('[data-position="include"]').checked };
        return save();
      }
    }, options);
    scope.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      if (button.hasAttribute("data-member")) {
        roster.value = button.dataset.member;
        showPerson();
        roster.closest("details").open = true;
        roster.focus();
        return;
      }
      const card = button.closest("[data-training-group]"), id = card?.dataset.trainingGroup;
      switch (button.dataset.trainingAction) {
        case "add": add(); return refreshRows();
        case "remove": {
          const index = Number(button.closest("[data-training-condition]").dataset.trainingCondition);
          current.conditions.splice(index, 1);
          return refreshRows();
        }
        case "save-filter":
          if (!filter(data.people, data.options, current)) return;
          settings.query = current;
          return save();
        case "clear":
          delete settings.query;
          current.match = get("[data-match]").value = "all";
          current.conditions = [];
          refreshRows();
          return save();
        case "new": return create(false);
        case "group-filter": return create(true);
        case "assign":
          if (!member()?.allowed) return;
          override(member(), { main: get("[data-main]").value,
            supplement: [...scope.querySelectorAll("[data-supplement]:checked:not(:disabled)")].map(item => item.value) });
          return save();
        case "auto": override(member(), null); return save();
        case "advice":
        case "reset-advice":
          settings.advice = arr(settings.advice).filter(group => group.id !== id);
          if (button.dataset.trainingAction === "advice") settings.advice.push({ id, text: str(card.querySelector("textarea").value) });
          return save();
        case "delete-group":
          if (!button.dataset.confirm) {
            button.dataset.confirm = "yes";
            button.textContent = "确认撤销分组与建议";
            return;
          }
          return erase(id);
      }
    }, options);
  }
  root.MBTeamTraining = { capture, remap, metrics, filter, plan, render, bind, facts, lines };
})(typeof window !== "undefined" ? window : globalThis);

