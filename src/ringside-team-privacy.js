(function (root) {
  "use strict";

  // One request owns one roster map. Only the anonymized facts may leave this
  // scope through the request payload. Keep all retry messages anonymized too.
  const token = number => `【队员${String(number).padStart(2, "0")}】`;
  const profileFields = ["sex", "age", "sport", "dominantHand", "sportLevel", "experienceYears", "position"];
  const omit = new Set(["birthDate", "birthday", "dateOfBirth", "dob", "injuryHistory", "phone", "email",
    "record", "recordId", "recordIds", "sourceFingerprint", "fingerprint", "groupId", "profileId",
    "batch", "detailOpen", "reportScroll", "reportTitle"]);
  const literal = value => value.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");

  function prepare(facts) {
    if (facts?.type !== "team-report" || (facts.configuration?.analysisMode && facts.configuration.analysisMode !== "single"))
      return {data: facts, restore: text => text};
    if (!Array.isArray(facts.people) || !facts.people.length) throw Error("团队报告缺少名单，无法生成 AI 建议。");

    const byId = new Map(), byName = new Map(), display = new Map();
    const people = facts.people.map((person, index) => {
      const id = person.athleteId ?? person.id;
      if (id == null || id === "" || byId.has(id)) throw Error("请先核对团队名单中的运动员编号。");
      const alias = token(index+1);
      byId.set(id, alias);
      const name = String(person.name || person.athlete?.name || alias).replace(/[\r\n\t]/g, " ").trim();
      for (const source of [name, person.athlete?.name, person.label]) {
        if (typeof source !== "string" || !source.trim()) continue;
        const value = source.trim();
        byName.set(value, byName.has(value) && byName.get(value) !== alias ? "【同名队员】" : alias);
      }
      const athlete = Object.fromEntries(profileFields.filter(k => person.athlete?.[k] != null)
        .map(k => [k, person.athlete[k]]));
      return {athleteId:id, memberNumber:index+1, name, athlete, date:person.date, missing:!!person.missing};
    });
    for (const person of people) {
      const alias = byId.get(person.athleteId);
      display.set(alias, byName.get(person.name) === "【同名队员】"
        ? `${person.name}（名单第 ${person.memberNumber} 位）` : person.name || alias);
    }

    // Numeric identifiers and short symbols are mapped only in identity fields.
    // A global search for "1", "A", "N" or "kg" would corrupt the measurements.
    const units = new Set(["kgf", "min", "公斤", "千克", "厘米", "毫秒", "分钟", "千米", "公里"]);
    for (const project of [...(facts.projects || []), ...(facts.capability?.cards || [])])
      for (const metric of project.metrics || []) units.add(metric.unit);
    const names = [...byName.keys()].filter(name => !units.has(name) &&
      (name.length > 1 && /\p{Script=Han}/u.test(name) ||
      /\p{L}{3,}/u.test(name) && !/^[A-Z\d./%-]{1,4}$/.test(name)))
      .sort((a,b) => b.length-a.length);
    const matcher = names.length ? new RegExp(names.map(name =>
      /\p{Script=Han}/u.test(name) ? literal(name) : "(?<![A-Za-z])" + literal(name) + "(?![A-Za-z])"
    ).join("|"), "gu") : null;
    const hideName = text => matcher ? text.replace(matcher, name => byName.get(name)) : text;
    const member = id => byId.get(id) || "【未匹配队员】";
    function sanitize(value, key) {
      if (Array.isArray(value)) {
        if (key === "athleteIds" || key === "overviewAthleteIds") return value.map(member);
        return value.map(item => sanitize(item, key));
      }
      if (typeof value === "string") {
        if (/(?:Id|Key|Unit)$/.test(key) || ["id", "key", "unit", "rawValue", "value", "date"].includes(key)) return value;
        return hideName(value);
      }
      if (!value || typeof value !== "object") return value;
      const alias = value.athleteId != null ? member(value.athleteId) : null;
      const entries = [];
      for (const [field, child] of Object.entries(value)) {
        if (omit.has(field)) continue;
        if (alias && (["athleteId", "name", "label"].includes(field) || field === "id" && child === value.athleteId))
          entries.push([field, alias]);
        else entries.push([field, sanitize(child, field)]);
      }
      return Object.fromEntries(entries);
    }
    const config = facts.configuration || {};
    const data = sanitize({...facts, people, profile:facts.profile ? {revision:facts.profile.revision} : null,
      configuration:{analysisMode:"single", mode:config.mode, window:config.window, participants:config.participants}});
    return {
      data,
      restore(text) {
        return String(text).replace(/【队员\d+】/g, value => display.get(value) || value);
      }
    };
  }

  root.MBTeamPrivacy = Object.freeze({prepare});
})(typeof window !== "undefined" ? window : globalThis);
