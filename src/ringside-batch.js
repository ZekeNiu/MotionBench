(function (root) {
  "use strict";

  // The batch belongs to the frozen team document. A batch never writes a
  // narrative back to a live athlete or changes the active application record.
  const utf8 = new TextEncoder();
  const copy = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
  const labels = {missing: "缺测", empty: "待起草", review: "待审核", changed: "需复核", approved: "已确认"};
  const operations = {local: "生成离线摘要", ai: "生成 AI 草稿", pdf: "生成 PDF", html: "生成 HTML", coach: "合并教练报告"};
  const stem = value => String(value).replace(/[\x00-\x1f<>:"/\\|?*]/g, "_")
    .replace(/[ .]+$/g, "").slice(0, 68).replace(/[\uD800-\uDBFF]$/, "") || "报告";
  const label = item => item.kind === "team" ? "团队报告" : `${String(item.index+1).padStart(2,"0")} · ${item.name}`;
  const filename = (item, ext) => `${String(item.index+1).padStart(2,"0")}_${stem(item.name)}${item.person?.date ? "_" + stem(item.person.date) : ""}.${ext}`;
  const errorText = e => String(e?.message || e || "操作未完成").slice(0, 220);
  const sourceNarrative = item => (item.person ? item.person.record?.narrative : item.doc.narrative) || {};
  let checkClose;

  async function digest(data) {
    const bytes = await root.crypto.subtle.digest("SHA-256", utf8.encode(JSON.stringify(data)));
    return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
  }

  async function session(host) {
    const source = host.document;
    if (!source?.snapshot || [source.configuration?.analysisMode, source.snapshot.analysisMode].some(mode => mode && mode !== "single"))
      throw Error("请从单次团队报告进入批量审核。");
    const {batch, detailOpen, reportScroll, ...views} = source.views || {};
    const doc = copy({...source, views});
    const people = doc.snapshot.participants || doc.snapshot.people || [];
    // A changed snapshot requires a fresh check before the batch can be shared.
    const common = await digest([root.RingsideBuild?.version, doc.configuration, doc.snapshot.fingerprint,
      doc.snapshot.profile, doc.snapshot.catalog, people.map(p => [p.athleteId, p.recordId, p.name, p.record])]);
    const teamBasis = await digest([common, doc.title, doc.narrative, views]);
    const saved = new Map((batch?.version === 1 && Array.isArray(batch.entries) ? batch.entries : [])
      .filter(entry => typeof entry?.key === "string").map(entry => [entry.key, entry]));
    const rows = [null, ...people].map((person, i) => {
      const key = person ? JSON.stringify([person.athleteId, person.recordId]) : "team";
      const item = {doc, person, key, index: i-1, kind: person ? "person" : "team",
        name: person ? person.name || "未命名运动员" : "团队报告",
        missing: !!person && (!!person.missing || !person.record),
        basis: person ? common : teamBasis};
      const old = saved.get(key);
      const entry = old ? copy(old) : {key};
      if (typeof entry.text !== "string") delete entry.text;
      if (typeof entry.draft?.text !== "string") delete entry.draft;
      if (item.missing) return {...item, entry: {key}};
      return {...item, entry};
    });

    function status(row) {
      const {entry, basis} = row;
      if (row.missing) return "missing";
      if (entry.draft) return entry.draft.basis === basis ? "review" : "changed";
      if (entry.approved) return entry.approved === basis ? "approved" : "changed";
      if (entry.basis && entry.basis !== basis) return "changed";
      const source = sourceNarrative(row);
      return (entry.text ?? source.text ?? source.html ?? "").trim() ? "review" : "empty";
    }
    function material(row) {
      if (row.missing) throw Error("该运动员缺少本次测试记录。");
      const {entry, ...item} = row;
      const active = entry.draft || entry;
      return {...item, text: active.text ?? null, html: typeof active.html === "string" ? active.html : "",
        origin: active.origin || "source"};
    }
    async function commit(row, next) {
      const entries = rows.map(r => r === row ? next : r.entry).filter(entry => Object.keys(entry).length > 1);
      const ok = await host.save({version: 1, entries: copy(entries)});
      if (ok === false) throw Error("批次未保存。请重试。");
      row.entry = next;
    }
    async function draft(row, result, origin) {
      const text = typeof result === "string" ? result : result?.text;
      if (typeof text !== "string" || !text.trim()) throw Error("未生成有效正文。");
      const warnings = Array.isArray(result?.warnings) ? result.warnings.map(String) : [];
      const pending = {text: text.trim(), origin, basis: row.basis, warnings};
      if (origin === "manual" && typeof result?.html === "string") pending.html = result.html;
      return commit(row, {...row.entry, draft: pending});
    }
    async function approve(row) {
      if (row.missing) throw Error("缺测记录不能确认。");
      const {draft, ...original} = row.entry;
      const next = draft ? {key: row.key, text: draft.text, origin: draft.origin} : original;
      if (typeof draft?.html === "string") next.html = draft.html;
      return commit(row, {...next, basis: row.basis, approved: row.basis});
    }
    async function discard(row) {
      const {draft, ...original} = row.entry;
      return commit(row, original);
    }
    async function unapprove(row) {
      const {approved, ...rest} = row.entry;
      return commit(row, rest);
    }
    return {rows, status, material, draft, approve, discard, unapprove, reset: row => commit(row, {key:row.key})};
  }

  // Small ZIP32 writer with UTF-8 filenames. PDF data is already compressed.
  // Keep completed blobs instead of materializing another copy of the whole ZIP.
  const crcTable = Uint32Array.from({length: 256}, (_, v) => {
    for (let i = 0; i < 8; i++) v = (v >>> 1) ^ ((v & 1) ? 0xedb88320 : 0);
    return v >>> 0;
  });
  async function archive(files) {
    if (!files.length || files.length > 65535) throw Error("请将报告分批导出。");
    const bodies = [], directory = [], now = new Date();
    let offset = 0, directorySize = 0;
    for (const {name, body} of files) {
      const filename = utf8.encode(name), input = body instanceof Blob ? body : new Blob([body]);
      if (!input.size || input.size >= 0xffffffff || filename.length > 65535) throw Error("文件为空或过大，请分批导出。");
      let crc = -1;
      const bytes = new Uint8Array(await input.arrayBuffer());
      for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      let data = input, method = 0;
      if (name.endsWith(".html") && root.CompressionStream) {
        try {
          data = await new Response(input.stream().pipeThrough(new CompressionStream("deflate-raw"))).blob();
          method = 8;
        } catch { data = input; }
      }
      const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(8, method, true);
      local.setUint16(10, (now.getHours()<<11) | (now.getMinutes()<<5) | (now.getSeconds()>>1), true);
      local.setUint16(12, ((now.getFullYear()-1980)<<9) | ((now.getMonth()+1)<<5) | now.getDate(), true);
      local.setUint32(14, ~crc, true);
      local.setUint32(18, data.size, true);
      local.setUint32(22, input.size, true);
      local.setUint16(26, filename.length, true);
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
      entry.setUint32(42, offset, true);
      bodies.push(local, filename, data);
      directory.push(entry, filename);
      offset += 30 + filename.length + data.size;
      directorySize += 46 + filename.length;
      if (offset + directorySize + 22 >= 0xffffffff) throw Error("压缩包超过 4 GB，请减少每次导出的报告数。");
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...bodies, ...directory, end], {type: "application/zip"});
  }

  // This function is embedded in the offline coach copy. Only the selected
  // report is mounted, so SVG ids and print styles cannot affect other people.
  function switchReports() {
    const {reports, fragments} = JSON.parse(document.getElementById("report-data").textContent);
    const selector = document.querySelector("select"), frame = document.querySelector("iframe");
    reports.forEach(({name}, i) => selector.add(new Option(name, i)));
    function show() {
      const report = reports[selector.selectedIndex];
      frame.srcdoc = report.parts.map(part => typeof part === "number" ? fragments[part] : part).join("");
      frame.title = report.name;
      document.title = report.name + " · 运动表现测试报告";
    }
    selector.onchange = show;
    document.querySelector("button").onclick = () => frame.contentWindow.print();
    show();
  }
  function coachHTML(files) {
    const fragments = [], ids = new Map();
    // Reuse large identical styles, fonts and body images in the one-file copy.
    const reports = files.map(({label, body}) => ({
      name: label, parts: body.split(/(<style[^\x3e]*>[\s\S]*?<\/style>|data:[^;,"]{1,80};base64,[a-z0-9+/=]{256,})/gi)
        .map((part, i) => {
          if (!(i%2)) return part;
          if (!ids.has(part)) { ids.set(part, fragments.length); fragments.push(part); }
          return ids.get(part);
        })
    }));
    const data = JSON.stringify({reports, fragments}).replace(/</g, "\\u003c");
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>运动表现测试报告</title><style>
body{margin:0;height:100dvh;display:flex;flex-direction:column;color:#232427;background:#eeeff2;font:14px/1.5 ${root.RingsideReportAppearance?.fontFamily || "DengXian, sans-serif"}}
header{display:flex;gap:12px;align-items:center;padding:12px 4vw;background:white;border-bottom:1px solid #e7e7ea}
select,button{max-width:100%;min-width:0;font:inherit;padding:8px 12px;border:1px solid #d5d5da;border-radius:8px;color:inherit;background:white;cursor:pointer}
button{margin-left:auto;flex:none;border-color:#303238;background:#303238;color:white}
button:hover{background:#16171a;border-color:#16171a}
:focus-visible{outline:2px solid #303238;outline-offset:2px}
iframe{width:100%;flex:auto;border:0}
@media(max-width:760px){select,button{font-size:16px;min-height:44px}}
@media print{header{display:none}}
</style></head>
<body><header><select aria-label="选择报告"></select><button type="button">打印当前报告</button></header>
<iframe title="报告" sandbox="allow-same-origin allow-modals"></iframe><script type="application/json" id="report-data">${data}<\/script><script>(${switchReports.toString()})();<\/script></body></html>`;
  }

  function localText(item) {
    const model = item.doc.snapshot;
    if (item.kind === "team") return root.RingsideTeam.localText(model, item.doc.views);
    const period = root.RingsideComparison.prepareRecord(item.person.record,
      {mode: model.mode, profile: model.profile, catalog: model.catalog});
    if (!period.stats.validTests.size) throw Error("暂无可分析的测试结果。");
    return root.RingsideModel.localText(period.record);
  }

  function layout() {
    const button = (action, text, primary = false) =>
      `<button type="button" class="btn small${primary ? " primary" : ""}" data-batch="${action}">${text}</button>`;
    return `<header class="batch-header">
      <h2 id="batchTitle">批量审核与导出</h2><span class="batch-count"></span>${button("close", "关闭")}
    </header>
    <div class="batch-tools">
      <div>${button("local", "生成离线摘要")}${button("ai", "生成 AI 草稿")}${button("retry", "重试失败项")}${button("stop", "停止")}</div>
      <div><select class="batch-format" aria-label="批量导出格式">
        <option value="pdf">独立 PDF 压缩包</option><option value="html">独立 HTML 压缩包</option>
        <option value="coach">教练组汇总 HTML</option></select>${button("export", "导出已确认报告", true)}</div>
    </div>
    <div class="batch-body">
      <div class="batch-list">
        <div class="batch-choices"><label><input type="checkbox" data-all> 全选</label>
          <button type="button" class="text-btn" data-batch="approved">只选已确认</button>
          <button type="button" class="text-btn" data-batch="people">只选个人</button>
        </div>
        <div class="batch-rows" role="group" aria-label="报告名单"></div>
      </div>
      <div class="batch-review">
        <div class="batch-actions">
          <strong class="batch-subject"></strong>
          ${button("refresh", "重新预览")}${button("discard", "舍弃草稿")}${button("reset", "还原原文")}
          ${button("edit", "编辑正文")}${button("cancelEdit", "取消编辑")}${button("save", "保存并预览", true)}
          ${button("html", "当前 HTML")}${button("pdf", "当前 PDF")}${button("unapprove", "撤销确认")}
          ${button("approve", "确认并查看下一份", true)}
        </div>
        <p class="batch-review-note" role="status"></p>
        <iframe class="batch-frame" sandbox="" title="报告预览"></iframe>
        <div class="batch-editors" hidden>
          <label>数据解读<textarea class="batch-editor" name="interpretation" placeholder="填写数据解读"></textarea></label>
          <label>训练建议<textarea class="batch-editor" name="training" placeholder="填写训练建议"></textarea></label>
        </div>
      </div>
    </div>
    <footer class="batch-foot"><span class="batch-status" role="status" aria-live="polite"></span>
      <span>修改仅保存到本批次，原测试记录保持不变。</span></footer>`;
  }

  async function open(host) {
    const document = root.document;
    if (document.getElementById("batchDialog")) return;
    const model = await session(host);
    if (document.getElementById("batchDialog")) return;
    const {rows, status, material} = model;
    const dialog = document.createElement("dialog");
    dialog.id = "batchDialog";
    dialog.setAttribute("aria-labelledby", "batchTitle");
    dialog.innerHTML = layout();
    const $ = selector => dialog.querySelector(selector);
    const button = action => $(`[data-batch="${action}"]`);
    const list = $(".batch-rows"), frame = $(".batch-frame"), editors = $(".batch-editors");
    const interpretation = $('textarea[name="interpretation"]'), training = $('textarea[name="training"]');
    let original, sections;
    const changed = field => field.value !== field.defaultValue;
    const unsaved = () => editing && (changed(interpretation) || changed(training));
    function beginEditing() {
      const item = material(current);
      original = item.text === null ? sourceNarrative(current) : {text:item.text, html:item.html};
      sections = root.MBSections.split(original);
      for (const field of [interpretation, training]) {
        field.defaultValue = root.RingsideModel.htmlToText(sections[field.name]);
        field.value = field.defaultValue;
      }
      editing = true;
    }
    function editedNarrative() {
      // Reuse the original markup for the untouched section, including tables and lists.
      const html = field => changed(field) ? root.RingsideModel.textToHTML(field.value) : sections[field.name];
      return root.MBSections.merge(html(interpretation), html(training), original);
    }
    const available = rows.filter(row => !row.missing), chosen = new Set(available);
    const passed = row => status(row) === "approved";
    let current = rows[0], editing = false, busy = false, shown = false;
    let retry = null, controller = null;
    const failures = new Map();

    function message(text, error = false) {
      $(".batch-status").textContent = text;
      $(".batch-status").classList.toggle("batch-error", error);
    }
    function selected() { return available.filter(row => chosen.has(row)); }
    function update() {
      const locked = busy || editing;
      const all = $("[data-all]");
      all.checked = chosen.size === available.length;
      all.indeterminate = chosen.size > 0 && !all.checked;
      all.disabled = locked;
      $(".batch-count").textContent = `已确认 ${available.filter(passed).length} / ${available.length} 份 · 已选 ${chosen.size} 份`;
      $(".batch-format").disabled = locked;
      const before = list.scrollTop;
      const focus = list.contains(document.activeElement) && document.activeElement;
      list.innerHTML = rows.map((row, i) => {
        const state = status(row), disabled = row.missing || locked ? "disabled" : "";
        return `<div class="batch-row${current === row ? " current" : ""}">
          <input type="checkbox" aria-label="选择${escape(label(row))}" ${chosen.has(row) ? "checked" : ""} data-batch-check="${i}" ${disabled}>
          <button type="button" data-batch-row="${i}" aria-current="${current === row}" ${disabled}>
            <span>${escape(label(row))}<small>${escape(row.person?.date || "")}</small></span>
            <span class="batch-state" data-state="${state}">${labels[state]}</span>
            ${failures.has(row) ? `<small class="batch-error">${escape(failures.get(row))}</small>` : ""}
          </button></div>`;
      }).join("");
      list.scrollTop = before;
      if (!locked && focus) {
        const attr = focus.hasAttribute("data-batch-check") ? "data-batch-check" : "data-batch-row";
        $(`[${attr}="${focus.getAttribute(attr)}"]`)?.focus({preventScroll:true});
      }
      $(".batch-subject").textContent = label(current);
      $(".batch-review-note").textContent = [
        status(current) === "changed" && "报告依据有变化，请对照新结果复核正文。",
        current.entry.draft && ({ai: "AI 草稿", local: "离线草稿", manual: "编辑稿"})[current.entry.draft.origin],
        ...(Array.isArray(current.entry.draft?.warnings) ? current.entry.draft.warnings : [])
      ].filter(Boolean).join("　");
      for (const node of dialog.querySelectorAll("[data-batch]")) node.disabled = locked;
      button("close").disabled = busy;
      button("stop").hidden = !controller;
      button("stop").disabled = !controller || controller.signal.aborted;
      button("retry").hidden = !retry;
      button("refresh").hidden = editing || shown;
      button("edit").hidden = editing;
      button("save").hidden = button("cancelEdit").hidden = !editing;
      button("save").disabled = button("cancelEdit").disabled = busy;
      button("discard").hidden = editing || !current.entry.draft;
      button("reset").hidden = editing || !!current.entry.draft || current.entry.text == null;
      button("approve").hidden = editing || passed(current);
      button("approve").disabled = locked || !shown;
      button("unapprove").hidden = button("html").hidden = button("pdf").hidden = editing || !passed(current);
      const approved = selected().filter(passed);
      button("export").textContent = `导出已确认报告（${approved.length}）`;
      button("export").disabled = locked || !approved.length;
      const canDraft = selected().some(row => !passed(row) && !row.entry.draft);
      button("ai").disabled = locked || !canDraft || !host.ai;
      button("local").disabled = locked || !canDraft;
      frame.hidden = editing || !shown;
      editors.hidden = !editing;
      interpretation.disabled = training.disabled = busy;
    }
    async function renderHTML(row) {
      const content = await host.html(material(row));
      if (typeof content !== "string" || !content.trim()) throw Error("预览内容为空。");
      return content;
    }
    async function preview() {
      shown = false;
      update();
      const html = await renderHTML(current);
      frame.title = label(current);
      // The old frame can remain visible until the new document is parsed.
      // Do not allow the next person's approval during that interval.
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          frame.onload = null;
          reject(Error("预览未能打开，请重新预览。"));
        }, 30000);
        frame.onload = () => { clearTimeout(timer); frame.onload = null; resolve(); };
        frame.srcdoc = html;
      });
      shown = true;
    }
    async function output(action, files, single) {
      if (!files.length) return;
      if (action === "coach") {
        await host.download(coachHTML(files), "MotionBench_教练组汇总报告.html", "text/html;charset=utf-8");
      } else if (single) {
        await host.download(files[0].body, files[0].name, action === "html" ? "text/html;charset=utf-8" : "application/pdf");
      } else {
        const zip = await archive(files);
        if (!controller.signal.aborted) await host.download(zip, `MotionBench_${action.toUpperCase()}报告_${files.length}份.zip`, "application/zip");
      }
    }
    async function run(action, targets, single = false) {
      const generating = action === "local" || action === "ai";
      targets = targets.filter(row => generating ? !passed(row) && !row.entry.draft : passed(row));
      if (!targets.length) { message("当前选择没有可处理的报告。"); return; }
      if (action === "ai" && !root.confirm(`将把 ${targets.length} 份报告的测试和训练资料发送至已配置的 AI 服务，可能产生费用。请先确认备注中没有不宜发送的个人信息。继续生成？`)) return;
      if (action === "coach" && !root.confirm(`汇总文件将包含 ${targets.length} 份已确认报告，仅供教练组使用。继续导出？`)) return;
      controller = new AbortController();
      const {signal} = controller, files = [];
      retry = null;
      failures.clear();
      const failed = [];
      let done = 0;
      update();
      for (const [i, row] of targets.entries()) {
        if (signal.aborted) break;
        const progress = `${operations[action]} · ${i+1}/${targets.length} · ${label(row)}`;
        message(progress);
        try {
          const item = material(row);
          if (generating) {
            const result = action === "ai" ? await host.ai(item, signal) : await (host.local || localText)(item);
            if (signal.aborted) break;
            await model.draft(row, result, action);
          } else {
            const body = action === "pdf" ? await host.pdf(item, p => {
              if (p?.current && p?.total) message(`${progress} · 第 ${p.current}/${p.total} 页`);
            }) : await renderHTML(row);
            if (signal.aborted) break;
            if (action === "pdf" && (!(body instanceof Blob) || !body.size)) throw Error("没有生成有效 PDF。");
            files.push({label: label(item), name: filename(item, action), body});
          }
          done++;
        } catch (error) {
          if (signal.aborted) break;
          failed.push(row);
          failures.set(row, errorText(error));
        }
        update();
        await new Promise(resolve => root.setTimeout(resolve, 0));
      }
      if (failed.length) retry = {action, targets: action === "coach" ? targets : failed, single};
      const blocked = action === "coach" && failed.length;
      if (!generating && !blocked && !signal.aborted) {
        try { await output(action, files, single); }
        catch (error) { retry = {action, targets, single}; throw error; }
      }
      if (generating && targets.includes(current)) await preview();
      const summary = signal.aborted ? (generating ? `已停止，已保存 ${done} 份草稿。` : "已停止，本次未导出文件。") :
        blocked ? "汇总文件暂未导出，请重试失败项。" :
        generating ? `已保存 ${done} 份草稿，请逐份审核。` : `已生成 ${done} 份报告。`;
      message(summary + (failed.length ? ` ${failed.length} 份失败，详见名单。` : ""), !!failed.length);
    }

    async function act(task) {
      if (busy) return;
      busy = true;
      update();
      try { await task(); }
      catch (error) { message(errorText(error), true); }
      finally { busy = false; controller = null; update(); }
    }
    function beforeUnload(event) {
      if (unsaved()) { event.preventDefault(); event.returnValue = true; }
    }
    function close() {
      if (busy || (unsaved() && !root.confirm("放弃尚未保存的编辑内容？"))) return;
      checkClose = null;
      root.removeEventListener("beforeunload", beforeUnload);
      dialog.close();
      dialog.remove();
    }
    function select(predicate) {
      chosen.clear();
      for (const row of available) if (predicate(row)) chosen.add(row);
      update();
    }
    dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
    dialog.addEventListener("change", event => {
      const node = event.target;
      if (node.matches("[data-all]")) select(() => node.checked);
      if (node.matches("[data-batch-check]")) {
        const item = rows[Number(node.dataset.batchCheck)];
        if (node.checked) chosen.add(item); else chosen.delete(item);
        update();
      }
    });
    dialog.addEventListener("click", event => {
      const target = event.target.closest("button");
      if (!target || target.disabled) return;
      const action = target.dataset.batch;
      if (action === "close") return close();
      if (action === "stop") {
        controller?.abort();
        message("正在停止，已完成的草稿会保留。");
        return update();
      }
      if (action === "approved") return select(passed);
      if (action === "people") return select(row => row.kind === "person");
      act(async () => {
        if (target.hasAttribute("data-batch-row")) {
          current = rows[Number(target.dataset.batchRow)];
          message("逐份审核后，可一次导出所有已选且已确认的报告。");
          await preview();
          return;
        }
        switch (action) {
          case "edit":
            beginEditing();
            message("保存并预览后可确认，或舍弃草稿。");
            break;
          case "cancelEdit": editing = false; break;
          case "save":
            if (!unsaved()) { editing = false; message("正文未修改。"); break; }
            await model.draft(current, editedNarrative(), "manual");
            editing = false;
            await preview();
            message("编辑稿已保存，请核对预览。");
            break;
          case "refresh": await preview(); message("预览已更新。"); break;
          case "reset":
            if (!root.confirm("恢复本次团队测试记录中的原文？本批次的改写将被移除。")) return;
            await model.reset(current);
            await preview();
            message("已恢复原文，请重新审核。");
            break;
          case "discard":
            await model.discard(current);
            await preview();
            message("已舍弃草稿。");
            break;
          case "approve": {
            if (!shown) return;
            await model.approve(current);
            const i = rows.indexOf(current);
            const next = [...rows.slice(i+1), ...rows.slice(0,i)].find(row =>
              !row.missing && !passed(row) && chosen.has(row));
            if (next) {
              current = next;
              await preview();
              $(".batch-row.current")?.scrollIntoView({block: "nearest"});
            }
            message(next ? "上一份已确认。" : "已选报告审核完毕。");
            break;
          }
          case "unapprove": await model.unapprove(current); message("已撤销确认。"); break;
          case "local": case "ai": await run(action, selected()); break;
          case "pdf": case "html": await run(action, [current], true); break;
          case "export": await run($(".batch-format").value, selected()); break;
          case "retry": if (retry) await run(retry.action, retry.targets, retry.single); break;
        }
      }).then(() => { if (editing) interpretation.focus(); });
    });
    document.body.appendChild(dialog);
    update();
    dialog.showModal();
    checkClose = () => {
      if (busy) return {ok:false, reason:"批次正在处理，请等待完成或停止后再退出。"};
      if (unsaved()) return {ok:false, reason:"本批次的编辑尚未保存，请先保存或取消编辑。"};
      return {ok:true};
    };
    root.addEventListener("beforeunload", beforeUnload);
    message("批量起草会跳过已确认和已有草稿的报告。");
    await act(preview);
  }

  root.RingsideBatch = {open, desktopCloseStatus: () => checkClose?.() || {ok:true}};
  if (typeof module !== "undefined" && module.exports) module.exports = {session, filename, archive, coachHTML};
})(typeof window !== "undefined" ? window : globalThis);
