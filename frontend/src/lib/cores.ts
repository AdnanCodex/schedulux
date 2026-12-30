// @ts-nocheck
/* Schedulux - Synchronization, process, virtual-memory and file-system cores.
   TypeScript port of the original simulator logic (UI lives in modules/). */
const mkRnd=seed=>()=>(seed=(seed*1664525+1013904223)%4294967296)/4294967296;
const PCP={sync:['wait(empty)','wait(mutex)','buffer[in] = item; in = (in+1) % N','signal(mutex)','signal(full)'],raw:['buffer[in] = item; in = (in+1) % N']};
const PCC={sync:['wait(full)','wait(mutex)','item = buffer[out]; out = (out+1) % N','signal(mutex)','signal(empty)'],raw:['item = buffer[out]; out = (out+1) % N']};
const RWP={readers:'Readers preference',writers:'Writers preference',fair:'Fair (FIFO)'},DPS={naive:'Naive',order:'Resource ordering',waiter:'Waiter'};
function pcNew(N,mode){return{N,mode,buf:Array(N).fill(null),inp:0,out:0,sem:{empty:N,full:0,mutex:1},pc:{p:0,c:0},item:1,made:0,eaten:0,viol:0,log:[]}}
function pcBlocked(s,who){if(s.mode=='raw')return false;const m=/^wait\((\w+)\)/.exec((who=='p'?PCP:PCC)[s.mode][s.pc[who]]);return !!m&&s.sem[m[1]]<=0}
function pcStep(s,who){
  const ops=(who=='p'?PCP:PCC)[s.mode],pc=s.pc[who],op=ops[pc],name=who=='p'?'Producer':'Consumer',L=m=>s.log.push(m),m=/^(wait|signal)\((\w+)\)/.exec(op);
  if(m){
    if(m[1]=='wait'){if(s.sem[m[2]]<=0){L(`${name} is blocked on ${op}: ${m[2]} = 0, so it must sleep.`);return s}s.sem[m[2]]--}else s.sem[m[2]]++;
    L(`${name}: ${op}, ${m[2]} = ${s.sem[m[2]]}.`);
  }else if(who=='p'){
    if(s.buf[s.inp]!==null){s.viol++;L(`OVERFLOW: producer overwrote item ${s.buf[s.inp]} in slot ${s.inp}. That item is lost.`)}else L(`Producer stored item ${s.item} in slot ${s.inp}.`);
    s.buf[s.inp]=s.item++;s.inp=(s.inp+1)%s.N;s.made++;
  }else{
    if(s.buf[s.out]===null){s.viol++;L(`UNDERFLOW: consumer read empty slot ${s.out} and got garbage.`)}else{L(`Consumer removed item ${s.buf[s.out]} from slot ${s.out}.`);s.eaten++}
    s.buf[s.out]=null;s.out=(s.out+1)%s.N;
  }
  s.pc[who]=(pc+1)%ops.length;return s;
}
function rwNew(pol){return{pol,t:0,q:[],act:[],nr:0,nw:0,log:[],done:0,viol:0}}
function rwAdd(s,type){const id=type+(type=='R'?++s.nr:++s.nw);s.q.push({id,type,rem:3,wait:0});s.log.push(`t=${s.t}: ${id} arrives and waits.`)}
function rwStep(s){
  s.t++;s.act.forEach(a=>a.rem--);
  s.act.filter(a=>a.rem<=0).forEach(a=>{s.log.push(`t=${s.t}: ${a.id} finishes and leaves.`);s.done++});
  s.act=s.act.filter(a=>a.rem>0);
  const writing=()=>s.act.some(a=>a.type=='W'),enter=q=>{s.q.splice(s.q.indexOf(q),1);s.act.push(q);s.log.push(`t=${s.t}: ${q.id} enters (${q.type=='R'?'shared read':'exclusive write'}).`)};
  const rd=s.q.filter(x=>x.type=='R'),wr=s.q.filter(x=>x.type=='W');
  if(s.pol=='fair'){for(const q of s.q.slice()){if(q.type=='R'&&!writing())enter(q);else if(q.type=='W'&&!s.act.length)enter(q);else break}}
  else{if(s.pol=='readers'?!writing():(!wr.length&&!writing()))rd.forEach(enter);if(!s.act.length&&wr.length)enter(wr[0])}
  s.q.forEach(x=>x.wait++);
  if(writing()&&s.act.length>1)s.viol++;
  return s;
}
function dpNew(n,str){return{n,str,t:0,ph:Array.from({length:n},()=>({st:'H',held:[],t:0,meals:0,room:false})),own:Array(n).fill(-1),room:Math.max(1,n-1),log:[]}}
function dpForks(s,i){const l=i,r=(i+1)%s.n;return s.str=='order'?[Math.min(l,r),Math.max(l,r)]:[l,r]}
function dpStep(s){
  s.t++;const L=m=>s.log.push(`t=${s.t}: ${m}`);
  for(let i=0;i<s.n;i++){
    const p=s.ph[i],[f1,f2]=dpForks(s,i);
    if(p.st=='T'){p.t++;if(p.t>=1){p.st='H';p.t=0;L(`P${i} gets hungry.`)}}
    else if(p.st=='H'){
      if(s.str=='waiter'&&!p.room){if(s.room>0){s.room--;p.room=true;L(`P${i} is let in by the waiter (${s.room} seats left).`)}else{L(`P${i} waits for the waiter.`);continue}}
      const want=p.held.length?f2:f1;
      if(s.own[want]<0){s.own[want]=i;p.held.push(want);L(`P${i} picks up fork ${want}.`);if(p.held.length==2){p.st='E';p.t=0;L(`P${i} starts eating.`)}}
      else L(`P${i} waits for fork ${want}, held by P${s.own[want]}.`);
    }else{p.t++;if(p.t>=2){p.held.forEach(f=>s.own[f]=-1);p.held=[];p.meals++;if(p.room){p.room=false;s.room++}p.st='T';p.t=0;L(`P${i} finishes eating and puts both forks down.`)}}
  }
  return s;
}
function dpDead(s){return s.ph.every(p=>p.st=='H'&&p.held.length==1)&&s.ph.every((p,i)=>s.own[dpForks(s,i)[1]]>=0)}
const RACE_OPS={raw:['LOAD','ADD','STORE'],mtx:['LOCK','LOAD','ADD','STORE','UNLOCK']};
const RACE_TXT={LOAD:'reg = counter',ADD:'reg = reg + 1',STORE:'counter = reg',LOCK:'lock(mutex)',UNLOCK:'unlock(mutex)'};
function raceNew(mode,n){return{mode,n,counter:0,lock:-1,t:[{pc:0,reg:0,done:0},{pc:0,reg:0,done:0}],log:[]}}
const raceDone=(s,i)=>s.t[i].done>=s.n;
const raceBlocked=(s,i)=>!raceDone(s,i)&&s.mode=='mtx'&&RACE_OPS.mtx[s.t[i].pc]=='LOCK'&&s.lock!=-1&&s.lock!=i;
function raceStep(s,i){
  if(raceDone(s,i))return s;
  const th=s.t[i],ops=RACE_OPS[s.mode],op=ops[th.pc],L=m=>s.log.push(`Thread ${'AB'[i]}: ${m}`);
  if(raceBlocked(s,i)){L(`waits: the mutex is held by thread ${'AB'[s.lock]}.`);return s}
  if(op=='LOCK'){s.lock=i;L('locks the mutex.')}
  else if(op=='LOAD'){th.reg=s.counter;L(`LOAD: reg = counter = ${s.counter}.`)}
  else if(op=='ADD'){th.reg++;L(`ADD: reg = ${th.reg}.`)}
  else if(op=='STORE'){const old=s.counter;s.counter=th.reg;L(`STORE: counter = ${th.reg}${old+1!=th.reg?` (it was ${old}, so another thread's update is overwritten)`:''}.`)}
  else{s.lock=-1;L('unlocks the mutex.')}
  if(th.pc==ops.length-1){th.pc=0;th.done++}else th.pc++;
  return s;
}
function raceRun(mode,n,seed){const s=raceNew(mode,n),r=mkRnd(seed);let g=0;while(!(raceDone(s,0)&&raceDone(s,1))&&g++<1000){const c=[0,1].filter(i=>!raceDone(s,i)&&!raceBlocked(s,i));raceStep(s,c[Math.floor(r()*c.length)])}return s}
function raceWrong(mode,n,K){let w=0;for(let k=1;k<=K;k++)if(raceRun(mode,n,k).counter!=2*n)w++;return w}

function semNew(K,n,D){return{K,n,D,t:0,S:K,q:[],th:Array.from({length:n},(_,i)=>({st:'idle',arr:i,rem:0})),order:[],maxIn:0,log:[]}}
function semStep(s){
  const L=m=>s.log.push(`t=${s.t}: ${m}`),enter=i=>{const x=s.th[i];x.st='in';x.rem=s.D;s.order.push(i)};
  s.th.forEach((x,i)=>{if(x.st=='in'){x.rem--;if(x.rem<=0){x.st='done';s.S++;L(`T${i+1} calls signal(S): S = ${s.S}`)}}});
  while(s.S>0&&s.q.length){const i=s.q.shift();s.S--;enter(i);L(`T${i+1} wakes up and enters (S = ${s.S})`)}
  s.th.forEach((x,i)=>{if(x.st=='idle'&&x.arr<=s.t){L(`T${i+1} calls wait(S)`);if(s.S>0){s.S--;enter(i);L(`T${i+1} enters (S = ${s.S})`)}else{x.st='wait';s.q.push(i);L(`T${i+1} blocks: S = 0, ${s.q.length} waiting`)}}});
  s.t++;s.maxIn=Math.max(s.maxIn,s.th.filter(x=>x.st=='in').length);return s;
}
const semDone=s=>s.th.every(x=>x.st=='done');
function kNew(){return{t:0,pid:1,procs:[],rq:[],wq:[],run:null,q:0,Q:null,cs:0,last:null,log:[],lastTr:[]}}
function kSet(k,p,st,why){k.log.push(`t=${k.t}: ${p.name} ${p.st} → ${st} (${why}).`);k.lastTr.push(p.st+'>'+st);p.st=st}
function kCreate(k,ppid=0,opt={}){
  const pid=k.pid++,b=opt.burst;
  const p={pid,name:opt.name||('P'+pid),ppid,st:'New',pri:opt.pri??0,pc:0,cpu:0,burst:b,b0:b,io:0,ioAfter:opt.ioAfter||0,ioDur:opt.ioDur||0,did:false,born:k.t};
  k.procs.push(p);
  k.log.push(`t=${k.t}: ${p.name} created${ppid?' by fork() of '+(k.procs.find(x=>x.pid==ppid)?.name||('P'+ppid)):''} (burst ${b}, priority ${p.pri}${p.ioAfter?`, I/O after ${p.ioAfter} ticks for ${p.ioDur} ticks`:''}). State: New.`);
  return p;
}
function kRemove(k,pid){
  const p=k.procs.find(x=>x.pid==pid);
  if(!p)return null;
  k.procs=k.procs.filter(x=>x.pid!=pid);
  k.rq=k.rq.filter(x=>x!=pid);k.wq=k.wq.filter(x=>x!=pid);
  if(k.run==pid)k.run=null;
  if(k.last==pid)k.last=null;
  k.procs.forEach(c=>{if(c.ppid==pid)c.ppid=0});
  k.log.push(`t=${k.t}: ${p.name} removed by you.`);
  return p;
}
function kStep(k){
  if(!k.Q||!k.procs.length)return k;
  k.t++;k.lastTr=[];const get=id=>k.procs.find(p=>p.pid==id);
  k.wq.slice().forEach(id=>{const p=get(id);p.io--;if(p.io<=0){k.wq=k.wq.filter(x=>x!=id);kSet(k,p,'Ready','I/O complete interrupt');k.rq.push(id)}});
  const r=get(k.run);
  if(r){r.cpu++;r.pc++;r.burst--;k.q--;
    if(r.burst<=0){kSet(k,r,'Terminated','exit');k.run=null}
    else if(!r.did&&r.ioAfter>0&&r.cpu>=r.ioAfter&&r.burst>0){r.did=true;r.io=Math.max(1,r.ioDur);kSet(k,r,'Waiting','I/O request');k.wq.push(r.pid);k.run=null}
    else if(k.q<=0){kSet(k,r,'Ready','time slice expired');k.rq.push(r.pid);k.run=null}}
  k.procs.filter(p=>p.st=='New'&&p.born<k.t).forEach(p=>{kSet(k,p,'Ready','admitted by the long-term scheduler');k.rq.push(p.pid)});
  if(k.run==null&&k.rq.length){const id=k.rq.shift(),p=get(id);
    if(k.last!=null&&k.last!=id){k.cs++;k.log.push(`t=${k.t}: context switch: P${k.last} state saved in its PCB, ${p.name} restored (PC=${p.pc}).`)}
    kSet(k,p,'Running','dispatched');k.run=id;k.q=k.Q;k.last=id}
  return k;
}
function kBlock(k){const p=k.procs.find(x=>x.pid==k.run);k.lastTr=[];if(!p){k.log.push('Nothing is running, so there is nothing to block.');return}if(!p.ioDur){k.log.push(`${p.name} has no I/O duration set, so it cannot block. Create it with an I/O duration above 0.`);return}p.did=true;p.io=p.ioDur;kSet(k,p,'Waiting','I/O request (manual)');k.wq.push(p.pid);k.run=null}
function kKill(k,pid){const p=k.procs.find(x=>x.pid==pid);k.lastTr=[];if(!p||p.st=='Terminated'){k.log.push('Select a live process to kill.');return}
  k.rq=k.rq.filter(x=>x!=pid);k.wq=k.wq.filter(x=>x!=pid);if(k.run==pid)k.run=null;kSet(k,p,'Terminated','killed by you');
  const kids=k.procs.filter(c=>c.ppid==pid&&c.st!='Terminated');kids.forEach(c=>c.ppid=0);if(kids.length)k.log.push(`t=${k.t}: ${kids.length} orphaned child process(es) adopted by init.`)}
function thrSim(mode,n,work,bt,after,io){
  const th=Array.from({length:n},()=>({rem:work,done:0,wait:0})),tl=[];let last=-1,pb=0;
  while(th.some(x=>x.rem>0)&&tl.length<500){
    if(mode=='user'&&pb>0){tl.push(-1);pb--;continue}
    const run=th.map((_,i)=>i).filter(i=>th[i].rem>0&&th[i].wait==0);
    if(!run.length){tl.push(-1);th.forEach(x=>x.wait>0&&x.wait--);continue}
    const pick=run.find(i=>i>last)??run[0],x=th[pick];last=pick;x.rem--;x.done++;tl.push(pick);
    th.forEach((y,j)=>{if(j!=pick&&y.wait>0)y.wait--});
    if(pick==bt&&x.done==after&&x.rem>0){if(mode=='user')pb=io;else x.wait=io}
  }
  return{tl,t:tl.length,idle:tl.filter(v=>v<0).length};
}
function dpEdges(s){const e=[];s.ph.forEach((p,i)=>{p.held.forEach(f=>e.push(`R${f+1}>P${i+1}`));if(p.st=='H'){const w=dpForks(s,i)[p.held.length?1:0];if(s.own[w]>=0&&s.own[w]!=i)e.push(`P${i+1}>R${w+1}`)}});return e.join(' ')}
const BS=4,CAP=8;
function vmRun(c,addrs,upto){
  const pt=Array.from({length:c.V},()=>({v:false,f:-1})),fr=Array(c.F).fill(-1),tlb=[],order=[],last={},steps=[];
  const ins=(p,f)=>{if(tlb.length>=c.T)tlb.shift();tlb.push({p,f})};
  addrs.slice(0,upto).forEach((a,i)=>{
    const p=Math.floor(a/c.P),o=a%c.P,r={a,p,o,tlb:'miss',pt:'',f:-1,pa:0,evict:null,err:false};
    if(!Number.isInteger(a)||a<0||p>=c.V){r.err=true;r.tlb='';steps.push(r);return}
    last[p]=i;const ti=tlb.findIndex(e=>e.p==p);
    if(ti>=0){r.tlb='hit';r.f=tlb[ti].f;if(c.pol=='lru')tlb.push(tlb.splice(ti,1)[0])}
    else if(pt[p].v){r.pt='hit';r.f=pt[p].f;ins(p,r.f)}
    else{
      r.pt='fault';let f=fr.indexOf(-1);
      if(f<0){const q=c.pol=='lru'?order.reduce((m,x)=>last[x]<last[m]?x:m,order[0]):order[0];f=pt[q].f;pt[q]={v:false,f:-1};order.splice(order.indexOf(q),1);for(let k=tlb.length-1;k>=0;k--)if(tlb[k].p==q)tlb.splice(k,1);r.evict=q}
      fr[f]=p;pt[p]={v:true,f};order.push(p);r.f=f;ins(p,f);
    }
    r.pa=r.f*c.P+o;steps.push(r);
  });
  return{steps,pt,fr,tlb};
}
function vmEat(steps,t){const v=steps.filter(s=>!s.err);return v.length?v.reduce((a,s)=>a+t.tlb+(s.tlb=='hit'?t.mem:s.pt=='hit'?2*t.mem:2*t.mem+t.svc),0)/v.length:0}
const fsNew=B=>({B,disk:Array(B).fill(null),nodes:{0:{id:0,name:'/',type:'dir',parent:null,kids:[],perm:'rwx'}},next:1,cwd:0,log:[]});
const fsPath=(s,id)=>{const p=[];for(let n=s.nodes[id];n&&n.parent!==null;n=s.nodes[n.parent])p.unshift(n.name);return '/'+p.join('/')};
const fsFree=s=>s.disk.map((x,i)=>x===null?i:-1).filter(i=>i>=0);
const seekCount=q=>1+q.slice(1).filter((b,i)=>Math.abs(b-q[i])!=1).length;
const fsSeq=n=>n.idx!==undefined?[n.idx,...n.blocks]:n.blocks;
function fsRun(s){let best=0,cur=0;s.disk.forEach(x=>{cur=x===null?cur+1:0;best=Math.max(best,cur)});return best}
function fsAlloc(s,id,n,m){
  const free=fsFree(s);
  if(m=='contiguous'){for(let i=0;i+n<=s.B;i++)if(s.disk.slice(i,i+n).every(x=>x===null)){const b=Array.from({length:n},(_,k)=>i+k);b.forEach(x=>s.disk[x]=id);return{ok:true,info:{blocks:b}}}
    return{ok:false,msg:`No run of ${n} free blocks (${free.length} free in total). This is external fragmentation.`}}
  if(m=='linked'){if(free.length<n)return{ok:false,msg:`Only ${free.length} free blocks, ${n} needed.`};const b=free.slice(0,n);b.forEach(x=>s.disk[x]=id);return{ok:true,info:{blocks:b}}}
  if(n>CAP)return{ok:false,msg:`One index block holds at most ${CAP} pointers, so indexed files are limited to ${CAP} blocks here.`};
  if(free.length<n+1)return{ok:false,msg:`Needs ${n+1} free blocks (data + index), only ${free.length} free.`};
  const idx=free[0],b=free.slice(1,n+1);s.disk[idx]=id;b.forEach(x=>s.disk[x]=id);return{ok:true,info:{idx,blocks:b}};
}
function fsMk(s,type,name,kb,m){
  const d=s.nodes[s.cwd];name=(name||'').trim();
  if(d.perm[1]!='w')return{ok:false,msg:`Permission denied: ${fsPath(s,s.cwd)} is not writable.`};
  if(!/^[\w.-]{1,20}$/.test(name))return{ok:false,msg:'Use 1 to 20 letters, digits, dots, dashes or underscores for the name.'};
  if(d.kids.some(k=>s.nodes[k].name==name))return{ok:false,msg:`"${name}" already exists in this folder.`};
  const n={id:s.next,name,type,parent:s.cwd,kids:[],perm:type=='dir'?'rwx':'rw-'};
  if(type=='file'){const b=Math.ceil(kb/BS);if(!(kb>=1)||b>16)return{ok:false,msg:'File size must be between 1 and 64 KB.'};const r=fsAlloc(s,n.id,b,m);if(!r.ok)return r;Object.assign(n,r.info,{m,kb})}
  s.nodes[s.next++]=n;d.kids.push(n.id);
  return{ok:true,id:n.id,msg:`Created ${type} ${fsPath(s,n.id)}${type=='file'?` (${kb} KB, ${m}, ${fsSeq(n).length} blocks)`:''}.`};
}
function fsDel(s,id){
  const n=s.nodes[id];if(!n||id==0)return{ok:false,msg:'Select a file or folder first (the root cannot be deleted).'};
  const p=s.nodes[n.parent];if(p.perm[1]!='w')return{ok:false,msg:'Permission denied: the parent folder is not writable.'};
  const all=[],walk=i=>{all.push(i);s.nodes[i].kids.forEach(walk)};walk(id);
  all.forEach(i=>{s.disk=s.disk.map(x=>x===i?null:x)});all.forEach(i=>delete s.nodes[i]);
  p.kids=p.kids.filter(k=>k!=id);if(!s.nodes[s.cwd])s.cwd=n.parent;
  return{ok:true,msg:`Deleted ${n.name}${all.length>1?` and ${all.length-1} item(s) inside it`:''}. Its blocks are free again.`};
}
function fsRen(s,id,name){
  const n=s.nodes[id];name=(name||'').trim();
  if(!n||id==0)return{ok:false,msg:'Select an item to rename.'};
  if(!/^[\w.-]{1,20}$/.test(name))return{ok:false,msg:'Type a valid new name in the name box first.'};
  const p=s.nodes[n.parent];if(p.perm[1]!='w')return{ok:false,msg:'Permission denied: the parent folder is not writable.'};
  if(p.kids.some(k=>k!=id&&s.nodes[k].name==name))return{ok:false,msg:`"${name}" already exists.`};
  const o=n.name;n.name=name;return{ok:true,msg:`Renamed ${o} to ${name}.`};
}
function fsCd(s,id){const n=s.nodes[id];if(!n||n.type!='dir')return{ok:false,msg:'That is not a folder.'};if(n.perm[2]!='x')return{ok:false,msg:`Permission denied: no execute (x) permission on ${fsPath(s,id)}.`};s.cwd=id;return{ok:true,msg:`Opened ${fsPath(s,id)}.`}}
function fsRead(s,id){
  const n=s.nodes[id];if(!n||n.type!='file')return{ok:false,msg:'Select a file first.'};
  if(n.perm[0]!='r')return{ok:false,msg:`Permission denied: ${n.name} is not readable.`};
  const q=fsSeq(n),k=seekCount(q);return{ok:true,reads:q.length,seeks:k,seq:q,msg:`Read ${n.name} (${n.m}): ${q.length} block reads, ${k} disk seek(s).`};
}
function fsGrow(s,id){
  const n=s.nodes[id];if(!n||n.type!='file')return{ok:false,msg:'Select a file first.'};
  if(n.perm[1]!='w')return{ok:false,msg:`Permission denied: ${n.name} is not writable.`};
  if(n.m=='contiguous'){const nx=n.blocks[n.blocks.length-1]+1;if(nx>=s.B||s.disk[nx]!==null)return{ok:false,msg:`${n.name} cannot grow in place: the next block is ${nx>=s.B?'past the end of the disk':'used by another file'}, so the whole file would have to move.`};s.disk[nx]=id;n.blocks.push(nx)}
  else{if(n.m=='indexed'&&n.blocks.length>=CAP)return{ok:false,msg:`The index block is full (${CAP} pointers).`};const f=fsFree(s)[0];if(f===undefined)return{ok:false,msg:'The disk is full.'};s.disk[f]=id;n.blocks.push(f)}
  n.kb+=BS;return{ok:true,msg:`${n.name} grew by one block (${n.m}).`};
}
function fsPerm(s,id,i){const n=s.nodes[id];n.perm=n.perm.slice(0,i)+(n.perm[i]=='-'?'rwx'[i]:'-')+n.perm.slice(i+1)}
function fsCompare(s,kb){const b=Math.ceil(kb/BS);return['contiguous','linked','indexed'].map(m=>{const c=JSON.parse(JSON.stringify(s)),r=fsAlloc(c,999,b,m);if(!r.ok)return{m,ok:false,msg:r.msg};const q=r.info.idx!==undefined?[r.info.idx,...r.info.blocks]:r.info.blocks;return{m,ok:true,used:q.length,seeks:seekCount(q)}})}
const fsFrag=()=>{const s=fsNew(16),ids=['a','b','c','d'].map(n=>fsMk(s,'file',n,16,'contiguous').id);fsDel(s,ids[1]);fsDel(s,ids[3]);return{s,ids}};
export { mkRnd, PCP, PCC, RWP, DPS, pcNew, pcBlocked, pcStep, rwNew, rwAdd, rwStep, dpNew, dpForks, dpStep, dpDead, RACE_OPS, RACE_TXT, raceNew, raceDone, raceBlocked, raceStep, raceWrong, semNew, semStep, semDone, kNew, kCreate, kRemove, kStep, kBlock, kKill, thrSim, dpEdges, vmRun, vmEat, fsNew, fsPath, fsFree, seekCount, fsSeq, fsRun, fsAlloc, fsMk, fsDel, fsRead, fsGrow, fsPerm, fsFrag, fsRen, fsCd, fsCompare };
