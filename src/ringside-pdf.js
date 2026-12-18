(function (root) {
  "use strict";

  // The export owns a static DOM clone. It never reads or changes App state.
  const MM = 96 / 25.4;
  const PAGE = {
    width: 210,
    height: 297,
    marginX: 12,
    marginY: 13,
    bodyHeight: 254,
    scale: 3,
  };
  const FONT = root.RingsideReportAppearance?.fontFamily || "DengXian, sans-serif";
  let lastDiagnostics = null;
  const CSS = `
    .ringside-pdf-stage{position:fixed!important;left:-20000px!important;top:0!important;width:210mm!important;z-index:-100!important;pointer-events:none!important;background:#fff!important;}
    .ringside-pdf-document{--ink:#232427;--muted:#63656b;--line:#e7e7ea;--surface-soft:#f7f7f8;--accent:#303238;font:13.333px/1.65 ${FONT}!important;font-variant-numeric:tabular-nums;color:var(--ink)!important;background:#fff!important;box-sizing:border-box!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document *{box-sizing:border-box;}
    .ringside-pdf-source{width:186mm!important;padding:0!important;margin:0!important;max-width:none!important;display:block!important;}
    .ringside-pdf-source .details-group,.ringside-pdf-source .quality-group,.ringside-pdf-source .test-block,.ringside-pdf-source .lvp-card{padding:0!important;margin:0!important;border:0!important;}
    .ringside-pdf-document h1{font-size:25px!important;font-weight:650!important;line-height:1.4!important;letter-spacing:normal!important;margin:0!important;}
    .ringside-pdf-document h2{font-size:21px!important;line-height:1.4!important;font-weight:600!important;}
    .ringside-pdf-document h3{font-size:16px!important;line-height:1.5!important;font-weight:600!important;}
    .ringside-pdf-document h4{font-size:13px!important;line-height:1.5!important;font-weight:650!important;}
    .ringside-pdf-document p{margin:0 0 9px!important;}
    .ringside-pdf-document .hero{display:block!important;margin:0!important;padding:0 0 8px!important;}
    .ringside-pdf-document .hero-sub{display:flex!important;flex-wrap:wrap!important;gap:11px!important;font-size:12px!important;line-height:1.7!important;margin-top:7px!important;}
    .ringside-pdf-document .hero-sub span+span:before{content:'·'!important;margin-right:11px!important;color:var(--muted)!important;}
    .ringside-pdf-document .section-heading{padding:8px 0!important;margin:0!important;border-bottom:1px solid var(--line)!important;display:block!important;background:none!important;}
    .ringside-pdf-document .section-title{display:flex!important;align-items:center!important;gap:9px!important;}
    .ringside-pdf-document .section-title>div{min-width:0!important;}
    .ringside-pdf-document .section-number{display:inline-block!important;flex:none!important;width:auto!important;height:auto!important;padding:0!important;margin:0!important;font-size:16px!important;font-weight:500!important;line-height:1!important;color:var(--muted)!important;background:none!important;border:0!important;}
    .ringside-pdf-document .section-heading p,.ringside-pdf-document .test-title p{font-size:12px!important;line-height:var(--leading-body,1.6)!important;margin:4px 0 0!important;color:var(--muted)!important;}
    .ringside-pdf-document .quality-heading,.ringside-pdf-document .pdf-group-heading{display:block!important;padding:6px 0 2px!important;margin:0!important;border:0!important;background:none!important;color:var(--ink)!important;font-size:18px!important;font-weight:650!important;line-height:var(--leading-control,1.4)!important;}
    .ringside-pdf-document .quality-heading h3,.ringside-pdf-document .pdf-group-heading h3{margin:0!important;font-size:16px!important;font-weight:600!important;line-height:var(--leading-control,1.4)!important;color:var(--ink)!important;}
    .ringside-pdf-document .quality-heading p,.ringside-pdf-document .pdf-group-heading span{font-size:12px!important;color:var(--muted)!important;font-weight:400!important;}
    .ringside-pdf-document .pdf-group-heading>span{display:inline!important;margin-left:10px!important;}
    .ringside-pdf-document .test-title{display:block!important;padding:4px 0!important;margin:0!important;}
    .ringside-pdf-document .test-title h4,.ringside-pdf-document .raw-action-title{font-size:14px!important;line-height:var(--leading-table,1.5)!important;font-weight:600!important;margin:0!important;color:var(--ink)!important;}
    .ringside-pdf-document .test-title .test-notice{color:var(--ink)!important;}
    .ringside-pdf-document .raw-condition-title{font-size:13px!important;line-height:var(--leading-table,1.5)!important;margin:0!important;}
    .ringside-pdf-document .card{background:#fff!important;border:1px solid var(--line)!important;box-shadow:none!important;border-radius:8px!important;overflow:visible!important;}
    .ringside-pdf-document .micro-cards{display:flex!important;gap:9px!important;margin:0!important;}
    .ringside-pdf-document .micro-card{border:1px solid var(--line)!important;flex:1!important;min-width:0!important;min-height:102px!important;padding:11px!important;border-radius:8px!important;background:#fff!important;box-shadow:none!important;}
    .ringside-pdf-document .micro-head{display:block!important;margin:0 0 6px!important;}
    .ringside-pdf-document .micro-head h3{font-size:12px!important;}
    .ringside-pdf-document .micro-value{font-size:26px!important;line-height:1.35!important;}
    .ringside-pdf-document .micro-value.text{font-size:14px!important;}
    .ringside-pdf-document .micro-card p,.ringside-pdf-document .micro-card a{font-size:11px!important;line-height:1.65!important;color:var(--muted)!important;}
    .ringside-pdf-document .athlete-summary .micro-value{font-size:16px!important;line-height:1.4!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document .athlete-summary dl{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:5px 7px!important;margin:7px 0 0!important;}
    .ringside-pdf-document .athlete-summary dt{font-size:9px!important;color:var(--muted)!important;line-height:1.4!important;}
    .ringside-pdf-document .athlete-summary dd{font-size:11px!important;line-height:1.45!important;margin:0!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document .stat-side,.ringside-pdf-document .stat-load{min-height:32px;}
    .ringside-pdf-document .with-repeat-columns td{padding-block:6px!important;}
    .ringside-pdf-document .imtp-results{table-layout:fixed!important;width:100%!important;}
    .ringside-pdf-document .imtp-results .metric-meta{font-size:9px!important;line-height:1.45!important;}
    .ringside-pdf-document .speed-reference-table td{font-size:10px!important;line-height:1.5!important;}
    .ringside-pdf-document .speed-reference-table .speed-goal{margin-bottom:6px!important;}
    .ringside-pdf-document .speed-reference-table .speed-time{white-space:normal!important;}
    .ringside-pdf-document .speed-reference-table .speed-personal>span,.ringside-pdf-document .speed-reference-table .speed-work-rest>span{font-size:9px!important;}
    .ringside-pdf-document .summary-grid{display:flex!important;gap:12px!important;align-items:stretch!important;}
    .ringside-pdf-document .summary-grid>.card{width:calc(50% - 6px)!important;flex:1!important;min-width:0!important;}
    .ringside-pdf-document .card-head{display:block!important;padding:12px 12px 6px!important;}
    .ringside-pdf-document .card-head h3{font-size:14px!important;}
    .ringside-pdf-document .card-head p{font-size:11px!important;line-height:1.6!important;}
    .ringside-pdf-document .screen-layout{display:flex!important;align-items:center!important;gap:6px!important;min-height:0!important;height:auto!important;padding:5px 9px 8px!important;}
    .ringside-pdf-document .body-art{width:53%!important;flex:0 0 53%!important;min-width:0!important;}
    .ringside-pdf-document .body-art svg,.ringside-pdf-document .body-art img{width:100%!important;height:315px!important;max-height:none!important;object-fit:contain!important;}
    .ringside-pdf-document .body-art img{width:auto!important;max-width:100%!important;margin:0 auto!important;}
    .ringside-pdf-document .screen-items{width:47%!important;flex:1!important;padding:0!important;gap:7px!important;}
    .ringside-pdf-document .screen-item{padding:0 0 7px!important;}
    .ringside-pdf-document .screen-item h4{font-size:12px!important;line-height:1.5!important;margin:3px 0!important;}
    .ringside-pdf-document .screen-item p{font-size:11px!important;line-height:1.6!important;margin:0!important;}
    .ringside-pdf-document .performance-layout{display:block!important;min-height:0!important;height:auto!important;padding:5px 9px 8px!important;}
    .ringside-pdf-document .radar svg,.ringside-pdf-document .radar img{width:100%!important;height:auto!important;max-height:none!important;}
    .ringside-pdf-document .aux-metrics{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px 14px!important;border-top:0!important;padding-top:0!important;margin:8px 0 0!important;}
    .ringside-pdf-document .aux-metric{flex:1!important;min-width:0!important;font-size:10px!important;padding-left:6px!important;}
    .ringside-pdf-document .aux-metric strong{font-size:16px!important;}
    .ringside-pdf-document .aux-metric .aux-judgment{font-size:10px!important;line-height:1.65!important;}
    .ringside-pdf-document .aux-metric .aux-data{font-size:9px!important;line-height:1.5!important;margin-top:5px!important;}
    .ringside-pdf-document .card-foot{padding:8px 9px!important;font-size:10px!important;line-height:1.6!important;background:#fff!important;}
    .ringside-pdf-document .legend{gap:6px!important;font-size:10px!important;}
    .ringside-pdf-document .pill{font-size:11px!important;line-height:1.5!important;padding:2px 5px!important;white-space:normal!important;}
    .ringside-pdf-document .iso-status{max-width:100%!important;white-space:nowrap!important;}
    .ringside-pdf-document .chart-wrap{display:block!important;padding:7px 0!important;margin:0!important;max-width:none!important;min-width:0!important;}
    .ringside-pdf-document svg{max-width:100%!important;max-height:none!important;width:100%!important;height:auto!important;}
    .ringside-pdf-document .chart-wrap>img,.ringside-pdf-document .iso-charts>img{display:block!important;margin:0 auto!important;max-width:100%!important;height:auto!important;}
    .ringside-pdf-document [data-pdf-pair]{display:grid!important;grid-template-columns:minmax(0,44fr) minmax(0,56fr)!important;gap:16px!important;align-items:start!important;}
    .ringside-pdf-document [data-pdf-pair].wide-results{grid-template-columns:minmax(0,1fr)!important;}
    .ringside-pdf-source .fvp-analysis-stack{display:block!important;margin:0!important;}
    .ringside-pdf-source .fvp-analysis-card{padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;container-type:normal!important;}
    .ringside-pdf-document .fvp-analysis-heading{margin:0!important;}
    .ringside-pdf-document .fvp-result-table,.ringside-pdf-document .fvp-scenario-table{width:100%!important;min-width:0!important;font-size:10px!important;table-layout:fixed!important;}
    .ringside-pdf-document .fvp-result-table th,.ringside-pdf-document .fvp-result-table td,.ringside-pdf-document .fvp-scenario-table th,.ringside-pdf-document .fvp-scenario-table td{padding:7px 5px!important;line-height:1.55!important;}
    .ringside-pdf-document .fvp-result-table .fvp-unit{font-size:9px!important;}
    .ringside-pdf-document .fvp-core-judgment{padding-top:8px!important;}
    .ringside-pdf-document .fvp-core-judgment p{font-size:11px!important;margin:0 0 5px!important;}
    .ringside-pdf-document .fvp-core-judgment strong{font-size:19px!important;}
    .ringside-pdf-document .fvp-method,.ringside-pdf-document .fvp-table-note{font-size:10px!important;line-height:1.6!important;}
    .ringside-pdf-document .fvp-load-table,.ringside-pdf-document .fvp-raw-trials table{min-width:0!important;width:100%!important;font-size:10px!important;}
    .ringside-pdf-document .jump-detail table{table-layout:auto!important;}
    .ringside-pdf-document .capability-row{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important;align-items:stretch!important;}
    .ringside-pdf-document .capability-card{width:100%!important;min-width:0!important;padding:16px!important;border:1px solid var(--line)!important;border-radius:10px!important;background:#fff!important;box-shadow:none!important;}
    .ringside-pdf-document .capability-title{font-size:15px!important;margin:0 0 15px!important;line-height:1.5!important;}
    .ringside-pdf-document .capability-metric{margin:0!important;padding:11px 0!important;}
    .ringside-pdf-document .capability-metric:first-child{padding-top:0!important;}
    .ringside-pdf-document .capability-metric:last-child{padding-bottom:0!important;}
    .ringside-pdf-document .capability-metric-head{gap:10px!important;}
    .ringside-pdf-document .capability-metric-head h4{font-size:11px!important;font-weight:500!important;line-height:1.6!important;}
    .ringside-pdf-document .capability-value{font-size:20px!important;line-height:1.35!important;margin:0!important;}
    .ringside-pdf-document .capability-value small{font-size:9px!important;}
    .ringside-pdf-document .capability-judgment{font-size:11px!important;line-height:1.7!important;margin:6px 0 0!important;}
    .ringside-pdf-document .capability-components{font-size:10px!important;margin-top:7px!important;}
    .ringside-pdf-document .capability-components>summary{font-size:10px!important;}
    .ringside-pdf-document .capability-components>summary::after{content:none!important;}
    .ringside-pdf-document .capability-components dd small{font-size:9px!important;}
    .ringside-pdf-document .capability-targets{margin:8px 0 0!important;font-size:10px!important;line-height:1.7!important;}
    .ringside-pdf-document .capability-targets p{margin:3px 0 0!important;}
    .ringside-pdf-document .capability-conclusion-text{margin:0!important;}
    .ringside-pdf-document .capability-conclusion{font-size:12px!important;margin:0 0 14px!important;padding:10px 12px!important;}
    .ringside-pdf-document .capability-progress{font-size:9px!important;margin-top:6px!important;line-height:1.6!important;}
    .ringside-pdf-document .capability-progress-track{height:3px!important;margin-top:4px!important;}
    .ringside-pdf-document .capability-primary .capability-value{font-size:23px!important;}
    .ringside-pdf-document .capability-secondary .capability-value{font-size:17px!important;}
    .ringside-pdf-document .idsi-window{font-size:10px!important;margin-top:7px!important;}
    .ringside-pdf-document .idsi-print-window{display:inline!important;}
    .ringside-pdf-document .hop-summary-table th,.ringside-pdf-document .hop-summary-table td{font-size:10px!important;padding:6px 4px!important;}
    .ringside-pdf-document .hop-summary-table th:first-child{width:7%!important;}
    .ringside-pdf-document .hop-summary-table th:last-child{width:16%!important;}
    .ringside-pdf-document [data-pdf-primary-layout="stacked"]:is(.iso-detail,.imtp-detail,.generic-detail){display:block!important;}
    .ringside-pdf-document [data-pdf-primary-layout="stacked"]:is(.iso-detail,.imtp-detail,.generic-detail)>.chart-wrap{margin-bottom:12px!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns{table-layout:fixed!important;min-width:0!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns th{width:auto!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns th:nth-child(4){width:auto!important;min-width:0!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns th,.ringside-pdf-document .iso-results.with-repeat-columns td{padding-inline:4px!important;overflow-wrap:normal!important;word-break:normal!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns td:first-child{overflow-wrap:anywhere!important;}
    .ringside-pdf-document .iso-results.with-repeat-columns .repeat-stat-value>span:last-of-type{white-space:normal!important;}
    .ringside-pdf-document .iso-results .iso-reference-evaluation{font-size:9px!important;line-height:1.65!important;}
    .ringside-pdf-document .iso-results .pill{max-width:100%!important;font-size:9px!important;padding:2px 1px!important;}
    .ringside-pdf-document .iso-results .asym-value,.ringside-pdf-document .iso-results .asym-side{max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document .iso-results .iso-status-value,.ringside-pdf-document .iso-results .iso-status-label{white-space:nowrap!important;overflow-wrap:normal!important;}
    .ringside-pdf-document .iso-results .pill .dot{display:none!important;}
    .ringside-pdf-document .iso-results .asym-side{display:block!important;}
    .ringside-pdf-document .iso-results .measure-side + .measure-side{margin-top:4px!important;}
    .ringside-pdf-document .iso-results .measure-side .metric-meta{margin:0!important;}
    .ringside-pdf-document td .pill{background:none!important;}
    .ringside-pdf-document .jump-results .metric-unit{display:inline-block!important;margin:0 0 0 4px!important;}
    .ringside-pdf-document .iso-results .repeat-stat-cv{font-size:9px!important;}
    .ringside-pdf-document .iso-results .repeat-stat-cv>span{white-space:normal!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document .imtp-results{table-layout:auto!important;min-width:0!important;}
    .ringside-pdf-document .imtp-results th{width:auto!important;}
    .ringside-pdf-document .imtp-results th,.ringside-pdf-document .imtp-results td{font-size:11px!important;padding-inline:4px!important;overflow-wrap:normal!important;word-break:normal!important;}
    .ringside-pdf-document .imtp-results th:last-child{min-width:52px!important;}
    .ringside-pdf-document .imtp-results td[data-label="评价"]{min-width:48px!important;}
    .ringside-pdf-document .imtp-results td[data-label="评价"] .pill{white-space:nowrap!important;}
    .ringside-pdf-document [data-pdf-pair]>*{min-width:0!important;}
    .ringside-pdf-document [data-pdf-pair] .chart-wrap{width:100%!important;padding:0!important;}
    .ringside-pdf-document [data-pdf-pair] svg{max-height:340px!important;}
    .ringside-pdf-document [data-pdf-pair] .adaptive-chart svg{max-height:none!important;}
    .ringside-pdf-document .fms-detail table th:nth-child(1){width:25%!important;}
    .ringside-pdf-document .fms-detail table th:nth-child(2){width:18%!important;}
    .ringside-pdf-document .fms-detail table th:nth-child(3){width:15%!important;}
    .ringside-pdf-document .fms-detail table th:nth-child(4){width:24%!important;}
    .ringside-pdf-document .fms-detail table th:nth-child(5){width:18%!important;}
    .ringside-pdf-document .detail-data .subheading{margin:10px 0 5px!important;}
    .ringside-pdf-document .metric-meta{display:block!important;font-size:11px!important;line-height:var(--leading-table,1.5)!important;color:var(--muted)!important;margin:2px 0 0!important;}
    .ringside-pdf-document .metric-action{font-weight:600!important;}
    .ringside-pdf-document .inline-asym{width:100%!important;min-width:0!important;max-width:100%!important;}
    .ringside-pdf-document .inline-asym img{width:100%!important;max-width:100%!important;height:auto!important;}
    .ringside-pdf-document .iso-charts>img+img{margin-top:10px!important;}
    .ringside-pdf-document table{width:100%!important;table-layout:fixed!important;border-collapse:collapse!important;font-size:12px!important;text-align:left!important;margin:0!important;}
    .ringside-pdf-document th,.ringside-pdf-document td{font-size:12px!important;line-height:var(--leading-table,1.5)!important;padding:7px 6px!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;vertical-align:top!important;border:0!important;border-bottom:1px solid var(--line)!important;}
    .ringside-pdf-document :is(.detail-data,.repeat-raw-table) td{vertical-align:middle!important;}
    .ringside-pdf-document :is(.repeat-stat-value,.repeat-stat-cv,.stat-condition,.result-cell,.metric-unit){line-height:var(--leading-table,1.5)!important;}
    .ringside-pdf-document table.repeat-raw-table :is(th,td).mb-status:first-child{width:8%!important;}
    .ringside-pdf-document table.repeat-raw-table:not(.hop-summary-table) .mb-value + :is(th,td):not(.mb-value,.mb-status){padding-left:14px!important;}
    .ringside-pdf-document .raw-continuation{font-size:13px;font-weight:600;color:var(--ink);text-align:left;line-height:var(--leading-table,1.5);padding-bottom:8px;}
    .ringside-pdf-document th{font-weight:600!important;color:var(--muted)!important;}
    .ringside-pdf-document thead th{background:#fff!important;vertical-align:bottom!important;}
    .ringside-pdf-document :is(th,td).mb-value{text-align:right!important;font-variant-numeric:tabular-nums;}
    .ringside-pdf-document :is(th,td).mb-status{text-align:center!important;}
    .ringside-pdf-document td:where(:not(.red,.green,.amber,.gray)),.ringside-pdf-document .narrative strong{color:var(--ink);}
    .ringside-pdf-document tbody th{background:#fff!important;}
    .ringside-pdf-document .table-wrap{overflow:visible!important;max-width:100%!important;}
    .ringside-pdf-document tbody tr,.ringside-pdf-document tbody td,.ringside-pdf-document .selected-result{background:#fff!important;}
    .ringside-pdf-document .stat-row{display:flex!important;gap:8px!important;flex-wrap:wrap!important;margin:0!important;}
    .ringside-pdf-document .stat-chip{font-size:12px!important;padding:5px 8px!important;background:var(--surface-soft)!important;}
    .ringside-pdf-document .note{font-size:11px!important;line-height:1.75!important;color:var(--muted)!important;margin:0!important;}
    .ringside-pdf-document .empty{font-size:12px!important;padding:16px!important;}
    .ringside-pdf-document .editor,.ringside-pdf-document .narrative-view,.ringside-pdf-document .narrative{font-size:13.333px!important;line-height:1.85!important;border:0!important;padding:0!important;min-height:0!important;background:#fff!important;}
    .ringside-pdf-document .narrative>:is(h2,h3),.ringside-pdf-document :is(h2,h3)[data-pdf-narrative]{color:var(--ink)!important;background:none!important;border:0!important;padding:0!important;font-size:16px!important;line-height:1.5!important;font-weight:600!important;}
    .ringside-pdf-document ul,.ringside-pdf-document ol{padding-left:22px!important;margin:0!important;}
    .ringside-pdf-document li{margin:0!important;padding:0!important;line-height:1.8!important;}
    .ringside-pdf-page{width:210mm!important;height:297mm!important;padding:13mm 12mm!important;margin:0!important;position:relative!important;overflow:hidden!important;background:#fff!important;}
    .ringside-pdf-page-head{height:9mm!important;display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:12px!important;font-size:11px!important;color:var(--muted)!important;line-height:1.5!important;border-bottom:1px solid var(--line)!important;padding-bottom:5px!important;}
    .ringside-pdf-page-head>span:last-child{max-width:100mm!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important;}
    .ringside-pdf-content{height:254mm!important;padding-top:8px!important;overflow:hidden!important;display:flow-root!important;}
    .ringside-pdf-page-foot{position:absolute!important;left:12mm!important;right:12mm!important;bottom:10mm!important;display:flex!important;justify-content:space-between!important;font-size:10px!important;color:var(--muted)!important;border-top:1px solid var(--line)!important;padding-top:5px!important;line-height:1.5!important;}
    .ringside-pdf-content>.ringside-pdf-block{margin:0 0 12px!important;max-width:100%!important;}
    .ringside-pdf-test-group{display:flow-root!important;max-width:100%!important;}
    .ringside-pdf-test-group>.ringside-pdf-block{margin:0 0 10px!important;max-width:100%!important;}
    .ringside-pdf-test-group>.ringside-pdf-block:last-child{margin-bottom:0!important;}
    .ringside-pdf-content>table.ringside-pdf-block{margin-bottom:12px!important;}
    .ringside-pdf-document a{color:inherit!important;text-decoration:none!important;}
    .ringside-pdf-document [data-pdf-continuation]{border-top:1px dashed var(--line)!important;}
    .ringside-pdf-document .longitudinal-pair{display:block!important;}
    .ringside-pdf-document .longitudinal-figures{width:100%!important;max-width:none!important;}
    .ringside-pdf-document .longitudinal-results{table-layout:fixed!important;width:100%!important;}
    .ringside-pdf-document .longitudinal-results th,.ringside-pdf-document .longitudinal-results td{font-size:10px!important;padding:6px!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document .longitudinal-print-grid-row{display:grid!important;grid-template-columns:repeat(var(--longitudinal-columns,2),minmax(0,1fr))!important;gap:14px!important;}
    .ringside-pdf-document .longitudinal-chart-title{font-size:11px!important;}
    .ringside-pdf-document .longitudinal-screen-layout{display:block!important;}
    .ringside-pdf-document .longitudinal-risk-chart{width:100%!important;flex:none!important;}
    .ringside-pdf-document .longitudinal-risk-chart svg,.ringside-pdf-document .longitudinal-risk-chart img{width:100%!important;height:auto!important;max-height:none!important;}
    /* Screen tables scroll horizontally. A printed table must use the entire
       measured column and wrap inside it, including subsequent fragments. */
    .ringside-pdf-document table[data-pdf-section],.ringside-pdf-document [data-pdf-section] table{width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important;}
    .ringside-pdf-document [data-pdf-section] :is(td,th){min-width:0!important;vertical-align:middle!important;padding:6px 4px!important;font-size:11px!important;line-height:1.55!important;font-variant-numeric:tabular-nums;white-space:normal!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document [data-pdf-section] :is(th,td) :is(span,small,strong){min-width:0!important;max-width:100%!important;white-space:normal!important;overflow-wrap:anywhere!important;}
    .ringside-pdf-document [data-pdf-section][data-pdf-atomic]{min-width:0!important;height:auto!important;max-height:none!important;overflow:visible!important;}
    .ringside-pdf-document [data-pdf-section][data-pdf-atomic]>:last-child{margin-bottom:0!important;}
    .ringside-pdf-document [data-pdf-section]:is(h2,h3,h4){margin-top:0!important;}
  `;

  function progress(callback, phase, current, total, percent) {
    if (typeof callback === "function")
      callback({ phase, current, total, percent });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (/\bringside-pdf-(?:stage|document)\b/.test(className || "")) root.RingsideReportAppearance?.apply(node);
    if (text != null) node.textContent = text;
    return node;
  }

  function cleanClone(reportElement,snapshot) {
    const clone = reportElement.cloneNode(true);
    if(snapshot?.teamModel)root.RingsideTeamView.preparePrint(clone,snapshot.teamModel,snapshot.teamViews||{});
    if(snapshot?.horizontalModel)root.RingsideHorizontalView.preparePrint(clone,snapshot.horizontalModel,snapshot.horizontalViews||{});
    if(snapshot && clone.dataset.longitudinal !== "true" && clone.dataset.horizontal !== "true" && clone.dataset.team !== "true")root.RingsideReport.prepareFVPPrint?.(clone,snapshot);
    if (clone.dataset.longitudinal === "true") {
      clone.querySelector("#directionMetrics")?.remove();
      clone.querySelector("#radarLegend")?.closest(".card-foot")?.remove();
      clone.querySelectorAll(".longitudinal-pair[data-pdf-pair]").forEach(node => node.removeAttribute("data-pdf-pair"));
      clone.querySelectorAll(".screen-layout").forEach(node => node.classList.add("longitudinal-screen-layout"));
      clone.querySelectorAll(".body-art").forEach(node => node.classList.add("longitudinal-risk-chart"));
    }
    clone.className = "ringside-pdf-document ringside-pdf-source";
    clone.removeAttribute("style");
    root.RingsideReportAppearance?.apply(clone);
    clone.removeAttribute("hidden");
    // The live application listens for toggles inside #reportView. Its id
    // must never reach the document on the export clone, or opening cloned
    // details could be mistaken for user edits to the real report.
    clone.removeAttribute("id");
    // Chart freezing removes every id before pagination. Keep the section
    // identity on this detached copy for page breaks and text checks.
    clone.querySelectorAll("#interpretation,#training").forEach(section => {
      section.dataset.pdfNarrativeSection = section.id;
    });
    clone
      .querySelectorAll(
        ".no-print,.sidebar,.app-sidebar,.modal-backdrop,.editor-toolbar,.editor-meta,.selector-bar,.section-nav,.hero-actions,.footer,.btn,.lvp-controls,.multi-select,.ai-menu,button,input,select,textarea,script,iframe,object,embed,template,[data-pdf-ignore]",
      )
      .forEach((node) => node.remove());
    clone.querySelectorAll("[data-pdf-section][hidden],[data-pdf-section].hidden,[data-pdf-section] [hidden],[data-pdf-section] .hidden").forEach(node => node.remove());
    // Empty report sections have no results to paginate. Keep all test blocks
    // and the separate LVP cards, including partial measurements.
    clone.querySelectorAll(".details-group").forEach((node) => {
      if (node.querySelector(".empty") && !node.querySelector(".test-block,.lvp-card,.fvp-analysis-card,.capability-direction-card")) node.remove();
    });
    // Capability parameters alone follow the screen's disclosure state. Flatten
    // open disclosures before row annotation; closed rows never enter the PDF
    // paginator or its expected-row diagnostics.
    clone.querySelectorAll("details[data-capability-parameters]").forEach((node) => {
      if (!node.open) { node.remove(); return; }
      const content = document.createElement("div");
      content.className = "capability-parameters-static";
      content.dataset.capabilityParameters = node.dataset.capabilityParameters;
      [...node.childNodes].filter(child => child.tagName !== "SUMMARY").forEach(child => content.append(child));
      node.replaceWith(content);
    });
    clone.querySelectorAll(".capability-direction-grid").forEach(grid => {
      if (clone.dataset.longitudinal === "true") {
        grid.classList.add("capability-direction-grid-expanded-pdf");
        return;
      }
      if (!grid.querySelector(".capability-parameters-static")) {
        grid.dataset.pdfAtomic = "";
        return;
      }
      grid.classList.add("capability-direction-grid-expanded-pdf");
      for (const card of grid.querySelectorAll(":scope > .capability-direction-card")) {
        const summary = document.createElement("div");
        summary.className = "capability-direction-print-summary";
        summary.dataset.pdfAtomic = "";
        [...card.children].filter(child => !child.matches(".capability-parameters-static")).forEach(child => summary.append(child));
        card.prepend(summary);
      }
    });
    // The on-screen disclosure is an icon. Keep its text with the test title
    // in the frozen report and exclude the icon from chart rasterisation.
    clone.querySelectorAll(".test-title > .test-context").forEach(node => {
      node.querySelector(":scope > summary")?.remove();
      node.replaceWith(...node.childNodes);
    });
    const rawTrials = clone.dataset.horizontal === "true" ? [] : [...clone.querySelectorAll("[data-raw-trials]")];
    if (rawTrials.length) {
      const appendix = document.createElement("section");
      appendix.className = "repeat-appendix";
      const heading = document.createElement("div");
      heading.className = "section-heading";
      const title = document.createElement("h2");
      title.textContent = "附录 · 原始试次";
      heading.append(title); appendix.append(heading);
      rawTrials.forEach((node) => {
        for (const table of node.querySelectorAll(".raw-action table")) {
          const action = table.closest(".raw-action");
          const condition = table.closest(".table-wrap")?.previousElementSibling;
          const labels = [action.dataset.rawLabel];
          if (condition?.matches(".raw-condition-title")) labels.push(condition.textContent);
          table.dataset.pdfTrialTitle = labels.filter(Boolean).join(" · ");
        }
        const group = document.createElement("div");
        group.className = "pdf-group-heading";
        const title = document.createElement("h3");
        title.textContent = node.dataset.trialTitle;
        group.append(title); appendix.append(group);
        node.querySelector(":scope > summary")?.remove();
        appendix.append(node);
      });
      clone.append(appendix);
    }
    if(clone.dataset.horizontal !== "true")clone.querySelectorAll("details").forEach((node) => {
      node.open = true;
    });
    clone.querySelectorAll('a[href^="#"]').forEach((node) => {
      if (/^(查看|编辑)/.test(node.textContent.trim())) node.remove();
      else {
        node.removeAttribute("href");
        node.textContent = node.textContent.replace(/\s*[↗↘⌄]\s*$/, "");
      }
    });
    [clone, ...clone.querySelectorAll("*")].forEach((node) => {
      node.removeAttribute("contenteditable");
      node.removeAttribute("tabindex");
      node.removeAttribute("autofocus");
      for (const attr of [...node.attributes])
        if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
    });
    clone.querySelectorAll("img,image").forEach((node) => {
      const url =
        node.getAttribute("src") ||
        node.getAttribute("href") ||
        node.getAttribute("xlink:href") ||
        "";
      if (url && !/^(data:|blob:)/i.test(url))
        throw new Error("PDF 中包含未内嵌图片，请先将图片保存到报告中。");
    });
    return clone;
  }

  function backgroundFields(snapshot) {
    if (snapshot.horizontal || snapshot.team) return [];
    const athlete = snapshot.athlete || {};
    return [
      ["sport", "专项", athlete.sport],
      ["dominantHand", "惯用手", athlete.dominantHand],
    ]
      .filter(
        ([, , value]) =>
          value != null && String(value).trim() && value !== "未注明",
      )
      .map(([key, label, value]) => ({
        key,
        text: label + "：" + String(value).trim(),
      }));
  }

  async function readyImages(container) {
    await Promise.all(
      [...container.querySelectorAll("img")].map(async (image) => {
        if (typeof image.decode === "function") await image.decode();
        else if (!image.complete)
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error("报告图片加载失败。"));
          });
        if (!image.naturalWidth) throw new Error("报告图片无法解码。");
      }),
    );
  }

  async function freezeCharts(source) {
    const charts = [...source.querySelectorAll("svg")];
    for (let index = 0; index < charts.length; index++) {
      const original = charts[index];
      const rect = original.getBoundingClientRect();
      const svg = original.cloneNode(true);
      // A serialized SVG has its own viewport. Its screen media query must not
      // unexpectedly select the mobile typography when loaded as an image.
      svg.querySelectorAll("style").forEach((node) => node.remove());
      const viewBox = original.viewBox && original.viewBox.baseVal;
      const naturalWidth = (viewBox && viewBox.width) || rect.width || 620;
      const naturalHeight = (viewBox && viewBox.height) || rect.height || 300;
      const inSummary = !!original.closest(".summary-grid"), adaptive = original.hasAttribute("data-pixel-layout");
      const printWidth = inSummary || adaptive
        ? rect.width || naturalWidth
        : Math.min(
            rect.width || naturalWidth,
            (340 * naturalWidth) / naturalHeight,
          );
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svg.setAttribute("width", naturalWidth);
      svg.setAttribute("height", naturalHeight);
      svg.removeAttribute("style");
      const originalTexts = [...original.querySelectorAll("text")];
      [...svg.querySelectorAll("text")].forEach((node, index) => {
        const computed = root.getComputedStyle(originalTexts[index]);
        node.style.fontFamily = FONT;
        node.style.fontVariantNumeric = computed.fontVariantNumeric;
        const fontSize = parseFloat(
          node.getAttribute("font-size") || computed.fontSize,
        );
        node.style.fontSize =
          (inSummary || adaptive
            ? fontSize
            : Math.max(fontSize, (10 * naturalWidth) / printWidth)) + "px";
        node.style.fontWeight =
          node.getAttribute("font-weight") || computed.fontWeight;
      });
      const image = new Image();
      image.src =
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      try {
        await image.decode();
      } catch (_) {
        throw new Error("报告图表无法转换为 PDF 图片。");
      }
      // Freeze at the actual print-column width. Pagination preserves the pair.
      const width = Math.max(1, printWidth);
      const height = Math.max(
        1,
        inSummary
          ? rect.height || (width * naturalHeight) / naturalWidth
          : (width * naturalHeight) / naturalWidth,
      );
      const reduction = Math.min(
        1,
        ((PAGE.width - 2 * PAGE.marginX) * MM) / width,
        (PAGE.bodyHeight * MM - 30) / height,
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * reduction * PAGE.scale));
      canvas.height = Math.max(1, Math.round(height * reduction * PAGE.scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("浏览器无法创建 PDF 图表画布。");
      const fit = Math.min(
        canvas.width / naturalWidth,
        canvas.height / naturalHeight,
      );
      const drawnWidth = naturalWidth * fit,
        drawnHeight = naturalHeight * fit;
      context.drawImage(
        image,
        (canvas.width - drawnWidth) / 2,
        (canvas.height - drawnHeight) / 2,
        drawnWidth,
        drawnHeight,
      );
      const output = element("img");
      output.src = canvas.toDataURL("image/png");
      output.alt = original.querySelector("title")?.textContent || "测试图表";
      output.dataset.pdfChart = "true";
      output.dataset.pdfChartIndex = String(index);
      output.width = Math.round(width * reduction);
      output.height = Math.round(height * reduction);
      output.style.width = width * reduction + "px";
      output.style.height = height * reduction + "px";
      output.style.display = "block";
      output.style.margin = "0 auto";
      original.replaceWith(output);
      canvas.width = canvas.height = 1;
    }
    await readyImages(source);
    // DOM ids would duplicate the live report. SVG references no longer need
    // their ids now that the charts have been frozen into local image data.
    [source, ...source.querySelectorAll("[id]")].forEach((node) =>
      node.removeAttribute("id"),
    );
  }

  // Decide one layout for each complete primary test on a fresh print page.
  // Raw trials have already moved to the appendix; the live report is untouched.
  function layoutPrimaryPairs(source, stage) {
    const layouts = [];
    const leading = [];
    let pending = [];
    for (const block of collectBlocks(source)) {
      if (block.keepWithNext) pending.push(block.element);
      else {
        if (block.element.matches(".iso-detail,.imtp-detail,.generic-detail"))
          leading.push(pending.filter(node => !node.matches(".test-title")));
        pending = [];
      }
    }
    const page = element("div", "ringside-pdf-document ringside-pdf-page");
    const body = element("div", "ringside-pdf-content");
    page.append(body);
    stage.append(page);
    try {
      const capacity = body.getBoundingClientRect().height -
        parseFloat(root.getComputedStyle(body).paddingTop) - 2;
      for (const pair of source.querySelectorAll(".iso-detail[data-pdf-pair],.imtp-detail[data-pdf-pair],.generic-detail[data-pdf-pair]")) {
        // Section headings that have not yet accompanied any content must fit
        // on this page too, just as makePaginator's pending headings do.
        const headings = leading[layouts.length] || [];
        headings.forEach(node => body.append(node.cloneNode(true)));
        const probe = element("div", "ringside-pdf-test-group");
        const test = pair.closest(".test-block");
        collectBlocks(test).forEach(block => probe.append(block.element));
        body.append(probe);
        root.RingsideReport.layoutCharts(probe, { print: true });
        const mainHeight = probe.getBoundingClientRect().height;
        const height = probe.getBoundingClientRect().bottom - body.firstElementChild.getBoundingClientRect().top;
        const mode = height <= capacity ? "side-by-side" : "stacked";
        const testId = pair.matches(".iso-detail") ? "iso" : pair.matches(".imtp-detail") ? "imtp" : test?.dataset.testIds || "generic";
        for (const node of [pair, pair.firstElementChild, pair.querySelector(".iso-results,.imtp-results,.detail-data")].filter(Boolean)) {
          node.dataset.pdfPrimaryLayout = mode;
          node.dataset[pair.matches(".iso-detail") ? "pdfIsoLayout" : pair.matches(".imtp-detail") ? "pdfImtpLayout" : "pdfGenericLayout"] = mode;
        }
        // A long result uses independent chart/table blocks and normal table
        // continuation, rather than the side-by-side pair's split-column path.
        if (mode === "stacked") pair.removeAttribute("data-pdf-pair");
        layouts.push({ testId, mode, sideBySideHeight: height, mainHeight, leadingHeadings: headings.length, capacity });
        body.replaceChildren();
      }
    } finally {
      page.remove();
    }
    return layouts;
  }

  function freezePrimaryColumns(source) {
    for (const table of source.querySelectorAll(".iso-results.with-repeat-columns,.imtp-results,.fvp-result-table,.fvp-scenario-table,.fvp-load-table,.capability-parameter-table")) {
      const widths = [...table.tHead.rows[0].cells].map(cell => cell.getBoundingClientRect().width);
      const columns = element("colgroup");
      widths.forEach(width => {
        const col = element("col");
        col.style.width = width + "px";
        columns.append(col);
      });
      table.querySelectorAll(":scope > colgroup").forEach(group => group.remove());
      table.prepend(columns);
      // Preserve the content-driven widths on every continuation page. Otherwise
      // each page's subset of rows would size its columns independently.
      table.style.setProperty("table-layout", "fixed", "important");
    }
  }

  function collectBlocks(source, options = {}) {
    const blocks = [];
    const headingSelectors =
      ".section-heading,.quality-heading,.test-title,.pdf-group-heading,.capability-parameter-heading,.longitudinal-chart-title,.longitudinal-table-caption,.longitudinal-period-heading,.team-chart-caption";
    const atomicSelectors =
      ".hero,.micro-cards,.summary-grid,.stat-row,.empty,.aux-metrics,.card-foot,.longitudinal-print-panel,.longitudinal-direction-period,[data-pdf-atomic]";
    function push(node, kind, keepWithNext, origin = node) {
      if (
        !node.textContent.trim() &&
        !node.querySelector("img") &&
        node.tagName !== "IMG"
      )
        return;
      const copy = node.cloneNode(true);
      const section = origin.closest("[data-pdf-section]");
      if (section) copy.dataset.pdfSection = section.dataset.pdfSection;
      const narrative = origin.closest("[data-pdf-narrative-section]");
      if (narrative) {
        copy.dataset.pdfNarrative = "true";
        copy.dataset.pdfNarrativeSection = narrative.dataset.pdfNarrativeSection;
      }
      copy.classList.add("ringside-pdf-block");
      copy.dataset.pdfBlockIndex = String(blocks.length);
      if (kind === "pair")
        copy.dataset.pdfTitle =
          node.dataset.pdfTitle || node.closest(".test-block,.lvp-card,.fvp-analysis-card")?.querySelector(".test-title h4")
            ?.textContent || "测试结果";
      blocks.push({
        element: copy,
        kind,
        keepWithNext: !!keepWithNext,
        group:
          node.closest(".test-block,.lvp-card,.fvp-analysis-card")?.dataset.pdfTestGroup ?? null,
      });
    }
    function walk(node) {
      if (node.nodeType !== 1) {
        if (node.nodeType === 3 && node.textContent.trim())
          push(element("p", "", node.textContent), "text", false, node.parentElement);
        return;
      }
      if (node.hidden || node.classList.contains("hidden")) return;
      if (node.matches("section[data-pdf-narrative-section]")) {
        const first = blocks.length;
        [...node.childNodes].forEach(walk);
        const count = blocks.length - first;
        // An empty editor must not attach its title to the next section or
        // the appendix. A heading typed by the author is still reader text.
        if (count === 1 && blocks[first].element.matches(".section-heading"))
          blocks.pop();
        else if (count) blocks[blocks.length - 1].keepWithNext = false;
        return;
      }
      if (options.keepCardHead && node.matches(".card-head"))
        return push(node, "text", true);
      if (node.matches(headingSelectors) || /^H[1-6]$/.test(node.tagName))
        return push(node, "text", true);
      if (node.tagName === "SUMMARY") {
        const heading = element("div", "pdf-group-heading");
        heading.innerHTML = node.innerHTML;
        if (node.dataset.pdfPairText !== undefined)
          heading.dataset.pdfPairText = node.dataset.pdfPairText;
        return push(heading, "text", true, node);
      }
      // An expanded capability summary identifies the following parameter
      // table. Keep it with that table's first row rather than orphaning a
      // short summary when the full table moves to the next page.
      if (node.matches(".capability-direction-print-summary")) return push(node, "atomic", true);
      if (node.matches(atomicSelectors)) return push(node, "atomic");
      if (node.matches("[data-pdf-pair]")) return push(node, "pair");
      if (node.tagName === "TABLE") return push(node, "table");
      if (node.matches(".chart-wrap,.iso-charts")) {
        const images = [...node.querySelectorAll("img[data-pdf-chart]")];
        if (images.length > 1) {
          [...node.childNodes].forEach((child) => {
            if (child.nodeType === 1 && child.matches("img[data-pdf-chart]")) {
              const wrapper = element("div", "chart-wrap");
              wrapper.append(child.cloneNode(true));
              push(wrapper, "atomic");
            } else walk(child);
          });
        } else push(node, "atomic");
        return;
      }
      if (node.tagName === "IMG") return push(node, "atomic");
      if (node.tagName === "P" || node.tagName === "BLOCKQUOTE")
        return push(node, "text");
      if (node.tagName === "UL" || node.tagName === "OL") {
        let number = Number(node.getAttribute("start")) || 1;
        [...node.children].forEach((child) => {
          if (child.tagName !== "LI") return;
          const list = node.cloneNode(false);
          if (node.tagName === "OL") list.setAttribute("start", number++);
          list.append(child.cloneNode(true));
          push(list, "text", false, node);
        });
        return;
      }
      const children = [...node.childNodes];
      if (!children.some((child) => child.nodeType === 1))
        return push(node, "text");
      // Inline formatting belongs to one block; structural wrappers are
      // traversed so table rows and long narrative paragraphs can paginate.
      if (
        [...node.children].every((child) =>
          /^(SPAN|STRONG|EM|B|I|A|SMALL|BR)$/.test(child.tagName),
        )
      )
        return push(node, "text");
      children.forEach(walk);
    }
    [...source.childNodes].forEach(walk);
    return blocks;
  }

  function annotateRows(source) {
    const rows = [];
    [...source.querySelectorAll("table")].forEach((table, tableIndex) => {
      table.dataset.pdfTableIndex = String(tableIndex);
      let bodyRows = [...table.querySelectorAll("tbody>tr")];
      if (!bodyRows.length)
        bodyRows = [...table.children].filter(
          (child) => child.tagName === "TR",
        );
      bodyRows.forEach((row, rowIndex) => {
        row.dataset.pdfRowIndex = tableIndex + ":" + rowIndex;
        rows.push({
          key: row.dataset.pdfRowIndex,
          tableIndex,
          rowIndex,
          cells: [...row.cells].map((cell) => cell.textContent),
        });
      });
    });
    return rows;
  }

  function diagnose(
    blocks,
    pages,
    rows,
    snapshot,
    sourceChartCount,
    pairTexts = [],
  ) {
    const renderedRows = new Map(),
      renderedCharts = new Map(),
      textParts = new Map();
    const pageManifest = pages.map((page, index) => {
      const body = page.querySelector(".ringside-pdf-content");
      const rowKeys = [...body.querySelectorAll("[data-pdf-row-index]")].map(
        (row) => {
          const key = row.dataset.pdfRowIndex;
          const entries = renderedRows.get(key) || [];
          entries.push({
            page: index + 1,
            cells: [...row.cells].map((cell) => cell.textContent),
          });
          renderedRows.set(key, entries);
          return key;
        },
      );
      const chartIndices = [
        ...body.querySelectorAll("img[data-pdf-chart-index]"),
      ].map((image) => {
        const chartIndex = Number(image.dataset.pdfChartIndex);
        renderedCharts.set(
          chartIndex,
          (renderedCharts.get(chartIndex) || 0) + 1,
        );
        return chartIndex;
      });
      [...body.querySelectorAll("[data-pdf-block-index]")].forEach((node) => {
        const blockIndex = Number(node.dataset.pdfBlockIndex);
        textParts.set(
          blockIndex,
          (textParts.get(blockIndex) || "") + node.textContent,
        );
      });
      return {
        page: index + 1,
        rows: rowKeys,
        charts: chartIndices,
        tableIndices: [...body.querySelectorAll("[data-pdf-table-index]")].map(
          (table) => Number(table.dataset.pdfTableIndex),
        ),
      };
    });
    const missingRows = rows
      .filter((row) => !renderedRows.has(row.key))
      .map((row) => row.key);
    const duplicateRows = [...renderedRows]
      .filter(([, values]) => values.length !== 1)
      .map(([key]) => key);
    const changedRows = rows
      .filter(
        (row) =>
          renderedRows.has(row.key) &&
          JSON.stringify(renderedRows.get(row.key)[0].cells) !==
            JSON.stringify(row.cells),
      )
      .map((row) => row.key);
    const textChecks = blocks
      .filter((block) => block.kind === "text" ||
        (block.kind === "atomic" && block.element.dataset.pdfSection && !block.element.querySelector("table")))
      .map((block) => ({
        block: Number(block.element.dataset.pdfBlockIndex),
        sourceCharacters: block.element.textContent.length,
        renderedCharacters: (
          textParts.get(Number(block.element.dataset.pdfBlockIndex)) || ""
        ).length,
        keepWithNext: block.keepWithNext,
        exact:
          block.element.textContent ===
          (textParts.get(Number(block.element.dataset.pdfBlockIndex)) || ""),
      }));
    for (const [index, text] of pairTexts.entries()) {
      const rendered = pages
        .flatMap((page) => [
          ...page.querySelectorAll('[data-pdf-pair-text="' + index + '"]'),
        ])
        .map((node) => node.textContent)
        .join("");
      textChecks.push({
        block: "pair:" + index,
        sourceCharacters: text.length,
        renderedCharacters: rendered.length,
        keepWithNext: false,
        exact: text === rendered,
      });
    }
    // This manifest is diagnostic data, never reader-facing report content.
    return {
      status: "prepared",
      recordId: snapshot.recordId || "",
      pageCount: pages.length,
      sourceRows: rows,
      pages: pageManifest,
      rowCount: rows.length,
      renderedRowCount: renderedRows.size,
      missingRows,
      duplicateRows,
      changedRows,
      textChecks,
      sourceChartCount,
      chartCount: renderedCharts.size,
      missingCharts: Array.from(
        { length: sourceChartCount },
        (_, index) => index,
      ).filter((index) => !renderedCharts.has(index)),
      duplicateCharts: [...renderedCharts]
        .filter(([, count]) => count !== 1)
        .map(([index]) => index),
    };
  }

  // Inspect final page geometry after image decode and after pagination.
  // A correct row count alone cannot detect a clipped row or a neighbouring
  // value painted across it. CSS pixels are used throughout this pass.
  function inspectLayout(pages) {
    const issues = [], seen = new Set();
    const tolerance = 1.5;
    for (const [index, page] of pages.entries()) {
      const body = page.querySelector(".ringside-pdf-content");
      const limits = body.getBoundingClientRect();
      const footer = page.querySelector(".ringside-pdf-page-foot").getBoundingClientRect();
      const add = (element, kind, message, severity = "error") => {
        const block = element.closest("[data-pdf-block-index]")?.dataset.pdfBlockIndex;
        const row = element.closest("[data-pdf-row-index]")?.dataset.pdfRowIndex;
        const key = [index, block, row, kind].join("/");
        if (seen.has(key)) return;
        seen.add(key);
        issues.push({ page:index + 1, block, row, kind, message, severity });
      };
      let previousBottom = limits.top;
      for (const node of body.children) {
        const box = node.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        if (box.top < previousBottom - tolerance) add(node,"overlap","相邻内容重叠");
        previousBottom = box.bottom;
      }
      for (const node of body.querySelectorAll(".ringside-pdf-block,table,tr,img,[data-pdf-section] p,[data-pdf-section] h4")) {
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        if (rect.bottom > footer.top - 2) add(node,"footer","内容进入页脚区域");
        else if (rect.top < limits.top - tolerance || rect.bottom > limits.bottom + tolerance)
          add(node,"height","内容超出正文高度");
        if (rect.left < limits.left - tolerance || rect.right > limits.right + tolerance)
          add(node,"width",node.matches("table,tr") ? "表格超出页宽" : "内容超出页宽");
      }
      for (const row of body.querySelectorAll("tr")) {
        if (!row.getClientRects().length) continue;
        let previousRight = -Infinity;
        for (const cell of row.cells) {
          const box = cell.getBoundingClientRect();
          if (!box.width || !box.height) continue;
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          let left = Infinity, right = -Infinity;
          for (let text; (text = walker.nextNode());) {
            // The offscreen staging container itself is aria-hidden.
            if (!text.textContent.trim() || text.parentElement.closest('[hidden],.sr-only')) continue;
            range.selectNodeContents(text);
            for (const rect of range.getClientRects()) {
              if (!rect.width || !rect.height) continue;
              left = Math.min(left, rect.left);
              right = Math.max(right, rect.right);
              if (rect.top < box.top - tolerance || rect.bottom > box.bottom + tolerance)
                add(cell,"cell-height","表格文字超出行高");
            }
          }
          if (left < previousRight - tolerance) add(cell,"collision","相邻单元格的文字重叠");
          if (left < limits.left - tolerance || right > limits.right + tolerance)
            add(cell,"cell-edge","表格文字超出页宽");
          else if (left < box.left - tolerance || right > box.right + tolerance) {
            // A glyph can slightly cross a rule and still fit in the padding
            // of its neighbour. Distinguish that from actual clipping.
            const clipped = /hidden|clip/.test(root.getComputedStyle(cell).overflowX);
            add(cell,"cell-width","表格文字超出列宽",clipped ? "error" : "warning");
          }
          previousRight = Math.max(previousRight,right);
        }
      }
    }
    return issues;
  }

  function textPart(node, start, end) {
    const result = node.cloneNode(false);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const texts = [];
    let current;
    while ((current = walker.nextNode())) texts.push(current);
    if (!texts.length) return result;
    function boundary(offset) {
      let rest = offset;
      for (const text of texts) {
        if (rest <= text.length) return { node: text, offset: rest };
        rest -= text.length;
      }
      return {
        node: texts[texts.length - 1],
        offset: texts[texts.length - 1].length,
      };
    }
    const range = document.createRange();
    const first = boundary(start),
      last = boundary(end);
    range.setStart(first.node, first.offset);
    range.setEnd(last.node, last.offset);
    // A range within a single text node omits the surrounding emphasis or
    // list item. Rebuild those ancestors when a narrative crosses a page.
    let fragment = range.cloneContents();
    if (node.hasAttribute("data-pdf-narrative")) {
      let parent = range.commonAncestorContainer;
      if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentNode;
      for (; parent && parent !== node; parent = parent.parentNode) {
        const wrapper = parent.cloneNode(false);
        wrapper.append(fragment);
        fragment = wrapper;
      }
    }
    result.append(fragment);
    return result;
  }

  function reportIdentity(snapshot) {
    if(snapshot.team){const count=snapshot.teamModel?.participants?.length||0,title=snapshot.teamTitle||"团队报告",subject="团队报告 · "+count+" 名运动员";return {title,subject,header:subject,footer:"团队报告"};}
    if(snapshot.horizontal){
      const model=snapshot.horizontalModel||{},count=model.participants?.length||0,reference=model.references?.find(item=>item.id===snapshot.horizontalViews?.activeReferenceId)||model.references?.[0],kind=count?"横向比较报告":"群体统计报告",title=snapshot.horizontalTitle||kind,subject=kind+" · "+(count?count+" 名运动员":reference?.label||"群体结果");
      return {title,subject,header:subject,footer:kind};
    }
    return {title:snapshot.reportTitle || root.RingsideReportTitle?.resolve({views:snapshot.views}) || "损伤风险筛查与运动表现测试报告",
      subject:["选定测试报告",...backgroundFields(snapshot).map(field=>field.text)].join(" · "),
      header:[snapshot.athlete?.name,snapshot.longitudinal&&snapshot.longitudinalDateRange||snapshot.athlete?.date].filter(Boolean).join(" · "),
      footer:"运动表现与损伤风险筛查报告"};
  }

  function metadataBlob(doc, properties) {
    // jsPDF's literal strings leave UTF-16 CR bytes unescaped. Write text
    // strings as UTF-16BE hex in a standard incremental Info update instead;
    // the original pages, resources and cross-reference offsets stay intact.
    const bytes = new Uint8Array(doc.output("arraybuffer"));
    const tail = Array.from(bytes.subarray(Math.max(0, bytes.length - 2048)), byte => String.fromCharCode(byte)).join("");
    const trailer = tail.slice(tail.lastIndexOf("\ntrailer") + 1)
      .match(/^trailer\s*<<([\s\S]*?)>>\s*startxref\s+(\d+)\s*%%EOF\s*$/);
    const info = trailer?.[1].match(/\/Info\s+(\d+)\s+(\d+)\s+R/);
    if (!info || !/\/Root\s+\d+\s+\d+\s+R/.test(trailer[1]) ||
        !/\/Size\s+\d+/.test(trailer[1]) || /\/Encrypt\b/.test(trailer[1]))
      throw new Error("PDF 文档信息写入失败。");
    const hex = value => {
      const text = String(value);
      let encoded = "<FEFF";
      for (let index = 0; index < text.length; index++)
        encoded += text.charCodeAt(index).toString(16).padStart(4, "0");
      return encoded + ">";
    };
    const values = { producer: "jsPDF " + root.jspdf.jsPDF.version,
      creationDate: doc.getCreationDate(), ...properties };
    const fields = ["producer", "title", "subject", "author", "keywords", "creator", "creationDate"]
      .filter(key => values[key] !== undefined && values[key] !== null)
      .map(key => "/" + key[0].toUpperCase() + key.slice(1) + " " + hex(values[key])).join("\n");
    const offset = bytes.length + 1;
    const object = info[1] + " " + info[2] + " obj\n<<\n" + fields + "\n>>\nendobj\n";
    const dictionary = trailer[1].replace(/\/Prev\s+\d+\b/g, "").trim();
    const update = "\n" + object + "xref\n0 1\n0000000000 65535 f \n" + info[1] + " 1\n" +
      String(offset).padStart(10, "0") + " " + info[2].padStart(5, "0") + " n \ntrailer\n<<\n" +
      dictionary + "\n/Prev " + trailer[2] + "\n>>\nstartxref\n" + (offset + object.length) + "\n%%EOF\n";
    return new Blob([bytes, update], { type: "application/pdf" });
  }

  function makePaginator(stage, snapshot) {
    const identity=reportIdentity(snapshot);
    const pages = [];
    const headings = [];
    let content;
    function newPage() {
      const page = element("div", "ringside-pdf-document ringside-pdf-page");
      if (snapshot.team) page.dataset.team = "true";
      const header = element("div", "ringside-pdf-page-head");
      header.append(
        element("span", "", "MotionBench · 运动表现评估"),
        element(
          "span",
          "",
          identity.header,
        ),
      );
      content = element("div", "ringside-pdf-content");
      const footer = element("div", "ringside-pdf-page-foot");
      footer.append(
        element("span", "", identity.footer),
        element("span", "ringside-pdf-page-number"),
      );
      page.append(header, content, footer);
      stage.append(page);
      pages.push(page);
      return content;
    }
    function fits() {
      const rect = content.getBoundingClientRect();
      const last = content.lastElementChild;
      return !last || last.getBoundingClientRect().bottom <= rect.bottom - 2;
    }
    function appendHeadings() {
      const copies = headings.map((node) => node.cloneNode(true));
      copies.forEach((node) => content.append(node));
      return copies;
    }
    function moveIfNeeded(node, pendingHeadings) {
      const prior = content.childElementCount;
      const attached = pendingHeadings ? appendHeadings() : [];
      content.append(node);
      if (fits()) {
        if (pendingHeadings) headings.length = 0;
        return true;
      }
      node.remove();
      attached.forEach((heading) => heading.remove());
      if (prior) {
        newPage();
        const moved = pendingHeadings ? appendHeadings() : [];
        content.append(node);
        if (fits()) {
          if (pendingHeadings) headings.length = 0;
          return true;
        }
        node.remove();
        moved.forEach((heading) => heading.remove());
      }
      return false;
    }
    function binaryPrefix(node) {
      const length = node.textContent.length;
      let low = 0,
        high = length;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        const candidate = textPart(node, 0, middle);
        content.append(candidate);
        const ok = fits();
        candidate.remove();
        if (ok) low = middle;
        else high = middle - 1;
      }
      let end = low;
      // Keep a Unicode surrogate pair together. Prefer a nearby punctuation
      // boundary when it does not leave most of a line unused.
      const text = node.textContent;
      if (end > 0 && end < length && /[\uDC00-\uDFFF]/.test(text[end])) end--;
      const tail = text.slice(Math.max(0, end - 60), end);
      const positions = [...tail.matchAll(/[。！？；，、\s]/g)];
      if (positions.length) {
        const boundary =
          Math.max(0, end - 60) + positions[positions.length - 1].index + 1;
        if (boundary > end * 0.85) end = boundary;
      }
      return end;
    }
    function placeText(node) {
      if (moveIfNeeded(node, true)) return;
      appendHeadings();
      headings.length = 0;
      let remainder = node;
      while (remainder.textContent.length) {
        const end = binaryPrefix(remainder);
        if (!end) throw new Error("PDF 中有无法分页的正文块，请检查正文格式。");
        const prefix = textPart(remainder, 0, end);
        content.append(prefix);
        if (end === remainder.textContent.length) break;
        remainder = textPart(remainder, end, remainder.textContent.length);
        remainder.dataset.pdfContinuation = "true";
        newPage();
      }
    }
    function tableFragment(table) {
      const copy = table.cloneNode(false);
      [...table.children]
        .filter((child) => !/^(TBODY|TFOOT|TR)$/.test(child.tagName))
        .forEach((child) => copy.append(child.cloneNode(true)));
      copy.append(document.createElement("tbody"));
      return copy;
    }
    function placeTable(table) {
      const rows = [...table.querySelectorAll("tbody>tr")];
      if (!rows.length)
        rows.push(
          ...[...table.children].filter((child) => child.tagName === "TR"),
        );
      if (!rows.length) return placeAtomic(table);
      // Clinical result tables are usually short. Moving a complete short
      // table is preferable to leaving its last single result on a new page.
      if (table.dataset.pdfIsoLayout !== "stacked" && rows.length <= 12 && moveIfNeeded(table, true)) return;
      let fragment = tableFragment(table);
      fragment.tBodies[0].append(rows[0].cloneNode(true));
      if (!moveIfNeeded(fragment, true))
        throw new Error(
          "PDF 表格有单行超过一页，无法完整导出。请缩短该行的长文本。",
        );
      for (const row of rows.slice(1)) {
        const copy = row.cloneNode(true);
        fragment.tBodies[0].append(copy);
        if (fits()) continue;
        copy.remove();
        newPage();
        fragment = tableFragment(table);
        if (table.dataset.pdfTrialTitle)
          fragment.prepend(element("caption", "raw-continuation", table.dataset.pdfTrialTitle + "（续）"));
        fragment.tBodies[0].append(copy);
        content.append(fragment);
        if (!fits())
          throw new Error(
            "PDF 表格有单行超过一页，无法完整导出。请缩短该行的长文本。",
          );
      }
      for (const foot of [...table.children].filter(
        (child) => child.tagName === "TFOOT",
      )) {
        const copy = foot.cloneNode(true);
        fragment.append(copy);
        if (!fits()) {
          copy.remove();
          newPage();
          const last = tableFragment(table);
          last.append(copy);
          content.append(last);
          if (!fits())
            throw new Error("PDF 表格的汇总行超过一页，无法完整导出。");
        }
      }
    }
    function placePair(node) {
      // Keep normal pairs intact; split only the data column of an oversized pair.
      content.append(node);
      const tall =
        node.getBoundingClientRect().height >
        content.getBoundingClientRect().height - 12;
      node.remove();
      if (!tall && moveIfNeeded(node, true)) return;
      const data = node.lastElementChild,
        blocks = collectBlocks(data);
      // Local child indices must never collide with global report text indices.
      blocks.forEach((block) =>
        block.element.removeAttribute("data-pdf-block-index"),
      );
      const first = node.cloneNode(false),
        figure = node.firstElementChild.cloneNode(true);
      const column = data.cloneNode(false);
      first.append(figure, column);
      if (!moveIfNeeded(first, true)) throw new Error("PDF 图表无法放入页面。");
      const remainder = [];
      let full = false;
      for (const block of blocks) {
        if (full) {
          remainder.push(block);
          continue;
        }
        if (block.kind !== "table") {
          column.append(block.element);
          if (!fits()) {
            block.element.remove();
            full = true;
            remainder.push(block);
          }
          continue;
        }
        const rows = [...block.element.querySelectorAll("tbody>tr")];
        if (!rows.length) continue;
        const fragment = tableFragment(block.element);
        column.append(fragment);
        let count = 0;
        for (const row of rows) {
          const copy = row.cloneNode(true);
          fragment.tBodies[0].append(copy);
          if (!fits()) {
            copy.remove();
            break;
          }
          count++;
        }
        if (!count) fragment.remove();
        if (count < rows.length) {
          const rest = tableFragment(block.element);
          rows
            .slice(count)
            .forEach((row) => rest.tBodies[0].append(row.cloneNode(true)));
          remainder.push({ ...block, element: rest });
          full = true;
        }
      }
      if (remainder.length) {
        // A subheading without its first data row belongs to the continuation.
        const trailing = column.lastElementChild;
        if (trailing?.matches("h1,h2,h3,h4,h5,.pdf-group-heading,.capability-parameter-heading")) {
          trailing.remove();
          remainder.unshift({
            element: trailing,
            kind: "text",
            keepWithNext: true,
          });
        }
        newPage();
        headings.push(
          element(
            "h4",
            "pdf-group-heading",
            (node.dataset.pdfTitle || "测试结果") + " · 数据续表",
          ),
        );
        if (node.matches(".jump-detail")) {
          const continuation=node.cloneNode(false), blankFigure=node.firstElementChild.cloneNode(false), continuationData=data.cloneNode(false);
          blankFigure.removeAttribute("data-chart-kind");blankFigure.removeAttribute("data-chart-input");
          remainder.forEach(block=>continuationData.append(block.element));
          continuation.append(blankFigure,continuationData);
          placePair(continuation);
        } else remainder.forEach(addBlock);
      }
    }
    function placeAtomic(node) {
      const splittable =
        node.matches(".summary-grid,.micro-cards,.capability-row,.capability-card,.card");
      let tooTall = false;
      if (splittable) {
        // Measure before trying a new page; an oversized summary must split on
        // the current page rather than abandoning otherwise usable space.
        content.append(node);
        tooTall =
          node.getBoundingClientRect().height >
          content.getBoundingClientRect().height -
            parseFloat(root.getComputedStyle(content).paddingTop) -
            2;
        node.remove();
      }
      if (!tooTall && moveIfNeeded(node, true)) return;
      if (node.matches(".summary-grid,.micro-cards,.capability-row")) {
        [...node.children].forEach((child) => {
          child.style.removeProperty("width");
          child.classList.add("ringside-pdf-block");
          child.dataset.pdfBlockIndex = node.dataset.pdfBlockIndex;
          placeAtomic(child);
        });
        return;
      }
      if (node.matches(".capability-card")) {
        const metrics=[...node.querySelectorAll(":scope>.capability-metrics>.capability-metric")];
        const title=node.querySelector(":scope>.capability-title");
        const conclusion=node.querySelector(":scope>.capability-conclusion");
        // Preserve full metric rows and their judgments when a populated card
        // exceeds one page. Repeated titles identify each continuation.
        const chunks=[...(conclusion?[conclusion]:[]),...metrics];
        let fragment=null;
        for(const chunk of chunks){
          if(!fragment){
            fragment=node.cloneNode(false);
            if(title)fragment.append(title.cloneNode(true));
            fragment.append(chunk.cloneNode(true));
            if(!moveIfNeeded(fragment,true))throw new Error("PDF 中单项能力分析超过一页，无法完整导出。");
            continue;
          }
          const copy=chunk.cloneNode(true);
          fragment.append(copy);
          if(fits())continue;
          copy.remove();
          if(fragment.children.length<=(title?1:0)){fragment.remove();throw new Error("PDF 中单项能力分析超过一页，无法完整导出。");}
          newPage();
          fragment=node.cloneNode(false);
          fragment.dataset.pdfContinuation="true";
          if(title)fragment.append(title.cloneNode(true));
          fragment.append(copy);content.append(fragment);
          if(!fits())throw new Error("PDF 中单项能力分析超过一页，无法完整导出。");
        }
        return;
      }
      if (node.matches(".card,[data-pdf-atomic][data-pdf-section]")) {
        // Oversized cards paginate their semantic children whether the
        // capability overview is a list or a radar. Short cards stay intact.
        for (const block of collectBlocks(node, { keepCardHead: true })) {
          block.element.dataset.pdfBlockIndex = node.dataset.pdfBlockIndex;
          addBlock(block);
        }
        return;
      }
      const images = [...node.querySelectorAll("img")];
      if (node.tagName === "IMG") images.push(node);
      if (images.length === 1) {
        const image = images[0];
        const available =
          PAGE.bodyHeight * MM -
          headings.reduce((sum, heading) => {
            content.append(heading);
            const height = heading.getBoundingClientRect().height + 12;
            heading.remove();
            return sum + height;
          }, 0) -
          32;
        const ratio = image.naturalWidth / image.naturalHeight;
        const width = Math.min(
          (PAGE.width - 2 * PAGE.marginX) * MM,
          available * ratio,
        );
        image.style.setProperty("width", width + "px", "important");
        image.style.setProperty("height", width / ratio + "px", "important");
        if (moveIfNeeded(node, true)) return;
      }
      // No cropped or silently omitted blocks are accepted.
      throw new Error("PDF 中有超过一页的图表或卡片，无法完整导出。");
    }
    function addBlock(block) {
      if (block.keepWithNext) return headings.push(block.element);
      if (block.kind === "pair") placePair(block.element);
      else if (block.kind === "table") placeTable(block.element);
      else if (block.kind === "text") placeText(block.element);
      else placeAtomic(block.element);
    }
    function addGroup(blocks) {
      const wrapper = element(
        "div",
        "ringside-pdf-test-group ringside-pdf-block",
      );
      wrapper.dataset.pdfTestGroup = blocks[0].group;
      blocks.forEach((block) => wrapper.append(block.element));
      const capacity =
        content.getBoundingClientRect().height -
        parseFloat(root.getComputedStyle(content).paddingTop) -
        2;
      function measurements() {
        const previous = content.lastElementChild;
        const copies = appendHeadings();
        content.append(wrapper);
        const rect = wrapper.getBoundingClientRect();
        const start = copies[0]?.getBoundingClientRect().top ?? rect.top;
        const charts = (node) =>
          [...node.querySelectorAll("img[data-pdf-chart]")].map((image) => ({
            image,
            rect: image.getBoundingClientRect(),
          }));
        const result = {
          groupHeight: rect.height,
          combinedHeight: rect.bottom - start,
          currentOverflow:
            rect.bottom - content.getBoundingClientRect().bottom + 2,
          images: charts(wrapper),
          previousImages: previous?.matches(".ringside-pdf-test-group")
            ? charts(previous)
            : [],
        };
        wrapper.remove();
        copies.forEach((heading) => heading.remove());
        return result;
      }
      function reduceCharts(images, required) {
        const entries = images.map(({ image, rect }) => {
          const originalHeight =
            Number(image.dataset.pdfOriginalHeight) || rect.height;
          return {
            image,
            rect,
            originalHeight,
            budget: Math.max(0, rect.height - originalHeight * 0.85),
          };
        });
        const budget = entries.reduce((sum, entry) => sum + entry.budget, 0);
        if (!budget || required > budget) return false;
        entries.forEach(
          ({ image, rect, originalHeight, budget: available }) => {
            const ratio = 1 - (required * available) / budget / rect.height;
            image.dataset.pdfOriginalHeight = originalHeight;
            image.style.setProperty(
              "width",
              rect.width * ratio + "px",
              "important",
            );
            image.style.setProperty(
              "height",
              rect.height * ratio + "px",
              "important",
            );
          },
        );
        return true;
      }
      let measured = measurements();
      const primaryPair = wrapper.querySelector('[data-pdf-pair][data-pdf-primary-layout="side-by-side"]');
      // Only groups that fit a full page are kept together. Long tables and
      // tall multi-panel tests retain the existing per-block pagination.
      if (measured.groupHeight <= capacity) {
        // A small fit adjustment across two adjacent tests avoids a mostly
        // empty page for a short result. Each chart retains at least 85% of
        // its initial display size; its source pixels and axis text stay intact.
        if (
          !primaryPair && measured.currentOverflow > 0 &&
          measured.previousImages.length &&
          reduceCharts(
            [...measured.previousImages, ...measured.images],
            measured.currentOverflow + 4,
          )
        ) {
          measured = measurements();
        }
        const overflow = measured.combinedHeight - capacity;
        if (!primaryPair && overflow > 0 && reduceCharts(measured.images, overflow + 4))
          measured = measurements();
        if (measured.combinedHeight <= capacity && moveIfNeeded(wrapper, true))
          return;
      }
      blocks.forEach(addBlock);
    }
    newPage();
    return {
      add: addBlock,
      addGroup,
      startSection() {
        headings.length = 0;
        if (content.childElementCount) newPage();
      },
      finish() {
        // A section with no reader content must not leave an orphan title at
        // the bottom of the report. Empty-state content is supplied by the UI.
        headings.length = 0;
        // Empty reports still produce a readable one-page document.
        if (pages.length === 1 && !content.childElementCount)
          content.append(
            element("p", "ringside-pdf-block", "尚未录入测试数据。"),
          );
        pages.forEach((page, index) => {
          page.querySelector(".ringside-pdf-page-number").textContent =
            index + 1 + " / " + pages.length;
        });
        return pages;
      },
    };
  }

  function prepareLongitudinalSummary(source) {
    if (source.dataset.longitudinal !== "true") return;
    source.querySelectorAll(".longitudinal-summary-changes .longitudinal-summary-names").forEach(node => {
      const limit = Math.ceil(parseFloat(getComputedStyle(node).lineHeight) * 3);
      if (!Number.isFinite(limit) || node.scrollHeight <= limit) return;
      const characters = Array.from(node.textContent);
      node.style.display = "block";
      node.style.webkitLineClamp = "unset";
      node.style.overflow = "visible";
      let low = 0, high = characters.length - 1, length = 0;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        node.textContent = characters.slice(0, middle).join("").trimEnd() + "…";
        if (node.scrollHeight <= limit) { length = middle; low = middle + 1; }
        else high = middle - 1;
      }
      node.textContent = characters.slice(0, length).join("").trimEnd() + "…";
    });
  }

  // Move the very same paginated nodes into a native modal. Scaling the paper
  // with a transform keeps table widths, wrapped text and page breaks intact.
  function showPreview(pages, diagnostics) {
    const dialog = element("dialog", "mb-pdf-preview no-print");
    dialog.setAttribute("aria-label", "A4 分页预览");
    const style = element("style");
    style.textContent = CSS + `
      dialog.mb-pdf-preview{width:min(1000px,96vw);height:94vh;max-width:96vw;max-height:96vh;padding:0;margin:auto;background:var(--bg,#f5f5f7);color:var(--ink,#232427);border:0;border-radius:12px;box-shadow:0 12px 52px #16171a42;overflow:hidden}
      dialog.mb-pdf-preview[open]{display:flex;flex-direction:column}
      dialog.mb-pdf-preview::backdrop{background:#16171a66}
      .mb-pdf-bar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 16px;background:white;border-bottom:1px solid var(--line,#e7e7ea);font:14px/1.5 ${FONT}}
      .mb-pdf-bar strong{font-size:15px;margin-right:auto}
      .mb-pdf-bar button,.mb-pdf-bar select{min-height:36px;border:1px solid #d5d5da;border-radius:8px;padding:5px 10px;color:inherit;background:white;font:inherit;cursor:pointer}
      .mb-pdf-bar button:hover,.mb-pdf-bar select:hover{background:var(--surface-soft,#f7f7f8)}
      .mb-pdf-bar :is(button,select):focus-visible{outline:2px solid var(--accent,#303238);outline-offset:2px}
      @media (max-width:760px){.mb-pdf-bar{gap:6px;padding:8px}.mb-pdf-bar :is(button,select){min-height:44px;font-size:16px}}
      .mb-pdf-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px 0}
      .mb-pdf-sheet{margin:0 auto 14px;overflow:hidden;background:white;box-shadow:0 1px 6px #16171a20}
      .mb-pdf-sheet .ringside-pdf-page{transform-origin:top left}
      .mb-pdf-alert{flex-shrink:0;padding:8px 16px;background:#fff5e3;color:#774915;max-height:15vh;overflow:auto;font:13px/1.5 ${FONT}}
    `;
    const bar = element("div","mb-pdf-bar");
    const sheetList = element("div","mb-pdf-scroll");
    const picker = element("select");
    picker.setAttribute("aria-label","跳转至页码");
    const zoom = element("button","","原始大小");
    const close = element("button","","关闭");
    zoom.type = close.type = "button";
    bar.append(element("strong","","A4 分页预览 · 共 " + pages.length + " 页"),picker,zoom,close);
    dialog.append(style,bar);
    const warnings = [...new Set(diagnostics.layoutIssues.map(issue => "第 " + issue.page + " 页，" + issue.message))];
    if (warnings.length) dialog.append(element("div","mb-pdf-alert",warnings.join("。")));
    const original = pages[0].getBoundingClientRect();
    const sheets = pages.map((page,index) => {
      const sheet = element("div","mb-pdf-sheet");
      sheet.append(page);
      sheetList.append(sheet);
      picker.add(new Option("第 " + (index + 1) + " 页",String(index)));
      return sheet;
    });
    dialog.append(sheetList);
    let fit = true;
    function resize() {
      zoom.hidden = sheetList.clientWidth >= original.width + 24;
      const scale = fit ? Math.min(1,Math.max(0.1,(sheetList.clientWidth - 24) / original.width)) : 1;
      sheets.forEach((sheet,index) => {
        sheet.style.width = original.width * scale + "px";
        sheet.style.height = original.height * scale + "px";
        pages[index].style.transform = "scale(" + scale + ")";
      });
    }
    function jump() {
      sheetList.scrollTop = sheets[picker.selectedIndex].offsetTop - sheetList.offsetTop - 14;
    }
    const observer = new ResizeObserver(resize);
    function dispose() {
      observer.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
    }
    close.addEventListener("click",dispose);
    dialog.addEventListener("close",dispose,{once:true});
    picker.addEventListener("change",jump);
    zoom.addEventListener("click",() => {
      fit = !fit;
      zoom.textContent = fit ? "原始大小" : "适应宽度";
      resize(); jump();
    });
    sheetList.addEventListener("scroll",() => {
      picker.selectedIndex = Math.max(0,Math.min(sheets.length - 1, Math.floor((sheetList.scrollTop + sheetList.clientHeight / 3) / (sheets[0].offsetHeight + 14))));
    },{passive:true});
    try {
      document.body.append(dialog);
      dialog.showModal();
      resize();
      observer.observe(sheetList);
      close.focus();
      return { pageCount:pages.length, layoutIssues:diagnostics.layoutIssues, dispose };
    } catch (error) {
      dispose();
      throw error;
    }
  }

  async function prepareDocument(snapshot, reportElement, mode, options = {}) {
    const initial = {
      status: "building",
      recordId: snapshot?.recordId || "",
    };
    // Each job keeps its own diagnostics even if a report preview is opened
    // while a batch is rendering in the background.
    let diagnostics = initial;
    lastDiagnostics = diagnostics;
    let source, captured;
    // Capture the DOM before any asynchronous work or user navigation occurs.
    try {
      if (!reportElement || reportElement.nodeType !== 1)
        throw new Error("未找到可导出的报告页面。");
      if (mode === "build" && (
        typeof root.html2canvas !== "function" ||
        typeof root.jspdf?.jsPDF !== "function"
      ))
        throw new Error("离线 PDF 组件未加载，请使用完整报告文件。");
      captured = JSON.parse(JSON.stringify(snapshot || {}));
      source = cleanClone(reportElement,captured);
    } catch (error) {
      lastDiagnostics = {
        ...diagnostics,
        status: "failed",
        error: error.message || String(error),
      };
      throw error;
    }
    const stage = element("div", "ringside-pdf-stage");
    stage.setAttribute("aria-hidden", "true");
    const style = element("style");
    style.textContent = CSS;
    stage.append(style, source);
    document.body.append(stage);
    try {
      progress(options.onProgress, "prepare", 0, 0, 0);
      await document.fonts.ready;
      prepareLongitudinalSummary(source);
      await readyImages(source);
      const primaryLayouts = layoutPrimaryPairs(source, stage);
      root.RingsideReport.layoutCharts(source, { print: true });
      if (source.dataset.longitudinal === "true") root.RingsideLongitudinalView?.layout(source, { print: true });
      if (source.dataset.team === "true") root.RingsideTeamView.layout(source, { print: true });
      if (source.dataset.horizontal === "true") root.RingsideHorizontalView.layout(source, { print: true });
      freezePrimaryColumns(source);
      await freezeCharts(source);
      const sourceChartCount = source.querySelectorAll(
        "img[data-pdf-chart-index]",
      ).length;
      [...source.querySelectorAll(".test-block,.lvp-card,.fvp-analysis-card")].forEach(
        (group, index) => {
          group.dataset.pdfTestGroup = String(index);
        },
      );
      const rows = annotateRows(source);
      const pairTexts = [
        ...source.querySelectorAll(
          ".detail-data p,.detail-data h3,.detail-data h4,.detail-data summary",
        ),
      ].map((node, index) => {
        node.dataset.pdfPairText = String(index);
        return node.textContent;
      });
      const blocks = collectBlocks(source);
      const paginator = makePaginator(stage, captured);
      // Both narrative sections share one flow, just as in the AI page
      // budget. Only the first populated section starts on a fresh page.
      const firstNarrative = blocks.find(block => block.element.hasAttribute("data-pdf-narrative"));
      for (let index = 0; index < blocks.length;) {
        const block = blocks[index];
        if (block === firstNarrative) paginator.startSection();
        if (block.group == null) {
          paginator.add(block);
          index++;
          continue;
        }
        const group = [];
        while (index < blocks.length && blocks[index].group === block.group)
          group.push(blocks[index++]);
        paginator.addGroup(group);
      }
      const pages = paginator.finish();
      diagnostics = diagnose(
        blocks,
        pages,
        rows,
        captured,
        sourceChartCount,
        pairTexts,
      );
      diagnostics.isometricLayouts = primaryLayouts.filter(layout => layout.testId === "iso");
      diagnostics.imtpLayouts = primaryLayouts.filter(layout => layout.testId === "imtp");
      diagnostics.narrativePages = pages.flatMap((page, index) => page.querySelector('[data-pdf-narrative]') ? [index + 1] : []);
      if (
        diagnostics.missingRows.length ||
        diagnostics.duplicateRows.length ||
        diagnostics.changedRows.length
      )
        throw new Error("PDF 表格完整性检查失败，未导出不完整文件。");
      if (
        diagnostics.missingCharts.length ||
        diagnostics.duplicateCharts.length
      )
        throw new Error("PDF 图表完整性检查失败，未导出不完整文件。");
      // Empty trailing headings are intentionally omitted by the paginator.
      const textLoss = diagnostics.textChecks.filter(
        (check) =>
          !check.exact &&
          !(check.keepWithNext && check.renderedCharacters === 0),
      );
      if (textLoss.length)
        throw new Error("PDF 正文完整性检查失败，未导出不完整文件。");
      source.remove();
      await readyImages(stage);
      diagnostics.layoutIssues = inspectLayout(pages);
      const failure = diagnostics.layoutIssues.find(issue => issue.severity === "error");
      diagnostics.status = failure ? "needs-review" : "prepared";
      lastDiagnostics = diagnostics;
      if (mode === "preview") return showPreview(pages,diagnostics);
      if (mode === "preflight") return JSON.parse(JSON.stringify(diagnostics));
      if (failure) throw new Error("PDF 第 " + failure.page + " 页" + failure.message + "，请在分页预览中核对。");
      progress(options.onProgress, "render", 0, pages.length, 10);
      const doc = new root.jspdf.jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });
      const identity=reportIdentity(captured);
      const properties = {
        title: identity.title,
        subject: identity.subject,
        creator: "MotionBench",
        author: "MotionBench",
      };
      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const canvas = await root.html2canvas(page, {
          scale: PAGE.scale,
          backgroundColor: "#ffffff",
          logging: false,
          allowTaint: false,
          useCORS: false,
          imageTimeout: 15000,
          scrollX: 0,
          scrollY: 0,
          windowWidth: 1280,
          windowHeight: 1200,
          removeContainer: true,
          // Keep the current page, its ancestors and shared styles. Repeated
          // report SVGs and other prepared pages do not belong in this canvas.
          ignoreElements: (element) =>
            element.ownerDocument.body.contains(element) &&
            element.tagName.toLowerCase() !== "style" &&
            !page.contains(element) &&
            !element.contains(page),
        });
        if (!canvas.width || !canvas.height)
          throw new Error("PDF 页面渲染失败。");
        if (index) doc.addPage();
        doc.addImage(
          canvas,
          "PNG",
          0,
          0,
          PAGE.width,
          PAGE.height,
          undefined,
          "FAST",
        );
        canvas.width = canvas.height = 1;
        page.remove();
        progress(
          options.onProgress,
          "render",
          index + 1,
          pages.length,
          10 + Math.round((85 * (index + 1)) / pages.length),
        );
        await new Promise((resolve) => root.setTimeout(resolve, 0));
      }
      const blob = metadataBlob(doc, properties);
      if (!(blob instanceof Blob) || blob.size < 100)
        throw new Error("PDF 文件生成失败。");
      progress(options.onProgress, "complete", pages.length, pages.length, 100);
      diagnostics.status = "complete";
      diagnostics.bytes = blob.size;
      lastDiagnostics = diagnostics;
      return blob;
    } catch (error) {
      lastDiagnostics = {
        ...diagnostics,
        status: "failed",
        error: error.message || String(error),
      };
      throw error;
    } finally {
      stage.remove();
    }
  }

  function measureNarrative(html) {
    const stage = element("div", "ringside-pdf-stage"), style = element("style");
    stage.setAttribute("aria-hidden", "true"); style.textContent = CSS;
    // Measure the same two headings and draft paragraphs as the final PDF.
    // Independently edited exercise cards do not count against the AI limit.
    const draft = root.MBSections.split(html);
    const container = element("div");
    for (const id of ["interpretation", "training"]) {
      if (!draft[id]) continue;
      const section = element("section");
      section.id = id;
      const body = element("div", "narrative");
      body.innerHTML = draft[id];
      section.append(document.getElementById(id).querySelector(".section-heading").cloneNode(true), body);
      container.append(section);
    }
    const source = cleanClone(container);
    stage.append(style, source); document.body.append(stage);
    try {
      const paginator = makePaginator(stage, {});
      collectBlocks(source).forEach(block => paginator.add(block));
      return paginator.finish().length;
    } finally { stage.remove(); }
  }
  async function build(snapshot, reportElement, options = {}) {
    return prepareDocument(snapshot,reportElement,"build",options);
  }
  root.RingsidePDF = { build, measureNarrative };
  root.RingsidePDF.preflight = (snapshot, reportElement, options) => prepareDocument(snapshot,reportElement,"preflight",options);
  root.RingsidePDF.preview = (snapshot, reportElement, options) => prepareDocument(snapshot,reportElement,"preview",options);
  Object.defineProperty(root.RingsidePDF, "lastDiagnostics", {
    enumerable: true,
    get: () => lastDiagnostics && JSON.parse(JSON.stringify(lastDiagnostics)),
  });
})(window);
