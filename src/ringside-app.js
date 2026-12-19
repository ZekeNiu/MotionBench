(function () {
  "use strict";
  const M = window.RingsideModel,
    T = window.RingsideTests,
    V = window.RingsideViz,
    $ = (id) => document.getElementById(id);
  const E = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const N = Calc.num,
    F = (x, d = 1) =>
      N(x) === null
        ? "—"
        : Number(x).toLocaleString("zh-CN", {
            minimumFractionDigits: d,
            maximumFractionDigits: d,
          });
  const uid = () =>
      crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2),
    now = () => new Date().toISOString();
  const copy = (x) => JSON.parse(JSON.stringify(x)),
    today = () =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
  const storageKey = "ringside-library-v2:" + location.pathname,
    legacyKey = "ringside-local-v1:" + location.pathname;
  let library,
    state,
    repository,
    saveSequence = 0,
    pendingSaves = 0,
    libraryTransferActive = false,
    selectionSequence = 0,
    entryReturn = null,
    entrySession = null,
    entryTab = "athlete",
    entryWorkflowPending = false,
    settingsTab = "definitions",
    selectedDef = "cmj_height",
    isoFilter = "all",
    saveTimer,
    priorFocus,
    pendingAI = null,
    job = null,
    jobSequence = 0,
    key = "",
    apiURL = "https://api.apikey.fan",
    model = "";
  let aiStatus = { kind: "idle" }, aiTicker;
  let aiConfig = null, aiDirty = false, aiBusy = false, aiConfigLoad = null, aiEditSequence = 0;
  let desktopUpdate = null, desktopUpdateLoad = null, desktopActionBusy = false, desktopPreferencesBusy = false, desktopUpdateUnsubscribe = null, desktopUpdateRevision = 0;
  let settingsReturn = null;
  let reportSetup = null, reportSetupReturn = null, reportSetupSequence = 0, reportDataReturn = null;
  const ui = {
    mode: "report",
    returnMode: "report",
    activeSection: "summary",
    reportScroll: 0,
    detailOpen: {},
    sidebarCollapsed: false,
    records: {},
  };
  const uiKey = "ringside-ui-v1:" + location.pathname;
  const draftStorage = window.MotionBenchDesktop ? localStorage : sessionStorage;
  const entrySessionKey = "ringside-entry-session-v1:" + location.pathname;
  let entrySessionStorageFailed = false, inputDraftStorageFailed = false, entryPersistQueue = Promise.resolve();
  const modalFocus = new Map();
  let sidebarNavKey = "", sidebarRevealFrame;
  const draftStorageKey = "ringside-input-drafts-v1:" + location.pathname;
  let inputDrafts = {},
    creation = null,
    catalogEdit = null,
    unitChange = null,
    recovery = null,
    storageFailed = false,
    lastRestorePayload = null;
  const recordBaselines = new Map(), recordStorageBaselines = new Map(), queuedRecords = new Map(),
    undoDeletes = new Map();
  const rawNumbers = new WeakMap();
  let bodyRegionAnchor = null, bodyRegionPinned = false, bodyRegionHideTimer, bodyTouchInteraction = false;
  let tooltipAnchor = null, tooltipDismissed = null;
  function hideTooltip() {
    if (tooltipAnchor?.getAttribute("aria-describedby") === "tooltip") tooltipAnchor.removeAttribute("aria-describedby");
    tooltipAnchor = null;
    $("tooltip").style.display = "none";
  }
  function showTooltip(anchor, text, x, y) {
    if (!anchor || !text || anchor === tooltipDismissed || bodyRegionPinned) return hideTooltip();
    hideBodyRegionTooltip();
    if (tooltipAnchor !== anchor) hideTooltip();
    tooltipAnchor = anchor;
    anchor.setAttribute("aria-describedby","tooltip");
    const tip=$("tooltip"), bounds=anchor.getBoundingClientRect();
    tip.textContent=text;tip.style.display="block";
    tip.style.left=Math.max(6,Math.min(x??bounds.right+8,innerWidth-tip.offsetWidth-6))+"px";
    tip.style.top=Math.max(6,Math.min(y??bounds.bottom+8,innerHeight-tip.offsetHeight-6))+"px";
  }
  function hideBodyRegionTooltip() {
    clearTimeout(bodyRegionHideTimer);
    if (bodyRegionAnchor) {
      bodyRegionAnchor.removeAttribute("aria-describedby");
      bodyRegionAnchor.setAttribute("aria-expanded", "false");
    }
    bodyRegionAnchor = null; bodyRegionPinned = false;
    $("bodyRegionTooltip").hidden = true;
  }
  function positionBodyRegionTooltip() {
    const popup = $("bodyRegionTooltip");
    if (!bodyRegionAnchor?.isConnected || popup.hidden) return;
    const bounds = bodyRegionAnchor.getBoundingClientRect(), gap = 12;
    popup.style.maxHeight = Math.max(80, Math.min(460, innerHeight - gap * 2)) + "px";
    let left = bounds.right + gap;
    if (left + popup.offsetWidth > innerWidth - gap) left = bounds.left - popup.offsetWidth - gap;
    let top = bounds.top;
    if (left < gap) {
      const above = bounds.top - gap * 2, below = innerHeight - bounds.bottom - gap * 2;
      const under = below >= above;
      popup.style.maxHeight = Math.max(80, Math.min(460, under ? below : above)) + "px";
      top = under ? bounds.bottom + gap : bounds.top - popup.offsetHeight - gap;
    }
    popup.style.left = Math.max(gap, Math.min(left, innerWidth - popup.offsetWidth - gap)) + "px";
    popup.style.top = Math.max(gap, Math.min(top, innerHeight - popup.offsetHeight - gap)) + "px";
  }
  function showBodyRegionTooltip(anchor, pinned = false) {
    if (!anchor) return;
    clearTimeout(bodyRegionHideTimer);
    if (bodyRegionAnchor !== anchor) {
      hideBodyRegionTooltip();
      try { $("bodyRegionTooltip").innerHTML = V.bodyTooltip(JSON.parse(anchor.dataset.bodyDetail)); }
      catch { return; }
      $("bodyRegionTooltip").scrollTop = 0;
    }
    bodyRegionAnchor = anchor;
    bodyRegionPinned = pinned || bodyRegionPinned;
    anchor.setAttribute("aria-describedby", "bodyRegionTooltip");
    anchor.setAttribute("aria-expanded", "true");
    $("bodyRegionTooltip").hidden = false;
    hideTooltip();
    positionBodyRegionTooltip();
  }
  function scheduleBodyRegionHide() {
    clearTimeout(bodyRegionHideTimer);
    bodyRegionHideTimer = setTimeout(() => {
      const popup = $("bodyRegionTooltip");
      if (!bodyRegionPinned && !popup.matches(":hover") && !popup.contains(document.activeElement) && document.activeElement !== bodyRegionAnchor) hideBodyRegionTooltip();
    }, 180);
  }
  try {
    inputDrafts = JSON.parse(draftStorage.getItem(draftStorageKey) || "{}");
  } catch {}
  if (
    !inputDrafts ||
    typeof inputDrafts !== "object" ||
    Array.isArray(inputDrafts)
  )
    inputDrafts = {};
  let reportDirty = true,
    reportObserver = null,
    pdfJob = false,
    scrollFrame = null,
    uiSaveTimer;
  let longitudinalStoredJSON = "[]", initialLongitudinal = null, initialHorizontal = null, initialTeam = null;
  const longitudinal = window.RingsideLongitudinalController.create({
    state:()=>state, library:()=>library, repository:()=>repository, save:persist, saveEditor,
    switchRecord, cancelAI:cancelJob, remember:rememberUI, modal, close,
    error:message=>toast(message), render:()=>{renderReport(false);renderWorkspace();},
    captureView:captureReportUI, renderDisplay:()=>renderReport(),
    restoreView:views=>{ui.reportScroll=views.reportScroll||0;ui.detailOpen={...views.detailOpen};},
    prepareAnchor:()=>{if(state && recordBaselines.get(state.recordId)===recordContent(state)){M.applyAge(state);recordBaselines.set(state.recordId,recordContent(state));}},
    activate:()=>{team.clear();horizontal.clear();ui.mode="report";reportDirty=true;}
  });
  const horizontal = window.RingsideHorizontalController.create({
    state:()=>state, library:()=>library, repository:()=>repository, save:persist, saveEditor,
    switchRecord, cancelAI:cancelJob, remember:rememberUI, modal, close,
    activate:({detached=false}={})=>{team.clear();longitudinal.clear();if(detached){state=null;library.activeAthleteId="";library.activeRecordId="";}ui.mode="report";reportDirty=true;},
    confirmDeleteReport:({title})=>Promise.resolve(confirm("删除横向报告“"+(title||"横向比较报告")+"”？报告正文和统计快照将删除，原始测试记录保留。")),
    error:message=>toast(message), render:()=>{renderReport(false);renderWorkspace();},
    captureView:captureReportUI, renderDisplay:()=>renderReport(),
    restoreView:views=>{ui.reportScroll=views.reportScroll||0;ui.detailOpen={...views.detailOpen};},
    commitLibraryChange,
    manageClassifications:(tab)=>openClassifications(tab),
    editSelection:configuration=>openReportSetup("personal",{edit:!!configuration,configuration,analysisMode:"horizontal"}),
    listReports:()=>openManagement("records",{view:"reports"}),
    evaluationConflicts:conflicts=>reportSelection.showConflicts(conflicts),
  });
  const team = window.RingsideTeamController.create({
    state:()=>state, library:()=>library, repository:()=>repository, save:options=>persist({...options,readOnlyRecord:true}), saveEditor,
    switchRecord, cancelAI:cancelJob, remember:rememberUI, modal, close, commitLibraryChange,
    activate:({detached=false}={})=>{horizontal.clear();longitudinal.clear();if(detached){state=null;library.activeAthleteId="";library.activeRecordId="";}ui.mode="report";reportDirty=true;},
    confirmDeleteReport:({title})=>Promise.resolve(confirm("删除团队报告“"+(title||"团队报告")+"”？报告正文和统计快照将删除，原始测试记录保留。")),
    error:message=>toast(message),render:()=>{renderReport(false);renderWorkspace();},
    captureView:captureReportUI,renderDisplay:()=>renderReport(),
    restoreView:views=>{ui.reportScroll=views.reportScroll||0;ui.detailOpen={...views.detailOpen};},
    editSelection:configuration=>openReportSetup("team",{edit:!!configuration,configuration,reportId:configuration?team.document()?.id:null}),
    listReports:()=>openManagement("records",{view:"reports"}),
    onEvaluationConflicts:conflicts=>teamSelection.showConflicts(conflicts),
  });
  const reports = window.RingsideReportOwner.create({controllers:[team,horizontal,longitudinal],state:()=>state});
  const teamSelection = window.RingsideTeamSelection.create({
    library:()=>library,element:()=>$("teamReportSelection"),
    select:async(configuration,options)=>{
      const guard=reportSetupGuard(options.isCurrent),{reportTitle,...input}=configuration;
      if(unchangedReportSelection(teamSelection))return saveReportTitle(reportTitle??configuration.title);
      return team.configure(input,{...options,reportTitle:reportTitle??configuration.title,isCurrent:guard,prior:team.document()?.id===options.reportId?team.document():null});
    },
    onChange:()=>renderReportWorkflowActions(),
    onApplied:finishReportSetup,onCancel:cancelReportSetup,
    manage:(tab,onReturn)=>openClassifications(tab,{keepReportSetup:true,onReturn:()=>{if(reportSetup){ui.mode="report-setup";renderWorkspace();onReturn();}},returnLabel:"返回报告选择"}),
  });
  const reportSelection = window.RingsideReportSelection.create({
    library:()=>library,element:()=>$("reportSelection"),current:()=>state,
    configuration:()=>horizontal.active()?{...horizontal.document().configuration,reportTitle:currentReportTitle()}:null,
    longitudinal:()=>longitudinal.active()?{...longitudinal.selection(),evaluationProfileId:longitudinal.document().evaluationProfileId,reportTitle:currentReportTitle()}:null,
    identity:()=>reports.owner()||state?.recordId||"",reportId:()=>horizontal.active()?horizontal.document().id:null,
    select:(value,options)=>applyReportSelection(value,{...options,isCurrent:reportSetupGuard(options.isCurrent)}),cancelPending:()=>{selectionSequence++;reports.cancelPending();},
    onApplied:finishReportSetup,onCancel:cancelReportSetup,
    onChange:()=>renderReportWorkflowActions(),
    manage:(tab,onReturn)=>openClassifications(tab,{keepReportSetup:true,onReturn:()=>{if(reportSetup){ui.mode="report-setup";renderWorkspace();onReturn();}},returnLabel:"返回报告选择"}),
  });
  const narrativeOwner = () => reports.document();
  const positive = (x) => N(x) !== null && Number(x) > 0;
  const definition = (id) => state?.definitions?.find((d) => d.id === id);
  const thresholdLabel = (id) =>
    definition(id)?.name?.match(/\bLTP?[12]\b/i)?.[0] ||
    (id === "lt1" ? "阈值1" : "阈值2");
  const snapshot = () => ({
    ...reports.binding(),
    basis: recordBasis(),
    revision: narrativeOwner()?.narrative?.revision || 0,
  });
  function effectiveRecord(record = state) {
    if (!record) return null;
    return window.RingsideEvaluation.resolve(record, record.evaluationProfileId === "" ? null : library?.evaluationProfiles.find(p => p.id === record.evaluationProfileId));
  }
  function recordBasis() { return reports.active() ? reports.basis() : state ? M.fingerprint(effectiveRecord()) : ""; }
  function capabilityDirectionsBasis() { return reports.active() ? reports.basis() : state ? M.capabilityDirectionsBasis(effectiveRecord()) : ""; }
  function capabilityDirectionsMatch(binding) {
    if (binding?.capabilityDirectionsBasis === undefined) {
      // Older AI drafts did not bind the training-direction rule. Preserve
      // their text, but require review when a valid EUR is part of the facts.
      return !(binding?.origin === "AI" && state && N(M.stats(effectiveRecord()).raw.eur) !== null);
    }
    return binding.capabilityDirectionsBasis === capabilityDirectionsBasis();
  }
  function narrativeDirectionStatus(binding) {
    if (!binding?.text || capabilityDirectionsMatch(binding)) return { changed: false, ruleOnly: false };
    if (binding.capabilityDirectionsBasis === undefined) return { changed: true, ruleOnly: true };
    try {
      const previous = JSON.parse(binding.capabilityDirectionsBasis), current = JSON.parse(capabilityDirectionsBasis());
      delete previous.directionRules; delete current.directionRules;
      const ruleOnly = JSON.stringify(previous) === JSON.stringify(current);
      const affectedAI = binding.origin === "AI" && N(M.stats(effectiveRecord()).raw.eur) !== null;
      return { changed: !ruleOnly || affectedAI, ruleOnly };
    } catch { return { changed: true, ruleOnly: false }; }
  }
  function upgradeDemo(record) {
    const linkedProfile = library.evaluationProfiles.find(profile => profile.id === record.evaluationProfileId);
    const upgraded = M.upgradeOriginalDemo(record, linkedProfile);
    if (!upgraded.changed) return upgraded;
    // Demo targets must belong only to the synthetic example, not to real records
    // sharing the old default scheme.
    const profile = window.RingsideEvaluation.create(upgraded.record, "模拟示例评价方案");
    library.evaluationProfiles.push(profile);
    upgraded.record.evaluationProfileId = profile.id;
    return upgraded;
  }
  async function loadDirectory(preserve = true) {
    const pending = preserve && entrySession?.records.find(r => r.recordId === state?.recordId);
    const current = preserve ? state?.recordId : null;
    library = await repository.directory();
    longitudinalStoredJSON = JSON.stringify(library.longitudinalReports || []);
    const expectedProfiles = Object.fromEntries(library.evaluationProfiles.map(profile => [profile.id, JSON.stringify(profile)]));
    const catalogBefore = JSON.stringify(library.catalog);
    library.catalog = M.normalizeCatalog(library.catalog);
    const catalogChanged = JSON.stringify(library.catalog) !== catalogBefore;
    const profilesChanged = window.RingsideEvaluation.upgradeLibraryProfiles(library);
    const id = current || library.activeRecordId;
    const stored = pending || (id ? await repository.loadRecord(id) : null);
    state = stored;
    const upgrade = state ? upgradeDemo(state) : {changed:false};
    if(state)state=M.normalizeRecord(upgrade.record || state);
    if (pending && state) entrySession.records[entrySession.records.findIndex(r => r.recordId === pending.recordId)] = state;
    if (catalogChanged || profilesChanged || upgrade.changed) {
      await repository.save(library, upgrade.changed ? [state] : [], {}, { expectedProfiles });
      if (upgrade.changed) {
        const athlete = library.athletes.find(a => a.id === state.athleteId);
        const index = athlete?.records.findIndex(r => r.recordId === state.recordId);
        if (index >= 0) athlete.records[index] = window.RingsideStore.summary(state);
      }
    }
    const owner = state && library.athletes.find(a => a.id === state.athleteId);
    if (state?.deletedAt || owner?.deletedAt) { state = null; library.activeRecordId="";if(owner?.deletedAt)library.activeAthleteId="";await repository.save(library); }
    if (state && (!entrySession || entrySession.savedIds.has(state.recordId))) {
      library.activeAthleteId = state.athleteId; library.activeRecordId = state.recordId;
      if (!pending) rememberRecordBaseline(state, upgrade.changed ? state : stored);
    } else { library.activeRecordId = ""; }
    reportDirty = true;
    if(longitudinal.selection()){
      try{await longitudinal.refresh();}catch(error){longitudinal.clear();toast(error.message);}
    }
  }
  async function saveLibraryChanges(records = [], removals = {}) {
    await repository.flush();
    library.updated = now();
    await repository.save(library, records, removals);
    await loadDirectory(true);
    if (job && (!currentMatches(job) || job.basis !== recordBasis())) cancelJob();
    renderReport(); renderWorkspace();
  }
  async function commitLibraryChange(mutator, options = {}) {
    if (libraryTransferActive) throw Error("资料正在保存，请稍后重试");
    saveEditor();
    if (!await persist()) throw Error("当前修改尚未保存，请先重试");
    await entryPersistQueue; await repository.flush();
    libraryTransferActive = true;
    const next = copy(library), hashes = new Map(repository.metadataHashes), expectedRecords = {};
    const loadRecord = async id => {
      const record = await repository.loadRecord(id);
      expectedRecords[id] = JSON.stringify(record ?? null);
      return record ? copy(record) : null;
    };
    try {
      const result = await mutator(next, {loadRecord}) || {};
      const records = result.records || [], removals = result.removals || {};
      for (const record of records) {
        if (!(record.recordId in expectedRecords)) {
          const original = await repository.loadRecord(record.recordId);
          if (original && recordStorageBaselines.has(record.recordId) && recordContent(original) !== recordStorageBaselines.get(record.recordId))
            throw Error("此记录已在其他页面修改，请重新打开后保存");
          expectedRecords[record.recordId] = JSON.stringify(original ?? null);
        }
      }
      for (const id of removals.records || []) if (!(id in expectedRecords)) await loadRecord(id);
      const checks = {expectedRecords, expectedConfig: hashes.get("config:library") ?? "null"};
      for (const [table, key, values] of [["athletes","expectedAthletes",next.athletes],["groups","expectedGroups",next.groups],["profiles","expectedProfiles",next.evaluationProfiles]]) {
        const ids = new Set(values.map(value=>value.id));
        for (const key of hashes.keys()) if (key.startsWith(table+":")) ids.add(key.slice(table.length+1));
        checks[key] = Object.fromEntries([...ids].map(id=>[id,hashes.get(table+":"+id) ?? "null"]));
      }
      if (result.expectedOwnerRecordIds) checks.expectedOwnerRecordIds = result.expectedOwnerRecordIds;
      next.updated = now();
      await repository.save(next, records, removals, checks);
      library = next;
      for (const record of records) {
        rememberRecordBaseline(record);
        const index = entrySession?.records.findIndex(item=>item.recordId===record.recordId);
        if (index >= 0) entrySession.records[index] = copy(record);
        if (state?.recordId === record.recordId) state = copy(record);
      }
      await loadDirectory(true);
      if (job && (!currentMatches(job) || job.basis !== recordBasis())) cancelJob();
      renderReport(); renderWorkspace();
      return result;
    } finally { libraryTransferActive = false; }
  }
  async function updateAthleteProfile(id, profile, groupId = "") {
    if (libraryTransferActive) throw Error("资料正在保存，请稍后重试");
    M.validateAthleteProfile(profile);
    if (groupId && !library.groups.some(group => group.id === groupId && !group.deletedAt)) throw Error("请选择有效队伍");
    const originalOwner=id&&library.athletes.find(athlete=>athlete.id===id);
    if(originalOwner){
      const {records:ownerRecords,...metadata}=originalOwner;
      if(JSON.stringify(await repository.get("athletes",id))!==JSON.stringify(metadata))throw Error("运动员档案已在其他页面修改，请重新打开档案");
    }
    saveEditor();
    if (!await persist()) throw Error("当前修改尚未保存，请先重试");
    await entryPersistQueue; await repository.flush();
    libraryTransferActive = true;
    try {
      const next = copy(library), storedTarget = id && next.athletes.find(athlete => athlete.id === id);
      const pendingTarget = !storedTarget && id && entrySession?.pendingAthletes.find(athlete=>athlete.id===id);
      const owner = storedTarget || (pendingTarget && copy(pendingTarget));
      if (id && !owner) throw Error("运动员不存在");
      const storedOwner = storedTarget ? await repository.get("athletes", id) : null;
      if (storedTarget) {
        const {records:ownerRecords, ...metadata}=owner;
        if (JSON.stringify(storedOwner) !== JSON.stringify(metadata)) throw Error("运动员档案已在其他页面修改，请重新打开档案");
      }
      const birthChanged = owner && (owner.profile.birthDate || "") !== (profile.birthDate || "");
      const records = [], expectedRecords = {}, pending = [];
      if (birthChanged) {
        for (const summary of owner.records) {
          const record = await repository.loadRecord(summary.recordId);
          if (!record) throw Error("测试记录不存在，请重新打开资料库");
          expectedRecords[record.recordId] = JSON.stringify(record);
          const updated = copy(record); M.applyAge(updated, profile.birthDate || ""); M.validateAthleteContext(updated);
          updated.updated = now(); records.push(updated);
        }
        for (const record of entrySession?.records || []) if (record.athleteId === id && !entrySession.savedIds.has(record.recordId)) {
          const updated = copy(record); M.applyAge(updated, profile.birthDate || ""); M.validateAthleteContext(updated); pending.push(updated);
        }
      }
      const target = owner || {id:uid(), records:[], sample:false, archived:false, deletedAt:null};
      target.profile = M.profileFromRecord(profile); target.name = target.profile.name; target.groupId = groupId; target.updated = now();
      if (!storedTarget) next.athletes.push(target);
      for (const record of records) target.records[target.records.findIndex(item => item.recordId === record.recordId)] = window.RingsideStore.summary(record);
      next.updated = now();
      await repository.save(next, records, {}, {expectedRecords, ...(storedOwner ? {expectedAthletes:{[id]:JSON.stringify(storedOwner)}} : {}), ...(birthChanged ? {expectedOwnerRecordIds:{[id]:owner.records.map(record=>record.recordId)}} : {})});
      library = next;
      const updates = new Map([...records, ...pending].map(record => [record.recordId, record]));
      if (entrySession) {
        entrySession.records = entrySession.records.map(record => updates.get(record.recordId) || record);
        const pendingOwner = entrySession.pendingAthletes.find(athlete => athlete.id === id);
        if (pendingOwner) { pendingOwner.profile = copy(target.profile); pendingOwner.name = target.name; pendingOwner.groupId = groupId; }
      }
      if (updates.has(state?.recordId)) state = entrySession?.records.find(record => record.recordId === state.recordId) || copy(updates.get(state.recordId));
      for (const record of records) rememberRecordBaseline(record);
      if (birthChanged) cancelJob({preserveModalId:"managementModal"});
      saveEntrySession(); reportDirty = true; renderReport(); if (ui.mode === "entry") renderEntry(); renderWorkspace();
      return target.id;
    } finally { libraryTransferActive = false; }
  }
  async function updateRecordDate(recordId, testDate, {title} = {}) {
    if (libraryTransferActive) throw Error("资料正在保存，请稍后重试");
    saveEditor(); if (!await persist()) throw Error("当前修改尚未保存，请先重试");
    await entryPersistQueue; await repository.flush(); libraryTransferActive = true;
    try {
      const stored = await repository.loadRecord(recordId);
      if (!stored) throw Error("测试记录不存在");
      const next = copy(library), owner = next.athletes.find(athlete => athlete.id === stored.athleteId);
      if (!owner) throw Error("运动员不存在");
      const record = copy(stored); record.athlete.date = testDate;
      if (title !== undefined) record.title = title;
      M.applyAge(record, owner.profile.birthDate || "");
      const dateError = M.validateField(record,"athlete.date",testDate); if (dateError) throw Error(dateError);
      M.validateAthleteContext(record); M.validateRecord(record); record.updated = now();
      owner.records[owner.records.findIndex(item => item.recordId === recordId)] = window.RingsideStore.summary(record); next.updated = now();
      await repository.save(next,[record],{},{expectedRecords:{[recordId]:JSON.stringify(stored)}});
      library = next;
      if (entrySession) entrySession.records = entrySession.records.map(item => item.recordId === recordId ? copy(record) : item);
      if (state?.recordId === recordId) state = entrySession?.records.find(item => item.recordId === recordId) || copy(record);
      rememberRecordBaseline(record); cancelJob({preserveModalId:"managementModal"}); saveEntrySession();
      reportDirty = true; renderReport(); if (ui.mode === "entry") renderEntry(); renderWorkspace();
    } finally { libraryTransferActive = false; }
  }
  function managementNavigationBlocked() {
    if (window.RingsideManagement?.desktopCloseStatus?.().busy || catalogEdit?.submitting) {
      toast("正在保存，请完成后再切换页面");
      return true;
    }
    return false;
  }
  function openManagement(tab = "athletes", options = {}) {
    if (managementNavigationBlocked()) return false;
    if (window.RingsideManagement.beforeLeave?.(tab) === false) return false;
    if (tab === "catalog") tab = "metrics";
    if (creation?.submitting) return;
    if (!library) return;
    if(reportSetup&&!options.keepReportSetup)discardReportSetup();
    if (ui.mode === "report") captureReportUI();
    saveEditor(); persist();
    if (ui.mode !== "management") ui.returnMode = ui.mode;
    if(window.RingsideManagement.open(tab,options)===false)return false;
    ui.mode = "management";
    renderWorkspace(); closeMobileSidebar();
  }
  function openClassifications(tab="sports",options={}) { return openManagement(tab==="ageBands"?"ageBands":"sports",options); }
  function reportSetupGuard(guard=()=>true) {
    const session=reportSetup,sequence=reportSetupSequence;
    return ()=>sequence===reportSetupSequence&&session===reportSetup&&guard();
  }
  function discardReportSetup() {
    reportSetupSequence++;selectionSequence++;reports.cancelPending();
    reportSelection.cancel?.();teamSelection.cancel?.();
    reportSetup=null;reportSetupReturn=null;
    if(ui.mode==="report-setup")ui.mode="report";
  }
  async function openReportSetup(family,{edit=false,configuration,reportId,analysisMode,step=2}={}) {
    if(!["personal","team"].includes(family)||!library||managementNavigationBlocked())return false;
    if(window.RingsideManagement.beforeLeave?.("report")===false||creation?.submitting)return false;
    const sequence=++reportSetupSequence;
    selectionSequence++;reports.cancelPending();
    const backTo=reportSetupReturn||{scroll:ui.mode==="report"?window.scrollY:ui.reportScroll,focus:document.activeElement};
    captureReportUI();saveEditor();
    if(!await persist()||sequence!==reportSetupSequence)return false;
    await leaveEntrySession();
    if(sequence!==reportSetupSequence)return false;
    reportSelection.cancel?.();teamSelection.cancel?.();
    creation=null;entryReturn=null;
    reportSetupReturn=backTo;reportSetup={family,intent:edit?"edit":"new",step,originalFamily:family,originalIntent:edit?"edit":"new",drafts:{}};
    ui.mode="report-setup";ui.returnMode="report";
    if(family==="personal")reportSelection.begin({intent:reportSetup.intent,configuration,analysisMode,step:Math.max(2,step)});
    else {
      const current=edit?team.document():null;
      const initial=configuration===undefined?current?{...current.configuration,reportTitle:currentReportTitle()}:null:configuration;
      await teamSelection.open(initial,{reportId:edit?(reportId||current?.id||null):null,step:Math.max(2,step)});
      if(sequence!==reportSetupSequence)return false;
    }
    reportSetup.initialSelection=selectionDataIdentity((family==="team"?teamSelection:reportSelection).state());
    reportSetup.originalOwner=reports.owner()||state?.recordId||"";
    renderWorkspace();closeMobileSidebar();window.scrollTo({top:0,behavior:"instant"});
    $("reportSetupTitle").focus({preventScroll:true});
    return true;
  }
  function adjustCurrentReport() {
    return openReportSetup(team.active()?"team":"personal",{edit:true,step:1});
  }
  function currentReportTitle() {
    const doc=reports.document();
    return window.RingsideReportTitle.resolve({views:doc?.views,legacyTitle:reports.active()?doc.title||"":"",legacyTitleAuto:doc?.configuration?.titleAuto!==false});
  }
  function selectionDataIdentity(value) {
    const clean=input=>Array.isArray(input)?input.map(clean):input&&typeof input==="object"?Object.fromEntries(Object.entries(input).filter(([key])=>!["title","titleAuto","reportTitle"].includes(key)).map(([key,item])=>[key,clean(item)])):input;
    return window.RingsideEvaluation.canonical(clean(value));
  }
  function unchangedReportSelection(selector) {
    return reportSetup?.intent==="edit"&&reportSetup.family===reportSetup.originalFamily&&reportSetup.originalOwner===(reports.owner()||state?.recordId||"")&&reportSetup.initialSelection===selectionDataIdentity(selector.state());
  }
  async function saveReportTitle(value) {
    if(value===undefined)return true;
    const reportTitle=String(value).trim()||window.RingsideReportTitle.defaultTitle;
    const controller=reports.controller(),target=controller?.document()||state,previousViews=copy(target?.views||{}),previousTitle=target?.title;
    if(reports.active())reports.setViews({reportTitle});
    else if(state){state.views||={};state.views.reportTitle=reportTitle;}
    const ok=await persist();
    if(!ok&&target&&(controller?controller.document()===target:state===target)&&target.views?.reportTitle===reportTitle){
      const reverted={...target.views};if(Object.hasOwn(previousViews,"reportTitle"))reverted.reportTitle=previousViews.reportTitle;else delete reverted.reportTitle;
      if(controller)controller.setViews(reverted,true);else target.views=reverted;
      if(previousTitle!==undefined)target.title=previousTitle;
    }
    $("reportTitle").textContent=currentReportTitle();return ok;
  }
  async function openReportWorkflow() {
    if(reportDataReturn&&!await showReport(false))return false;
    if(reportSetup){reportSetup.step=1;renderWorkspace();return true;}
    return openReportSetup(team.active()?"team":"personal",{edit:reports.hasContent(),step:1});
  }
  async function chooseReportFamily(family) {
    if(!reportSetup||reportSetup.busy||!["personal","team"].includes(family)||family===reportSetup.family)return;
    const session=reportSetup,previous=session.family;
    session.drafts[previous]=(previous==="team"?teamSelection:reportSelection).state();
    reportSelection.cancel();teamSelection.cancel();reports.cancelPending();selectionSequence++;
    session.family=family;session.intent=family===session.originalFamily?session.originalIntent:"new";
    const configuration=session.drafts[family];
    if(family==="personal")reportSelection.begin({intent:session.intent,configuration,step:2});
    else await teamSelection.open(configuration||null,{reportId:session.intent==="edit"?team.document()?.id:null,step:2});
    if(reportSetup===session)renderWorkspace();
  }
  function renderReportWorkflowActions() {
    if(!reportSetup||!$("reportWorkflowNext"))return;
    const step=reportSetup.step||1;
    $("reportWorkflowBack").hidden=step===1;$("reportWorkflowBack").disabled=!!reportSetup.busy;
    $("reportWorkflowNext").disabled=!!reportSetup.busy;
    $("reportWorkflowNext").textContent=reportSetup.busy?"正在生成…":step===4?"查看报告":"下一步";
    $("reportSetupSteps").querySelectorAll("button").forEach(button=>button.disabled=!!reportSetup.busy);
  }
  function reportWorkflowGoTo(target) {
    if(!reportSetup||reportSetup.busy||!Number.isInteger(target)||target<1||target>4)return false;
    const session=reportSetup,selector=session.family==="team"?teamSelection:reportSelection;
    if(target===session.step)return true;
    let message="",next=target;
    if(target>session.step)for(let step=2;step<target;step++){
      const check=selector.validateStep(step);
      if(!check.valid){next=step;message=check.message||"请完成当前选择";break;}
    }
    session.step=next;
    if(next>1)selector.setStep(next);
    renderWorkspace();$("reportWorkflowError").textContent=message;
    $("reportSetupSteps").querySelector(`[data-report-step="${next}"]`)?.focus({preventScroll:true});
    return !message;
  }
  async function reportWorkflowNext() {
    if(!reportSetup||reportSetup.busy)return false;
    const session=reportSetup,selector=session.family==="team"?teamSelection:reportSelection;
    $("reportWorkflowError").textContent="";
    if(session.step>1){const check=selector.validateStep(session.step);if(!check.valid){$("reportWorkflowError").textContent=check.message||"请完成当前选择";return false;}}
    if(session.step<4)return reportWorkflowGoTo(session.step+1);
    session.busy=true;renderReportWorkflowActions();
    try{return await selector.apply();}catch(error){$("reportWorkflowError").textContent=error.message;return false;}
    finally{if(reportSetup===session){session.busy=false;renderReportWorkflowActions();}}
  }
  function reportWorkflowBack() {
    if(!reportSetup||reportSetup.busy||reportSetup.step<=1)return;
    return reportWorkflowGoTo(reportSetup.step-1);
  }
  function cancelReportSetup() {
    const backTo=reportSetupReturn;
    discardReportSetup();ui.mode="report";
    renderReport(false);renderWorkspace();
    window.scrollTo({top:backTo?.scroll||0,behavior:"instant"});
    if(backTo?.focus?.isConnected)backTo.focus.focus({preventScroll:true});
    return true;
  }
  function finishReportSetup() {
    if(!reportSetup)return;
    reportSetup=null;reportSetupReturn=null;reportSetupSequence++;
    ui.mode="report";ui.returnMode="report";
    renderReport(false);renderWorkspace();
    window.scrollTo({top:ui.reportScroll||0,behavior:"instant"});
  }
  async function applyReportSelection(value,{isCurrent=()=>true,reportId=null}={}) {
    saveEditor();if(!await persist()||!isCurrent())return false;
    if(unchangedReportSelection(reportSelection))return saveReportTitle(value.reportTitle??value.title);
    const people=value.athletes||[],references=value.references||[];
    if(!references.length&&people.length<=1){
      const person=people[0],athlete=library.athletes.find(a=>a.id===person?.athleteId&&!a.deletedAt),ids=person?.recordIds||[];
      if(person&&!athlete)throw Error("所选运动员已不存在");
      if(!isCurrent())return false;
      const reportTitle=value.reportTitle??value.title;
      const editCurrent=reportSetup?.intent==="edit"&&reportSetup.originalOwner===reports.owner()&&longitudinal.active()&&longitudinal.selection()?.athleteId===person?.athleteId;
      return ids.length>1?longitudinal.select(ids,{athleteId:person.athleteId,isCurrent,reportTitle,editCurrent,...(Object.hasOwn(value,"profileId")?{evaluationProfileId:value.profileId}:{})}):switchRecord(athlete||null,ids.length?athlete.records.find(r=>r.recordId===ids[0]):null,{isCurrent,reportSetup:true,reportTitle});
    }
    const config={participants:people.map(p=>({athleteId:p.athleteId,recordId:p.recordIds[0]})),references,
      mode:value.mode||state?.mode||"best",profileId:Object.hasOwn(value,"profileId")?value.profileId:library.defaultEvaluationProfileId,
      title:value.title||"",titleAuto:!value.title,window:{kind:"all",from:"",to:""},perspective:people.length===1?"focus":"peers",focusAthleteId:people.length===1?people[0].athleteId:""};
    if(!isCurrent())return false;
    // Editing a saved report retains its identity and authored interpretation.
    const current=horizontal.active()?horizontal.document():null;
    return horizontal.configure(config,{prior:current?.id===reportId?current:null,isCurrent,reportTitle:value.reportTitle??value.title});
  }
  function activeAthlete() {
    return library?.athletes.find((a) => a.id === (state?.athleteId || library.activeAthleteId)) || entrySession?.pendingAthletes.find(a => a.id === state?.athleteId);
  }
  function entryRecords() { return entrySession?.records || (state ? [state] : []); }
  function saveEntrySession() {
    if (!entrySession) return;
    try {
      const dirtyRecords = entrySession.records.filter(r => entrySession.savedIds.has(r.recordId) && recordBaselines.get(r.recordId) !== recordContent(r)).map(record => ({record, baselineContent:recordBaselines.get(record.recordId)}));
      draftStorage.setItem(entrySessionKey, JSON.stringify(window.RingsideEntrySession.encode(entrySession, state?.recordId, {dirtyRecords})));
      entrySessionStorageFailed = false;
    } catch { entrySessionStorageFailed = true; }
  }
  async function restoreEntrySession() {
    const raw = draftStorage.getItem(entrySessionKey);
    if (!raw) return;
    try {
      const baselines = new Map();
      const session = await window.RingsideEntrySession.decode(JSON.parse(raw), async id => {
        const stored = await repository.loadRecord(id);
        if (stored) baselines.set(id, recordContent(stored));
        return stored;
      });
      session.records = session.records.filter(r => library.athletes.some(a => a.id === r.athleteId && !a.deletedAt && !a.archived) || session.pendingAthletes.some(a => a.id === r.athleteId));
      if (!session.records.length) { draftStorage.removeItem(entrySessionKey); return; }
      // A reload can interrupt the UI after its first transaction commits but before
      // savedIds is updated. Only acknowledge an identical, committed record.
      for (const [index, draft] of session.records.entries()) {
        if (session.savedIds.has(draft.recordId)) continue;
        const owner = library.athletes.find(a => a.id === draft.athleteId && !a.deletedAt && !a.archived);
        if (!owner?.records.some(r => r.recordId === draft.recordId)) continue;
        const stored = await repository.loadRecord(draft.recordId);
        if (!stored || stored.athleteId !== draft.athleteId || stored.recordId !== draft.recordId) continue;
        const content = recordContent(stored);
        if (content !== recordContent(draft)) continue;
        session.records[index] = stored;
        session.savedIds.add(stored.recordId);
        baselines.set(stored.recordId, content);
      }
      entrySession = session;
      for (const record of session.records) if (T.isNative(record, "sprint_fvp")) record.data.sprint_fvp = window.RingsideSprintFVP.normalizeTrials(record.data.sprint_fvp);
      for (const r of session.records) if (session.savedIds.has(r.recordId)) {
        recordBaselines.set(r.recordId, baselines.get(r.recordId));
        recordStorageBaselines.set(r.recordId, baselines.get(r.recordId));
      }
      state = session.records.find(r => r.recordId === session.selectedRecordId) || session.records[0];
      ui.mode = "entry";
      if (session.conflictRecordIds?.length) toast("部分记录已在其他页面修改，已载入资料库中的最新内容，请核对");
    } catch (error) { toast("无法恢复本次临时录入：" + error.message); }
  }
  async function leaveEntrySession() {
    if (!entrySession) return;
    const session = entrySession;
    const target = session.savedIds.has(state?.recordId) ? state.recordId : session.records.find(r => session.savedIds.has(r.recordId))?.recordId || session.origin?.recordId;
    for (const r of session.records) if (!session.savedIds.has(r.recordId)) delete inputDrafts[draftRecordKey(r)];
    saveDrafts(); entrySession = null; draftStorage.removeItem(entrySessionKey); entrySessionStorageFailed = false;
    state = target ? await repository.loadRecord(target) : null;
    library.activeAthleteId = state?.athleteId || session.origin?.athleteId || "";
    library.activeRecordId = state?.recordId || "";
    if (state) rememberRecordBaseline(state);
    reportDirty = true;
  }
  async function selectEntryAthlete(recordId) {
    if (!entrySession || recordId === state?.recordId) return;
    const token = ++selectionSequence;
    saveEditor();
    if (Object.keys(draftsFor()).some(key => resolveDraftPath(key))) { toast("请先核对当前运动员的标红输入"); refreshEntryChrome(); return false; }
    if (!await persist() || token !== selectionSequence) { refreshEntryChrome(); return false; }
    const record = entrySession?.records.find(r => r.recordId === recordId);
    if (!record) return false;
    cancelJob(); state = record; reportDirty = true;
    if (entrySession.savedIds.has(recordId)) { library.activeAthleteId = record.athleteId; library.activeRecordId = recordId; }
    if (!entryTabs().some(([id]) => id === entryTab)) entryTab = orderedEntryProjects()[0]?.id || "plan";
    renderEntry(); renderWorkspace(); focusContentTitle(); return true;
  }
  function currentMatches(s) {
    return reports.matchesBinding(s);
  }
  function sampleRecord() {
    return M.sampleRecord();
  }
  function recordContent(record) {
    const content = copy(record);
    delete content.updated;
    return JSON.stringify(content);
  }
  function rememberRecordBaseline(record, stored = record) {
    recordBaselines.set(record.recordId, recordContent(record));
    recordStorageBaselines.set(record.recordId, recordContent(stored));
  }
  function draftRecordKey(record = state) {
    return record.athleteId + ":" + record.recordId;
  }
  function stablePath(path, record = state) {
    const parts = path.split(".");
    let current = record;
    parts.forEach((part, index) => {
      const next = current?.[part];
      if (Array.isArray(current) && next && (next.id || next.name)) parts[index] = "@" + (next.id || next.name);
      current = next;
    });
    return parts.join(".");
  }
  function resolveDraftPath(key, record = state) {
    if (key.startsWith("editRanges."))
      return record.definitions.some((d) => d.id === key.slice(11))
        ? key
        : null;
    if (key.startsWith("editBalance."))
      return record.balancePairs.some((d) => d.id === key.slice(12))
        ? key
        : null;
    if (key.startsWith("editZones."))
      return record.lvp[key.slice(10)] ? key : null;
    const parts = key.split(".");
    let current = record;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith("@")) {
        if (!Array.isArray(current)) return null;
        const index = current.findIndex((row) => "@" + (row.id || row.name) === parts[i]);
        if (index < 0) return null;
        parts[i] = String(index);
      }
      current = current?.[parts[i]];
    }
    return parts.join(".");
  }
  function draftsFor(record = state) {
    if(!record)return {};
    const entries = inputDrafts[draftRecordKey(record)] || {};
    let migrated = false;
    for (const key of Object.keys(entries)) {
      if (!/^data\.sprint_fvp\.[^.]+\.splits\.\d+\.(?:distanceM|timeS)$/.test(key)) continue;
      const path = resolveDraftPath(key, record), stable = path && stablePath(path, record);
      if (!stable || stable === key) continue;
      if (!Object.hasOwn(entries, stable)) entries[stable] = entries[key];
      delete entries[key]; migrated = true;
    }
    if (migrated) saveDrafts();
    return entries;
  }
  function saveDrafts() {
    try {
      draftStorage.setItem(draftStorageKey, JSON.stringify(inputDrafts));
      inputDraftStorageFailed = false;
    } catch { inputDraftStorageFailed = true; }
  }
  function rememberInputError(control, message, raw = null) {
    const entries = (inputDrafts[draftRecordKey()] ||= {});
    entries[stablePath(control.dataset.path)] = {
      value: control.value || (control.validity.badInput ? raw || "" : ""),
      message,
      badInput: control.validity.badInput,
      mode: ui.mode,
      tab: ui.mode === "settings" ? settingsTab : entryTab,
      label: control.getAttribute("aria-label") || control.dataset.path,
    };
    saveDrafts();
    inputIssue(control, message);
    refreshEntryChrome();
  }
  function forgetInputError(path) {
    const entries = draftsFor();
    delete entries[stablePath(path)];
    saveDrafts();
  }
  function applyInputDrafts(container) {
    if (!container) return;
    container.querySelectorAll("[data-path]").forEach((control) => {
      const draft = draftsFor()[stablePath(control.dataset.path)];
      if (!draft) return;
      if (draft.badInput && control.type === "number") {
        control.type = "text";
        control.dataset.numberDraft = "true";
        control.inputMode = "decimal";
      }
      control.value = draft.value;
      inputIssue(control, draft.message);
    });
    container.querySelectorAll("[data-edit-draft]").forEach((control) => {
      const draft = draftsFor()[control.dataset.editDraft];
      if (draft) {
        control.value = draft.value;
        inputIssue(control, draft.message);
      }
    });
  }
  function rememberEditDraft(
    control,
    message = "区间修改尚未应用，请点击应用区间",
  ) {
    const entries = (inputDrafts[draftRecordKey()] ||= {});
    entries[control.dataset.editDraft] = {
      value: control.value,
      message,
      mode: "settings",
      tab: settingsTab,
      label: control.getAttribute("aria-label") || "评价区间",
    };
    saveDrafts();
    inputIssue(control, message);
    refreshEntryChrome();
  }
  function allProjects(record = state) {
    const catalog = T.describe(library.catalog),
      byId = new Map(catalog.map((project) => [project.id, project]));
    const list = T.describe(record).map((project) =>
      Array.isArray(record.catalogAppliedTests) &&
      !record.catalogAppliedTests.includes(project.id)
        ? byId.get(project.id) || project
        : project,
    );
    for (const project of catalog)
      if (!list.some((item) => item.id === project.id)) list.push(project);
    return list;
  }
  function projectBlocked(id) {
    return library.catalog.conflicts.some(
      (c) => c.testId === id && !c.resolved,
    );
  }
  function installCatalogProject(id, force = false) {
    const first =
      Array.isArray(state.catalogAppliedTests) &&
      !state.catalogAppliedTests.includes(id);
    if (projectBlocked(id))
      return !first && state.definitions.some((d) => d.testId === id);
    if ((first || force) && catalogScopeConflict(id)) return false;
    const project = library.catalog.tests.find((t) => t.id === id);
    if (!project) return false;
    if (
      !M.TESTS.some((t) => t[0] === id) &&
      !state.customTests.some((t) => t.id === id)
    )
      state.customTests.push(copy(project));
    if (force || first) {
      const custom = state.customTests.find((test) => test.id === id);
      if (custom) Object.assign(custom, copy(project));
    }
    state.projectSnapshots ||= T.snapshots(state);
    const projectIndex = state.projectSnapshots.findIndex(
      (test) => test.id === id,
    );
    if (projectIndex < 0) state.projectSnapshots.push(copy(project));
    else if (force || first)
      state.projectSnapshots[projectIndex] = copy(project);
    const definitions = library.catalog.definitions.filter(
      (d) => d.testId === id,
    );
    definitions.forEach((d) => {
      const index = state.definitions.findIndex((x) => x.id === d.id);
      if (index < 0) state.definitions.push(copy(d));
      else if (force || first) state.definitions[index] = copy(d);
      if (T.isManualMetric(d))
        state.customValues[d.id] ||= { value: "", notes: "" };
    });
    if (
      (force || first || !state.protocol[id]) &&
      library.catalog.protocol[id] !== undefined
    )
      state.protocol[id] = library.catalog.protocol[id];
    if (force || first || projectIndex < 0) {
      state.protocolIdentities ||= {};
      if (T.describe(state).find(test => test.id === id)?.renderer === "scalar") {
        state.views.genericReports ||= {};
        const view = window.RingsideGenericReport.resolveView(state, id, library.catalog);
        state.views.genericReports[id] = view.binding ? view : window.RingsideGenericReport.createView(state, id, {kind:"none"});
      }
      state.projectSnapshots = T.snapshots(state);
    }
    if (
      Array.isArray(state.catalogAppliedTests) &&
      !state.catalogAppliedTests.includes(id)
    )
      state.catalogAppliedTests.push(id);
    state.catalogRevision = library.catalog.revision;
    return true;
  }
  function orderedEntryProjects() {
    const projects = T.groups(allProjects().filter(t => state.enabled[t.id]), state).flatMap(g => g.projects);
    const ids = state.testPlanSnapshot?.testIds || [], ranks = new Map(projects.map((t,i)=>[t.id,ids.includes(t.id)?ids.indexOf(t.id):ids.length+i]));
    return projects.sort((a,b) => ranks.get(a.id)-ranks.get(b.id));
  }
  function entryTabs() {
    if(reports.active())return [["narrative","数据解读与训练建议"]];
    return [["athlete", "本次背景"], ["plan", "测试项目与标准"], ...orderedEntryProjects().map(t=>[t.id,t.name]), ["review", "核对本次结果"], ["narrative", "数据解读与训练建议"]];
  }
  function workflowSteps(step,{report=false,disabled=false,editing=false}={}) {
    const names=report?["选择报告类型","选择分析方式与对象","选择测试记录","核对并查看报告"]:["选择运动员","设置本次测试","按项目录入","核对并查看报告"];
    disabled=disabled||!report&&(entryWorkflowPending||!!creation?.submitting);
    const captions = editing ? ["选择运动员","设置测试","按项目录入","核对报告"] : names;
    const compact = report ? ["报告类型","分析对象","测试记录","核对报告"] : ["选运动员","设置测试","项目录入","核对报告"];
    return names.map((name,i)=>{
      const tab = editing && ["athlete","plan"][i];
      const issues = tab && Object.values(draftsFor()).some(d => d.mode === "entry" && d.tab === tab);
      return `<button type="button" class="workflow-step ${step===i+1?"active":step>i+1?"done":""}" aria-label="${name}${issues?"，待核对":""}" ${tab?`data-entry-tab="${tab}"`:""} data-${report?"report":"entry"}-step="${i+1}" onclick="App.${report?"reportWorkflowGoTo":"entryWorkflowGoTo"}(${i+1})" ${step===i+1?'aria-current="step"':""}${disabled?" disabled":""}><b>${i+1}</b><span data-compact="${compact[i]}">${captions[i]}</span>${issues?'<small class="amber">待核对</small>':""}</button>`;
    }).join("");
  }
  async function entryWorkflowGoTo(target) {
    if(entryWorkflowPending||creation?.submitting||!Number.isInteger(target)||target<1||target>4||!["creation","entry"].includes(ui.mode))return false;
    entryWorkflowPending=true;
    document.querySelectorAll("[data-entry-step]").forEach(button=>button.disabled=true);
    try{
      if(creation){
        const draft=creation;
        if(target===1){if(draft.step==="test")creationBack();return true;}
        if(draft.step!=="test")await creationNext();
        if(creation!==draft||draft.step!=="test")return false;
        if(target===2)return true;
        if(!await submitCreation())return false;
      }
      const tab=target===1?"athlete":target===2?"plan":target===4?"review":orderedEntryProjects()[0]?.id||"plan";
      openEntry(tab);
      if(target===1)$("entryAthleteSelect")?.focus({preventScroll:true});
      return ui.mode==="entry"&&entryTab===tab;
    }finally{
      entryWorkflowPending=false;
      document.querySelectorAll("[data-entry-step]").forEach(button=>button.disabled=!!creation?.submitting);
    }
  }
  let lastProjectList = "", lastEntrySteps = "";
  function renderEntryNavigation() {
    const computed = reports.active() ? null : M.stats(effectiveRecord());
    const button = ([id, name], project) => {
      const issues = Object.values(draftsFor()).filter(
        (d) => d.mode === "entry" && d.tab === id,
      ).length;
      const progress = project
        ? M.recordProgressDetail(state, id, computed)
        : null;
      const text = issues
        ? "待核对 " + issues
        : progress?.status === "valid"
          ? "有结果"
          : progress?.status === "review"
            ? "待核对"
            : "";
      const other =
        project?.abilities.filter(
          (ability) => ability !== project.primaryAbility,
        ).map(ability => T.abilityLabel(state, ability)) || [];
      const statusLabel = text === "有结果" ? "已有有效结果" : text;
      const accessibleLabel = [name, ...other, statusLabel].filter(Boolean).join(" · ");
      const status = text === "有结果"
        ? '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>'
        : E(text);
      return `<button data-entry-tab="${E(id)}" aria-label="${E(accessibleLabel)}" class="${entryTab === id ? "active" : ""}" ${entryTab === id ? 'aria-current="page"' : ""} onclick="App.entry('${E(id)}')"><span>${E(name)}</span>${text ? '<small class="entry-status-pill ' + (text === "有结果" ? "green" : "amber") + '" title="' + E(statusLabel) + '">' + status + "</small>" : ""}</button>`;
    };
    const nav = $("entryNav");
    if (reports.active()) { lastProjectList = ""; nav.replaceChildren(); return; }
    const projects = orderedEntryProjects();
    const html = `<div class="project-heading">本次项目 <span>${projects.length}</span></div>
      <div class="project-list">${projects.map(test=>button([test.id,test.name],test)).join("")}</div>
      <div class="project-review">${button(["review","核对结果"])}${button(["narrative","解读与建议"])}</div>`;
    if (lastProjectList === html) return;
    lastProjectList = html;
    const scroll = nav.querySelector(".project-list")?.scrollTop || 0;
    const changed = nav.querySelector('[aria-current="page"]')?.dataset.entryTab !== entryTab;
    nav.innerHTML = html;
    nav.querySelector(".project-list").scrollTop = scroll;
    if (changed) requestAnimationFrame(revealProject);
  }
  function revealProject() {
    const list = $("entryNav").querySelector(".project-list");
    const selected = list?.querySelector('[aria-current="page"]');
    if (!selected || !list.clientHeight) return;
    const row = selected.getBoundingClientRect(), bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }
  function refreshEntryChrome() {
    if(reports.active()){
      const title=currentReportTitle();
      if($("entryIdentity"))$("entryIdentity").textContent=title;
      $("entryAthleteControls")?.replaceChildren();
      $("entryProjectTitle").textContent="数据解读与训练建议";
      $("entryPrevious").disabled=true;$("entryNext").hidden=true;
      $("entryFinish").hidden=false;
      $("entryFinish").textContent="保存并查看报告";
      $("entrySave").textContent=$("saveStatus").textContent;
      $("entrySave").removeAttribute("data-status");
      $("entryProblemSummary").hidden=true;
      $("undoDeleteButton").hidden=true;
      document.querySelectorAll("[data-entry-excel-action]").forEach(el=>{el.disabled=true;el.title="打开测试录入后使用 Excel";});
      if(ui.mode==="entry")$("workspaceLabel").textContent="数据解读与训练建议";
      return;
    }
    if (!state) return;
    if (!state || !$("entryIdentity")) return;
    const a = activeAthlete(),
      number = a?.records.findIndex((r) => r.recordId === state.recordId) + 1;
    const dateAndTest = `${state.athlete.date || "未填日期"} · ${number ? "第 "+number+" 次" : "本次新测试"}`;
    const context = `${a?.profile.name || state.athlete.name || "未命名运动员"} · ${dateAndTest}`;
    const people = entryRecords(), controls = $("entryAthleteControls");
    if (people.length > 1) {
      if (!$("entryAthleteSelect") || [...$("entryAthleteSelect").options].map(o=>o.value).join() !== people.map(r=>r.recordId).join()) controls.innerHTML = `<label class="field"><span>本次运动员</span><select id="entryAthleteSelect" onchange="App.selectEntryAthlete(this.value)">${people.map(r=>`<option value="${E(r.recordId)}">${E(r.athlete.name)} · ${E(r.athleteId.slice(-6))}</option>`).join("")}</select></label>`;
      $("entryAthleteSelect").value = state.recordId;
    } else controls.replaceChildren();
    const canUseExcel = people.every(r => library.athletes.some(a => a.id === r.athleteId && !a.deletedAt && !a.archived));
    if (!window.RingsideExcelFlow.isBusy()) document.querySelectorAll("[data-entry-excel-action]").forEach(el => { el.disabled = !canUseExcel; el.title = canUseExcel ? "" : "录入并保存后，运动员建档完成即可使用 Excel"; });
    $("recordContext").textContent = ui.mode === "settings" && settingsTab === "app" ? "" : team.active() && ui.mode === "report" ? `${team.model().participants.length} 名运动员 · 团队报告` : horizontal.active() && ui.mode === "report" ? `${horizontal.model().participants.length} 名运动员 · 横向比较` : longitudinal.active() && ui.mode === "report" ? `${a?.profile.name || state.athlete.name || ""} · ${longitudinal.selection().recordIds.length} 次测试` : context;
    $("entryIdentity").textContent = people.length > 1 ? dateAndTest : context;
    const tabs = entryTabs(),
      index = tabs.findIndex((t) => t[0] === entryTab);
    $("entryProjectTitle").textContent = tabs[index]?.[1] || "";
    if (ui.mode === "entry")
      $("workspaceLabel").textContent = tabs[index]?.[1] || "录入测试";
    $("entryPrevious").disabled = index <= 0;
    $("entryNext").hidden = ["review","narrative"].includes(entryTab);
    $("entryNext").disabled = index < 0 || entryTab === "review" || entryTab === "narrative";
    $("entryNext").textContent = tabs[index+1]?.[0] === "review" ? "下一步：核对结果" : "下一项";
    $("entryFinish").hidden = !["review","narrative"].includes(entryTab);
    $("entryFinish").textContent = "保存并查看报告";
    const steps = workflowSteps(entryTab==="athlete" ? 1 : entryTab==="plan" ? 2 : ["review","narrative"].includes(entryTab) ? 4 : 3,{editing:true});
    if (lastEntrySteps !== steps) {
      $("entrySteps").innerHTML = steps;
      lastEntrySteps = steps;
    }
    const drafts = Object.entries(draftsFor()).filter(([key]) =>
      resolveDraftPath(key),
    );
    if (drafts.length)
      $("saveStatus").textContent =
        drafts.length + " 个输入待核对 · 其余有效数据已保留";
    $("entryProblemSummary").hidden = drafts.length === 0;
    $("entryProblemSummary").innerHTML = drafts.length
      ? `<strong>${drafts.length} 个输入待核对</strong>` +
        drafts
          .map(
            ([key, d]) =>
              `<button class="text-btn" data-error-key="${E(key)}" onclick="App.gotoInputError(this.dataset.errorKey)">${E(d.label)}：${E(d.message)}</button>`,
          )
          .join("")
      : "";
    if (storageFailed || entrySessionStorageFailed)
      $("entrySave").textContent = $("saveStatus").textContent.includes("其他页面")
        ? "保存失败，其他页面已更改记录。请保留当前输入并核对。"
        : "保存失败，请保留当前页面并重试。";
    else
      $("entrySave").textContent = drafts.length
        ? "部分输入未保存，请核对标红字段"
        : entrySession && !entrySession.savedIds.has(state.recordId) ? "尚未录入测量，未创建测试记录" : "已保留当前修改";
    $("entrySave").dataset.status = storageFailed || entrySessionStorageFailed || drafts.length ? "warning" :
      entrySession && !entrySession.savedIds.has(state.recordId) ? "new" : "saved";
    $("undoDeleteButton").hidden = !undoDeletes.has(state.recordId);
    $("undoDeleteButton").textContent =
      undoDeletes.get(state.recordId)?.type === "unit"
        ? "撤销单位修改"
        : "撤销删除";
    if (ui.mode === "entry") renderEntryNavigation();
    document
      .querySelectorAll("[data-plan-count]")
      .forEach(
        (el) =>
          (el.textContent =
            allProjects().filter((t) => state.enabled[t.id]).length +
            " 项已选"),
      );
    document.querySelectorAll("[data-plan-status]").forEach((el) => {
      const progress = M.recordProgressDetail(state, el.dataset.planStatus);
      el.textContent = progress?.detail || "未录入";
    });
  }
  function gotoInputError(key) {
    const draft = draftsFor()[key];
    if (!draft) return;
    if (draft.mode === "report") {
      if (["fvp_sj","fvp_cmj"].includes(draft.id)) state.views.fvpProtocol=draft.id;
      ui.mode = "report"; renderReport(false); renderWorkspace();
      reportEditControls().find(control => reportEditInfo(control)?.path === key)?.focus();
      return;
    }
    if (draft.mode === "settings") openSettings(draft.tab);
    else openEntry(draft.tab);
    const path = resolveDraftPath(key);
    document
      .querySelector(
        `[data-path="${CSS.escape(path || "")}"],[data-edit-draft="${CSS.escape(path || "")}"]`,
      )
      ?.focus();
  }
  function ensureExportable(records = [state]) {
    if (reports.isLoading()) throw Error("比较报告正在更新，请稍后导出。");
    if(!reports.hasContent())throw Error("请先打开一份报告");
    records=records.filter(Boolean);
    saveEditor();
    flushReportEdits(records);
    const pending = records.filter((r) =>
      Object.keys(draftsFor(r)).some((key) => resolveDraftPath(key, r)),
    );
    if (pending.length) {
      const count = pending.reduce(
        (n, r) => n + Object.keys(draftsFor(r)).length,
        0,
      );
      if (
        !confirm(
          `有 ${count} 个未保存的错误输入。确定放弃这些修改，导出最后有效的数据？\n取消后可返回修正。`,
        )
      ) {
        if (pending.some((r) => r.recordId === state.recordId))
          gotoInputError(Object.keys(draftsFor())[0]);
        throw new Error("请先修正输入，或明确放弃未保存的修改");
      }
      pending.forEach((r) => delete inputDrafts[draftRecordKey(r)]);
      saveDrafts();
      if (ui.mode === "entry") renderEntry();
      else if (ui.mode === "settings") renderSettings();
    }
    records.forEach((r) => M.validateRecord(r));
  }
  async function restore() {
    repository = await window.RingsideStore.Repository.open();
    if (!repository.generation) {
      let input = null;
      const embeddedText = $("embedded-data").textContent.trim();
      if (embeddedText && embeddedText !== "null" && embeddedText !== "{}") input = JSON.parse(embeddedText);
      if (!input) {
        const old = localStorage.getItem(storageKey) || localStorage.getItem(legacyKey);
        if (old) { lastRestorePayload = {rawText:old}; input = JSON.parse(old); }
      }
      lastRestorePayload = input || lastRestorePayload;
      if (input?.kind === "team-report") { initialTeam=input.document;input=input.library; }
      if (input?.kind === "horizontal-report") { initialHorizontal=input.document;input=input.library; }
      if (input?.kind === "longitudinal-report") { initialLongitudinal=input.selection;input=input.library; }
      const migrated = window.RingsideEvaluation.migrate(input || M.libraryDefaults());
      if (!input) {
        const record = M.sampleRecord(); record.athlete.name = "示例";
        const profile = window.RingsideEvaluation.create(record, "模拟示例评价方案");
        record.evaluationProfileId = profile.id;
        migrated.evaluationProfiles.push(profile);
        migrated.athletes.push({id:record.athleteId,name:"示例",profile:M.profileFromRecord(record),sample:true,groupId:"",archived:false,deletedAt:null,records:[record]});
        migrated.activeAthleteId = record.athleteId; migrated.activeRecordId = record.recordId;
      }
      if(initialTeam)migrated.teamReports=[window.RingsideTeamStore.normalize(initialTeam)];
      if(initialHorizontal)migrated.horizontalReports=[window.RingsideHorizontalStore.normalize(initialHorizontal)];
      const imported=await repository.importLibrary(migrated);
      if(initialTeam)initialTeam={id:imported.teamMap?.[initialTeam.id]||initialTeam.id};
      if(initialHorizontal)initialHorizontal={id:imported.horizontalMap?.[initialHorizontal.id]||initialHorizontal.id};
    }
    await repository.upgradeMeasurementContract();
    await repository.ensureClassifications();
    await loadDirectory(false);
  }
  function rememberUI() {
    saveEntrySession();
    if (!library) return;
    if(reportDataReturn&&!reportDataController(reportDataReturn))reportDataReturn=null;
    try {
      draftStorage.setItem(
        uiKey,
        JSON.stringify({
          recordId: state?.recordId || "",
          mode: ui.mode==="report-setup"?"report":ui.mode,
          returnMode: ui.returnMode,
          entryTab,
          entryReturn,
          settingsTab,
          reportScroll: ui.reportScroll,
          detailOpen: ui.detailOpen,
          records: ui.records,
          sidebarCollapsed: ui.sidebarCollapsed,
          lastViewed: ui.lastViewed || {},
          longitudinal: longitudinal.selection(),
          horizontal: horizontal.selection(),
          team: team.selection(),
          reportDataReturn,
        }),
      );
    } catch {}
  }
  function reportViewOwned() {
    if (!reports.hasContent() || ui.mode !== "report") return false;
    const view = $("reportView");
    if (team.active()) return view.dataset.team === "true" && view.dataset.teamOwner === team.owner();
    if (horizontal.active()) return view.dataset.horizontal === "true" && view.dataset.horizontalOwner === horizontal.owner();
    if (longitudinal.active()) return view.dataset.longitudinal === "true" && view.dataset.longitudinalOwner === longitudinal.owner();
    return view.dataset.team !== "true" && view.dataset.longitudinal !== "true" && view.dataset.horizontal !== "true" && view.dataset.reportRecordId === state.recordId;
  }
  function captureReportUI() {
    if (!reportViewOwned()) return;
    ui.reportScroll = window.scrollY;
    document
      .querySelectorAll(horizontal.active()||team.active()?"#reportView details[id]":"#reportView .details-group,#reportView [data-raw-trials],#reportView [data-sprint-fvp-display-settings],#reportView .longitudinal-capability-parameters")
      .forEach((el) => {if(el.id&&!el.closest(".report-actions"))ui.detailOpen[el.id] = el.open;});
    if (reports.active()) return reports.setViews({...reports.document().views,reportScroll:ui.reportScroll,detailOpen:{...ui.detailOpen}});
    ui.records[state.recordId] = {
      reportScroll: ui.reportScroll,
      detailOpen: { ...ui.detailOpen },
    };
  }
  function renderWorkspace() {
    hideBodyRegionTooltip();
    hideTooltip();
    if (ui.mode !== "management") window.RingsideManagement.cancelPending?.();
    const management = ui.mode === "management";
    const selecting=!!reportSetup&&["report","report-setup"].includes(ui.mode);
    const reading=ui.mode==="report"&&!selecting;
    $("managementView").hidden = !management;
    $("creationView").hidden = ui.mode !== "creation";
    $("emptyReport").hidden = !reading || reports.hasContent();
    $("reportSetupView").hidden=!selecting;
    $("teamReportSelection").hidden=!selecting||reportSetup.family!=="team"||reportSetup.step===1;
    document.body.classList.toggle("report-setup-mode",selecting);
    if(selecting){
      $("reportSetupTitle").textContent="测试报告";
      $("reportSetupTitle").setAttribute("tabindex","-1");
      const step=reportSetup.step||1;
      $("reportSetupSteps").innerHTML=workflowSteps(step,{report:true,disabled:!!reportSetup.busy});
      $("reportFamilyStep").hidden=step!==1;
      document.querySelectorAll('[name="reportFamily"]').forEach(input=>{input.checked=input.value===reportSetup.family;input.disabled=!!reportSetup.busy;});
      renderReportWorkflowActions();
    }
    document.body.classList.toggle("management-mode", management);
    $("reportControls").hidden = !selecting||reportSetup.family!=="personal"||reportSetup.step===1;
    $("reportActions").hidden = !reading || !reports.hasContent();
    $("reportView").hidden = !reading || !reports.hasContent();
    $("entryView").hidden = ui.mode !== "entry";
    $("settingsView").hidden = ui.mode !== "settings";
    const projects = ui.mode === "entry" && !reports.active();
    const changedLayout = projects !== document.body.classList.contains("project-mode");
    document.body.classList.toggle("project-mode", projects);
    $("entryNav").hidden = $("entrySteps").hidden = $("entryExcelActions").hidden = !projects;
    if (!projects) $("entryExcelActions").open = false;
    if (changedLayout) updateNavigationLayout();
    $("editButton").hidden = !reports.hasContent();
    $("workspaceLabel").textContent = management ? "资料管理" : ui.mode === "creation" || ui.mode === "entry" ? "数据录入" : ui.mode === "settings" ? window.RingsideSettings.scopes[window.RingsideSettings.scopeFor(settingsTab)].title : "测试报告";
    if (management || ui.mode === "creation" || ui.mode === "settings") $("recordContext").textContent = "";
    $("setupContext").hidden = !selecting;
    $("setupContext").textContent = selecting ? (reportSetup.family==="team"?"团队报告":"个人报告")+" · 选择数据" : "";
    $("workspaceBack").hidden = reading||selecting;
    $("workspaceBack").textContent = ui.mode === "creation" ? "取消本次创建" : ui.mode === "entry" && entryReturn?.mode === "management" ? "返回原列表" : ui.mode === "settings" && settingsReturn?.mode === "management" ? "返回原管理页面" : ui.mode === "settings" && settingsReturn?.mode === "creation" ? "返回测试设置" : (ui.mode === "settings" || management) && ui.returnMode === "entry" ? "返回数据录入" : "返回报告首页";
    renderNavigation(); renderAIStatus(); rememberUI();
  }
  function renderNavigation() {
    renderDesktopUpdateNavigation();
    const active = ui.mode === "management" ? window.RingsideManagement.tab() : ["entry","creation"].includes(ui.mode) ? "entry" : ["report","report-setup"].includes(ui.mode)?"reports":"";
    document.querySelectorAll("[data-workspace-nav]").forEach(button=>{
      const selected=button.dataset.workspaceNav===active;
      button.classList.toggle("active",selected);
      if(selected)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
    });
    document.querySelectorAll("[data-settings-open]").forEach(button=>{
      const selected=ui.mode==="settings"&&button.dataset.settingsOpen===window.RingsideSettings.scopeFor(settingsTab);
      button.classList.toggle("sidebar-scope-active",selected);
      if(selected)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
    });
    document.querySelectorAll("[data-report-family]").forEach(button=>{
      const selected=["report","report-setup"].includes(ui.mode)&&button.dataset.reportFamily===(reportSetup?.family||(team.active()?"team":"personal"));
      button.classList.toggle("active",selected);
      if(selected)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
    });
    $("settingsTabs").hidden=ui.mode!=="settings";
    if(ui.mode==="settings") {
      const scope=window.RingsideSettings.scopeFor(settingsTab);
      const tabs=window.RingsideSettings.sections[scope];
      $("settingsTabs").hidden=tabs.length<2;
      $("settingsTabs").innerHTML=tabs.map(([id,label])=>`<button data-settings-tab="${id}" class="btn small ${settingsTab===id?"active":""}" ${settingsTab===id?'aria-current="page"':""} onclick="App.settings('${id}')">${label}</button>`).join("");
    }
    reportObserver?.disconnect(); revealActiveNavigation();
  }
  function updateScrollNav() { /* Report chapters use normal document scrolling. */ }
  function revealActiveNavigation(force = false) {
    const key=[ui.mode,ui.mode==="management"?window.RingsideManagement.tab():""].join(":");
    if(!force&&key===sidebarNavKey)return;
    cancelAnimationFrame(sidebarRevealFrame);
    sidebarRevealFrame=requestAnimationFrame(()=>{
      const sidebar=$("sidebar"),active=sidebar.querySelector('[aria-current="page"]');
      if(sidebar.inert||!active?.getClientRects().length)return;
      const whole=matchMedia("(max-height:720px)").matches,scroller=whole?sidebar:sidebar.querySelector(".sidebar-directory");
      const viewport=scroller.getBoundingClientRect(),item=active.getBoundingClientRect(),top=whole?Math.max(viewport.top,sidebar.querySelector(".brand").getBoundingClientRect().bottom):viewport.top;
      const delta=item.top<top+8?item.top-top-8:item.bottom>viewport.bottom-8?item.bottom-viewport.bottom+8:0;
      if(delta)scroller.scrollBy({top:delta,behavior:"instant"});sidebarNavKey=key;
    });
  }
  function focusContentTitle() {
    const heading = ui.mode === "entry" ? $("entryProjectTitle")
      : $("settingsContent").querySelector("h3") || $("settingsTitle");
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
  function usesDrawer() {
    return matchMedia("(max-width:1100px)").matches || document.body.classList.contains("project-mode");
  }
  function updateNavigationLayout() {
    const narrow = matchMedia("(max-width:1100px)").matches;
    const nav = $("entryNav");
    if (narrow && !nav.hidden) nav.setAttribute("popover", "auto");
    else nav.removeAttribute("popover");
    $("projectToggle").hidden = nav.hidden || !narrow;
    if (document.body.classList.contains("sidebar-open")) {
      document.body.classList.remove("sidebar-open");
      $("sidebarScrim").hidden = true;
      $("workspace").inert = false;
      document.body.style.overflow = "";
    }
    const expanded = !usesDrawer() && !ui.sidebarCollapsed;
    $("sidebar").inert = !expanded || !!document.querySelector(".modal-backdrop.show") || !!creation?.submitting;
    $("sidebarToggle").setAttribute("aria-expanded",String(expanded));
    if (expanded) revealActiveNavigation(true);
    if (!nav.hidden && !narrow) requestAnimationFrame(revealProject);
  }
  function toggleSidebar(force) {
    if (creation?.submitting) return;
    const mobile = usesDrawer();
    const open =
      force === undefined
        ? mobile
          ? !document.body.classList.contains("sidebar-open")
          : document.body.classList.contains("sidebar-collapsed")
        : !!force;
    document.body.classList.toggle("sidebar-open", mobile && open);
    if (!mobile) {
      ui.sidebarCollapsed = !open;
      document.body.classList.toggle("sidebar-collapsed", !open);
    }
    $("sidebarScrim").hidden = !mobile || !open;
    $("workspace").inert = mobile && open;
    $("sidebar").inert = !open;
    $("sidebarToggle").setAttribute("aria-expanded", String(open));
    if (mobile) {
      document.body.style.overflow = open ? "hidden" : "";
      if (open) $("sidebar").querySelector("button")?.focus({ preventScroll: true });
    }
    if (open) revealActiveNavigation(true);
    else $("sidebarToggle").focus({ preventScroll: true });
    rememberUI();
  }
  function closeMobileSidebar() {
    if (document.body.classList.contains("sidebar-open")) toggleSidebar(false);
  }
  async function showReport(restoreScroll = true) {
    if(reportSetup)return cancelReportSetup();
    if (managementNavigationBlocked()) return false;
    if (window.RingsideManagement.beforeLeave?.("report") === false) return false;
    if (creation?.submitting) return false;
    saveEditor();
    if (!await persist()) return false;
    await leaveEntrySession();
    if(reportDataReturn){
      const backTo=reportDataReturn,controller=reportDataController(backTo);reportDataReturn=null;entryReturn=null;creation=null;ui.mode="report";ui.returnMode="report";
      const resumed=controller?await controller.resume():false;
      const updated=controller===longitudinal?resumed:controller?await controller.refresh():false;
      if(!updated)toast("测试数据已保存，报告更新未完成，请重试更新。");
      ui.reportScroll=backTo.scroll;renderWorkspace();renderReport(false);
      rememberUI();
      if(restoreScroll)window.scrollTo({top:backTo.scroll,behavior:"instant"});
      return ui.mode;
    }
    creation = null;
    entryReturn = null;
    ui.mode = "report";
    ui.returnMode = "report";
    await longitudinal.resume();
    await horizontal.resume();
    await team.resume();
    renderWorkspace();
    renderReport(false);
    closeMobileSidebar();
    if (restoreScroll)
      requestAnimationFrame(() =>
        window.scrollTo({ top: ui.reportScroll, behavior: "instant" }),
      );
    return ui.mode;
  }
  async function back() {
    if(reportSetup&&["report","report-setup"].includes(ui.mode))return cancelReportSetup();
    if (managementNavigationBlocked()) return false;
    if (ui.mode === "creation") return cancelCreation();
    if (ui.mode === "entry" && entryReturn?.mode === "management") {
      const backTo = entryReturn; saveEditor(); if (!await persist()) return;
      await leaveEntrySession();
      if (backTo.recordId) { const a = library.athletes.find(a=>a.id===backTo.athleteId); const r = a?.records.find(r=>r.recordId===backTo.recordId); if (r) await switchRecord(a,r); }
      else { state=null;library.activeAthleteId=backTo.athleteId||"";library.activeRecordId="";await persist(); }
      entryReturn = null;openManagement(backTo.tab);ui.returnMode="report";renderWorkspace();return;
    }
    if (ui.mode === "management") { if(window.RingsideManagement.beforeLeave?.("report")===false)return false;if (ui.returnMode === "entry" && state) { ui.mode="entry"; renderEntry();renderWorkspace();return; } return showReport(); }
    if (ui.mode === "settings" && settingsReturn?.mode === "management") {
      const origin = settingsReturn; settingsReturn = null;
      ui.mode = "management"; ui.returnMode = origin.returnMode;
      window.RingsideManagement.open(origin.tab); renderWorkspace(); closeMobileSidebar();
      requestAnimationFrame(() => window.scrollTo({top:origin.scroll,behavior:"instant"}));
      return;
    }
    if (ui.mode === "settings" && settingsReturn?.mode === "creation" && creation) {
      const origin = settingsReturn; settingsReturn = null;
      ui.mode = "creation"; ui.returnMode = origin.returnMode;
      renderWorkspace(); closeMobileSidebar();
      requestAnimationFrame(() => window.scrollTo({top:origin.scroll,behavior:"instant"}));
      return;
    }
    if (ui.mode === "settings" && ui.returnMode === "entry") {
      ui.mode = "entry";
      renderEntry();
      renderWorkspace();
      window.scrollTo({ top: 0, behavior: "instant" });
      closeMobileSidebar();
      focusContentTitle();
    } else showReport();
  }
  function navigate(id) {
    if (ui.mode !== "report") showReport(false);
    const el = $(id);
    if (!el) return;
    if (el.matches("details")) el.open = true;
    const parent = el.closest("details");
    if (parent) parent.open = true;
    closeMobileSidebar();
    el.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
        ? "instant"
        : "smooth",
      block: "start",
    });
    const heading = el.querySelector("h2,h3,summary");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    ui.activeSection = id;
    rememberUI();
  }
  function updateForceWarnings() {
    const issues = M.forceTime(state).issues;
    document.querySelectorAll("[data-force-warnings]").forEach((el) => {
      const index = Number(el.dataset.forceWarnings);
      el.innerHTML = issues
        .filter((x) => x.trialIndex === index)
        .map((x) => `<div class="inline-issue">${E(x.message)}</div>`)
        .join("");
    });
  }
  function addForcePoint(trialIndex) {
    const row = state.data.imtp[trialIndex];
    if (!row) return;
    row.timePoints ||= [];
    const times = row.timePoints
        .map((x) => N(x.timeMs))
        .filter((x) => x !== null),
      next = times.length ? Math.max(...times) + 100 : 100;
    row.timePoints.push({ id: uid(), timeMs: next, force: "", rfd: "" });
    M.syncIMTPLegacy(row);
    persist();
    renderEntry();
    reportDirty = true;
    document
      .querySelector(
        `[data-path="data.imtp.${trialIndex}.timePoints.${row.timePoints.length - 1}.force"]`,
      )
      ?.focus();
  }
  function removeForcePoint(trialIndex, pointIndex) {
    const row = state.data.imtp[trialIndex];
    if (!row) return;
    rememberDeletion("point", trialIndex, pointIndex);
    row.timePoints.splice(pointIndex, 1);
    M.syncIMTPLegacy(row);
    persist();
    renderEntry();
    reportDirty = true;
    rowFocus(
      `data.imtp.${trialIndex}.timePoints.${Math.max(0, pointIndex - 1)}.force`,
    );
  }
  function addIMTPEntryTime() {
    try {
      const value=$("imtpNewTime")?.value;
      const time=window.RingsideAcquisition.addIMTPTime(state,value);
      state.data.imtp.forEach(M.syncIMTPLegacy);
      changed(false);renderEntry();toast("已添加 "+time+" ms 时间点");
    } catch(error) {$("imtpTimeError").textContent=error.message;}
  }
  function imtpForm() {
    const forceInput = (path, value, opts = {}) =>
      input(path, value, { ...opts, allowNegative: true });
    const selectedCMJ = M.stats(effectiveRecord()).raw.cmj?.selectedRows || [];
    const duration = selectedCMJ.length && selectedCMJ.every(row => positive(row.propulsiveDurationMs))
      ? selectedCMJ.reduce((sum, row) => sum + Number(row.propulsiveDurationMs), 0) / selectedCMJ.length : null;
    const windowLabel = duration === null ? "匹配 CMJ 推进期冲量 N·s" : `0–${F(duration, 2)} ms 冲量 N·s`;
    let h =
      '<p class="intro">逐次填写峰值与实测时间点。起点力未知时留空。</p>'+`<details class="supplement"><summary>管理时间点</summary><div class="row"><label class="field"><span>新增时间点 ms</span><input id="imtpNewTime" type="number" min="0.001" step="any" aria-label="新增时间点 ms"></label><button class="btn small" onclick="App.addIMTPEntryTime()">添加到各试次与模板</button></div><p id="imtpTimeError" class="field-error"></p><p class="note">已有时间点及新增时间点会保留在同一个 IMTP 模板内。</p></details>`;
    h += `<p class="note" data-cmj-window>${duration === null ? "在 CMJ 中录入本次采用试次的推进期时长后，这里会显示对应的 IMTP 冲量窗口。" : `本次 CMJ 推进期 ${F(duration, 2)} ms：请查找 IMTP 发力起点后 0–${F(duration, 2)} ms 的实测冲量。`}</p>`;
    h += field(
      "协议 / 设备",
      input("protocol.imtp", state.protocol.imtp, { type: "text" }),
    );
    h += '<button type="button" class="btn small" onclick="App.addRow(\'imtp\')">＋ 新增试次</button>';
    h += state.data.imtp
      .map((row, i) => {
        const points = row.timePoints || [];
        return `<article class="imtp-attempt"><div class="imtp-attempt-head"><h4>试次 ${i + 1}</h4><button class="remove" aria-label="删除试次 ${i + 1}" onclick="App.removeRow('imtp',${i})">删除试次</button></div><div class="form-grid">${field("峰值力 N", forceInput("data.imtp." + i + ".peakForce", row.peakForce, { label: "试次" + (i + 1) + " 峰值力 N" }))}${field("发力起点力 F0 · N", forceInput("data.imtp." + i + ".baselineForce", row.baselineForce, { label: "试次" + (i + 1) + " 发力起点力 N", placeholder: "未知留空；已知零填写0" }))}${field("峰值发生时间 ms", input("data.imtp." + i + ".peakTimeMs", row.peakTimeMs, { label: "试次" + (i + 1) + " 峰值时间 ms", min: 0.000001, placeholder: "未知留空" }))}</div><p class="force-help">RFD 固定采用发力起点至该时间的平均值；力值和 RFD 同时填写时，以力值绘图。</p>${
          points.length
            ? table(
                ["时间 ms", "实测力 N", "0–t 平均 RFD N/s", ""],
                points.map((point, j) => [
                  input(`data.imtp.${i}.timePoints.${j}.timeMs`, point.timeMs, {
                    min: 0.000001,
                    label: "时间 ms",
                  }),
                  forceInput(
                    `data.imtp.${i}.timePoints.${j}.force`,
                    point.force,
                    {
                      label: point.timeMs + " ms 实测力 N",
                    },
                  ),
                  forceInput(`data.imtp.${i}.timePoints.${j}.rfd`, point.rfd, {
                    label: "0–" + point.timeMs + " ms 平均 RFD N/s",
                  }),
                  `<button class="remove" aria-label="删除 ${point.timeMs} ms 时间点" onclick="App.removeForcePoint(${i},${j})"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`,
                ]),
              )
            : '<div class="empty">尚未录入时间点；只有峰值时，报告显示峰值参考线。</div>'
        }<button class="btn small" style="margin-top:12px" onclick="App.addForcePoint(${i})">＋ 时间点</button><details class="supplement"><summary>冲量（用于 iDSI）</summary><div class="form-grid">${field("0–250 ms 冲量 N·s", input(`data.imtp.${i}.impulse250`, row.impulse250, {label:`试次${i+1} 0–250 ms 冲量 N·s`}))}${field(windowLabel, input(`data.imtp.${i}.matchedImpulse`, row.matchedImpulse, {label:`试次${i+1} ${windowLabel}`}))}${field("匹配时窗长度 ms", input(`data.imtp.${i}.matchedDurationMs`, row.matchedDurationMs, {label:`试次${i+1} 匹配时窗长度 ms`}))}</div><p class="note">填写设备从发力起点积分的结果；匹配时窗须与本次采用的 CMJ 推进期时长一致。</p></details><div class="form-grid">${T.repeatPolicy(state, "imtp").fields.map((d) => field(d.name + " " + d.unit, forceInput(`data.imtp.${i}.metrics.${d.id}`, row.metrics?.[d.id] ?? ""))).join("")}${field("试次备注", input(`data.imtp.${i}.notes`, row.notes || "", { type: "text" }))}</div><div data-force-warnings="${i}"></div></article>`;
      })
      .join("");
    return (
      h +
      '<button class="btn small" onclick="App.addRow(\'imtp\')">＋ 新增试次</button>'
    );
  }
  function persist({duringTransfer = false, longitudinalDisplay = false, horizontalDisplay = false, teamDisplay = false, readOnlyRecord = false} = {}) {
    const displaySave = reports.pendingDisplaySave();
    if (displaySave && !longitudinalDisplay && !horizontalDisplay && !teamDisplay)
      return displaySave.then(() => persist({duringTransfer,readOnlyRecord}));
    if (!library || !repository) return Promise.resolve(false);
    if (libraryTransferActive && !duringTransfer) return Promise.resolve(false);
    if (state) { try { if (!reports.active()&&!readOnlyRecord) M.applyAge(state); M.validateAthleteContext(state); } catch (error) { $("saveStatus").textContent="保存失败 · "+error.message;return Promise.resolve(false); } }
    clearTimeout(saveTimer); saveTimer = null;
    if (entrySession?.records.some(r => r.recordId === state?.recordId)) {
      const index = entrySession.records.findIndex(r => r.recordId === state.recordId);
      entrySession.records[index] = state;
      return persistSessionRecord(state);
    }
    const record = state, content = record ? recordContent(record) : "";
    const modified = record && (queuedRecords.get(record.recordId)?.content ?? recordBaselines.get(record.recordId)) !== content;
    if (modified) record.updated = now();
    if (record) {
      const a = library.athletes.find(a => a.id === record.athleteId);
      if (!a) return Promise.resolve(false);
      a.name = a.profile?.name || a.name;
      const index = a.records.findIndex(r => r.recordId === record.recordId), item = window.RingsideStore.summary(record);
      if (index < 0) a.records.push(item); else a.records[index] = item;
    }
    if (modified) library.updated = now();
    const sequence = ++saveSequence;
    if (modified) queuedRecords.set(record.recordId,{sequence,content});
    const snapshot = record ? copy(record) : null;
    const longitudinalDocuments = copy(library.longitudinalReports || []);
    const selection = {activeAthleteId:library.activeAthleteId || "",activeRecordId:library.activeRecordId || ""};
    $("saveStatus").textContent = "正在保存…";
    pendingSaves++;
    const saving = entryPersistQueue.then(async () => {
      const writeRecord = record && recordBaselines.get(record.recordId) !== content;
      let checks = {};
      if (writeRecord) {
        const stored = await repository.loadRecord(record.recordId);
        if (recordStorageBaselines.has(record.recordId) ? !stored || recordContent(stored) !== recordStorageBaselines.get(record.recordId) : !!stored)
          throw Error("此记录已在其他页面修改或删除，当前输入已保留，请核对后重新打开记录");
        checks = {expectedRecords:{[record.recordId]:JSON.stringify(stored ?? null)}};
      }
      const options = {selection};
      const serializedDocuments = JSON.stringify(longitudinalDocuments);
      if (serializedDocuments !== longitudinalStoredJSON) {
        checks.expectedLongitudinalReports = longitudinalStoredJSON;
        options.longitudinalReports = longitudinalDocuments;
      }
      await repository.saveRecords(writeRecord ? [snapshot] : [], checks, options);
      longitudinalStoredJSON = serializedDocuments;
      if (writeRecord) rememberRecordBaseline(snapshot);
      if (!await horizontal.save()) throw Error("横向报告尚未保存，请重试");
      if (!await team.save()) throw Error("团队报告尚未保存，请重试");
    });
    const task = saving.then(() => {
      if (sequence === saveSequence) { storageFailed = false; $("saveStatus").textContent = ""; if (state) refreshEntryChrome(); }
      return true;
    }).catch(error => {
      storageFailed = true; $("saveStatus").textContent = "保存失败 · " + error.message;
      if (state) refreshEntryChrome(); return false;
    }).finally(() => { pendingSaves--; if(record&&queuedRecords.get(record.recordId)?.sequence===sequence)queuedRecords.delete(record.recordId); });
    entryPersistQueue = task; return task;
  }
  function persistSessionRecord(record) {
    saveEntrySession();
    const session = entrySession;
    const task = entryPersistQueue.then(async () => {
      if (!session || session !== entrySession) return false;
      const pending = !session.savedIds.has(record.recordId);
      if (pending && !window.RingsideEntrySession.hasManualData(session, record)) { saveEntrySession(); refreshEntryChrome(); return true; }
      const content = recordContent(record);
      if (!pending && recordBaselines.get(record.recordId) === content) return true;
      const snapshot = copy(record), next = copy(library), newAthletes = [];
      snapshot.updated = now();
      const stored = await repository.loadRecord(record.recordId);
      if (pending ? !!stored : !stored || recordContent(stored) !== recordBaselines.get(record.recordId))
        throw Error("此记录已在其他页面修改或删除，当前输入已保留，请核对后重新打开记录");
      if (session !== entrySession) return false;
      let owner = next.athletes.find(a => a.id === record.athleteId && !a.deletedAt && !a.archived);
      if (!owner && pending) {
        const profile = session.pendingAthletes.find(a => a.id === record.athleteId);
        if (profile) { owner = copy(profile); next.athletes.push(owner); newAthletes.push(owner); }
      }
      if (!owner) throw Error("运动员已不存在或已归档");
      M.validateRecord(snapshot);
      const index = owner.records.findIndex(r => r.recordId === record.recordId), summary = window.RingsideStore.summary(snapshot);
      if (index < 0) owner.records.push(summary); else owner.records[index] = summary;
      next.activeAthleteId = snapshot.athleteId; next.activeRecordId = snapshot.recordId; next.updated = now();
      pendingSaves++; $("saveStatus").textContent = "正在保存…";
      try {
        await repository.saveRecords([snapshot], {expectedRecords:{[record.recordId]:JSON.stringify(stored ?? null)}}, {
          newAthletes, selection:{activeAthleteId:snapshot.athleteId,activeRecordId:snapshot.recordId}
        });
        library = next; record.updated = snapshot.updated;
        session.savedIds.add(record.recordId); rememberRecordBaseline(snapshot);
        storageFailed = false; $("saveStatus").textContent = ""; saveEntrySession(); refreshEntryChrome(); return true;
      } finally { pendingSaves--; }
    }).catch(error => { storageFailed = true; $("saveStatus").textContent = "保存失败 · " + error.message; saveEntrySession(); refreshEntryChrome(); return false; });
    entryPersistQueue = task; return task;
  }
  function changed(render = true) {
    saveEntrySession();
    clearTimeout(saveTimer);
    reportDirty = true;
    const id = state.recordId;
    saveTimer = setTimeout(() => {
      if (state.recordId !== id) return;
      persist();
      if (ui.mode === "report" && render) renderReport();
      else renderNarrativeStatus();
      if (ui.mode === "entry" && entryTab === "imtp") updateForceWarnings();
      updateJumpEntryResults();
      if (["fvp_sj", "fvp_cmj"].includes(entryTab))
        window.RingsideFVPEntry?.update?.(state, entryTab, $("entryContent"));
      if (entryTab === "sprint_fvp") window.RingsideSprintFVPEntry?.update?.(state, $("entryContent"));
      refreshEntryChrome();
    }, 180);
  }
  function toast(t, scope = "") {
    if (scope === "ai" && !isAIView()) return;
    $("toast").dataset.scope = scope;
    $("toast").textContent = t;
    $("toast").style.display = "block";
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => ($("toast").style.display = "none"), 3800);
  }
  function modal(id) {
    closeMobileSidebar();
    modalFocus.set(id, document.activeElement);
    document
      .querySelectorAll(".modal-backdrop.show")
      .forEach((el) => el.classList.remove("show"));
    $(id).classList.add("show");
    $("workspace").inert = true;
    $("sidebar").inert = true;
    document.body.style.overflow = "hidden";
    (
      [
        ...$(id).querySelectorAll(
          '[data-initial-focus],input:not([type="hidden"]),select,textarea',
        ),
      ].find((el) => el.offsetParent && !el.disabled && !el.readOnly) ||
      $(id).querySelector("button")
    )?.focus();
  }
  function close(id) {
    if (id === "managementModal" && window.RingsideManagement.beforeModalClose?.(id) === false) return false;
    if ((id === "catalogModal" || id === "unitModal") && catalogEdit?.submitting) return false;
    if(id==="excelModal"&&window.RingsideExcelFlow?.isBusy())return;
    if(id==="excelModal")window.RingsideExcelFlow?.cancel();
    if (id === "newAthleteModal" && ui.mode === "creation") return cancelCreation();
    const returnToCatalog =
      id === "unitModal" && unitChange?.kind === "catalog";
    if (id === "recoveryModal" && recovery?.mode === "startup")
      return toast("请先修正并恢复数据，原始内容可下载保留");
    if (id === "entryModal" || id === "settingsModal") return back();
    $(id)?.classList.remove("show");
    if (id === "managementModal") window.RingsideManagement.afterModalClose?.(id);
    if (id === "newAthleteModal") creation = null;
    if (id === "unitModal") unitChange = null;
    if (id === "catalogModal") {
      window.RingsideGenericReportUI?.destroy();
      catalogEdit = null;
    }
    document.body.style.overflow = "";
    $("workspace").inert = false;
    $("sidebar").inert =
      usesDrawer() || ui.sidebarCollapsed;
    modalFocus.get(id)?.focus({ preventScroll: true });
    modalFocus.delete(id);
    if (returnToCatalog && catalogEdit) {
      modal("catalogModal");
      $("catalogUnit").focus();
    }
    persist();
  }
  function cancelJob({ preserveModalId = "" } = {}) {
    if (job) job.controller.abort();
    job = null;
    jobSequence++;
    pendingAI = null;
    setAIStatus("idle");
    document
      .querySelectorAll(".modal-backdrop")
      .forEach((el) => { if (el.id !== preserveModalId) el.classList.remove("show"); });
    const modalOpen = !!document.querySelector(".modal-backdrop.show");
    document.body.style.overflow = modalOpen ? "hidden" : "";
    $("workspace").inert = modalOpen;
    $("sidebar").inert =
      modalOpen || usesDrawer() || ui.sidebarCollapsed;
    $("tooltip").style.display = "none";
    renderNarrativeStatus();
  }
  async function switchRecord(a, r, options = {}) {
    if(reportSetup&&!options.reportSetup&&!options.longitudinal&&!options.horizontal&&!options.team)discardReportSetup();
    const preparedSelection = !!(options.reportSetup || options.longitudinal || options.horizontal || options.team);
    const sequence = ++selectionSequence;
    const current=()=>sequence===selectionSequence&&(!options.isCurrent||options.isCurrent());
    if (!options.longitudinal && !options.horizontal && !options.team) reports.cancelPending();
    if(reportEditInfo(document.activeElement))commitReportControl(document.activeElement);
    if (state) { captureReportUI(); saveEditor(); }
    if (!await persist({duringTransfer:!!options.duringTransfer,readOnlyRecord:!!options.team})) return false;
    if (!current()) return false;
    await leaveEntrySession();
    const stored = r ? await repository.loadRecord(r.recordId) : null;
    if (!current()) return false;
    const upgrade = stored && !((options.longitudinal || options.horizontal || options.team) && !options.edit) ? upgradeDemo(stored) : {changed:false};
    const loaded = stored ? M.normalizeRecord(upgrade.record || stored) : null;
    if (loaded && options.longitudinal && !options.edit) M.applyAge(loaded);
    if (upgrade.changed) {
      await repository.save(library, [loaded]);
      const index = a.records.findIndex(item => item.recordId === loaded.recordId);
      if (index >= 0) a.records[index] = window.RingsideStore.summary(loaded);
    }
    if (!current()) return false;
    const previousStored=upgrade.changed?copy(loaded):stored;
    const nextTitle=options.reportTitle===undefined?undefined:String(options.reportTitle).trim()||window.RingsideReportTitle.defaultTitle;
    const titleChanged=!!loaded&&nextTitle!==undefined&&loaded.views?.reportTitle!==nextTitle;
    if(titleChanged){loaded.views={...loaded.views,reportTitle:nextTitle};}
    if(preparedSelection){
      try{await repository.saveRecords(titleChanged?[loaded]:[],titleChanged?{expectedRecords:{[loaded.recordId]:JSON.stringify(previousStored)}}:{}, {selection:{activeAthleteId:a?.id||"",activeRecordId:loaded?.recordId||""}});}
      catch(error){$("saveStatus").textContent="保存失败 · "+error.message;throw error;}
      if(!current()){
        if(titleChanged){const committed=await repository.loadRecord(loaded.recordId);if(JSON.stringify(committed)===JSON.stringify(loaded))await repository.saveRecords([previousStored],{expectedRecords:{[loaded.recordId]:JSON.stringify(committed)}});}
        await persist({readOnlyRecord:true});return false;
      }
    }
    if (!options.longitudinal && !options.horizontal && !options.team) { reportDataReturn=null;reports.clear(); }
    cancelJob();
    state = loaded; library.activeAthleteId = a?.id || ""; library.activeRecordId = loaded?.recordId || "";
    if (loaded) { rememberRecordBaseline(loaded, upgrade.changed || titleChanged ? loaded : stored); ui.lastViewed ||= {}; ui.lastViewed[a.id] = loaded.recordId; }
    entryTab = options.edit && state ? orderedEntryProjects()[0]?.id || "plan" : "athlete"; isoFilter = "all"; reportDirty = true;
    const saved = loaded && ui.records[loaded.recordId];
    ui.reportScroll = saved?.reportScroll || 0; ui.detailOpen = {...saved?.detailOpen};
    ui.mode = options.edit && loaded ? "entry" : "report";
    if(!preparedSelection&&!await persist({duringTransfer:!!options.duringTransfer,readOnlyRecord:!!options.team}))return false;
    renderReport(false);
    if (ui.mode === "entry") renderEntry();
    renderWorkspace(); closeMobileSidebar(); window.scrollTo({top:ui.mode === "report" ? ui.reportScroll:0,behavior:"instant"});
    return true;
  }
  async function selectAthlete(id) {
    closeAthleteChooser();
    if (!id) return switchRecord(null, null);
    const a = library.athletes.find(a => a.id === id && !a.deletedAt && !a.archived);
    if (!a) return;
    const records = a.records.filter(r => !r.deletedAt && !r.archived);
    const r = records.find(r => r.recordId === ui.lastViewed?.[id]) || M.latestRecord({records});
    return switchRecord(a,r);
  }
  async function selectRecord(id) {
    const a = activeAthlete(), r = a?.records.find(r => r.recordId === id && !r.deletedAt);
    if (!id) return switchRecord(a,null);
    if (r) return switchRecord(a,r);
  }
  async function openManagedRecord(athleteId, recordId, edit = false) {
    const a = library.athletes.find(a => a.id === athleteId), r = a?.records.find(r => r.recordId === recordId);
    if (!a || !r) return;
    close("managementModal");
    if (edit) entryReturn = { mode:"management", tab:window.RingsideManagement.tab(), athleteId:library.activeAthleteId, recordId:library.activeRecordId };
    return switchRecord(a,r,{edit});
  }
  function openNewAthlete() {
    openManagement("athletes"); window.RingsideManagement.editAthlete();
  }
  function inheritConfiguration(r, source) {
    for (const k of [
      "enabled",
      "definitions",
      "customTests",
      "axes",
      "rules",
      "lvp",
      "protocol",
      "views",
      "imtpConfig",
      "cmjConfig",
      "derivedEnabled",
      "fvpConfig",
      "fvpAnalysis",
      "fvpView",
      "sprintFvpConfig",
      "sprintFvpAnalysis",
      "sprintFvpView",
    ])
      if (source[k]) r[k] = copy(source[k]);
    r.dsi = { ...copy(source.dsi), force: "", confirmed: false };
    r.impulseConfig = { confirmed:false };
    r.thresholds = { ...copy(source.thresholds), lt1: "", lt2: "" };
    r.data.iso = copy(source.data.iso).map((x) => ({
      ...x,
      left: "",
      right: "",
      center: "",
      painLeft: false,
      painRight: false,
      painCenter: false,
      notes: "",
    }));
    r.balancePairs = copy(source.balancePairs);
    r.customValues = Object.fromEntries(
      r.definitions
        .filter((d) => T.isManualMetric(d))
        .map((d) => [d.id, { value: "", notes: "" }]),
    );
    return r;
  }
  async function createAthlete(name) {
    if (!String(name||"").trim()) return;
    return updateAthleteProfile("",M.profileFromRecord({name:String(name).trim()}));
  }
  async function newTest(athleteId) { return startDataEntry(athleteId || activeAthlete()?.id); }
  function pathLabel(path) {
    const p = path.split("."),
      names = {
        name: "姓名 / 编号",
        age: "年龄",
        sex: "性别",
        mass: "体重 kg",
        height: "高度 cm",
        sport: "专项",
        dominantHand: "惯用手",
        sportLevel: "水平 / 级别",
        date: "测试日期",
        cycle: "训练周期",
        injury: "既往损伤与当前症状",
        notes: "补充说明",
        left: "左侧",
        right: "右侧",
        center: "中线",
        score: "动作评分",
        pain: "疼痛／清除阳性",
        painLeft: "左侧疼痛",
        painRight: "右侧疼痛",
        painCenter: "中线疼痛",
        unit: "单位",
        target: "评价目标",
        load: "负荷 kg",
        distanceCm: "蹬伸距离 cm",
        distanceSource: "蹬伸距离来源",
        device: "测量设备",
        posture: "起始姿势 / 目标蹲深",
        excluded: "排除此试次",
        exclusionReason: "排除原因",
        velocity: "速度 m/s",
        speed: "速度 m/s",
        force: "力 N",
        reps: "有效次数",
        distance: "距离 m",
        lactate: "乳酸 mmol/L",
        hr: "心率 bpm",
        side: "侧别",
        method: "测量方法",
        partial: "末级未完成秒数",
        modality: "测试方式",
        oxygenLabel: "报告摄氧量名称",
        vo2: "摄氧量",
        vo2Unit: "摄氧量单位",
        peakHr: "峰值心率 bpm",
        rer: "峰值 RER",
        activeStiffness: "设备 Active Stiffness",
        activeStiffnessInputUnit: "刚度录入单位",
        propulsiveDurationMs: "推进期时长 ms",
        propulsiveImpulse: "推进期冲量 N·s",
        location: "身体部位",
        referenceEnabled: "启用匹配评价标准",
        ability: "能力分类",
        direction: "评价方向",
        category: "报告分类",
        source: "参考来源",
        protocol: "测试协议",
        region: "人体区域",
        mvt: "MVT m/s",
        metric: "速度口径",
        definition: "力定义",
        confirmed: "协议可比确认",
        lt1: thresholdLabel("lt1") + " m/s",
        lt2: thresholdLabel("lt2") + " m/s",
        asymAmber: "双侧差异关注阈值 %",
        asymRed: "双侧差异重点关注阈值 %",
        absoluteAmber: "绝对力量关注比例 %",
        scoreAmber: "能力关注阈值",
        scoreGreen: "能力达成阈值",
        cmjUnit: "CMJ 力单位",
        cmjDefinition: "CMJ 力定义",
        showPoints: "显示实测点",
        showBand: "显示95%置信带",
        showEstimate: "显示估计点",
      };
    const suffix = names[p.at(-1)] || p.at(-1);
    if (p[0] === "athlete") return p[1] === "height" ? "身高 cm" : suffix;
    if (p[0] === "customValues")
      return (
        (definition(p[1])?.name || "自定义指标") +
        " · " +
        (p[2] === "value" ? "结果 " + (definition(p[1])?.unit || "") : suffix)
      );
    if (p[0] === "definitions")
      return (state.definitions[Number(p[1])]?.name || "指标") + " · " + suffix;
    if (p[0] === "data") {
      const project = allProjects().find((test) => test.id === p[1]),
        test = project ? T.displayName(project, state) : M.TESTS.find((t) => t[0] === p[1])?.[1] || p[1],
        row = state.data[p[1]]?.[Number(p[2])];
      const detail =
        p[1] === "iso" && row
          ? M.REG[row.region] + " · " + row.direction
          : p[1] === "fms" && row
            ? row.name
            : row
              ? "尝试 " + (Number(p[2]) + 1)
              : "";
      return [test, detail, suffix].filter(Boolean).join(" · ");
    }
    return suffix;
  }
  function projectPickerOptions(enabled, forCreation = false) {
    const projects=(forCreation?T.describe(library.catalog):allProjects()).filter(t=>!library.catalog.tests.find(x=>x.id===t.id)?.disabled||(!forCreation&&state.enabled[t.id]));
    const source=forCreation?library.catalog:state,computed=forCreation?null:M.stats(effectiveRecord());
    return {source,projects,showOrder:false,context:forCreation?"creation":"record",
      selection:{testIds:projects.filter(t=>enabled[t.id]).map(t=>t.id),isoDirectionIds:forCreation?(creation.isoDirectionIds||[]):M.selectedIsoRows(state).map(r=>r.id)},
      isoRows:forCreation?(creation.isoCatalog||M.isoRows()):M.isoDirectionCatalog(state),
      blockedIds:projects.filter(t=>projectBlocked(t.id)&&(forCreation||(Array.isArray(state.catalogAppliedTests)&&!state.catalogAppliedTests.includes(t.id))||!state.definitions.some(d=>d.testId===t.id))).map(t=>t.id),
      statuses:forCreation?{}:Object.fromEntries(projects.map(t=>[t.id,M.recordProgressDetail(state,t.id,computed)?.detail||"未录入"])),
      onChange(next){
        if(forCreation){creation.enabled=Object.fromEntries(library.catalog.tests.map(t=>[t.id,next.testIds.includes(t.id)]));creation.isoDirectionIds=[...next.isoDirectionIds];refreshCreationCount();}
        else{
          for(const id of next.testIds)if(!state.enabled[id]&&!installCatalogProject(id)){toast("请先确认项目目录定义");return false;}
          state.enabled=Object.fromEntries([...new Set([...Object.keys(state.enabled), ...next.testIds])].map(id=>[id,next.testIds.includes(id)]));
          M.setIsoDirectionSelection(state,next.isoDirectionIds);
          if(!next.isoDirectionIds.length)state.enabled.iso=false;
          changed(false);refreshEntryChrome();
        }
      }};
  }
  function projectPicker(enabled,forCreation=false){return window.RingsidePicker.render(projectPickerOptions(enabled,forCreation));}
  function bindProjectPicker(container,forCreation=false){window.RingsidePicker.bind(container,projectPickerOptions(forCreation?creation.enabled:state.enabled,forCreation));}
  function installIsoSelection(record,ids,rows=[]){
    for(const row of rows)if(ids.includes(row.id)&&!record.data.iso.some(r=>r.id===row.id)&&!M.isoRows().some(r=>r.id===row.id)){
      const blank=copy(row);delete blank.trials;for(const key of ["left","right","center","target","notes"])blank[key]="";for(const key of ["painLeft","painRight","painCenter"])blank[key]=false;record.data.iso.push(blank);
    }
    M.setIsoDirectionSelection(record,ids);
  }
  function selectProjects(group, checked, forCreation = false) {
    const container = forCreation ? $("creationProjects") : $("entryContent");
    container
      .querySelectorAll('input[type="checkbox"][data-project-group]')
      .forEach((control) => {
        const id = control.value;
        if (
          control.disabled ||
          (group !== "all" && control.dataset.projectGroup !== group)
        )
          return;
        if (!forCreation && checked && !installCatalogProject(id)) return;
        control.checked = checked;
        if (forCreation) creation.enabled[id] = checked;
        else state.enabled[id] = checked;
      });
    if (forCreation) refreshCreationCount();
    else {
      changed(false);
      refreshEntryChrome();
    }
  }
  function refreshCreationCount() {
    if (!creation) return;
    const count = Object.values(creation.enabled).filter(Boolean).length;
    $("creationCount").textContent = count + " 项已选";
    document
      .querySelectorAll("[data-creation-count]")
      .forEach((el) => (el.textContent = count + " 项已选"));
    $("creationSubmit").disabled = creation.submitting || count === 0 || (creation.enabled.iso && !creation.isoDirectionIds?.length);
  }
  async function startDataEntry(athleteId = "", newAthlete = false, requestedIds = null) {
    if (managementNavigationBlocked()) return false;
    if (window.RingsideManagement.beforeLeave?.("entry") === false) return false;
    if (creation?.submitting) return;
    if (!library) return;
    if(reportSetup)discardReportSetup();
    if(longitudinal.selection()||horizontal.selection()||team.selection()){saveEditor();if(!await persist())return;reports.clear();cancelJob();}
    const wanted = requestedIds || (athleteId ? [athleteId] : []);
    if (wanted.some(id=>!library.athletes.some(a=>a.id===id&&!a.deletedAt&&!a.archived))) return toast("所选运动员已归档或移入回收站，请先恢复");
    if (entrySession) {
      const owners = new Set(entrySession.records.map(r=>r.athleteId));
      if (!newAthlete && (!wanted.length || wanted.length===owners.size && wanted.every(id=>owners.has(id)))) {ui.mode="entry";renderEntry();renderWorkspace();return;}
      if (!confirm("当前还有一次录入。开始新的测试前，将保存已录入的数据并结束当前录入。是否继续？")) return;
      saveEditor(); if (!await persist()) return;
      await entryPersistQueue; await leaveEntrySession();
    }
    if (creation) {
      if (!newAthlete && (!wanted.length || wanted.length===creation.ownerIds.length && wanted.every(id=>creation.ownerIds.includes(id)))) {ui.mode="creation";renderWorkspace();return;}
      if (!confirm("已有尚未开始的测试设置，是否改为为本次所选运动员设置测试？")) return;
      creation = null;
    }
    captureReportUI();saveEditor();if(!await persist())return;
    const owner=library.athletes.find(a=>a.id===athleteId&&!a.deletedAt&&!a.archived);
    creation={kind:newAthlete?"athlete":"record",ownerId:owner?.id||"",ownerIds:owner?[owner.id]:[],returnMode:ui.mode,returnTab:window.RingsideManagement.tab(),returnAthleteId:library.activeAthleteId,returnRecordId:library.activeRecordId,step:"select",isoDirectionIds:[],isoCatalog:M.isoRows(),enabled:Object.fromEntries(library.catalog.tests.map(t=>[t.id,false])),profile:{name:"",sex:"未注明",sport:"",dominantHand:"未注明",sportLevel:""},evaluationProfileId:library.defaultEvaluationProfileId,testPlanId:"",submitting:false};
    $("creationProfileFields").innerHTML=window.RingsideProfile.render(creation.profile,{creation:true,groups:library.groups,groupId:"",classifications:library.classifications});
    window.RingsideProfile.bind($("creationProfileFields"),library.classifications);
    creation.contexts={};creation.previousContexts={};
    $("creationAthleteSearch").value="";$("creationDate").value=today();$("creationError").hidden=true;
    $("creationGroupFilter").innerHTML='<option value="">全部队伍</option>'+(library.groups||[]).filter(g=>!g.deletedAt).map(g=>`<option value="${E(g.id)}">${E(g.name)}</option>`).join("");
    ui.mode="creation";renderCreationAthletes();renderCreationStep();renderWorkspace();closeMobileSidebar();window.scrollTo({top:0,behavior:"instant"});
    const draft=creation;
    if(owner){if(!await creationChooseAthlete(owner.id)||creation!==draft)return;renderCreationStep();}
    if(creation!==draft)return;
    $(newAthlete?"newAthleteName":"creationAthleteSearch").focus();
    return copy(creation);
  }
  async function startTeamDataEntry(ids, groupId = "") {
    const selected=[...new Set(ids||[])];
    if(!selected.length)return toast("请选择运动员");
    const started=await startDataEntry(selected[0],false,selected);
    if(!started || !creation || ui.mode!=="creation")return;
    creation.ownerIds=selected;creation.ownerId=selected[0];
    if(groupId)$("creationGroupFilter").value=groupId;
    renderCreationAthletes();
  }
  function openCreation(kind, owner = activeAthlete()) { return startDataEntry(kind==="record"?owner?.id:"",kind==="athlete"); }
  function renderCreationAthletes() {
    if(!creation)return;
    const q=$("creationAthleteSearch").value.trim().toLocaleLowerCase();
    const group=$("creationGroupFilter").value,all=library.athletes.filter(a=>!a.archived&&!a.deletedAt);
    const athletes=all.filter(a=>(!group||a.groupId===group)&&(!q||[a.name,currentSport(a.profile),a.id].join(" ").toLocaleLowerCase().includes(q)));
    $("creationAthletes").innerHTML=athletes.length?athletes.map(a=>`<label class="creation-person check-line"><input type="checkbox" data-creation-athlete="${E(a.id)}" ${creation.ownerIds.includes(a.id)?"checked":""} onchange="App.toggleCreationAthlete(this.dataset.creationAthlete,this.checked)"><span><strong>${E(a.name)}</strong><small>${E(currentSport(a.profile)||"未填专项")} · ${E(a.id.slice(-6))}</small></span></label>`).join(""):'<p class="note">没有匹配的运动员</p>';
    $("creationAthleteCount").textContent=`已选 ${creation.ownerIds.length} 人`;
    $("creationAthleteSelect").innerHTML='<option value="">选择运动员</option>'+all.map(a=>`<option value="${E(a.id)}" ${a.id===creation.ownerId?"selected":""}>${E(a.name)}</option>`).join("");
  }
  function toggleCreationAthlete(id,checked) {
    if(!creation||creation.submitting)return;
    if(checked&&!creation.ownerIds.includes(id)){if(creation.ownerIds.length>=300){toast("一次最多选择 300 名运动员");renderCreationAthletes();return;}creation.ownerIds.push(id);}
    else if(!checked)creation.ownerIds=creation.ownerIds.filter(x=>x!==id);
    creation.ownerId=creation.ownerIds.length===1?creation.ownerIds[0]:"";
    creation.selectionToken=(creation.selectionToken||0)+1;renderCreationAthletes();
  }
  function selectCreationAthletes(checked) {
    if(!creation||creation.submitting)return;
    if(!checked){creation.ownerIds=[];creation.ownerId="";creation.selectionToken=(creation.selectionToken||0)+1;renderCreationAthletes();return;}
    const ids=[...$("creationAthletes").querySelectorAll("[data-creation-athlete]")].map(el=>el.dataset.creationAthlete);
    creation.ownerIds=[...new Set([...creation.ownerIds,...ids])].slice(0,300);creation.ownerId=creation.ownerIds.length===1?creation.ownerIds[0]:"";creation.selectionToken=(creation.selectionToken||0)+1;renderCreationAthletes();
  }
  function creationAthleteMode(mode) {
    if(!creation||creation.submitting)return;
    const kind=mode==="new"?"athlete":"record";
    if(creation.kind!==kind){
      creation.kind=kind;creation.ownerId="";creation.ownerIds=[];creation.loadedOwnerId="";
      creation.selectionToken=(creation.selectionToken||0)+1;
      creation.profile={name:"",sex:"未注明",sport:"",dominantHand:"未注明",sportLevel:""};
      creation.contexts={};creation.previousContexts={};creation.contextOwnerId="";creation.setupPrepared=false;
      $("creationProfileFields").innerHTML=window.RingsideProfile.render(creation.profile,{creation:true,groups:library.groups,groupId:"",classifications:library.classifications});
      window.RingsideProfile.bind($("creationProfileFields"),library.classifications);
      creation.testPlanId="";creation.evaluationProfileId=library.defaultEvaluationProfileId;
      creation.enabled=Object.fromEntries(library.catalog.tests.map(t=>[t.id,false]));creation.isoDirectionIds=[];creation.isoCatalog=M.isoRows();
      $("creationSource").textContent="";renderCreationAthletes();
    }
    renderCreationStep();
  }
  async function creationChooseAthlete(id) {
    if(!creation||creation.submitting||creation.kind!=="record")return false;
    const owner=library.athletes.find(a=>a.id===id&&!a.deletedAt&&!a.archived);
    const draft=creation;draft.ownerId=owner?.id||"";draft.ownerIds=owner?[owner.id]:[];renderCreationAthletes();
    const token=draft.selectionToken=(draft.selectionToken||0)+1;
    if(!owner)return false;
    if(draft.loadedOwnerId===id)return true;
    const summary=M.latestRecord({records:owner.records.filter(r=>!r.deletedAt)}),latest=summary?await repository.loadRecord(summary.recordId):null;
    if(creation!==draft||draft.kind!=="record"||draft.ownerId!==id||draft.selectionToken!==token)return false;
    draft.profile=copy(owner.profile);draft.loadedOwnerId=id;draft.testPlanId="";
    draft.isoDirectionIds=latest?M.selectedIsoRows(latest).map(r=>r.id):[];
    draft.isoCatalog=latest?M.isoDirectionCatalog(latest):M.isoRows();
    draft.evaluationProfileId=latest&&Object.hasOwn(latest,"evaluationProfileId")?latest.evaluationProfileId:library.defaultEvaluationProfileId;
    draft.enabled=Object.fromEntries(library.catalog.tests.map(t=>[t.id,!!latest?.enabled[t.id]&&!t.disabled&&!projectBlocked(t.id)]));
    $("creationSource").textContent=latest?`${owner.name} · 已带入上次所选项目；本次测量重新录入。`:`${owner.name} · 首次测试，请选择方案或项目。`;
    renderCreationSetup();
    return true;
  }
  function renderCreationSetup() {
    if(!creation)return;
    $("creationTestPlan").innerHTML='<option value="">临时选择项目</option>'+(library.testPlans||[]).filter(p=>!p.disabled).map(p=>`<option value="${E(p.id)}" ${p.id===creation.testPlanId?"selected":""}>${E(p.name)}</option>`).join("");
    $("creationEvaluationProfile").innerHTML=`<option value="" ${creation.evaluationProfileId===""?"selected":""}>不使用评价方案</option>`+(creation.evaluationProfileId&&!library.evaluationProfiles.some(p=>p.id===creation.evaluationProfileId&&!p.disabled)?`<option value="${E(creation.evaluationProfileId)}" selected disabled>评价方案已不可用</option>`:"")+library.evaluationProfiles.filter(p=>!p.disabled).map(p=>`<option value="${E(p.id)}" ${p.id===creation.evaluationProfileId?"selected":""}>${E(p.name)}</option>`).join("");
    $("creationProjects").innerHTML=projectPicker(creation.enabled,true);bindProjectPicker($("creationProjects"),true);refreshCreationCount();
    renderCreationContext();
  }
  function creationOwners() {
    return creation.kind==="athlete"?[{id:"new",name:creation.profile.name,profile:creation.profile}]:creation.ownerIds.map(id=>library.athletes.find(athlete=>athlete.id===id));
  }
  async function prepareCreationContexts(draft) {
    for(const owner of creationOwners()) {
      if(!draft.contexts[owner.id]) {
        const priorSummary=owner.id!=="new"&&M.latestRecord({records:owner.records.filter(record=>!record.deletedAt)});
        const prior=priorSummary?await repository.loadRecord(priorSummary.recordId):null;
        if(creation!==draft)return false;
        draft.previousContexts[owner.id]=prior;
        draft.contexts[owner.id]={athlete:{date:$("creationDate").value,birthDate:owner.profile.birthDate||"",age:"",mass:"",height:"",injury:"",cycle:"",notes:""},trainingContext:{...copy(M.defaults().trainingContext),experienceYears:owner.profile.experienceYears||""}};
      }
      const context=draft.contexts[owner.id];context.athlete.date=$("creationDate").value;
      M.applyAge(context,owner.profile.birthDate||"");
    }
    return true;
  }
  function captureCreationContext() {
    if(!creation?.contextOwnerId||!creation.contexts[creation.contextOwnerId])return;
    creation.contexts[creation.contextOwnerId]=window.RingsideContextUI.read($("creationBodyFields"),creation.contexts[creation.contextOwnerId]);
  }
  function renderCreationContext() {
    if(!creation)return;
    const owners=creationOwners().filter(Boolean);
    if(!owners.length)return;
    if(!owners.some(owner=>owner.id===creation.contextOwnerId))creation.contextOwnerId=owners[0].id;
    const context=creation.contexts[creation.contextOwnerId];if(!context)return;
    $("creationContextPerson").hidden=owners.length<2;
    $("creationContextPerson").innerHTML=owners.map(owner=>`<option value="${E(owner.id)}" ${owner.id===creation.contextOwnerId?"selected":""}>${E(owner.name)} · ${E(owner.id.slice(-6))}</option>`).join("");
    $("creationBodyFields").innerHTML=window.RingsideContextUI.render(context,{creation:true,source:creation.previousContexts[creation.contextOwnerId]});
  }
  function selectCreationContext(id) {
    if(!creation||creation.submitting)return;
    try{captureCreationContext();creation.contextOwnerId=id;renderCreationContext();}catch(error){creationError(error.message);}
  }
  function creationDateChanged() {
    if(!creation||creation.submitting||!$("creationDate").value)return;
    try{
      captureCreationContext();
      for(const context of Object.values(creation.contexts||{})){context.athlete.date=$("creationDate").value;M.applyAge(context);}
      const active=creation.contexts[creation.contextOwnerId];if(active)window.RingsideContextUI.refresh(active,$("creationBodyFields"));
      $("creationError").hidden=true;
    }catch(error){creationError(error.message);}
  }
  function creationContextInput() {
    if(!creation||creation.submitting)return;
    try{captureCreationContext();const context=creation.contexts[creation.contextOwnerId];if(context)window.RingsideContextUI.refresh(context,$("creationBodyFields"));}catch(error){creationError(error.message);}
  }
  function reuseCreationTraining() {
    if(!creation)return;
    captureCreationContext();const source=creation.previousContexts[creation.contextOwnerId],target=creation.contexts[creation.contextOwnerId];
    if(source&&target)for(const key of ["equipment","weeklySchedule","weeklySessions"])target.trainingContext[key]=source.trainingContext?.[key]??"";
    renderCreationContext();
  }
  function selectCreationPlan(id) {
    if(!creation||creation.submitting)return;creation.testPlanId=id;
    const plan=(library.testPlans||[]).find(p=>p.id===id&&!p.disabled);
    if(plan){
      creation.isoDirectionIds=plan.isoDirectionIds?[...plan.isoDirectionIds]:(plan.testIds.includes("iso")?M.legacyIsoDirectionIds():[]);
      creation.isoCatalog=M.isoRows();
      creation.enabled=Object.fromEntries(library.catalog.tests.map(t=>[t.id,plan.testIds.includes(t.id)&&!t.disabled&&!projectBlocked(t.id)]));
      const profile=library.evaluationProfiles.find(p=>p.id===plan.defaultEvaluationProfileId&&!p.disabled);
      if(plan.defaultEvaluationProfileId==="")creation.evaluationProfileId="";
      else if(profile)creation.evaluationProfileId=profile.id;
      else creation.evaluationProfileId=plan.defaultEvaluationProfileId;
      const unavailable=plan.testIds.filter(id=>!library.catalog.tests.some(t=>t.id===id&&!t.disabled)||projectBlocked(id));
      $("creationSource").textContent=plan.name+(unavailable.length?` · ${unavailable.length} 个项目已停用或定义待确认，请核对本次选择。`:" · 可调整本次项目，原方案保持不变。")+(!profile&&plan.defaultEvaluationProfileId!==""?" 推荐评价方案不可用，请确认当前选择。":"");
    }else{
      creation.evaluationProfileId=library.defaultEvaluationProfileId;
      const owner=library.athletes.find(a=>a.id===creation.ownerId),latest=owner&&M.latestRecord({records:owner.records.filter(r=>!r.deletedAt)});
      if(latest&&Object.hasOwn(latest,"evaluationProfileId"))creation.evaluationProfileId=latest.evaluationProfileId;
      $("creationSource").textContent="临时选择本次项目与评价方案。";
    }
    renderCreationSetup();
  }
  function renderCreationStep() {
    if(!creation)return;
    const select=creation.step==="select"||creation.step==="profile";
    $("newAthleteTitle").textContent="数据录入";$("creationSteps").innerHTML=workflowSteps(select?1:2);
    $("creationSelectStep").hidden=!select;$("creationExistingFields").hidden=creation.kind==="athlete";
    $("creationProfileStep").hidden=!select||creation.kind!=="athlete";$("creationTestStep").hidden=select;
    $("creationProfileFields").querySelectorAll("input,select,textarea").forEach(node=>node.disabled=!select||creation.kind!=="athlete");
    document.querySelectorAll('[name="creationAthleteMode"]').forEach(x=>x.checked=x.value===(creation.kind==="athlete"?"new":"existing"));
    $("creationBack").hidden=select;$("creationNext").hidden=!select;$("creationSubmit").hidden=select;$("creationSubmit").textContent="开始录入";
    $("creationBodyFields").hidden=false;
    $("creationPeopleSummary").textContent=creation.kind==="record"?`本次 ${creation.ownerIds.length} 名运动员：`+creation.ownerIds.map(id=>library.athletes.find(a=>a.id===id)?.name||id).join("、"):creation.profile.name;
    if(!select)renderCreationSetup();refreshCreationCount();
  }
  function creationError(message) { $("creationError").textContent=message;$("creationError").hidden=false; }
  async function creationNext() {
    if(!creation||creation.submitting)return;
    const draft=creation;
    if(creation.kind==="record"){
      if(!creation.ownerIds.length)return creationError("请选择一名或多名运动员，或新建运动员档案");
      if(creation.ownerIds.some(id=>!library.athletes.some(a=>a.id===id&&!a.deletedAt&&!a.archived)))return creationError("名单中有已删除或归档的运动员，请重新选择");
      if(creation.ownerIds.length===1){if(!creation.setupPrepared){if(!await creationChooseAthlete(creation.ownerIds[0])||creation!==draft)return;}else creation.profile=copy(library.athletes.find(a=>a.id===creation.ownerIds[0]).profile);}
      else $("creationSource").textContent="设置本次共同测试项目；身体资料和测试背景按各自档案保存。";
    }else{
      const name=$("newAthleteName").value.trim();if(!name){creationError("请填写姓名或编号");$("newAthleteName").focus();return;}
      try{const entered=window.RingsideProfile.read($("creationProfileFields"),{creation:true,classifications:library.classifications});creation.profile=entered.profile;creation.groupId=entered.groupId;M.validateAthleteProfile(creation.profile);}catch(error){return creationError(error.message);}
      $("creationSource").textContent=name+" · 首次测试，请选择方案或项目。";
    }
    try{if(!await prepareCreationContexts(draft)||creation!==draft)return;}catch(error){return creationError(error.message);}
    creation.setupPrepared=true;creation.step="test";$("creationError").hidden=true;renderCreationStep();$("creationTestPlan").focus();
  }
  function creationBack() {
    if(!creation||creation.submitting)return;captureCreationContext();creation.evaluationProfileId=$("creationEvaluationProfile").value;creation.step="select";renderCreationStep();
  }
  function cancelCreation() {
    if(creation?.submitting)return;
    const previous=creation;creation=null;
    if(previous?.returnMode==="management"){ui.mode="management";window.RingsideManagement.open(previous.returnTab);renderWorkspace();}
    else if(previous?.returnMode==="entry"&&state){ui.mode="entry";renderEntry();renderWorkspace();}
    else showReport();
  }
  function lockCreation(locked) {
    $("creationView").setAttribute("aria-busy",String(locked));
    if(locked){
      document.querySelectorAll("#creationView button:not(:disabled),#creationView input:not(:disabled),#creationView select:not(:disabled),#workspaceBack:not(:disabled)").forEach(el=>{el.dataset.creationLocked="true";el.disabled=true;});
      creation.sidebarInert=$("sidebar").inert;$("sidebar").inert=true;
    }else{
      document.querySelectorAll("[data-creation-locked]").forEach(el=>{el.disabled=false;delete el.dataset.creationLocked;});
      $("sidebar").inert=creation?.sidebarInert??(matchMedia("(max-width:1100px)").matches||ui.sidebarCollapsed);
    }
    $("creationSubmit").textContent=locked?"正在准备本次录入…":"开始录入";
  }
  async function submitCreation() {
    if (!creation || creation.submitting) return;
    if (creation.step !== "test") return creationNext();
    if (!$("creationDate").value || !$("creationDate").validity.valid) return creationError("请填写有效的测试日期");
    if (!Object.values(creation.enabled).some(Boolean)) return creationError("至少选择一个本次测试项目");
    if (creation.enabled.iso && !creation.isoDirectionIds?.length) return creationError("请至少勾选一个等长力量方向");
    try{captureCreationContext();for(const owner of creationOwners()){
      const context=creation.contexts[owner.id];context.athlete.date=$("creationDate").value;M.applyAge(context,owner.profile.birthDate||"");M.validateAthleteContext(context);
      for(const key of ["age","mass","height"]){const error=M.validateField(context,"athlete."+key,context.athlete[key]);if(error)throw Error(owner.name+"："+error);}
    }}catch(error){return creationError(error.message);}
    if($("creationEvaluationProfile").value!==""&&!library.evaluationProfiles.some(p=>p.id===$("creationEvaluationProfile").value&&!p.disabled))return creationError("请选择在用评价方案");
    creation.submitting=true;refreshCreationCount();lockCreation(true);
    try {
      captureReportUI();saveEditor();if(!await persist())throw Error("当前修改尚未保存");
      const pendingAthletes=[], owners=creation.kind==="athlete"?[{id:uid(),name:creation.profile.name,profile:copy(creation.profile),sample:false,groupId:creation.groupId||"",archived:false,deletedAt:null,records:[]}]:creation.ownerIds.map(id=>library.athletes.find(a=>a.id===id&&!a.deletedAt&&!a.archived));
      if(!owners.length||owners.some(a=>!a))throw Error("请选择有效运动员");
      if(creation.kind==="athlete")pendingAthletes.push(owners[0]);
      const base=M.recordFromCatalog(library.catalog,{...owners[0].profile,sport:currentSport(owners[0].profile)},creation.enabled,$("creationDate").value);
      base.evaluationProfileId=$("creationEvaluationProfile").value;
      installIsoSelection(base,creation.isoDirectionIds||[],creation.isoCatalog);
      const plan=library.testPlans.find(p=>p.id===creation.testPlanId);
      if(plan)base.testPlanSnapshot={id:plan.id,name:plan.name,...(plan.description?{description:plan.description}:{}),testIds:[...plan.testIds.filter(id=>creation.enabled[id]),...Object.keys(creation.enabled).filter(id=>creation.enabled[id]&&!plan.testIds.includes(id))],isoDirectionIds:[...base.isoDirectionIds],...(plan.calculationBindings?{calculationBindings:copy(plan.calculationBindings)}:{})};
      if(plan?.calculationBindings)base.calculationBindings=copy(plan.calculationBindings);
      const records=[];
      for(const owner of owners){
        const draft=copy(base);draft.athleteId=owner.id;draft.recordId=uid();
        const context=creation.contexts[creation.kind==="athlete"?"new":owner.id];
        draft.athlete={...draft.athlete,...M.profileFromRecord({...owner.profile,sport:currentSport(owner.profile)}),...copy(context.athlete),date:$("creationDate").value};
        delete draft.athlete.experienceYears;
        for(const key of ["age","mass","height"])if(draft.athlete[key]!=="")draft.athlete[key]=Number(draft.athlete[key]);
        draft.trainingContext={...draft.trainingContext,...copy(context.trainingContext)};M.applyAge(draft,owner.profile.birthDate||"");
        records.push(draft);
      }
      entrySession=window.RingsideEntrySession.create(records,{origin:{mode:creation.returnMode,tab:creation.returnTab,athleteId:creation.returnAthleteId,recordId:creation.returnRecordId},pendingAthletes});
      state=records[0];storageFailed=false;cancelJob();
      if(creation.returnMode==="management")entryReturn={mode:"management",tab:creation.returnTab,athleteId:creation.returnAthleteId,recordId:creation.returnRecordId};
      lockCreation(false);creation=null;ui.mode="entry";ui.returnMode="report";ui.reportScroll=0;ui.detailOpen={};reportDirty=true;
      entryTab=orderedEntryProjects()[0]?.id||"plan";
      renderEntry();renderWorkspace();closeMobileSidebar();window.scrollTo({top:0,behavior:"instant"});
      toast("已准备本次测试，请逐项录入");$("entryContent").querySelector("input,select,textarea")?.focus({preventScroll:true});return state.recordId;
    } catch(error){
      if(creation){lockCreation(false);creation.submitting=false;refreshCreationCount();}
      creationError(error.message);
    }
  }
  async function prepareExcelRecords() {
    if(libraryTransferActive||creation?.submitting||window.RingsideExcelFlow.isBusy())return null;
    saveEditor();
    const records=entryRecords();
    flushReportEdits(records);
    if(!records.length)throw Error("请先选择本次测试记录");
    if(records.some(r=>!library.athletes.some(a=>a.id===r.athleteId&&!a.deletedAt&&!a.archived)))throw Error("请先录入并保存测量，完成运动员建档");
    if(Object.keys(draftsFor()).some(key=>resolveDraftPath(key)))throw Error("请先核对当前运动员的标红输入");
    if(!await persist())throw Error("当前修改尚未保存，请先处理保存错误");
    return records;
  }
  async function downloadExcelTemplate() {
    try{const records=await prepareExcelRecords();if(records)await window.RingsideExcelFlow.downloadTemplate({records,prefill:true});}catch(error){toast(error.message);}
  }
  async function importExcelFile() {
    try{const records=await prepareExcelRecords();if(records)window.RingsideExcelFlow.openImport({mode:entrySession?"entry":"edit",records});}catch(error){toast(error.message);}
  }
  async function commitExcel(result,checks,sourceLibrary) {
    if(libraryTransferActive)throw Error("导入正在保存，请勿重复提交");
    if(state&&(!entrySession||entrySession.savedIds.has(state.recordId))&&recordBaselines.get(state.recordId)!==recordContent(state))throw Error("当前记录已更改，请重新预览 Excel");
    libraryTransferActive=true;
    try{
      await repository.flush();
      const next=copy(sourceLibrary||library);
      for(const record of result.records){
        const owner=next.athletes.find(a=>a.id===record.athleteId&&!a.deletedAt&&!a.archived);
        if(!owner)throw Error("运动员已不存在或已归档，请重新预览");
        if(record.evaluationProfileId!==""&&!next.evaluationProfiles.some(p=>p.id===record.evaluationProfileId))throw Error("评价方案已不存在，请重新预览");
        M.validateRecord(record);record.updated=now();
        const index=owner.records.findIndex(r=>r.recordId===record.recordId),summary=window.RingsideStore.summary(record);
        if(index<0)owner.records.push(summary);else owner.records[index]=summary;
      }
      if(!result.records.length)return;
      next.updated=now();
      await repository.save(next,result.records,{},checks);
      library=await repository.directory();storageFailed=false;
      const current=result.records.find(r=>r.recordId===state?.recordId);
      if(current){cancelJob({preserveModalId:"excelModal"});state=copy(current);rememberRecordBaseline(state);}
      if(entrySession){
        for(const record of result.records){
          let index=entrySession.records.findIndex(r=>r.recordId===record.recordId);
          if(index<0)index=entrySession.records.findIndex(r=>r.athleteId===record.athleteId&&!entrySession.savedIds.has(r.recordId));
          if(index>=0){const wasActive=entrySession.records[index].recordId===state?.recordId;entrySession.records[index]=copy(record);if(wasActive)state=entrySession.records[index];}
          else entrySession.records.push(copy(record));
          entrySession.savedIds.add(record.recordId);rememberRecordBaseline(record);
        }
        saveEntrySession();if(ui.mode==="entry"){renderEntry();renderWorkspace();}
      }
      creation=null;reportDirty=true;renderSelectors();$("saveStatus").textContent="";
    }finally{libraryTransferActive=false;}
  }
  async function showExcelRecord(athleteId,recordId){
    close("excelModal");creation=null;await leaveEntrySession();
    const owner=library.athletes.find(a=>a.id===athleteId),summary=owner?.records.find(r=>r.recordId===recordId);
    if(owner&&summary)await switchRecord(owner,summary);
  }
  function entryReview() {
    const computed=M.stats(effectiveRecord()),projects=orderedEntryProjects();
    return `<p class="intro">${E(state.athlete.name)} · ${E(state.athlete.date)} · ${projects.length} 个项目。缺测项目保持未测，可稍后继续。</p>`+table(["项目","本次状态","计算准备","操作"],projects.map(t=>{const progress=M.recordProgressDetail(state,t.id,computed),issues=window.RingsideAcquisition?.readiness(state,t.id)||[];return[E(t.name),E(progress?.detail||"未录入"),issues.length?issues.map(issue=>`<p class="note">${E(issue.message)}</p>`).join(""):"—",`<button class="btn small" onclick="App.entry('${E(t.id)}')">${issues.length?"补充参数":"继续录入"}</button>`];}))+`<p class="note">评价方案：${E(state.evaluationProfileId===""?"不使用评价方案":library.evaluationProfiles.find(p=>p.id===state.evaluationProfileId)?.name||"未关联")}</p><details class="supplement"><summary>本次${E(T.analysisLabel)}</summary><div class="form-grid">${T.derivedDefinitions().map(d=>check("derivedEnabled."+d.id,state.derivedEnabled[d.id]!==false,d.name)).join("")}</div></details>`;
  }
  async function finishEntry() {
    if(!state)return;
    if(!["review","narrative"].includes(entryTab)){App.entry("review");return;}
    if(Object.keys(draftsFor()).some(key=>resolveDraftPath(key))){toast("仍有输入待核对，请先修正标红字段");refreshEntryChrome();return false;}
    saveEditor();if(!await persist()){refreshEntryChrome();return false;}
    if(entrySession&&!entrySession.savedIds.size){toast("请先录入至少一项测量或导入 Excel 文件");return false;}
    return showReport(false);
  }
  function input(path, value, opts = {}) {
    const type = opts.type || "number";
    const required = path.startsWith("rules.") ? "required" : "";
    const step = path === "data.pushup.reps" ? 1 : "any";
    return `<input type="${type}" ${type === "number" ? `${opts.allowNegative ? "" : `min="${opts.min ?? 0}"`} step="${step}" inputmode="decimal"` : ""} ${required} ${opts.max !== undefined ? `max="${opts.max}"` : ""} value="${E(value)}" data-path="${E(path)}" aria-label="${E(opts.label || pathLabel(path))}" ${opts.placeholder ? `placeholder="${E(opts.placeholder)}"` : ""}>`;
  }
  function select(path, value, options) {
    return `<select data-path="${E(path)}" aria-label="${E(pathLabel(path))}">${options
      .map((x) => {
        const [v, n] = Array.isArray(x) ? x : [x, x];
        return `<option value="${E(v)}" ${String(v) === String(value) ? "selected" : ""}>${E(n)}</option>`;
      })
      .join("")}</select>`;
  }
  function check(path, value, label) {
    return `<label class="row"><input type="checkbox" data-path="${E(path)}" aria-label="${E(label || pathLabel(path))}" ${value ? "checked" : ""}>${E(label)}</label>`;
  }
  function field(label, control, wide = false) {
    return `<label class="field ${wide ? "wide" : ""}"><span>${E(label)}</span>${control}</label>`;
  }
  function pill(label, status = "gray") {
    return `<span class="pill ${E(status)}"><i class="dot"></i>${E(label)}</span>`;
  }
  function table(headers, rows, tableClass = "") {
    const labels = headers.map(header => Array.isArray(header) ? header.filter(Boolean).join(" ") : header);
    const columns = headers.map(header => {
      if (!Array.isArray(header)) return `<th scope="col">${header}</th>`;
      const [name, unit] = header;
      return `<th scope="col">${E(name)}${unit ? `<span class="entry-unit">(${E(unit)})</span>` : ""}</th>`;
    });
    return `<div class="table-wrap"><table class="${tableClass}"><thead><tr>${columns.join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v, i) => `<td data-label="${E(labels[i] || "操作")}">${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function supplement(path, value, label) {
    return `<details class="supplement"><summary>${E(label)}</summary><textarea data-path="${E(path)}" rows="2">${E(value)}</textarea></details>`;
  }
  function setPath(path, value) {
    if (libraryTransferActive || (path === "athlete.age" && state.athlete.birthDate)) return;
    if (path === "dsi.source" && state.dsi.source === "manual") {
      const issue = $("entryContent").querySelector('[data-dsi-entry] [aria-invalid="true"]');
      if (issue) {
        $("entryContent").querySelector('[data-path="dsi.source"]').value = "manual";
        issue.focus();
        return;
      }
    }
    const undo = undoDeletes.get(state.recordId),
      rowIndex = path.match(/^data\.iso\.(\d+)\./);
    if (
      undo?.type === "unit" &&
      rowIndex &&
      state.data.iso[Number(rowIndex[1])]?.id === undo.item.id
    )
      undoDeletes.delete(state.recordId);
    const ps = path.split(".");
    if (ps.some((p) => ["__proto__", "prototype", "constructor"].includes(p)))
      return;
    let obj = state;
    for (const part of ps.slice(0, -1)) {
      if (!obj[part] || typeof obj[part] !== "object") obj[part] = {};
      obj = obj[part];
    }
    const contextChanged = obj[ps.at(-1)] !== value;
    obj[ps.at(-1)] = value;
    if (path === "sprintFvpConfig.timingStart") state.sprintFvpConfig.startConvention = value;
    const dsiContextPaths = ["dsi.source", "dsi.cmjUnit", "cmjConfig.definition", "protocol.cmj", ...(state.dsi.source === "manual"
      ? ["dsi.unit", "dsi.definition", "dsi.protocol"] : ["imtpConfig.definition", "imtpConfig.unit", "protocol.imtp"])];
    if (contextChanged && dsiContextPaths.includes(path)) {
      state.dsi.confirmed = false;
      const confirmation = $("entryContent")?.querySelector('[data-path="dsi.confirmed"]');
      if (confirmation) confirmation.checked = false;
    }
    if (path === "athlete.date") M.applyAge(state);
    if (path === "athlete.date" || /CompetitionDate$/.test(path)) window.RingsideContextUI.refresh(state,$("entryContent"));
    if (/^definitions\.\d+\.category$/.test(path)) {
      const testId = state.definitions[Number(ps[1])].testId;
      state.definitions
        .filter((d) => d.testId === testId)
        .forEach((d) => (d.category = value));
      const snapshot = state.projectSnapshots?.find((t) => t.id === testId),
        custom = state.customTests.find((t) => t.id === testId);
      if (snapshot) snapshot.category = value;
      if (custom) custom.category = value;
    }
    if (/^athlete\.(name|sex|sport|dominantHand|sportLevel)$/.test(path)) {
      renderSelectors();
    }
    if (/^data\.imtp\.\d+\.timePoints\./.test(path))
      M.syncIMTPLegacy(state.data.imtp[Number(ps[2])]);
    changed();
    if (ui.mode === "entry" && ["fvp_sj", "fvp_cmj"].includes(entryTab) &&
      (path.startsWith("data." + entryTab + ".") || path.startsWith("fvpConfig." + entryTab + ".") || path === "athlete.mass"))
      window.RingsideFVPEntry?.update?.(state, entryTab, $("entryContent"));
    if (ui.mode === "entry" && entryTab === "sprint_fvp" &&
      (/^(data\.sprint_fvp\.|sprintFvpConfig\.|sprintFvpAnalysis\.)/.test(path) || ["athlete.mass", "athlete.height"].includes(path)))
      window.RingsideSprintFVPEntry?.update?.(state, $("entryContent"));
  }
  function currentSport(profile) { return window.RingsideClassifications?.resolve(profile,library?.classifications).sportName || profile?.sport || ""; }
  function athleteTag(a) {
    let length = 6;
    while (
      library.athletes.some(
        (b) =>
          b.id !== a.id &&
          b.name === a.name &&
          b.id.slice(-length) === a.id.slice(-length),
      )
    )
      length++;
    return a.id.slice(-length);
  }
  function screeningSummary(x) {
    const reasons = x.reasons?.length
      ? x.reasons
      : [x.detail || ""].filter(Boolean);
    return (
      reasons.slice(0, 2).join("；") +
      (reasons.length > 2
        ? `；另有 ${reasons.length - 2} 条结果，见具体数据`
        : "")
    );
  }
  const pendingSelectUpdates = new WeakMap();
  let athleteChooserOpen = false, athleteChooserIndex = -1;
  function reportAthletes(query = "") {
    const group = $("reportGroupFilter").value, q = query.trim().toLocaleLowerCase();
    return library.athletes.filter(a => !a.deletedAt && !a.archived && (!group || a.groupId === group) && (!q || [a.name,currentSport(a.profile),a.id].join(" ").toLocaleLowerCase().includes(q)));
  }
  function athleteLabel(a) { return a ? `${a.name} · ${library.groups.find(g=>g.id===a.groupId)?.name || currentSport(a.profile) || "未分组"} · ${a.id.slice(-6)}` : ""; }
  function closeAthleteChooser() {
    athleteChooserOpen = false; athleteChooserIndex = -1;
    $("reportAthleteOptions").hidden = true;
    $("reportAthleteSearch").setAttribute("aria-expanded","false");
    $("reportAthleteSearch").removeAttribute("aria-activedescendant");
    $("reportAthleteSearch").value = athleteLabel(activeAthlete());
  }
  function filterAthleteChooser() {
    athleteChooserOpen = true; athleteChooserIndex = -1;
    const rows = reportAthletes($("reportAthleteSearch").value);
    $("reportAthleteOptions").innerHTML = rows.length ? rows.map((a,i)=>`<button type="button" id="reportAthleteOption-${i}" class="athlete-option" role="option" aria-selected="${a.id===activeAthlete()?.id}" data-athlete-choice="${E(a.id)}" onclick="App.selectAthlete(this.dataset.athleteChoice)">${E(athleteLabel(a))}</button>`).join("") : '<p class="athlete-no-results" role="status">没有匹配的运动员</p>';
    $("reportAthleteOptions").hidden = false; $("reportAthleteSearch").setAttribute("aria-expanded","true");
    $("reportAthleteSearch").removeAttribute("aria-activedescendant");
  }
  function openAthleteChooser() { if(!athleteChooserOpen){ $("reportAthleteSearch").value="";filterAthleteChooser(); } }
  function athleteChooserKey(event) {
    if(event.key==="Escape"){event.preventDefault();closeAthleteChooser();return;}
    if(event.key==="Tab"){closeAthleteChooser();return;}
    if(!["ArrowDown","ArrowUp","Enter"].includes(event.key))return;
    if(!athleteChooserOpen)openAthleteChooser();
    const options=[...$("reportAthleteOptions").querySelectorAll("[data-athlete-choice]")];
    if(event.key==="Enter") {event.preventDefault();if(options[athleteChooserIndex])selectAthlete(options[athleteChooserIndex].dataset.athleteChoice);return;}
    event.preventDefault();if(!options.length)return;
    athleteChooserIndex=Math.max(0,Math.min(options.length-1,athleteChooserIndex+(event.key==="ArrowDown"?1:-1)));
    options.forEach((el,i)=>el.classList.toggle("highlighted",i===athleteChooserIndex));
    $("reportAthleteSearch").setAttribute("aria-activedescendant",options[athleteChooserIndex].id);
    options[athleteChooserIndex].scrollIntoView({block:"nearest"});
  }
  async function selectReportGroup() {
    ++selectionSequence;
    closeAthleteChooser();
    const current=activeAthlete(),group=$("reportGroupFilter").value;
    if(current&&group&&current.groupId!==group)await switchRecord(null,null);
    renderSelectors();
  }
  function updateSelectOptions(selectElement, rows, selected) {
    if (!selectElement) return;
    const same = selectElement.options.length === rows.length && rows.every(([value,label],i) =>
      selectElement.options[i].value === value && selectElement.options[i].textContent === label);
    let opened = false;
    try { opened = selectElement.matches(":open"); } catch {}
    if (opened && !same) {
      pendingSelectUpdates.set(selectElement, {rows,selected});
      if (!selectElement.dataset.deferredOptions) {
        selectElement.dataset.deferredOptions = "true";
        const flush = () => {
          const pending = pendingSelectUpdates.get(selectElement);
          pendingSelectUpdates.delete(selectElement);
          if (pending) updateSelectOptions(selectElement, pending.rows, selectElement.value || pending.selected);
        };
        selectElement.addEventListener("blur",flush);
        selectElement.addEventListener("change",flush);
      }
      return;
    }
    pendingSelectUpdates.delete(selectElement);
    if (!same) selectElement.replaceChildren(...rows.map(([value,label]) => new Option(label,value)));
    if (!opened && selectElement.value !== (selected || "")) selectElement.value = selected || "";
  }
  function renderSelectors() {
    if (!library) return;
    const a = activeAthlete(), q = ($("reportAthleteSearch")?.value || "").trim().toLocaleLowerCase(), group = $("reportGroupFilter")?.value || "";
    const groups = $("reportGroupFilter");
    updateSelectOptions(groups, [["","全部队伍"],...library.groups.map(g=>[g.id,g.name])],group);
    const athletes = reportAthletes();
    if (!athleteChooserOpen) $("reportAthleteSearch").value = athleteLabel(a);
    $("recordSelect").disabled = !a || !a.records.some(r=>!r.deletedAt&&!r.archived);
    updateSelectOptions($("athleteSelect"), [["","选择运动员"],...athletes.map(x=>[x.id,`${x.name} · ${library.groups.find(g=>g.id===x.groupId)?.name||currentSport(x.profile)||"未分组"} · ${x.id.slice(-6)}`])],a?.id);
    updateSelectOptions($("recordSelect"), [["","选择测试记录"],...[...(a?.records||[])].filter(r=>!r.deletedAt&&!r.archived).sort((x,y)=>(y.athlete.date||"").localeCompare(x.athlete.date||"")||y.recordId.localeCompare(x.recordId)).map(r=>[r.recordId,`${r.athlete.date||"未填日期"} · ${r.title||Object.values(r.enabled).filter(Boolean).length+"个项目 · "+r.recordId.slice(-4)}`])],state?.recordId);
    $("sampleLabel").classList.toggle("hidden", !state?.demo || (a?.name || state.athlete.name) === "示例");
    $("recordContext").textContent = ui.mode === "settings" && settingsTab === "app" ? "" : state ? `${a?.name || state.athlete.name} · ${state.athlete.date}` : a ? a.name + " · 暂无测试" : "选择一条测试记录";
    longitudinal.renderPicker();
    reportSelection.render();

  }
  function renderReport(preserveUI = true) {
    if (bodyRegionAnchor) hideBodyRegionTooltip();
    if (!reports.hasContent()) { renderSelectors(); renderWorkspace(); return; }
    const visible =
      preserveUI && ui.mode === "report" && !$("reportView").hidden;
    const previousScroll = visible ? window.scrollY : null;
    // Preserve the reader's disclosures during redraws without writing them
    // into a report snapshot or carrying them to a different athlete.
    const introductions = visible && reportViewOwned()
      ? [...$("detailContent").querySelectorAll("details[data-intro-ids][open]")].map(el => el.dataset.introIds)
      : [];
    function restoreIntroductions() {
      if (!introductions.length) return;
      for (const el of $("detailContent").querySelectorAll("details[data-intro-ids]")) {
        const index = introductions.indexOf(el.dataset.introIds);
        if (index < 0) continue;
        el.open = true;
        introductions.splice(index, 1);
      }
    }
    if (visible) captureReportUI();
    if (!team.active()) $("teamTrainingContent").replaceChildren();
    renderSelectors();
    if (reports.active()) {
      if(!horizontal.active())$("horizontalReportControls").hidden=true;
      if(!team.active()){delete $("reportView").dataset.team;delete $("reportView").dataset.teamOwner;}
      reports.render();restoreIntroductions();renderNarrativeStatus();reportDirty=false;refreshEntryChrome();renderNavigation();
      if(previousScroll!==null)window.scrollTo({top:previousScroll,behavior:"instant"});
      return;
    }
    delete $("reportView").dataset.longitudinal;
    delete $("reportView").dataset.longitudinalOwner;
    delete $("reportView").dataset.horizontal;
    delete $("reportView").dataset.horizontalOwner;
    delete $("reportView").dataset.team;
    delete $("reportView").dataset.teamOwner;
    delete $("reportView").dataset.reportKind;
    $("horizontalReportControls").hidden=true;
    $("directionMetrics").hidden = false;
    const report = window.RingsideReport.build(effectiveRecord(), { catalog: library.catalog }),
      s = report.stats,
      a = state.athlete;
    $("reportTitle").textContent=currentReportTitle();
    $("aggMode").value = state.mode;
    const migrationReasons = [
      ...(state.unitMigration?.reasons || []),
      ...(state.narrative.migrationReview?.reasons || []),
    ];
    $("migrationReviewNotice").hidden = !migrationReasons.length;
    $("migrationReviewNotice").textContent = migrationReasons.length
      ? "旧速度文字待复核：" +
        [...new Set(migrationReasons)].join("；") +
        "。无法可靠换算的人工文字已保留原文，请核对后编辑。"
      : "";
    fillSummary(report, $);
    refreshEntryChrome();
    renderDetails(report);
    restoreIntroductions();
    renderNarrativeStatus();
    reportDirty = false;
    refreshEntryChrome();
    renderNavigation();
    if (previousScroll !== null)
      window.scrollTo({ top: previousScroll, behavior: "instant" });
  }
  // The live view and private batch copies use the same summary markup.
  function fillSummary(report, $) {
    const s = report.stats;
    $("microCards").innerHTML = window.RingsideReport.summary(report);
    $("bodyChart").innerHTML = V.body(
      s.signals.regions,
      window.RingsideBodyImage,
    );
    const sig = s.signals.signals;
    $("screenPill").className =
      "pill " +
      (sig.some((x) => x.status === "red")
        ? "red"
        : sig.length
          ? "amber"
          : "gray");
    $("screenPill").textContent = sig.length
      ? sig.length + " 项关注"
      : s.validTests.has("iso") || s.validTests.has("fms")
        ? "已录入"
        : "待录入";
    $("screenItems").innerHTML = sig.length
      ? sig
          .slice(0, 3)
          .map(
            (x) =>
              `<div class="screen-item">${pill(Def.assessmentLabel(x.status, "关注"), x.status)}<h4>${E(x.title || x.label)}</h4><p>${E(screeningSummary(x))}</p></div>`,
          )
          .join("") +
        (sig.length > 3
          ? `<a href="#screenDetail">另有 ${sig.length - 3} 项 ↗</a>`
          : "")
      : '<div class="screen-item"><h4>' +
        (s.validTests.has("iso") || s.validTests.has("fms")
          ? "已测项目未触发提示"
          : "等待筛查数据") +
        "</h4><p>查看详细结果与本次测试计划。</p></div>";
    $("radarChart").innerHTML = s.axes.length
      ? V.radar(s.axes)
      : '<div class="empty"><strong>能力结构等待评价</strong>录入结果并配置适用评价目标。</div>';
    $("referenceLabel").textContent = s.axes.length
      ? s.axes.length + " 个能力维度"
      : "待评价";
    $("radarLegend").innerHTML =
      `<span class="red">${E(Def.assessmentLabel("red"))}</span> · <span class="amber">${E(Def.assessmentLabel("amber"))}</span> · <span class="green">${E(Def.assessmentLabel("green"))}</span>`;
    $("directionMetrics").innerHTML = window.RingsideReport.overview(report);
  }
  function renderDetails(report) {
    delete $("reportView").dataset.reportRecordId;
    const menus = [...document.querySelectorAll(".multi-select[open]")].map(
      (el) => el.id,
    );
    const focused = document.activeElement?.dataset?.lvpId,
      focusedPath = document.activeElement?.dataset?.path;
    const active = document.activeElement;
    const fvpFocus = ["data-fvp-view", "data-fvp-angle", "data-fvp-protocol", "data-capability-selection", "data-sprint-target-distance", "data-sprint-fvp-view", "data-sprint-fvp-metric"].find(attribute => active?.hasAttribute(attribute));
    const fvpFocusId = active?.dataset?.fvpId, fvpFocusValue = fvpFocus && active.getAttribute(fvpFocus);
    $("detailContent").innerHTML = window.RingsideReport.render(report);
    reportEditControls().forEach(control=>control.dataset.reportRecordId=state.recordId);
    restoreReportEdits();
    window.RingsideReport.observeCharts($("detailContent"));
    window.RingsideReport.bindFVPInteractions?.($("detailContent"));
    document.querySelectorAll("#reportView .details-group,#reportView [data-raw-trials],#reportView [data-sprint-fvp-display-settings]").forEach((el) => {
      if (ui.detailOpen[el.id] !== undefined) el.open = ui.detailOpen[el.id];
    });
    menus.forEach((id) => {
      if ($(id)) $(id).open = true;
    });
    if (focusedPath?.startsWith("views."))
      document.querySelector(`[data-path="${CSS.escape(focusedPath)}"]`)?.focus({ preventScroll: true });
    if (focused)
      document
        .querySelector('[data-lvp-id="' + CSS.escape(focused) + '"]')
        ?.focus({ preventScroll: true });
    if (fvpFocus)
      $("detailContent").querySelector(`[${fvpFocus}="${CSS.escape(fvpFocusValue)}"]${fvpFocusId ? `[data-fvp-id="${CSS.escape(fvpFocusId)}"]` : ""}`)?.focus({ preventScroll: true });
    $("reportView").dataset.reportRecordId = state.recordId;
  }
  function renderNarrativeStatus() {
    if (!reports.hasContent()) return;
    renderAIStatus();
    const n = narrativeOwner().narrative,
      directionStatus = reports.active() ? {changed:false,ruleOnly:false} : narrativeDirectionStatus(n),
      directionsStale = directionStatus.changed,
      dataStale = n.text && n.basis !== recordBasis() && (reports.active() || !M.fingerprintMatchesExceptAge(n.basis,effectiveRecord(),library.evaluationProfiles.find(profile=>profile.id===state.evaluationProfileId))),
      stale = directionsStale || dataStale;
    const label = n.migrationReview?.required
        ? "旧速度文字待复核"
        : !n.text
          ? ""
          : directionsStale
            ? "分析依据已更新 · 待复核"
          : stale
            ? "数据已更新 · 待复核"
            : n.origin === "AI"
              ? "AI稿"
              : "已填写";
    const reportLabel = n.text && directionStatus.ruleOnly && !dataStale && !n.migrationReview?.required
      ? (n.origin === "AI" ? "AI稿" : "已填写") : label;
    $("interpState").textContent = reportLabel;
    $("interpState").hidden = !reportLabel;
    $("interpState").className = "pill no-print " + (dataStale || directionsStale && !directionStatus.ruleOnly ? "amber" : "gray");
    $("editorState").textContent = job ? "AI正在生成" : label;
    $("editorState").hidden = !job && !label;
    $("interpUpdated").textContent = n.updated
      ? new Date(n.updated).toLocaleString("zh-CN", { hour12: false })
      : "";
    const parts = MBSections.split(n);
    $("narrativeView").innerHTML = parts.interpretation;
    $("trainingView").innerHTML = parts.training;
    for (const [id, content] of [["interpEditor", parts.interpretation], ["trainingEditor", parts.training]]) {
      const editor = $(id);
      if (document.activeElement !== editor && editor.innerHTML !== content)
        editor.innerHTML = content;
    }
    const owner = state;
    MBAdvice.mount(reports.active() || !owner ? null : {
      record: effectiveRecord(), narrative: n, cards: owner.views.adviceCards,
      onChange: cards => {
        if (state !== owner || reports.active()) return;
        owner.views.adviceCards = MBAdvice.normalize(cards);
        persist().then(ok => { if (!ok) toast("训练动作未能保存，请重试"); });
      }
    });
  }
  function saveEditor() {
    if (ui.mode === "entry" && entryTab === "narrative") updateEditor();
  }
  function updateEditor() {
    const owner = narrativeOwner();
    if (!owner || ui.mode !== "entry" || entryTab !== "narrative") return;
    const { html, text } = MBSections.merge($("interpEditor").innerHTML,
      $("trainingEditor").innerHTML, owner.narrative);
    if (html === M.sanitizeHTML(owner.narrative.html || M.textToHTML(owner.narrative.text || "")) &&
        text === (owner.narrative.text || "")) return;
    owner.narrative = {
      ...owner.narrative,
      html, text,
      updated: now(),
      basis: recordBasis(),
      origin: "manual",
      ...(owner.narrative.capabilityDirectionsBasis !== undefined ? { capabilityDirectionsBasis: capabilityDirectionsBasis() } : {}),
      revision: (owner.narrative.revision || 0) + 1,
    };
    if(reports.active()){reports.setNarrative(owner.narrative);persist();renderNarrativeStatus();return;}
    changed(false);
  }
  function format(command, value) {
    $(activeEditor).focus();
    document.execCommand(command, false, value || null);
    updateEditor();
  }
  function editableRows(t, headers, fn) {
    const repeat = t !== "lactate", lvp = ["landmine", "squat", "bench", "deadlift"].includes(t);
    return (
      table(
        [...headers, ...(repeat ? ["备注"] : []), ""],
        state.data[t].map((r, i) => [
          ...fn(r, i),
          ...(repeat ? [input(`data.${t}.${i}.notes`, r.notes || "", { type: "text", label: "试次 " + (i + 1) + " 备注" })] : []),
          `${lvp ? `<button type="button" class="btn small" onclick="App.addRow('${t}',${i})">＋ 同负荷试次</button>` : ""}<button class="remove" aria-label="删除此尝试" onclick="App.removeRow('${t}',${i})"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`,
        ]),
        ["cmj", "sj"].includes(t) ? "jump-trials" : "",
      ) +
      `<button type="button" class="btn small entry-add-trial" onclick="App.addRow('${t}')">＋ ${t === "lactate" ? "增加阶段" : lvp ? "新增负荷" : "新增试次"}</button>`
    );
  }
  function stiffnessFields(base, row) {
    const unit = row.activeStiffnessInputUnit || "kN/m", factor = unit === "N/m" ? 1000 : 1;
    const value = N(row.activeStiffness) === null ? "" : Number(row.activeStiffness) * factor;
    return field("设备 Active Stiffness · " + unit,
      input(base + ".activeStiffness", value, {label:"设备 Active Stiffness " + unit}).replace("<input ", `<input data-stiffness-factor="${factor}" `)) +
      field("刚度录入单位", select(base + ".activeStiffnessInputUnit", unit, ["kN/m", "N/m"]));
  }
  function cpetForm() {
    const c = state.data.cpet, units = [["ml/kg/min", "mL·kg⁻¹·min⁻¹"], ["l/min", "L/min"]];
    const oxygen = (base, value, label) => field(label, input(base + ".vo2", value.vo2, {label})) +
      field(label + "单位", select(base + ".vo2Unit", value.vo2Unit, units));
    return '<p class="intro">按本次心肺递增测试报告录入结果，保留报告中的阈值名称和摄氧量口径。</p><div class="form-grid">' +
      field("测试方式", select("data.cpet.modality", c.modality, [["", "请选择"], ["treadmill", "跑台"], ["cycle", "功率车"]])) +
      field("协议 / 设备", input("data.cpet.protocol", c.protocol, {type:"text"})) +
      field("报告摄氧量名称", select("data.cpet.oxygenLabel", c.oxygenLabel, [["VO2max", "VO₂max · 最大摄氧量"], ["VO2peak", "VO₂peak · 峰值摄氧量"]])) +
      oxygen("data.cpet", c, "最大 / 峰值摄氧量") +
      field("峰值心率 bpm", input("data.cpet.peakHr", c.peakHr, {label:"峰值心率 bpm"})) +
      field("峰值 RER", input("data.cpet.rer", c.rer, {label:"峰值 RER", placeholder:"报告未给出时留空"})) + '</div>' +
      ["first", "second"].map((key, i) => {
        const row = c.thresholds[key], base = "data.cpet.thresholds." + key, name = i ? "第二阈值" : "第一阈值";
        return `<section class="imtp-attempt"><h4>${name}</h4><div class="form-grid">` +
          field("报告阈值名称", select(base + ".label", row.label, i ? ["VT2", "LT2"] : ["VT1", "LT1"])) +
          oxygen(base, row, name + "摄氧量") +
          field(name + "心率 bpm", input(base + ".hr", row.hr, {label:name + "心率 bpm"})) +
          field(name + "速度 m/s", input(base + ".speed", row.speed, {label:name + "速度 m/s"})) +
          field(name + "功率 W", input(base + ".power", row.power, {label:name + "功率 W"})) + '</div></section>';
      }).join("") + '<p class="note" data-cpet-result></p>';
  }
  function reactiveJumpForm(t) {
    const fields=T.attemptFields(state,t).filter(f=>!f.computed&&f.key!=="activeStiffness");
    return '<p class="intro">按 RSI 选择同一次有效试跳，或按有效试次均值汇总。RSI 使用反弹垂直跳跃高度与触地时间计算。</p>'+
      field("协议 / 设备",input("protocol."+t,state.protocol[t],{type:"text"}))+
      state.data[t].map((row,i)=>`<article class="imtp-attempt"><div class="imtp-attempt-head"><h4>试次 ${i+1}</h4><button class="remove" onclick="App.removeRow('${t}',${i})" aria-label="删除试次 ${i+1}">删除试次</button></div><div class="form-grid">${fields.map(f=>field(f.label+" "+f.unit,input(`data.${t}.${i}.${f.key||"metrics."+f.id}`,f.key?row[f.key]:row.metrics?.[f.id],{label:`试次 ${i+1} ${f.label} ${f.unit}`}))).join("")}${stiffnessFields(`data.${t}.${i}`,row)}${field("试次备注",input(`data.${t}.${i}.notes`,row.notes||"",{type:"text"}))}</div><p class="note" data-reactive-result="${t}:${i}"></p></article>`).join("")+
      `<button class="btn small" onclick="App.addRow('${t}')">＋ 新增试次</button>`;
  }
  function hopSetPath(index) {return Array.isArray(state.data.hop.trials)?`data.hop.trials.${index}`:"data.hop";}
  function hopSetAt(index) {return Array.isArray(state.data.hop.trials)?state.data.hop.trials[index]:state.data.hop;}
  function hopForm() {
    const sets=Array.isArray(state.data.hop.trials)?state.data.hop.trials:[state.data.hop];
    const fields=[["rsi","平均 RSI","m/s"],["height","平均垂直跳跃高度","cm"],["contactTimeMs","平均触地时间","ms"],["flightTimeMs","平均腾空时间","ms"],["flightTimeRatio","平均腾空 / 触地时间比",""],["suppliedCount","采集跳数","跳"],["validCount","有效跳数","跳"],["selectedCount","采用跳数","跳"]];
    const extra=T.repeatPolicy(state,"hop").fields;
    return field("协议 / 设备",input("protocol.hop",state.protocol.hop,{type:"text"}))+
      '<p class="intro">一次连续跳为一次完整测试，填写设备或原始分析给出的整次结果。</p>'+
      sets.map((set,index)=>{
        const base=hopSetPath(index),summary=set.summary||{};
        if(set.inputMode==="jumps") {
          const result=M.hopSetSummary(set);
          return `<article class="imtp-attempt" data-hop-set="${index}" data-hop-history><h4>第 ${index+1} 次完整测试 · 历史逐跳记录</h4><p>平均 RSI ${F(result.row?.rsi??result.rsi,2)} m/s</p><details><summary>查看原始跳次（${(set.jumps||[]).length} 跳）</summary>`+
            table(["跳次","垂直跳跃高度 cm","触地 ms","腾空 ms","备注"],(set.jumps||[]).map((jump,j)=>[j+1,F(jump.height),F(jump.contactTimeMs),F(jump.flightTimeMs),E(jump.notes||"")]))+
            `</details>${set.notes?'<p>'+E(set.notes)+'</p>':''}</article>`;
        }
        return `<article class="imtp-attempt" data-hop-set="${index}"><div class="imtp-attempt-head"><h4>第 ${index+1} 次完整测试</h4>${Array.isArray(state.data.hop.trials)?`<button class="remove" onclick="App.removeRepeat('hop',${index})">删除本次测试</button>`:""}</div><div class="form-grid">`+
          fields.map(([key,label,unit])=>field(label+(unit?" "+unit:""),input(base+".summary."+key,summary[key],{label,...(key.endsWith("Count")?{step:1}:{})}))).join("")+
          field("筛选依据",select(base+".summary.selectionBasis",summary.selectionBasis||"unknown",[["unknown","未注明"],["height_rsi","按 RSI 筛选"],["flight_ratio","按腾空 / 触地时间比筛选"]]))+
          stiffnessFields(base+".summary",summary)+extra.map(d=>field(d.name+" "+d.unit,input(base+".metrics."+d.id,set.metrics?.[d.id],{label:d.name}))).join("")+
          '</div><p class="note">平均 RSI、平均时间比按设备结果填写。</p>'+`<p class="note" data-hop-counts="${index}"></p>`+field("本次测试备注",input(base+".notes",set.notes||"",{type:"text"}))+"</article>";
      }).join("")+`<button class="btn small" onclick="App.addHopSet()">＋ 新增一次完整测试</button>`;
  }
  function addHopJump() { toast("新测试请填写整次结果"); }
  function removeHopJump() { toast("历史逐跳记录保留为只读明细"); }
  function addHopSet() {
    const sets=M.ensureRepeatRows(state,"hop");if(sets.length>=1000)return toast("最多保留1000次完整测试");
    sets.push({...M.newHopSet(),inputMode:"summary",jumps:[]});changed(false);renderEntry();rowFocus(`data.hop.trials.${sets.length-1}.summary.rsi`);
  }
  function updateJumpEntryResults() {
    if(ui.mode!=="entry")return;
    if (["cmj", "imtp"].includes(entryTab)) updateDSIEntryResult();
    if (entryTab === "cpet" && T.isNative(state, entryTab)) {
      const s = M.stats(effectiveRecord()), result = $("entryContent").querySelector("[data-cpet-result]");
      const card = s.capabilityCards?.find(item => item.id === "cardio");
      if (result) result.textContent = card?.conclusion || "";
    }
    if(["dj","cmrj"].includes(entryTab)&&T.isNative(state,entryTab))state.data[entryTab].forEach((row,i)=>{
      const el=$("entryContent").querySelector(`[data-reactive-result="${entryTab}:${i}"]`);
      if(el)el.textContent="RSI "+F(positive(row.height)&&positive(row.contactTimeMs)?Number(row.height)*10/Number(row.contactTimeMs):null,2)+" m/s";
    });
    if(entryTab!=="hop"||!T.isNative(state,entryTab))return;
    const sets=Array.isArray(state.data.hop.trials)?state.data.hop.trials:[state.data.hop];
    sets.forEach((set,index)=>{
      const result=M.hopSetSummary(set),counts=$("entryContent").querySelector(`[data-hop-counts="${index}"]`);
      if(counts)counts.textContent=`录入 ${result.counts?.supplied??result.suppliedCount??"—"} 跳 · 有效 ${result.counts?.valid??result.validCount??"—"} 跳 · 采用 ${result.counts?.selected??result.selectedCount??"—"} 跳 · RSI ${F(result.row?.rsi??result.rsi,2)} m/s`;
      (set.jumps||[]).forEach((jump,j)=>{
        const value=$("entryContent").querySelector(`[data-hop-rsi="${index}:${j}"]`),chosen=$("entryContent").querySelector(`[data-hop-selected="${index}:${j}"]`);
        if(value)value.textContent=F(positive(jump.height)&&positive(jump.contactTimeMs)?Number(jump.height)*10/Number(jump.contactTimeMs):null,2);
        if(chosen)chosen.textContent=(result.selectedIds||result.selectedJumpIds||[]).includes(jump.id)?"采用":"—";
      });
    });
  }
  function entryDisclosure(id, title, content) {
    return `<details class="entry-disclosure" data-entry-disclosure="${id}">
      <summary>${title}<span class="entry-disclosure-warning">输入待核对</span><span class="entry-disclosure-value"></span></summary>
      <div class="entry-disclosure-body">${content}</div></details>`;
  }
  function fmsEntryForm() {
    const scores = [["", "未测"], "0", "1", "2", "3"];
    const rows = state.data.fms.map((action, i) => {
      const path = "data.fms." + i + ".";
      const key = action.bilateral ? "left" : "score";
      return [
        E(action.name),
        select(path + key, action[key], scores),
        action.bilateral ? select(path + "right", action.right, scores) : "—",
        check(path + "pain", action.pain, ""),
        select(path + "location", action.location, regionOptions()),
      ];
    });
    const notes = state.data.fms.map((action, i) => field(action.name,
      `<textarea data-path="data.fms.${i}.notes" rows="2">${E(action.notes)}</textarea>`));
    return '<p class="fms-scale"><span>0 疼痛</span><span>1 无法完成</span><span>2 代偿完成</span><span>3 按标准完成</span></p>' +
      table(["动作", "左 / 单项", "右", "疼痛或清除阳性", "部位"], rows, "fms-matrix") +
      entryDisclosure("fms", "补充观察", `<div class="fms-notes">${notes.join("")}</div>`);
  }
  function forceDefinition(path, value) {
    return select(path, value, [["gross", "总力"], ["net", "净力"]]);
  }
  function dsiEntryForm(key) {
    const cmj = entryTab === "cmj", manual = state.dsi.source === "manual";
    const source = cmj ? field("等长来源", select("dsi.source", state.dsi.source, [
      ["imtp", "IMTP 汇总结果"], ["manual", "其他全身等长测试"],
    ])) : "";
    const measurement = cmj && manual ?
      field("全身等长峰值力 " + (state.dsi.unit || "N"), input("dsi.force", state.dsi.force)) +
      field("测试名称", input("dsi.protocol", state.dsi.protocol, { type: "text" })) : "";
    const definition = manual ? field("其他等长力定义", forceDefinition("dsi.definition", state.dsi.definition)) : "";
    const dsi = entryDisclosure("dsi", cmj ? "DSI 数据来源" : "DSI 力比值",
      '<section data-dsi-entry>' +
      (source || definition ? `<div class="form-grid">${source}${measurement}${definition}</div>` : "") +
      '<p class="note" data-dsi-status role="status" aria-live="polite"></p><p class="note" data-dsi-components></p>' +
      check("dsi.confirmed", state.dsi.confirmed, "确认 CMJ 与等长测试的力定义、单位及协议可比较") + '</section>');
    const impulse = entryDisclosure("impulse", "冲量计算口径",
      field("设备冲量口径", select(key + ".impulseDefinition", state[key].impulseDefinition, [
        ["gross", "总力积分"], ["net", "净力积分（扣除体重）"],
      ])) + check("impulseConfig.confirmed", state.impulseConfig.confirmed, "确认 CMJ 与 IMTP 冲量口径及发力起点可比较"));
    return dsi + impulse;
  }
  function updateDSIEntryResult() {
    const panel = $("entryContent")?.querySelector("[data-dsi-entry]");
    if (!panel) return;
    const record = effectiveRecord(), computed = M.stats(record), raw = computed.raw, context = raw.dsiContext;
    const status = panel.querySelector("[data-dsi-status]"), components = panel.querySelector("[data-dsi-components]");
    const enabled = record.derivedEnabled?.fdsi !== false, available = enabled && Number.isFinite(raw.dsi);
    const summary = panel.closest("details").querySelector(".entry-disclosure-value");
    const sourceLabel = context.source === "manual" ? "其他全身等长测试" : "IMTP 汇总结果";
    const mismatch = context.cmjUnit !== context.isometricUnit || context.cmjDefinition !== context.isometricDefinition;
    const requireConfirmation = !context.confirmed && context.cmjForce !== null && context.isometricForce !== null;
    summary.textContent = sourceLabel + (!enabled ? " · 未启用" : mismatch ? " · 口径不一致" : requireConfirmation ? " · 待确认" : "");
    const impulse = $("entryContent").querySelector('[data-entry-disclosure="impulse"]');
    const different = record.cmjConfig.impulseDefinition !== record.imtpConfig.impulseDefinition;
    impulse.querySelector(".entry-disclosure-value").textContent =
      impulse.querySelector("select").selectedOptions[0].textContent + (different ? " · 口径不一致" : "");
    status.dataset.dsiAvailable = String(available);
    status.textContent = !enabled ? "DSI 未启用；请在本次训练方向分析中启用。" : available
      ? `DSI ${F(raw.dsi, 3)} · ${computed.derived.results.find(result => result.id === "fdsi")?.directionHint || ""}`
      : "DSI 暂无法计算：" + (raw.dsiReason || "缺少有效 CMJ 力与等长峰值力");
    const definition = value => value === "net" ? "净力" : value === "gross" ? "总力" : value || "未记录力定义";
    const isometricName = context.source === "manual" ? record.dsi.protocol || "其他全身等长测试" : "IMTP";
    components.textContent = `CMJ 采用的推进期峰值力：${F(context.cmjForce, 1)} ${context.cmjUnit}（${definition(context.cmjDefinition)}）；${isometricName} 采用的峰值力：${F(context.isometricForce, 1)} ${context.isometricUnit}（${definition(context.isometricDefinition)}）。`;
  }
  function repeatArrayPath(t, isoIndex = -1) {
    return t === "iso" ? `data.iso.${isoIndex}.trials` : (["pushup", "mas", "mss", "ift"].includes(t)||(t==="hop"&&T.isNative(state,t))) ? `data.${t}.trials` : `data.${t}`;
  }
  function atPath(path) { return path.split(".").reduce((value, key) => value?.[key], state); }
  function repeatEditor(t, isoIndex = -1) {
    const rows = M.ensureRepeatRows(state, t, isoIndex), base = repeatArrayPath(t, isoIndex);
    const direction = t === "iso" ? state.data.iso[isoIndex] : null;
    const fields = direction ? (direction.paired ? [["left", M.isoSideLabels(direction).left + " " + direction.unit], ["right", M.isoSideLabels(direction).right + " " + direction.unit]] : [["center", "力量 " + direction.unit]])
      : t === "pushup" ? [["reps", "60秒有效次数"]]
      : ["mas", "mss", "ift"].includes(t) ? [["speed", (t === "ift" ? "VIFT" : "速度") + " m/s"], ...(t === "ift" ? [["partial", "末级未完成秒数"]] : [])] : [];
    if (!direction) T.repeatPolicy(state, t).fields.filter(d=>!d.calculation).forEach((d) => fields.push(["metrics." + d.id, d.name + " " + d.unit]));
    return `<div class="repeat-entry" data-repeat-entry="${E(t)}">` + table(["试次", ...fields.map((f) => f[1]), ...(direction ? ["疼痛"] : []), "备注", ""], rows.map((row, i) => [
      i + 1,
      ...fields.map(([key, label]) => input(base + "." + i + "." + key, key.startsWith("metrics.") ? row.metrics?.[key.slice(8)] ?? "" : row[key] ?? "", { label: "试次 " + (i + 1) + " " + label, ...(key.startsWith("metrics.") ? { allowNegative: true } : {}) })),
      ...(direction ? [(direction.paired ? ["Left", "Right"] : ["Center"]).map((side) => check(base + "." + i + ".pain" + side, row["pain" + side], side === "Left" ? M.isoSideLabels(direction).left : side === "Right" ? M.isoSideLabels(direction).right : "疼痛")).join("")] : []),
      input(base + "." + i + ".notes", row.notes || "", { type: "text", label: "试次 " + (i + 1) + " 备注" }),
      `<button type="button" class="remove" aria-label="删除试次 ${i + 1}" onclick="App.removeRepeat('${E(t)}',${i},${isoIndex})">删除</button>`,
    ])) + `<button type="button" class="btn small" onclick="App.addRepeat('${E(t)}',${isoIndex})">＋ 新增试次</button></div>`;
  }
  function addRepeat(t, isoIndex = -1) {
    const rows = M.ensureRepeatRows(state, t, isoIndex);
    if (rows.length >= 1000) return toast("每组最多保留 1000 次试次");
    rows.push({ id: uid(), metrics: {}, notes: "" });
    changed(false); renderEntry();
    const path = repeatArrayPath(t, isoIndex) + "." + (rows.length - 1);
    $("entryContent").querySelector(`[data-path^="${CSS.escape(path)}."]`)?.focus();
  }
  function removeRepeat(t, index, isoIndex = -1) {
    if (t === "hop" && hopSetAt(index)?.inputMode === "jumps") return toast("历史逐跳记录保留为只读明细");
    const arrayPath = repeatArrayPath(t, isoIndex), rows = atPath(arrayPath);
    if (!rows?.[index]) return;
    const prefix = stablePath(arrayPath + "." + index + ".id").replace(/\.id$/, ".");
    undoDeletes.set(state.recordId, { type: "repeat", arrayPath: stablePath(arrayPath), index, item: copy(rows[index]), drafts: copy(Object.fromEntries(Object.entries(draftsFor()).filter(([key]) => key.startsWith(prefix)))) });
    Object.keys(draftsFor()).filter((key) => key.startsWith(prefix)).forEach((key) => delete draftsFor()[key]);
    rows.splice(index, 1); saveDrafts(); changed(false); renderEntry(); toast("已删除，可在底部撤销");
  }
  function speedInput(path, value) {
    return input(path, value ?? "");
  }
  function speedUnitControl() {
    return '<p class="note">速度统一使用 m/s。</p>';
  }
  function reportSourceIds(model) {
    const ids=new Set(),seen=new WeakSet();
    const walk=value=>{if(!value||typeof value!=="object"||seen.has(value))return;seen.add(value);if(typeof value.recordId==="string"&&value.recordId)ids.add(value.recordId);for(const child of Object.values(value))if(child&&typeof child==="object")walk(child);};
    walk(model);return [...ids];
  }
  function reportDataController(value) {
    if(!value)return null;
    const controller=value.kind==="team"?team:value.kind==="horizontal"?horizontal:value.kind==="longitudinal"?longitudinal:null,document=controller?.document();
    if(!document)return null;
    if(value.kind!=="longitudinal")return document.id===value.reportId?controller:null;
    try{return document.key===window.RingsideLongitudinalStore.key(value.selection.athleteId,value.selection.recordIds)?controller:null;}catch{return null;}
  }
  function reportDataSelection(controller,athlete,record) {
    const kind=controller===team?"team":controller===horizontal?"horizontal":"longitudinal";
    return {kind,...(kind==="longitudinal"?{selection:controller.selection()}:{reportId:controller.document().id}),athleteId:athlete.id,recordId:record.recordId,scroll:ui.reportScroll};
  }
  async function editReportData() {
    if(!reports.active())return openEntry();
    captureReportUI();saveEditor();if(!await persist())return false;
    const controller=reports.controller(),doc=controller.document(),mapping=doc.sourceMappings?.recordMap||{},ids=new Set(reportSourceIds(controller.model()).map(id=>mapping[id]||id));
    const choices=library.athletes.flatMap(athlete=>athlete.deletedAt?[]:athlete.records.filter(record=>ids.has(record.recordId)&&!record.deletedAt).map(record=>({athlete,record})));
    const box=$("longitudinalEditChoices");
    box.innerHTML='<label class="field"><span>搜索姓名、日期或记录名称</span><input type="search" data-source-search></label><div class="report-source-list">'+choices.map(({athlete,record})=>`<button type="button" class="btn" data-report-source="${E(record.recordId)}"><strong>${E(athlete.name||athlete.profile?.name)}</strong><span>${E(record.athlete?.date||record.date||"")} · ${E(record.title||"测试记录")}</span></button>`).join("")+'</div>'+(choices.length?'':'<p class="empty">此报告的来源记录当前不在本机资料库中。</p>');
    box.querySelector('[data-source-search]').oninput=event=>{const q=event.target.value.trim().toLocaleLowerCase();box.querySelectorAll('[data-report-source]').forEach(button=>button.hidden=!button.textContent.toLocaleLowerCase().includes(q));};
    box.querySelectorAll('[data-report-source]').forEach(button=>button.onclick=async()=>{
      if(controller!==reports.controller())return;
      const selected=choices.find(item=>item.record.recordId===button.dataset.reportSource);if(!selected)return;
      box.querySelectorAll('button').forEach(item=>item.disabled=true);
      const backTo=reportDataSelection(controller,selected.athlete,selected.record);
      close("longitudinalEditModal");controller.suspend();
      try{
        const ok=await switchRecord(selected.athlete,selected.record,{edit:true,...(controller===team?{team:true}:controller===horizontal?{horizontal:true}:{longitudinal:true})});
        if(ok){reportDataReturn=backTo;rememberUI();return;}
        await controller.resume();
      }catch(error){await controller.resume();toast(error.message);}
    });
    modal("longitudinalEditModal");return true;
  }
  let activeEditor = "interpEditor";
  function openEntry(tab, section) {
    if (managementNavigationBlocked()) return false;
    if (window.RingsideManagement.beforeLeave?.("entry") === false) return false;
    if (creation?.submitting) return;
    if(reportSetup)discardReportSetup();
    if (!reports.hasContent()) return startDataEntry();
    if (reports.active() && tab !== "narrative") return editReportData();
    if (ui.mode === "report") captureReportUI();
    saveEditor();
    persist();
    entryTab = tab || orderedEntryProjects()[0]?.id || "plan";
    ui.mode = "entry";
    ui.returnMode = "report";
    renderEntry();
    renderWorkspace();
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: "instant" });
    focusContentTitle();
    if (entryTab === "narrative") {
      activeEditor = section === "training" ? "trainingEditor" : "interpEditor";
      const editor = $(activeEditor);
      editor.focus({ preventScroll:true });
      if (section === "training") editor.scrollIntoView({block:"center"});
    }
  }
  let renderedEntry = null;
  function replaceEntryContent(html) {
    const content = $("entryContent");
    const sameProject = renderedEntry?.project === entryTab && renderedEntry.record === state.recordId;
    const open = sameProject ? [...content.querySelectorAll("[data-entry-disclosure][open]")].map(el => el.dataset.entryDisclosure) : [];
    const restoreSource = sameProject && document.activeElement?.dataset.path === "dsi.source";
    renderedEntry = {project:entryTab, record:state.recordId};
    content.dataset.entryProject = entryTab;
    content.innerHTML = html;
    for (const key of open) {
      const section = content.querySelector(`[data-entry-disclosure="${key}"]`);
      if (section) section.open = true;
    }
    if (restoreSource) content.querySelector('[data-path="dsi.source"]')?.focus({preventScroll:true});
    const notes = content.querySelector('[data-entry-disclosure="fms"]');
    if (notes) {
      const refreshCount = () => {
        const count = [...notes.querySelectorAll("textarea")].filter(input => input.value.trim()).length;
        notes.querySelector(".entry-disclosure-value").textContent = count ? `已填写 ${count} 项` : "";
      };
      notes.addEventListener("input", refreshCount);
      refreshCount();
    }
    const trials = content.querySelector(".jump-trials");
    if (trials) {
      const rule = "按最高垂直跳跃高度选择同一次试跳，或按有效试次均值汇总。缺测留空。";
      trials.setAttribute("aria-description", rule);
      trials.querySelector("thead").title = rule;
      trials.style.setProperty("--entry-columns", trials.rows[0].cells.length - 2);
      // Preserve all stored precision and leave the actual editable input untouched.
      const displayRSI = input => {
        const preview = input.parentElement.querySelector(".rsi-preview");
        const value = input.valueAsNumber;
        preview.textContent = Number.isFinite(value) && value >= 0.001 && /\.\d{4}/.test(input.value) ? value.toFixed(3) : "";
      };
      trials.querySelectorAll(".jump-rsi input").forEach(input => {
        displayRSI(input);
        input.addEventListener("input", () => displayRSI(input));
      });
    }
  }
  function renderEntry() {
    if (!reports.hasContent()) return showReport();
    const all = entryTabs();
    if (!all.some((t) => t[0] === entryTab)) entryTab = "plan";
    renderAIStatus();
    renderEntryNavigation();
    $("narrativeEditorPanel").hidden = entryTab !== "narrative";
    $("entryContent").hidden = entryTab === "narrative";
    rememberUI();
    if (entryTab === "narrative") {
      renderNarrativeStatus();
      refreshEntryChrome();
      return;
    }
    let h = "";
    if (entryTab === "athlete" || entryTab === "plan") h += `<div class="record-evaluation"><label class="field"><span>共用评价方案</span><select id="recordEvaluationSelect" onchange="App.assignRecordProfile(this.value)">${`<option value="" ${state.evaluationProfileId===""?"selected":""}>不使用评价方案</option>`+(state.evaluationProfileId&&!library.evaluationProfiles.some(p=>p.id===state.evaluationProfileId)?`<option value="${E(state.evaluationProfileId)}" selected disabled>评价方案已不可用</option>`:"")+library.evaluationProfiles.filter(p=>!p.disabled||p.id===state.evaluationProfileId).map(p=>`<option value="${E(p.id)}" ${p.id===state.evaluationProfileId?"selected":""}>${E(p.name)}</option>`).join("")}</select></label><button class="btn small" onclick="App.viewEvaluation()" ${state.evaluationProfileId===""?"disabled":""}>查看生效标准</button></div>`;
    if (entryTab === "athlete") {
      const profile = activeAthlete()?.profile || state.athlete;
      h += `<div class="record-evaluation"><div><b>${E(profile.name || state.athlete.name)}</b><p class="note">${[currentSport(profile), profile.sex, profile.birthDate ? "出生日期 " + profile.birthDate : "", profile.sportLevel].filter(Boolean).map(E).join(" · ")}</p>${profile.injuryHistory ? `<p class="note">相关既往伤病：${E(profile.injuryHistory)}</p>` : ""}${profile.experienceYears !== "" && profile.experienceYears != null ? `<p class="note">抗阻训练年限：${E(profile.experienceYears)} 年</p>` : ""}</div><button type="button" class="btn small" onclick="App.editCurrentAthlete()">编辑运动员档案</button></div>`;
      const priorSummary = previousRecordSummary();
      h += previousBackground() + window.RingsideContextUI.render(state, {source:priorSummary});
    } else if (entryTab === "plan")
      h +=
        '<p class="intro">选择本次项目。停用保留已有数据，当前报告只计算已选项目。</p>' +
        projectPicker(state.enabled) +
        '<button class="btn primary" onclick="App.startEntry()">开始录入</button>';
    else if (entryTab === "review") h += entryReview();
    else if (["fvp_sj", "fvp_cmj"].includes(entryTab) && T.isNative(state, entryTab))
      h += window.RingsideFVPEntry.render(state, entryTab, { input, select, check, field, table });
    else if (entryTab === "sprint_fvp" && T.isNative(state, entryTab))
      h += window.RingsideSprintFVPEntry.render(state, { input, select, check, field, table });
    else if (entryTab === "fms") {
      h += fmsEntryForm();
    } else if (entryTab === "iso") {
      const isoValues = new Map(M.stats(effectiveRecord()).isoAnalyses.map(row=>[row.id,row])), selectedIso = new Set(M.selectedIsoRows(state).map(row=>row.id));
      h +=
        '<div class="row"><select id="isoFilter" aria-label="等长力量区域筛选" onchange="App.isoFilter(this.value)"><option value="all">全部区域</option>' +
        Object.entries(M.REG)
          .map(
            ([k, v]) =>
              `<option value="${k}" ${isoFilter === k ? "selected" : ""}>${v}</option>`,
          )
          .join("") +
        '</select><button class="btn small" onclick="App.entry(\'plan\')">调整本次方向</button><button class="btn small" onclick="App.addIso()">＋ 自定义方向</button></div>' +
        table(
          ["部位／方向", "L／单项", "R", "单位", "评价标准", "疼痛"],
          state.data.iso
            .map((x, i) => ({ x, i }))
            .filter(({ x }) => selectedIso.has(x.id) && (isoFilter === "all" || x.region === isoFilter))
            .map(({ x, i }) => [
              E(M.REG[x.region] + " · " + x.direction.replace(/[（(]中线[）)]/g, "")) + `<small class="metric-meta">${M.repeatRows(state, "iso", i).length} 次试次</small><button type="button" class="btn small" aria-label="${E(M.REG[x.region] + ' ' + x.direction.replace(/[（(]中线[）)]/g, ''))} 新增试次" onclick="App.addRepeat('iso',${i})">＋ 新增试次</button>`,
              Array.isArray(x.trials) ? F(isoValues.get(x.id)?.[x.paired ? "left" : "center"]) : input(
                "data.iso." + i + "." + (x.paired ? "left" : "center"),
                x.paired ? x.left : x.center,
              ),
              x.paired ? Array.isArray(x.trials) ? F(isoValues.get(x.id)?.right) : input("data.iso." + i + ".right", x.right) : "—",
              select("data.iso." + i + ".unit", x.unit, ["N", "kgf", "Nm"]),
              `<span class="note">${(isoValues.get(x.id)?.sides || []).map(side => side.target === null ? E((side.side ? side.side + " " : "") + "未设目标") : E((side.side ? side.side + " " : "") + F(side.target) + " " + x.unit + (side.targetKind === "reference" ? " · 参考" : ""))).join(" / ") || "未设目标"}</span>`,
              Array.isArray(x.trials) ? isoValues.get(x.id)?.sides.map((s) => (s.sideLabel || s.side || "") + (s.pain ? " 疼痛" : " —")).join(" / ") : `<div class="row">${check("data.iso." + i + "." + (x.paired ? "painLeft" : "painCenter"), x.paired ? x.painLeft : x.painCenter, "")}${x.paired ? check("data.iso." + i + ".painRight", x.painRight, "") : ""}</div>`,
            ]),
        ) +
        state.data.iso
          .map((x, i) => ({ x, i }))
          .filter(({ x }) => selectedIso.has(x.id) && (isoFilter === "all" || x.region === isoFilter))
          .map(({ x, i }) =>
            (Array.isArray(x.trials) ? `<section class="iso-repeat-entry"><h4>${E(M.REG[x.region] + " · " + x.direction.replace(/[（(]中线[）)]/g, ""))}</h4>${repeatEditor("iso", i)}</section>` : "") + supplement(
              "data.iso." + i + ".notes",
              x.notes,
              M.REG[x.region] + " · " + x.direction.replace(/[（(]中线[）)]/g, "") + " · 姿势、固定与补充说明",
            ),
          )
          .join("");
    } else if (entryTab==="cpet"&&T.isNative(state,entryTab)) h+=cpetForm();
    else if (entryTab==="hop"&&T.isNative(state,entryTab)) h+=hopForm();
    else if (["dj","cmrj"].includes(entryTab)&&T.isNative(state,entryTab)) h+=reactiveJumpForm(entryTab);
    else if (["cmj", "sj"].includes(entryTab)) {
      const t = entryTab, fields = T.attemptFields(state, t).filter(f => !f.computed);
      h += '<div class="jump-protocol">' +
        (t === "cmj" ? field("设备输出力定义", forceDefinition("cmjConfig.definition", state.cmjConfig.definition)) : "") +
        field("协议 / 设备", input("protocol." + t, state.protocol[t], { type: "text", placeholder: "填写协议或设备" })) +
        '</div>' +
        editableRows(t, ["试次", ...fields.map(f => [f.label, f.unit])], (row, i) => [
          i + 1,
          ...fields.map(f => {
            const control = input(
              `data.${t}.${i}.${f.key || "metrics." + f.id}`,
              f.key ? row[f.key] : (row.metrics?.[f.id] ?? ""),
              { label: `试次 ${i + 1} ${f.label} ${f.unit || ""}` },
            );
            return f.key === "rsiModified"
              ? `<div class="jump-rsi">${control}<span class="rsi-preview" aria-hidden="true"></span></div>` : control;
          }),
        ]);
    } else if (entryTab === "imtp") h += imtpForm();
    else if (["landmine", "squat", "bench", "deadlift"].includes(entryTab)) {
      const t = entryTab;
      h +=
        field(
          "协议 / 设备",
          input("protocol." + t, state.protocol[t], { type: "text" }),
        ) +
        editableRows(
          t,
          ["负荷 kg", ...(t === "landmine" ? ["侧别"] : []), "速度 m/s"],
          (x, i) => [
            input("data." + t + "." + i + ".load", x.load),
            ...(t === "landmine"
              ? [
                  select("data.landmine." + i + ".side", x.side, [
                    ["R", "右侧"],
                    ["L", "左侧"],
                  ]),
                ]
              : []),
            input("data." + t + "." + i + ".velocity", x.velocity),
          ],
        );
    } else if (["pushup", "mas", "mss", "ift"].includes(entryTab) && Array.isArray(state.data[entryTab].trials)) {
      h += repeatEditor(entryTab);
      if (entryTab === "ift") h += field("测试方法（可留空）", input("data.ift.method", state.data.ift.method || "", {type:"text"}));
      else h += field(entryTab === "pushup" ? "动作标准 / 补充说明" : "方法 / 计时距离 / 设备", input(`data.${entryTab}.${entryTab === "pushup" ? "notes" : "method"}`, state.data[entryTab][entryTab === "pushup" ? "notes" : "method"], { type: "text" }));
    } else if (entryTab === "pushup")
      h +=
        '<div class="form-grid">' +
        field(
          "60秒有效次数",
          input("data.pushup.reps", state.data.pushup.reps),
        ) +
        field(
          "动作标准 / 补充说明",
          input("data.pushup.notes", state.data.pushup.notes, { type: "text" }),
          true,
        ) +
        "</div>";
    else if (entryTab === "mb")
      h +=
        field(
          "协议 / 药球重量",
          input("protocol.mb", state.protocol.mb, { type: "text" }),
        ) +
        editableRows("mb", ["侧别", "距离 m"], (x, i) => [
          select("data.mb." + i + ".side", x.side, [
            ["D", "优势侧"],
            ["ND", "非优势侧"],
          ]),
          input("data.mb." + i + ".distance", x.distance),
        ]);
    else if (entryTab === "lactate")
      h +=
        field(
          "测试协议",
          input("protocol.lactate", state.protocol.lactate, { type: "text" }),
        ) +
        speedUnitControl() +
        editableRows(
          "lactate",
          ["速度 m/s", "乳酸 mmol/L", "心率 bpm"],
          (x, i) => [
            speedInput("data.lactate." + i + ".speed", x.speed),
            input("data.lactate." + i + ".lactate", x.lactate),
            input("data.lactate." + i + ".hr", x.hr),
          ],
        ) +
        '<div class="subheading">个人阈值</div><div class="form-grid">' +
        field(
          thresholdLabel("lt1") + " m/s",
          speedInput("thresholds.lt1", state.thresholds.lt1),
        ) +
        field(
          thresholdLabel("lt2") + " m/s",
          speedInput("thresholds.lt2", state.thresholds.lt2),
        ) +
        field(
          "识别方法",
          input("thresholds.method", state.thresholds.method, { type: "text" }),
        ) +
        "</div>";
    else if (entryTab === "ift")
      h +=
        speedUnitControl() +
        '<div class="form-grid">' +
        field(
          "测试方法（可留空）",
          input("data.ift.method", state.data.ift.method || "", {type:"text"}),
        ) +
        field("VIFT m/s", speedInput("data.ift.speed", state.data.ift.speed)) +
        field(
          "末级未完成秒数",
          input("data.ift.partial", state.data.ift.partial, { max: 30 }),
        ) +
        "</div>";
    else if (["mas", "mss"].includes(entryTab)) {
      const t = entryTab;
      h +=
        speedUnitControl() +
        '<div class="form-grid">' +
        field(
          M.TESTS.find((x) => x[0] === t)[1] + " m/s",
          speedInput("data." + t + ".speed", state.data[t].speed),
        ) +
        field(
          "方法 / 计时距离 / 设备",
          input("data." + t + ".method", state.data[t].method, {
            type: "text",
          }),
          true,
        ) +
        "</div>";
    }
    else if (!T.isNative(state,entryTab) && T.repeatPolicy(state, entryTab).fields.length) h += repeatEditor(entryTab);
    if (["pushup", "mas", "mss", "ift"].includes(entryTab) && !Array.isArray(state.data[entryTab].trials)) {
      h += T.repeatPolicy(state, entryTab).fields.filter(d=>!d.calculation).map((d) => field(d.name + " " + d.unit, input(`data.${entryTab}.metrics.${d.id}`, state.data[entryTab].metrics?.[d.id] ?? "", { allowNegative: true }))).join("");
      h += `<button type="button" class="btn small" onclick="App.addRepeat('${entryTab}')">＋ 新增试次</button>`;
    }
    const calculated=state.definitions.filter(d=>d.testId===entryTab&&d.calculation);
    if(calculated.length){const computed=M.stats(state);h+='<div class="form-grid calculation-readonly">'+calculated.map(d=>'<div class="field"><span>'+E(d.name)+'（计算结果）</span><output data-calculation-output="'+E(d.id)+'">'+F(computed.values[d.id],2)+' '+E(d.unit)+'</output><small data-calculation-reason="'+E(d.id)+'">'+E(computed.calculationResults?.[d.id]?.reason||'')+'</small></div>').join('')+'</div>';}
    const extras = state.definitions.filter(
      (d) =>
        T.isManualMetric(d) && !T.isAttemptMetric(d) && d.testId === entryTab,
    );
    if (extras.length)
      h +=
        '<div class="subheading">自定义指标</div>' +
        table(
          ["指标", "结果", "单位"],
          extras.map((d) => [
            E(d.name),
            input(
              "customValues." + d.id + ".value",
              state.customValues[d.id]?.value ?? "",
            ),
            E(d.unit),
          ]),
        ) +
        extras
          .map((d) =>
            supplement(
              "customValues." + d.id + ".notes",
              state.customValues[d.id]?.notes || "",
              d.name + " · 补充说明",
            ),
          )
          .join("");
    if (["cmj","imtp"].includes(entryTab)) {
      if (entryTab === "imtp")
        h = '<div class="form-grid">' + field("设备输出力定义", forceDefinition("imtpConfig.definition", state.imtpConfig.definition)) + '</div>' + h;
      h += dsiEntryForm(entryTab + "Config");
    }
    if (["landmine","squat","bench","deadlift"].includes(entryTab)) {
      const keys=entryTab==="landmine"?["landmineL","landmineR"]:[entryTab];
      h='<div class="form-grid">'+keys.map(id=>field((id==="landmineL"?"左侧 ":id==="landmineR"?"右侧 ":"")+"设备速度口径",select("lvp."+id+".metric",state.lvp[id].metric,[["MV","平均速度 MV"],["MPV","平均推进速度 MPV"],["PV","峰值速度 PV"]]))).join("")+'</div>'+h;
    }
    if(entryTab==="iso")h+='<details class="supplement"><summary>关节配对测量确认</summary>'+state.balancePairs.map((p,i)=>check("balancePairs."+i+".confirmed",p.confirmed,E(p.label)+" · 测量口径、单位与协议可比较")).join("")+'</details>';
    replaceEntryContent(h);
    if(entryTab==="plan")bindProjectPicker($("entryContent"));
    $("entryContent")
      .querySelectorAll("table")
      .forEach((t) => t.classList.add("entry-table"));
    if (entryTab === "imtp") updateForceWarnings();
    updateJumpEntryResults();
    applyInputDrafts($("entryContent"));
    $("entryContent").querySelectorAll('details:has([aria-invalid="true"])').forEach(panel => { panel.open = true; });
    $("entryContent")
      .querySelectorAll("textarea[data-path]")
      .forEach((el) =>
        el.setAttribute("aria-label", pathLabel(el.dataset.path)),
      );
    refreshEntryChrome();
  }
  function regionOptions() {
    return [["","未指定"],...Object.entries(M.REG).flatMap(([key,label])=>["neck","trunk"].includes(key)?[[key,label]]:[[key+"_l","左"+label],[key+"_r","右"+label]])];
  }
  function previousRecordSummary() {
    const a = activeAthlete(),
      records = (a?.records || []).filter(
        (r) =>
          r.recordId !== state.recordId &&
          (r.athlete.date || "") <= (state.athlete.date || ""),
      );
    return M.latestRecord({ records });
  }
  function previousBackground() {
    const prior = previousRecordSummary();
    if (!prior) return "";
    return `<details class="supplement"><summary>查看上次背景 · ${E(prior.athlete.date)}</summary><p class="note">${
      [
        ["年龄", prior.athlete.age],
        ["体重 kg", prior.athlete.mass],
        ["身高 cm", prior.athlete.height],
        ["周期", prior.athlete.cycle],
        ["症状", prior.athlete.injury],
      ]
        .filter(([, v]) => v !== "" && v != null)
        .map(([k, v]) => E(k + "：" + v))
        .join("；") || "上次未填写背景"
    }</p></details>`;
  }
  async function reusePreviousTraining() {
    const prior = previousRecordSummary(); if(!prior)return;
    const target = state, source = await repository.loadRecord(prior.recordId);
    if(state!==target||!source)return;
    for(const key of ["equipment","weeklySchedule","weeklySessions"])state.trainingContext[key]=source.trainingContext?.[key]??"";
    changed(false);renderEntry();
  }
  function startEntry() {
    const first = orderedEntryProjects()[0];
    if (!first) return toast("至少选择一个本次测试项目");
    window.App.entry(first.id);
    $("entryContent")
      .querySelector("input,select,textarea")
      ?.focus({ preventScroll: true });
  }
  function moveEntry(direction) {
    const tabs = entryTabs(),
      index = tabs.findIndex((t) => t[0] === entryTab),
      next = tabs[index + direction];
    if (next) window.App.entry(next[0]);
  }
  function rowFocus(path) {
    const control =
      document.querySelector(`[data-path="${CSS.escape(path)}"]`) ||
      $("entryContent").querySelector("input,select,button");
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: "nearest" });
  }
  function rememberDeletion(type, test, index) {
    const array =
      type === "point" ? state.data.imtp[test].timePoints : type === "sprint-split" ? state.data.sprint_fvp[test].splits : state.data[test];
    const prefix =
      type === "sprint-split" ? stablePath(`data.sprint_fvp.${test}.splits.${index}.timeS`).replace(/\.timeS$/, ".") : type === "point"
        ? stablePath(`data.imtp.${test}.timePoints.${index}.force`).replace(
            /\.force$/,
            ".",
          )
        : stablePath(`data.${test}.${index}.id`).replace(/\.id$/, ".");
    undoDeletes.set(state.recordId, {
      type,
      test,
      index,
      item: copy(array[index]),
      drafts: copy(
        Object.fromEntries(
          Object.entries(draftsFor()).filter(([k]) => k.startsWith(prefix)),
        ),
      ),
    });
    Object.keys(draftsFor())
      .filter((k) => k.startsWith(prefix))
      .forEach((k) => delete draftsFor()[k]);
    saveDrafts();
  }
  function removeRow(t, i) {
    if (!state.data[t]?.[i]) return;
    rememberDeletion("row", t, i);
    state.data[t].splice(i, 1);
    persist();
    renderEntry();
    reportDirty = true;
    rowFocus(
      `data.${t}.${Math.min(i, state.data[t].length - 1)}.${t === "sprint_fvp" ? "splits.0.timeS" : t === "cmj" || t === "sj" ? "height" : "load"}`,
    );
    toast("已删除，可在底部撤销");
  }
  function undoDelete() {
    const undo = undoDeletes.get(state.recordId);
    if (!undo) return;
    if (undo.type === "unit") {
      const row = state.data.iso.find((r) => r.id === undo.item.id);
      if (row) Object.assign(row, undo.item);
      (undo.pairStates || []).forEach((prior) => {
        const pair = state.balancePairs.find((p) => p.id === prior.id);
        if (pair && pair.confirmed === false) pair.confirmed = prior.confirmed;
      });
    } else {
      const array =
        undo.type === "repeat" ? atPath(resolveDraftPath(undo.arrayPath) || "") : undo.type === "sprint-split" ? state.data.sprint_fvp[undo.test]?.splits : undo.type === "point"
          ? state.data.imtp[undo.test]?.timePoints
          : state.data[undo.test];
      if (!array) return;
      array.splice(Math.min(undo.index, array.length), 0, undo.item);
      if (undo.type === "point") M.syncIMTPLegacy(state.data.imtp[undo.test]);
    }
    inputDrafts[draftRecordKey()] = { ...draftsFor(), ...undo.drafts };
    saveDrafts();
    undoDeletes.delete(state.recordId);
    persist();
    renderEntry();
    reportDirty = true;
    const first = Object.keys(undo.drafts)[0];
    if (first) rowFocus(resolveDraftPath(first) || "");
    else if (undo.type === "unit")
      rowFocus(
        `data.iso.${state.data.iso.findIndex((r) => r.id === undo.item.id)}.left`,
      );
    else if (undo.type === "repeat")
      rowFocus((resolveDraftPath(undo.arrayPath) || "") + "." + undo.index + "." + (Object.keys(undo.item).find((key) => !["id", "metrics", "notes"].includes(key)) || "notes"));
    else if (undo.type === "point")
      rowFocus(`data.imtp.${undo.test}.timePoints.${undo.index}.force`);
    else if (undo.type === "sprint-split")
      rowFocus(`data.sprint_fvp.${undo.test}.splits.${undo.index}.timeS`);
    else
      rowFocus(
        `data.${undo.test}.${undo.index}.${Object.keys(undo.item).find((k) => k !== "id") || "id"}`,
      );
    toast(undo.type === "unit" ? "已撤销单位修改" : "已撤销删除");
  }
  function requestMetricUnit(control, id) {
    const metric = definition(id),
      next = control.value.trim();
    control.value = metric.unit;
    if (next === metric.unit) return;
    if (!next || /km\s*\/?\s*h|kmph|kph|公里|千米/i.test(next))
      return toast("请填写有效单位；速度统一使用 m/s");
    if (hasMetricDraft(id)) return toast("请先处理此指标尚未保存的修改");
    const convertible = M.unitFactor(metric.unit, next) !== null;
    unitChange = {
      kind: "metric",
      id,
      recordId: state.recordId,
      from: metric.unit,
      to: next,
      convertible,
    };
    $("unitConvertButton").hidden = !convertible;
    $("unitChangeMessage").textContent =
      metric.name +
      "：" +
      metric.unit +
      " → " +
      next +
      "。" +
      (convertible
        ? "换算将同步处理结果、评价目标与等级区间。"
        : "无法可靠换算，需要清空结果、评价目标与等级区间后重新录入。");
    modal("unitModal");
  }
  function hasMetricDraft(id) {
    return Object.keys(draftsFor()).some(
      (key) =>
        key.startsWith("customValues." + id + ".") ||
        key.startsWith("definitions.@" + id + ".") ||
        key.endsWith(".metrics." + id) ||
        key === "editRanges." + id,
    );
  }
  function requestCatalogUnit() {
    if (!catalogEdit?.unit) return;
    const control=$("catalogUnit"), next=control.value.trim();
    if(!next || /km\s*\/?\s*h|kmph|kph|公里|千米/i.test(next)) {
      control.value=catalogEdit.unit;$("catalogError").textContent="请填写有效单位；速度使用 m/s";$("catalogError").hidden=false;return;
    }
    catalogEdit.unit=next;
  }
  function requestUnitChange(control, index) {
    const row = state.data.iso[index],
      next = control.value;
    control.value = row.unit;
    if (next === row.unit) return;
    const prefix = stablePath(`data.iso.${index}.left`).replace(/\.left$/, ".");
    if (Object.keys(draftsFor()).some((k) => k.startsWith(prefix)))
      return toast("请先修正此方向的错误输入，再修改单位");
    const convertible =
      ["N", "kgf"].includes(row.unit) && ["N", "kgf"].includes(next);
    unitChange = { id: row.id, from: row.unit, to: next, convertible };
    $("unitConvertButton").hidden = !convertible;
    $("unitChangeMessage").textContent = convertible
      ? `${row.direction}：${row.unit} → ${next}。换算将同步处理左侧、右侧、中线与目标（1 kgf = 9.80665 N）；也可清空后重录。`
      : `${row.direction}：${row.unit} → ${next}。力与力矩无法直接换算，必须清空该方向结果与目标后重新录入。`;
    modal("unitModal");
  }
  function confirmUnitChange(action) {
    if (!unitChange || (action === "convert" && !unitChange.convertible))
      return;
    if (unitChange.kind === "catalog") {
      if (!catalogEdit) return close("unitModal");
      let updated;
      try {
        updated = M.changeMetricUnit(
          { definitions: [unitChange.metric], customValues: {} },
          unitChange.id,
          unitChange.to,
          action,
        ).definitions[0];
      } catch (error) {
        return toast(error.message);
      }
      catalogEdit.unit = updated.unit;
      catalogEdit.unitReferenceEnabled = updated.referenceEnabled;
      $("catalogUnit").value = updated.unit;
      $("catalogTarget").value = updated.target ?? "";
      $("catalogRanges").value = Def.rangeText(updated.ranges);
      close("unitModal");
      return;
    }
    if (unitChange.kind === "metric") {
      if (unitChange.recordId !== state.recordId) return close("unitModal");
      let updated;
      try {
        updated = M.changeMetricUnit(
          state,
          unitChange.id,
          unitChange.to,
          action,
        );
      } catch (error) {
        return toast(error.message);
      }
      state.definitions = updated.definitions;
      state.customValues = updated.customValues;
      if (updated.data) state.data = updated.data;
      close("unitModal");
      unitChange = null;
      changed(false);
      renderSettings();
      toast(
        action === "convert"
          ? "已换算结果与评价标准"
          : "已清空，请按新单位重新录入",
      );
      return;
    }

    const row = state.data.iso.find((r) => r.id === unitChange.id);
    if (!row) return close("unitModal");
    undoDeletes.set(state.recordId, {
      type: "unit",
      item: copy(row),
      pairStates:
        action === "convert"
          ? []
          : state.balancePairs
              .filter(
                (p) => p.numeratorId === row.id || p.denominatorId === row.id,
              )
              .map((p) => ({ id: p.id, confirmed: p.confirmed })),
      drafts: {},
    });
    const factor = unitChange.from === "N" ? 1 / 9.80665 : 9.80665;
    ["left", "right", "center", "target"].forEach((k) => {
      if (row[k] !== "" && row[k] != null)
        row[k] = action === "convert" ? Number(row[k]) * factor : "";
    });
    (row.trials || []).forEach((trial) => ["left", "right", "center"].forEach((key) => {
      if (N(trial[key]) !== null) trial[key] = action === "convert" ? N(trial[key]) * factor : "";
    }));
    row.unit = unitChange.to;
    if (action !== "convert")
      state.balancePairs
        .filter((p) => p.numeratorId === row.id || p.denominatorId === row.id)
        .forEach((p) => (p.confirmed = false));
    close("unitModal");
    persist();
    renderEntry();
    reportDirty = true;
    toast(
      action === "convert"
        ? "数值与目标已换算，可撤销"
        : "对应测量已清空，请重新录入；可撤销",
    );
  }
  function addRow(t, groupIndex = -1, sprintTemplate = "four") {
    if (t === "sprint_fvp" && T.isNative(state, t)) {
      const templates = {four:[5, 10, 20, 30], six:[5, 10, 15, 20, 25, 30]};
      if (!Object.hasOwn(templates, sprintTemplate)) return;
      const distances = state.data[t]?.[groupIndex]?.splits?.map(split => split.distanceM) || templates[sprintTemplate];
      (state.data[t] ||= []).push(window.RingsideSprintFVPEntry.defaultTrial(distances));
      changed(false); renderEntry(); rowFocus(`data.${t}.${state.data[t].length - 1}.splits.0.timeS`); return;
    }
    if (["fvp_sj", "fvp_cmj"].includes(t) && T.isNative(state, t)) {
      const group = state.data[t][groupIndex];
      state.data[t].push({ id: uid(), load: group?.load ?? "", height: "", distanceCm: "", notes: "", excluded: false, exclusionReason: "" });
      changed(false); renderEntry();
      rowFocus(`data.${t}.${state.data[t].length - 1}.load`);
      return;
    }
    const templates = {
      cmj: {
        height: "",
        force: "",
        rsiModified: "",
        landingPeakForce: "",
        metrics: {},
      },
      sj: {
        height: "",
        force: "",
        rsiModified: "",
        landingPeakForce: "",
        metrics: {},
      },
      imtp: {
        peakForce: "",
        f100: "",
        f200: "",
        rfd100: "",
        rfd200: "",
        baselineForce: "",
        peakTimeMs: "",
        timePoints: [...new Set((window.RingsideAcquisition?.imtpTimeColumns(state)||[]).map(field=>field.timeMs))].map(timeMs=>({id:uid(),timeMs,force:"",rfd:""})),
      },
      landmine: { load: "", side: "R", velocity: "" },
      squat: { load: "", velocity: "" },
      bench: { load: "", velocity: "" },
      deadlift: { load: "", velocity: "" },
      mb: { side: "D", distance: "" },
      lactate: { speed: "", lactate: "", hr: "" },
    };
    const group = state.data[t][groupIndex];
    state.data[t].push({ id: uid(), ...(["cmj","sj","dj","cmrj"].includes(t)?M.newJumpAttempt(t):templates[t]), ...(group && ["landmine", "squat", "bench", "deadlift"].includes(t) ? { load: group.load, ...(t === "landmine" ? { side: group.side } : {}) } : {}) });
    persist();
    renderEntry();
    renderReport();
    rowFocus(
      `data.${t}.${state.data[t].length - 1}.${["cmj","sj","dj","cmrj"].includes(t) ? T.fieldsForTest(t).find(field => !field.computed).key : Object.keys(templates[t])[0]}`,
    );
  }
  function addIso() {
    const region = prompt(
      "区域："+Object.keys(M.REG).join(" / "),
      isoFilter === "all" ? "shoulder" : isoFilter,
    );
    if (!M.REG[region]) return;
    const direction = prompt("测试方向或姿势名称");
    if (!direction?.trim()) return;
    const selected=M.selectedIsoRows(state).map(row=>row.id),newId=uid();
    state.data.iso.push({
      id: newId,
      region,
      direction: direction.trim(),
      directionCode: "custom_" + uid(),
      paired: true,
      left: "",
      right: "",
      center: "",
      unit: "N",
      target: "",
      painLeft: false,
      painRight: false,
      notes: "",
    });
    M.setIsoDirectionSelection(state,[...selected,newId]);
    persist();
    renderEntry();
    renderReport();
  }
  function openSettings(tab = "ai") {
    if (managementNavigationBlocked()) return false;
    if (window.RingsideManagement.beforeLeave?.("settings") === false) return false;
    if (creation?.submitting) return;
    if(reportSetup)discardReportSetup();
    if (tab === "catalog") return openManagement("catalog");
    if (tab === "app" && !window.MotionBenchDesktop) return;
    if (!["ai", "references", "app"].includes(tab)) return openManagement("profiles");
    if (ui.mode === "report") captureReportUI();
    saveEditor();
    persist();
    if (ui.mode !== "settings") {
      settingsReturn = {mode:ui.mode,tab:window.RingsideManagement.tab(),returnMode:ui.returnMode,scroll:window.scrollY};
      ui.returnMode = ui.mode;
    }
    ui.mode = "settings";
    settingsTab = tab;
    renderSettings();
    renderWorkspace();
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: "instant" });
    focusContentTitle();
    if (tab === "ai" && window.MotionBenchLocal) loadAISettings();
    if (tab === "app") loadDesktopUpdates();
  }
  function renderDesktopUpdateNavigation() {
    const button = $("desktopSettingsButton"), badge = $("desktopUpdateBadge");
    if (!button || !badge) return;
    button.hidden = !window.MotionBenchDesktop;
    const available = !!desktopUpdate?.availableVersion && ["available", "downloading", "downloaded"].includes(desktopUpdate.state);
    badge.hidden = !available;
    button.setAttribute("aria-label", available ? "应用设置，有新版本 " + desktopUpdate.availableVersion : "应用设置");
  }
  function receiveDesktopUpdate(update) {
    if (!update || typeof update !== "object") return;
    desktopUpdateRevision++;
    desktopUpdate = copy(update);
    renderDesktopUpdateNavigation();
    if (ui.mode === "settings" && settingsTab === "app") renderSettings();
  }
  function loadDesktopUpdates() {
    if (!window.MotionBenchDesktop || desktopUpdateLoad) return desktopUpdateLoad;
    const native = window.MotionBenchNative;
    if (typeof native?.getUpdateState !== "function") {
      receiveDesktopUpdate({ version: window.MotionBenchDesktop.version, state: "error", checkUpdatesOnStartup: false, error: "当前程序未提供更新入口，请使用新版安装包。" });
      return Promise.resolve();
    }
    const revision = desktopUpdateRevision;
    if (!desktopUpdateUnsubscribe) desktopUpdateUnsubscribe = native.onUpdateState?.(receiveDesktopUpdate) || (() => {});
    desktopUpdateLoad = native.getUpdateState().then(update => { if (revision === desktopUpdateRevision) receiveDesktopUpdate(update); }).catch(error => { if (revision === desktopUpdateRevision) receiveDesktopUpdate({ version: window.MotionBenchDesktop.version, state: "error", checkUpdatesOnStartup: false, error: error.message || "无法读取应用更新设置，请重试。" }); }).finally(() => { desktopUpdateLoad = null; });
    return desktopUpdateLoad;
  }
  async function desktopUpdateAction(method) {
    if (!window.MotionBenchDesktop || desktopActionBusy || typeof window.MotionBenchNative?.[method] !== "function") return;
    desktopActionBusy = true;
    if (ui.mode === "settings" && settingsTab === "app") renderSettings();
    try { receiveDesktopUpdate(await window.MotionBenchNative[method]()); }
    catch (error) { receiveDesktopUpdate({ ...desktopUpdate, state: method === "installUpdate" && desktopUpdate?.state === "downloaded" ? "downloaded" : "error", error: error.message || "更新操作未完成，请重试。" }); }
    finally { desktopActionBusy = false; if (ui.mode === "settings" && settingsTab === "app") renderSettings(); }
  }
  async function setDesktopUpdatePreference(enabled) {
    if (!window.MotionBenchDesktop || desktopPreferencesBusy || typeof window.MotionBenchNative?.setUpdatePreferences !== "function") return;
    desktopPreferencesBusy = true;
    if (ui.mode === "settings" && settingsTab === "app") renderSettings();
    try { receiveDesktopUpdate(await window.MotionBenchNative.setUpdatePreferences({ checkUpdatesOnStartup: !!enabled })); }
    catch (error) { receiveDesktopUpdate({ ...desktopUpdate, preferenceError: error.message || "启动检查设置未保存，请重试。" }); }
    finally { desktopPreferencesBusy = false; if (ui.mode === "settings" && settingsTab === "app") renderSettings(); }
  }
  function renderSettings() {
    if (ui.mode === "management") { window.RingsideManagement.render(); return; }
    const component = window.RingsideSettings.render({
      state: state || M.defaults(),
      library,
      settingsTab,
      selectedDef,
      apiURL,
      key,
      model,
      aiConfig, aiDirty, aiBusy,
      desktopUpdate, desktopActionBusy, desktopPreferencesBusy,
      controls: { E, input, select, field, check, table, regionOptions },
    });
    selectedDef = component.selectedDef;
    const scope =
      window.RingsideSettings.scopes[
        window.RingsideSettings.scopeFor(settingsTab)
      ];
    $("settingsTitle").textContent = scope.title;
    $("settingsIntro").textContent = scope.note;
    $("settingsIntro").hidden = settingsTab === "ai";
    const focusedControl = settingsTab === "app" && $("settingsContent").contains(document.activeElement) ? document.activeElement.id : "";
    const releaseNotesOpen = $("desktopReleaseNotes")?.open;
    $("settingsContent").innerHTML = component.html;
    if (releaseNotesOpen && $("desktopReleaseNotes")) $("desktopReleaseNotes").open = true;
    if (focusedControl) $(focusedControl)?.focus({ preventScroll: true });
    const ranges = $("rangesText");
    if (ranges) {
      ranges.dataset.editDraft = "editRanges." + selectedDef;
      ranges.setAttribute("aria-label", "本次指标评价区间");
    }
    document.querySelectorAll('[id^="balanceRanges-"]').forEach((el) => {
      el.dataset.editDraft =
        "editBalance." + state.balancePairs[Number(el.id.split("-")[1])].id;
      el.setAttribute("aria-label", "关节平衡评价区间");
    });
    document.querySelectorAll('[id^="zones-"]').forEach((el) => {
      el.dataset.editDraft = "editZones." + el.id.slice(6);
      el.setAttribute("aria-label", "LVP素质区间 m/s");
    });
    if (settingsTab === "app") $("recordContext").textContent = "";
    else { applyInputDrafts($("settingsContent")); refreshEntryChrome(); }
    renderNavigation();
    renderAIStatus();
    rememberUI();
  }
  function saveRanges() {
    try {
      const d = definition(selectedDef),
        old = d.ranges;
      d.ranges = Def.parseRanges($("rangesText").value).map((r) => ({
        ...r,
        advantage: old.some((o) => o.label === r.label && o.advantage),
      }));
      forgetInputError($("rangesText").dataset.editDraft);
      persist();
      renderReport();
      renderSettings();
      toast("评价区间已保存");
    } catch (e) {
      rememberEditDraft($("rangesText"), e.message);
      toast(e.message);
    }
  }
  function saveBalanceRanges(i) {
    try {
      state.balancePairs[i].ranges = Def.parseRanges(
        $("balanceRanges-" + i).value,
      );
      forgetInputError($("balanceRanges-" + i).dataset.editDraft);
      inputIssue($("balanceRanges-" + i));
      persist();
      renderReport();
      toast("关节比值评价已保存");
    } catch (e) {
      toast(e.message);
    }
  }
  function addBalance() {
    const rows = state.data.iso;
    if (rows.length < 2) return;
    state.balancePairs.push({
      id: uid(),
      label: "自定义关节平衡",
      region: rows[0].region,
      numeratorId: rows[0].id,
      denominatorId: rows[1].id,
      confirmed: false,
      referenceEnabled: false,
      ranges: [],
      source: "",
    });
    persist();
    renderSettings();
  }
  function saveZones(id) {
    try {
      const zones = $("zones-" + id)
        .value.split("\n")
        .filter((l) => l.trim())
        .map((l) => {
          const [range, ...label] = l.split("|"),
            m = range.trim().match(/^(\d+(?:\.\d+)?)\.\.(\d+(?:\.\d+)?)$/);
          if (!m || Number(m[1]) >= Number(m[2]) || !label.join("|").trim())
            throw Error("请使用：速度下限..上限 | 素质名称");
          return {
            min: Number(m[1]),
            max: Number(m[2]),
            label: label.join("|").trim(),
          };
        });
      for (let i = 0; i < zones.length; i++)
        for (let j = i + 1; j < zones.length; j++)
          if (
            Math.max(zones[i].min, zones[j].min) <
            Math.min(zones[i].max, zones[j].max)
          )
            throw Error("素质区间不能重叠");
      state.lvp[id].zones = zones;
      forgetInputError($("zones-" + id).dataset.editDraft);
      inputIssue($("zones-" + id));
      persist();
      renderReport();
      toast("素质区间已保存");
    } catch (e) {
      rememberEditDraft($("balanceRanges-" + i), e.message);
      rememberEditDraft($("zones-" + id), e.message);
      toast(e.message);
    }
  }
  function addTest() {
    openSettings("catalog");
    openCatalogItem("new-test");
  }
  function addDefinition(testId, name) {
    openSettings("catalog");
    openCatalogItem("new-metric", testId || definition(selectedDef)?.testId);
  }
  // Insert inside the App closure; expose the five public handlers on App.
  function openCatalogItem(mode = "new-test", testId = "", definitionId = "") {
    if (catalogEdit?.submitting) return false;
    const projectOnlyRequested = mode === "edit-project", metricOnly = mode === "edit" && !!definitionId;
    if (projectOnlyRequested) mode = "edit";
    mode =
      mode === "test" ? "new-test" : mode === "metric" ? "new-metric" : mode;
    if (!["new-test", "new-metric", "edit"].includes(mode)) return false;
    const catalog = library.catalog;
    if (
      testId &&
      catalog.conflicts.some(
        (conflict) => conflict.testId === testId && !conflict.resolved,
      )
    )
      return false;
    const test = catalog.tests.find((item) => item.id === testId);
    if (mode === "edit" && !test) return false;
    const definition =
      mode === "edit" && !projectOnlyRequested
        ? catalog.definitions.find((d) =>
            definitionId
              ? d.id === definitionId && d.testId === testId
              : d.testId === testId,
          )
        : null;
    const projectOnly = mode === "edit" && !definition;
    const selectedTest =
      test ||
      catalog.tests.find(
        (item) =>
          !catalog.conflicts.some(
            (conflict) => conflict.testId === item.id && !conflict.resolved,
          ),
      );
    const initialProtocol = metricOnly ? (definition.protocol || "") : (mode === "new-metric" ? selectedTest : test)
      ? catalog.protocol[(mode === "new-metric" ? selectedTest : test).id] || ""
      : "";
    catalogEdit = {
      mode,
      testId: test?.id || "",
      definitionId: definition?.id || "",
      initialProtocol,
      projectOnly,
      metricOnly,
      scopedProject: mode === "new-metric" && !!testId,
      submitting: false,
      unit: definition && T.isManualMetric(definition) ? definition.unit : null,
      initialTestName: test?.name || "",
      initialDisplayName: test ? T.displayName(test, catalog) : "",
    };
    const category = definition?.category || test?.category || "performance";
    const builtIn = !!definition && !definition.calculation && !T.isManualMetric(definition);
    const label = (name, control, wide = false) =>
      `<label class="field${wide ? " wide" : ""}"><span>${name}</span>${control}</label>`;
    let fields = '<div class="form-grid">';
    if (mode === "new-metric") {
      fields += label(
        "所属测试项目",
        `<select id="catalogTestId" aria-label="所属测试项目" required ${testId ? "disabled" : ""}>${catalog.tests
          .filter(
            (item) =>
              !catalog.conflicts.some(
                (conflict) => conflict.testId === item.id && !conflict.resolved,
              ),
          )
          .map(
            (item) =>
              `<option value="${E(item.id)}" ${item.id === selectedTest?.id ? "selected" : ""}>${E(T.displayName(item, catalog))}</option>`,
          )
          .join("")}</select>`,
      );
      fields += `<input id="catalogTestName" type="hidden" value="${E(selectedTest?.name || "")}">`;
    } else {
      fields += `<input id="catalogTestId" type="hidden" value="${E(test?.id || "")}">`;
      fields += label(
        "测试项目名称",
        `<input id="catalogTestName" value="${E(test ? T.displayName(test, catalog) : "")}" aria-label="测试项目名称" required maxlength="120" data-initial-focus>`,
      );
    }
    if (!projectOnly) {
      const semantics=window.RingsideMetricSemantics.resolve(definition||{}, {catalogDefinition:definition});
      fields += label("结果含义", `<select id="catalogResultMeaning" aria-label="结果含义"><option value="numeric" ${semantics.meaning==='numeric'?'selected':''}>普通数值 · 计算均值</option><option value="ordinal" ${semantics.meaning==='ordinal'?'selected':''}>有序等级 · 统计分布</option><option value="category" ${semantics.meaning==='category'?'selected':''}>类别编码 · 统计人数</option></select>`);
      fields += label("表现方向", `<select id="catalogPerformanceDirection" aria-label="表现方向"><option value="unconfirmed" disabled ${!semantics.confirmed?'selected':''}>请选择方向</option><option value="higher" ${semantics.confirmed&&semantics.direction==='higher'?'selected':''}>数值越高越好</option><option value="lower" ${semantics.confirmed&&semantics.direction==='lower'?'selected':''}>数值越低越好</option><option value="none" ${semantics.confirmed&&semantics.direction==='none'?'selected':''}>无固定优劣方向</option></select>`);
      fields += label(
        "指标名称",
        `<input id="catalogMetricName" value="${E(definition?.name || "")}" aria-label="指标名称" required maxlength="120" ${mode === "new-metric" ? "data-initial-focus" : ""}>`,
      );
      fields += label(
        "单位",
        `<input id="catalogUnit" value="${E(definition?.unit || "")}" aria-label="单位" list="catalogUnits" ${builtIn ? "" : "required"} maxlength="30" ${builtIn ? "readonly" : ""}><datalist id="catalogUnits">${["m/s", "N", "Nm", "kgf", "N/kg", "N/s", "kg", "kg/kg", "cm", "m", "次", "比值", "分", "mmol/L", "bpm", "s"].map((unit) => `<option value="${unit}"></option>`).join("")}</datalist>`,
      );
      fields += label(
        "能力分类（可留空）",
        `<select id="catalogAbility" aria-label="能力分类"><option value="">未分类</option>${T.abilityGroups(catalog).map(group=>`<option value="${E(group.key)}" ${group.key===definition?.ability?'selected':''}>${E(group.name)}</option>`).join("")}</select>`,
      );
    }
    fields += label(
      projectOnly ? "项目分组" : "报告分类",
      `<select id="catalogCategory" aria-label="${projectOnly ? "项目分组" : "报告分类"}" required><option value="performance" ${category === "performance" ? "selected" : ""}>运动表现</option><option value="screen" ${category === "screen" ? "selected" : ""}>筛查</option></select>`,
    );
    if (mode === "new-test" || projectOnly)
      fields += label(
        "项目介绍",
        `<textarea id="catalogDescription" rows="3" maxlength="${T.projectDescriptionLimit}" aria-label="项目介绍" placeholder="简述测试内容和测量目的。留空时隐藏报告中的介绍。">${E(test ? T.projectDescription(catalog, test.id) : "")}</textarea>`,
        true,
      );
    if (!projectOnly && !builtIn) {
      fields += label("目标比例换算", `<label class="row"><input id="catalogRatioEligible" type="checkbox" ${definition?.ratioEligible===true?"checked":""}>该指标具有真实零点，可按目标比例换算</label>`);
    }
    if (!projectOnly)
      fields += label(
        "录入层级",
        `<select id="catalogEntryScope" aria-label="录入层级" ${definition ? "disabled" : ""}><option value="record">本次测试汇总</option><option value="attempt" ${definition?.entryScope === "attempt" || mode === "new-test" || (mode === "new-metric" && !T.isNative(catalog, selectedTest?.id)) ? "selected" : ""}>每次试次</option></select>`,
      );
    if (!projectOnly && !builtIn) fields += label("变异系数 CV", `<label class="row"><input id="catalogCVEligible" type="checkbox" ${definition?.cvEligible === true ? "checked" : ""}>该指标有真实零点，适合计算 CV</label>`);
    if (mode !== "new-metric" && !T.isNative(catalog, test?.id || "")) {
      const candidates = catalog.definitions.filter((d) => d.testId === test?.id && T.isAttemptMetric(d));
      fields += label("最佳试次主指标", `<select id="catalogPrimaryMetric" aria-label="最佳试次主指标"><option value="">首个试次指标</option>${candidates.map((d) => `<option value="${E(d.id)}" ${test?.primaryMetricId === d.id ? "selected" : ""}>${E(d.name)}</option>`).join("")}</select>`);
      fields += label("代表试次选择", `<select id="catalogSelectionDirection" aria-label="代表试次选择" required><option value="" ${!test?.selectionDirection?"selected":""}>请选择</option><option value="higher" ${test?.selectionDirection==="higher"?"selected":""}>主指标较大值</option><option value="lower" ${test?.selectionDirection==="lower"?"selected":""}>主指标较小值</option></select>`);
    }
    const primary =
      T.describe(catalog).find((item) => item.id === test?.id)
        ?.primaryAbility || "";
    const abilities = T.abilityGroups(catalog);
    if (mode !== "new-metric")
      fields += label(
        "主能力（项目分组）",
        `<select id="catalogPrimaryAbility" aria-label="主能力"><option value="">自动采用首个能力</option>${abilities.map(group => `<option value="${E(group.key)}" ${primary === group.key ? "selected" : ""}>${E(group.name)}</option>`).join("")}</select>`,
      );
    fields += label(
      metricOnly || mode === "new-metric" ? "指标测量说明" : "项目测试方法／设备",
      `<textarea id="catalogProtocol" rows="3" aria-label="项目测试协议／设备">${E(initialProtocol)}</textarea>`,
      true,
    );
    if(!projectOnly) fields+=window.RingsideCalculations?.editor(catalog,(test||selectedTest)?.id||"",definition)||"";
    fields +=
      '</div><p class="note">速度统一使用 m/s。保存后可在本次测试计划中选择该项目。</p>';
    $("catalogFields").innerHTML = fields;
    for (const id of [...(metricOnly ? ["catalogTestName","catalogCategory","catalogPrimaryAbility","catalogPrimaryMetric","catalogSelectionDirection"] : [])]) { const el=$(id);if(el?.closest(".field")) el.closest(".field").hidden=true; }
    $("catalogTitle").textContent =
      mode === "new-test"
        ? "新建测试项目"
        : mode === "new-metric"
          ? "新增指标"
          : projectOnly
            ? "编辑项目设置"
            : metricOnly ? "编辑指标" : "编辑项目与指标";
    $("catalogError").hidden = true;
    $("catalogError").textContent = "";
    $("catalogForm").querySelector('[type="submit"]').disabled = false;
    if (catalogEdit.unit)
      $("catalogUnit").addEventListener("change", requestCatalogUnit);
    const updateScope = () => {
      const control = $("catalogEntryScope");
      if (!control) return;
      const supported = T.supportsAttemptMetrics($("catalogTestId").value);
      control.querySelector('[value="attempt"]').disabled = !supported;
      if (!supported) control.value = "record";
    };
    updateScope();
    if (mode === "new-metric")
      $("catalogTestId").addEventListener("change", updateScope);
    if (mode === "new-metric")
      $("catalogTestId").addEventListener("change", (event) => {
        const item = catalog.tests.find(
          (candidate) => candidate.id === event.target.value,
        );
        if (!item) return;
        $("catalogTestName").value = item.name;
        if ($("catalogProtocol").value === catalogEdit.initialProtocol)
          $("catalogProtocol").value = catalog.protocol[item.id] || "";
        catalogEdit.initialProtocol = catalog.protocol[item.id] || "";
        $("catalogCategory").value = item.category;
      });
    organizeCatalogFields();
    const genericProject = mode === "new-test" || T.describe(catalog).find(item => item.id === test?.id)?.renderer === "scalar";
    catalogEdit.genericViewEditor = genericProject && mode !== "new-metric" && !metricOnly;
    if (catalogEdit.genericViewEditor) {
      const host = document.createElement("div"); host.id = "catalogGenericReport";
      $("catalogFields").insertBefore(host, $("catalogChangePreview"));
      window.RingsideGenericReportUI.mount(host, { catalog, testId: test?.id || "", isNew: mode === "new-test", metrics: catalogGenericMetrics(), onChange: renderCatalogChangePreview });
    } else if (genericProject) {
      const note = document.createElement("p"); note.className = "note";
      note.textContent = "报告图表在所属项目的项目设置中统一配置。";
      const button = document.createElement("button"); button.type = "button"; button.className = "btn small";
      button.textContent = "设置所属项目图表";
      button.addEventListener("click", () => {
        const targetId = $("catalogTestId").value;
        if (JSON.stringify(catalogFormValues()) !== JSON.stringify(catalogEdit.initialForm) && !confirm("当前指标有未保存修改，放弃这些修改并进入项目图表设置？")) return;
        if (close("catalogModal") !== false) openCatalogItem("edit-project", targetId);
      });
      note.append(" ", button);
      $("catalogFields").insertBefore(note, $("catalogChangePreview"));
    }
    catalogEdit.initialForm = catalogFormValues();
    $("catalogForm").oninput = event => {
      if (catalogEdit?.genericViewEditor && !event.target.closest("#catalogGenericReport")) window.RingsideGenericReportUI.updateMetrics(catalogGenericMetrics());
      renderCatalogChangePreview();
    };
    $("catalogForm").onchange = event => {
      if (catalogEdit?.genericViewEditor && !event.target.closest("#catalogGenericReport")) window.RingsideGenericReportUI.updateMetrics(catalogGenericMetrics());
      renderCatalogChangePreview();
    };
    renderCatalogChangePreview();
    modal("catalogModal");
    const firstField =
      mode === "new-metric" ||
      (mode === "edit" && definition && M.TESTS.some((t) => t[0] === testId))
        ? "catalogMetricName"
        : "catalogTestName";
    $(firstField)?.focus();
    return true;
  }

  function catalogFormValues() {
    const values = Object.fromEntries([...$("catalogForm").querySelectorAll("input[id],select[id],textarea[id]")]
      .filter(node => !node.closest("#catalogGenericReport"))
      .map(node => [node.id,node.type === "checkbox" ? node.checked : node.value]));
    if (catalogEdit?.genericViewEditor) values.__genericReportView = window.RingsideGenericReportUI.snapshot();
    return values;
  }
  function catalogGenericMetrics() {
    if (!catalogEdit) return [];
    const metrics = copy(library.catalog.definitions.filter(d => d.testId === catalogEdit.testId));
    const name = $("catalogMetricName");
    if (name) {
      const id = catalogEdit.definitionId || "__pending_metric__", index = metrics.findIndex(d => d.id === id);
      const metric = { ...(index >= 0 ? metrics[index] : {}), id, name: name.value.trim() || "新指标", unit: $("catalogUnit")?.value.trim() || "", entryScope: $("catalogEntryScope")?.value || "record" };
      window.RingsideCalculations?.readEditor(metric);
      if (index < 0) metrics.push(metric); else metrics[index] = metric;
    }
    return metrics;
  }
  function organizeCatalogFields() {
    const host = $("catalogFields");
    for (const [title, ids] of [
      ["基础资料",["catalogTestId","catalogTestName","catalogMetricName","catalogUnit","catalogCategory","catalogAbility","catalogPrimaryAbility","catalogDescription"]],
      ["录入与选值",["catalogEntryScope","catalogPrimaryMetric","catalogSelectionDirection","catalogProtocol"]],
      ["统计与换算",["catalogRatioEligible","catalogCVEligible"]]
    ]) {
      const fields = [...new Set(ids.map(id => $(id)?.closest(".field")).filter(node => node && !node.hidden))];
      if (!fields.length) continue;
      const section = document.createElement("fieldset"); section.className="catalog-edit-section";
      const legend = document.createElement("legend"); legend.textContent=title; section.append(legend);
      const grid = document.createElement("div"); grid.className="form-grid"; fields.forEach(node=>grid.append(node)); section.append(grid);
      if (title === "统计与换算") {
        const note=document.createElement("p");note.className="note";
        note.textContent="目标比例用于有真实零点的成绩，例如距离、次数。CV 用于比较重复测量的相对波动；两个选项分别设置。";
        section.append(note);
      }
      if (title === "录入与选值" && catalogEdit.definitionId && !T.isManualMetric(library.catalog.definitions.find(d=>d.id===catalogEdit.definitionId))) {
        const note=document.createElement("p");note.className="note";note.textContent="本项结果由项目测量形成，沿用既有计算方法。";section.append(note);
      }
      host.append(section);
    }
    const preview=document.createElement("section");preview.id="catalogChangePreview";preview.className="catalog-change-preview";preview.setAttribute("aria-live","polite");host.append(preview);
  }
  function renderCatalogChangePreview() {
    if (!catalogEdit || !$("catalogChangePreview")) return;
    const current=catalogFormValues(), prior=catalogEdit.initialForm || {}, changes=[];
    for (const [id,value] of Object.entries(current)) {
      const field=$(id)?.closest(".field");
      if (!field || field.hidden || value === prior[id]) continue;
      const label=field.querySelector(":scope > span")?.textContent || "设置";
      const readable=(node,value)=>node?.tagName==="SELECT" ? [...node.options].find(option=>option.value===value)?.textContent || value : typeof value==="boolean" ? value?"启用":"关闭" : value || "未填写";
      changes.push(`<li><b>${E(label)}</b>：${E(readable($(id),prior[id]))} → ${E(readable($(id),value))}</li>`);
    }
    const chartChanged = current.__genericReportView !== prior.__genericReportView;
    if (chartChanged) changes.push("<li><b>报告图表</b>：更新图样或展示指标</li>");
    $("catalogChangePreview").innerHTML=`<h3>本次修改</h3>${changes.length?`<ul>${changes.join("")}</ul>`:'<p class="note">尚未修改设置。</p>'}<p class="note">${current.catalogDescription !== prior.catalogDescription ? "项目介绍同步到现有和新报告。" : ""}测量设置用于后续测试，已有记录保留测量快照。${catalogEdit.genericViewEditor ? "报告图样同步用于测量定义兼容的已有报告。" : ""}</p>`;
  }
  async function submitCatalogItem() {
    if (!catalogEdit || catalogEdit.submitting) return false;
    if (
      catalogEdit.unit &&
      $("catalogUnit").value.trim() !== catalogEdit.unit
    ) {
      requestCatalogUnit();
      return false;
    }
    const form = $("catalogForm");
    if (!form.reportValidity()) return false;
    const edit = catalogEdit,
      catalog = copy(library.catalog), previousCatalog = library.catalog, previousUpdated = library.updated;
    let committed = false;
    try {
      const value = (id) => ($(id)?.value || "").trim();
      const testId =
        edit.mode === "new-test" ? "custom_" + uid() : value("catalogTestId");
      let test = catalog.tests.find((item) => item.id === testId);
      if (
        edit.mode !== "new-test" &&
        (!test ||
          catalog.conflicts.some(
            (conflict) => conflict.testId === testId && !conflict.resolved,
          ))
      )
        throw Error("请选择已确认定义的测试项目");
      // Editorial copy must not materialize a missing protocol, selection rule
      // or default chart style when an existing project has no other edits.
      const onlyDescription = edit.projectOnly &&
        $("catalogDescription").value !== edit.initialForm.catalogDescription &&
        Object.entries(catalogFormValues()).every(([key, val]) => key === "catalogDescription" || val === edit.initialForm[key]);
      const updateProject = edit.mode !== "new-metric" && !edit.metricOnly && !onlyDescription;
      const displayedTestName = value("catalogTestName"),
        testName = edit.mode === "new-metric" || edit.metricOnly ? test.name : edit.mode === "edit" && displayedTestName === edit.initialDisplayName ? edit.initialTestName : displayedTestName;
      const category = edit.mode === "new-metric" || edit.metricOnly ? test.category : value("catalogCategory"),
        protocol = value("catalogProtocol");
      if (!testName) throw Error("请填写测试项目名称");
      if (!["screen", "performance"].includes(category))
        throw Error("请选择报告分类");
      if (edit.mode === "new-test") {
        test = { id: testId, name: testName, category };
        catalog.tests.push(test);
      } else if (updateProject) {
        test.name = testName;
        test.category = category;
      }
      if (!edit.projectOnly) {
        const name = value("catalogMetricName"),
          ability = value("catalogAbility"),
          selectionDirection = value("catalogSelectionDirection") || "higher";
        const existing = catalog.definitions.find(
          (d) => d.id === edit.definitionId,
        );
        let unit = value("catalogUnit");
        if (!name || (!unit && !(existing && !T.isManualMetric(existing))))
          throw Error("请填写指标名称和单位");
        const normalizedUnit = unit
          .replace(/\s+/g, "")
          .replace(/／/g, "/")
          .toLowerCase();
        if (
          [
            "km/h",
            "kmh",
            "kmph",
            "kph",
            "千米/时",
            "公里/小时",
            "公里/时",
          ].includes(normalizedUnit)
        )
          throw Error("速度请使用 m/s，并填写对应数值和评价区间");
        if (normalizedUnit === "m/s") unit = "m/s";
        if (!["higher", "lower"].includes(selectionDirection))
          throw Error("请选择代表试次选择方式");
        if (existing && !T.isManualMetric(existing) && unit !== existing.unit)
          throw Error("内置指标单位须与原测试测量表一致");
        const entryScope = value("catalogEntryScope") || "record";
        if (entryScope === "attempt" && !(edit.mode === "new-test" || T.supportsAttemptMetrics(testId) || existing?.legacyManual))
          throw Error("此项目不支持附加试次指标，请选择本次测试汇总");
        const definition = {
          ...(existing || {}),
          id: existing?.id || "metric_" + uid(),
          testId,
          name,
          unit,
          ability,
          category,
          direction: value("catalogPerformanceDirection")==="unconfirmed" ? existing?.direction || selectionDirection : value("catalogPerformanceDirection"),
          directionStatus: value("catalogPerformanceDirection")==="unconfirmed" ? "unconfirmed" : "confirmed",
          resultMeaning: value("catalogResultMeaning") || "numeric",
          ratioEligible: existing && !T.isManualMetric(existing) ? existing.ratioEligible : $("catalogRatioEligible")?.checked === true,
          entryScope,
          ...(!(existing && !T.isManualMetric(existing)) ? { cvEligible: $("catalogCVEligible")?.checked === true } : {}),
          target: null, ranges: [], referenceEnabled: false,
          protocol:
            existing && protocol === edit.initialProtocol
              ? existing.protocol || ""
              : protocol,
        };
        window.RingsideCalculations?.readEditor(definition);
        const index = catalog.definitions.findIndex(
          (d) => d.id === definition.id,
        );
        if (index < 0) catalog.definitions.push(definition);
        else catalog.definitions[index] = definition;
      }
      if (updateProject) test.primaryAbility = value("catalogPrimaryAbility");
      if (updateProject && !T.isNative(catalog, testId)) test.primaryMetricId = value("catalogPrimaryMetric") || catalog.definitions.find((d) => d.testId === testId && T.isAttemptMetric(d))?.id || "";
      if (updateProject && !T.isNative(catalog,testId) && $("catalogSelectionDirection")) {
        const direction=value("catalogSelectionDirection");
        if(!["higher","lower"].includes(direction))throw Error("请选择代表试次选择方式");
        test.selectionDirection=direction;
      }
      if (edit.mode === "new-test" || edit.projectOnly) {
        const description = T.normalizeProjectDescription(value("catalogDescription"));
        if (description !== edit.initialForm.catalogDescription) test.description = description;
        if (updateProject) {
          catalog.definitions.filter(d => d.testId === testId).forEach(d => d.category = test.category);
          catalog.protocol[testId] = protocol;
        }
      }
      if (edit.genericViewEditor && updateProject) {
        const validation = window.RingsideGenericReportUI.validate();
        if (!validation.ok) throw Error(validation.error);
        const view = window.RingsideGenericReportUI.read(), pending = catalog.definitions.find(d => d.testId === testId)?.id;
        const actualId = id => id === "__pending_metric__" ? pending : id;
        if (view.metricIds) view.metricIds = view.metricIds.map(actualId);
        if (view.xMetricId) view.xMetricId = actualId(view.xMetricId);
        if (view.yMetricId) view.yMetricId = actualId(view.yMetricId);
        catalog.reportViews ||= {};
        catalog.reportViews[testId] = window.RingsideGenericReport.createView(catalog, testId, view);
      } else if (edit.metricOnly && catalog.reportViews?.[testId]) {
        catalog.reportViews[testId] = window.RingsideGenericReport.createView(catalog, testId, catalog.reportViews[testId]);
      }
      const canonical = M.normalizeCatalog(catalog);
      M.validateCatalog(canonical);
      edit.submitting = true;
      edit.disabledControls = [...$("catalogModal").querySelectorAll("button,input,select,textarea")].map(node=>[node,node.disabled]);
      edit.disabledControls.forEach(([node])=>node.disabled=true);
      canonical.tests.forEach(t=>{ const prior=catalog.tests.find(p=>p.id===t.id); if(prior?.disabled)t.disabled=true; });
      canonical.revision = (Number(catalog.revision) || 1) + 1;
      const expectedCatalog=JSON.stringify(previousCatalog);
      await commitLibraryChange(candidate=>{
        if(JSON.stringify(candidate.catalog)!==expectedCatalog)throw Error("项目目录已更改，请重新打开后保存");
        candidate.catalog=canonical;
      });
      committed = true;
      if (catalogEdit !== edit) throw Error("编辑会话已变化，请重新查看项目目录");
      edit.submitting = false; edit.disabledControls.forEach(([node,disabled])=>node.disabled=disabled); close("catalogModal");
      renderSettings();
      const message = $("catalogMessage");
      if (message)
        message.textContent =
          "项目目录已保存，后续测试可选择。评价标准在共用方案中维护。";
      return true;
    } catch (error) {
      // Candidate changes are published only after the storage transaction commits.
      edit.submitting = false;
      edit.disabledControls?.forEach(([node,disabled])=>node.disabled=disabled);
      form.querySelector('[type="submit"]').disabled = false;
      $("catalogError").textContent = error.message;
      $("catalogError").hidden = false;
      return false;
    }
  }

  function catalogScopeConflict(id) {
    const conflict = library.catalog.definitions.find((next) => {
      const old = definition(next.id);
      return (
        next.testId === id &&
        old &&
        T.isManualMetric(old) &&
        T.isAttemptMetric(old) !== T.isAttemptMetric(next)
      );
    });
    if (conflict)
      toast(
        "“" +
          conflict.name +
          "”的录入层级与本次记录不同，请在项目库中新建指标；原数据已保留",
      );
    return !!conflict;
  }
  function applyCatalogProject(id) {
    const project = library.catalog.tests.find((test) => test.id === id);
    if (
      !project ||
      library.catalog.conflicts.some(
        (conflict) => conflict.testId === id && !conflict.resolved,
      )
    )
      return false;
    if (catalogScopeConflict(id)) return false;
    const changedUnits = library.catalog.definitions
      .filter((d) => d.testId === id)
      .flatMap((next) => {
        const old = definition(next.id);
        return old && old.unit !== next.unit
          ? [
              {
                id: next.id,
                name: next.name,
                from: old.unit,
                to: next.unit,
                factor: M.unitFactor(old.unit, next.unit),
              },
            ]
          : [];
      });
    if (changedUnits.some((change) => hasMetricDraft(change.id))) {
      toast("请先处理单位变化指标中尚未保存的修改，再更新本次定义");
      return false;
    }
    const message =
      "将“" +
      T.displayName(project, library.catalog) +
      "”更新为项目库版本，仅影响本次记录。" +
      (changedUnits.length
        ? "\n单位变化：\n" +
          changedUnits
            .map(
              (change) =>
                change.name +
                "：" +
                change.from +
                " → " +
                change.to +
                "（" +
                (change.factor === null
                  ? "清空原测量值后重录"
                  : "换算原测量值") +
                "）",
            )
            .join("\n")
        : "\n已录入数据保留。") +
      "\n确认更新本次定义？";
    if (!confirm(message)) return false;
    M.validateCatalog(library.catalog);
    let converted = copy(state);
    try {
      for (const change of changedUnits)
        converted = M.changeMetricUnit(
          converted,
          change.id,
          change.to,
          change.factor === null ? "clear" : "convert",
        );
    } catch (error) {
      toast(error.message);
      return false;
    }
    state.customValues = converted.customValues;
    state.data = converted.data;
    if (!installCatalogProject(id, true)) return false;
    const custom = state.customTests.find((test) => test.id === id);
    if (custom) Object.assign(custom, copy(project));
    state.catalogAppliedTests = [
      ...new Set([...(state.catalogAppliedTests || []), id]),
    ];
    changed();
    persist();
    renderReport();
    renderSettings();
    const feedback = $("catalogMessage");
    if (feedback)
      feedback.textContent =
        "已更新“" +
        T.displayName(project, library.catalog) +
        "”的本次定义。" +
        (changedUnits.some((change) => change.factor === null)
          ? "无法换算的测量值已清空，请重新录入。"
          : changedUnits.length
            ? "测量值已按新单位换算。"
            : "已录入数值保留。");
    return true;
  }

  async function resolveCatalogConflict(index, variantIndex) {
    const previousCatalog = JSON.stringify(library.catalog), catalog = copy(library.catalog),
      conflict = catalog.conflicts[index];
    if (!conflict || conflict.resolved || !conflict.variants[variantIndex])
      return false;
    const variant = conflict.variants[variantIndex];
    if (
      !confirm(
        "采用“" +
          T.displayName(variant.test) +
          "”的版本 " +
          (variantIndex + 1) +
          "（" +
          (variant.source || "来源未注明") +
          "）作为共用目录定义？已有测试记录保留原定义。",
      )
    )
      return false;
    const testIndex = catalog.tests.findIndex(
      (test) => test.id === conflict.testId,
    );
    if (testIndex < 0) return false;
    catalog.tests[testIndex] = copy(variant.test);
    catalog.definitions = catalog.definitions
      .filter((d) => d.testId !== conflict.testId)
      .concat(copy(variant.definitions));
    catalog.protocol[conflict.testId] = variant.protocol;
    catalog.protocolIdentities||={};
    if(variant.protocolIdentity)catalog.protocolIdentities[conflict.testId]=copy(variant.protocolIdentity);
    else delete catalog.protocolIdentities[conflict.testId];
    conflict.resolved = true;
    conflict.selectedVariant = variantIndex;
    try {
      const priorView = catalog.reportViews?.[conflict.testId];
      let graphAdjusted = false;
      if (priorView) {
        if (T.describe(catalog).find(test => test.id === conflict.testId)?.renderer !== "scalar") {
          delete catalog.reportViews[conflict.testId]; graphAdjusted = true;
        } else {
          const metricIds = priorView.metricIds.filter(id => catalog.definitions.some(d => d.id === id && d.testId === conflict.testId && (!["trials","scatter"].includes(priorView.kind) || T.isAttemptMetric(d))));
          const valid = priorView.kind === "none" || (priorView.kind === "scatter" ? metricIds.length === 2 : priorView.kind === "radar" ? metricIds.length >= 3 && metricIds.length <= 8 : metricIds.length > 0);
          graphAdjusted = !valid || metricIds.length !== priorView.metricIds.length;
          catalog.reportViews[conflict.testId] = window.RingsideGenericReport.createView(catalog, conflict.testId, valid ? {...priorView,metricIds} : {kind:"none"});
        }
      }
      M.validateCatalog(catalog);
      catalog.revision = (Number(catalog.revision) || 1) + 1;
      await commitLibraryChange(candidate=>{
        if(JSON.stringify(candidate.catalog)!==previousCatalog)throw Error("目录已变化，请重新打开后确认版本");
        candidate.catalog=catalog;
      });
      renderSettings();
      const feedback = $("catalogMessage");
      if (feedback)
        feedback.textContent =
          "已确认“" +
          T.displayName(variant.test) +
          "”的共用目录版本；已有测试记录保持原定义。" + (graphAdjusted ? "报告图表已按采用版本调整，请核对项目图表设置。" : "");
      return true;
    } catch (error) {
      const feedback = $("catalogMessage");
      if (feedback) feedback.textContent = "版本未采用：" + error.message;
      return false;
    }
  }

  function facts() {
    if(reports.active())return reports.facts();
    // Suppress inactive custom targets in AI-derived scores/findings as well as
    // metric rows, without changing the saved record or local report formulas.
    flushReportEdits();
    return individualFacts(effectiveRecord());
  }
  function individualFacts(record) {
    const analysisRecord = copy(record);
    analysisRecord.definitions.forEach((d) => { if (!d.referenceEnabled) { d.target = ""; d.ranges = []; } });
    const report = window.RingsideReport.build(analysisRecord),
      s = report.stats;
    return {
      assessment: MBAssessment.analyze(analysisRecord, s),
      athlete: {
        age: record.athlete.age,
        sex: record.athlete.sex,
        sport: record.athlete.sport,
        dominantHand: record.athlete.dominantHand,
        mass_kg: record.athlete.mass,
        level: record.athlete.sportLevel,
        cycle: record.athlete.cycle,
        injury: record.athlete.injury,
        injuryHistory: record.athlete.injuryHistory || "",
        notes: record.athlete.notes,
      },
      trainingContext: copy(record.trainingContext),
      competition: M.competitionContext(record),
      evaluationPolicy: "仅 referenceEnabled 为 true 的目标和区间可用于达标判断；未启用评价的测量仍可用于描述、指标间比较和训练安排。时间点力的百分比评价须使用evaluationValue与evaluationUnit，不得将N数值直接与%PF目标比较。",
      fms: s.raw.fms?.items || [],
      jumps: { cmj: s.raw.cmj, sj: s.raw.sj, dj:s.raw.dj, hop:s.raw.hop, cmrj:s.raw.cmrj },
      aggregation: record.mode,
      aggregationExplanation: "results、forceTime 和 isometric 是当前代表成绩；repetitions 是逐指标的原始试次统计，不能把其均值、有效次数或推算来源误当成最佳试次本身。正式重复统计在有效次数至少3次时展示，不足3次仅描述实际试次和有效次数。",
      repetitions: s.repetitions.map(({ testId, key, label, primaryMetricId, selectedIds, statistics }) => ({ testId, key, label, primaryMetricId, selectedIds, statistics })),
      results: [...report.projects
        .flatMap((test) => test.metrics).filter(d=>!s.imtpTimeResults.some(t=>t.id===d.id)), ...s.imtpTimeResults]
        .map((d) => ({
          id: d.id,
          testId: d.testId,
          name: d.name,
          value: d.value,
          unit: d.unit,
          ...(d.evaluationUnit ? {evaluationValue:d.evaluationValue,evaluationUnit:d.evaluationUnit,forcePercent:d.forcePercent,source:d.source} : {}),
          ability: T.abilityLabel(analysisRecord, d.ability),
          referenceEnabled: !!d.referenceEnabled,
          grade: d.referenceEnabled ? d.evaluation : null,
          target: d.referenceEnabled && positive(d.target) ? d.target : null,
          ranges: d.referenceEnabled ? copy(d.ranges || []) : [],
        })),
      capabilities: s.axes.map((a) => ({
        ability: a.label,
        score: a.value,
        scoreUnit: "分",
        scoreRange: [0, 100],
        status: a.status,
        method: a.method,
        members: copy(a.members || []),
        memberScores: copy(a.scores || []),
      })),
      evaluationResults: copy(s.evaluationResults || []),
      capabilityAnalysis: copy(s.capabilityCards || []),
      selectedCapabilityDirections: copy(M.capabilityDirections(analysisRecord, s).filter(direction => direction.hasData)),
      jumpFVP: copy(Object.fromEntries(Object.entries(s.fvp || {}).filter(([, profile]) => profile.enabled))),
      sprintFVP: s.sprintFvp?.enabled ? {
        valid:s.sprintFvp.valid, reason:s.sprintFvp.reason, methodVersion:s.sprintFvp.config?.methodVersion,
        config:copy(s.sprintFvp.config), targetDistanceM:s.sprintFvp.targetDistanceM,
        selectionBasis:s.sprintFvp.selectionBasis, selectedTrialId:s.sprintFvp.selectedTrialId,
        model:s.sprintFvp.model ? Object.fromEntries(["F0","F0Absolute","V0","Pmax","PmaxAbsolute","RFmax","DRF","slope","r2","units"].map(key => [key,copy(s.sprintFvp.model[key] ?? null)])) : null,
        optimum:copy(s.sprintFvp.optimum), optimumReason:s.sprintFvp.optimumReason,
        imbalance:copy(s.sprintFvp.imbalance), judgments:copy(s.sprintFvp.judgments || null),
      } : null,
      sprintFVPElasticity: copy(s.sprintElasticity || null),
      cpet: copy(s.raw.cpet || null),
      qualityIssues: s.qualityIssues || [],
      migrationReview: {
        protocol: record.unitMigration || null,
        narrative: record.narrative.migrationReview || null,
      },
      findings: s.findings.map(item => ({...item, ability:T.abilityLabel(analysisRecord,item.ability)})),
      advantages: {...s.advantages,items:s.advantages.items.map(item => ({...item, ability:T.abilityLabel(analysisRecord,item.ability)}))},
      derived: { EUR: s.raw.eur, DSI: s.raw.dsi, ASR_mps: s.raw.asr, SRR:s.raw.srr, analysis:s.derived },
      forceTime: s.raw.forceTime,
      isometric: s.isoAnalyses.filter((x) =>
        x.sides.some((y) => y.value !== null || y.pain),
      ).map((x) => ({ ...x, referenceEnabled: positive(x.target) })),
      jointBalance: s.balanceResults.filter((x) => x.valid),
      lvp: s.lvpSeries
        .filter((x) => x.points.length)
        .map((x) => ({
          action: x.label,
          metric: x.metric,
          equation: { a: x.fit.a, b: x.fit.b },
          r2: x.fit.r2,
          mvt: x.mvt,
          estimatedLoad: x.est?.valid ? x.est.load : null,
          zones: x.zoneLoads,
        })),
      protocols: record.protocol,
      rawRecordsNote: "原始记录供口径、备注与试次背景核对；含未完成或无效字段，判断以有效 results、汇总值及 qualityIssues 为准。",
      rawRecords: Object.fromEntries(Object.entries(analysisRecord.data)
        .filter(([id]) => record.enabled[id]).map(([id, value]) => [id, copy(id==="iso"?M.selectedIsoRows(analysisRecord):value)])),
      customMeasurements: report.projects.flatMap((test) => test.metrics)
        .filter((d) => window.RingsideTests.isManualMetric(d))
        .map((d) => ({ id: d.id, name: d.name, value: d.value, unit: d.unit,
          notes: record.customValues[d.id]?.notes || "" })),
    };
  }
  function preview(text, origin, binding, open = true) {
    pendingAI = { text, html: M.textToHTML(text), origin, ...binding };
    if (open) showAIDraft();
  }
  function showAIDraft() {
    if (!pendingAI || !currentMatches(pendingAI)) return false;
    if (!capabilityDirectionsMatch(pendingAI)) {
      pendingAI = null;
      setAIStatus("error", "能力分析依据已更新", "请按当前选中的指标重新生成建议。");
      return false;
    }
    $("previewTitle").textContent = pendingAI.origin + "草稿预览";
    $("aiPreview").innerHTML = M.sanitizeHTML(pendingAI.html);
    $("aiPreview").contentEditable = "true";
    $("aiPreview").setAttribute("role", "textbox");
    $("aiPreview").setAttribute("aria-label", "草稿正文");
    $("applyDraftButton").hidden = false;
    $("aiPreviewNote").textContent = narrativeOwner().narrative.text
      ? "可直接编辑草稿。应用后替换当前正文；上一版将在当前记录中保留。"
      : "可直接编辑草稿，确认后应用。";
    modal("previewModal");
    MBAdvice.preview(reports.active() ? null : effectiveRecord());
  }
  function localDraft() {
    if (job) return;
    if(team.active()){
      preview(window.RingsideTeam.localText(team.model(),team.document().views),"本地",{...snapshot(),capabilityDirectionsBasis:capabilityDirectionsBasis()});return;
    }
    if(horizontal.active()){
      preview(window.RingsideHorizontal.localText(horizontal.model(),horizontal.document().views),"本地",{...snapshot(),capabilityDirectionsBasis:capabilityDirectionsBasis()});
      setAIStatus("ready","离线摘要已生成，等待应用","");return;
    }
    if(longitudinal.active()){
      preview(longitudinal.model().periods.map(p=>"## "+p.date+"\n"+M.localText(p.record)).join("\n\n"),"本地",{...snapshot(),capabilityDirectionsBasis:capabilityDirectionsBasis()});
      setAIStatus("ready","离线摘要已生成，等待应用","");return;
    }
    if (!M.stats(effectiveRecord()).validTests.size) return toast("先录入至少一项数据", "ai");
    preview(M.localText(effectiveRecord()), "本地", snapshot());
    setAIStatus("ready", "离线摘要已生成，等待应用", "已在预览中打开，可编辑后应用到正文。这份摘要由本地规则生成。");
  }
  function applyAI() {
    const p = pendingAI;
    const owner = narrativeOwner();
    if (!p || !currentMatches(p)) return toast("草稿所属测试已切换", "ai");
    if (p.basis !== recordBasis())
      return toast("测试数据已更新，请重新生成", "ai");
    if (!capabilityDirectionsMatch(p))
      return toast("能力分析依据已更新，请重新生成", "ai");
    if (
      p.revision !== owner.narrative.revision &&
      !confirm("生成后正文已有人工修改。应用草稿将替换当前文字，是否继续？")
    )
      return;
    owner.previousNarrative = copy(owner.narrative);
    owner.narrative = {
      html: M.sanitizeHTML(p.html),
      text: p.text,
      updated: now(),
      basis: p.basis,
      ...(p.capabilityDirectionsBasis !== undefined ? { capabilityDirectionsBasis: p.capabilityDirectionsBasis } : {}),
      origin: p.origin,
      revision: (owner.narrative.revision || 0) + 1,
    };
    if(reports.active())reports.setNarrative(owner.narrative);
    pendingAI = null;
    $("previewModal").classList.remove("show");
    document.body.style.overflow = "";
    $("workspace").inert = false;
    $("sidebar").inert =
      usesDrawer() || ui.sidebarCollapsed;
    persist();
    renderNarrativeStatus();
    setAIStatus("applied", p.origin.startsWith("AI") ? "AI 新建议已应用" : "离线摘要已应用", "正文已更新，上一版保留在当前记录中。");
    focusContentTitle();
  }
  function safeAIError(error) {
    let text = typeof error === "string" ? error : error?.message || "分析失败，请重试";
    if (/failed to fetch|networkerror|load failed/i.test(text))
      text = window.MotionBenchLocal
        ? "未能连接本机服务，请重新运行启动入口，再重试。"
        : "浏览器未能访问 AI 服务，可能是网络或服务的跨域限制。中转服务请通过“启动 MotionBench”入口打开；也可检查网络或换用支持浏览器直连的服务。";
    if (key.trim()) text = text.split(key.trim()).join("[密钥已隐藏]");
    return text.replace(/sk-[A-Za-z0-9_-]+/g, "[密钥已隐藏]").replace(/<[^>]*>/g, "").slice(0, 500);
  }
  function setAIStatus(kind, title = "", detail = "") {
    clearInterval(aiTicker);
    aiStatus = { kind, title, detail, started: Date.now() };
    renderAIStatus();
    if (kind === "running") aiTicker = setInterval(renderAIStatus, 1000);
  }
  function isNarrativeView() {
    return ui.mode === "report" || ui.mode === "entry" && entryTab === "narrative";
  }
  function isAIView() {
    return isNarrativeView() || (ui.mode === "settings" && settingsTab === "ai");
  }
  function renderAIStatus() {
    const panel = $("aiProgress");
    if (!panel) return;
    if (job && !isNarrativeView()) job.autoPreview = false;
    panel.hidden = aiStatus.kind === "idle" || !isAIView() || ui.mode === "report";
    if (panel.hidden && $("toast").dataset.scope === "ai") $("toast").style.display = "none";
    panel.dataset.state = aiStatus.kind;
    panel.setAttribute("aria-live", aiStatus.kind === "error" ? "assertive" : "polite");
    $("aiProgressTitle").textContent = aiStatus.title || "";
    const seconds = Math.floor((Date.now() - aiStatus.started) / 1000);
    $("aiProgressDetail").textContent = (aiStatus.detail || "") + (job ? " · 已等待 " + seconds + " 秒" : "");
    $("aiCancelButton").hidden = !job;
    $("aiRetryButton").hidden = !["error", "cancelled"].includes(aiStatus.kind);
    $("aiSettingsButton").hidden = aiStatus.kind !== "error";
    $("aiReviewButton").hidden = aiStatus.kind !== "ready" || !pendingAI;
    document.querySelectorAll("[data-ai-generate]").forEach(button => {
      button.disabled = !!job;
      button.textContent = job ? "AI 正在生成…" : "生成 AI 综合建议";
    });
    document.querySelectorAll("[data-local-draft]").forEach(button => { button.disabled = !!job; });
    const local=$("reportAIStatus"),button=$("reportAIButton");
    if(button){button.disabled=!!job;button.classList.toggle("is-running",!!job);button.setAttribute("aria-label",job?"AI正在分析":"生成AI分析");}
    if(local){
      local.hidden=ui.mode!=="report"||aiStatus.kind==="idle";
      local.innerHTML=`<div role="status"><strong>${E(aiStatus.title||"")}</strong><p>${E(aiStatus.detail||"")}${job?" · 已等待 "+seconds+" 秒":""}</p></div><div class="row">${job?'<button class="btn small" onclick="App.cancelAI()">取消</button>':""}${["error","cancelled"].includes(aiStatus.kind)?'<button class="btn small" onclick="App.ai()">重试</button>':""}${aiStatus.kind==="ready"&&pendingAI?'<button class="btn small" onclick="App.reviewAIDraft()">查看草稿</button>':""}</div>`;
    }
  }
  function cancelAI() {
    if (!job) return;
    const task = job;
    job = null;
    task.controller.abort();
    setAIStatus("cancelled", "已停止等待 AI 结果", "原正文保持完整。服务端可能仍在处理已发送的请求，可以稍后重新生成。");
    renderNarrativeStatus();
  }
  function reviewAIDraft() {
    if (!isAIView() || !pendingAI || !currentMatches(pendingAI)) return;
    if (pendingAI.basis !== recordBasis()) {
      pendingAI = null;
      return setAIStatus("error", "测试数据已更新", "请基于最新数据重新生成建议。");
    }
    if (!capabilityDirectionsMatch(pendingAI)) {
      pendingAI = null;
      return setAIStatus("error", "能力分析依据已更新", "请按当前选中的指标重新生成建议。");
    }
    showAIDraft();
  }
  function baseURL() {
    const raw = apiURL
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/(?:chat\/completions|models)$/, "");
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) throw Error("请填写不含密钥、参数或账号信息的 HTTPS API 基础地址");
    return raw.endsWith("/v1") ? raw : raw + "/v1";
  }
  function markAISettingsDirty() {
    aiEditSequence++;
    if (!window.MotionBenchLocal) return;
    aiDirty = true;
    if ($("aiConfigStatus")) $("aiConfigStatus").textContent="有未保存的设置，请保存后再连接服务。";
  }
  function acceptAIConfig(config) {
    const prior=aiConfig?.revision;
    aiConfig=config;
    if (prior && prior!==config.revision) cancelJob();
    if (!aiDirty) { apiURL=config.base||"https://api.apikey.fan";model=config.model||"";key=""; }
  }
  async function loadAISettings(force=false) {
    if (!window.MotionBenchLocal) return null;
    if (aiConfigLoad) return aiConfigLoad;
    if (aiConfig && !force) return aiConfig;
    aiConfigLoad=(async()=>{
      try {
        acceptAIConfig(await window.RingsideAISettings.status());
        if (ui.mode==="settings"&&settingsTab==="ai") {
          if (!aiDirty) renderSettings();
          else if ($("saveAISettingsButton")) $("saveAISettingsButton").disabled=aiBusy;
        }
        return aiConfig;
      } catch(error) {
        if ($("aiConfigStatus")) $("aiConfigStatus").textContent=safeAIError(error);
        return null;
      } finally { aiConfigLoad=null; }
    })();
    return aiConfigLoad;
  }
  async function saveAISettings() {
    if (!window.MotionBenchLocal || aiBusy) return false;
    try {
      await loadAISettings();
      if (!aiConfig) throw Error("未能读取本机设置，请重新打开本机启动入口。");
      const base=baseURL(), suppliedKey=key.trim(), selectedModel=model.trim();
      aiBusy=true;cancelJob();renderSettings();
      const config=await window.RingsideAISettings.save({base,model:selectedModel,key:suppliedKey,expectedRevision:aiConfig.revision});
      aiDirty=false;acceptAIConfig(config);key="";
      toast("AI 设置已加密保存在本机", "ai");
      return true;
    } catch(error) {
      if(error.status===409)await loadAISettings(true);
      setAIStatus("error","AI 设置未保存",safeAIError(error));
      return false;
    } finally { aiBusy=false;if(ui.mode==="settings"&&settingsTab==="ai")renderSettings(); }
  }
  async function forgetAIKey() {
    if (!window.MotionBenchLocal || aiBusy) return false;
    try {
      await loadAISettings();
      if (!aiConfig) throw Error("未能读取本机设置，请重试。");
      aiBusy=true;cancelJob();renderSettings();
      const config=await window.RingsideAISettings.forget({expectedRevision:aiConfig.revision});
      aiDirty=false;acceptAIConfig(config);key="";
      toast("已删除本机保存的密钥", "ai");
      return true;
    } catch(error) {
      if(error.status===409)await loadAISettings(true);
      setAIStatus("error","密钥未删除",safeAIError(error));return false;
    } finally { aiBusy=false;if(ui.mode==="settings"&&settingsTab==="ai")renderSettings(); }
  }
  async function configuredAI(requireModel=false) {
    if (window.MotionBenchLocal) {
      await loadAISettings();
      if(aiBusy||aiDirty)throw Error("AI 设置有未保存的修改，请先保存设置。");
      if(!aiConfig?.hasKey)throw Error("请先保存 API 地址与密钥。");
      if(requireModel&&!aiConfig.model)throw Error("请选择模型并保存设置。");
      return {configRevision:aiConfig.revision,model:aiConfig.model};
    }
    if(!key.trim()||(requireModel&&!model.trim()))throw Error("请填写密钥并读取或填写模型名称，然后重新生成。");
    return {base:baseURL(),key:key.trim(),model:model.trim()};
  }
  async function request(path, payload, controller = new AbortController(), timeoutMs = 60000, connection) {
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const bridge=window.MotionBenchLocal, config=connection||await configuredAI(path!=="/models"),
        base=bridge?"":config.base, requestKey=bridge?"":config.key;
      const response = typeof window.MotionBenchNative?.requestAI === "function"
        ? await window.RingsideAISettings.nativeRequest("/api/relay", JSON.stringify({ path, payload, configRevision:config.configRevision }), controller.signal)
        : await fetch(bridge ? "/api/relay" : base + path, {
        method: bridge || payload ? "POST" : "GET",
        headers: bridge ? { "Content-Type": "application/json", "X-MotionBench-Token": bridge.token } : {
          Authorization: "Bearer " + requestKey,
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        body: bridge ? JSON.stringify({ path, payload, configRevision:config.configRevision }) : payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });
      const body = await response.text();
      let json;
      try { json = JSON.parse(body); } catch {}
      if (!response.ok || json?.error) {
        const rawDetail=String(json?.error?.message || (typeof json?.error === "string" ? json.error : json?.message || "")),detail=requestKey?rawDetail.split(requestKey).join("[密钥已隐藏]"):rawDetail;
        if(bridge&&response.status===409) {
          await loadAISettings(true);
          setAIStatus("error","AI 配置已变更","本机 AI 配置已变更，请核对设置后重试。");
        }
        const hint = { 401: "密钥无效或已失效", 403: "服务拒绝访问，请核对密钥权限和模型权限", 404: "接口或模型不存在，请核对地址和模型名称", 409:"本机AI配置已变更，请核对设置后重试", 429: "额度不足或请求过于频繁，请稍后重试", 502: "上游服务暂时不可用", 504: "上游服务响应超时" }[response.status] || "AI 服务未能完成请求";
        throw Error(hint + "（HTTP " + response.status + "）" + (detail ? "：" + safeAIError(detail) : ""));
      }
      if (!json) throw Error("服务返回的不是有效 JSON，请核对 API 地址是否指向聊天接口");
      return json;
    } catch (error) {
      if (timedOut) throw Error("等待 AI 服务超过 " + (timeoutMs / 1000) + " 秒，已停止等待。可稍后重试或更换模型。");
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  async function models() {
    const button=$("modelButton"), list=$("modelList"), message=$("apiMessage"), input=$("apiModel"), sequence=aiEditSequence;
    if(!button||!list||!message||!input)return;
    const active=()=>button.isConnected&&list===$("modelList")&&sequence===aiEditSequence;
    let connection;
    try {connection=await configuredAI();}catch(error){if($("apiMessage"))$("apiMessage").textContent=safeAIError(error);return;}
    if(!active())return;
    $("modelButton").disabled = true;
    $("modelButton").textContent = "正在读取模型…";
    $("apiMessage").textContent = "正在连接服务，请稍候…";
    try {
      const json = await request("/models",undefined,undefined,60000,connection),
        ids = (json.data || [])
          .map((x) => x.id)
          .filter((x) => typeof x === "string");
      if(!active()||(connection.configRevision&&connection.configRevision!==aiConfig?.revision))return;
      $("modelList").innerHTML = ids
        .map((x) => `<option value="${E(x)}"></option>`)
        .join("");
      $("apiMessage").textContent = ids.length
        ? "已读取 " + ids.length + " 个模型"
        : "连接成功，请填写模型名称";
      if (!ids.includes(model) && ids.length) {
        model = ids.find(id => !/image|embed|tts|whisper|rerank/i.test(id)) || ids[0];
        markAISettingsDirty();
        $("apiModel").value = model;
        $("apiMessage").textContent += "，已选用 " + model + "。模型列表读取成功不代表每个模型都有调用权限。";
      }
    } catch (e) {
      if (active()) message.textContent = safeAIError(e);
    } finally {
      if (button.isConnected) { button.disabled = false; button.textContent = "读取可用模型"; }
    }
  }
  function aiMessages(kind, data) {
      return [
        { role: "system", content: window.RingsideInterventions.systemPrompt + (kind === 'team' ? "\n引用已编号的队员时，请原样保留【队员01】这样的编号，不编造姓名。当前任务为团队报告，先根据analysisMode区分单次、纵向、横向。单次描述逐人成绩、分布和实际关注人数。纵向将各日期有效均值与同人配对变化分开，变化仅使用提供的配对结果和人数，缺测不算恢复。横向依据所选重点和基准比较群体代表结果；参考群体关注人数未知，不从群体等级推算。保留每项有效人数和取样方式，不把缺测当零，不编造统计检验，不把统计代表值写成一次真实个人测量。" : kind === 'horizontal' ? "\n当前任务为横向比较或群体统计报告。以 presentation.focus 为解读重点，以 presentation.activeReferenceId 指定的当前群体及 presentation.baseline 为比较依据，采用提供的统一差值；无基准时不生成相对优势或不足。使用各指标实际人数、最近可比测试／期间最佳成绩／期间均值的取样口径及来源。群体评价依据先汇总后评价的结果；数据库参照不等于常模或评价标准。不同人的差异不写成时间上的改善或下降。根据实际数值与已有评价提出具体建议，不编造统计检验或把群体参数拼成真实个人。" : kind === 'longitudinal' ? "\n当前任务为同一运动员的纵向比较。逐期对照所给统一计算结果，使用程序提供的变化值。缺测不能作为零；不得自行计算或编造显著性、p值、MDC、标准化效果量、改善方向。分清测量变化、评价条件变化和训练推断。" : "") },
        { role: "user", content: (kind === 'team'?"生成团队解读：先讲全队的训练重点和依据。涉及训练分组时，按提供的分组说明共同练习、个人差异和例外，区分专项及位置需求，不用位置均值充当标准。使用实际有效人数，不重复描述图形外观。\n":"生成数据解读与训练建议：先核对 assessment 的综合判断和证据，再结合已选指标、最大力量和实际跳跃表现确定优先级。单项方向提示有冲突时解释取舍。EUR 与 CMJ–SJ 增益直接采用输入中的同一训练方向规则：EUR＞1.1 强调向心能力，EUR≤1.1 强调利用 SSC 的能力。用具体实测、发展方向、训练动作与安排、进阶或减量条件组织正文。跳跃 FVP 弹性绑定选定 SJ/CMJ 协议；冲刺 FVP 弹性绑定目标距离和适用条件。ER 比较两端等比例变化的模型响应，EN 表示响应大小。将实测和情景结果分别准确称为实测值与模型预测值；协议与假设用于核对依据，避免在正文重复泛泛的边界说明。\n") + JSON.stringify(data) },
      ];
  }
  async function ai() {
    if(reports.isLoading())return;
    if (job) return toast("当前分析正在生成", "ai");
    const hasData = team.active() ? window.RingsideTeam.hasData(team.model()) : horizontal.active() ? [...horizontal.model().projects,...horizontal.model().references.flatMap(ref=>ref.projects||[])].some(project=>project.metrics.some(row=>row.cells.some(cell=>N(cell?.value)!==null)||N(row.benchmark?.mean)!==null)) : longitudinal.active() ? longitudinal.model().periods.some(period=>period.stats.validTests.size) : M.stats(effectiveRecord()).validTests.size;
    if (!hasData) return setAIStatus("error", "还没有可供分析的数据", "请先录入至少一项有效测试结果。");
    const requestedBinding = reports.binding();
    let connection;
    try {connection=await configuredAI(true);}catch(error){
      openSettings("ai");
      return setAIStatus("error", "AI 服务尚未配置完整", safeAIError(error));
    }
    if(!reports.matchesBinding(requestedBinding))return;
    saveEditor();
    const binding = { ...snapshot(), capabilityDirectionsBasis: capabilityDirectionsBasis() },
      task = {
        ...binding,
        token: ++jobSequence,
        autoPreview: isNarrativeView(),
        controller: new AbortController(),
      };
    job = task;
    pendingAI = null;
    setAIStatus("running", "AI 正在综合分析并撰写训练建议", "使用 " + model + "。可继续查看本次测试，完成后草稿会保留在这里。最多等待 300 秒。");
    renderNarrativeStatus();
    try {
      const kind = team.active() ? "team" : horizontal.active() ? "horizontal" : longitudinal.active() ? "longitudinal" : "personal";
      const privacy = window.MBTeamPrivacy.prepare(facts());
      const messages = aiMessages(kind, privacy.data);
      const selectedModel = connection.model;
      let validated, pages;
      for (let attempt = 0; attempt < 2; attempt++) {
        const json = await request("/chat/completions", { model: selectedModel, messages, stream: false }, task.controller, 300000, connection);
        if (job !== task || !currentMatches(task)) return;
        if (binding.basis !== recordBasis()) throw Error("生成期间测试数据已更新，请根据最新数据重新生成。");
        if (!capabilityDirectionsMatch(binding)) throw Error("生成期间能力分析依据已更新，请根据当前依据重新生成。");
        const result = json.choices?.[0]?.message?.content,
          text =
          typeof result === "string"
            ? result
            : Array.isArray(result)
              ? result.map((x) => x.text || "").join("\n")
              : "";
        if (!text.trim()) throw Error("服务未返回正文");
        if (json.choices?.[0]?.finish_reason === "length") throw Error("服务返回的正文被长度限制截断，请更换支持较长输出的模型后重试。");
        validated = window.RingsideInterventions.validateAI(text);
        await document.fonts.ready;
        if (job !== task || !currentMatches(task)) return;
        if (!capabilityDirectionsMatch(binding)) throw Error("生成期间能力分析依据已更新，请根据当前依据重新生成。");
        pages = window.RingsidePDF.measureNarrative(M.textToHTML(privacy.restore(validated)));
        if (pages <= 2) break;
        if (attempt === 0) {
          setAIStatus("running", "AI 正在精简训练重点", "初稿偏长，正在保留执行细节并压缩到两页 A4 内。最多再等待 300 秒。");
          messages.push({ role: "assistant", content: validated }, { role: "user", content: "当前正文实际排版为" + pages + "页。请重写为700–1000个汉字，最多两页A4。只保留最关键的综合判断、2个训练重点及具体剂量、必要的调整条件。不安排复测。不降低字号、不截断内容、不加泛泛免责声明。直接返回精简后的正文。" });
        }
      }
      if (pages > 2) throw Error("模型精简后仍超过两页，请重新生成或更换模型。");
      if (binding.basis !== recordBasis()) throw Error("生成期间测试数据已更新，请根据最新数据重新生成。");
      if (!capabilityDirectionsMatch(binding)) throw Error("生成期间能力分析依据已更新，请根据当前依据重新生成。");
      preview(privacy.restore(validated), "AI", binding, task.autoPreview && isNarrativeView()
        && !document.querySelector(".modal-backdrop.show"));
      setAIStatus("ready", "AI 新建议已生成，等待应用", "当前正文约 " + pages + " 页 A4。核对或编辑后点击“应用草稿”，下方正文才会更新。");
    } catch (e) {
      if (job === task && currentMatches(task)) {
        const message = e.name === "AbortError" ? "请求已取消，可以重新生成。" : safeAIError(e);
        setAIStatus("error", "AI 建议生成失败", message);
      }
    } finally {
      if (job === task) {
        job = null;
        renderNarrativeStatus();
      }
    }
  }
  async function copyAIFacts() {
    const text = JSON.stringify(window.MBTeamPrivacy.prepare(facts()).data, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      toast("已复制当前测试资料");
    } catch {
      $("previewTitle").textContent = "当前测试分析资料";
      $("aiPreview").textContent = text;
      $("aiPreview").contentEditable = "false";
      MBAdvice.preview(null);
      $("aiPreviewNote").textContent = "可选中文字复制";
      pendingAI = null;
      $("applyDraftButton").hidden = true;
      modal("previewModal");
    }
  }
  // Only update presentation metadata on the disposable export copy.
  // A frozen comparison document and its original assessments stay intact.
  function exportProjectDescriptions(source, usedIds) {
    const edited = new Set(library.catalog.tests.filter(t => t.description !== undefined).map(t => t.id));
    for (const test of [...(source.tests || source.projectSnapshots || []), ...(source.customTests || [])]) {
      if (!usedIds.has(test.id)) delete test.description;
      else if (edited.has(test.id)) test.description = T.projectDescription(source, test.id, library.catalog);
    }
  }
  function reportPayload() {
    ensureExportable();
    if(reports.active()) {
      const payload = reports.payload();
      const catalog = payload.library.catalog;
      if (catalog) {
        const used = new Set();
        for (const owner of payload.library.athletes) for (const record of owner.records)
          for (const id of Object.keys(record.enabled || {})) if (record.enabled[id]) used.add(id);
        const model = reports.controller().model();
        for (const project of [...(model.projects || []), ...(model.references || []).flatMap(ref => ref.projects || [])])
          for (const id of project.testIds || [project.id]) used.add(id);
        exportProjectDescriptions(catalog, used);
      }
      return payload;
    }
    const profile=library.evaluationProfiles.find(p=>p.id===state.evaluationProfileId);
    const record = window.RingsideEvaluation.materialize(effectiveRecord());
    window.RingsideGenericReport.freezeViews(record, library.catalog);
    exportProjectDescriptions(record, new Set(Object.keys(record.enabled).filter(id => record.enabled[id])));
    return {
      schema: 2,
      kind: "report",
      record: { ...record, evaluationProfileId: state.evaluationProfileId===""?"":undefined, evaluationSnapshot:profile ? {name:profile.name,revision:profile.revision} : {} },
      profile: copy(activeAthlete().profile),
      classifications: copy(library.classifications || {}),
      ...(profile ? {evaluationProfile:window.RingsideEvaluation.serializeProfile(profile)} : state.evaluationProfileId===""?{evaluationProfile:null}:{}),
    };
  }
  async function libraryPayload() {
    ensureExportable(); assertLibraryReportEdits();
    if (!await persist()) throw Error("请先完成保存");
    return repository.exportLibrary();
  }
  function exportHTMLString(payload = reportPayload()) {
    const clone = document.documentElement.cloneNode(true);
    clone.querySelector("#embedded-data").textContent = JSON.stringify(
      payload,
    ).replace(/</g, "\\u003c");
    clone.querySelectorAll('#batchDialog,#adviceEditor,#adviceCardView,#adviceAudit,[data-delivery-stage],#horizontalDialog,#classificationModal,#reportReferenceDialog,#teamReportReferenceDialog,#teamReportDialog').forEach(node=>node.remove());
    for (const id of [
      "entryNav",
      "entryContent",
      "settingsContent",
      "managementContent", "managementFields", "managementError", "managementModalTitle", "catalogTitle", "previewTitle", "toast", "tooltip", "bodyRegionTooltip", "reportEvaluationLabel",
      "settingsTabs",
      "aiPreview",
      "aiPreviewNote",
      "microCards",
      "reportSelection", "teamReportSelection", "horizontalReportControls",
      "bodyChart",
      "radarChart",
      "screenItems",
      "directionMetrics",
      "detailContent", "teamTrainingContent",
      "interpEditor", "trainingEditor",
      "narrativeView", "trainingView",
      "reportNav",
      "recordContext", "setupContext",
      "editorState",
      "interpUpdated",
      "entryIdentity",
      "entryAthleteControls", "creationAthletes", "creationPeopleSummary", "creationAthleteCount", "creationGroupFilter",
      "creationContextPerson", "creationBodyFields", "creationTrainingFields",
      "entryProjectTitle",
      "entryProblemSummary",
      "creationProjects",
      "excelContent", "excelFooter", "excelError", "excelTitle",
      "creationSource",
      "creationError", "creationAthleteSelect", "creationTestPlan", "creationEvaluationProfile", "creationSteps", "entrySteps",
      "catalogFields",
      "catalogError",
      "recoveryFields",
      "recoveryError",
      "unitChangeMessage",
      "migrationReviewNotice",
      "recordChoices", "reportAIStatus", "longitudinalEditChoices",
    ])
      clone.querySelector("#" + id)?.replaceChildren();
    clone.querySelector("#athleteSelect").replaceChildren();
    clone.querySelector("#reportAthleteOptions").replaceChildren();
    clone.querySelector("#reportAthleteOptions").hidden = true;
    clone.querySelector("#reportAthleteSearch").value = "";
    clone.querySelector("#reportAthleteSearch").setAttribute("value", "");
    clone.querySelector("#reportAthleteSearch").setAttribute("aria-expanded", "false");
    clone.querySelector("#recordSelect").replaceChildren();
    clone.querySelector("#recordChoiceMenu").open=false;
    clone.querySelector("#reportAIStatus").hidden=true;
    clone.querySelector("#reportAIButton").disabled=false;
    clone
      .querySelectorAll('#newAthleteModal input:not([type="radio"]):not([type="checkbox"]),#newAthleteModal select')
      .forEach((el) => {
        el.value = "";
        el.removeAttribute("value");
      });
    clone.querySelector("#reportView").hidden = false;
    clone.querySelector("#entryView").hidden = true;
    clone.querySelector("#entryContent").removeAttribute("data-entry-project");
    clone.querySelector("#creationView").hidden = true;
    clone.querySelector("#reportSetupView").hidden = true;
    clone.querySelector("#reportExportMenu").open = false;
    clone.querySelector("#settingsView").hidden = true;
    clone.querySelector("#desktopSettingsButton")?.setAttribute("hidden", "");
    clone.querySelector("#desktopSettingsButton")?.setAttribute("aria-label", "应用设置");
    clone.querySelector("#desktopUpdateBadge")?.setAttribute("hidden", "");
    clone.querySelector("#managementView").hidden = true;
    clone.querySelector("#emptyReport").hidden = true;
    clone.querySelector("#startupStatus").textContent = "正在打开本机资料库…";
    clone.querySelector("#reportAthleteSearch").value = "";
    clone.querySelector("#reportGroupFilter").replaceChildren();
    clone.querySelector("body").classList.remove("management-mode","report-setup-mode","project-mode");
    clone.querySelector("#entryExcelActions").open=false;
    for (const id of ["entryExcelActions","projectToggle","entrySteps","managementNewRecord"]) clone.querySelector("#"+id).hidden=true;
    clone.querySelector("#managementNewRecord").dataset.id="";
    clone.querySelector("#sidebarScrim").hidden = true;
    clone.querySelector("#workspace").removeAttribute("inert");
    clone.querySelector("#sidebar").removeAttribute("inert");
    clone
      .querySelector("body")
      .classList.remove("sidebar-open", "sidebar-collapsed");
    clone
      .querySelectorAll(".modal-backdrop")
      .forEach((el) => el.classList.remove("show"));
    clone.querySelectorAll(".ringside-pdf-stage").forEach((el) => el.remove());
    clone.querySelector("body").style.overflow = "";
    clone.querySelector("#toast").style.display = "none";
    clone.querySelector("#tooltip").style.display = "none";
    clone.querySelector("#bodyRegionTooltip").hidden = true;
    clone.querySelector("#pdfProgress").hidden = true;
    clone.querySelector("#motionbench-local-bootstrap")?.remove();
    clone.querySelector("#aiProgress").hidden = true;
    clone.querySelector("#aiProgressTitle").textContent = "";
    clone.querySelector("#aiProgressDetail").textContent = "";
    clone.querySelectorAll("[data-ai-generate],[data-local-draft]").forEach(button => { button.disabled = false; });
    clone.querySelectorAll("[data-ai-generate]").forEach(button => { button.textContent = "生成 AI 综合建议"; });
    clone.querySelectorAll("[data-pdf-action]").forEach((button) => {
      button.disabled = false;
      (button.querySelector("[data-pdf-label]") || button).textContent = "报告 PDF";
    });
    return "<!doctype html>\n" + clone.outerHTML;
  }
  function download(content, name, type) {
    const url = URL.createObjectURL(new Blob([content], { type })),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function filename(ext) {
    const suffix=reports.active()?reports.document().id||reports.document().key:state?.recordId;
    return "MotionBench_"+currentReportTitle().replace(/[<>:"/\\|?*\s]/g,"_")+"_"+String(suffix||"report").slice(-8)+"."+ext;
  }
  async function downloadHTML() {
    $("reportExportMenu").open=false;
    try {
      const payload=reportPayload(),name=filename("html");
      if (!await persist()) throw Error("保存失败，请先重试");
      download(exportHTMLString(payload), name, "text/html;charset=utf-8");
    } catch (e) {
      return toast(e.message);
    }
    toast("当前HTML报告已保存");
  }
  async function downloadJSON() {
    $("reportExportMenu").open=false;
    try {
      const payload=reportPayload(),name=filename("json");
      if (!await persist()) throw Error("保存失败，请先重试");
      download(
        JSON.stringify(payload, null, 2),
        name,
        "application/json;charset=utf-8",
      );
    } catch (e) {
      toast(e.message);
    }
  }
  async function downloadLibrary() {
    try {
      ensureExportable(); assertLibraryReportEdits();
      if (!await persist()) throw Error("保存失败，请先重试");
      const blob = await repository.backupBlob(count => toast("正在备份 " + count + " 条测试"));
      download(blob, "MotionBench_完整备份_" + today() + ".motionbench.jsonl", "application/x-ndjson");
      toast("完整备份已导出");
    } catch (error) { toast(error.message); }
  }
  async function downloadUpgradeBackup() {
    try {
      const blob=await repository.upgradeBackupBlob();
      download(blob,"MotionBench_升级前原始资料_2.18_"+today()+".motionbench.jsonl","application/x-ndjson");
      toast("升级前原始资料已导出");
    } catch(error) {toast(error.message);}
  }
  async function downloadMigrationReport() {
    try {
      const checkpoint=(await repository.meta("upgrade-2.19.0"))?.value;
      if(!checkpoint)throw Error("此资料库无需旧版本迁移");
      download(JSON.stringify(checkpoint.report,null,2),"MotionBench_迁移核对_"+today()+".json","application/json");
    } catch(error) {toast(error.message);}
  }
  async function downloadRollbackRecoveryBackup() {
    try {
      const blob=await repository.rollbackRecoveryBackupBlob();
      download(blob,"MotionBench_回退前新版资料_"+today()+".motionbench.jsonl","application/x-ndjson");
      toast("回退前的新版资料已导出，可用合并导入恢复");
    } catch(error) {toast(error.message);}
  }
  async function prepareVersionRollback() {
    if(!confirm("恢复历史升级检查点中的资料，并结束当前页面。继续前请导出完整备份。此操作不会降低数据库版本；如需使用旧程序，应恢复与旧程序配套的资料目录副本。是否继续？"))return;
    try {
      if(!await persist())throw Error("当前修改尚未保存");
      libraryTransferActive=true;await repository.restoreUpgradeCheckpoint();cancelJob();
      document.body.innerHTML='<main style="max-width:720px;margin:10vh auto;padding:32px"><h1>升级前资料已恢复</h1><p>请关闭本项目的所有页面。当前数据库结构保持新版；如需使用旧程序，请同时恢复与它配套的升级前资料目录副本。</p><p>升级后的资料副本仍保存在本机。再次使用新版会重新执行升级。</p></main>';
    } catch(error) {libraryTransferActive=false;toast(error.message);}
  }
  async function downloadLegacyLibrary() {
    try {
      const all = await libraryPayload(), profiles = new Map(all.evaluationProfiles.map(p=>[p.id,p]));
      all.athletes = all.athletes.filter(a=>!a.deletedAt).map(a=>({...a,records:a.records.filter(r=>!r.deletedAt).map(r=>{const out=window.RingsideEvaluation.materialize(r,r.evaluationProfileId===""?null:profiles.get(r.evaluationProfileId));if(r.evaluationProfileId!=="")delete out.evaluationProfileId;return out;})})).filter(a=>a.records.length);
      all.schema=2;delete all.evaluationProfiles;delete all.groups;if(all.defaultEvaluationProfileId!=="")delete all.defaultEvaluationProfileId;delete all.testPlans;
      // Older applications use the visible ability text as identity. Materialize
      // the export snapshot, disambiguating equal names without merging axes.
      const legacyAbilities = source => {
        const groups = T.abilityGroups(source), names = new Map();
        groups.forEach(group => names.set(group.name,(names.get(group.name)||0)+1));
        const labels = new Map(groups.map(group=>[group.key,names.get(group.name)>1?`${group.name} [${group.key}]`:group.name]));
        const label = key => labels.get(key) || key;
        (source.definitions || []).forEach(metric=>{if(metric.ability)metric.ability=label(metric.ability);});
        for(const list of [source.tests,source.projectSnapshots,source.customTests])for(const project of list || [])if(project.primaryAbility)project.primaryAbility=label(project.primaryAbility);
        if(source.axes)source.axes=Object.fromEntries(Object.entries(source.axes).map(([key,value])=>[key.startsWith("ability:")?"ability:"+label(key.slice(8)):label(key),value]));
      };
      legacyAbilities(all.catalog);
      delete all.catalog.abilityGroups;delete all.catalog.abilityGroupConflicts;
      for(const athlete of all.athletes)for(const record of athlete.records){
        legacyAbilities(record);delete record.abilityGroupSnapshot;
        const selected=record.enabled.iso?M.selectedIsoRows(record):[];
        if(selected.some(row=>!["neck","shoulder","hip","knee","ankle"].includes(row.region)))throw Error("本次等长力量包含旧版不支持的部位，请导出完整备份；回退时恢复升级前备份。");
        record.data.iso=copy(selected);delete record.isoDirectionIds;
        const ids=new Set(selected.map(row=>row.id));record.balancePairs=(record.balancePairs||[]).filter(pair=>ids.has(pair.numeratorId)&&ids.has(pair.denominatorId));
      }
      for(const a of all.athletes){delete a.groupId;delete a.archived;delete a.deletedAt;for(const r of a.records){delete r.archived;delete r.deletedAt;delete r.deletedWithAthlete;delete r.evaluationIssues;delete r.imtpTimeStandards;delete r.testPlanSnapshot;}}
      if (!all.athletes.some(a=>a.id===all.activeAthleteId&&a.records.some(r=>r.recordId===all.activeRecordId))) {all.activeAthleteId=all.athletes[0]?.id||"";all.activeRecordId=all.athletes[0]?.records[0]?.recordId||"";}
      M.validateLibrary(all); download(JSON.stringify(all),"MotionBench_旧版兼容_"+today()+".json","application/json");
    } catch(error) {toast(error.message);}
  }
  async function runLibraryTransfer(operation) {
    if(libraryTransferActive)throw Error("资料库正在导入或恢复，请等待完成");
    libraryTransferActive=true;cancelJob();
    const controls=[$("workspace"),$("sidebar"),...document.querySelectorAll(".modal-backdrop.show")].map(node=>[node,node.inert]);
    controls.forEach(([node])=>node.inert=true);document.body.setAttribute("aria-busy","true");toast("正在校验并写入资料库…");
    try{return await operation();}finally{controls.forEach(([node,inert])=>node.inert=inert);document.body.removeAttribute("aria-busy");libraryTransferActive=false;}
  }
  async function importPayload(parsed, conflictChoice = "merge") {
    return runLibraryTransfer(async()=>{
    const incomingSelection=parsed?.kind==="longitudinal-report"?parsed.selection:null;
    const incomingTeam=parsed?.kind==="team-report"?window.RingsideTeamStore.normalize(parsed.document):null;
    const incomingHorizontal=parsed?.kind==="horizontal-report"?window.RingsideHorizontalStore.normalize(parsed.document):null;
    const incoming=window.RingsideEvaluation.migrate(incomingSelection||incomingHorizontal||incomingTeam?parsed.library:parsed);
    if(incomingTeam)incoming.teamReports=[incomingTeam];
    if(incomingHorizontal)incoming.horizontalReports=[incomingHorizontal];
    if(incomingSelection&&!window.RingsideLongitudinalStore.get(incoming,incomingSelection.athleteId,incomingSelection.recordIds))throw Error("比较报告缺少对应正文或所选记录。");
    if (!await persist({duringTransfer:true})) throw Error("当前修改尚未保存");
    const result=await repository.importLibrary(incoming,{merge:conflictChoice!=="replace-library"});
    cancelJob(); reports.clear(); await loadDirectory(false);
    const importedRecord=incoming.activeRecordId && await repository.loadRecord(result.recordMap[incoming.activeRecordId]||incoming.activeRecordId);
    if (importedRecord && !importedRecord.deletedAt) {
      const upgrade = upgradeDemo(importedRecord);
      state = M.normalizeRecord(upgrade.record || importedRecord);
      if(incomingSelection)M.applyAge(state);
      library.activeAthleteId=state.athleteId;library.activeRecordId=state.recordId;
      if (upgrade.changed) await repository.save(library, [state]);
      rememberRecordBaseline(state, upgrade.changed ? state : importedRecord);await persist({duringTransfer:true});
    }
    ui.mode="report";
    if(incomingSelection)await longitudinal.restore({...incomingSelection,athleteId:result.athleteMap?.[incomingSelection.athleteId]||incomingSelection.athleteId,recordIds:incomingSelection.recordIds.map(id=>result.recordMap[id]||id)});
    if(incomingTeam&&!await team.restore({id:result.teamMap?.[incomingTeam.id]||incomingTeam.id},{flush:false,duringTransfer:true}))throw Error("已导入团队报告，但无法打开，请从报告列表重开。");
    if(incomingHorizontal&&!await horizontal.restore({id:result.horizontalMap?.[incomingHorizontal.id]||incomingHorizontal.id},{flush:false,duringTransfer:true}))throw Error("已导入横向报告，但无法打开，请从横向报告列表重开。");
    renderReport(false);renderWorkspace();return result;
    });
  }
  async function importBackup(file, merge = false) {
    return runLibraryTransfer(async()=>{
    if (!await persist({duringTransfer:true})) throw Error("当前修改尚未保存");
    const result=await repository.importRows(window.RingsideStore.fileRows(file),{merge,onProgress:n=>toast("正在校验与导入 "+n+" 条测试")});
    cancelJob();reports.clear();await loadDirectory(false);ui.mode="management";window.RingsideManagement.open("athletes");renderReport(false);renderWorkspace();return result;
    });
  }
  function parseImportText(value) {
    const text = String(value).trim();
    if (text.startsWith("{")) return JSON.parse(text);
    if (!text.startsWith("<"))
      throw Error("请选择JSON备份或含测试数据的HTML报告");
    const template = document.createElement("template");
    template.innerHTML = text;
    const nodes = template.content.querySelectorAll(
      'script#embedded-data[type="application/json"]',
    );
    if (nodes.length !== 1) throw Error("HTML中缺少唯一的报告数据");
    const payload = JSON.parse(nodes[0].textContent);
    if (!payload) throw Error("HTML尚未保存测试数据");
    return payload;
  }
  function stageRecovery(parsed, error, mode) {
    try {
      M.validateLibrary(parsed, { skipRules: true });
    } catch {
      return false;
    }
    const issues = M.diagnoseRules(parsed);
    if (!issues.length) return false;
    recovery = { raw: copy(parsed), mode };
    const records =
      parsed.kind === "athlete-library"
        ? parsed.athletes.flatMap((a) =>
            a.records.map((r) => ({ r, name: a.name })),
          )
        : [
            {
              r: parsed.record || parsed,
              name: (parsed.record || parsed).athlete?.name || "运动员",
            },
          ];
    const keys = {
      asymAmber: "不对称关注阈值 %",
      asymRed: "不对称重点关注阈值 %",
      absoluteAmber: "绝对力关注比例 %",
      scoreAmber: "目标达成黄灯下界 %",
      scoreGreen: "目标达成绿灯下界 %",
    };
    $("recoveryFields").innerHTML =
      '<p class="notice">原始数据保持不变。以下记录的评价阈值不合法，请核对后明确修正；其它测量和历史记录将保留。</p>' +
      records
        .filter(({ r }) => issues.some((x) => x.recordId === r.recordId))
        .map(
          ({ r, name }) =>
            `<section><h4>${E(name)} · ${E(r.athlete?.date)} · ${E(r.recordId)}</h4><p class="field-error">${E(
              issues
                .filter((x) => x.recordId === r.recordId)
                .map((x) => pathLabel(x.path) + "：" + x.message)
                .join("；"),
            )}</p><div class="form-grid">${Object.entries(keys)
              .map(([key, label]) =>
                field(
                  label,
                  `<input type="number" step="any" min="0" required data-recovery-record="${E(r.recordId)}" data-recovery-field="${key}" aria-label="${E(label)}" value="${E(r.rules?.[key] ?? "")}">`,
                ),
              )
              .join("")}</div></section>`,
        )
        .join("");
    $("recoveryError").textContent = error.message;
    $("recoveryError").hidden = false;
    modal("recoveryModal");
    return true;
  }
  function downloadRecovery() {
    if (recovery)
      download(
        recovery.raw?.rawText ?? JSON.stringify(recovery.raw, null, 2),
        "MotionBench_待修复原始数据_" + today() + ".json",
        "application/json;charset=utf-8",
      );
  }
  async function recoverData() {
    if (!recovery) return;
    try {
      const changes = {};
      document.querySelectorAll("[data-recovery-record]").forEach((el) => {
        if (!el.validity.valid || el.value === "")
          throw Error("请填写有效的评价阈值");
        (changes[el.dataset.recoveryRecord] ||= {})[el.dataset.recoveryField] =
          Number(el.value);
      });
      const repaired = M.repairRules(recovery.raw, changes),
        mode = recovery.mode;
      if (mode === "startup") {
        const next = window.RingsideEvaluation.migrate(repaired);
        await repository.importLibrary(next);
        recovery = null;
        location.reload();
      } else {
        await importPayload(repaired);
        recovery = null;
        close("recoveryModal");
        toast("异常阈值已修正，原始测量已恢复");
      }
    } catch (e) {
      $("recoveryError").textContent = e.message;
      $("recoveryError").hidden = false;
    }
  }
  async function importFile(file) {
    if (!file) return;
    try {
      const merge = $("backupImportMode")?.value !== "replace";
      if (!merge && !confirm("恢复备份将切换当前资料库；现有资料库保留，可通过恢复上次资料库撤回。继续？")) return;
      if (/\.jsonl$/i.test(file.name)) {
        await importBackup(file,merge);
      } else {
        if (file.size > 50 * 1024 * 1024) throw Error("旧格式超过 50 MB，请使用完整 JSONL 备份");
        const parsed=parseImportText(await file.text());
        await importPayload(parsed,merge?"merge":"replace-library");
      }
      close("saveModal");toast("导入完成");
    } catch(error) { toast("导入失败："+error.message); }
    finally { $("importFile").value=""; }
  }

  function setPDFStatus(busy, label = "报告 PDF") {
    document.querySelectorAll("[data-pdf-action]").forEach((button) => {
      button.disabled = busy;
      (button.querySelector("[data-pdf-label]") || button).textContent = label;
    });
  }
  async function openReportBatch() {
    try {
      ensureExportable();
      if (!team.active() || job || pdfJob) return toast("请先等待当前任务完成");
      if (!await persist()) throw Error("请先保存当前报告");
      await MBDelivery.open({team, download, configuredAI, request, individualFacts, aiMessages, fillSummary});
    } catch (error) { toast(error.message || String(error)); }
  }
  function previewPDF() { return downloadPDF(true); }
  async function downloadPDF(previewOnly = false) {
    $("reportExportMenu").open=false;
    if (pdfJob) return toast("PDF正在生成");
    try {
      ensureExportable();
    } catch (e) {
      return toast(e.message);
    }
    renderReport();
    const record = team.active() ? {team:true,teamModel:copy(team.model()),teamViews:copy(team.document().views),teamTitle:$("reportTitle").textContent,narrative:copy(team.narrative())} : horizontal.active() ? {...copy(horizontal.model().participants[0]?.record||{}),horizontal:true,horizontalModel:copy(horizontal.model()),horizontalViews:copy(horizontal.document().views),horizontalTitle:$("reportTitle").textContent,narrative:copy(horizontal.narrative())} : longitudinal.active() ? {...copy(longitudinal.model().periods.at(-1).record),longitudinal:true,longitudinalDateRange:longitudinal.model().periods[0].date+" — "+longitudinal.model().periods.at(-1).date,narrative:copy(longitudinal.narrative())} : effectiveRecord(),
      name = filename("pdf"),
      report = $("reportView").cloneNode(true);
    record.reportTitle=currentReportTitle();
    pdfJob = true;
    setPDFStatus(true, "生成 PDF…");
    $("pdfProgress").hidden = false;
    try {
      if (!await persist()) throw Error("保存失败，请先重试");
      if (previewOnly === true) return await window.RingsidePDF.preview(record, report);
      const blob = await window.RingsidePDF.build(record, report, {
        onProgress: (p) => {
          $("pdfProgress").textContent =
            p.phase === "render"
              ? `生成第 ${p.current} / ${p.total} 页`
              : "整理报告…";
          setPDFStatus(
            true,
            p.phase === "render" ? `PDF ${p.current}/${p.total}` : "生成 PDF…",
          );
        },
      });
      download(blob, name, "application/pdf");
      toast("PDF已导出");
    } catch (error) {
      toast((previewOnly === true ? "预览失败：" : "PDF导出失败：") + (error.message || String(error)));
    } finally {
      pdfJob = false;
      setPDFStatus(false);
      $("pdfProgress").hidden = true;
    }
  }

  async function print() {
    try {
      ensureExportable();
    } catch (e) {
      return toast(e.message);
    }
    if (!await persist()) return toast("保存失败，请先重试");
    cancelJob();
    const groups = [...document.querySelectorAll(".details-group")],
      old = groups.map((g) => g.open);
    const cleanupTeam=team.active()?window.RingsideTeamView.prepareBrowserPrint($("reportView"),team.model(),copy(team.document().views)):null;
    const cleanupHorizontal=horizontal.active()?window.RingsideHorizontalView.prepareBrowserPrint($("reportView"),horizontal.model(),copy(horizontal.document().views)):null;
    if(!horizontal.active()&&!team.active())groups.forEach((g) => (g.open = true));
    const restorePrint = () => {
      cleanupTeam?.();cleanupHorizontal?.();
      groups.forEach((g, i) => (g.open = old[i]));
      window.removeEventListener("afterprint", restorePrint);
    };
    window.addEventListener("afterprint", restorePrint);
    setTimeout(() => {try{window.print();}catch(error){restorePrint();toast("打印失败："+(error.message||String(error)));}}, 80);
  }
  // Native exit is an explicit save barrier. Browser beforeunload remains
  // unchanged; the desktop host waits for this result before destroying a window.
  async function prepareDesktopClose({discardSettings = false} = {}) {
    await window.App.ready;
    if (!library || !repository) return {ok:true};
    const batchStatus = window.RingsideBatch?.desktopCloseStatus?.();
    if (batchStatus && !batchStatus.ok) return batchStatus;
    const management = window.RingsideManagement.desktopCloseStatus?.() || {};
    const reportChoice = reportSelection.desktopCloseStatus(), teamChoice=teamSelection.desktopCloseStatus();
    if (desktopPreferencesBusy) return {ok:false,reason:"正在保存启动检查设置，请保存完成后再退出或更新。"};
    if (creation?.submitting || libraryTransferActive || aiBusy || pdfJob || management.busy || reportChoice.busy || teamChoice.busy || window.RingsideExcelFlow.isBusy())
      return {ok:false,reason:"正在处理资料、AI 设置或文件导出，请完成或取消当前操作后再退出。"};
    saveEditor(); saveDrafts(); saveEntrySession(); rememberUI();
    if (!await persist()) return {ok:false,reason:"当前数据尚未保存。请修正输入或重试保存，再退出程序。"};
    await entryPersistQueue; await repository.flush();
    // flush() alone deliberately swallows queue failures, so inspect the public
    // operation result above and the error flags after the final awaited write.
    saveDrafts(); saveEntrySession();
    if (storageFailed || entrySessionStorageFailed || inputDraftStorageFailed)
      return {ok:false,reason:"本机保存失败，请检查磁盘空间并导出资料后重试。"};
    if (!discardSettings && (aiDirty || management.unsaved || reportChoice.unsaved || teamChoice.dirty || creation || catalogEdit || unitChange))
      return {ok:false,discardable:true,reason:"有尚未提交的报告选择、设置或管理表单。"};
    if (job) cancelJob();
    return {ok:true};
  }
  window.App = {
    openReportSetup,openReportWorkflow,chooseReportFamily,reportWorkflowNext,reportWorkflowBack,reportWorkflowGoTo,adjustCurrentReport,cancelReportSetup,editReportData,getReportSetup:()=>reportSetup?copy(reportSetup):null,
    selectRecords: async ids=>{if(reportSetup)discardReportSetup();return longitudinal.select(ids);},
    openTeam: options=>openReportSetup("team",{edit:!!options?.reportId,configuration:options?.configuration,reportId:options?.reportId}),
    selectTeam:configuration=>team.createReport(configuration),
    getTeam:()=>team.active()?team.model():null,
    getTeamDocument:()=>team.document()?copy(team.document()):null,
    refreshTeam:()=>team.refresh(),
    openHorizontal: options=>horizontal.openSetup(options),
    openHorizontalReports: ()=>horizontal.listReports(),
    selectHorizontal: options=>horizontal.createReport(options),
    getHorizontal:()=>horizontal.active()?horizontal.model():null,
    getHorizontalDocument:()=>horizontal.document()?copy(horizontal.document()):null,
    refreshHorizontal:()=>horizontal.refresh(),
    openClassifications,
    editReportSelection:configuration=>openReportSetup("personal",{edit:true,configuration}),
    getReportSelection:()=>reportSelection.state(),
    applyReportSelection:()=>reportSelection.apply(),
    listSavedReports:async()=> [...(await repository.listHorizontalReports()).map(row=>({...row,kind:row.participantCount?"horizontal":"cohort",subtitle:row.participantCount?`${row.participantCount} 人 · ${row.referenceCount} 个群体参照`:`${row.referenceCount} 个群体`})),...(await repository.listTeamReports()).map(row=>({...row,id:"team:"+row.id,kind:"team",subtitle:`团队报告 · ${row.participantCount} 人`}))],
    restoreSavedReport:async id=>{if(window.RingsideManagement.beforeLeave?.("report")===false)return false;if(reportSetup)discardReportSetup();const ok=String(id).startsWith("team:")?await team.restore(id.slice(5)):await horizontal.restore(id);if(ok){ui.mode="report";reportSelection.reset();renderReport(false);renderWorkspace();}return ok;},
    deleteSavedReport:id=>String(id).startsWith("team:")?team.deleteReport(id.slice(5)):horizontal.deleteReport(id),
    getLongitudinal:()=>longitudinal.active()?longitudinal.model():null,
    getLongitudinalDocument:()=>longitudinal.document()?copy(longitudinal.document()):null,
    openEntry,
    openManagement, openManagedRecord, effectiveRecord, recordBasis,
    saveLibraryChanges, commitLibraryChange, updateAthleteProfile, updateRecordDate, loadDirectory, renderSelectors, downloadLegacyLibrary, downloadUpgradeBackup, downloadMigrationReport, downloadRollbackRecoveryBackup, prepareVersionRollback, importBackup,
    getAthlete(id) { return library?.athletes.find(athlete=>athlete.id===id)||entrySession?.pendingAthletes.find(athlete=>athlete.id===id); },
    getRepository: () => repository,
    async assignRecordProfile(id) { if (!state || id!==""&&!library.evaluationProfiles.some(p=>p.id===id)) return; state.evaluationProfileId=id;cancelJob();await persist();renderReport();renderEntry(); },
    viewEvaluation() { if(state) window.RingsideManagement.showEffective(effectiveRecord(),library.evaluationProfiles.find(p=>p.id===state.evaluationProfileId)); },
    async restorePreviousLibrary() {
      if (Object.keys(draftsFor()).some(path => resolveDraftPath(path))) throw Error("请先修正当前标红输入，再恢复资料库");
      return runLibraryTransfer(async () => {
        saveEditor();
        if (!await persist({duringTransfer:true})) throw Error("当前修改尚未保存，请保存后再恢复");
        await entryPersistQueue; await repository.restorePrevious();
        cancelJob(); reports.clear(); await loadDirectory(false); ui.mode="management";
        window.RingsideManagement.open("athletes"); renderReport(); renderWorkspace();
      });
    },
    downloadPreMigration() { const raw=localStorage.getItem(storageKey)||localStorage.getItem(legacyKey); if(raw) download(raw,"MotionBench_迁移前资料.json","application/json");else toast("此页面没有旧版资料"); },
    refreshWorkspace() { renderReport(); if (ui.mode === "entry") renderEntry(); renderWorkspace(); },
    saveNow: persist, prepareDesktopClose,
    setDesktopUpdatePreference,
    checkDesktopUpdate: () => desktopUpdateAction("checkForUpdates"),
    downloadDesktopUpdate: () => desktopUpdateAction("downloadUpdate"),
    installDesktopUpdate: () => desktopUpdateAction("installUpdate"),
    creationNext,entryWorkflowGoTo,
    selectCreationContext, creationDateChanged, creationContextInput, reuseCreationTraining, reusePreviousTraining,
    editCurrentAthlete() { const owner=activeAthlete();if(owner)window.RingsideManagement.editAthlete(owner.id); },
    downloadExcelTemplate, importExcelFile, commitExcel, showExcelRecord, selectEntryAthlete,
    creationBack,
    submitCreation,
    selectProjects,
    startEntry,
    gotoInputError,
    undoDelete,
    previousEntry() {
      moveEntry(-1);
    },
    nextEntry() {
      moveEntry(1);
    },
    openCatalogItem,
    submitCatalogItem,
    applyCatalogProject,
    resolveCatalogConflict,
    confirmUnitChange,
    recoverData,
    downloadRecovery,
    entry(t) {
      if(reports.active()&&t!=="narrative")return reports.edit();
      saveEditor();
      persist();
      entryTab = t;
      renderEntry();
      renderWorkspace();
      closeMobileSidebar();
      window.scrollTo({ top: 0, behavior: "instant" });
      focusContentTitle();
    },
    showReport,
    back,
    navigate,
    toggleSidebar,
    addForcePoint,
    removeForcePoint,
    getUIState() {
      return copy({ ...ui, entryTab, settingsTab });
    },
    close, modal,
    openSettings,
    settings(t) {
      if (t === "catalog") return openManagement("metrics");
      settingsTab = t;
      renderSettings();
      renderWorkspace();
      closeMobileSidebar();
      window.scrollTo({ top: 0, behavior: "instant" });
      focusContentTitle();
    },
    selectDef(id) {
      selectedDef = id;
      renderSettings();
    },
    startDataEntry, startTeamDataEntry, renderCreationAthletes, creationAthleteMode, creationChooseAthlete, toggleCreationAthlete, selectCreationAthletes, selectCreationPlan, cancelCreation, finishEntry,
    openNewAthlete,
    createAthlete,
    newTest,
    selectAthlete,
    selectRecord,
    selectReportGroup, openAthleteChooser, filterAthleteChooser, athleteChooserKey,
    addRow,
    addSprintSplit(index) {
      const trial = state?.data?.sprint_fvp?.[index];
      if (!trial || !T.isNative(state, "sprint_fvp")) return;
      trial.splits.push({id:uid(), distanceM:"", timeS:""}); changed(false); renderEntry();
      rowFocus(`data.sprint_fvp.${index}.splits.${trial.splits.length - 1}.distanceM`);
    },
    removeSprintSplit(index, splitIndex) {
      const trial = state?.data?.sprint_fvp?.[index];
      if (!trial?.splits?.[splitIndex] || !T.isNative(state, "sprint_fvp")) return;
      rememberDeletion("sprint-split", index, splitIndex); trial.splits.splice(splitIndex, 1);
      changed(false); renderEntry(); toast("已删除分段，可在底部撤销");
    },
    addHopJump, removeHopJump, addHopSet, addIMTPEntryTime,
    removeRow,
    addRepeat,
    removeRepeat,
    isoFilter(v) {
      isoFilter = v;
      renderEntry();
    },
    addIso,
    changeMode(v) {
      if(reports.active())return reports.changeMode(v);
      state.mode = v;
      persist();
      renderReport();
    },
    setIDSIWindow(value) {
      if (!["idsi_matched", "idsi_fixed250"].includes(value)) return;
      state.views.idsiWindow = value;
      persist();
      renderReport();
    },
    saveRanges,
    saveBalanceRanges,
    addBalance,
    saveZones,
    addDefinition,
    addTest,
    format,
    localDraft,
    cancelAI,
    reviewAIDraft,
    applyAI,
    ai,
    models,
    saveAISettings, forgetAIKey, loadAISettings,
    copyAIFacts,
    saveMenu() { openManagement("backup"); },
    downloadHTML,
    downloadJSON,
    downloadLibrary,
    downloadPDF, previewPDF, openReportBatch,
    print,
    stats() {
      return M.stats(effectiveRecord());
    },
    getState() {
      return state;
    },
    getDescriptionCatalog() {
      return library?.catalog;
    },
    getLibrary() {
      return library;
    },
    reportPayload,
    libraryPayload,
    importPayload,
    exportHTMLString,
    renderReport,
    facts,
  };
  function inputIssue(control, message = "") {
    let feedback = control.nextElementSibling;
    if (!feedback?.classList.contains("field-error")) feedback = null;
    if (!message) {
      control.removeAttribute("aria-invalid");
      feedback?.remove();
      return;
    }
    control.setAttribute("aria-invalid", "true");
    if (!feedback) {
      feedback = document.createElement("span");
      feedback.className = "field-error";
      feedback.setAttribute("role", "alert");
      control.after(feedback);
    }
    feedback.textContent = message + "，此值未保存";
    if (control.closest("#entryView")) {
      $("entrySave").textContent = "部分输入未保存，请核对标红字段";
      $("entrySave").dataset.status = "warning";
    }
  }
  function fvpControlRecord(control) {
    const id = control.dataset.fvpId || control.closest("[data-fvp-id]")?.dataset.fvpId;
    return state && ["fvp_sj", "fvp_cmj"].includes(id) && T.isNative(state, id) ? id : null;
  }
  const reportEditSelector = "[data-fvp-scenario],[data-sprint-scenario],[data-sprint-target-distance]";
  let reportPointerDown = false, reportPatchQueued = false;
  document.addEventListener("pointerdown",event=>{reportPointerDown=!!event.target.closest?.("#reportView");},true);
  const finishReportPointer=()=>setTimeout(()=>{reportPointerDown=false;if(reportPatchQueued){reportPatchQueued=false;refreshCapabilityAnalysis();}},0);
  document.addEventListener("pointerup",finishReportPointer,true);
  document.addEventListener("pointercancel",finishReportPointer,true);
  function reportEditControls() {
    return [...($("detailContent")?.querySelectorAll(reportEditSelector) || [])];
  }
  function reportEditInfo(control) {
    if (!state || !control?.matches?.(reportEditSelector)) return null;
    if(!control.isConnected || control.dataset.reportRecordId && control.dataset.reportRecordId!==state.recordId)return null;
    if (control.hasAttribute("data-sprint-target-distance")) return {id:"sprint_fvp", path:"sprintFvpAnalysis.targetDistanceM", target:true};
    const key = control.dataset.fvpScenario || control.dataset.sprintScenario;
    if (!["deltaForcePct", "deltaVelocityPct"].includes(key)) return null;
    const id = control.hasAttribute("data-sprint-scenario") ? "sprint_fvp" : fvpControlRecord(control);
    if (!id) return null;
    return {id, path:id === "sprint_fvp" ? `sprintFvpAnalysis.${key}` : `fvpAnalysis.${id}.${key}`, target:false};
  }
  function reportEditError(record, info, raw, badInput = false) {
    if (info.target && raw.trim() === "" && !badInput) return "";
    if (badInput || raw.trim() === "" || !Number.isFinite(Number(raw))) return info.target ? "目标距离须为有限正数，留空可跟随试次末段" : "请输入有限的变化百分比；无变化请填写 0";
    return M.validateField(record, info.path, Number(raw)) || "";
  }
  function rememberReportEdit(control) {
    const info = reportEditInfo(control); if (!info) return;
    const raw = control.value || (control.validity?.badInput ? rawNumbers.get(control)?.value || "" : "");
    if(!control.validity?.badInput)rawNumbers.set(control,{value:control.value,selected:false});
    const message = reportEditError(state, info, raw, control.validity?.badInput);
    (inputDrafts[draftRecordKey()] ||= {})[info.path] = {value:raw,message,badInput:!!control.validity?.badInput,mode:"report",label:control.getAttribute("aria-label") || info.path,id:info.id,target:info.target};
    saveDrafts(); inputIssue(control, message); updateReportDraftStatus();
  }
  function restoreReportEdits() {
    if (!state) return;
    reportEditControls().forEach(control => {
      const info = reportEditInfo(control), draft = info && draftsFor()[info.path];
      if (!draft || draft.mode !== "report") return;
      if (draft.badInput && control.type === "number") {control.type="text";control.inputMode="decimal";}
      control.value = draft.value; inputIssue(control, draft.message);
    });
    updateReportDraftStatus();
  }
  function updateReportDraftStatus() {
    if (!state) return;
    for (const id of ["fvp_sj","fvp_cmj","sprint_fvp"]) {
      const pending = Object.values(draftsFor()).filter(draft => draft.mode === "report" && draft.id === id);
      const invalid = pending.some(draft => draft.message);
      $("detailContent")?.querySelectorAll(`[data-elasticity-id="${id}"][data-elasticity-scenario-output]`).forEach(node=>node.hidden=invalid);
      $("detailContent")?.querySelectorAll(`[data-elasticity-id="${id}"][data-elasticity-draft-status]`).forEach(node=>{
        node.textContent = invalid ? "请修正标红字段后查看情景结果。" : pending.length ? "编辑完成后自动保存并更新结果。" : "";
        node.hidden = !pending.length;
      });
    }
  }
  function setRecordPath(record, path, value) {
    const parts=path.split("."), key=parts.pop();let node=record;
    for(const part of parts) node=node[part] ||= {};
    node[key]=value;
  }
  function commitReportDraft(record, path) {
    const entries = draftsFor(record), draft = entries[path];
    if (!draft || draft.mode !== "report") return true;
    const info={id:draft.id,path,target:draft.target};
    let message=reportEditError(record,info,String(draft.value),draft.badInput);
    const value=info.target && String(draft.value).trim()==="" ? "" : Number(draft.value);
    if(!message) {
      const candidate=effectiveRecord(record);setRecordPath(candidate,path,value);
      const result=info.id==="sprint_fvp" ? M.stats(candidate).sprintElasticity : window.RingsideFVP.solve(candidate,info.id);
      if(result?.valid && result.scenario?.valid===false) message=result.scenario.message || result.scenario.reason || "此情景无法计算，请调整参数";
    }
    if(message) {draft.message=message;saveDrafts();if(record.recordId===state.recordId)restoreReportEdits();return false;}
    setRecordPath(record,path,value);delete entries[path];saveDrafts();
    if(record.recordId===state.recordId) changed(false);
    return true;
  }
  function refreshCapabilityAnalysis() {
    if (!state || ui.mode !== "report") return;
    // A blur can run between pointer-down and click. Defer layout changes until
    // that click finishes, while committing the valid value immediately.
    if(reportPointerDown){reportPatchQueued=true;return;}
    const report=window.RingsideReport.build(effectiveRecord());
    if (window.RingsideReport.patchCapabilityAnalysis?.($("detailContent"),report) === false) renderReport(false);
    restoreReportEdits();renderNarrativeStatus();
  }
  function commitReportControl(control) {
    const info=reportEditInfo(control);if(!info)return false;
    rememberReportEdit(control);
    if(!commitReportDraft(state,info.path)) return false;
    inputIssue(control);refreshCapabilityAnalysis();return true;
  }
  function flushReportEdits(records = [state]) {
    if(!state)return;
    const active=document.activeElement;
    if(reportEditInfo(active)) rememberReportEdit(active);
    let updated=false;
    for(const record of records.filter(Boolean)) {
      for(const [path,draft] of Object.entries(draftsFor(record))) {
        if(draft.mode!=="report")continue;
        if(!commitReportDraft(record,path)) {
          if(record.recordId===state.recordId)gotoInputError(path);
          throw Error("请先修正弹性情景或目标距离的标红字段");
        }
        updated=true;
      }
    }
    if(updated)refreshCapabilityAnalysis();
  }
  function assertLibraryReportEdits() {
    if(Object.values(inputDrafts).some(entries=>Object.values(entries).some(draft=>draft.mode==="report"))) throw Error("其他记录仍有未完成的弹性输入，请返回对应记录修正后备份");
  }
  function saveFVPScenario(id, values) {
    if(!state || !values)return;
    const record=effectiveRecord();record.fvpAnalysis[id]={...record.fvpAnalysis[id],...values};
    const solved=window.RingsideFVP.solve(record,id);
    if(solved.valid && solved.scenario?.valid===false)return toast(solved.scenario.message || "此情景无法计算");
    state.fvpAnalysis[id]=record.fvpAnalysis[id];
    for(const key of ["deltaForcePct","deltaVelocityPct"])delete draftsFor()[`fvpAnalysis.${id}.${key}`];
    saveDrafts();changed(false);refreshCapabilityAnalysis();
    reportEditControls().filter(control=>reportEditInfo(control)?.id===id).forEach(control=>control.value=state.fvpAnalysis[id][control.dataset.fvpScenario]);
  }
  document.addEventListener("fvp-selection", event => {
    const { id, load } = event.detail || {};
    if (!state?.fvpView?.[id]) return;
    state.fvpView[id].pinnedLoad = load; changed(false);
  });
  document.addEventListener("submit", event => {
    if (!event.target.matches("[data-sprint-target-form],[data-fvp-scenario-form],[data-sprint-scenario-form]")) return;
    event.preventDefault();
    event.target.querySelectorAll(reportEditSelector).forEach(control=>commitReportControl(control));
  });
  document.addEventListener("focusout",event=>{if(reportEditInfo(event.target))commitReportControl(event.target);});
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (reportEditInfo(t)) {
      rememberReportEdit(t);
      return;
    }
    if (t.id === "aiPreview" && pendingAI) {
      pendingAI.html = M.sanitizeHTML(t.innerHTML);
      pendingAI.text = M.htmlToText(pendingAI.html);
      if (!pendingAI.origin.includes("人工编辑"))
        pendingAI.origin += " · 人工编辑";
      return;
    }
    if (t.dataset.editDraft) {
      rememberEditDraft(t);
      return;
    }
    if (t.id === "apiKey") {
      key = t.value;
      markAISettingsDirty();
      return;
    }
    if (t.id === "apiURL") {
      apiURL = t.value;
      markAISettingsDirty();
      return;
    }
    if (t.id === "apiModel") {
      model = t.value;
      markAISettingsDirty();
      return;
    }
    if (t.id === "interpEditor" || t.id === "trainingEditor") {
      // Chromium leaves the first heading behind when the entire editor is cleared.
      // Do not carry that heading into the next paragraph or interrupt an IME.
      if (!e.isComposing && e.inputType?.startsWith("delete") && !t.textContent &&
          t.childNodes.length === 1 && t.firstElementChild?.matches("h2,h3,h4,ol,ul"))
        t.replaceChildren();
      updateEditor();
      return;
    }
    if (t.dataset.path && t.tagName !== "SELECT" && t.type !== "checkbox") {
      t.setCustomValidity("");
      const storedValue = t.dataset.stiffnessFactor && t.value !== "" ? Number(t.value) / Number(t.dataset.stiffnessFactor) : t.value;
      let error = M.validateField(state, t.dataset.path, storedValue);
      if (t.type === "number" && !t.validity.valid)
        error ||= t.validity.badInput
          ? "请填写有效数值"
          : t.validity.stepMismatch
            ? "请填写整数"
            : "数值不在允许范围内";
      if (t.dataset.path === "athlete.name" && !t.value.trim())
        error = "姓名 / 编号不能为空";
      if (
        /^definitions\.\d+\.unit$/.test(t.dataset.path) &&
        /km\s*\/?\s*h/i.test(t.value)
      )
        error = "速度单位统一为 m/s，请使用 m/s 并核对数值与目标";
      if (error) {
        rememberInputError(t, error, rawNumbers.get(t)?.value || e.data);
        return;
      }
      if (t.type === "number")
        rawNumbers.set(t, { value: t.value, selected: false });
      forgetInputError(t.dataset.path);
      inputIssue(t);
      setPath(t.dataset.path, storedValue);
    }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (reportEditInfo(t)) {commitReportControl(t);return;}
    if (t.hasAttribute("data-sprint-elasticity-view")) {
      if(!state || !["response","distance"].includes(t.value))return;
      state.sprintFvpView.elasticityView=t.value;changed(false);refreshCapabilityAnalysis();return;
    }
    if (t.hasAttribute("data-sprint-fvp-view") || t.hasAttribute("data-sprint-fvp-metric")) {
      if (!state || !T.isNative(state, "sprint_fvp") || t.type !== "checkbox") return;
      const view = M.normalizeSprintFvpView(state.sprintFvpView), defaults = M.sprintFvpViewDefaults();
      if (t.hasAttribute("data-sprint-fvp-metric")) {
        const key = t.dataset.sprintFvpMetric;
        if (!Object.hasOwn(defaults.metrics, key)) return;
        view.metrics[key] = t.checked;
      } else {
        const key = t.dataset.sprintFvpView;
        if (!["fv", "pv", "optimum", "confidence", "responseForce", "responseVelocity", "responseBoth"].includes(key)) return;
        view[key] = t.checked;
      }
      state.sprintFvpView = view; changed(false); refreshCapabilityAnalysis(); return;
    }
    if (t.hasAttribute("data-capability-selection")) {
      const key = t.dataset.capabilitySelection, choices = M.capabilityDirectionOptions;
      if (!state || !choices[key]?.some(([id]) => id === t.value)) return;
      (state.views.capabilitySelections ||= {})[key] = t.value; changed(false); refreshCapabilityAnalysis(); return;
    }
    if (t.hasAttribute("data-fvp-protocol")) {
      state.views.fvpProtocol = t.value; changed(false); renderReport(); return;
    }
    if (t.hasAttribute("data-fvp-view") || t.hasAttribute("data-fvp-angle")) {
      const id = fvpControlRecord(t); if (!id) return;
      if (t.hasAttribute("data-fvp-angle")) state.fvpAnalysis[id].angle = Number(t.value);
      else state.fvpView[id][t.dataset.fvpView] = t.type === "checkbox" ? t.checked : t.value;
      changed(false); refreshCapabilityAnalysis(); return;
    }
    if (t.dataset.metricUnit) return requestMetricUnit(t, t.dataset.metricUnit);
    if (t.dataset.creationProject && creation) {
      creation.enabled[t.dataset.creationProject] = t.checked;
      refreshCreationCount();
      return;
    }
    if (t.dataset.path && (t.tagName === "SELECT" || t.type === "checkbox")) {
      if (t.dataset.path === "sprintFvpConfig.inputTimeMode") {
        if (!state || !T.isNative(state, "sprint_fvp")) return;
        const previousMode = state.sprintFvpConfig?.inputTimeMode || "cumulative";
        if (Object.keys(draftsFor()).some(key => /^data\.sprint_fvp\.\d+\.splits\.\d+\.(?:distanceM|timeS)$/.test(resolveDraftPath(key) || ""))) {
          t.value = previousMode;
          toast("请先修正冲刺FVP标红分段，再切换计时方式"); return;
        }
        const conversion = M.convertSprintTimeMode(state, t.value);
        if (!conversion.ok) { t.value = previousMode; toast(conversion.reason); return; }
        state.data.sprint_fvp = conversion.trials;
        (state.sprintFvpConfig ||= {}).inputTimeMode = conversion.inputTimeMode;
        const undo = undoDeletes.get(state.recordId);
        if (previousMode !== conversion.inputTimeMode && (undo?.type === "sprint-split" || undo?.type === "row" && undo.test === "sprint_fvp"))
          undoDeletes.delete(state.recordId);
        forgetInputError(t.dataset.path); inputIssue(t); changed(false);
        if (ui.mode === "entry") {
          renderEntry();
          $("entryContent").querySelector('[data-path="sprintFvpConfig.inputTimeMode"]')?.focus({preventScroll:true});
        }
        return;
      }
      const unit = t.dataset.path.match(/^data\.iso\.(\d+)\.unit$/);
      if (unit) return requestUnitChange(t, Number(unit[1]));
      if (/^data\.cpet(?:\.thresholds\.(?:first|second))?\.vo2Unit$/.test(t.dataset.path)) {
        const base = t.dataset.path.replace(/\.vo2Unit$/, ""), row = atPath(base);
        if (positive(row.vo2) && row.vo2Unit !== t.value) {
          if (!positive(state.athlete.mass)) {
            t.value = row.vo2Unit;
            return toast("换算摄氧量需要本次体重；请先录入体重，或清空数值后选择录入单位。");
          }
          setPath(base + ".vo2", t.value === "l/min" ? Number(row.vo2) * Number(state.athlete.mass) / 1000 : Number(row.vo2) * 1000 / Number(state.athlete.mass));
        }
      }
      if (t.dataset.path.startsWith("enabled.")) {
        const id = t.dataset.path.slice(8);
        if (t.checked && !installCatalogProject(id)) {
          t.checked = false;
          return toast("请先在设置中确认项目目录定义");
        }
        setPath(t.dataset.path, t.checked);
        refreshEntryChrome();
        return;
      }
      const error = M.validateField(
        state,
        t.dataset.path,
        t.type === "checkbox" ? t.checked : t.value,
      );
      if (error) {
        rememberInputError(t, error);
        return;
      }
      forgetInputError(t.dataset.path);
      inputIssue(t);
      setPath(t.dataset.path, t.type === "checkbox" ? t.checked : t.value);
      if (/^views\.lvp(Upper|Lower)\.showBand$/.test(t.dataset.path))
        state.views[t.dataset.path.split(".")[1]].bandExplicit = true;
      if (ui.mode === "entry" && (["dsi.source", "sprintFvpConfig.inputTimeMode"].includes(t.dataset.path)||/^data\.hop(?:\.trials\.\d+)?\.inputMode$/.test(t.dataset.path)||/\.activeStiffnessInputUnit$/.test(t.dataset.path)||/^data\.cpet.*(?:vo2Unit|oxygenLabel|label|modality)$/.test(t.dataset.path)))
        renderEntry();
    }
    if (t.dataset.axis) {
      const axisId = T.axisKey(t.dataset.axis);
      state.axes[axisId] ||= {
        ...(T.axisConfig(state, t.dataset.axis) || {
          method: "primary",
          primary: state.definitions.find(
            (d) => T.abilityName(d.ability) === T.abilityName(t.dataset.axis),
          )?.id,
        }),
      };
      state.axes[axisId][t.dataset.axisKey] = t.value;
      changed();
    }
    if (t.dataset.lvpId) {
      const view =
        state.views[t.dataset.lvpLimb === "upper" ? "lvpUpper" : "lvpLower"];
      if (!view.selectionExplicit) {
        const ids =
          t.dataset.lvpLimb === "upper"
            ? ["bench", "landmineR", "landmineL"]
            : ["squat", "deadlift"];
        const available = M.stats(effectiveRecord()).lvpSeries.filter(
            (x) => ids.includes(x.id) && x.points.length,
          ),
          selected = available.filter((x) => view.selected.includes(x.id));
        view.selected = (
          selected.length ? selected : available.slice(0, 1)
        ).map((x) => x.id);
      }
      view.selected = t.checked
        ? [...new Set([...view.selected, t.dataset.lvpId])]
        : view.selected.filter((id) => id !== t.dataset.lvpId);
      view.selectionExplicit = true;
      changed();
    }
    if (t.id === "importFile") {
      importFile(t.files[0]);
      t.value = "";
    }
  });
  function pasteNarrative(e) {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    document.execCommand(
      "insertHTML",
      false,
      html
        ? M.sanitizeHTML(html)
        : M.textToHTML(e.clipboardData.getData("text/plain")),
    );
    updateEditor();
  }
  for (const id of ["interpEditor", "trainingEditor"]) {
    $(id).addEventListener("focus", () => { activeEditor = id; });
    $(id).addEventListener("paste", pasteNarrative);
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-sprint-target-follow]")) {
      if (!state) return; (state.sprintFvpAnalysis ||= {}).targetDistanceM = "";
      delete draftsFor()["sprintFvpAnalysis.targetDistanceM"];saveDrafts();
      const control=reportEditControls().find(node=>node.hasAttribute("data-sprint-target-distance"));if(control){control.value="";inputIssue(control);}
      changed(false); refreshCapabilityAnalysis(); return;
    }
    const shortcut = e.target.closest("[data-fvp-shortcut]");
    if (shortcut) {
      const id = fvpControlRecord(shortcut), kind = shortcut.dataset.fvpShortcut;
      if (id) saveFVPScenario(id, { ...state.fvpAnalysis[id], deltaForcePct: ["force", "both"].includes(kind) ? 5 : 0, deltaVelocityPct: ["velocity", "both"].includes(kind) ? 5 : 0 });
      return;
    }
    const anchor = e.target.closest('#reportView a[href^="#"]');
    if (anchor) {
      e.preventDefault();
      navigate(anchor.getAttribute("href").slice(1));
    }
    if (e.target.classList.contains("modal-backdrop")) close(e.target.id);
    const hotspot = e.target.closest("[data-body-detail]");
    if (hotspot) {
      if (bodyRegionAnchor === hotspot && bodyRegionPinned) hideBodyRegionTooltip();
      else showBodyRegionTooltip(hotspot, true);
    } else if (!e.target.closest("#bodyRegionTooltip")) hideBodyRegionTooltip();
  });
  document.addEventListener("keydown", (e) => {
    if(e.key==="Enter" && reportEditInfo(e.target)) {e.preventDefault();commitReportControl(e.target);return;}
    if (e.key === "Escape" && tooltipAnchor) {
      tooltipDismissed=tooltipAnchor;hideTooltip();e.preventDefault();return;
    }
    bodyTouchInteraction = false;
    if (
      e.target.type === "number" &&
      (e.target.dataset.path || reportEditInfo(e.target)) &&
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "a"
    )
      rawNumbers.set(e.target, {
        value: e.target.value || rawNumbers.get(e.target)?.value || "",
        selected: true,
      });
    if (
      e.key === "Enter" &&
      creation?.step === "profile" &&
      e.target.closest("#creationProfileStep") &&
      e.target.tagName !== "TEXTAREA"
    ) {
      e.preventDefault();
      creationNext();
      return;
    }
    if (e.key === "Escape" && bodyRegionAnchor) {
      const anchor = bodyRegionAnchor;
      if ($("bodyRegionTooltip").contains(document.activeElement)) anchor.focus();
      hideBodyRegionTooltip();
      e.preventDefault(); return;
    }
    const hotspot = e.target.closest("[data-body-detail]");
    if (hotspot && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      showBodyRegionTooltip(hotspot, true);
      $("bodyRegionTooltip").focus({preventScroll:true});
      return;
    }
    if (
      e.key === "Escape" &&
      document.body.classList.contains("sidebar-open")
    ) {
      toggleSidebar(false);
      return;
    }
    const drawer = document.body.classList.contains("sidebar-open")
      ? $("sidebar")
      : null;
    const open =
      [...document.querySelectorAll(".modal-backdrop.show")].at(-1) || drawer;
    if (!open) return;
    if (e.key === "Escape") {
      close(open.id);
      return;
    }
    if (e.key === "Tab") {
      const els = [
          ...open.querySelectorAll("button,input,select,textarea,[tabindex]"),
        ].filter((x) => !x.disabled && x.offsetParent),
        first = els[0],
        last = els.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        last?.focus();
        e.preventDefault();
      } else if (!e.shiftKey && document.activeElement === last) {
        first?.focus();
        e.preventDefault();
      }
    }
  });
  document.addEventListener("focusin", (e) => {
    const region = e.target.closest("[data-body-detail]");
    if (region) { if (!bodyTouchInteraction) showBodyRegionTooltip(region); }
    else if (!e.target.closest("#bodyRegionTooltip")) hideBodyRegionTooltip();
    const tipTarget=e.target.closest("[data-tooltip]");
    if(!region&&tipTarget){tooltipDismissed=null;showTooltip(tipTarget,tipTarget.dataset.tooltip);}
    else hideTooltip();
    if (
      e.target.type === "number" &&
      e.target.dataset.path &&
      !e.target.validity.badInput
    )
      rawNumbers.set(e.target, { value: e.target.value, selected: false });
  });
  document.addEventListener("focusout", () => {scheduleBodyRegionHide();hideTooltip();tooltipDismissed=null;});
  document.addEventListener("pointerdown", (e) => {
    // Touch synthesizes focus and mouse events before click. Opening here would
    // move the click target under the finger, so touch opens only on click.
    bodyTouchInteraction = e.pointerType === "touch";
    if (athleteChooserOpen && !e.target.closest(".athlete-combobox")) closeAthleteChooser();
  }, true);
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || bodyTouchInteraction) return;
    const region = e.target.closest("[data-body-detail]");
    if (region && (!bodyRegionPinned || bodyRegionAnchor === region)) showBodyRegionTooltip(region);
    if (e.target.closest("#bodyRegionTooltip")) clearTimeout(bodyRegionHideTimer);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.target.closest("[data-body-detail],#bodyRegionTooltip") && !e.relatedTarget?.closest?.("[data-body-detail],#bodyRegionTooltip")) scheduleBodyRegionHide();
    const target=e.target.closest("[data-tooltip],[data-lvp-series]");
    if(target&&!target.contains(e.relatedTarget)){hideTooltip();tooltipDismissed=null;}
  });
  window.addEventListener("resize", positionBodyRegionTooltip);
  window.addEventListener("scroll", positionBodyRegionTooltip, {passive:true});
  document.addEventListener("beforeinput", (e) => {
    const t = e.target;
    if (t.type !== "number" || (!t.dataset.path && !reportEditInfo(t))) return;
    const prior = rawNumbers.get(t) || { value: t.value, selected: false };
    let value = prior.selected ? "" : prior.value;
    if (e.inputType?.startsWith("insert"))
      value += e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
    else if (e.inputType?.startsWith("delete"))
      value = prior.selected ? "" : value.slice(0, -1);
    rawNumbers.set(t, { value, selected: false });
  });
  document.addEventListener("pointermove", (e) => {
    if (e.target.closest("[data-body-detail],#bodyRegionTooltip")) {
      hideTooltip();
      return;
    }
    const hit = e.target.closest("[data-lvp-series]"),
      hover = hit ? V.lvpHover(hit, e) : null,
      el = e.target.closest("[data-tooltip]");
    let text;
    if (hover) {
      text =
        hover.label +
        " · " +
        hover.metric +
        "\n负荷 " +
        F(hover.load, 1) +
        " kg · 速度 " +
        F(hover.velocity, 3) +
        " m/s\n" +
        (hover.zone || "未配置素质区间") +
        (hover.supported ? "" : " · 外推");
    } else if (el) text = el.dataset.tooltip;
    else {
      hideTooltip();
      return;
    }
    showTooltip(hover?hit:el,text,e.clientX+12,e.clientY+12);
  });
  window.addEventListener("beforeunload", (event) => {
    saveEditor();saveEntrySession();
    const pendingEmpty=entrySession&&state&&!entrySession.savedIds.has(state.recordId)&&!window.RingsideEntrySession.hasManualData(entrySession,state);
    const management = window.RingsideManagement.desktopCloseStatus?.() || {};
    const unsaved=management.unsaved||management.busy||aiDirty||catalogEdit||unitChange||creation||libraryTransferActive||storageFailed||entrySessionStorageFailed||saveTimer||pendingSaves||(!pendingEmpty&&state&&recordBaselines.get(state.recordId)!==recordContent(state));
    if (unsaved) persist();
    if (job) job.controller.abort();
    if (unsaved) { event.preventDefault(); event.returnValue=""; }
  });

  window.addEventListener(
    "scroll",
    () => {
      if (ui.mode !== "report") return;
      if (scrollFrame === null)
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = null;
          updateScrollNav();
        });
      clearTimeout(uiSaveTimer);
      uiSaveTimer = setTimeout(() => {
        captureReportUI();
        rememberUI();
      }, 180);
    },
    { passive: true },
  );
  document.addEventListener(
    "toggle",
    (e) => {
      if(e.target.matches("#reportView details") && !reportViewOwned()) return;
      if(state && e.target.isConnected && e.target.matches("#reportView [data-capability-parameters]")) {
        if(reports.active()){if(captureReportUI())persist();rememberUI();return;}
        const key=e.target.dataset.capabilityParameters;
        if(["strength","reactive","speed","endurance"].includes(key) && state.views.capabilityExpanded?.[key]!==e.target.open) {
          (state.views.capabilityExpanded ||= {})[key]=e.target.open;changed(false);
        }
        return;
      }
      if (
        e.target.isConnected &&
        e.target.matches("#reportView .details-group,#reportView [data-raw-trials],#reportView [data-sprint-fvp-display-settings]")
      ) {
        ui.detailOpen[e.target.id] = e.target.open;
        const captured = captureReportUI();
        if(reports.active()&&captured)persist();
        rememberUI();
      }
    },
    true,
  );
  matchMedia("(max-width:1100px)").addEventListener("change", updateNavigationLayout);
  $("entryNav").addEventListener("toggle", e => {
    if (e.newState === "open") {
      const list = $("entryNav");
      (list.querySelector('[aria-current="page"]') || list.querySelector("button"))?.focus({preventScroll:true});
      revealProject();
    }
  });
  $("entryNav").addEventListener("click", e => {
    if (e.target.closest("button") && $("entryNav").matches(":popover-open")) $("entryNav").hidePopover();
  }, true);
  document.addEventListener("click", e => {
    const menu = $("entryExcelActions");
    if (menu.open && (!menu.contains(e.target) || e.target.closest("button"))) menu.open = false;
  });
  $("entryExcelActions").addEventListener("keydown", e => {
    if (e.key === "Escape") {
      e.currentTarget.open = false;
      e.currentTarget.querySelector("summary").focus();
    }
  });
  async function initializeApplication() {
    $("startupStatus").hidden = false;
    let restoreDataReturn=null,restoreDataTab="";
    try {
      await restore();
      window.RingsideManagement.init();
      await restoreEntrySession();
      try {
        const saved=JSON.parse(draftStorage.getItem(uiKey)||"null");
        if(saved){
          ui.sidebarCollapsed=!!saved.sidebarCollapsed;ui.lastViewed=saved.lastViewed||{};
          const object = value => value && typeof value === "object" && !Array.isArray(value);
          ui.records = Object.fromEntries(Object.entries(object(saved.records) ? saved.records : {}).filter(([,view]) => object(view)));
          if(state){
            const personal = ui.records[state.recordId] || (saved.recordId === state.recordId && !saved.longitudinal && !saved.horizontal && !saved.team ? saved : null);
            if(object(personal)){
              ui.reportScroll = Number.isFinite(personal.reportScroll) ? Math.max(0,personal.reportScroll) : 0;
              ui.detailOpen = object(personal.detailOpen) ? {...personal.detailOpen} : {};
              ui.records[state.recordId] = {reportScroll:ui.reportScroll,detailOpen:{...ui.detailOpen}};
            }
          }
          if(state&&saved.recordId===state.recordId&&saved.mode==="entry"){ui.mode="entry";entryTab=saved.entryTab||orderedEntryProjects()[0]?.id||"plan";entryReturn=saved.entryReturn?.mode==="management"?saved.entryReturn:null;}
          if(!initialHorizontal&&!initialLongitudinal&&!initialTeam){initialLongitudinal=saved.longitudinal;initialHorizontal=saved.horizontal;initialTeam=saved.team;}
          const pending=saved.reportDataReturn;
          if(saved.mode==="entry"&&object(pending)&&["team","horizontal","longitudinal"].includes(pending.kind)&&typeof pending.recordId==="string"&&pending.recordId&&typeof pending.athleteId==="string"&&pending.athleteId){
            const identity=pending.kind==="longitudinal"?object(pending.selection)&&typeof pending.selection.athleteId==="string"&&Array.isArray(pending.selection.recordIds)&&pending.selection.recordIds.length>1:typeof pending.reportId==="string"&&pending.reportId;
            if(identity){restoreDataReturn={...copy(pending),scroll:Number.isFinite(pending.scroll)?Math.max(0,pending.scroll):0};restoreDataTab=typeof saved.entryTab==="string"?saved.entryTab:"";initialTeam=pending.kind==="team"?{id:pending.reportId}:null;initialHorizontal=pending.kind==="horizontal"?{id:pending.reportId}:null;initialLongitudinal=pending.kind==="longitudinal"?pending.selection:null;}
          }
        }
      } catch {}
      if(initialLongitudinal){
        try{await longitudinal.restore(initialLongitudinal);if(ui.mode==="entry"&&entryTab!=="narrative")longitudinal.suspend();}
        catch(error){longitudinal.clear();toast(error.message);}
      }
      if(initialHorizontal){
        try{await horizontal.restore(initialHorizontal);if(ui.mode==="entry"&&entryTab!=="narrative")horizontal.suspend();}
        catch(error){horizontal.clear();toast(error.message);}
      }
      if(initialTeam){
        try{await team.restore(initialTeam);if(ui.mode==="entry"&&entryTab!=="narrative")team.suspend();}
        catch(error){team.clear();toast(error.message);}
      }
      if(restoreDataReturn){
        const controller=reportDataController(restoreDataReturn),athlete=library.athletes.find(person=>person.id===restoreDataReturn.athleteId&&!person.deletedAt),record=athlete?.records.find(item=>item.recordId===restoreDataReturn.recordId&&!item.deletedAt);
        if(athlete&&record){
          if(controller){reportDataReturn=restoreDataReturn;controller.suspend();}
          const options={edit:true,...(controller?{[restoreDataReturn.kind]:true}:{})};
          if(await switchRecord(athlete,record,options)){entryTab=restoreDataTab||orderedEntryProjects()[0]?.id||"plan";ui.returnMode="report";if(!controller)toast("原报告已不可用，已恢复来源测试的编辑。");}
          else{reportDataReturn=null;if(controller)await controller.resume();toast("未能恢复上次编辑，请重新打开来源测试。");}
        }else{reportDataReturn=null;ui.mode="report";toast("上次编辑的来源记录已不可用，已保留可打开的报告。");}
      }
      document.body.classList.toggle("sidebar-collapsed",ui.sidebarCollapsed);
      renderReport(false);if(ui.mode==="entry")renderEntry();renderWorkspace();
      updateNavigationLayout();
      $("startupStatus").hidden=true;
      return true;
    } catch(error) {
      $("startupStatus").textContent="无法打开资料库："+error.message+"。请保留本机资料，导出可用备份或重新打开后重试。";
      $("startupStatus").classList.add("notice");
      const recoverButton=document.createElement("button");recoverButton.className="btn small";recoverButton.textContent="导出迁移前原始资料";recoverButton.onclick=App.downloadPreMigration;$("startupStatus").append(recoverButton);
      if(lastRestorePayload&&!lastRestorePayload.rawText)stageRecovery(lastRestorePayload,error,"startup");
      console.error(error);
      return false;
    }
  }
  window.App.ready=initializeApplication();
  if(window.MotionBenchDesktop) window.App.ready.then(ready => { if(ready) loadDesktopUpdates(); });
  window.addEventListener("unload", () => desktopUpdateUnsubscribe?.());
  if(window.MotionBenchLocal)loadAISettings();
})();
