"use strict";
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const {chromium}=require('./helpers/playwright.cjs'),{createFixture}=require('./helpers/longitudinal-fixture.cjs');
const root=path.resolve(__dirname,'..'),channel=process.argv.includes('--edge')?'msedge':'chrome',pdf=process.argv.includes('--pdf');
const out=path.resolve(root,process.argv.includes('--artifact-dir')?process.argv[process.argv.indexOf('--artifact-dir')+1]:'output/playwright/horizontal-2.25.0/'+channel),source=path.join(root,'MotionBench.html'),hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const projection=()=>{const m=App.getHorizontal();return {basis:m.fingerprint,participants:m.participants.map(p=>[p.athleteId,p.recordId]),references:m.references.map(r=>({id:r.id,rows:r.projects.flatMap(p=>p.metrics).map(row=>({id:row.id,cells:row.cells.map(c=>c?.value??null),benchmark:row.benchmark}))})),narrative:App.getHorizontalDocument().narrative.text};};
async function main(){
 fs.mkdirSync(out,{recursive:true});const result={synthetic:true,channel,sourceHash:hash(source),runnerSha256:hash(__filename),checks:[],errors:[],pass:false};let browser,page,context,ids,baseline;
 const check=async(name,fn)=>{await fn();result.checks.push(name);console.log('PASS '+name);};
 const watch=p=>p.on('pageerror',e=>result.errors.push(e.stack||e.message));
 const ready=async p=>{await p.waitForFunction(()=>window.App?.ready);assert.equal(await p.evaluate(()=>App.ready),true,await p.locator('#startupStatus').innerText());};
 const download=async kind=>{const event=page.waitForEvent('download',{timeout:900000});event.catch(()=>{});await page.evaluate(kind=>App['download'+kind](),kind);if(kind==='PDF')assert.equal(await page.evaluate(()=>RingsidePDF.lastDiagnostics?.status),'complete',await page.locator('#toast').innerText());const item=await event;assert.equal(await item.failure(),null);const file=path.join(out,'horizontal.'+kind.toLowerCase());await item.saveAs(file);return file;};
 try{
  browser=await chromium.launch({channel});context=await browser.newContext({viewport:{width:1440,height:1000}});page=await context.newPage();watch(page);await page.goto(pathToFileURL(source).href);await ready(page);
  await check('create isolated current-profile reference population',async()=>{
   ids=await page.evaluate(async factory=>{
    const f=(0,eval)('('+factory+')')(window,3),M=RingsideModel,lib=M.libraryDefaults();lib.schema=3;
    // The fixture changes birth date and period dates on an 18-year-old
    // sample. Derive each real test-day age before freezing the baseline.
    for(const record of f.records)M.applyAge(record,record.athlete.birthDate);
    lib.classifications={version:1,sports:[{id:'sport-a',name:'综合运动甲',subdivisionLabel:'主要位置'},{id:'sport-b',name:'综合运动乙',subdivisionLabel:'项目小项'}],subdivisions:[{id:'position-a',sportId:'sport-a',name:'位置一'},{id:'position-b',sportId:'sport-b',name:'位置一'}],ageBands:[{id:'age-adult',name:'20–29岁',min:20,max:29}]};
    lib.groups=[{id:'team-a',name:'合成一队'},{id:'team-b',name:'合成二队'}];lib.catalog=f.catalog;
    lib.catalog.tests.find(t=>t.id==='cmj').description='横向跳跃 <em>项目介绍</em>';
    lib.catalog.definitions.forEach(d=>{if(d.id.startsWith('long_')){d.directionStatus='confirmed';d.resultMeaning='numeric';if(d.id==='long_unknown')d.direction='none';}});
    lib.evaluationProfiles=[RingsideEvaluation.serializeProfile(f.profile)];lib.defaultEvaluationProfileId=f.profile.id;
    lib.athletes=Array.from({length:3},(_,i)=>{const id='horizontal-athlete-'+i,name=i===1?'横向比较长姓名运动员·用于检查表头与图例完整显示':'横向合成队员'+(i+1),records=f.records.map((source,j)=>{const r=structuredClone(source);r.athleteId=id;r.recordId='horizontal-record-'+i+'-'+j;r.athlete.name=name;r.athlete.sex='男';r.athlete.sport=i===2?'综合运动乙':'综合运动甲';r.evaluationProfileId=f.profile.id;r.data.cmj.forEach(row=>row.height+=i*5);if(i===0&&j===0)r.data.cmj.forEach(row=>row.height+=40);return r;});return {id,name,profile:{...M.profileFromRecord(records[0]),sportId:i===2?'sport-b':'sport-a',subdivisionId:i===2?'position-b':'position-a'},groupId:i===2?'team-b':'team-a',archived:i===2,deletedAt:null,records};});
    lib.activeAthleteId=lib.athletes[0].id;lib.activeRecordId=lib.athletes[0].records[0].recordId;await App.importPayload(lib,'replace-library');await App.showReport(false);return {people:lib.athletes.map(a=>a.id),records:lib.athletes.map(a=>a.records.map(r=>r.recordId)),profileId:f.profile.id};
   },createFixture.toString());
   baseline=await page.evaluate(async ids=>Promise.all(ids.records.flat().map(id=>App.getRepository().loadRecord(id))),ids);
  });
  const next=()=>page.locator('#reportWorkflowNext').click();
  const selection=page.locator('#reportSelection'),dialog=page.locator('#reportReferenceDialog');
  const editSelection=async()=>{
   await page.locator('[data-workspace-nav="reports"]').click();
   await page.locator('input[name="reportFamily"][value="personal"]').check();await next();
   assert.equal(await page.evaluate(()=>App.getReportSetup().step),2);
  };
  const confirmReference=async()=>{
   await dialog.locator('[data-reference-confirm]').click();await dialog.waitFor({state:'hidden'});
  };
  await check('setup requires explicit window and creates two reference groups',async()=>{
   await editSelection();await selection.locator('[data-analysis-mode]').selectOption('horizontal');
   for(const person of ids.people.slice(0,2))await selection.locator(`[data-select-athlete="${person}"]`).check();
   for(const [sample,label] of [['latest','数据库男性 · 最近测试'],['period-record','数据库男性 · 阶段纪录']]){
    await selection.locator('[data-add-reference]').click();
    await dialog.locator('[data-reference-confirm]').click();
    assert.match(await dialog.innerText(),/请选择统计时间窗/);assert.equal(await page.evaluate(()=>App.getHorizontal()),null);
    await dialog.locator('[data-reference-field="window.kind"]').selectOption('all');
    await dialog.locator('[data-reference-field="label"]').fill(label);
    await dialog.locator('[data-reference-field="sampling"]').selectOption(sample);
    await confirmReference();
   }
   await next();
   for(const records of ids.records.slice(0,2))await selection.locator(`[data-select-record="${records[2]}"]`).check();
   await next();
   await selection.locator('[data-report-title]').fill('横向比较报告');
   await next();await page.waitForFunction(()=>!App.getReportSetup()&&App.getHorizontal()?.references.length===2);
   await page.locator('#aggMode').selectOption('mean');await page.waitForFunction(()=>App.getHorizontal()?.mode==='mean');
   const facts=await page.evaluate(()=>App.getHorizontal().references.map(ref=>ref.projects.flatMap(p=>p.metrics).find(row=>row.metricId==='cmj_height')?.benchmark));
   assert.equal(facts[0].n,3);assert.equal(facts[0].mean,49);assert.equal(facts[1].mean,61);assert.equal(facts[1].best,80);
   const info=page.locator('.horizontal-test[id$="-cmj"] .test-context');
   assert.equal(await info.count(),1);
   assert.equal(await info.locator('.test-introduction').isVisible(),false);
   await info.locator('summary').press('Enter');
   assert.equal(await info.locator('.test-introduction').innerText(),'横向跳跃 <em>项目介绍</em>');
   assert.equal(await info.locator('em').count(),0);
   await info.locator('summary').press('Space');
   assert.equal(await info.locator('.test-introduction').isVisible(),false);
   assert.ok(await page.locator('#detailContent svg:not(.ui-icon)').count());assert.equal(await page.locator('#reportView').getAttribute('data-horizontal'),'true');
   assert.deepEqual(await page.evaluate(async ids=>Promise.all(ids.records.flat().map(id=>App.getRepository().loadRecord(id))),ids),baseline);
  });
  await check('view selection is independent of sample and survives reopen',async()=>{
   const before=await page.evaluate(projection);const chart=page.locator('.horizontal-test[id$="-cmj"] [data-horizontal-chart="jumps"]');
   await chart.locator('details > summary').click();await chart.locator('[data-horizontal-chart-person]').nth(1).uncheck();
   await page.waitForFunction(()=>App.getHorizontalDocument().views.charts.jumps?.recordIds?.length===1);
   await page.evaluate(()=>App.saveNow());assert.deepEqual(await page.evaluate(projection),before);
   await page.locator('[data-horizontal-view="activeReferenceId"]').selectOption(await page.evaluate(()=>App.getHorizontal().references[1].id));await page.evaluate(()=>App.saveNow());await page.reload();await ready(page);
   assert.equal(await page.evaluate(()=>App.getHorizontalDocument().views.charts.jumps.recordIds.length),1);assert.equal(await page.evaluate(()=>App.getHorizontalDocument().views.activeReferenceId),before.references[1].id);assert.deepEqual(await page.evaluate(projection),before);
  });
  await check('independent narrative and frozen JSON HTML round trips',async()=>{
   await page.evaluate(()=>App.openEntry('narrative'));await page.locator('#interpEditor').fill('横向人工解读：按同条件群体参照安排下一阶段训练。');await page.evaluate(()=>App.showReport(false));await page.evaluate(()=>App.saveNow());assert.match(await page.locator('#narrativeView').innerText(),/横向人工解读/);
   const expected=await page.evaluate(projection),profiles=await page.evaluate(()=>App.getLibrary().evaluationProfiles.map(p=>RingsideEvaluation.serializeProfile(p))),json=await download('JSON'),html=await download('HTML'),payload=JSON.parse(fs.readFileSync(json,'utf8'));assert.equal(payload.kind,'horizontal-report');assert.equal(payload.library.athletes.length,2);assert.equal(payload.library.athletes.flatMap(a=>a.records).length,2);assert.deepEqual(payload.library.evaluationProfiles,profiles);
   const extra=await context.newPage();watch(extra);await extra.goto(pathToFileURL(html).href);await ready(extra);assert.deepEqual(await extra.evaluate(projection),expected);assert.equal(await extra.evaluate(()=>App.getLibrary().athletes.length),2);
   assert.equal(await extra.locator('.horizontal-test[id$="-cmj"] .test-introduction').textContent(),'横向跳跃 <em>项目介绍</em>');
   await extra.close();
   await page.evaluate(payload=>App.importPayload(payload),payload);assert.deepEqual(await page.evaluate(projection),expected);
   assert.deepEqual(await page.evaluate(async ids=>Promise.all(ids.records.flat().map(id=>App.getRepository().loadRecord(id))),ids),baseline);
  });
  await check('desktop and narrow layout have no page overflow',async()=>{
   await page.screenshot({path:path.join(out,'desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,null,{timeout:10000});
   const sizes=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(sizes.scroll<=sizes.viewport+1,JSON.stringify(sizes));await page.screenshot({path:path.join(out,'mobile.png'),fullPage:true});await page.setViewportSize({width:1440,height:1000});
  });
  await check('peers perspective uses explicit common references',async()=>{
   const expectedProfile=await page.evaluate(()=>App.getLibrary().defaultEvaluationProfileId);await editSelection();
   assert.equal(await selection.locator('[data-edit-reference]').count(),2);
   for(const i of [0,1]){
    await selection.locator('[data-edit-reference]').nth(i).click();
    await dialog.locator('[data-reference-field="sex"]').selectOption('男');await confirmReference();
   }
   await next();await next();await next();
   await page.waitForFunction(()=>!App.getReportSetup()&&App.getHorizontal()?.perspective==='peers');
   assert.deepEqual(await page.evaluate(()=>App.getHorizontalDocument().configuration.references.map(r=>r.sex)),['男','男']);
   assert.equal(await page.evaluate(()=>App.getHorizontal().profile.id),expectedProfile);
  });
  await check('saved evidence refreshes only on request and preserves narrative',async()=>{
   const before=await page.evaluate(projection),recordId=ids.records[2][2],original=await page.evaluate(async id=>App.getRepository().loadRecord(id),recordId);
   await page.evaluate(async original=>{const next=structuredClone(original);next.data.cmj.forEach(row=>row.height+=6);await App.getRepository().saveRecords([next],{expectedRecords:{[next.recordId]:JSON.stringify(original)}});},original);
   await page.reload();await ready(page);assert.deepEqual(await page.evaluate(projection),before);
   await page.locator('[data-horizontal-refresh]').click();await page.waitForFunction(basis=>App.getHorizontal()?.fingerprint!==basis,before.basis);await page.waitForFunction(()=>!document.querySelector('[data-horizontal-refresh]')?.disabled);assert.equal(await page.evaluate(()=>App.getHorizontalDocument().narrative.text),before.narrative);
   const changed=await page.evaluate(()=>App.getHorizontal().references[0].projects.flatMap(p=>p.metrics).find(r=>r.metricId==='cmj_height').benchmark.mean);assert.equal(changed,51);
   await page.evaluate(async original=>{const current=await App.getRepository().loadRecord(original.recordId);await App.getRepository().saveRecords([original],{expectedRecords:{[original.recordId]:JSON.stringify(current)}});},original);await page.locator('[data-horizontal-refresh]').click();await page.waitForFunction(()=>App.getHorizontal().references[0].projects.flatMap(p=>p.metrics).find(r=>r.metricId==='cmj_height').benchmark.mean===49);await page.waitForFunction(()=>!document.querySelector('[data-horizontal-refresh]')?.disabled);
  });
  await check('PDF range and sample details use frozen references',async()=>{
   // Printing follows the active reference and the on-screen disclosure state.
   for(const ref of await page.evaluate(()=>App.getHorizontal().references.map(r=>r.id))){
    await page.locator('[data-horizontal-view="activeReferenceId"]').selectOption(ref);
    await page.locator(`[data-horizontal-reference="${ref}"]`).waitFor();
    const rawIssues=await page.locator('.horizontal-test').evaluateAll(tests=>tests.filter(test=>{
     const folds=test.querySelectorAll('details[data-raw-trials]');
     if(folds.length>1)return true;
     return [...folds].some(fold=>fold.querySelector('details')||!fold.querySelector('section[data-horizontal-raw-key] > h5')||!fold.querySelector('tbody tr'));
    }).map(test=>test.id));
    assert.deepEqual(rawIssues,[]);
    await page.locator('.horizontal-test details[data-raw-trials]').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
    const sample=page.locator('[data-horizontal-samples]');
    if(!await sample.evaluate(n=>n.open))await sample.locator(':scope>summary').click();
    assert.equal(await page.locator('[data-horizontal-sample-data] .horizontal-samples-table tbody tr').count(),3);
    assert.equal(await page.evaluate(()=>App.saveNow()),true);
    const print=await page.evaluate(()=>{
     const live=document.querySelector('#reportView'),node=live.cloneNode(true);
     const keys=host=>[...host.querySelectorAll('[data-horizontal-raw-key]')].map(n=>n.dataset.horizontalRawKey);
     node.querySelector('.horizontal-test .test-context').open=true;
     RingsideHorizontalView.preparePrint(node,App.getHorizontal(),App.getHorizontalDocument().views);
     return {introductions:node.querySelectorAll('.test-context').length,references:[...node.querySelectorAll('[data-horizontal-reference]')].map(n=>n.dataset.horizontalReference),
       raw:keys(node),expected:keys(live),direction:!!node.querySelector('#directionMetrics'),samples:node.querySelectorAll('.horizontal-samples-table tbody tr').length};
    });
    assert.equal(print.introductions,0);assert.deepEqual(print.references,[ref]);assert.ok(print.raw.length>0);assert.deepEqual(print.raw,print.expected);
    assert.equal(print.raw.length,new Set(print.raw).size);assert.equal(print.direction,false);assert.equal(print.samples,3);
   }
  });
  if(pdf)await check('PDF retains complete active comparison, long labels and horizontal metadata',async()=>{
   const panel=page.locator('.horizontal-test[id$="-cmj"] .horizontal-curve-panel').filter({has:page.locator('[data-horizontal-chart="jumps"]')});
   const choice=panel.locator('[data-horizontal-chart-person]').nth(1);
   if(!await choice.isChecked()){
    if(!await choice.isVisible())await panel.locator('details > summary').click();
    await choice.check();
   }
   await page.waitForFunction(()=>App.getHorizontalDocument().views.charts.jumps.recordIds.length===2);
   assert.equal(await page.evaluate(()=>App.saveNow()),true);
   const labels=(await panel.locator('svg text').allTextContents()).join('');
   assert.ok(labels.includes('横向比较长姓名运动员·用于检查表头与图例完整显示'));
   assert.ok(labels.includes('2026-03-20'));assert.ok(!labels.includes('…'));
   await page.evaluate(()=>{
    window.__horizontalPDFPages=[];
    const original=html2canvas;
    window.html2canvas=async function(node,...args){
     if(node.classList?.contains('ringside-pdf-page'))__horizontalPDFPages.push({
      header:node.querySelector('.ringside-pdf-page-head')?.textContent,
      athleteFields:[...node.querySelectorAll('.hero [data-athlete-field]')].map(n=>n.dataset.athleteField)
     });
     return original.call(this,node,...args);
    };
   });
   const file=await download('PDF'),d=await page.evaluate(()=>RingsidePDF.lastDiagnostics);
   fs.writeFileSync(path.join(out,'pdf-diagnostics.json'),JSON.stringify(d,null,2));
   assert.equal(d.status,'complete');assert.ok(d.pageCount>0);
   for(const key of ['missingRows','duplicateRows','changedRows','missingCharts','duplicateCharts'])assert.deepEqual(d[key],[],key);
   const pages=await page.evaluate(()=>window.__horizontalPDFPages);
   assert.equal(pages.length,d.pageCount);
   for(const info of pages){assert.match(info.header,/横向比较报告 · 2 名运动员/);assert.deepEqual(info.athleteFields,[]);}
   const metadata=JSON.parse(execFileSync('python',['-X','utf8','-c','import json,sys,pymupdf; from pypdf import PdfReader; m=PdfReader(sys.argv[1]).metadata; native=pymupdf.open(sys.argv[1]).metadata; print(json.dumps({"title":m.title,"subject":m.subject,"mupdf":{"title":native["title"],"subject":native["subject"]}},ensure_ascii=False))',file],{encoding:'utf8'}));
   assert.equal(metadata.title,'横向比较报告');assert.equal(metadata.subject,'横向比较报告 · 2 名运动员');
   assert.deepEqual(metadata.mupdf,{title:metadata.title,subject:metadata.subject});
   fs.writeFileSync(path.join(out,'pdf-metadata.json'),JSON.stringify(metadata,null,2));
  });
  assert.deepEqual(result.errors,[]);result.pass=true;
 }catch(error){result.failure=error.stack||String(error);if(page){result.failureState=await page.evaluate(()=>({toast:document.querySelector('#toast')?.textContent,revision:App.getHorizontalDocument()?.revision,configuration:App.getHorizontalDocument()?.configuration,cmj:App.getHorizontal()?.references.map(ref=>ref.projects.flatMap(p=>p.metrics).find(r=>r.metricId==='cmj_height')?.benchmark.mean)})).catch(()=>null);await page.screenshot({path:path.join(out,'failure.png'),fullPage:true}).catch(()=>{});}throw error;}
 finally{result.finished=new Date().toISOString();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(result,null,2));await browser?.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
