// @ts-nocheck
/* Schedulux - Resource graph smart decision support (suggestions only, never restrictions). */
import { rgDetect, rgStd } from './algorithms';
const rgEdgeName = (e) => (e.dir === 'ba' ? e.b + ' → ' + e.a : e.a + ' → ' + e.b) + ' (' + (e.kind === 'alloc' ? 'Allocation' : e.kind === 'request' ? 'Request' : (e.label || 'Link')) + (e.units != null ? ' ×' + e.units : '') + ')';
function rgBetween(s,a,b){return s.edges.filter(e=>(e.a==a&&e.b==b)||(e.a==b&&e.b==a))}
function rgSmartDefault(a,b,s){
  const det=rgDetect(s.nodes,s.inst,s.edges);
  const mk=(from,to,kind,label,style,reason,units)=>({
    dir:a==b?'ab':(from==a&&to==b?'ab':'ba'),kind,label:label||'',style,units:units==null?1:units,reason});
  if(a==b)return mk(a,b,'custom','self-loop','dashed',a+' connected to itself: a self-loop. It is visual only for deadlock checking.');
  const pair=rgBetween(s,a,b);
  const directed=(from,to)=>pair.some(e=>(e.dir=='ab'&&e.a==from&&e.b==to)||(e.dir=='ba'&&e.a==to&&e.b==from)||e.dir=='both');
  if(a[0]!=b[0]){
    const p=a[0]=='P'?a:b,r=a[0]=='R'?a:b;
    const hasAlloc=pair.some(e=>{const x=rgStd(e);return x&&x.kind=='alloc'});
    const hasReq=pair.some(e=>{const x=rgStd(e);return x&&x.kind=='request'});
    const total=s.inst[r]==null?1:s.inst[r],free=det.avail[r];
    if(hasAlloc&&hasReq)return mk(a,b,'custom','related','solid',p+' and '+r+' already have both standard relations (allocation and request). A general link is suggested; you can also edit an existing connection below.');
    if(hasAlloc&&!hasReq)return mk(p,r,'request','','dashed',p+' already holds '+r+', so the opposite-direction request '+p+' → '+r+' is the usual companion relation.');
    if(hasReq&&!hasAlloc){
      if(free>0)return mk(r,p,'alloc','','solid',p+' is requesting '+r+' and '+r+' has '+free+' free instance(s), so the allocation can be granted: '+r+' → '+p+'.');
      return mk(p,r,'custom','waits-for','dashed',r+' is fully allocated ('+det.allocated[r]+'/'+total+') and '+p+' already requests it, so a visual waits-for link avoids over-allocation. Choosing Allocation anyway is still allowed.');
    }
    if(free>0)return mk(r,p,'alloc','','solid',r+' has '+free+' free instance(s), so '+p+' can hold it: Allocation '+r+' → '+p+' (solid).');
    return mk(p,r,'request','','dashed',r+' is fully allocated ('+det.allocated[r]+'/'+total+'), so '+p+' would wait: Request '+p+' → '+r+' (dashed).');
  }
  if(a[0]=='P'){
    if(directed(a,b)&&!directed(b,a))return mk(b,a,'custom','wait-for','dashed',a+' → '+b+' already exists, so the opposite wait-for direction '+b+' → '+a+' is suggested. Duplicates are allowed too.');
    return mk(a,b,'custom','wait-for','dashed','Two processes: a wait-for style link '+a+' → '+b+' is suggested. It is visual only for deadlock checking.');
  }
  if(directed(a,b)&&!directed(b,a))return mk(b,a,'custom','depends-on','solid',a+' → '+b+' already exists, so the opposite dependency '+b+' → '+a+' is suggested. Duplicates are allowed too.');
  return mk(a,b,'custom','depends-on','solid','Two resources: a dependency link '+a+' → '+b+' is suggested. It is visual only for deadlock checking.');
}
function rgPreview(draft,a,b,s,excludeId){
  const edge={id:-1,a,b,dir:draft.dir,kind:draft.kind,label:draft.label||'',style:draft.style,units:draft.units};
  const base=s.edges.filter(e=>e.id!=excludeId);
  const before=rgDetect(s.nodes,s.inst,base);
  const std=rgStd(edge);
  if(!std){
    const need=draft.kind=='alloc'?' — a standard Allocation must be Resource → Process':draft.kind=='request'?' — a standard Request must be Process → Resource':'';
    return{tone:'visual',text:'Visual only for deadlock checking'+need+'. Deadlock result stays: '+(before.dead.length?'deadlocked '+before.dead.join(', '):'no deadlock')+'.'};
  }
  const det=rgDetect(s.nodes,s.inst,base.concat([edge]));
  const parts=[];
  if(det.avail[std.r]<0){
    const total=s.inst[std.r]==null?1:s.inst[std.r];
    parts.push('Over-allocation: '+std.r+' has '+total+' instance(s) but '+det.allocated[std.r]+' would be allocated. You can still build it.');
  }
  const cyc=det.cycle?[...det.cycle,det.cycle[0]].join(' → '):'';
  const newDead=det.dead.filter(p=>!before.dead.includes(p));
  if(det.dead.length&&(newDead.length||!before.dead.length))parts.push('This creates a deadlock: '+det.dead.join(', ')+(cyc?'. Cycle: '+cyc:'')+'.');
  else if(det.dead.length)parts.push('Deadlock remains: '+det.dead.join(', ')+(cyc?' (cycle '+cyc+')':'')+'.');
  else if(det.cycle)parts.push('Cycle ('+cyc+'), but a free instance remains, so no deadlock.');
  else parts.push('Safe: no deadlock.');
  return{tone:det.dead.length||det.avail[std.r]<0?'bad':det.cycle?'warn':'ok',text:parts.join(' ')};
}
function rgSuggestions(s){
  if(!s.nodes.length)return[];
  const det=rgDetect(s.nodes,s.inst,s.edges);
  const degree={};s.nodes.forEach(id=>degree[id]=0);
  s.edges.forEach(e=>{degree[e.a]++;if(e.b!=e.a)degree[e.b]++});
  const procs=s.nodes.filter(x=>x[0]=='P'),res=s.nodes.filter(x=>x[0]=='R');
  const cand=[];
  const add=(a,b,score,reason,draft)=>{
    if(!a||!b)return;
    const d=draft||rgSmartDefault(a,b,s);
    cand.push({a,b,draft:d,score,reason:reason||d.reason});
  };
  s.nodes.filter(id=>degree[id]==0).forEach((iso,i)=>{
    let partner=null;
    if(iso[0]=='P')partner=res.slice().sort((x,y)=>det.avail[y]-det.avail[x])[0]||procs.find(p=>p!=iso)||iso;
    else partner=procs.find(p=>degree[p]==0)||procs[0]||res.find(r=>r!=iso)||iso;
    add(iso,partner,100-i*2,iso+' is isolated (no connections yet), so connecting it first keeps the graph readable.');
  });
  procs.forEach(p=>res.forEach(r=>{
    const pair=rgBetween(s,p,r);
    const hasAlloc=pair.some(e=>{const x=rgStd(e);return x&&x.kind=='alloc'});
    const hasReq=pair.some(e=>{const x=rgStd(e);return x&&x.kind=='request'});
    if(hasAlloc&&!hasReq)add(p,r,82,p+' holds '+r+' but has no request edge; adding the opposite direction completes the pair.');
    else if(hasReq&&!hasAlloc&&det.avail[r]>0)add(r,p,84,p+' is waiting for '+r+' and a free instance exists, so granting the allocation is the natural step.');
    else if(!pair.length&&degree[r]>0)add(r,p,62,r+' is not yet connected to '+p+'; linking them extends the graph where it is already growing.');
  }));
  let safest=null;
  res.filter(r=>det.avail[r]>0).forEach(r=>procs.forEach(p=>{
    if(safest)return;
    const pair=rgBetween(s,p,r);
    if(pair.some(e=>{const x=rgStd(e);return x&&x.kind=='alloc'}))return;
    const d=rgSmartDefault(r,p,s);
    const pv=rgPreview(d,r,p,s,null);
    if(pv.tone=='ok')safest={a:r,b:p,draft:d,score:56,reason:'Safest step: '+r+' has a free instance and this connection keeps the graph deadlock-free.'};
  }));
  if(safest)cand.push(safest);
  if(procs.length>1&&!rgBetween(s,procs[0],procs[1]).length)add(procs[0],procs[1],34,'A general wait-for link between processes, if your graph needs one.');
  if(res.length>1&&!rgBetween(s,res[0],res[1]).length)add(res[0],res[1],32,'A general dependency link between resources, if your graph needs one.');
  cand.sort((x,y)=>y.score-x.score);
  const out=[],seenPair=new Set(),seenKey=new Set();
  for(const c of cand){
    const key=c.a+'|'+c.b+'|'+c.draft.dir+'|'+c.draft.kind+'|'+(c.draft.label||'');
    const pairKey=[c.a,c.b].sort().join('|');
    if(seenKey.has(key)||seenPair.has(pairKey))continue;
    seenKey.add(key);seenPair.add(pairKey);
    out.push({...c,preview:rgPreview(c.draft,c.a,c.b,s,null).text});
    if(out.length>=3)break;
  }
  return out;
}
function rgFixOptions(s){
  const det=rgDetect(s.nodes,s.inst,s.edges);
  if(!det.dead.length)return[];
  const opts=[];
  const wanted=[...new Set(s.edges.map(e=>rgStd(e)).filter(x=>x&&x.kind=='request'&&det.dead.includes(x.p)).map(x=>x.r))];
  (wanted.length?wanted:s.nodes.filter(x=>x[0]=='R')).forEach(r=>{
    const inst2={...s.inst};inst2[r]=(inst2[r]==null?1:inst2[r])+1;
    const d2=rgDetect(s.nodes,inst2,s.edges);
    opts.push({action:'instance',r,deadAfter:d2.dead,pref:3,
      label:'Add one instance to '+r,
      reason:d2.dead.length?'One more instance of '+r+' frees a unit and reduces the deadlock to '+d2.dead.join(', ')+'.':'One more instance of '+r+' gives a free unit, so '+det.dead.join(', ')+' can finish in turn and release what they hold.'});
  });
  s.edges.forEach(e=>{
    const x=rgStd(e);if(!x||!det.dead.includes(x.p))return;
    const d2=rgDetect(s.nodes,s.inst,s.edges.filter(y=>y.id!=e.id));
    opts.push({action:'remove',edgeId:e.id,deadAfter:d2.dead,pref:x.kind=='request'?2:1,
      label:'Remove '+(x.kind=='request'?'request ':'allocation ')+x.from+' → '+x.to,
      reason:d2.dead.length?'Removing '+rgEdgeName(e)+' reduces the deadlock to '+d2.dead.join(', ')+'.':'Removing '+rgEdgeName(e)+' breaks the circular wait, so every process can finish.'});
  });
  opts.sort((x,y)=>(x.deadAfter.length-y.deadAfter.length)||(y.pref-x.pref));
  const out=[],seen=new Set();
  for(const o of opts){const k=o.action+'|'+(o.r||o.edgeId);if(seen.has(k))continue;seen.add(k);out.push(o);if(out.length>=2)break}
  return out;
}
/* ---- State, text sync, rendering ---- */
export { rgBetween, rgSmartDefault, rgPreview, rgSuggestions, rgFixOptions };
