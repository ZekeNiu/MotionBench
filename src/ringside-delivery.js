(function (root) {
  "use strict";
  // Batch rendering is deliberately detached. Never switch the active record,
  // pull latest measurements or copy live editor DOM into a shareable file.
  const template = document.getElementById("reportView").cloneNode(true);
  const M = root.RingsideModel;
  const titleOf = doc => doc.views.reportTitle || doc.title || "团队测试报告";

  function individual(item) {
    const model = item.doc.snapshot, source = item.person?.record;
    if (!source || source.recordId !== item.person.recordId || source.athleteId !== item.person.athleteId)
      throw Error("本批次没有匹配的个人记录");
    return root.RingsideComparison.prepareRecord(source, {
      mode: model.mode, catalog: model.catalog,
      profile: root.RingsideTeam.profileForRecord(model.profile, source)
    });
  }

  function render(item, host, {showIntroductions = false} = {}) {
    const {doc, kind, text} = item, model = doc.snapshot;
    const view = template.cloneNode(true), find = id => view.querySelector("#" + id);
    root.RingsideReportAppearance.apply(view);
    view.hidden = false;
    view.removeAttribute("inert");
    view.removeAttribute("data-report-record-id");
    for (const attr of ["team", "teamOwner", "horizontal", "horizontalOwner", "longitudinal", "longitudinalOwner", "reportKind"])
      delete view.dataset[attr];
    let snapshot;
    if (kind === "team") {
      snapshot = {team:true, teamModel:model, teamViews:doc.views, teamTitle:titleOf(doc), narrative:doc.narrative};
      snapshot.reportTitle = snapshot.teamTitle;
      const out = root.RingsideTeamView.render(model, {views:doc.views, print:true, showIntroductions});
      view.dataset.team = "true";
      view.dataset.reportKind = "team";
      for (const [id,key] of Object.entries({microCards:"summary",bodyChart:"body",screenItems:"screenItems",
          radarChart:"overview",radarLegend:"legend",detailContent:"details",teamTrainingContent:"training"}))
        find(id).innerHTML = out[key] || "";
      find("referenceLabel").textContent = out.referenceLabel || "";
      find("screenPill").textContent = out.screenPill || "";
      find("directionMetrics").hidden = true;
    } else {
      find("teamTrainingContent").remove();
      const {record, report} = individual(item);
      snapshot = record;
      snapshot.reportTitle = item.name + " · " + (item.person.date || "") + " 运动表现测试报告";
      find("directionMetrics").hidden = false;
      host.fillSummary(report, find);
      find("detailContent").innerHTML = root.RingsideReport.render(report);
      const cards = root.MBAdvice.html(record.views.adviceCards);
      if (cards) {
        const node = find("adviceCardView") || document.createElement("div");
        node.id = "adviceCardView";
        node.dataset.pdfSection = "advice";
        node.innerHTML = cards;
        find("trainingView").after(node);
      }
    }
    find("reportTitle").textContent = snapshot.reportTitle;
    if (typeof text === "string") snapshot.narrative = {
      text, html: item.html ? M.sanitizeHTML(item.html) : M.textToHTML(text), origin:item.origin
    };
    const parts = root.MBSections.split(snapshot.narrative || {});
    find("narrativeView").innerHTML = parts.interpretation;
    find("trainingView").innerHTML = parts.training;
    find("aggMode").value = snapshot.mode || model.mode;
    // Expand data in a detached copy, but keep optional introductions on demand.
    view.querySelectorAll("details").forEach(d => d.open = !d.classList.contains("test-context"));
    return {snapshot,view};
  }

  function staticHTML(item, host) {
    const {view, snapshot} = render(item, host, {showIntroductions:true});
    view.querySelectorAll(".no-print,script,form,textarea,select,button,input,[contenteditable],iframe,object,embed").forEach(el => el.remove());
    for (const node of view.querySelectorAll("*")) {
      for (const attr of [...node.attributes]) if (/^on/i.test(attr.name) || /^(?:srcdoc|formaction)$/i.test(attr.name)) node.removeAttribute(attr.name);
    }
    const doc = document.implementation.createHTMLDocument(snapshot.reportTitle);
    const meta = doc.createElement("meta");
    meta.setAttribute("charset", "utf-8");
    doc.head.prepend(meta);
    doc.head.insertAdjacentHTML("beforeend", '<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">');
    // Only include the bundled stylesheet, never styles in an editor or draft.
    doc.head.append(document.head.querySelector("style").cloneNode(true));
    const style = doc.createElement("style");
    style.textContent = `
      body { margin:0; display:block!important; overflow:auto!important; }
      #reportView { display:block!important; box-sizing:border-box; }
      #reportView .table-wrap { overflow-x:auto; }
      @media screen {
        body { background:var(--bg); }
        #reportView {
          width:calc(100% - 2 * var(--workspace-gap)); max-width:1300px;
          margin:var(--workspace-gap) auto; min-height:calc(100dvh - 2 * var(--workspace-gap));
          padding:clamp(24px,2.5vw,36px); background:var(--surface);
          border-radius:var(--workspace-radius); box-shadow:var(--shadow-workspace);
        }
      }
      @media screen and (max-width:700px) {
        #reportView { padding:16px; box-shadow:none; }
      }
      @media print {
        #reportView { padding:0; margin:0; width:100%; max-width:none; border-radius:0; box-shadow:none; }
      }`;
    doc.head.append(style);
    doc.body.append(view);
    return "<!doctype html>\n" + doc.documentElement.outerHTML;
  }

  // A batch AI operation uses the same connection, validation and limits as the
  // individual editor. No request occurs while opening, editing or exporting.
  async function draft(item, signal, host) {
    const connection = await host.configuredAI(true);
    const period = item.person ? individual(item) : null;
    const data = period ? host.individualFacts(period.record) :
      root.RingsideTeam.facts(item.doc.snapshot, item.doc.views);
    const privacy = root.MBTeamPrivacy.prepare(data);
    const messages = host.aiMessages(period ? "personal" : "team", privacy.data);
    const abort = new AbortController(), cancel = () => abort.abort();
    if (signal.aborted) throw new DOMException("已停止", "AbortError");
    signal.addEventListener("abort", cancel, {once:true});
    try {
      for (let pass = 0; pass < 2; pass++) {
        const json = await host.request("/chat/completions", {model:connection.model, messages, stream:false}, abort, 300000, connection);
        const choice = json.choices?.[0], content = choice?.message?.content;
        if (choice?.finish_reason === "length") throw Error("返回的正文被截断，请重试");
        const text = root.RingsideInterventions.validateAI(Array.isArray(content) ? content.map(x => x.text || "").join("\n") : content);
        await document.fonts.ready;
        if (root.RingsidePDF.measureNarrative(M.textToHTML(privacy.restore(text))) <= 2) {
          return {text:privacy.restore(text),warnings:period ? root.MBAdvice.audit(text, period.record, period.stats) : []};
        }
        messages.push({role:"assistant",content:text}, {role:"user",content:"请精简到两页 A4 以内，保留关键依据、训练优先级、侧别、剂量和进阶条件，不安排复测。"});
      }
      throw Error("正文超过两页，请调整建议后重试");
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }

  async function open(host) {
    const {team} = host, doc = team.document();
    if (!doc || !team.active()) throw Error("请先打开单次团队报告");
    return root.RingsideBatch.open({
      document:doc,
      async save(batch) {
        if (doc !== team.document() || !team.active()) throw Error("报告已切换，请重新打开本批次");
        const old = doc.views.batch;
        team.setViews({batch});
        try {
          if (!await team.save() || doc !== team.document()) throw Error("批次保存失败，请重试");
          return true;
        } catch (err) {
          if (old === undefined) delete doc.views.batch;
          else doc.views.batch = old;
          throw err;
        }
      },
      html: item => staticHTML(item,host),
      pdf(item,onProgress) {
        const {snapshot,view} = render(item,host);
        return root.RingsidePDF.build(snapshot,view,{onProgress});
      },
      ai: (item,signal) => draft(item,signal,host),
      local: item => item.person ? M.localText(individual(item).record) :
        root.RingsideTeam.localText(item.doc.snapshot, item.doc.views),
      download:host.download
    });
  }
  root.MBDelivery = Object.freeze({open});
})(window);
