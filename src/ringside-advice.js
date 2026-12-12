// Training cards are a presentation preference on one record. They never
// change the athlete's measurements, grade, free text or AI request history.
(function (root) {
  "use strict";
  const fields = {
    exercise: "动作名称", goal: "训练目标", side: "侧别", load: "强度", dose: "组次或时长",
    rest: "休息", frequency: "频率与课次", execution: "动作要点", progression: "进阶或减量条件",
  };
  const keys = Object.keys(fields);
  const esc = value => String(value ?? "").replace(/[&<>"']/g,
    c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  function normalize(input) {
    return (Array.isArray(input) ? input : []).filter(card => card && typeof card === "object" && !Array.isArray(card))
      .map(card => {
        const entry = Object.fromEntries(keys.map(k => [k, typeof card[k] === "string" ? card[k] : ""]));
        // Preserve a previous version's field across edits, without showing or generating it.
        if (typeof card.retest === "string" && card.retest) entry.retest = card.retest;
        return entry;
      });
  }
  const ranges = a => a.repsMin === a.repsMax ? a.repsMin : a.repsMin + "–" + a.repsMax;
  function fromPlan(plan) {
    const result = [];
    for (const item of plan?.items || []) for (const a of item.actions || []) {
      if (a.weekly === 0 || !a.exercise) continue;
      if (a.dose) {
        const {retest, ...action} = a;
        result.push({...action, frequency: a.weekly ? "每周 " + a.weekly + " 次" : ""});
        continue;
      }
      const interval = a.exercise === "直线间歇跑";
      result.push({
        goal: a.goal || item.title, exercise: a.exercise, side: a.side || "", load: a.load,
        dose: `${a.sets} 组 × ${ranges(a)} 次` + (a.holdSec ? `，每次 ${a.holdSec} 秒` : ""),
        rest: interval ? `次间 ${a.restSec} 秒，组间 3 分钟` : `${a.restSec} 秒`,
        frequency: a.weekly ? `每周 ${a.weekly} 次` : "",
        execution: a.execution || item.note,
        progression: interval ? a.progression.replace(/^组间休息3分钟。/, "") : a.progression,
      });
    }
    return normalize(result);
  }

  function suggestion(id) {
    const card = root.RingsideInterventions?.suggestion(id);
    return card ? normalize([card])[0] : null;
  }

  // Unrecognized prose stays in the original editor. Do not fill missing
  // fields from a generic recommendation or guess a dose from a test value.
  function parseDraft(source) {
    const rows = [], labels = [
      ["goal", /^(?:目标|目的|训练目标|训练目的)/],
      ["side", /^侧别/], ["load", /^(?:强度|负荷|重量)/],
      ["dose", /^(?:单次组次|组次|次数|时长|训练量)/],
      ["rest", /^(?:组间休息|休息|间歇|组间恢复|恢复时间)/],
      ["frequency", /^(?:频率|周频率|课次)/],
      ["execution", /^(?:执行要点|动作要点|要点)/],
      ["progression", /^(?:进阶(?:条件)?|减量条件)/],
    ];
    const training = root.RingsideInterventions.withoutRetestPlans(String(source || ""));
    for (const line of training.split(/\r?\n/)) {
      const match = line.trim().replace(/^(?:[-•●▪*]\s+|\d+[.)、]\s*)/, "").replace(/\*\*/g, "")
        .match(/^(?:动作[：:]\s*)?([^：:。；;]{1,46})[：:]\s*(.+)$/);
      if (!match) continue;
      const name = match[1].trim(), side = name.match(/[（(](左侧|右侧|左向|右向|双侧|左右均练)[）)]$/);
      const card = {exercise: side ? name.slice(0, -side[0].length).trim() : name, side: side?.[1] || ""};
      if (!card.exercise || /^(?:主要发现|建议|训练安排|训练建议|执行建议|注意|复测|周计划|示例|目标|强度|组次|训练优先级)$/.test(card.exercise)) continue;
      const chunks = match[2].replace(/，(?=每周)/g, "；").split(/[；;｜]/);
      for (const chunk of chunks) {
        let v = chunk.trim();
        if (!v) continue;
        const label = labels.find(([, pat]) => pat.test(v));
        let key = label?.[0];
        if (label) v = v.replace(label[1], "").replace(/^[\s:：]+/, "");
        if (!key) {
          if (/^每周/.test(v)) key = "frequency";
          else if (/^\d+(?:\s*[-–~至]\s*\d+)?\s*组/.test(v)) key = "dose";
          else if (/^(自重|徒手|RPE|RIR|轻阻力|自我阻力|\d+(?:\.\d+)?\s*(?:kg|%|m\/s))/i.test(v)) key = "load";
          else key = "execution";
        }
        if (key === "frequency" && v.includes("。")) {
          const [first, ...rest] = v.split("。");
          v = first;
          if (rest.join("")) card.progression = rest.join("。");
        }
        if (v) card[key] = [card[key], v].filter(Boolean).join("，");
      }
      if (card.dose && (card.load || card.rest) && /\d/.test(card.dose)) rows.push(card);
    }
    return normalize(rows);
  }

  function html(cards) {
    const entries = normalize(cards).filter(card => card.exercise.trim());
    if (!entries.length) return "";
    return "<h3>训练动作</h3>" + entries.map(card => {
      const title = [card.exercise, card.side].filter(Boolean).join(" · ");
      const detail = ["load", "dose", "rest", "frequency"].filter(k => card[k])
        .map(k => `<span><b>${fields[k]}</b> ${esc(card[k])}</span>`).join("");
      const notes = ["execution", "progression"].filter(k => card[k])
        .map(k => `<p><b>${fields[k]}</b> ${esc(card[k])}</p>`).join("");
      return `<article class="advice-card" data-pdf-atomic><h4>${esc(title)}</h4>` +
        (card.goal ? `<p class="advice-goal">${esc(card.goal)}</p>` : "") +
        (detail ? `<p class="advice-dose">${detail}</p>` : "") + notes + "</article>";
    }).join("");
  }

  // Check explicit, current, single-person claims. Ambiguous phrases,
  // planned loads and historical comparisons are never treated as readings.
  function audit(source, record, stats) {
    if (!record || !source) return [];
    const s = stats || root.RingsideModel.stats(record);
    const assessment = root.MBAssessment?.analyze(record, s);
    const warnings = new Set(), values = s.values || {};
    const note = message => warnings.add(message);
    const compact = String(source).replace(/\*\*/g, "").replace(/\s+(?=\S)/g, w => /\n/.test(w) ? "\n" : "")
      .replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1");
    const compare = (label, literal, unit, actual, actualUnit) => {
      if (!Number.isFinite(actual)) return note(label + "缺少有效成绩，请核对正文中的数值。");
      const places = (literal.split(".")[1] || "").length;
      const mismatch = unit.toLowerCase() !== actualUnit.toLowerCase()
        || Math.abs(Number(literal) - actual) > .5 * 10 ** -places + 1e-9;
      if (mismatch) note(`${label}写为 ${literal} ${unit}，本次记录为 ${Number(actual.toFixed(4))} ${actualUnit}。`.replace(/ +([，。])/g, "$1"));
    };
    const metrics = [
      [/(?:CMJ|反向纵跳)(?:的)?(?:垂直)?(?:跳跃高度|高度)?/i, "cmj_height", "反向纵跳跳跃高度", "cm"],
      [/(?:SJ|静蹲跳)(?:的)?(?:垂直)?(?:跳跃高度|高度)?/i, "sj_height", "静蹲跳跳跃高度", "cm"],
      [/(?:IMTP|等长拉|等长大腿中部拉|等长中大腿拉)(?:的)?相对峰值力/i, "imtp_relative_force", "等长拉相对峰值力", "N/kg"],
      [/(?:IMTP|等长拉|等长大腿中部拉|等长中大腿拉)(?:的)?(?:绝对)?峰值力/i, "imtp_peak_force", "等长拉峰值力", record.imtpConfig?.unit || "N"],
      [/(?:MAS|最大有氧速度)/i, "mas_speed", "最大有氧速度", "m/s"],
      [/(?:MSS|最大冲刺速度)/i, "mss_speed", "最大冲刺速度", "m/s"],
      [/(?:DSI|动态力量指数)/i, "dsi", "动态力量指数", "", s.raw?.dsi],
      [/(?:EUR|离心利用率)/i, "eur", "离心利用率", "", s.raw?.eur],
    ];
    for (const row of s.imtpTimeResults || []) {
      if (row.kind !== "rfd" || !Number.isFinite(row.timeMs)) continue;
      metrics.push([new RegExp(`(?:IMTP|等长拉)0[-—–~至]${row.timeMs}(?:ms|毫秒)(?:RFD|力发展率)`, "i"),
        row.id, row.name, row.unit, row.value]);
    }
    for (const [pattern, id, label, unit, derived] of metrics) {
      const matcher = new RegExp(`(?<![A-Za-z])${pattern.source}(?:为|是|仅|达到|约为|=|：|:)?(-?\\d+(?:\\.\\d+)?)(N/kg|N/s|kgf|N|cm|m/s|km/h|%|厘米|米/秒|牛)?(?![A-Za-z\\d./])`, "gi");
      for (const hit of compact.matchAll(matcher)) {
        if (id === "cmj_height" && /(?:单腿|单脚|左侧|右侧|左腿|右腿|SL-?)$/i.test(compact.slice(0, hit.index))) continue;
        if (/参考|上次|此前|队内|上一|目标|预期|预计|估计|以往|历史|个人最佳|分组|均值|中位数|计划/.test(compact.slice(Math.max(0, hit.index - 9), hit.index))) continue;
        const shownUnit = (hit[2] || "").replace("厘米","cm").replace("米/秒","m/s").replace("牛","N");
        if (unit && !shownUnit) continue;
        const actual = derived === undefined ? values[id] : derived;
        compare(label, hit[1], shownUnit, actual, unit);
        // A goal and a population reference may be different. Only compare
        // explicitly named targets with a compatible enabled target.
        const tail = compact.slice(hit.index + hit[0].length);
        const goal = tail.match(/^[，,]?(高于|低于|等于)(?:本次|设定的)?目标(?:值)?(?:(\d+(?:\.\d+)?)(N\/kg|N\/s|kgf|N|cm|m\/s|km\/h|%)?)?/i);
        if (!goal || !Number.isFinite(actual)) continue;
        const row = s.evaluationResults?.find(r => r.metricId === id && r.targetApplicable && Number.isFinite(r.target));
        if (!row) { note(label + "未匹配有效目标值，请核对目标比较。"); continue; }
        if (row.unit !== unit) continue;
        if (goal[2]) compare(label + "目标", goal[2], goal[3] || unit, row.target, unit);
        const relationship = actual > row.target ? "高于" : actual < row.target ? "低于" : "等于";
        if (relationship !== goal[1]) note(label + "实际" + relationship + "目标值，请核对比较方向。");
      }
    }
    for (const row of s.isoAnalyses || []) {
      if (!row.paired || !row.sides?.some(x => x.value != null)) continue;
      const label = root.RingsideModel.REG[row.region] + row.direction;
      const names = [label, label.replace(/^([髋膝肩肘])/, "$1关节")];
      if (row.id === "iso_knee_extension") names.push("伸膝","膝伸");
      if (row.id === "iso_knee_flexion") names.push("屈膝","膝屈");
      const movement = names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      const pattern = new RegExp(`([左右])(?:侧|向)?(?:等长)?(?:${movement})(?:等长)?(?:峰值力|力量)?(?:为|是|仅|：|:)?(?:(\\d+(?:\\.\\d+)?)(N|kgf)(?![/\\w])|(较弱|较低|低于对侧|低于另一侧|为弱侧|比对侧低))`, "gi");
      for (const hit of compact.matchAll(pattern)) {
        if (/上次|目标|预计|参考/.test(compact.slice(Math.max(0, hit.index - 6), hit.index))) continue;
        const left = hit[1] === "左";
        if (hit[2]) compare(hit[1] + "侧" + label, hit[2], hit[3], left ? row.left : row.right, row.unit || "N");
        else if (row.left == null || row.right == null) note(label + "有一侧缺测，无法判断较弱侧。");
        else if (row.weakSide !== (left ? "L" : "R")) {
          note(label + (row.weakSide ? "实测" + (row.weakSide === "L" ? "左" : "右") + "侧较低，请核对侧别。" : "两侧实测值相同，请核对较弱侧的表述。"));
        }
      }
    }
    const focus = assessment?.primary;
    const paired = [focus, ...(assessment?.secondary || []), ...(assessment?.observations || [])]
      .filter(item => item?.id === "singleLegJump" || item?.id === "hamstringEccentric");
    for (const hit of compact.matchAll(/([左右])(?:侧)?(单腿(?:反向)?纵跳(?:的)?(?:跳跃高度|峰值功率|相对峰值功率)?|腘绳肌离心峰值力)(?:是|为|：|:)?(\d+(?:\.\d+)?)(W\/kg|W|N\/kg|N|kgf|cm|mm|m)(?![A-Za-z/])/gi)) {
      if (/上次|目标|预计|参考/.test(compact.slice(Math.max(0, hit.index - 6), hit.index))) continue;
      const side = hit[1] === "左" ? "left" : "right";
      const name = hit[2].includes("功率") ? "峰值功率" : hit[2].includes("纵跳") ? "跳跃高度" : "离心峰值力";
      const expected = paired.flatMap(x => x.evidence).find(m => m.side === side && m.label.includes(name) && m.unit !== "%");
      if (expected) compare(hit[1] + "侧" + hit[2], hit[3], hit[4], expected.value, expected.unit);
    }
    if (focus && root.MBAssessment.directions) {
      for (const direction of Object.values(root.MBAssessment.directions)) {
        if (direction !== focus.title && ["首要训练方向为","首要方向是","最先发展","首要目标是","第一优先级为"].some(prefix => compact.includes(prefix + direction))) {
          note(`正文优先安排${direction}，根据本次测试结果，可优先发展${focus.title}。请核对取舍。`);
        }
      }
    }
    if (/跳高(?:度)?(?=为|是|仅|达到|偏低|不足|下降|上升|\d+(?:\.\d+)?cm)/.test(compact)) note("纵跳测试的高度请写为“跳跃高度”。");
    if (s.qualityIssues?.some(issue => issue.testId === "imtp" && !issue.id?.includes("baseline_missing")) &&
        /等长拉|IMTP|动态力量指数|DSI/i.test(compact)) note("等长拉测量待复核，请核对基于该结果的结论。");
    return [...warnings];
  }

  const byId = id => root.document.getElementById(id);
  let current = null, editorKey = "", previewStop;
  function reviewHTML(issues) {
    return issues.length ? "<b>请核对</b><ul>" + issues.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "";
  }
  function preview(record) {
    previewStop?.();
    const area = byId("aiPreview");
    if (!area || !record) return;
    const panel = root.document.createElement("aside");
    panel.id = "adviceAudit";
    panel.className = "advice-audit operation-ui no-print";
    panel.setAttribute("aria-live", "polite");
    area.before(panel);
    const stats = root.RingsideModel.stats(record);
    let timer;
    const check = () => {
      panel.innerHTML = reviewHTML(audit(area.innerText || area.textContent, record, stats));
      panel.hidden = !panel.innerHTML;
    };
    const onEdit = () => {clearTimeout(timer); timer = setTimeout(check, 220);};
    previewStop = () => {clearTimeout(timer); area.removeEventListener("input", onEdit); panel.remove(); previewStop = null;};
    area.addEventListener("input", onEdit);
    check();
  }
  function cardEditor(card, index, total) {
    const button = (op, label, disabled) =>
      `<button type="button" class="btn small" data-advice-op="${op}"${disabled ? " disabled" : ""}>${label}</button>`;
    const controls = keys.map(k => {
      const long = ["execution", "progression"].includes(k);
      const attrs = `data-advice-field="${k}" autocomplete="off"`;
      return `<label class="advice-${k}">${fields[k]}` + (long
        ? `<textarea ${attrs} rows="2">${esc(card[k])}</textarea>`
        : `<input type="text" ${attrs} value="${esc(card[k])}">`) + "</label>";
    }).join("");
    return `<article data-advice-index="${index}" class="advice-edit-card">
      <div class="advice-bar"><b>练习 ${index + 1}</b><div>
      ${button("replace","替换动作")}${button("up","上移",index===0)}${button("down","下移",index+1===total)}${button("remove","删除")}
      </div></div><div class="advice-inputs">${controls}</div></article>`;
  }
  function renderCards() {
    const view = byId("adviceCardView");
    if (!view) return;
    view.innerHTML = html(current?.cards);
    view.hidden = !view.innerHTML;
  }
  function drawEditor(focusIndex) {
    const box = byId("adviceEditor");
    const cards = current.cards;
    box.innerHTML = `<div class="advice-bar"><h3>训练动作</h3><div>
      <button type="button" class="btn small" data-advice-op="local">从离线建议选取</button>
      <button type="button" class="btn small" data-advice-op="draft">从正文提取</button>
      <button type="button" class="btn small primary" data-advice-op="add">添加动作</button>
      </div></div>
      <p class="note">填写动作名称后，训练卡会显示在报告正文下方。提取动作会保留原文，请核对重复内容。</p>
      <div class="advice-options" hidden></div><div class="advice-feedback" role="status"></div>` +
      cards.map((card, i) => cardEditor(card, i, cards.length)).join("");
    if (focusIndex != null) box.querySelector(`[data-advice-index="${focusIndex}"] input`)?.focus();
  }
  function update(next, focusIndex, redraw = true) {
    current.cards = next;
    editorKey = JSON.stringify([current.record?.recordId, next]);
    current.onChange?.(normalize(next));
    renderCards();
    if (redraw) drawEditor(focusIndex);
  }
  function editField(event) {
    const field = event.target.dataset.adviceField;
    if (!current || !keys.includes(field)) return;
    const index = Number(event.target.closest("[data-advice-index]").dataset.adviceIndex);
    const next = [...current.cards];
    next[index] = {...next[index], [field]: event.target.value};
    update(next, null, false);
  }
  function showPicker(op, index, button) {
    const picker = byId("adviceEditor").querySelector(".advice-options");
    const {record, narrative} = current;
    let options, intro;
    if (op === "draft") {
      // The parent may defer rendering while a coach types. The visible
      // editor is authoritative if extraction follows an edit immediately.
      options = parseDraft(byId("trainingEditor")?.innerText?.trim() || byId("interpEditor")?.innerText || narrative?.text);
      intro = "选择正文中要添加的动作";
    } else {
      const plan = root.RingsideInterventions.build(record);
      options = fromPlan(plan);
      if (op === "replace") {
        const blocked = root.RingsideInterventions.needsReview(record) ||
          plan.items.some(x => x.id === "pain" || x.id === "quality") || root.Calc.num(plan.context.weeklySessions) === 0;
        if (!blocked) {
          const ids = new Set([...Object.keys(root.MBAssessment?.directions || {}), ...root.RingsideModel.isoRows().map(r => r.id)]);
          for (const id of ids) {
            const option = suggestion(id);
            if (option && !options.some(x => x.exercise === option.exercise)) options.push(option);
          }
        }
      }
      intro = op === "replace" ? `将替换练习 ${index+1} 的动作、剂量和说明，请核对负荷及侧别。` : "选择本次离线建议中的动作";
    }
    picker.hidden = false;
    button.closest(".advice-edit-card")?.prepend(picker);
    if (op !== "replace") byId("adviceEditor").querySelector(".advice-feedback").before(picker);
    const message = op === "draft" ? "未识别出包含组次和强度或休息时间的动作，可手动添加。" : "暂无适合自动填入的练习，可直接编辑各项内容。";
    picker.innerHTML = `<div class="advice-bar"><b>${esc(options.length ? intro : message)}</b><button type="button" class="btn small" data-advice-dismiss>关闭</button></div>`
      + options.map((a,i) => `<button type="button" class="btn small" data-advice-choice="${i}"><strong>${esc([a.exercise,a.side].filter(Boolean).join(" · "))}</strong><span>${esc([a.goal,a.load,a.dose,a.rest].filter(Boolean).join(" · "))}</span></button>`).join("");
    picker.onclick = e => {
      if (e.target.closest("[data-advice-dismiss]")) { picker.hidden = true; button.focus(); return; }
      const choice = e.target.closest("[data-advice-choice]");
      if (!choice || !current) return;
      const card = options[Number(choice.dataset.adviceChoice)];
      const next = [...current.cards];
      if (op === "replace") {
        if (next[index].exercise && !root.confirm("替换当前动作及其剂量、动作要点和进阶条件？")) return;
        next[index] = card;
      } else {
        if (next.some(x => x.exercise === card.exercise && x.side === card.side) && !root.confirm("已存在同名同侧练习，仍要添加？")) return;
        next.push(card);
      }
      update(next, op === "replace" ? index : next.length - 1);
    };
    (picker.querySelector("[data-advice-choice]") || picker.querySelector("[data-advice-dismiss]")).focus();
  }
  function handleClick(event) {
    const button = event.target.closest("[data-advice-op]");
    if (!current || !button) return;
    const op = button.dataset.adviceOp, next = [...current.cards];
    const index = Number(button.closest("[data-advice-index]")?.dataset.adviceIndex);
    if (op === "add") return update(next.concat(normalize([{}])), next.length);
    if (["draft", "local", "replace"].includes(op)) return showPicker(op, index, button);
    if (!next[index]) return;
    if (op === "remove") {
      if (Object.values(next[index]).some(Boolean) && !root.confirm("删除此练习及其剂量和说明？")) return;
      next.splice(index, 1); update(next, Math.min(index, next.length - 1)); return;
    }
    const to = index + (op === "up" ? -1 : 1);
    if (!next[to]) return;
    [next[index], next[to]] = [next[to], next[index]];
    update(next, to);
  }
  function mount(context) {
    if (!root.document) return;
    const editor = byId("narrativeEditorPanel"), text = byId("trainingView");
    if (!context?.record || !editor || !text) {
      byId("adviceEditor")?.remove(); byId("adviceCardView")?.remove();
      current = null; editorKey = ""; return;
    }
    const cards = normalize(context.cards ?? context.record.views?.adviceCards);
    current = {...context, cards};
    let box = byId("adviceEditor");
    if (!box) {
      box = root.document.createElement("section");
      box.id = "adviceEditor"; box.className = "operation-ui no-print";
      box.addEventListener("input", editField); box.addEventListener("click", handleClick);
      editor.append(box); editorKey = "";
    }
    if (!byId("adviceCardView")) {
      const view = root.document.createElement("section");
      view.id = "adviceCardView"; view.dataset.pdfSection = "advice";
      text.after(view);
    }
    const key = JSON.stringify([context.record.recordId, cards]);
    if (editorKey !== key) {editorKey = key; drawEditor();}
    renderCards();
  }
  root.MBAdvice = Object.freeze({normalize, fromPlan, suggestion, parseDraft, audit, html, mount, preview});
})(typeof window !== "undefined" ? window : globalThis);
