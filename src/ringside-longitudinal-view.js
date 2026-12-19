(function (root) {
  "use strict";
  const N = value => root.Calc.num(value), E = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const F = (value, digits = 2) => N(value) === null ? "—" : Number(value).toLocaleString("zh-CN", { maximumFractionDigits: digits });
  const coordinate = value => Number(value).toFixed(2);
  const theme = root.RingsideReportAppearance?.theme;
  const C = { ink:theme?.ink||"#232427", grid:theme?.grid||"#e7e7ea", muted:theme?.muted||"#63656b", blue:theme?.accent||"#484f5c", green:theme?.rsi||"#484f5c", red:"#ad393d", amber:"#895914" };
  const FONT = root.RingsideReportAppearance?.fontFamily || "DengXian, sans-serif";
  // Draw each presentation attribute once. HTML keeps the first duplicate
  // and standalone SVG parsers reject duplicate attributes altogether.
  const text = (x,y,value,attrs="") => {
    const size = /\bfont-size=/.test(attrs) ? "" : ' font-size="12"';
    const color = /\bfill=/.test(attrs) ? "" : ` fill="${C.ink}"`;
    return `<text x="${coordinate(x)}" y="${coordinate(y)}" font-family="${FONT}"${size}${color} ${attrs}>${E(value)}</text>`;
  };
  const line = (x1,y1,x2,y2,attrs="") => {
    const color = /\bstroke=/.test(attrs) ? "" : ` stroke="${C.grid}"`;
    return `<line x1="${coordinate(x1)}" y1="${coordinate(y1)}" x2="${coordinate(x2)}" y2="${coordinate(y2)}"${color} ${attrs}/>`;
  };
  const dot = (x,y,color,tip,r=3.7,attrs="") => `<circle cx="${coordinate(x)}" cy="${coordinate(y)}" r="${r}" fill="${color}" stroke="white" stroke-width="1.3" ${attrs}><title>${E(tip)}</title></circle>`;
  const markerPoint = (x,y,color,tip,shape,r=4,attrs="") => shape==="diamond"?`<path d="M${x} ${y-r} L${x+r} ${y} L${x} ${y+r} L${x-r} ${y}Z" fill="${color}" stroke="white" ${attrs}><title>${E(tip)}</title></path>`:shape==="triangle"?`<path d="M${x} ${y-r} L${x+r} ${y+r} L${x-r} ${y+r}Z" fill="${color}" stroke="white" ${attrs}><title>${E(tip)}</title></path>`:dot(x,y,color,tip,r,attrs);
  const points = list => list.map(point => point.map(v => Number(v).toFixed(2)).join(",")).join(" ");
  const polyline = (list,color,attrs="",strokeWidth=1.8) => list.length > 1 ? `<polyline points="${points(list)}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>` : "";
  const svg = (w,h,title,body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${E(title)}" data-pixel-layout="true"><title>${E(title)}</title>${body}</svg>`;
  const chunks = (items, count, overlap = false) => { const result=[]; for(let i=0;i<items.length;i+=Math.max(1,count-(overlap?1:0))){ result.push(items.slice(i,i+count)); if(i+count>=items.length)break; } return result; };
  const range = (values, zero=true) => { const list=values.map(N).filter(v=>v!==null); let min=zero?Math.min(0,...list):Math.min(...list),max=Math.max(zero?0:-Infinity,...list); if(!list.length)return{min:0,max:1}; if(max===min){min=zero?Math.min(0,min):min-Math.max(1,Math.abs(min)*.1);max+=Math.max(1,Math.abs(max)*.1);} const span=max-min;return{min:min<0?min-span*.08:min,max:max+span*.13}; };
  const periodLabel = period => period.displayLabel || period.label || period.date || period.id;
  const periodDisplay = period => ({id:period.id,date:period.date,label:period.label,displayLabel:period.displayLabel,color:period.color,strokeWidth:period.strokeWidth,latest:period.latest});
  const displayModel = model => root.RingsideReportAppearance && model.appearance?.themeId!==root.RingsideReportAppearance.theme.id?root.RingsideReportAppearance.project(model):model;
  const personLabel = period => String(period.label||period.id||"").replace(/\s*·\s*\d{4}-\d{2}-\d{2}$/,"");
  function labelLines(value,width){const lines=[];let current="",used=0;for(const char of Array.from(String(value||""))){const size=/[^\u0000-\u00ff]/.test(char)?12:/[MW@#]/.test(char)?10:7;if(current&&used+size>width){lines.push(current);current="";used=0;}current+=char;used+=size;}if(current)lines.push(current);return lines;}
  const periodIds = periods => periods.map(p=>p.id || p.recordId);
  const seriesStyles = (series,periods) => series.map(s=>{const period=periods.find(p=>p.id===s.recordId)||periods.find(p=>p.id===s.id)||periods.filter(p=>String(s.id).startsWith(p.id+":")).sort((a,b)=>b.id.length-a.id.length)[0];return period?{...s,displayLabel:s.displayLabel||(s.label?.startsWith(period.label)?periodLabel(period)+s.label.slice(period.label.length):s.label),color:period.color||s.color,strokeWidth:period.strokeWidth||s.strokeWidth||1.8,latest:!!period.latest}:s;});
  const latestAttributes = item => item.latest?' data-latest-test-day="true" style="font-weight:600"':"";
  const swatch = series => {const color=series.color||C.blue,segments=String(series.dash||"").split(/\s+/).map(Number).filter(n=>n>0),stops=[];let offset=0,index=0;while(segments.length&&offset<28){const ink=index%2?"transparent":color;stops.push(ink+" "+offset+"px");offset+=segments[index%segments.length];stops.push(ink+" "+offset+"px");index++;}return `<i aria-hidden="true" style="width:28px;height:${series.strokeWidth||1.8}px;border:0;border-radius:0;flex-shrink:0;background:${E(stops.length?'linear-gradient(to right,'+stops.join(',')+')':color)}"></i>`;};
  const legend = periods => `<div class="longitudinal-legend">${periods.map(p=>`<span${latestAttributes(p)}>${swatch(p)}${E(periodLabel(p))}</span>`).join("")}</div>`;
  const recordLegend = periods => {const unique=[...new Map(periods.map(period=>[period.id,period])).values()];return unique.some(period=>periodLabel(period)!==period.date)?legend(unique):"";};
  const empty = message => `<p class="longitudinal-empty">${E(message || "暂无可绘制的结果")}</p>`;
  const printPanel = (html,print) => print?`<div class="longitudinal-print-panel">${html}</div>`:html;
  function pathsWithGaps(list, color, attrs="",strokeWidth=1.8) { let out="", run=[]; for(const point of [...list,null]){if(point)run.push(point);else{out+=polyline(run,color,attrs,strokeWidth);run=[];}}return out; }
  function axis(w,h,{xRange,yRange,rightRange,xLabel,yLabel,rightLabel,top=w<380&&rightRange?58:43,bottom=h-65,left=56,right=w-(rightRange?56:20)}) {
    const x = value => left+(value-xRange.min)/(xRange.max-xRange.min)*(right-left), y = value => bottom-(value-yRange.min)/(yRange.max-yRange.min)*(bottom-top);
    const y2 = value => bottom-(value-rightRange.min)/(rightRange.max-rightRange.min)*(bottom-top);
    let out=text(left,20,yLabel)+text((left+right)/2,h-17,xLabel,'text-anchor="middle"');
    for(let i=0;i<=4;i++){const value=yRange.min+(yRange.max-yRange.min)*i/4;out+=line(left,y(value),right,y(value))+text(left-8,y(value)+4,F(value,1),'text-anchor="end"');}
    for(let i=0;i<=4;i++){const value=xRange.min+(xRange.max-xRange.min)*i/4;out+=text(x(value),bottom+21,F(value,2),'text-anchor="middle"');}
    if(rightRange){out+=text(right,w<380?36:20,rightLabel,'text-anchor="end"');for(let i=0;i<=4;i++){const value=rightRange.min+(rightRange.max-rightRange.min)*i/4;out+=text(right+7,y2(value)+4,F(value,1));}}
    out+=line(left,bottom,right,bottom,`stroke="${C.muted}"`);return{out,x,y,y2,left,right,top,bottom};
  }
  function xy(spec, width, print) {
    const w=Math.max(250,Math.round(width)), h=print?290:330, series=spec.series || [], all=spec.scaleSeries || series;
    const axisValues=right=>all.filter(s=>!!s.right===right).flatMap(s=>s.points.map(p=>p?.y).concat((s.band||[]).flatMap(p=>[p.low,p.high])));
    const xr=spec.xRange || range(all.flatMap(s=>s.points.map(p=>p?.x)),spec.zeroX!==false),yr=spec.yRange || range(axisValues(false).concat((spec.scaleHorizontalMarkers||spec.horizontalMarkers||[]).map(m=>m.y)),spec.zeroY!==false);
    const secondary=all.some(s=>s.right),rr=secondary?spec.rightRange || range(axisValues(true),spec.zeroRight!==false):null;
    const a=axis(w,h,{xRange:xr,yRange:yr,rightRange:rr,xLabel:spec.xLabel,yLabel:spec.yLabel,rightLabel:spec.rightLabel});let out=a.out;
    if(spec.xRange){const clip="longitudinal-clip-"+(++xy.clipId);out+=`<defs><clipPath id="${clip}"><rect x="${a.left}" y="${a.top}" width="${a.right-a.left}" height="${a.bottom-a.top}"/></clipPath></defs><g clip-path="url(#${clip})">`;}
    for(const s of series){const color=s.color || C.blue,scale=s.right?a.y2:a.y;
      if(s.band?.length){const band=s.band.filter(p=>[p.x,p.low,p.high].every(v=>N(v)!==null));out+=`<polygon points="${points(band.map(p=>[a.x(p.x),scale(p.high)]).concat(band.slice().reverse().map(p=>[a.x(p.x),scale(p.low)])))}" fill="${color}" fill-opacity=".08"><title>${E(periodLabel(s)+" · 原剖面拟合区间")}</title></polygon>`;}
      const list=s.points.map(p=>p&&N(p.x)!==null&&N(p.y)!==null?[a.x(p.x),scale(p.y)]:null);
      if(s.connect!==false){
        if(s.points.some(p=>p?.derived))for(let i=1;i<list.length;i++){if(list[i-1]&&list[i])out+=polyline([list[i-1],list[i]],color,`${s.points[i-1]?.derived||s.points[i]?.derived?'stroke-dasharray="5 4"':""} data-longitudinal-series="${E(s.id || s.label)}"`,s.strokeWidth);}
        else out+=pathsWithGaps(list,color,`${s.dash?'stroke-dasharray="'+E(s.dash)+'"':""} data-longitudinal-series="${E(s.id || s.label)}"`,s.strokeWidth);
      }
      if(s.pointsVisible!==false)s.points.forEach((p,i)=>{if(list[i])out+=markerPoint(...list[i],color,`${periodLabel(s)} · ${spec.xLabel} ${F(p.x)} · ${s.right?spec.rightLabel:spec.yLabel} ${F(p.y)}${p.note?" · "+p.note:""}`,p.shape||s.shape||(p.derived?"diamond":"circle"),(s.connect===false?4:3)+(s.latest ? .5 : 0),s.latest?'data-latest-test-day="true"':"");});
    }
    for(const marker of spec.markers || [])if(N(marker.x)!==null&&marker.x>=xr.min&&marker.x<=xr.max){out+=line(a.x(marker.x),a.top,a.x(marker.x),a.bottom,`stroke="${marker.color || C.muted}" stroke-dasharray="4 4" data-threshold-record="${E(marker.recordId||"")}" data-threshold-label="${E(marker.label)}"`)+(marker.legend?"":text(a.x(marker.x)+3,a.top+12,E(marker.label),'font-size="9"'));}
    for(const marker of spec.horizontalMarkers || [])if(N(marker.y)!==null)out+=line(a.left,a.y(marker.y),a.right,a.y(marker.y),`stroke="${marker.color || C.muted}" stroke-dasharray="6 4"`);
    if(spec.xRange)out+="</g>";
    const key=`<div class="longitudinal-curve-key">${series.map(s=>{const markers=(spec.horizontalMarkers||[]).filter(m=>m.recordId===s.recordId&&N(m.y)!==null),thresholds=s.markerLegend?(spec.markers||[]).filter(m=>m.legend&&m.recordId===s.recordId&&N(m.x)!==null):[],label=periodLabel(s)+markers.map(m=>" · "+m.label.slice(m.label.lastIndexOf(" · ")+3)).join("")+thresholds.map(m=>" · "+m.label+" "+F(m.x,6)+" m/s").join("");return `<span${latestAttributes(s)}${markers.length?' data-reference-label="'+E(s.recordId)+'"':""}>${swatch(s)}${E(label)}</span>`;}).join("")}</div>`;
    return svg(w,h,spec.title,out)+key+(spec.note?`<p class="longitudinal-chart-note">${E(spec.note)}</p>`:"");
  }
  xy.clipId=0;
  function radar(spec,width,print) {
    const axes=spec.axes || [], series=spec.series || [], w=Math.max(250,Math.round(width)), count=axes.length;
    if(!count)return empty("尚无已测维度");
    if (spec.overview && count < 3) {
      // A fixed table ignores minimum cell widths. Size the table itself and
      // keep long participant names separate from their measurement dates.
      const header = item => {
        const label = String(periodLabel(item));
        const parts = label.match(/^(.*)\s+·\s+(\d{4}-\d{2}-\d{2})$/);
        return parts ? `${E(parts[1])}<small>${E(parts[2])}</small>` : E(label);
      };
      const width = print ? "" : ` style="min-width:${92 + series.length * 112}px"`;
      return `<div class="table-wrap longitudinal-overview-table"><table class="longitudinal-results"${width}><colgroup><col class="overview-metric">${series.map(()=>"<col>").join("")}</colgroup><thead><tr><th scope="col">能力</th>${series.map(s=>`<th scope="col" class="mb-value">${header(s)}</th>`).join("")}</tr></thead><tbody>${axes.map((axis,i)=>`<tr><th scope="row">${E(axis.label)}</th>${series.map(s=>`<td class="mb-value">${N(s.values[i])===null?"—":F(s.values[i],1)+" 分 / 100"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    }
    const scale=spec.max===3?{max:3,ticks:[1,2,3]}:root.RingsideViz.radarScale(spec.max||100),max=scale.max;
    const h=print?295:330, cx=w/2,cy=h/2-5,r=root.RingsideViz.radarRadius(Math.max(35,Math.min(w/2-(count>10?70:65),h/2-52)),count);
    const polar=(index,value)=>{const a=-Math.PI/2+index*2*Math.PI/count;return[cx+Math.cos(a)*r*value/max,cy+Math.sin(a)*r*value/max];};
    const ring=(value,attrs)=>count<3?`<circle cx="${cx}" cy="${cy}" r="${r*value/max}" ${attrs}/>`:`<polygon points="${points(axes.map((_,i)=>polar(i,value)))}" ${attrs}/>`;
    let out="";
    if(spec.risk){
      const mix=(a,b,t)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,"0")).join("");
      out+=ring(3,'fill="#e9f1ec"');
      for(const [boundary,outer,inner]of[[2,"#e9f1ec","#f8edcf"],[1,"#f8edcf","#f5dcd9"]])for(let step=0;step<=12;step++)out+=ring(boundary+.05-step*.1/12,`fill="${mix(outer,inner,step/12)}" data-risk-gradient="${boundary}"`);
    }
    for(const value of scale.ticks)out+=ring(value,`fill="none" stroke="${C.grid}"${spec.risk?' stroke-opacity=".45"':""}`)+(spec.risk?"":text(cx+5,cy-r*value/max+10,F(value,1)+(spec.tickSuffix||""),'font-size="9" data-radar-tick="'+value+'"'));
    axes.forEach((a,i)=>{const edge=polar(i,max);out+=line(cx,cy,...edge);const p=polar(i,max*(1+22/r)),anchor=p[0]<cx-8?"end":p[0]>cx+8?"start":"middle",label=Array.from(String(a.label||a.key)),font=count>10?10:11,room=anchor==="end"?p[0]-6:anchor==="start"?w-p[0]-6:2*Math.min(p[0]-6,w-p[0]-6),length=Math.max(1,Math.floor(room/font)),parts=chunks(label,length).map(part=>part.join(""));parts.forEach((part,j)=>out+=text(p[0],p[1]+(j-(parts.length-1)/2)*14,part,`text-anchor="${anchor}" style="font-size:${font}px" data-longitudinal-axis-label="${E(a.key||a.id||i)}"`));});
    const opacity=Math.max(.035,.14/Math.sqrt(Math.max(1,series.length)));
    for(const s of series){const list=axes.map((_,i)=>N(s.values[i])===null?null:polar(i,s.values[i])),dash=s.dash?' stroke-dasharray="'+E(s.dash)+'"':"";
      if(count>=3){if(list.every(Boolean))out+=`<polygon class="radar-fill" points="${points(list)}" fill="${s.color}" fill-opacity="${opacity}" stroke="${s.color}" stroke-width="${s.strokeWidth||1.8}"${dash}/>`;else{for(let i=0;i<count;i++)if(list[i]&&list[(i+1)%count])out+=`<polygon class="radar-fill" points="${points([[cx,cy],list[i],list[(i+1)%count]])}" fill="${s.color}" fill-opacity="${opacity}" stroke="none"/>`;out+=pathsWithGaps([...list,list[0]],s.color,dash,s.strokeWidth);}}
      list.forEach((p,i)=>{if(p){const grade=spec.risk?root.RingsideResultDisplay.trafficLabel({0:"red",1:"red",2:"amber",3:"green"}[s.values[i]]):F(s.values[i])+(spec.tickSuffix||" / "+max);out+=dot(...p,s.color,`${periodLabel(s)} · ${axes[i].label} ${grade}${s.cells?.[i]?.pain?" · 疼痛":""}`,s.latest?4.1:3.6,s.latest?'data-latest-test-day="true"':"");}});
    }
    return svg(w,h,spec.title,out)+legend(series)+(spec.risk?`<p class="longitudinal-chart-note longitudinal-risk-key">${[["red","#f5dcd9"],["amber","#f8edcf"],["green","#e9f1ec"]].map(([status,color])=>`<span><i style="background:${color}"></i>${E(root.RingsideResultDisplay.trafficLabel(status))}</span>`).join("")}</p>`:spec.fms?'<p class="longitudinal-chart-note">0 疼痛 · 1 未完成 · 2 代偿完成 · 3 无代偿完成</p>':"");
  }
  function columns(spec,width,print) {
    const horizontal=spec.subjectKind==="athlete",w=Math.max(250,Math.round(width)),left=48,right=w-(spec.rsi?48:20),periods=spec.periods,values=spec.values,all=spec.scaleValues || values,nameLines=horizontal?periods.map(p=>labelLines(personLabel(p),Math.max(42,(right-left)/Math.max(1,periods.length)-10))):[],nameHeight=horizontal?Math.max(1,...nameLines.map(lines=>lines.length))*13:0,labelHeight=horizontal?nameHeight+44:74,h=(print?285:330)+(spec.grouped?30:0)+(horizontal?Math.max(0,labelHeight-74):0),top=40,bottom=h-(spec.grouped?labelHeight+30:labelHeight);
    const yr=range(all.map(v=>v?.value).concat(all.map(v=>v?.target)),true), rr=spec.rsi?range(all.map(v=>v?.rsi),true):null,y=v=>bottom-(v-yr.min)/(yr.max-yr.min)*(bottom-top),y2=v=>bottom-v/rr.max*(bottom-top),slot=(right-left)/periods.length,x=i=>left+slot*(i+.5),bw=Math.min(42,slot*.5);
    let out=text(left,18,spec.unit || "结果");for(let i=0;i<=4;i++){const v=yr.min+(yr.max-yr.min)*i/4;out+=line(left,y(v),right,y(v))+text(left-7,y(v)+4,F(v,1),'text-anchor="end"');if(rr)out+=text(right+6,y2(rr.max*i/4)+4,F(rr.max*i/4,2),'fill="'+C.green+'"');}
    if(rr)out+=text(right,18,"RSI · m/s",'text-anchor="end" fill="'+C.green+'"');
    // A mismatch breaks only its incoming segment; subsequent comparable results still join.
    if(!horizontal)for(let i=1;i<values.length;i++)if(values[i]?.groupId===values[i-1]?.groupId&&values[i]?.comparableToPrevious!==false&&N(values[i-1]?.value)!==null&&N(values[i]?.value)!==null)out+=line(x(i-1),y(values[i-1].value),x(i),y(values[i].value),`stroke="${C.muted}" stroke-width="${periods[i].strokeWidth||1.6}" data-observed-change="result"`);
    if(rr&&!horizontal)for(let i=1;i<values.length;i++)if(values[i]?.groupId===values[i-1]?.groupId&&values[i]?.rsiComparableToPrevious!==false&&N(values[i-1]?.rsi)!==null&&N(values[i]?.rsi)!==null)out+=line(x(i-1),y2(values[i-1].rsi),x(i),y2(values[i].rsi),`stroke="${C.muted}" stroke-width="${periods[i].strokeWidth||1.6}" data-observed-change="rsi"`);
    values.forEach((value,i)=>{const v=N(value?.value),date=periods[i].date || periodLabel(periods[i]),markerY=rr&&N(value?.rsi)!==null?y2(value.rsi):null;let resultY=v===null?null:v>=0?y(v)-9:Math.min(bottom+2,y(v)+14);
      if(resultY!==null&&markerY!==null&&resultY-12<=markerY+7&&resultY+4>=markerY-7)resultY=Math.min(resultY,markerY-12);
      if(v!==null){out+=`<rect x="${x(i)-bw/2}" y="${Math.min(y(v),y(0))}" width="${bw}" height="${Math.abs(y(v)-y(0))}" rx="3" fill="${E(periods[i].color||C.blue)}" ${periods[i].kind==="reference"?"data-reference-id":"data-record-id"}="${E(periods[i].id)}"${periods[i].latest?' data-latest-test-day="true"':""}><title>${E(periodLabel(periods[i])+" · "+spec.title+" "+F(v)+" "+spec.unit)}</title></rect>`+text(x(i),resultY,F(v,1),'text-anchor="middle" data-result-label="'+i+'"');}else out+=text(x(i),bottom-10,"—",'text-anchor="middle"');
      if(markerY!==null){const labelY=[markerY-13,markerY-31,markerY+20,markerY+38].find(candidate=>candidate>=top-12&&candidate<=bottom+2&&(resultY===null||Math.abs(candidate-resultY)>=17))??markerY-13,color=periods[i].color||C.green;out+=dot(x(i),markerY,color,`${periodLabel(periods[i])} · RSI ${F(value.rsi)} m/s`,periods[i].latest?5.5:5,'data-rsi-marker="'+i+'"'+(periods[i].latest?' data-latest-test-day="true"':""))+text(x(i),labelY,F(value.rsi),'text-anchor="middle" fill="'+color+'" data-rsi-label="'+i+'"');}
      if(N(value?.target)!==null)out+=line(x(i)-bw,y(value.target),x(i)+bw,y(value.target),`stroke="${C.muted}" stroke-dasharray="4 3"`);
      if(horizontal){out+=nameLines[i].map((name,j)=>text(x(i),bottom+19+j*13,name,'text-anchor="middle" font-size="11"')).join("")+text(x(i),bottom+22+nameHeight,String(periods[i].date||""),`text-anchor="middle" font-size="11" fill="${C.muted}"`);}
      else{out+=text(x(i),bottom+20,String(date).slice(0,4),'text-anchor="middle" font-size="10"'+latestAttributes(periods[i]))+text(x(i),bottom+36,String(date).slice(5),'text-anchor="middle" font-size="11"'+latestAttributes(periods[i]));if(periods[i].label&&periods[i].label!==periods[i].date)out+=text(x(i),bottom+51,periodLabel(periods[i]).match(/#[^ ]+$/)?.[0]||"#"+String(periods[i].id).slice(-4),'text-anchor="middle" font-size="9"');}
    });
    if(spec.grouped){let start=0;while(start<values.length){let end=start+1;while(end<values.length&&values[end]?.groupId===values[start]?.groupId)end++;if(start)out+=line(left+slot*start,top,left+slot*start,bottom,'stroke-dasharray="3 5"');out+=text((x(start)+x(end-1))/2,bottom+(horizontal?labelHeight+8:75),values[start]?.groupLabel||values[start]?.groupId,'text-anchor="middle" font-size="11"');start=end;}}
    const note=[spec.showTitle===false?spec.title:"",rr?"柱：高度（左轴）；点：RSI（右轴）":"",horizontal?"":"连线为相邻实测变化"].filter(Boolean).join(" · ");
    return svg(w,h,spec.title,out)+(horizontal?"":recordLegend(periods))+(note?`<p class="longitudinal-chart-note">${E(note)}</p>`:"");
  }
  function bars(spec,width,print) {
    const horizontal=spec.subjectKind==="athlete", w=Math.max(250,Math.round(width));
    const maxName=Math.max(0,...spec.periods.map(p=>Array.from(personLabel(p)).length));
    const left=horizontal?Math.min(174,Math.max(94,Math.min(maxName*12+16,w*.26))):88;
    const names=spec.periods.map(p=>labelLines(horizontal?personLabel(p):p.date||p.label,left-12));
    const all=spec.scaleValues||spec.values, xr=range(all.flatMap(v=>[v?.value,v?.target,v?.asrEnd]),true);
    const asr=all.some(v=>N(v?.asrEnd)!==null), labelSpace=spec.grouped?21:0;
    const row=Math.max(print?46:52,Math.max(1,...names.map(lines=>lines.length))*15+30)+labelSpace+(asr?12:0);
    const bottom=10+spec.periods.length*row, h=bottom+34;
    const valueWidth=Math.max(32,...all.map(v=>F(v?.value).length*7+6));
    const right=w-valueWidth-8, x=v=>left+(v-xr.min)/(xr.max-xr.min)*(right-left);
    const ticks=(right-left)<170?2:4;
    let out="", labels="";
    for(let i=0;i<=ticks;i++){
      const v=xr.min+(xr.max-xr.min)*i/ticks;
      out+=line(x(v),10,x(v),bottom)+text(x(v),bottom+20,F(v,1),'text-anchor="middle" font-size="11"');
    }
    spec.values.forEach((cell,i)=>{
      const y=10+row*(i+.5)+labelSpace/2-(asr?6:0),v=N(cell?.value),p=spec.periods[i];
      if(spec.grouped&&(i===0||cell?.groupId!==spec.values[i-1]?.groupId))
        out+=text(4,24+i*row,cell?.groupLabel||cell?.groupId,'font-size="11" font-weight="600"');
      const secondary=horizontal?p.date:(p.label&&p.label!==p.date?periodLabel(p).match(/#[^ ]+$/)?.[0]||"#"+p.id.slice(-4):"");
      const primary=names[i], top=y+4-(primary.length-1+(secondary?1:0))*7.5;
      out+=primary.map((name,j)=>text(4,top+j*15,name,'font-size="11"')).join("");
      if(secondary)out+=text(4,top+primary.length*15,secondary,`font-size="11" fill="${C.muted}"`);
      if(v===null)out+=text(left+8,y+4,"—");
      else {
        const end=x(v),start=x(0), target=N(cell.target), extension=N(cell.asrEnd);
        const hasExtension=extension!==null&&extension>=v;
        out+=`<rect x="${Math.min(start,end)}" y="${y-9}" width="${Math.abs(end-start)}" height="18" rx="3" fill="${E(p.color||C.blue)}"${p.latest?' data-latest-test-day="true"':""}><title>${E(periodLabel(p)+" · "+(cell.groupLabel||spec.title)+" "+F(v))}</title></rect>`;
        if(!horizontal&&i&&cell.groupId===spec.values[i-1]?.groupId&&cell.comparableToPrevious!==false&&N(spec.values[i-1]?.value)!==null)
          out+=line(x(spec.values[i-1].value),y-row,end,y,`stroke="${C.muted}" stroke-width="${p.strokeWidth||1.8}" data-observed-change="result"`);
        if(hasExtension){
          out+=`<rect x="${end}" y="${y-9}" width="${x(extension)-end}" height="18" fill="none" stroke="${C.muted}" stroke-dasharray="4 3"/>`;
          out+=text(Math.min(w-92,Math.max(left,end)),y+24,"ASR "+F(extension-v)+" m/s",`font-size="11" fill="${C.muted}"`);
        }
        // Keep numbers close to the measured endpoint. Use a separate
        // baseline when a target or an outlined extension occupies that space.
        const sign=v<0?-1:1, offset=target===null?Infinity:(x(target)-end)*sign;
        const above=hasExtension||(offset>=0&&offset<valueWidth+7)||(v<0&&end-left<valueWidth+8);
        const labelX=above?Math.max(left+valueWidth/2,Math.min(end,w-valueWidth/2-2)):end+sign*7;
        labels+=text(labelX,y+(above?-14:4),F(v),`text-anchor="${above?"middle":v<0?"end":"start"}" font-weight="600" paint-order="stroke" stroke="white" stroke-width="3" stroke-linejoin="round"`);
      }
      if(N(cell?.target)!==null)out+=line(x(cell.target),y-12,x(cell.target),y+12,`stroke="${C.muted}" stroke-dasharray="4 3"`);
    });
    const note=[spec.showTitle===false?[spec.title,spec.unit].filter(Boolean).join(" · "):"",horizontal?"":"连线为相邻实测变化"].filter(Boolean).join(" · ");
    return svg(w,h,spec.title,out+labels)+(horizontal?"":recordLegend(spec.periods))+(note?`<p class="longitudinal-chart-note">${E(note)}</p>`:"");
  }
  function codTrend(spec, width, print) {
    const periods=spec.periods || [], values=spec.values || [], valid=values.some(cell=>N(cell?.value)!==null);
    if (!valid) return empty();
    const w=Math.max(250,Math.round(width)),h=print?290:330,left=56,right=w-20,top=43,bottom=h-65;
    const dates=periods.map(period=>Date.parse(period.date+"T00:00:00Z")),lo=Math.min(...dates),hi=Math.max(...dates),span=hi-lo || 86400000;
    const x=i=>hi===lo?(left+right)/2:left+(dates[i]-lo)/span*(right-left),yr=range(values.map(cell=>cell?.value),true),y=v=>bottom-(v-yr.min)/(yr.max-yr.min)*(bottom-top);
    let out=text(left,20,spec.title+" · "+(spec.unit||"s"));
    for(let i=0;i<=4;i++){const value=yr.min+(yr.max-yr.min)*i/4;out+=line(left,y(value),right,y(value))+text(left-8,y(value)+4,F(value,2),'text-anchor="end"');}
    out+=line(left,bottom,right,bottom,`stroke="${C.muted}"`);
    const ticks=[];
    periods.forEach((period,i)=>{if(!ticks.length||x(i)-x(ticks.at(-1))>=52)ticks.push(i);});
    if(periods.length&&ticks.at(-1)!==periods.length-1){if(ticks.length>1&&x(periods.length-1)-x(ticks.at(-1))<52)ticks.pop();ticks.push(periods.length-1);}
    for(const i of ticks){const date=periods[i].date;out+=text(x(i),bottom+20,date.slice(0,4),'text-anchor="middle" font-size="10"')+text(x(i),bottom+36,date.slice(5),'text-anchor="middle" font-size="11"');}
    values.forEach((cell,i)=>{const value=N(cell?.value),previous=N(values[i-1]?.value);
      if(value===null)return;
      if(i&&previous!==null&&cell.comparableToPrevious!==false)out+=line(x(i-1),y(previous),x(i),y(value),`stroke="${C.muted}" stroke-width="1.8" data-observed-change="result"`);
      const period=periods[i],color=period.color||C.blue;
      out+=dot(x(i),y(value),color,periodLabel(period)+" · "+F(value,2)+" "+(spec.unit||"s"),period.latest?4.5:4,'data-cod-point="'+i+'"')+text(x(i),y(value)-10,F(value,2),'text-anchor="middle"');
    });
    return svg(w,h,spec.title,out)+recordLegend(periods);
  }
  function draw(spec,width=450,print=false) {
    const title=spec.showTitle===false||spec.omitRepeatedTitle?"":`<p class="longitudinal-chart-title">${E(spec.title)}${spec.kind==="bars"&&spec.unit?` · ${E(spec.unit)}`:""}</p>`;
    if(spec.kind==="cod-trend")return title+codTrend(spec,width,print);
    if(spec.cod&&!spec.values?.some(cell=>N(cell?.value)!==null))return empty();
    if(spec.kind==="radar")return title+(print?chunks(spec.series,4,spec.subjectKind!=="athlete"):[spec.series]).map(series=>printPanel(radar({...spec,series},width,print),print)).join("");
    if(["columns","bars"].includes(spec.kind)){
      const subjectWidth=spec.subjectKind==="athlete"?100:56,capacity=spec.kind==="columns"?Math.max(2,Math.floor((width-(spec.rsi?96:68))/subjectWidth)):5,items=spec.periods.map((p,i)=>({p,v:spec.values[i]})),groups=print?chunks(items,capacity,spec.subjectKind!=="athlete"):[items];
      const chartWidth=!print&&spec.kind==="columns"?Math.max(width,(spec.rsi?96:68)+spec.periods.length*subjectWidth):width;
      const content=groups.map(group=>printPanel(spec.kind==="columns"?columns({...spec,periods:group.map(x=>x.p),values:group.map(x=>x.v),scaleValues:spec.scaleValues || spec.values},chartWidth,print):bars({...spec,periods:group.map(x=>x.p),values:group.map(x=>x.v),scaleValues:spec.scaleValues || spec.values},chartWidth,print),print)).join("");
      return title+(!print&&chartWidth>width?`<div class="longitudinal-chart-scroll"><div style="width:${chartWidth}px">${content}</div></div>`:content);
    }
    if(spec.kind==="lvp"){
      const all=spec.series,loads=all.flatMap(s=>s.points.map(p=>p.load)),velocities=all.flatMap(s=>s.points.map(p=>p.velocity)),bandHigh=[];
      for(const s of all){const fit=s.fit;if(fit?.b<0&&fit.a>0)loads.push(-fit.a/fit.b);if(N(s.est?.load)!==null)loads.push(s.est.load);if(fit?.a>0)velocities.push(fit.a);if(fit?.n>=3&&fit.sxx>0&&N(fit.s)!==null){const min=Math.min(...s.points.map(p=>p.load)),max=Math.max(...s.points.map(p=>p.load));for(let i=0;i<=48;i++){const load=min+(max-min)*i/48;bandHigh.push((fit.a+fit.b*load+(fit.tcrit || 2)*fit.s*Math.sqrt(1/fit.n+(load-fit.meanX)**2/fit.sxx))*1.06);}}}
      const axisMax={load:Math.max(5,...loads)*1.065,velocity:Math.max(Math.max(.4,...velocities)*1.13,...bandHigh)};
      return title+(print?chunks(all,4,spec.subjectKind!=="athlete"):[all]).map(series=>printPanel(root.RingsideViz.lvp(series,{...spec.options,axisMax},{width,height:Math.max(print?310:360,280+Math.ceil(series.length/(width>=440?2:1))*24),print}),print)).join("");
    }
    if(spec.kind==="xy"){const ids=[...new Set(spec.series.map(s=>s.recordId).concat((spec.horizontalMarkers||[]).map(m=>m.recordId)))];return title+(print?chunks(ids,spec.rich?2:4,spec.subjectKind!=="athlete"):[ids]).map(group=>printPanel(xy({...spec,series:spec.series.filter(s=>group.includes(s.recordId)),scaleSeries:spec.series,scaleHorizontalMarkers:spec.horizontalMarkers,markers:(spec.markers||[]).filter(m=>!m.recordId||group.includes(m.recordId)),horizontalMarkers:(spec.horizontalMarkers||[]).filter(m=>!m.recordId||group.includes(m.recordId))},width,print),print)).join("");}
    return empty(spec.reason);
  }
  function figure(spec) { return spec.kind==="notice"?empty(spec.reason):`<div class="chart-wrap longitudinal-chart" data-longitudinal-chart="${E(JSON.stringify(spec))}">${draw(spec)}</div>`; }
  function resultPrecision(row) {
    if(N(row.digits)!==null)return row.digits;
    if(row.measurementScale==="ordinal")return 0;
    const id=row.metricId||row.id||"";
    if(/^lvp-fit:.*:slope$/.test(id))return 4;
    if(/^lvp-fit:.*:(intercept|r2)$/.test(id))return 3;
    if(/fvp|elasticity/.test(id)&&/(?:_|:)(?:v0|V0|slope|r2|Fe|fe|ve|ER|er|EN|en|Vmax|Vopt|endVelocity|timeS)$/.test(id))return 3;
    return 2;
  }
  function summaryCards(model) {
    const periods=model.periods,athlete=periods.at(-1).record.athlete,summary=model.changeSummary||{},present=value=>value!==null&&value!==undefined&&String(value).trim()!=="";
    const facts=[["项目",athlete.sport],["性别",athlete.sex],["年龄",present(athlete.age)?F(athlete.age,0)+" 岁":null],["身高",present(athlete.height)?F(athlete.height,1)+" cm":null],["体重",present(athlete.mass)?F(athlete.mass,1)+" kg":null]].filter(([,value])=>present(value));
    const itemLabel=item=>item.projectName===item.name?item.name:item.label,itemHTML=item=>`<span data-summary-metric="${E(item.id)}">${E(itemLabel(item))}</span>`;
    const magnitude=item=>item.change?.available&&item.change.kind==="absolute"&&Number.isFinite(item.change.percent)&&N(item.change.from?.value)>0?Math.abs(item.change.percent):-1;
    const changeCard=(direction,title,zero)=>{const items=(summary[direction]||[]).map((item,index)=>({item,index})).sort((a,b)=>magnitude(b.item)-magnitude(a.item)||a.index-b.index).map(entry=>entry.item);return `<article class="micro-card longitudinal-summary-changes" data-change-direction="${direction}"><div class="micro-head"><h3>${title}</h3></div><div class="micro-value ${direction==="improved"?"green":"red"}">${items.length}<small> 项</small></div><p class="longitudinal-summary-names" title="${E(items.length?items.map(itemLabel).join("；"):zero)}">${items.length?items.map(itemHTML).join("；"):zero}</p></article>`;};
    return `<article class="micro-card athlete-summary longitudinal-summary-athlete"><div class="micro-head"><h3>运动员基本信息</h3></div><div class="micro-value text">${E(model.athlete?.name||athlete.name)}</div><dl>${facts.map(([label,value])=>`<div><dt>${label}</dt><dd>${E(value)}</dd></div>`).join("")}</dl></article>`+changeCard("declined","下降","暂无下降指标")+changeCard("improved","改善","暂无改善指标")+`<article class="micro-card longitudinal-summary-dates"><div class="micro-head"><h3>所选比较日期</h3><span class="longitudinal-summary-count">${periods.length} 次</span></div><ul>${periods.map(period=>`<li data-summary-record="${E(period.id)}"><i style="background:${E(period.color)}"></i>${E(periodLabel(period))}</li>`).join("")}</ul></article>`;
  }
  function evaluationLabel(cell) {
    return cell?.display?.visible ? cell.display.label : "";
  }
  function assessmentAttributes(cell) {
    const assessment=cell?.assessment;if(!assessment)return "";
    const status=cell.display?.status||"gray",basis=[cell.display?.reason??assessment.reason,cell.display?.sourceLabel&&cell.display.sourceLabel!==evaluationLabel(cell)?"原评价："+cell.display.sourceLabel:null,assessment.referenceSource,assessment.referenceTarget,assessment.target!=null?"参考目标 "+assessment.target:null].filter(value=>value!==null&&value!==undefined&&value!=="").join("；");
    return (evaluationLabel(cell)?` data-assessment-status="${status}"`:"")+(basis?` title="${E(basis)}"`:"");
  }
  function cellHTML(cell,row) {
    if(!cell)return '<span class="longitudinal-unavailable">—</span>';
    const stat=cell.statistics,label=evaluationLabel(cell),rawStatus=cell.display?.status,status=["red","amber","green","gray"].includes(rawStatus)?rawStatus:"gray",known=new Set([label,...(cell.diagnosticNotes||[]),...(cell.pain?["疼痛"]:[])]),notes=(Array.isArray(cell.notes)?cell.notes:String(cell.notes || "").split("；")).filter(note=>String(note).trim()&&!known.has(String(note).trim())).join("；"),measured=N(cell.value)!==null;
    const value=measured?`<strong>${F(cell.value,resultPrecision(row))}${cell.unit&&cell.unit!==row.unit?" "+E(cell.unit):""}</strong>`:'<span class="longitudinal-unavailable">—</span>',pill=label?`<span class="pill ${status} longitudinal-assessment"><i class="dot" aria-hidden="true"></i>${E(label)}</span>`:"";
    const inline=row.section!=="asymmetry",result=inline?`<span class="longitudinal-result-value">${value}${pill}</span>`:value;
    return result+`${measured&&stat?.n>=3?`<small>${F(stat.mean,resultPrecision(row))} ± ${F(stat.sd,resultPrecision(row))}${N(stat.cv)!==null?" · CV "+F(stat.cv)+"%":""}</small>`:""}${inline?"":pill}${notes?`<small>${E(notes)}</small>`:""}`;
  }
  function table(rows,periods,{print=false,wrapped=true}={}) {
    if(!rows.length)return "";
    rows=rows.map(row=>({...row,cells:row.cells.map((cell,i)=>root.RingsideGenericReport.displayCODCell(cell,row,periods[i]?.record))}));
    rows=rows.flatMap(row=>{
      const keys=[...new Set(row.cells.filter(Boolean).map(cell=>cell.contextKey).filter(Boolean))];if(keys.length<2)return[row];
      const flatten=(object,prefix="",result={})=>{for(const [key,value]of Object.entries(object||{})){const field=prefix?prefix+"."+key:key;if(value&&typeof value==="object"&&!Array.isArray(value))flatten(value,field,result);else result[field]=Array.isArray(value)?JSON.stringify(value):String(value??"");}return result;};
      const contexts=keys.map(key=>flatten(root.RingsideModel.measurementCompatibility(row.cells.find(cell=>cell?.contextKey===key)?.context||{}))),fields=[...new Set(contexts.flatMap(c=>Object.keys(c)))].filter(field=>new Set(contexts.map(c=>c[field])).size>1&&!/(^|\.)id$/.test(field));
      const labels={protocol:"协议",method:"方法",metric:"速度口径",velocity:"速度口径",velocityMetrics:"速度口径",definition:"结果定义",unit:"单位",minimumVelocity:"MVT",thresholdMethod:"阈值方法",dropHeights:"落高",distanceCm:"蹬伸距离",angle:"角度",targetDistanceM:"目标距离",deltaForcePct:"F₀ 改变",deltaVelocityPct:"V₀ 改变",protocols:"测试流程",version:"协议版本"};
      return keys.map((key,index)=>{const context=contexts[index],details=fields.map(field=>{const value=context[field];if(!value)return"";const name=field.split(".").at(-1);return(labels[name]||name)+" "+value.replace(/\"(?:id|metric|inputMode|selectionBasis)\":/g,"").replace(/[\[\]{}\"]/g,"");}).filter(Boolean);
        const cells=row.cells.map(cell=>cell?.contextKey===key?cell:null),available=change=>change?.available&&cells[periods.findIndex(p=>p.id===change.from?.recordId)]&&cells[periods.findIndex(p=>p.id===change.to?.recordId)];
        return{...row,unit:cells.find(cell=>N(cell?.value)!==null)?.unit||row.unit,measurementScale:cells.find(cell=>N(cell?.value)!==null)?.measurementScale||row.measurementScale,id:row.id+":context:"+index,name:row.name+" · 口径 "+(index+1)+(details.length?"（"+details.join("；")+"）":""),cells,changes:{overall:available(row.changes?.overall)?row.changes.overall:{available:false},recent:available(row.changes?.recent)?row.changes.recent:{available:false}}};
      });
    });
    const hasTrend=periods.length>1&&rows.some(row=>row.cells.some(cell=>N(cell?.value)!==null));
    const html=chunks(periods.map((p,i)=>({p,i})),print?3:periods.length).map((group,index,groups)=>{
      const showTrend=hasTrend&&index===groups.length-1,headers=[{label:"指标"},...group.map(x=>({label:periodLabel(x.p)})),...(showTrend?[{label:"变化趋势"}]:[])];
      return `${groups.length>1?`<p class="longitudinal-table-caption">${E(periodLabel(group[0].p))} — ${E(periodLabel(group.at(-1).p))}</p>`:""}<div class="table-wrap"><table class="longitudinal-results"${print?"":` style="min-width:calc(${140+periods.length*120}px + ${showTrend?`var(--result-trend-column-width,${root.RingsideResultDisplay.trendSize.columnWidth}px)`:"0px"})"`}><colgroup><col style="width:140px">${group.map(()=>'<col>').join("")}${showTrend?`<col style="width:var(--result-trend-column-width,${root.RingsideResultDisplay.trendSize.columnWidth}px)">`:""}</colgroup><thead><tr>${headers.map(h=>`<th scope="col">${E(h.label)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr data-metric-id="${E(row.id)}"><td data-label="指标">${E(row.name)}${row.unit?`<small>${E(row.unit)}</small>`:""}</td>${group.map(({p,i})=>`<td data-label="${E(periodLabel(p))}" data-record-id="${E(p.id)}"${assessmentAttributes(row.cells[i])}>${cellHTML(row.cells[i],row)}</td>`).join("")}${showTrend?`<td data-label="变化趋势">${root.RingsideResultDisplay.render(root.RingsideResultDisplay.trend({...row,digits:resultPrecision(row)},periods,root.RingsideLongitudinal.change),print)}</td>`:""}</tr>`).join("")}</tbody></table></div>`;
    }).join("");
    if(!wrapped)return html;
    const compactRows=rows.map(row=>({id:row.id,name:row.name,section:row.section,unit:row.unit,digits:resultPrecision(row),measurementScale:row.measurementScale,changes:row.changes,cells:row.cells.map(cell=>cell?{value:cell.value,unit:cell.unit,statistics:cell.statistics,notes:cell.notes,pain:cell.pain,assessment:cell.assessment,display:cell.display,diagnosticNotes:cell.diagnosticNotes,contextKey:cell.contextKey,evaluationKey:cell.evaluationKey,direction:cell.direction,coverageKey:cell.coverageKey,evaluation:cell.evaluation?{label:cell.evaluation.label,grade:cell.evaluation.grade}:null}:null)}));
    return `<div class="longitudinal-table" data-longitudinal-table="${E(JSON.stringify({rows:compactRows,periods:periods.map(p=>({id:p.id,date:p.date,label:p.label,displayLabel:p.displayLabel}))}))}">${html}</div>`;
  }
  // Work with balanced native report fragments, including nested disclosures.
  function htmlBlocks(html,tag,predicate) {
    const found=[],tokens=new RegExp("<\\/?"+tag+"\\b[^>]*>","g");let match;
    while((match=tokens.exec(html))){if(match[0].startsWith("</")||!predicate(match[0]))continue;const start=match.index,open=match[0];let depth=1,end=tokens.lastIndex,next;while(depth&&(next=tokens.exec(html))){depth+=next[0].startsWith("</")?-1:1;end=tokens.lastIndex;}if(!depth)found.push({start,end,open,html:html.slice(start,end),inner:html.slice(start+open.length,end-(tag.length+3))});}
    return found;
  }
  function mapBlocks(html,tag,predicate,transform) {
    const blocks=htmlBlocks(html,tag,predicate);for(const block of blocks.reverse())html=html.slice(0,block.start)+transform(block)+html.slice(block.end);return html;
  }
  // Use action IDs rather than the disclosure's first ID. A native report can
  // place several jumps / lifts in a single disclosure while a comparison can
  // render the same actions in separate projects or a merged project.
  function rawActions(html) {
    const actions=new Map();
    for(const block of htmlBlocks(html,"details",tag=>tag.includes("data-raw-trials="))){
      const parts=htmlBlocks(block.inner,"div",tag=>tag.includes("data-raw-action="));
      for(const part of parts.length?parts:[block]){
        // IDs, labels and bodies here are already escaped by the native report.
        const id=part.open.match(/data-raw-(?:action|trials)="([^"]+)"/)?.[1];
        if(!id)continue;
        const label=part.open.match(/data-(?:raw-label|trial-title)="([^"]*)"/)?.[1]||id;
        const body=part.inner.replace(/^\s*<(?:summary\b[^>]*|h4 class="raw-action-title")>[\s\S]*?<\/(?:summary|h4)>/,"");
        if(!actions.has(id))actions.set(id,[]);
        actions.get(id).push({id,label,body});
      }
    }
    return actions;
  }
  function rawSections(actions,testIds,period,horizontal=false) {
    const ids=[...new Set(testIds)],name=E(periodLabel(period)),prefix=horizontal?"horizontal-raw":"long";
    return ids.flatMap(key=>actions.get(E(key))||[]).map(({id,label,body},index)=>{
      const title=name+" · "+label,source=horizontal?` data-horizontal-raw-key="${E(period.id)}:${id}:${index}"`:"";
      const content=body.replace(/\sid="([^"]*)"/g,(_,key)=>` id="${prefix}-${E(period.id)}-${key}"`);
      return `<section class="longitudinal-raw-period raw-action" data-raw-label="${title}" data-trial-title="${title}" data-raw-project="${id}"${source}><h5 class="longitudinal-period-heading">${title}</h5>${content}</section>`;
    }).join("");
  }
  function rawDisclosure(raw,project) {
    if(!raw)return "";
    return `<details class="attempt-details longitudinal-raw" id="longitudinal-raw-${E(project.id)}" data-raw-trials="${E(project.id)}" data-trial-title="${E(project.name)} · 原始试次"><summary>原始试次</summary>${raw}</details>`;
  }
  function nativeAnalysisSupplement(period,id,section,source,entry) {
    const sprint=id==="sprint_fvp";
    const attribute=sprint?(section==="profile"?"data-sprint-fvp-panel":"data-sprint-elasticity-panel"):(section==="profile"?`data-fvp-panel="${id}"`:`data-fvp-elasticity="${id}"`),block=htmlBlocks(source,"article",tag=>tag.includes(attribute))[0];
    if(!block)return `<section class="longitudinal-analysis-period" data-analysis-period="${E(period.id)}" data-analysis-kind="${sprint?"sprint":"jump"}-${section}"><h5 class="longitudinal-period-heading">${E(periodLabel(period))}</h5>${empty(entry?.reason||"本期未测")}</section>`;
    let content=mapBlocks(block.inner,"div",tag=>/class="[^"]*chart-wrap/.test(tag),()=>"");
    content=mapBlocks(content,"details",tag=>/data-raw-trials=/.test(tag),()=>"");
    content=mapBlocks(content,"table",tag=>/class="[^"]*fvp-result-table/.test(tag),()=>"");
    // Current/scenario numbers are already in the comparison matrix; retain
    // every original per-metric scenario interpretation as a labelled note.
    content=mapBlocks(content,"table",tag=>/class="[^"]*fvp-scenario-table/.test(tag),block=>`<dl class="longitudinal-analysis-notes">${htmlBlocks(block.inner,"tr",()=>true).map(row=>{const cells=htmlBlocks(row.inner,"td",()=>true);return cells.length===4?`<div data-pdf-atomic><dt>${cells[0].inner}</dt><dd>${cells[3].inner}</dd></div>`:"";}).join("")}</dl>`);
    content=mapBlocks(content,"div",tag=>/class="[^"]*detail-pair/.test(tag),block=>block.inner);
    content=content.replace(/\sid="([^"]*)"/g,(_,key)=>` id="long-${E(period.id)}-${key}"`).replace(/\s(?:role="button"|tabindex="0"|aria-pressed="false")/g,"");
    return `<section class="longitudinal-analysis-period" data-analysis-period="${E(period.id)}" data-analysis-kind="${sprint?"sprint":"jump"}-${section}"><h5 class="longitudinal-period-heading">${E(periodLabel(period))}</h5>${content}</section>`;
  }
  function capabilitySupplement(period,key,source) {
    const block=htmlBlocks(source,"section",tag=>tag.includes(`data-capability-card="${key==="endurance"?"cardio":key}"`))[0];if(!block)return "";
    let content=mapBlocks(block.html,"span",tag=>/class="capability-value"/.test(tag),()=>"");
    content=content.replace("结果与参考","参考与解读");
    return `<section class="longitudinal-analysis-period" data-capability-period="${E(period.id)}"><h5 class="longitudinal-period-heading">${E(periodLabel(period))}</h5>${content}</section>`;
  }
  function fmsRaw(period) {
    const list=period.record.data.fms || [];if(!period.record.enabled.fms)return "";return `<section class="longitudinal-raw-period raw-action" data-raw-label="${E(periodLabel(period))} · FMS 原始记录" data-raw-project="fms" data-trial-title="${E(periodLabel(period))} · FMS 原始记录"><h5 class="longitudinal-period-heading">${E(periodLabel(period))} · FMS 原始记录</h5><div class="table-wrap"><table><thead><tr><th>动作</th><th>左／右或单项</th><th>疼痛</th><th>备注</th></tr></thead><tbody>${list.map(item=>`<tr><td>${E(item.name)}</td><td>${item.bilateral?F(item.left,0)+" / "+F(item.right,0):F(item.score,0)}</td><td>${item.pain||(!item.bilateral&&N(item.score)===0)||(item.bilateral&&[N(item.left),N(item.right)].includes(0))?"疼痛":"—"}</td><td>${E(item.notes || "—")}</td></tr>`).join("")}</tbody></table></div></section>`;
  }
  const chartConfig = (views,id) => views?.charts?.[id] || {};
  const chosenDates = (views,id,periods) => periods.filter(p=>!chartConfig(views,id).recordIds || chartConfig(views,id).recordIds.includes(p.id));
  const sprintMetrics = [["F0","力量端 F₀"],["V0","速度端 V₀"],["Pmax","最大功率 Pmax"],["F0Absolute","力量端 F₀ · 绝对"],["PmaxAbsolute","最大功率 Pmax · 绝对"],["slope","剖面斜率 SFV"],["RFmax","RF max"],["DRF","DRF"],["Vmax","速度模型渐近值 Vmax"],["endVelocity","终点速度"],["Vopt","峰值功率对应速度 Vopt"]];
  function displayOptions(project,model,section,views) {
    const latest=model.displayRecord||model.periods.at(-1).record,id=project.id,key=["fvp","sprint-fvp"].includes(project.renderer)?id+":"+section:project.renderer==="lvp"?"lvp:"+(id.endsWith("lower")?"lower":"upper"):id;
    let defaults={};
    if(project.renderer==="fvp")defaults={fv:true,pv:true,points:true,optimum:true,comparison:false,confidence:true,range:"full",responseForce:true,responseVelocity:true,responseBoth:true,elasticityView:"response",...latest.fvpView?.[id]};
    else if(project.renderer==="sprint-fvp")defaults=root.RingsideModel.normalizeSprintFvpView(latest.sprintFvpView);
    else if(project.renderer==="imtp")defaults={yAxis:"percent",...latest.views?.imtp};
    else if(project.renderer==="lvp"){
      const available=[...new Set(model.periods.flatMap(p=>p.stats.lvpSeries.filter(s=>(project.testIds||[id]).includes(s.testId)&&s.points.length).map(s=>s.id)))];
      defaults={selected:available,showPoints:true,showEstimate:true,showBand:true};
    }
    return {id:key,...defaults,...chartConfig(views,key).options,metrics:{...(defaults.metrics||{}),...chartConfig(views,key).metrics}};
  }
  function profileMetricKey(row,project) {
    const id=row.metricId || row.id,derived=id.match(/:(?:profile|optimum):([^:]+)$/)?.[1];
    if(derived)return derived;
    const native=id.startsWith(project.id+"_")?id.slice(project.id.length+1):id;
    return ({f0:"F0",v0:"V0",pmax:"Pmax",rfmax:"RFmax",drf:"DRF"})[native] || native;
  }
  function profileChoices(project) {
    if(project.renderer==="sprint-fvp")return sprintMetrics;
    return [...new Map((project.metrics||[]).filter(row=>row.section==="profile").map(row=>[profileMetricKey(row,project),[profileMetricKey(row,project),row.name.replace(/^(?:实测剖面|目标最优) · /,"")]])).values()];
  }
  function filterFigure(spec,periods,views) {
    const selected=new Set(chosenDates(views,spec.chartId,periods).map(p=>p.id)),out={...spec};
    if(spec.periods){
      const indexes=spec.periods.map((p,i)=>selected.has(p.id)?i:-1).filter(i=>i>=0);out.periods=indexes.map(i=>spec.periods[i]);out.values=indexes.map(i=>spec.values[i]?{...spec.values[i]}:null);
      out.values.forEach((cell,i)=>{if(!cell)return;const previous=out.values[i-1],sameGroup=cell.groupId===previous?.groupId;
        for(const[key,flag]of[["contextKey","comparableToPrevious"],["rsiContextKey","rsiComparableToPrevious"]]){
          if(cell[key]!==undefined)cell[flag]=!!(i&&sameGroup&&previous?.[key]===cell[key]);
          else if(!i||indexes[i]!==indexes[i-1]+1)cell[flag]=false;
        }
      });
    }
    if(spec.scaleValues)out.scaleValues=spec.scaleValues.filter(v=>!v?.recordId || selected.has(v.recordId));
    if(spec.series)out.series=spec.series.filter(s=>selected.has(s.recordId||s.id));
    for(const key of["markers","horizontalMarkers"])if(spec[key])out[key]=spec[key].filter(m=>!m.recordId || selected.has(m.recordId));
    if(spec.dynamicRadarMax)out.max=Math.max(100,...(out.series||[]).flatMap(s=>s.values.filter(v=>N(v)!==null)));
    return out;
  }
  function optionControls(spec,{namespace="longitudinal"}={}) {
    const options=spec.displayOptions;if(!options)return "";
    const check=(key,label)=>`<label><input type="checkbox" data-longitudinal-option="${E(key)}"${options[key]!==false?" checked":""}>${E(label)}</label>`;
    const select=(key,label,choices)=>`<label>${E(label)} <select data-longitudinal-option="${E(key)}" aria-label="${E(spec.title+" · "+label)}">${choices.map(([value,name])=>`<option value="${E(value)}"${options[key]===value?" selected":""}>${E(name)}</option>`).join("")}</select></label>`;
    let controls="";
    if(spec.section==="profile")controls=check("fv","F–V")+check("pv","P–V")+(spec.sprint?"":check("points","实测点"))+check("optimum","目标最优曲线")+(spec.sprint?"":check("comparison","另一角度参照"))+`<label><input type="checkbox" data-longitudinal-option="confidence"${options.confidence===true?" checked":""}>${spec.sprint?"95%拟合置信区间（近似）":"95%置信带"}</label>`;
    else if(spec.section==="elasticity")controls=select("elasticityView","图表视图",spec.sprint?[["response","参数改变与表现响应"],["distance","弹性随距离变化"]]:[["response","参数改变与表现响应"],["constraint","固定预测跳跃高度 · ER–EN"]])+(options.elasticityView==="response"?check("responseForce","仅 F₀")+check("responseVelocity","仅 V₀")+check("responseBoth","F₀ 与 V₀ 同时"):"");
    else if(spec.chartId==="imtp" || spec.chartId?.startsWith("imtp:"))controls=select("yAxis","纵轴",[["percent","占峰值力 · %"],["force","力 · N"]]);
    else if(spec.kind==="lvp")controls=(spec.actionChoices||[]).map(([id,name])=>`<label><input type="checkbox" data-longitudinal-action="${E(id)}"${options.selected?.includes(id)?" checked":""}>${E(name)}</label>`).join("")+check("showPoints","实测点")+check("showBand","95%置信带")+check("showEstimate","估计点");
    if(namespace!=="longitudinal")controls=controls.replace(/data-longitudinal-(option|action)=/g,`data-${namespace}-$1=`);
    return controls?`<div class="longitudinal-plot-options" data-${namespace}-options-panel="${E(options.id)}">${controls}</div>`:"";
  }
  function projectTableSections(project) {
    const rows=project.metrics||[];
    if(project.renderer!=="iso")return [{id:"",title:"",rows}];
    return [["force","关节力量"],["asymmetry","双侧差异"],["balance","关节平衡"]].map(([id,title])=>({id,title,rows:rows.filter(row=>row.section===id)})).filter(section=>section.rows.length&&(section.id!=="balance"||section.rows.some(row=>(row.cells||[]).some(cell=>N(cell?.value)!==null)||N(row.benchmark?.mean)!==null)));
  }
  function analysisControls(spec, views) {
    if (!["profile", "elasticity"].includes(spec.section)) return "";
    const values=chartConfig(views,spec.chartId).analysis || {};
    const input=(key,label,min)=>`<label>${E(label)}<input type="number" step="any"${min===undefined?"":` min="${min}"`} data-longitudinal-analysis="${key}" value="${E(values[key]??"")}" placeholder="按各期记录" aria-label="${E(spec.title+" · "+label)}"></label>`;
    let controls;
    if(spec.section==="profile")controls=spec.sprint?input("targetDistanceM","目标距离 · m","0.000001"):`<label>目标方向 <select data-longitudinal-analysis="angle" aria-label="${E(spec.title+" · 目标方向")}">${[["","按各期记录"],[90,"90° 垂直"],[30,"30° 倾斜目标"]].map(([value,label])=>`<option value="${value}"${String(values.angle??"")===String(value)?" selected":""}>${label}</option>`).join("")}</select></label>`;
    else controls=input("deltaForcePct","F₀ 改变 · %")+input("deltaVelocityPct","V₀ 改变 · %")+(spec.sprint?"":`<span class="fvp-scenario-shortcuts">${[["force","仅 F₀ +5%"],["velocity","仅 V₀ +5%"],["both","两者 +5%"]].map(([key,label])=>`<button type="button" class="btn small" data-longitudinal-scenario-shortcut="${key}">${label}</button>`).join("")}</span>`);
    return `<div class="longitudinal-analysis-controls"><div class="longitudinal-plot-options">${controls}</div><p class="fvp-form-help">留空沿用各期记录；设置后统一用于本报告的所有比较日期。</p></div>`;
  }
  function chartPanel(spec,model,views) {
    if(spec.kind==="notice")return figure(spec);
    const chosen=chosenDates(views,spec.chartId,model.periods),selected=new Set(chosen.map(p=>p.id)),options=optionControls(spec),filtered=filterFigure(spec,model.periods,views);
    const controls=`<div class="longitudinal-chart-controls no-print">${analysisControls(spec,views)}<details class="longitudinal-chart-dates"><summary>图中日期 ${chosen.length}/${model.periods.length}</summary><div>${model.periods.map(p=>`<label><input type="checkbox" data-longitudinal-chart-date="${E(p.id)}"${selected.has(p.id)?" checked":""}${chosen.length===1&&selected.has(p.id)?" disabled":""}>${E(periodLabel(p))}</label>`).join("")}</div></details>${options}</div>`;
    const noData=filtered.series&&!filtered.series.some(s=>s.values?.some(v=>N(v)!==null)||(spec.kind==="lvp"?s.points?.length:s.points?.some(p=>p&&N(p.y)!==null)))&&!filtered.horizontalMarkers?.length;
    return `<div class="longitudinal-chart-panel" data-longitudinal-panel="${E(spec.chartId)}">${controls}${noData?`<p class="longitudinal-empty" role="status">所选日期暂无可显示的数据或曲线。</p>`:figure(filtered)}</div>`;
  }
  const rowSpec = (row,periods,kind="columns",extra={}) => ({kind,chartId:"metric:"+row.id,metricRowId:row.id,title:row.name,unit:row.unit,periods:periods.map(periodDisplay),values:row.cells.map((c,i)=>c?{recordId:periods[i].id,contextKey:c.contextKey,value:c.value,target:c.evaluation?.target,comparableToPrevious:c.comparableToPrevious}:null),...extra});
  function xySeries(period,label,points,extra={}) {return{id:period.id+":"+label,recordId:period.id,label:periodLabel(period)+" · "+label,color:period.color || C.blue,strokeWidth:period.strokeWidth,latest:period.latest,points,...extra};}
  const confidenceCache=new WeakMap();
  function sprintConfidence(period,view) {
    if(!view.confidence)return null;
    const solved=period.stats.sprintFvp;if(!solved)return null;
    let result=confidenceCache.get(solved);if(!result){result=root.RingsideSprintFVPConfidence?.evaluate(solved,{count:49});if(result)confidenceCache.set(solved,result);}
    if(result?.metadata&&(view.confidenceMethodVersion!==result.metadata.version||view.confidenceLevel!==result.metadata.level))return{...result,available:false,band:[],reason:"当前保存的置信区间方法或置信水平暂不支持。"};
    return result;
  }
  function fvpSpec(periods,id,override) {
    const series=[];for(const p of periods){const solved=id==="sprint_fvp"?p.stats.sprintFvp:p.stats.fvp?.[id];if(!solved?.valid)continue;const view=override||(id==="sprint_fvp"?p.record.sprintFvpView:p.record.fvpView?.[id] || {}),profiles=[{profile:solved.current || solved.model,label:"实测剖面"},{profile:solved.optimum || solved.optimal,label:"最优剖面",dash:"7 4"},...(id!=="sprint_fvp"&&view.comparison?[{profile:solved.comparison,label:"角度参照",dash:"2 4"}]:[])];for(const {profile,label,dash} of profiles){if(!profile||N(profile.F0)===null||N(profile.V0)===null||label==="最优剖面"&&view.optimum===false)continue;const sampled=Array.from({length:61},(_,i)=>{const x=profile.V0*i/60,y=profile.F0*(1-x/profile.V0);return{x,y};});if(view.fv!==false)series.push(xySeries(p,label+" F–V",sampled,{dash,pointsVisible:false}));if(view.pv!==false)series.push(xySeries(p,label+" P–V",sampled.map(q=>({x:q.x,y:q.x*q.y})),{right:true,dash:dash||"3 2",pointsVisible:false}));}
      if(id!=="sprint_fvp"&&view.points!==false){const measured=(solved.points||[]).map(q=>({x:q.velocity,y:q.forceRelative??q.force,note:"负荷 "+F(q.load)+" kg"}));if(view.fv!==false)series.push(xySeries(p,"实测负荷点 F–V",measured,{connect:false}));if(view.pv!==false)series.push(xySeries(p,"实测负荷点 P–V",measured.map(q=>({...q,y:q.x*q.y})),{connect:false,right:true,shape:"diamond"}));}
      let band=[];
      if(view.confidence!==false&&id!=="sprint_fvp"&&typeof solved.ci==="function"&&solved.points?.length){const xs=solved.points.map(q=>q.velocity),a=Math.min(...xs),b=Math.max(...xs);band=Array.from({length:31},(_,i)=>solved.ci(a+(b-a)*i/30)).filter(q=>q&&N(q.low)!==null);}
      if(id==="sprint_fvp"&&view.confidence===true){const confidence=sprintConfidence(p,view);if(confidence?.available)band=confidence.band;}
      for(const kind of["F–V","P–V"]){const target=series.find(s=>s.recordId===p.id&&s.label.endsWith("实测剖面 "+kind));if(target&&band.length)target.band=band.map(q=>({x:q.x,low:kind==="F–V"?q.low:q.powerLow??q.x*q.low,high:kind==="F–V"?q.high:q.powerHigh??q.x*q.high}));}
      const current=solved.current || solved.model;if(view.pv!==false&&N(current?.Pmax)!==null)series.push(xySeries(p,"Pmax · V₀/2",[{x:current.V0/2,y:current.Pmax}],{right:true,connect:false,shape:"triangle"}));
    }
    const powerOnly=series.length>0&&series.every(s=>s.right);if(powerOnly)series.forEach(s=>s.right=false);
    return{kind:"xy",section:"profile",chartId:id+":profile",sprint:id==="sprint_fvp",displayOptions:override,rich:true,title:id==="sprint_fvp"?"冲刺FVP":"跳跃FVP · "+(id==="fvp_cmj"?"CMJ":"SJ"),xLabel:"速度 V · m/s",yLabel:powerOnly?"功率 P · W/kg":"力 F · N/kg",rightLabel:"功率 P · W/kg",series};
  }
  function elasticitySpec(periods,id,override) {
    const series=[],sprint=id==="sprint_fvp",latest=periods.at(-1).record,view=override||(sprint?latest.sprintFvpView || {}:latest.fvpView?.[id] || {}),kind=view.elasticityView;
    for(const p of periods){const solved=sprint?p.stats.sprintElasticity:p.stats.fvp?.[id];if(!solved?.valid)continue;
      if(sprint&&kind==="distance"){
        const data=solved.constraint || {};
        for(const [key,label,right,dash]of[["Fe","Fₑ",false,""],["ve","vₑ",false,"5 3"],["EN","EN",false,"2 3"],["ER","ER",true,"7 3"]]){series.push(xySeries(p,label,(data.points||[]).filter(q=>q.valid!==false).map(q=>({x:q.distanceM,y:q[key]})).sort((a,b)=>a.x-b.x),{right,dash,pointsVisible:false}));if(N(data.current?.[key])!==null)series.push(xySeries(p,"当前目标 · "+label,[{x:data.current.distanceM,y:data.current[key]}],{right,connect:false}));}
        for(const [key,label,metric,shape]of[["valley","EN 最低点","EN","diamond"],["balance","ER = 1","ER","triangle"]])if(data[key]?.valid!==false&&N(data[key]?.[metric])!==null)series.push(xySeries(p,label,[{x:data[key].distanceM,y:data[key][metric]}],{right:metric==="ER",connect:false,shape}));
      }
      else if(!sprint&&kind==="constraint"){
        const data=solved.elasticityConstraint || {};series.push(xySeries(p,"固定高度 ER–EN",(data.points||[]).map(q=>({x:q.ER,y:q.EN})).sort((a,b)=>a.x-b.x),{pointsVisible:false}));
        for(const [key,label,shape]of[["current","当前剖面","circle"],["valley","EN 最低点","diamond"],["balance","ER = 1","triangle"]])if(N(data[key]?.ER)!==null&&N(data[key]?.EN)!==null)series.push(xySeries(p,label,[{x:data[key].ER,y:data[key].EN}],{connect:false,shape}));
      }
      else for(const [key,label,dash]of[["force","F₀ 改变",""],["velocity","V₀ 改变","5 3"],["both","F₀ 与 V₀ 同时改变","2 3"]]){if(view[{force:"responseForce",velocity:"responseVelocity",both:"responseBoth"}[key]]===false)continue;series.push(xySeries(p,label,(solved.sensitivity?.[key]||[]).map(q=>q.valid===false?null:{x:q.changePct,y:sprint?(q.timeGainPct??-q.deltaPct):q.deltaPct}),{dash,pointsVisible:false}));}}
    return{kind:"xy",section:"elasticity",chartId:id+":elasticity",sprint,displayOptions:override,rich:true,title:sprint?"冲刺FVP弹性框架":"跳跃FVP弹性框架 · "+(id==="fvp_cmj"?"CMJ":"SJ"),xLabel:kind==="distance"?"目标距离 · m":kind==="constraint"?"弹性比 ER":"参数改变 · %",yLabel:kind==="distance"?"Fₑ / vₑ / EN":kind==="constraint"?"弹性范数 EN":sprint?"预测冲刺时间改善 · %":"预测跳跃高度改变 · %",rightLabel:"ER",series};
  }
  function projectFigures(project,model,{specsOnly=false,views={},subjectKind="date"}={}) {
    model=displayModel(model);
    const periods=model.periods,rows=project.metrics || [],id=project.id,kind=project.renderer,specs=[];
    if(kind==="fms"){specs.push({kind:"radar",chartId:"fms",title:"FMS 动作表现",max:3,fms:true,axes:root.RingsideTests.fmsAbilities.map((label,i)=>({key:String(i),label})),series:periods.map(p=>({id:p.id,label:periodLabel(p),color:p.color,values:p.record.enabled.fms?p.stats.raw.fms?.scores || []:Array(7).fill(null)}))});}
    else if(kind==="iso"){const axes=[...new Map(periods.flatMap(p=>(p.report.isoRadar?.axes||[]).map(a=>[a.key || a.id || a.label,a]))).values()];specs.push({kind:"radar",chartId:"iso",dynamicRadarMax:true,title:"等长力量 · 力量水平与双侧对称性",tickSuffix:"%",max:Math.max(100,...periods.flatMap(p=>(p.report.isoRadar?.axes||[]).flatMap(a=>[N(a.strength)||0,N(a.symmetry)||0]))),axes:axes.map(a=>({key:a.key || a.id || a.label,label:a.label})),series:periods.flatMap(p=>[["strength","力量水平"],["symmetry","双侧对称性"]].map(([field,label])=>({id:p.id+":"+field,recordId:p.id,label:periodLabel(p)+" · "+label,color:p.color,dash:field==="symmetry"?"5 3":"",values:axes.map(a=>{const found=p.report.isoRadar?.axes.find(q=>(q.key||q.id||q.label)===(a.key||a.id||a.label));return found?.[field]??null;})})))});}
    else if(kind==="jumps"){
      const peers=project.peers||[project],entries=peers.flatMap(peer=>{const height=peer.metrics.find(row=>row.metricId===peer.id+"_height"),rsi=peer.metrics.find(row=>row.metricId===peer.id+"_rsi");return height||rsi?periods.map((p,i)=>({period:p,value:{recordId:p.id,heightRowId:height?.id,rsiRowId:rsi?.id,contextKey:height?.cells[i]?.contextKey,rsiContextKey:rsi?.cells[i]?.contextKey,groupId:peer.id,groupLabel:peer.name.replace(/10\/5 Hop Test.*/,"10/5 Hop").replace(/CMRJ .*/,"CMRJ").replace(/DJ .*/,"DJ"),value:height?.cells[i]?.value??null,rsi:rsi?.cells[i]?.value??null,comparableToPrevious:height?.cells[i]?.comparableToPrevious!==false,rsiComparableToPrevious:rsi?.cells[i]?.comparableToPrevious!==false}})):[];});
      if(entries.length)specs.push({kind:"columns",chartId:"jumps",title:peers.length>1?"跳跃测试":project.name,grouped:peers.length>1,unit:"垂直跳跃高度 · cm",rsi:rows.some(r=>/_rsi$/.test(r.metricId)),periods:entries.map(e=>periodDisplay(e.period)),values:entries.map(e=>e.value)});
    }
    else if(kind==="speed"){
      const speedRows=rows.filter(r=>["mas_speed","mss_speed","ift_speed","ift_shuttle","ift_treadmill"].includes(r.metricId)),units=[...new Set(speedRows.map(r=>r.unit))];
      for(const unit of units){const panels=speedRows.filter(r=>r.unit===unit).map(row=>({kind:"bars",chartId:"speed:"+row.metricId,metricRowId:row.id,title:row.name,speedPanel:true,unit,periods:periods.map(periodDisplay),values:periods.map((p,i)=>({recordId:p.id,contextKey:row.cells[i]?.contextKey,groupId:row.id,value:row.cells[i]?.value??null,target:row.cells[i]?.evaluation?.target,comparableToPrevious:row.cells[i]?.comparableToPrevious,asrEnd:row.metricId==="mas_speed"&&p.stats.raw.asr>=0?p.stats.values.mss_speed:null}))})),scaleValues=panels.flatMap(panel=>panel.values);specs.push(...panels.map(panel=>({...panel,scaleValues})));}
    }
    else if(kind==="ball"){for(const row of rows)specs.push(rowSpec(row,periods,"bars"));}
    else if(kind==="imtp"){
      const options=displayOptions(project,model,null,views),percent=options.yAxis!=="force",series=[],horizontalMarkers=[],unitPanels=new Map();
      for(const p of periods){
        if(!p.record.enabled.imtp)continue;const data=p.stats.raw.forceTime || {},rawUnit=p.record.imtpConfig?.unit || "N",factor=root.RingsideModel.unitFactor(rawUnit,"N"),forceUnit=factor===null?rawUnit:"N",force=value=>N(value)===null?null:N(value)*(factor??1),peak=force(data.peakForce),validPeak=peak>0;
        const percentage=(force,supplied)=>N(supplied)!==null?N(supplied):validPeak?force/peak*100:null;
        const known=(data.points||[]).filter(q=>N(q.timeMs)>0&&N(q.force)!==null&&q.force>=0).map(q=>({x:q.timeMs,y:percent?percentage(force(q.force),q.percent):force(q.force),derived:!!q.derived,note:(q.derived?"含 RFD 推算":"实测")+" · "+F(force(q.force))+" "+forceUnit}));
        if(N(data.baselineForce)!==null&&data.baselineForce>=0)known.unshift({x:0,y:percent?percentage(force(data.baselineForce),data.baselinePercent):force(data.baselineForce),note:"起始基线"});
        if(N(data.peakTimeMs)>0&&validPeak&&!known.some(q=>q.x===data.peakTimeMs))known.push({x:data.peakTimeMs,y:percent?100:peak,note:"峰值时间点"});
        known.sort((a,b)=>a.x-b.x);const currentSeries=xySeries(p,"力时曲线",percent&&!validPeak?[]:known),peakMarker=validPeak?{recordId:p.id,y:percent?100:peak,color:p.color,label:periodLabel(p)+" · 峰值 "+F(peak,0)+" "+forceUnit}:null;
        if(!percent&&factor===null){if(!unitPanels.has(forceUnit))unitPanels.set(forceUnit,{kind:"xy",chartId:"imtp:"+encodeURIComponent(forceUnit),displayOptions:options,title:"IMTP 力时曲线 · "+forceUnit,xLabel:"时间 · ms",yLabel:"力 · "+forceUnit,series:[],horizontalMarkers:[]});const panel=unitPanels.get(forceUnit);panel.series.push(currentSeries);if(peakMarker)panel.horizontalMarkers.push(peakMarker);continue;}
        series.push(currentSeries);if(peakMarker)horizontalMarkers.push(peakMarker);
      }
      specs.push(...unitPanels.values(),{kind:"xy",chartId:"imtp",displayOptions:options,title:"IMTP 力时曲线",xLabel:"时间 · ms",yLabel:percent?"占峰值力 · %":"力 · N",series,horizontalMarkers,note:"圆点为实测力，菱形为 RFD 推算；连线只连接已知时间点。"});
    }
    else if(kind==="lactate"){const series=[],markers=[];for(const p of periods){if(!p.record.enabled.lactate)continue;const raw=p.stats.raw.lactate||[];series.push(xySeries(p,"乳酸",raw.map(q=>({x:q.speed,y:q.lactate})),{markerLegend:true}));series.push(xySeries(p,"心率",raw.map(q=>({x:q.speed,y:q.hr})),{right:true,dash:"5 3"}));for(const key of["lt1","lt2"]){const v=p.stats.values[key];if(N(v)!==null)markers.push({x:v,label:key.toUpperCase(),color:p.color,recordId:p.id,legend:true});}}specs.push({kind:"xy",chartId:"lactate",rich:true,title:project.name,xLabel:"阶段速度 · m/s",yLabel:"乳酸 · mmol/L",rightLabel:"心率 · bpm",zeroX:false,series,markers});}
    else if(kind==="lvp"){const options=displayOptions(project,model,null,views),actions=periods.flatMap(p=>(p.stats.lvpSeries||[]).filter(s=>(project.testIds||[id]).includes(s.testId)&&s.points.length)),actionChoices=[...new Map(actions.map(s=>[s.id,[s.id,s.label]])).values()],selected=new Set(options.selected||actionChoices.map(([key])=>key)),series=periods.flatMap(p=>(p.stats.lvpSeries||[]).filter(s=>(project.testIds||[id]).includes(s.testId)&&s.points.length&&selected.has(s.id)).map(s=>({...s,recordId:p.id,id:p.id+":"+s.id,estimate:s.est,label:periodLabel(p)+" · "+s.label,color:p.color,shape:({landmineR:"diamond",landmineL:"triangle",deadlift:"square"})[s.id]||"circle",dash:({landmineR:"5 3",landmineL:"2 3",deadlift:"6 3"})[s.id]||""})));specs.push({kind:"lvp",chartId:options.id,title:project.name+" · 负荷速度曲线",series,actionChoices,options,displayOptions:options});}
    else if(kind==="fvp"||kind==="sprint-fvp"){specs.push(fvpSpec(periods,id,displayOptions(project,model,"profile",views)),elasticitySpec(periods,id,displayOptions(project,model,"elasticity",views)));}
    else if(kind==="scalar"){
      const models=periods.map(p=>{const test=p.report.projects.find(t=>t.id===id);return test?root.RingsideGenericReport?.buildChart(p.report,test):null;}),latest=models.filter(Boolean).at(-1);
      const deficits=rows.filter(row=>root.RingsideGenericReport.codRow(row)&&!root.RingsideGenericReport.codReference(row));
      if(deficits.length){
        if(models.some(model=>model&&model.kind!=="none"))for(const row of deficits){const cells=row.cells.map((cell,i)=>models[i]&&models[i].kind!=="none"?cell:null);specs.push(rowSpec({...row,cells},periods,subjectKind==="athlete"?"bars":"cod-trend",{cod:true}));}
      }else if(latest?.kind&&latest.kind!=="none"){
        const valid=models.map(m=>m?.available&&m.kind===latest.kind?m:null);
        if(["bar","target","column"].includes(latest.kind)){
          const chosen=new Set(valid.flatMap(m=>m?.panels?.flatMap(panel=>(panel.items||[]).map(item=>item.id))||[]));
          for(const row of rows.filter(r=>chosen.has(r.metricId))){const cells=row.cells.map((cell,i)=>valid[i]?.panels.some(panel=>panel.items?.some(item=>item.id===row.metricId))?cell:null);specs.push(rowSpec({...row,cells},periods,latest.kind==="column"?"columns":"bars"));}
        }
        else if(latest.kind==="radar"){
          const axes=[...new Map(valid.flatMap(m=>m?.panels?.flatMap(panel=>(panel.axes||[]).map(axis=>[axis.id,axis]))||[])).values()];
          if(axes.length)specs.push({kind:"radar",chartId:"generic:"+id+":radar:"+encodeURIComponent(JSON.stringify(axes.map(a=>a.id).sort())),title:project.name+" · 评分雷达",max:100,axes:axes.map(a=>({key:a.id,label:a.label})),series:periods.map((p,i)=>({id:p.id,label:p.label,color:p.color,values:axes.map(a=>valid[i]?.panels.flatMap(panel=>panel.axes||[]).find(q=>q.id===a.id)?.value??null)}))});
        }
        else if(latest.kind==="scatter"){
          const key=panel=>JSON.stringify([panel.xAxis?.id,panel.xAxis?.unit,panel.yAxis?.id,panel.yAxis?.unit]),panels=[...new Map(valid.flatMap(m=>(m?.panels||[]).map(panel=>[key(panel),panel]))).values()];
          for(const panel of panels){const series=periods.map((p,i)=>xySeries(p,project.name,valid[i]?.panels.find(candidate=>key(candidate)===key(panel))?.points || [],{connect:false}));specs.push({kind:"xy",chartId:"generic:"+id+":scatter:"+encodeURIComponent(key(panel)),title:project.name,xLabel:panel.xAxis.label+" · "+panel.xAxis.unit,yLabel:panel.yAxis.label+" · "+panel.yAxis.unit,zeroX:false,zeroY:false,series});}
        }
        else if(latest.kind==="trials"){const units=[...new Set(valid.flatMap(m=>m?.panels?.map(p=>p.unit)||[]))];for(const unit of units){const series=periods.flatMap((p,i)=>(valid[i]?.panels||[]).filter(q=>q.unit===unit).flatMap(q=>(q.series||[]).map(s=>xySeries(p,s.label,s.points.map(point=>({x:point.index,y:point.value})),{connect:false}))));specs.push({kind:"xy",chartId:"generic:"+id+":trials:"+encodeURIComponent(unit),title:project.name+" · 试次点图",xLabel:"试次",yLabel:unit,zeroX:false,zeroY:false,series});}}
        const reasons=models.flatMap((m,i)=>m?.reason?[periodLabel(periods[i])+" · "+m.reason]:[]);if(reasons.length)specs.push({kind:"notice",reason:reasons.join("；")});
      }
    }
    const available=specs.map(spec=>spec.series?{...spec,series:seriesStyles(spec.series,periods)}:spec);
    return specsOnly?available:available.map(figure).join("");
  }
  function render(model,{views={}}={}) {
    model=displayModel(model);
    const periods=model.periods,sourceHTML=new Map(periods.map(p=>[p.id,root.RingsideReport.render(p.report)]));
    const displayReport=period=>{
      const record={...period.record,fvpView:{...period.record.fvpView}},report={...period.report,record};
      for(const project of model.projects.filter(p=>["fvp","sprint-fvp"].includes(p.renderer))){
        const profile=displayOptions(project,model,"profile",views),elasticity=displayOptions(project,model,"elasticity",views),elasticKeys=["elasticityView","responseForce","responseVelocity","responseBoth"],options={...profile,...Object.fromEntries(elasticKeys.map(key=>[key,elasticity[key]]))};
        if(project.renderer==="sprint-fvp"){record.sprintFvpView={...period.record.sprintFvpView,...options};report.sprintFvpConfidence=sprintConfidence(period,profile);}
        else record.fvpView[project.id]={...period.record.fvpView?.[project.id],...options};
      }
      return report;
    };
    const nativeHTML=new Map(periods.map(p=>[p.id,root.RingsideReport.renderCapabilityAnalysis(displayReport(p),{print:true,showFvpMethod:true})]));
    const trials=new Map(periods.map(p=>[p.id,rawActions(sourceHTML.get(p.id)+nativeHTML.get(p.id))]));
    const merge=(peers,id,name)=>{const metrics=peers.flatMap(p=>p.metrics);if(peers[0].renderer==="speed")for(const row of model.capability?.cards.find(card=>card.id==="speed")?.metrics || [])if(["asr","srr"].includes(row.metricId)&&!metrics.some(item=>item.metricId===row.metricId))metrics.push(row.metricId==="srr"?{...row,cells:row.cells.map((cell,index)=>cell?{...cell,notes:[cell.notes,periods[index].report.speedReference?.athleteType].filter(Boolean).join("；")}:null)}:row);return{...peers[0],id,name,peers,testIds:peers.flatMap(p=>p.testIds||[p.id]),metrics};};
    const projectHTML=project=>{
      if((project.metrics||[]).some(root.RingsideGenericReport.codRow)&&!root.RingsideGenericReport.hasCODContent(project,periods.map(period=>period.record)))return "";
      const specifications=projectFigures(project,model,{specsOnly:true,views}).map(spec=>spec.title===project.name&&!(spec.kind==="bars"&&spec.unit)?{...spec,omitRepeatedTitle:true}:spec),raw=periods.map(p=>project.renderer==="fms"?fmsRaw(p):rawSections(trials.get(p.id),project.testIds || [project.id],p)).join("");
      const pair=(charts,data)=>charts?`<div class="detail-pair longitudinal-pair" data-pdf-pair><div class="longitudinal-figures">${charts}</div><div class="detail-data">${data}</div></div>`:data;
      const figures=items=>project.renderer==="speed"?`<div class="longitudinal-speed-grid" data-longitudinal-grid="speed" data-period-count="${items.length}">${items.map(spec=>chartPanel(spec,model,views)).join("")}</div>`:items.map(spec=>chartPanel(spec,model,views)).join("");
      const resultTables=projectTableSections(project).map(section=>section.id?`<section class="longitudinal-iso-section" data-iso-section="${section.id}"><h5 class="longitudinal-table-caption">${E(section.title)}</h5>${table(section.rows,periods)}</section>`:table(section.rows,periods)).join("");
      const content=["fvp","sprint-fvp"].includes(project.renderer)?["profile","elasticity"].map(section=>{
        const options=displayOptions(project,model,section,views),choices=section==="profile"?profileChoices(project):[],choiceKeys=new Set(choices.map(([key])=>key)),metrics=(project.metrics||[]).filter(row=>section==="profile"?!["elasticity","scenario"].includes(row.section)&&(!choiceKeys.has(profileMetricKey(row,project))||options.metrics[profileMetricKey(row,project)]!==false):["elasticity","scenario"].includes(row.section));
        const metricControls=choices.length?`<div class="no-print" data-longitudinal-panel="${E(options.id)}"><details class="longitudinal-metric-options" data-longitudinal-metrics="${E(options.id)}"><summary>显示指标</summary><div>${choices.map(([key,name])=>`<label><input type="checkbox" data-longitudinal-metric="${E(key)}"${options.metrics[key]!==false?" checked":""}>${E(name)}</label>`).join("")}</div></details></div>`:"";
        return pair(figures(specifications.filter(s=>s.section===section)),metricControls+table(metrics,periods))+`<div class="longitudinal-analysis-supplement longitudinal-analysis-grid" data-period-count="${periods.length}">${periods.map(period=>nativeAnalysisSupplement(period,project.id,section,nativeHTML.get(period.id),model.capability?.analyses.find(item=>item.id===project.id+":"+section)?.periods.find(item=>item.periodId===period.id))).join("")}</div>`;
      }).join(""):pair(figures(specifications),resultTables);
      const training=project.renderer==="speed"?periods.map(p=>{const section=sourceHTML.get(p.id).match(/<section class="speed-training">[\s\S]*?<\/section>/)?.[0];return section?`<details class="longitudinal-training"><summary>${E(periodLabel(p))} · 训练速度参考</summary>${section}</details>`:"";}).join(""):"";
      return `<article class="test-block longitudinal-test${project.renderer==="fms"?" longitudinal-fms":""}" id="detail-${E(project.id)}" data-test-ids="${E((project.testIds||[project.id]).join(" "))}">${(project.testIds||[]).filter(id=>id!==project.id).map(id=>`<span class="test-anchor" id="detail-${E(id)}"></span>`).join("")}${root.RingsideResultDisplay.projectTitle(project, model)}${content}${training}${rawDisclosure(raw,project)}</article>`;
    };
    const screening=model.projects.filter(p=>p.category==="screen").map(projectHTML).join(""),isProfile=p=>["fvp","sprint-fvp"].includes(p.renderer),consumed=new Set(),performanceGroups=[];
    for(const group of model.groups.filter(g=>g.category!=="screen")){
      let html="";for(const project of group.projects){
        if(consumed.has(project.id)||isProfile(project)||project.renderer==="lvp")continue;
        if(["jumps","speed"].includes(project.renderer)){
          const peers=model.projects.filter(p=>p.renderer===project.renderer);peers.forEach(p=>consumed.add(p.id));
          const block=projectHTML(merge(peers,project.renderer,project.renderer==="jumps"?"跳跃测试":"速度与储备"));
          if(project.renderer==="speed")performanceGroups.push({id:root.RingsideTests.groupId("速度与储备"),label:"速度与储备",namedByProject:true,html:block});else html+=block;
        }else{consumed.add(project.id);html+=projectHTML(project);}
      }
      if(html)performanceGroups.push({...group,html});
    }
    const lvp=model.projects.filter(p=>p.renderer==="lvp");if(lvp.length){const html=[["upper","上肢 LVP",["bench","landmine"]],["lower","下肢 LVP",["squat","deadlift"]]].map(([limb,label,ids])=>{const peers=lvp.filter(p=>ids.includes(p.id));return peers.length?projectHTML(merge(peers,"lvp-"+limb,label)):"";}).join("");performanceGroups.push({id:"ability-lvp",label:"负荷速度曲线",html});}
    const performance=performanceGroups.map(group=>`<div class="quality-group" id="${E(group.id)}">${group.namedByProject?"":`<div class="quality-heading"><h3>${E(group.label)}</h3></div>`}${group.html}</div>`).join("");
    const directions=periods.map(p=>model.capability?.periods.find(item=>item.id===p.id)?.directions||root.RingsideModel.capabilityDirections(p.record,p.stats));
    const directionKeys=[...new Set(directions.flatMap(list=>list.filter(d=>d.hasData).map(d=>d.id)))];
    const directionCards=directionKeys.map(key=>{const samples=directions.map(list=>list.find(d=>d.id===key&&d.hasData)),latest=samples.slice().reverse().find(Boolean),card=model.capability?.cards.find(c=>c.id===(key==="endurance"?"cardio":key));
      return `<article class="capability-direction-card longitudinal-capability" data-capability-direction="${E(key)}"><div class="capability-card-summary"><h4>${E(latest.title)}</h4><div class="longitudinal-direction-grid" data-longitudinal-grid="directions" data-period-count="${periods.length}">${samples.map((d,i)=>d?`<section class="longitudinal-direction-period"><p class="longitudinal-direction-date"><i style="background:${E(periods[i].color)}"></i>${E(periodLabel(periods[i]))}</p><p class="capability-direction-judgment ${E(d.status || "gray")}">${E(d.judgment)}</p><p class="capability-direction-basis">${E(d.label)}</p><p class="capability-direction-value">${F(d.value,3)} ${E(d.unit && d.unit!=="比值"?d.unit:"")}</p>${d.context?.angle?`<p class="capability-direction-context">${F(d.context.angle,0)}° 目标方向</p>`:""}${N(d.context?.targetDistanceM)!==null?`<p class="capability-direction-context">目标距离 ${F(d.context.targetDistanceM,1)} m</p>`:""}</section>`:`<section class="longitudinal-direction-period"><p class="longitudinal-direction-date">${E(periodLabel(periods[i]))}</p><p>—</p></section>`).join("")}</div></div>${card?`<details id="longitudinal-capability-parameters-${E(key)}" class="capability-card-parameters longitudinal-capability-parameters" data-capability-parameters="${E(key)}"><summary><span>查看相关参数</span><small>${card.metrics.length} 项</small></summary>${table(card.metrics,periods)}<div class="longitudinal-capability-notes">${periods.map(period=>capabilitySupplement(period,key,nativeHTML.get(period.id))).join("")}</div></details>`:""}</article>`;}).join("");
    const profiles=model.projects.filter(isProfile).map(projectHTML).join("");
    const capability=(directionCards?`<div class="capability-direction-grid" data-capability-analysis>${directionCards}</div>`:"")+profiles;
    const chartSeries=data=>seriesStyles(data.series.map(s=>({id:s.id,recordId:s.recordId,label:s.label,displayLabel:s.displayLabel,color:s.color,values:s.values,cells:s.cells?.map(c=>c?{pain:c.pain}:null)})),periods);
    const riskSpec={kind:"radar",chartId:"risk",title:"损伤风险筛查",showTitle:false,max:3,risk:true,axes:model.risk.axes,series:chartSeries(model.risk)},overviewSpec={kind:"radar",chartId:"overview",title:"运动表现概览",showTitle:false,overview:true,max:100,axes:model.overview.axes,series:chartSeries(model.overview)};
    return{summary:summaryCards(model),body:chartPanel(riskSpec,model,views),overview:chartPanel(overviewSpec,model,views),legend:"",screenPill:model.risk.axes.length+" 个区域",referenceLabel:model.overview.axes.length+" 个能力维度",screenItems:"",details:`<details class="details-group" id="screenDetail" open><summary>损伤风险筛查</summary><div class="quality-group">${screening || empty("尚无筛查结果")}</div></details><details class="details-group" id="performanceDetail" open><summary>运动表现测试</summary><div class="quality-group">${performance || empty("尚无运动表现结果")}</div></details>${capability?`<details class="details-group" id="capabilityDetail" open><summary>能力结构分析</summary><div class="quality-group capability-analysis-content">${capability}</div></details>`:""}`};
  }
  function layout(container,{print=false}={}) {
    root.RingsideReportAppearance?.apply(container);
    // Date-table rebuilding must retain the report's existing shared plot area.
    const axisLeft=print?Math.max(0,...[...container.querySelectorAll("[data-result-trend]")].map(node=>N(node.dataset.trendAxisLeft)||0)):undefined;
    if(print)container.querySelectorAll("[data-longitudinal-table]").forEach(node=>{if(node.dataset.longitudinalPrintTable)return;const data=JSON.parse(node.dataset.longitudinalTable);node.innerHTML=table(data.rows,data.periods,{print:true,wrapped:false});node.dataset.longitudinalPrintTable="true";});
    if(print)container.querySelectorAll("[data-longitudinal-grid]").forEach(grid=>{
      if(grid.dataset.longitudinalPrintGrid)return;const items=[...grid.children],speed=grid.dataset.longitudinalGrid==="speed",columns=speed?Math.min(2,items.length):items.length===3?3:Math.min(2,items.length);
      const segmented=speed?items.map(item=>{const node=item.matches("[data-longitudinal-chart]")?item:item.querySelector("[data-longitudinal-chart]");if(!node)return[item];const spec=JSON.parse(node.dataset.longitudinalChart);return chunks(spec.periods.map((_,i)=>i),5,true).map(indices=>{const copy=item.cloneNode(true),chart=copy.matches("[data-longitudinal-chart]")?copy:copy.querySelector("[data-longitudinal-chart]");chart.dataset.longitudinalChart=JSON.stringify({...spec,periods:indices.map(i=>spec.periods[i]),values:indices.map(i=>spec.values[i]),scaleValues:spec.scaleValues||spec.values});delete chart.dataset.longitudinalLayout;return copy;});}):[];
      const groups=speed?Array.from({length:Math.max(0,...segmented.map(parts=>parts.length))},(_,index)=>segmented.map(parts=>parts[index]).filter(Boolean)).flatMap(segment=>chunks(segment,Math.max(1,columns))):chunks(items,Math.max(1,columns));
      grid.innerHTML="";for(const group of groups){const row=grid.ownerDocument.createElement("div");row.className="longitudinal-print-grid-row";row.dataset.pdfAtomic="";row.style.setProperty("--longitudinal-columns",String(columns));for(const item of group)row.append(item);grid.append(row);}grid.dataset.longitudinalPrintGrid="true";
    });
    root.RingsideResultDisplay.alignColumns(container);
    root.RingsideResultDisplay.layout(container,{print,axisLeft});
    container.querySelectorAll("[data-longitudinal-chart]").forEach(node=>{const width=Math.max(250,Math.round(node.getBoundingClientRect().width || 450)),key=width+":"+print;if(node.dataset.longitudinalLayout===key)return;node.innerHTML=draw(JSON.parse(node.dataset.longitudinalChart),width,print);node.dataset.longitudinalLayout=key;});
  }
  let observer;
  const handlers=new WeakMap();
  function mount(container,model,{onChange}={}) {
    observer?.disconnect();layout(container);root.RingsideResultDisplay.mount(container);
    if(handlers.has(container)){const previous=handlers.get(container);container.removeEventListener("change",previous);container.removeEventListener("click",previous.shortcut);}
    const change=event=>{
      const input=event.target,panel=input.closest("[data-longitudinal-panel]");if(!panel||!onChange)return;
      let id=panel.dataset.longitudinalPanel,delta,attribute;
      if(input.hasAttribute("data-longitudinal-chart-date")){
        attribute="data-longitudinal-chart-date";const recordIds=[...panel.querySelectorAll("[data-longitudinal-chart-date]:checked")].map(n=>n.dataset.longitudinalChartDate);
        if(!recordIds.length){input.checked=true;return;}delta={recordIds};
      }else if(input.hasAttribute("data-longitudinal-metric")){
        attribute="data-longitudinal-metric";delta={metrics:{[input.dataset.longitudinalMetric]:input.checked}};
      }else if(input.hasAttribute("data-longitudinal-option")){
        attribute="data-longitudinal-option";id=input.closest("[data-longitudinal-options-panel]")?.dataset.longitudinalOptionsPanel||id;
        delta={options:{[input.dataset.longitudinalOption]:input.tagName==="SELECT"?input.value:input.checked}};
        if(input.dataset.longitudinalOption==="showBand")delta.options.bandExplicit=true;
      }else if(input.hasAttribute("data-longitudinal-analysis")){
        attribute="data-longitudinal-analysis";
        if(input.validity?.badInput){input.reportValidity();return;}
        delta={analysis:{[input.dataset.longitudinalAnalysis]:input.value.trim()===""?null:Number(input.value)}};
      }else if(input.hasAttribute("data-longitudinal-scenario-shortcut")){
        attribute="data-longitudinal-scenario-shortcut";
        const key=input.dataset.longitudinalScenarioShortcut;
        delta={analysis:{deltaForcePct:["force","both"].includes(key)?5:0,deltaVelocityPct:["velocity","both"].includes(key)?5:0}};
      }else if(input.hasAttribute("data-longitudinal-action")){
        attribute="data-longitudinal-action";id=input.closest("[data-longitudinal-options-panel]")?.dataset.longitudinalOptionsPanel||id;
        delta={options:{selected:[...panel.querySelectorAll("[data-longitudinal-action]:checked")].map(n=>n.dataset.longitudinalAction),selectionExplicit:true}};
      }else return;
      const open=[...container.querySelectorAll("[data-longitudinal-panel] details[open]")].map(node=>({id:node.closest("[data-longitudinal-panel]").dataset.longitudinalPanel,dates:node.classList.contains("longitudinal-chart-dates"),metrics:node.classList.contains("longitudinal-metric-options")})),value=input.getAttribute(attribute),owner=container.dataset.longitudinalOwner;
      const result=onChange(id,delta);
      if(!input.isConnected&&container.dataset.longitudinalOwner===owner){
        for(const state of open)for(const host of container.querySelectorAll("[data-longitudinal-panel]"))if(host.dataset.longitudinalPanel===state.id){const details=host.querySelector(state.dates?".longitudinal-chart-dates":state.metrics?".longitudinal-metric-options":"details");if(details)details.open=true;}
        const target=[...container.querySelectorAll("["+attribute+"]")].find(n=>n.getAttribute(attribute)===value&&n.closest("[data-longitudinal-panel]")?.dataset.longitudinalPanel===panel.dataset.longitudinalPanel);target?.focus({preventScroll:true});
      }
      Promise.resolve(result).catch(()=>{});
    };
    change.shortcut=event=>{const button=event.target.closest("[data-longitudinal-scenario-shortcut]");if(button)change({target:button});};
    handlers.set(container,change);container.addEventListener("change",change);container.addEventListener("click",change.shortcut);
    if(typeof ResizeObserver!=="undefined"){let scheduled=false;observer=new ResizeObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(container.isConnected)layout(container);});});observer.observe(container);}
  }
  root.RingsideLongitudinalView={render,layout,mount,draw,table,projectFigures,projectTableSections,optionControls,rawActions,rawSections};
})(typeof window!=="undefined"?window:globalThis);
