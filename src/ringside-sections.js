(function (root) {
  "use strict";
  const M = root.RingsideModel;

  // The stored narrative is still one rich-text field. Only its presentation
  // is split. An unlabeled paragraph, even one mentioning an exercise, stays
  // in the original position until its author moves it.
  // Use markup retained by the existing sanitizer, distinct from markdown's
  // h3 and the editor's ordinary headings. No new database field is required.
  const interpretation = "<h2><strong>数据解读</strong></h2>";
  const training = "<h2><strong>训练建议</strong></h2>";
  const source = value => editorHTML(typeof value === "string"
    ? value : value?.html || M.textToHTML(value?.text || ""));

  // Scan only the model's sanitized, attribute-free vocabulary. Tables, quotes
  // and lists are indivisible, so a column or an exercise cannot become a title.
  function blocks(html) {
    let offset = 0, depth = 0;
    const result = [];
    function emit(end) {
      if (end > offset) result.push(html.slice(offset, end));
      offset = end;
    }
    for (const match of html.matchAll(/<(\/?)(?:h[234]|p|table|blockquote|ol|ul)>/g)) {
      if (!match[1]) {
        if (depth++ === 0) emit(match.index);
      } else if (depth && --depth === 0) emit(match.index + match[0].length);
    }
    emit(html.length);
    return result;
  }

  function heading(line) {
    const name = M.htmlToText(line).replace(/^(?:#{1,6}\s*|[一二三四五六七八九十0-9]+[.．、)）]\s*)/, "")
      .replace(/^【(.+?)】$/, "$1").replace(/[：:]$/, "").trim();
    if (name === "数据解读") return {section:"interpretation", omit:true};
    if (name === "训练建议" || name === "干预建议") return {section:"training", omit:true};
    if (name === "主要发现") return {section:"interpretation"};
    if (/^(?:训练优先级|执行建议|训练安排|针对性训练建议|训练干预建议)$/.test(name)) return {section:"training"};
    // Only an explicit line prefix counts. Keep a hand-written inline label
    // together with the original formatting of its accompanying text.
    if (/^(?:训练建议|干预建议)[：:]/.test(name)) return {section:"training"};
    return null;
  }

  function fragments(block) {
    if (/^<(?:table|blockquote|ul|ol)>/.test(block)) {
      // textToHTML converts a numbered heading such as “2. 训练建议” to one li.
      const single = /^<ol><li>([^<]+)<\/li><\/ol>$/.exec(block);
      return [{html:block, ...(single && heading(single[1]))}];
    }
    const parts = block.split("<br>"), markers = parts.map(heading);
    if (parts.length === 1 || !markers.some(Boolean)) return [{html:block, ...markers[0]}];

    // A legacy plain-text draft can put both sections in a single paragraph.
    // Close and reopen inline formatting only at a real section break.
    const result = [], stack = [];
    let start = 0, prefix = "";
    for (let i = 0; i < parts.length; i++) {
      for (const tag of parts[i].matchAll(/<(\/?)([a-z0-9]+)>/g)) {
        if (tag[1]) stack.pop();
        else stack.push(tag[2]);
      }
      if (i + 1 < parts.length && !markers[i + 1] && !markers[i]?.omit) continue;
      const suffix = stack.slice().reverse().map(tag => "</" + tag + ">").join("");
      const html = prefix + parts.slice(start, i + 1).join("<br>") + suffix;
      result.push({html, lineBreak:start > 0 && !/^<(?:p|h[234])>/.test(block), ...markers[start]});
      prefix = stack.map(tag => "<" + tag + ">").join("");
      start = i + 1;
    }
    return result;
  }

  function split(value) {
    const html = source(value);
    // Our own saved boundary takes precedence over any subheadings the author
    // typed in either editor. Never infer a new boundary inside such content.
    if (html.startsWith(training)) return {interpretation:"", training:html.slice(training.length)};
    if (html.startsWith(interpretation)) {
      const boundary = html.indexOf(training);
      if (boundary >= 0) return {
        interpretation:html.slice(interpretation.length, boundary).replace(/\n$/, ""),
        training:html.slice(boundary + training.length)
      };
      return {interpretation:html.slice(interpretation.length), training:""};
    }
    const result = {interpretation:"", training:""};
    let section = "interpretation", period = "";
    const parts = blocks(html).flatMap(fragments);
    const explicitTraining = parts.some(p => p.omit && p.section === "training");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      // Old longitudinal drafts repeat “date / findings / priorities” per test.
      // Carry that same date to the second section to avoid mixing time points.
      if (/^<h3>\d{4}-\d\d-\d\d<\/h3>$/.test(part.html) && parts[i + 1]?.section === "interpretation") {
        section = "interpretation";
        period = part.html;
      }
      if (part.section && (part.omit || !explicitTraining)) section = part.section;
      if (section === "training" && period) {
        result.training += period;
        period = "";
      }
      if (!part.omit) {
        if (part.lineBreak && result[section]) result[section] += "<br>";
        result[section] += part.html;
      }
    }
    return result;
  }

  function editorHTML(value) {
    // Chromium may use a div for each line entered with Return. A div is not
    // in the model's allowlist, so translate it before removing editor markup.
    if (/<div\b/i.test(value) && root.document?.createElement) {
      const template = root.document.createElement("template");
      template.innerHTML = value;
      for (const div of template.content.querySelectorAll("div")) {
        if (div.querySelector("div,p,h2,h3,h4,table,blockquote,ol,ul")) continue;
        const p = root.document.createElement("p");
        p.append(...div.childNodes);
        div.replaceWith(p);
      }
      // After the first Return, Chromium leaves the first line as unwrapped
      // text. Make its boundary survive the model's plain-text export too.
      const firstBlock = [...template.content.children].find(el => el.tagName === "P");
      if (firstBlock?.previousSibling) {
        const line = root.document.createElement("p");
        while (firstBlock.previousSibling && !/^(P|H[234]|BLOCKQUOTE|UL|OL|TABLE)$/.test(firstBlock.previousSibling.nodeName))
          line.prepend(firstBlock.previousSibling);
        if (line.childNodes.length) firstBlock.before(line);
      }
      value = template.innerHTML;
    }
    return M.sanitizeHTML(value);
  }

  function merge(interpretationHtml, trainingHtml, original) {
    const first = editorHTML(interpretationHtml), second = editorHTML(trainingHtml);
    const prior = split(original);
    if (first === prior.interpretation && second === prior.training) {
      const html = source(original);
      return {html, text:original?.text ?? M.htmlToText(html)};
    }
    const hasFirst = !!M.htmlToText(first), hasSecond = !!M.htmlToText(second);
    let html = hasFirst ? first : "";
    if (hasSecond) html = (hasFirst ? interpretation + first + "\n" : "") + training + second;
    // Keep a manually placed subheading (e.g. “训练优先级”) in the first
    // editor even after the last line in the second editor was removed.
    else if (hasFirst && split(first).interpretation !== first) html = interpretation + first;
    return {html, text:M.htmlToText(html)};
  }
  root.MBSections = Object.freeze({split, merge});
})(typeof window !== "undefined" ? window : globalThis);
