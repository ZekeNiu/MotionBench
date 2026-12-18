"use strict";
// Keep the archived 2.29.2 markup, chart engine, layout rules and fixtures.
// Compare the two renderers in the same frame and typography so the legacy
// sidebar width and font metrics don't change the available chart area.
module.exports = page => page.addStyleTag({content:`
  :root {
    --ink:#20272e; --muted:#53616b; --accent:#08675f; --blue:var(--accent); --blue-soft:#dff3ee;
    --bg:#f3f6f9; --surface-soft:#f7f9fb; --line:#e1e7ec; --sidebar:224px; --ui-font-note:13px;
    --font-sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC","Source Han Sans SC",DengXian,sans-serif;
    --radius-panel:16px; --shadow-panel:0 4px 18px #21354707,0 1px 3px #21354705;
  }
  body { font:15px/1.6 var(--font-sans); font-variant-numeric:tabular-nums; }
  .workspace .topbar { height:60px; min-height:0; }
  #reportView svg text { font-family:var(--font-sans); }
  #reportView .section-title h2 { font-size:20px; letter-spacing:normal; }
  #reportView .section-number { background:#e8eef5; color:#34495e; font-size:14px; line-height:1; align-self:center; }
  #reportView :is(.micro-head h3, .athlete-summary dd) { font-size:14px; }
  #reportView .athlete-summary .micro-value { font-size:20px; }
  #reportView :is(.micro-card p, .micro-card a, .athlete-summary dt, .screen-item p,
      .card-head p, .card-foot, .aux-label, .aux-data, .test-title p) { font-size:13px; }
  #reportView .screen-items > a {
    display:inline-flex; align-items:center; min-height:28px; width:fit-content;
    color:var(--accent); font-size:13px!important; text-underline-offset:3px;
  }
  #reportView .test-title h4 { font-size:16px; }
  #reportView .aux-metrics { border-top:0; padding-top:0; }
  #reportView thead th { color:#394958; background:#f1f4f7; }
  #reportView td:where(:not(.red,.green,.amber,.gray)) { color:var(--ink); }
`});
