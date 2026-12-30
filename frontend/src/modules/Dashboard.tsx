export const PATH: [string, string, string][] = [
  ['thr', 'Processes & threads', 'Lifecycle, PCB and context switching'],
  ['cpu', 'CPU scheduling', 'Gantt charts for 11 algorithms'],
  ['sync', 'Synchronization', 'Race conditions, semaphores, deadlock'],
  ['pg', 'Page replacement', 'FIFO, LRU, Optimal, LFU, Clock'],
  ['ct', 'Contiguous allocation', 'First, best, worst and next fit'],
  ['vm', 'Virtual memory', 'Page table, TLB and page faults'],
  ['disk', 'Disk scheduling', 'Six head-movement algorithms'],
  ['fs', 'File system', 'Contiguous, linked and indexed'],
  ['bk', "Banker's algorithm", 'Safe sequences and requests'],
  ['rag', 'Resource graph', 'Deadlock cycle detection'],
  ['perf', 'Device performance', 'Measure your own device'],
];

const GUIDE: Record<string, string> = {
  cpu: 'Four processes are loaded ready. Pick an algorithm, then Play — or edit the table / load a preset.',
  thr: 'Three processes are ready. Step time forward, or create your own.',
  sync: 'Pick a problem — each one is set up ready. Step, then change the numbers.',
  pg: 'A reference string is loaded ready; edit it or the frame count and faults update live.',
  ct: 'Block and process sizes are loaded ready; compare the four fit strategies.',
  vm: 'Addresses are loaded and translated ready; edit the setup or Step through them.',
  disk: 'A request queue is loaded ready. Press Play, or edit the queue, head and disk size.',
  fs: 'Files are loaded ready. Select, read and grow them, or create your own.',
  bk: 'A safe example is loaded, and its resource graph is yours to redraw: place and drag nodes, connect edges with units, and the matrices follow.',
  rag: 'A deadlock example is loaded ready; redraw it freely — connect any node to any node with smart suggestions and a live consequence preview.',
  perf: 'Press Run benchmark; nothing is measured until you do.',
};
export const guideFor = (id: string) => GUIDE[id] || '';

const ART: Record<string, React.ReactNode> = {
  cpu: <><rect className="f2 a1" x="48" y="14" width="64" height="62" rx="9" strokeWidth="3" /><rect className="f1" x="66" y="32" width="28" height="26" rx="4" /><path className="a2" strokeWidth="2" d="M60 8v6M80 8v6M100 8v6M60 76v6M80 76v6M100 76v6M42 28h6M42 45h6M42 62h6M112 28h6M112 45h6M112 62h6" /></>,
  thr: <><path className="a2" strokeWidth="2" d="M40 45L90 22M40 45L90 68M90 22L130 45M90 68L130 45" /><circle className="f1" cx="40" cy="45" r="10" /><circle className="f3 a1" cx="90" cy="22" r="9" strokeWidth="3" /><circle className="f3 a1" cx="90" cy="68" r="9" strokeWidth="3" /><circle className="f4" cx="130" cy="45" r="10" /></>,
  pg: <>{Array.from({ length: 12 }, (_, i) => <rect key={i} className={[0, 2, 3, 5, 6, 9, 10].includes(i) ? 'f1' : 'f2 a2'} x={18 + (i % 4) * 34} y={10 + Math.floor(i / 4) * 26} width="28" height="20" rx="4" strokeWidth="2" />)}</>,
  ct: <><rect className="f2 a2" x="12" y="28" width="136" height="34" rx="7" strokeWidth="2" /><rect className="f1" x="17" y="33" width="32" height="24" rx="3" /><rect className="f4" x="53" y="33" width="20" height="24" rx="3" /><rect className="f5" x="77" y="33" width="36" height="24" rx="3" /><rect className="f3 a1" x="117" y="33" width="26" height="24" rx="3" strokeWidth="2" /><path className="a2" strokeWidth="2" d="M17 72h126" /></>,
  vm: <><rect className="f3 a1" x="22" y="24" width="34" height="44" rx="4" strokeWidth="2.5" /><rect className="f2 a1" x="12" y="16" width="34" height="44" rx="4" strokeWidth="2.5" /><rect className="f2 a2" x="70" y="20" width="30" height="50" rx="4" strokeWidth="2" /><path className="a2" strokeWidth="2" d="M70 33H100M70 46H100M70 58H100M85 20V70M54 45H68M102 45H116" />{Array.from({ length: 6 }, (_, i) => <rect key={i} className={i % 3 === 1 ? 'f2 a2' : 'f1'} x={118 + (i % 2) * 18} y={16 + Math.floor(i / 2) * 20} width="14" height="16" rx="3" strokeWidth="2" />)}</>,
  disk: <><circle className="f2 a2" cx="62" cy="45" r="34" strokeWidth="3" /><circle className="a1" cx="62" cy="45" r="22" strokeWidth="2" /><circle className="f1" cx="62" cy="45" r="6" /><path className="a1" strokeWidth="5" d="M128 16L84 40" /><circle className="f2 a2" cx="130" cy="14" r="6" strokeWidth="3" /></>,
  fs: <><path className="f3 a1" strokeWidth="2.5" d="M14 26h24l6 8h38v34H14z" /><path className="a2" strokeWidth="2" d="M82 51H102V30H118M102 51V70H118" /><rect className="f2 a2" x="118" y="18" width="22" height="26" rx="3" strokeWidth="2" /><rect className="f2 a2" x="118" y="58" width="22" height="26" rx="3" strokeWidth="2" /></>,
  bk: <><path className="a2" strokeWidth="3" d="M26 38L76 14l50 24M32 38v30M54 38v30M98 38v30M120 38v30M22 72h108" /><circle className="f1" cx="130" cy="62" r="15" /><path stroke="#fff" strokeWidth="3" d="M123 62l5 5 9-11" /></>,
  rag: <><circle className="f3 a1" cx="36" cy="26" r="13" strokeWidth="3" /><rect className="f2 a2" x="94" y="13" width="26" height="26" rx="4" strokeWidth="3" /><circle className="f3 a1" cx="36" cy="66" r="13" strokeWidth="3" /><rect className="f2 a2" x="94" y="53" width="26" height="26" rx="4" strokeWidth="3" /><path className="a2" strokeWidth="2" d="M50 26H92M107 40V51M92 66H50M36 40V52" /></>,
  perf: <><path className="a2" strokeWidth="7" opacity=".25" d="M26 66A54 54 0 0 1 134 66" /><path className="a1" strokeWidth="7" d="M26 66A54 54 0 0 1 100 20" /><path className="a2" strokeWidth="3" d="M80 66L106 36" /><circle className="f1" cx="80" cy="66" r="6" /><path className="a1" strokeWidth="4" d="M40 82h14M66 82h28M106 82h14" /></>,
  sync: <><path className="a2" strokeWidth="2" d="M8 45H40M120 45H152" />{[[108, 45, 1], [99.8, 64.8, 1], [80, 73, 1], [60.2, 64.8, 0], [52, 45, 0], [60.2, 25.2, 0], [80, 17, 0], [99.8, 25.2, 0]].map(([x, y, f], i) => <circle key={i} className={f ? 'f1' : 'f2 a2'} cx={x} cy={y} r="7" strokeWidth="2" />)}</>,
};
export const ModuleArt = ({ id }: { id: string }) => (
  <svg className="art" viewBox="0 0 160 90" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">{ART[id]}</svg>
);


function scene3DHtml(): string {
  const cb = (w: number, h: number, d: number, c: string, inner = '') =>
    `<div class='cb3' style='width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px;--c:${c}'>` +
    ([['f', w, h, `translateZ(${d / 2}px)`], ['k', w, h, `rotateY(180deg) translateZ(${d / 2}px)`],
      ['l', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`], ['r', d, h, `rotateY(90deg) translateZ(${w / 2}px)`],
      ['t', w, d, `rotateX(90deg) translateZ(${h / 2}px)`], ['u', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`]] as [string, number, number, string][])
      .map(([k, fw, fh, t]) => `<i class='fc ${k}' style='width:${fw}px;height:${fh}px;margin:${-fh / 2}px 0 0 ${-fw / 2}px;transform:${t}'>${k === 'f' ? inner : ''}</i>`).join('') + '</div>';
  const at = (x: number, y: number, z: number, inner: string, cls = '') =>
    `<div class='o3 ${cls}' style='transform:translate3d(${x}px,${y}px,${z}px)'>${inner}</div>`;
  const ram = (x: number) => at(x, -10, 11, cb(26, 130, 12, 'var(--metal)')) +
    [-40, 0, 40].map(y => at(x, y - 10, 18, cb(14, 16, 4, 'var(--silicon)'))).join('');
  const disc = Array.from({ length: 6 }, (_, k) =>
    `<div class='dk${k === 5 ? ' top' : ''}' style='transform:translateZ(${k * 2}px)'>${k === 5 ? '<i></i>' : ''}</div>`).join('');
  const page = (x: number, y: number, t: string, dl: number) =>
    at(x, y, 70, `<div class='bob' style='animation-delay:${dl}s'>${cb(66, 48, 3, '#F4F7F2', `<b style='font:700 15px var(--head);color:#0A1B33'>${t}</b>`)}</div>`);
  return `<div class='scene3d' aria-hidden='true'><div class='tiltw'><div class='world'>`
    + at(0, 0, 0, cb(400, 280, 10, 'var(--board)'), 'board')
    + at(0, 0, 18, cb(112, 112, 26, 'var(--chip-base)'))
    + at(0, 0, 40, cb(56, 56, 10, 'var(--silicon)', 'CPU'), 'die')
    + at(0, 0, 36, `<div class='orbit'><b class='pk'></b><b class='pk b'></b></div>`)
    + ram(-165) + ram(-130)
    + at(140, 40, 5, `<div class='cyl'>${disc}</div>`)
    + at(140, 40, 16, `<div class='arm' style='left:70px;top:-60px;width:80px;height:9px'>${cb(80, 9, 5, '#F4F7F2')}</div>`)
    + page(-60, -95, 'P0', 0) + page(50, -100, 'P1', -1.1) + page(120, -95, 'P2', -2.2)
    + `</div></div></div>`;
}

/* "Connect the modules" (original data-x / data-y actions). Source modules in
   OtherModules.tsx persist their current data to sessionStorage; the payload
   and original banner text are stored under 'schedulux-connect' for the target
   module. Targets owned by App.tsx / MemoryDisk.tsx (cpu, ct, disk) still need
   the parent to consume that payload — navigation and payload are exact. */
function stored<T>(key: string, fallback: T): T {
  try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function connect(kind: string, go: (id: string) => void) {
  const send = (target: string, msg: string, data: unknown) => {
    try { sessionStorage.setItem('schedulux-connect', JSON.stringify({ kind, target, msg, data })); } catch { /* ignore */ }
    go(target);
  };
  // Ready example loaded by Processes & threads (bursts 6/4/8, priorities 2/3/1).
  const procs = stored('schedulux-procs', [
    { name: 'P1', born: 0, b0: 6, pri: 2 }, { name: 'P2', born: 0, b0: 4, pri: 3 }, { name: 'P3', born: 0, b0: 8, pri: 1 },
  ]) as { name: string; born: number; b0: number; pri: number }[];
  if (kind === 'pc') { // procToCpu
    if (!procs.length) { send('thr', 'Create a process first.', {}); return; }
    send('cpu', `Loaded your ${procs.length} process(es) from the process simulator (arrival = creation tick, burst = CPU time needed, priority from the PCB). Pick any algorithm to compare.`,
      { procs: procs.map(p => ({ name: p.name, arrival: Math.min(999, p.born), burst: p.b0, priority: p.pri, queue: 1 })) });
  } else if (kind === 'cm') { // cpuToMem: size = burst x 50 KB
    if (!procs.length) { send('cpu', 'Add at least one CPU process first, then send it to memory allocation.', {}); return; }
    send('ct', `Loaded ${procs.length} memory requests from the CPU process list (size = burst × 50 KB, an assumed mapping). P1 becomes request 1, and so on.`,
      { procsText: procs.map(p => p.b0 * 50).join(' ') });
  } else if (kind === 'pd') { // pagesToDisk, ready reference string, FIFO, 3 frames
    const refs = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
    const frames: number[] = [], faults: number[] = [];
    refs.forEach(p => {
      if (!frames.includes(p)) { faults.push(p); if (frames.length >= 3) frames.shift(); frames.push(p); }
    });
    const size = 200, mx = Math.max(...refs, 1);
    send('disk', `Loaded ${faults.length} disk requests from the FIFO page faults (cylinder = page × ${size - 1} ÷ ${mx}). Choose a disk algorithm to compare the seek cost.`,
      { queue: faults.map(p => Math.round(p * (size - 1) / mx)).join(' ') });
  } else if (kind === 'vd') { // vm2dk
    const vm = stored('schedulux-vm', null) as { cfg: { V: number }; faults: number[] } | null;
    if (!vm) { send('vm', 'Add valid logical addresses first, then send their page faults to disk scheduling.', {}); return; }
    if (!vm.faults.length) { send('vm', 'Your addresses caused no page faults, so there is nothing to send to disk scheduling.', {}); return; }
    const size = 200;
    send('disk', `Loaded ${vm.faults.length} page-fault swap-in(s) as disk requests (cylinder = page × ${size - 1} ÷ ${Math.max(vm.cfg.V - 1, 1)}). Every fault costs a disk access, so seek order matters.`,
      { queue: vm.faults.map(p => Math.round(p * (size - 1) / Math.max(vm.cfg.V - 1, 1))).join(' ') });
  } else if (kind === 'fd') { // fsToDisk, selected file
    const fs = stored('schedulux-fs', null) as { B: number; selected: { name: string; m: string; perm: string; seq: number[] } | null } | null;
    if (!fs?.selected) { send('fs', 'Create and select one of your files first, then send its block reads to disk scheduling.', {}); return; }
    if (fs.selected.perm[0] !== 'r') { send('fs', `Permission denied: ${fs.selected.name} is not readable.`, {}); return; }
    const size = 200, q = fs.selected.seq;
    send('disk', `Loaded the ${q.length} block reads of ${fs.selected.name} (${fs.selected.m}) as disk requests (cylinder = block × ${size - 1} ÷ ${fs.B - 1}). Compare head movement for different file layouts.`,
      { queue: q.map(b => Math.round(b * (size - 1) / (fs.B - 1))).join(' ') });
  } else { // hv: applyHwVm
    const hw = stored('schedulux-hw', null) as { b: { l1: number; l2: number; lat?: number } | null } | null;
    if (!hw?.b?.l1 || !hw?.b?.l2) { send('perf', 'Run the device benchmark first, then apply its timings to the virtual memory simulator.', {}); return; }
    const tlb = Math.max(1, Math.round(hw.b.l1)), mem = Math.max(1, Math.round(hw.b.l2));
    const svc = hw.b.lat != null ? Math.round(hw.b.lat * 1e6) : null;
    send('vm', `Applied this device's measured timings: TLB/cache ${tlb} ns, memory ${mem} ns, page-fault service ${svc != null ? (svc >= 1e6 ? (svc / 1e6).toFixed(2) + ' ms' : svc + ' ns') : '8.00 ms'}. Add your addresses and page setup to see the effective access time.`,
      { timings: { tlb, mem, svc } });
  }
}

export default function Dashboard({ seen, go, status }: {
  seen: string[]; go: (id: string) => void; status: Record<string, string>;
}) {
  const done = PATH.filter(([id]) => seen.includes(id)).length;
  const next = PATH.find(([id]) => !seen.includes(id));
  const nextId = next ? next[0] : 'cpu';
  return (
    <div>
      <div className="hero">
        <div className="hero-in">
          <div>
            <h1 className="sx-title">
              <svg className="sx-mark" viewBox="0 0 64 64" aria-hidden="true"><use href="#sx-mark" /></svg>
              <svg className="sx-name" viewBox="0 0 340 51" aria-hidden="true"><use href="#sx-name" /></svg>
              <span className="sx-text">Schedulux</span>
            </h1>
            <p>Explore the Science Behind Operating Systems. Every module opens with a ready example you can run at once — then edit, add, remove or clear entries to make it your own.</p>
            <div className="cta">
              <button className="p" onClick={() => go(nextId)}>{next ? (seen.length ? 'Continue learning' : 'Start learning') : 'Review the modules'}</button>
              <button className="ghost" onClick={() => go('perf')}>Measure this device</button>
            </div>
            <div className="hs">
              <span><b>11</b>modules</span>
              <span><b>34</b>algorithms &amp; strategies</span>
              <span><b>{done} of {PATH.length}</b>modules explored by you</span>
            </div>
          </div>
          <div dangerouslySetInnerHTML={{ __html: scene3DHtml() }} />
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', margin: '4px 0 6px' }}>
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>All 11 modules — each opens ready to run, then make it your own</h2>
        <span className="mu">{done} of {PATH.length} explored</span>
      </div>
      <div className="tr" style={{ marginBottom: 12 }}>
        <div className="fl" style={{ width: `${done / PATH.length * 100}%`, background: 'var(--ac)' }} />
      </div>
      <div className="mg">
        {PATH.map(([id, t, d], i) => {
          const dn = seen.includes(id);
          return (
            <button key={id} className={`mcard${dn ? ' done' : ''}`} onClick={() => go(id)}>
              <span className="stepn">{dn ? '✓' : i + 1}</span>
              <div className="mart"><ModuleArt id={id} /></div>
              <b>{t}</b>
              <span className="md">{d}</span>
              <span className="ml">{status[id] || ''}</span>
              <i className="go">{dn ? 'Open again' : 'Start'} →</i>
            </button>
          );
        })}
      </div>
      <div className="card">
        <h2>Connect the modules</h2>
        <p className="guide">These carry the current data from one module into another. If you cleared a module, you will be taken there to add data first.</p>
        <div className="row">
          <button className="p" onClick={() => connect('pc', go)}>Processes → scheduler</button>
          <button className="p" onClick={() => connect('cm', go)}>Processes → memory requests</button>
          <button className="p" onClick={() => connect('pd', go)}>Page faults → disk requests</button>
          <button className="p" onClick={() => connect('vd', go)}>VM faults → disk</button>
          <button className="p" onClick={() => connect('fd', go)}>File layout → disk</button>
          <button className="p" onClick={() => connect('hv', go)}>Device timings → VM</button>
        </div>
      </div>
    </div>
  );
}
