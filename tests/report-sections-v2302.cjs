"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const scripts = ["calc", "fvp", "cpet-reference", "definitions", "tests", "scoring",
  "model", "pairing", "assessment", "interventions", "sections"].map(
    name => path.resolve(__dirname, "../src/ringside-" + name + ".js"));
const ctx = vm.createContext({crypto:require("node:crypto").webcrypto, console, Intl});
ctx.window = ctx;
for (const file of scripts) vm.runInContext(fs.readFileSync(file, "utf8"), ctx, {filename:file});
const {RingsideModel:M, MBSections:S} = ctx;

function expect(value, interpretation, training) {
  const before = JSON.stringify(value), split = S.split(value);
  assert.equal(split.interpretation, interpretation);
  assert.equal(split.training, training);
  const saved = S.merge(interpretation, training, value);
  assert.equal(JSON.stringify(value), before);
  if (value?.html) assert.equal(saved.html, value.html);
  if (value?.text) assert.equal(saved.text, value.text);
  return saved;
}

const table = "<table><thead><tr><th>训练建议</th></tr></thead><tbody><tr><td>原文</td></tr></tbody></table>";
const findings = "<p>跳跃高度 <strong>41.0 cm</strong>，左侧 &lt; 右侧。</p>";
const advice = "<ul><li><b>分腿蹲</b>，每侧 3 组。</li><li>组间休息 90 秒。</li></ul>";
expect({}, "", "");
expect({text:"教练原稿\n不改  原有空格。"}, "<p>教练原稿<br>不改  原有空格。</p>", "");
expect({html:findings + table + "<p>这里的训练建议：待讨论。</p>"}, findings + table + "<p>这里的训练建议：待讨论。</p>", "");
expect({html:"<h3>数据解读</h3>" + findings + "<h3>干预建议</h3>" + advice,
  text:"原稿保留  空格和换行\n\n", revision:3}, findings, advice);
expect({text:"## 数据解读\n跳跃高度 44 cm。\n## 训练建议\n- 分腿蹲\n- 提踵"},
  "<p>跳跃高度 44 cm。</p>", "<ul><li>分腿蹲</li><li>提踵</li></ul>");
expect({text:"【数据解读】\n重点。\n【训练建议】\n动作。"}, "<p>重点。</p>", "<p>动作。</p>");
expect({text:"数据解读\n重点。\n训练建议：\n动作。"}, "<p>重点。</p>", "<p>动作。</p>");
expect({text:"一、数据解读\n重点。\n二、训练建议\n动作。"}, "<p>重点。</p>", "<p>动作。</p>");
expect({text:"1. 数据解读\n重点。\n2. 训练建议\n动作。"}, "<p>重点。</p>", "<p>动作。</p>");
expect({html:"<p><strong>变化<br>训练建议<br>侧向移动</strong></p>"},
  "<p><strong>变化</strong></p>", "<p><strong>侧向移动</strong></p>");
expect({html:"<blockquote><p>训练建议</p></blockquote>" + table}, "<blockquote><p>训练建议</p></blockquote>" + table, "");
expect({html:"<p>解读</p><h3>执行建议</h3><p>保持。</p>"}, "<p>解读</p>", "<h3>执行建议</h3><p>保持。</p>");
expect({html:"<h2>数据解读</h2><h3>训练优先级</h3>" + findings + "<h3>训练建议</h3><h4>主要发现</h4>" + advice},
  "<h3>训练优先级</h3>" + findings, "<h4>主要发现</h4>" + advice);
expect({html:"主要发现<br>重点。<br>训练优先级<br>动作。<br>执行建议<br>时机。"},
  "主要发现<br>重点。", "训练优先级<br>动作。<br>执行建议<br>时机。");
expect({text:"## 2026-01-03\n【主要发现】\n甲\n【训练优先级】\n乙\n## 2026-03-02\n【主要发现】\n丙\n【执行建议】\n丁"},
  "<h3>2026-01-03</h3><h3>主要发现</h3><p>甲</p><h3>2026-03-02</h3><h3>主要发现</h3><p>丙</p>",
  "<h3>2026-01-03</h3><h3>训练优先级</h3><p>乙</p><h3>2026-03-02</h3><h3>执行建议</h3><p>丁</p>");
const local = S.split({text:M.localText(M.sampleRecord())});
assert.ok(M.htmlToText(local.interpretation) && M.htmlToText(local.training));
assert.doesNotMatch(local.interpretation, /训练优先级|执行建议/);
assert.doesNotMatch(local.training, /主要发现/);
console.log("PASS historical HTML, Markdown, offline, period grouping, no change on read");

const first = "<h3>训练优先级</h3>" + findings + table, second = "<h3>主要发现</h3>" + advice;
const both = expect(S.merge(first, second), first, second);
const only = expect(S.merge("", second, both), "", second);
assert.doesNotMatch(only.text, /数据解读/);
const cleared = expect(S.merge(first, "<p><br></p>", both), first, "");
assert.doesNotMatch(cleared.text, /训练建议\n主要发现/);
assert.doesNotMatch(cleared.html, /<h2>(?:<strong>)?训练建议/);
assert.equal(S.merge(findings, "", both).html, findings);
const named = "<h2>训练建议</h2>" + findings;
expect(S.merge(named, second), named, second);
expect(S.merge(named, ""), named, "");
assert.equal(S.merge("", "<br>", cleared).html, "");
assert.equal(S.merge("教练原稿", "").text, "教练原稿");
assert.equal(S.merge("原判断", "动作").text, "数据解读\n原判断\n训练建议\n动作");
const saved = S.merge(findings, advice);
const mod = S.merge(findings, "<p>改后建议</p>", saved);
expect(mod, findings, "<p>改后建议</p>");
const persisted = JSON.parse(JSON.stringify(both));
persisted.html = M.sanitizeHTML(persisted.html);
persisted.text = M.htmlToText(persisted.html);
expect(persisted, first, second);
const dirty = S.split('<script>bad()</script><h3>训练建议</h3><b onclick="bad()">正文</b>');
assert.equal(dirty.training, "<b>正文</b>");
assert.equal(dirty.interpretation, "");
console.log("PASS both editors, one-sided edits, clearing, saving, reloading and sanitization");

async function browserTest() {
  const {chromium} = require("./helpers/playwright.cjs");
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage();
    for (const file of scripts) await page.addScriptTag({path:file});
    const result = await page.evaluate(({first,second}) => {
      const saved = MBSections.merge(first,second);
      saved.html = RingsideModel.sanitizeHTML(saved.html);
      saved.text = RingsideModel.htmlToText(saved.html);
      const plain = MBSections.merge("第一段<div>第二段</div>", "<div>第一项</div><div>第二项</div>");
      const sections = MBSections.split(plain);
      return {reopen:MBSections.split(saved), plain:sections, text:plain.text,
        empty:MBSections.split(MBSections.merge("<br>", "<p>动作</p>", saved))};
    }, {first,second});
    assert.deepEqual(result.reopen,{interpretation:first,training:second});
    assert.deepEqual(result.plain,{interpretation:"<p>第一段</p><p>第二段</p>",training:"<p>第一项</p><p>第二项</p>"});
    assert.match(result.text, /第一段\n第二段/);
    assert.deepEqual(result.empty,{interpretation:"",training:"<p>动作</p>"});
    console.log("PASS Chrome editor paragraphs and independent section round trips");
  } finally { await browser.close(); }
}
if (process.argv.includes("--chrome")) browserTest().catch(error => {console.error(error);process.exitCode=1;});
