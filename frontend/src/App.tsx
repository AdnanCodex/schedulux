import { useEffect, useMemo, useRef, useState } from 'react';
import Dashboard, { ModuleArt, guideFor } from './modules/Dashboard';
import CpuModule from './modules/CpuModule';
import { PageModule, AllocModule, DiskModule } from './modules/MemoryDisk';
import BankersModule from './modules/BankersModule';
import ResourceGraphModule, { parseRgText } from './modules/ResourceGraphModule';
import { SyncModule, ProcessesModule, VirtualMemoryModule, FileSystemModule, DeviceModule } from './modules/OtherModules';
import { defaultState, captureScenario, downloadText, type AppState } from './lib/state';
import { checkBackend, onBackendState, backendState, type BackendState } from './lib/api';
import { selfTests } from './lib/selftests';
import { HOW } from './lib/how';

const MODS = [
  { id: 'home', g: '', t: 'Dashboard', ic: 'home' },
  { id: 'cpu', g: 'Process management', t: 'CPU scheduling', ic: 'cpu' },
  { id: 'thr', g: 'Process management', t: 'Processes & threads', ic: 'thr' },
  { id: 'sync', g: 'Process management', t: 'Synchronization', ic: 'sync' },
  { id: 'pg', g: 'Memory', t: 'Page replacement', ic: 'pg' },
  { id: 'ct', g: 'Memory', t: 'Contiguous allocation', ic: 'ct' },
  { id: 'vm', g: 'Memory', t: 'Virtual memory', ic: 'vm' },
  { id: 'disk', g: 'Storage', t: 'Disk scheduling', ic: 'disk' },
  { id: 'fs', g: 'Storage', t: 'File system', ic: 'fs' },
  { id: 'bk', g: 'Deadlocks', t: "Banker's algorithm", ic: 'bk' },
  { id: 'rag', g: 'Deadlocks', t: 'Resource graph', ic: 'rag' },
  { id: 'perf', g: 'Device', t: 'Device performance', ic: 'dev' },
];
const IC: Record<string, React.ReactNode> = {
  home: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  cpu: <><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></>,
  thr: <><circle cx="6" cy="7" r="2" /><circle cx="18" cy="7" r="2" /><circle cx="12" cy="17" r="2" /><path d="M8 7h8M7 9l4 6M17 9l-4 6" /></>,
  sync: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  pg: <><rect x="4" y="4" width="7" height="7" rx="1" /><rect x="13" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" /></>,
  ct: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M9 6v12M15 6v12" /></>,
  vm: <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />,
  disk: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></>,
  fs: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  bk: <path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18" />,
  rag: <><circle cx="6" cy="12" r="2.5" /><rect x="15" y="9" width="6" height="6" rx="1" /><path d="M8.5 12h6.5" /></>,
  dev: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21h8M12 17v4" /></>,
};
const TITLES: Record<string, string> = {
  home: 'Schedulux: Interactive Operating Systems Lab and Simulator',
  cpu: 'CPU Scheduling Simulator: FCFS, SJF, Priority, Round Robin | Schedulux',
  thr: 'Process and Thread Simulator: States, PCB, Context Switch | Schedulux',
  sync: 'Process Synchronization Simulator: Race Condition, Semaphores, Mutex, Dining Philosophers | Schedulux',
  pg: 'Page Replacement Simulator: FIFO, LRU, Optimal, LFU, Clock | Schedulux',
  ct: 'Contiguous Memory Allocation Simulator: First, Best, Worst, Next Fit | Schedulux',
  vm: 'Virtual Memory Simulator: Page Table, TLB, Address Translation | Schedulux',
  disk: 'Disk Scheduling Simulator: FCFS, SSTF, SCAN, C-SCAN, LOOK, C-LOOK | Schedulux',
  fs: 'File System Simulator: Contiguous, Linked, Indexed Allocation | Schedulux',
  bk: "Banker's Algorithm Calculator: Safe Sequence and Deadlock Avoidance | Schedulux",
  rag: 'Resource Allocation Graph Deadlock Detector | Schedulux',
  perf: 'Device Performance Benchmark: CPU, Memory, Storage in Your Browser | Schedulux',
};

export default function App() {
  const [cur, setCur] = useState(() => {
    const h = location.hash.slice(1);
    return MODS.some(m => m.id === h) ? h : 'home';
  });
  const [seen, setSeen] = useState<string[]>([]);
  const [state, setState] = useState<AppState>(() => defaultState());
  const [theme, setTheme] = useState(document.documentElement.dataset.theme || 'dark');
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [backend, setBackend] = useState<BackendState>(backendState());
  const [menuOpen, setMenuOpen] = useState(false);
  const [note, setNote] = useState('');
  const tests = useMemo(() => selfTests(), []);
  const testsOk = tests.filter(t => t.ok).length;

  useEffect(() => {
    checkBackend();
    const off = onBackendState(setBackend);
    const id = setInterval(checkBackend, 15000);
    return () => { off(); clearInterval(id); };
  }, []);

  const go = (id: string) => {
    setNote('');
    // Cross-module hand-off payload (Connect the modules / send-to buttons).
    try {
      const raw = sessionStorage.getItem('schedulux-connect');
      if (raw) {
        const v = JSON.parse(raw);
        if (v.target === id) {
          sessionStorage.removeItem('schedulux-connect');
          setNote(v.msg || '');
          const d = v.data || {};
          if (id === 'cpu' && d.procs?.length) setState(s => ({ ...s, cpuProcs: d.procs }));
          if (id === 'ct' && d.procsText) sessionStorage.setItem('schedulux-alloc-procs', d.procsText);
          if (id === 'pg' && d.refs) sessionStorage.setItem('schedulux-page-init', JSON.stringify(d));
          if (id === 'disk' && d.queue) {
            localStorage.setItem('schedulux-disk-requests', JSON.stringify({ queue: d.queue, note: v.msg || '' }));
          }
          if (id === 'rag' && d.edges) {
            const p = parseRgText(d.edges);
            if (!p.err && p.nodes.length) {
              const pos: Record<string, { x: number; y: number }> = {};
              const ps = p.nodes.filter(n => n[0] === 'P'), rs = p.nodes.filter(n => n[0] === 'R');
              ps.forEach((n, i) => { pos[n] = { x: 0.22, y: (i + 1) / (ps.length + 1) }; });
              rs.forEach((n, i) => { pos[n] = { x: 0.78, y: (i + 1) / (rs.length + 1) }; });
              setState(s => ({
                ...s,
                rg: {
                  nodes: p.nodes, inst: p.inst, edges: p.edges, pos, names: {},
                  nextP: ps.length + 1, nextR: rs.length + 1, nextEdge: p.edges.length + 1,
                },
              }));
            }
          }
        }
      }
    } catch { /* ignore */ }
    setCur(id);
    setMenuOpen(false);
    if (id !== 'home') setSeen(prev => [id, ...prev.filter(x => x !== id)].slice(0, 8));
    document.title = TITLES[id] || TITLES.home;
    try { history.replaceState(null, '', id === 'home' ? location.pathname + location.search : '#' + id); } catch { /* ignore */ }
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    const onHash = () => {
      const h = location.hash.slice(1);
      if (MODS.some(m => m.id === h) && h !== cur) go(h);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyTheme = (t: string) => {
    document.documentElement.dataset.theme = t;
    setTheme(t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  };

  const status: Record<string, string> = {
    cpu: state.cpuProcs.length ? `Ready: ${state.cpuProcs.length} process(es) loaded` : 'Empty — add your processes',
    thr: 'Ready: 3 process(es) loaded',
    sync: 'Ready: 5 problem(s) set up',
    pg: 'Ready: 20 page reference(s)',
    ct: 'Ready: 5 block(s), 4 process(es)',
    vm: 'Ready: 12 address(es)',
    disk: 'Ready: 8 request(s)',
    fs: 'Ready: 4 file(s), 1 folder(s)',
    bk: state.banker.allocation.length ? `Ready: ${state.banker.allocation.length} process row(s) + graph` : 'Empty — enter your matrices',
    rag: state.rg.edges.length ? `Ready: ${state.rg.edges.length} connection(s) drawn` : 'Empty — draw your graph',
    perf: 'Not measured yet',
  };

  const mod = MODS.find(m => m.id === cur)!;
  const q = query.trim().toLowerCase();
  let lastGroup = '';

  return (
    <>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <linearGradient id="sx-mint" x1=".65" y1="0" x2=".35" y2="1">
            <stop style={{ stopColor: 'var(--logo-top)' }} />
            <stop offset="1" style={{ stopColor: 'var(--logo-base)' }} />
          </linearGradient>
        </defs>
        <symbol id="sx-mark" viewBox="0 0 64 64"><path fill="url(#sx-mint)" d="M23 3H44Q45.6 3 44.9 4.45L39.2 15.85Q38.625 17 37.4 17H23A4 4 0 0 0 23 25H41A18 18 0 0 1 41 61H20Q18.4 61 19.1 59.55L24.8 48.15Q25.375 47 26.6 47H41A4 4 0 0 0 41 39H23A18 18 0 0 1 23 3ZM52 3H62Q63.6 3 62.9 4.45L57.2 15.85Q56.625 17 55.4 17H45.4Q43.8 17 44.5 15.55L50.2 4.15Q50.775 3 52 3ZM12 61H2Q.4 61 1.1 59.55L6.8 48.15Q7.375 47 8.6 47H18.6Q20.2 47 19.5 48.45L13.8 59.85Q13.225 61 12 61Z" /></symbol>
        <symbol id="sx-name" viewBox="0 -2 340 51"><g fill="currentColor" fillRule="evenodd"><path transform="translate(0 0)" d="M0 34L10 32C11 38 15 41 21 41C27 41 30 39 30 35C30 31 26 30 18 28C7 26 2 22 2 14C2 5 10 -1 20 -1C30 -1 38 4 39 13L29 15C28 10 25 7 20 7C15 7 12 9 12 13C12 16 15 17 23 19C34 21 40 25 40 34C40 43 32 49 21 49C9 49 2 44 0 34Z" /><path transform="translate(44 0)" d="M35 24L26 26C25 22 22 20 18 20C13 20 9.5 24 9.5 30.5S13 41 18 41C22 41 25 39 26 35L35 37C33 44 27 49 18 49C7 49 0 41 0 30.5S7 12 18 12C27 12 33 17 35 24Z" /><path transform="translate(84 0)" d="M0 -2H9.5V17.5Q13 12 20.5 12C29 12 34 17.5 34 26.5V48H24.5V28C24.5 23 22 20.5 17.5 20.5C12.5 20.5 9.5 24 9.5 29V48H0Z" /><path transform="translate(123 0)" d="M36 33H9.3Q10.5 41.5 19 41.5Q25 41.5 27 37L35.5 39C33 45 27 49 18.5 49C7.5 49 0 41.5 0 30.5C0 20 7.5 12 18.5 12C30 12 37 20 36 33ZM9.5 26.8H27C26.5 22 23 19.5 18.5 19.5Q11.5 19.5 9.5 26.8Z" /><path transform="translate(163 0)" d="M37 -2V48H28V43Q24.5 49 16 49C7 49 0 41 0 30.5C0 20 7 12 16.5 12Q24 12 27.5 17.5V-2ZM9.5 30.5C9.5 37 13 40.5 18.5 40.5C24 40.5 28 36.5 28 30.5S24 20.5 18.5 20.5C13 20.5 9.5 24 9.5 30.5Z" /><path transform="translate(207 0)" d="M34 48H25V43Q21 49 13.5 49C5 49 0 43.5 0 34.5V13H9.5V33C9.5 38 12 40.5 16.5 40.5C21.5 40.5 24.5 37 24.5 32V13H34Z" /><path transform="translate(248 0)" d="M0 -2H9.5V48H0Z" /><path transform="translate(264.5 0)" d="M34 48H25V43Q21 49 13.5 49C5 49 0 43.5 0 34.5V13H9.5V33C9.5 38 12 40.5 16.5 40.5C21.5 40.5 24.5 37 24.5 32V13H34Z" /><path transform="translate(302 0)" d="M0 13H11L18 24L25 13H36L24 30L37 48H25.5L18 36L10.5 48H-1L12 30Z" /></g></symbol>
      </svg>
      <a className="skip" href="#main">Skip to content</a>
      <div className={`app${cur !== 'cpu' ? ' mem' : ''}${collapsed ? ' col' : ''}`} id="app">
        <nav aria-label="Modules">
          <div className="nvh">
            <div className="brand2">
              <svg className="sx-mark" viewBox="0 0 64 64" aria-hidden="true"><use href="#sx-mark" /></svg>
              <span>
                <b>
                  <svg className="sx-name" viewBox="0 0 340 51" aria-hidden="true"><use href="#sx-name" /></svg>
                  <span className="sx-text">Schedulux</span>
                </b>
                <small title={tests.map(t => (t.ok ? '✓ ' : '✗ ') + t.name).join('\n')}>
                  Self-tests {testsOk}/{tests.length} passed
                </small>
                <small className={backend === 'connected' ? 'hit' : 'mu'}>
                  {backend === 'connected' ? 'Backend: connected' : backend === 'checking' ? 'Backend: checking…' : 'Backend: offline (local mode)'}
                </small>
              </span>
            </div>
            <button id="ncol" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}>{collapsed ? '»' : '«'}</button>
          </div>
          <input id="nsr" type="search" placeholder="Search modules  ( / )" aria-label="Search modules"
            value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                const m = MODS.find(x => (x.t + ' ' + x.g).toLowerCase().includes(q));
                if (m && q) { go(m.id); setQuery(''); }
              }
            }} />
          <button id="moduleMenu" type="button" aria-controls="nlist" aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}>
            <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M2 5h16M2 10h16M2 15h16" /></svg>
            <span>Modules</span><strong>{mod.t}</strong>
            <svg className="chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 6l5 5 5-5" /></svg>
          </button>
          <div id="nlist" style={menuOpen ? undefined : undefined}>
            {MODS.filter(m => !q || (m.t + ' ' + m.g).toLowerCase().includes(q)).map(m => {
              const group = m.g !== lastGroup ? m.g : '';
              lastGroup = m.g;
              return (
                <span key={m.id} style={{ display: 'contents' }}>
                  {group && <div className="ng">{group}</div>}
                  <a className={`nv${m.id === cur ? ' on' : ''}`} href={'#' + m.id} title={m.t}
                    aria-current={m.id === cur ? 'page' : undefined}
                    onClick={e => { e.preventDefault(); go(m.id); }}>
                    <i>
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[m.ic]}</svg>
                    </i>
                    <span>{m.t}</span>
                  </a>
                </span>
              );
            })}
            {q && !MODS.some(m => (m.t + ' ' + m.g).toLowerCase().includes(q)) && (
              <p className="mu" style={{ padding: 8 }}>No modules match.</p>
            )}
          </div>
          <Scenarios state={state} setState={setState} />
          <div className="nvf">
            <button type="button" id="thm" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path className="moon" d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
                <g className="sun"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></g>
              </svg>
              <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
            </button>
          </div>
        </nav>

        {cur === 'cpu' ? (
          <CpuModule procs={state.cpuProcs} setProcs={p => setState({ ...state, cpuProcs: p })} go={go} note={note} />
        ) : (
          <main id="main" tabIndex={-1}>
            <div className="bar">
              <div className="crumbs">
                {cur === 'home' ? <b>Dashboard</b> : (
                  <span>
                    <a href="#home" onClick={e => { e.preventDefault(); go('home'); }}>Schedulux</a>
                    {' › '}{mod.g}{' › '}<b>{mod.t}</b>
                  </span>
                )}
              </div>
            </div>
            {note && <div id="note" className="card note">{note}</div>}
            {cur !== 'home' && (
              <div className="banner">
                <div className="bt">
                  <h1>{mod.t}</h1>
                  <p><b>Start here:</b> {guideFor(cur)}</p>
                  <details className="how"><summary>How to use this module</summary>
                    <ol>{(HOW[cur] || []).map((s, i) => <li key={i}>{s}</li>)}</ol>
                  </details>
                </div>
                <ModuleArt id={cur} />
              </div>
            )}
            {cur === 'home' && <Dashboard seen={seen} go={go} status={status} />}
            {cur === 'thr' && (
              <ProcessesModule onSendToCpu={ps => {
                if (!ps.length) return;
                setState({
                  ...state,
                  cpuProcs: ps.map(p => ({ name: p.name, arrival: Math.min(999, p.born), burst: p.b0, priority: p.pri, queue: 1 })),
                });
                go('cpu');
              }} />
            )}
            {cur === 'sync' && <SyncModule />}
            {cur === 'pg' && <PageModule />}
            {cur === 'ct' && <AllocModule cpuBursts={state.cpuProcs.map(p => p.burst)} />}
            {cur === 'vm' && <VirtualMemoryModule />}
            {cur === 'disk' && <DiskModule />}
            {cur === 'fs' && <FileSystemModule />}
            {cur === 'bk' && <BankersModule state={state.banker} setState={b => setState({ ...state, banker: b })} />}
            {cur === 'rag' && <ResourceGraphModule state={state.rg} setState={r => setState({ ...state, rg: r })} />}
            {cur === 'perf' && <DeviceModule />}
          </main>
        )}
      </div>
    </>
  );
}

function Scenarios({ state, setState }: { state: AppState; setState: (s: AppState) => void }) {
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [saved, setSaved] = useState<string[]>(() => {
    try { return Object.keys(JSON.parse(localStorage.getItem('schedulux-scenarios') || '{}')); }
    catch { return []; }
  });
  const [selected, setSelected] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const readStore = (): Record<string, { savedAt: string; data: unknown }> => {
    try { return JSON.parse(localStorage.getItem('schedulux-scenarios') || '{}'); }
    catch { return {}; }
  };
  const applyData = (data: any): boolean => {
    if (!data || data.app !== 'schedulux' || !data.cpu?.procs || !data.banker?.state || !data.rg?.state) return false;
    const clean = (v: unknown, max = 24) => String(v ?? '').replace(/[<>"']/g, '').slice(0, max);
    const banker = data.banker.state, rg = data.rg.state;
    if (banker.names) {
      banker.names.p = (banker.names.p || []).map((v: string) => v ? clean(v) : v);
      banker.names.r = (banker.names.r || []).map((v: string) => v ? clean(v) : v);
    }
    (banker.general || []).forEach((e: any) => { e.label = clean(e.label, 40); });
    Object.keys(rg.names || {}).forEach(k => { rg.names[k] = clean(rg.names[k]); if (!rg.names[k]) delete rg.names[k]; });
    (rg.edges || []).forEach((e: any) => { e.label = clean(e.label, 40); });
    setState({ cpuProcs: data.cpu.procs, banker, rg });
    return true;
  };

  return (
    <details className="scen">
      <summary style={{ cursor: 'pointer', fontWeight: 600, padding: '8px 2px' }}>Scenarios — save / load / export</summary>
      <input placeholder="Scenario name" aria-label="Scenario name" maxLength={60}
        value={name} onChange={e => setName(e.target.value)} />
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" onClick={() => {
          const n = name.trim();
          if (!n) { setMsg('Type a scenario name first.'); return; }
          const store = readStore();
          store[n] = { savedAt: new Date().toISOString(), data: captureScenario(state) };
          try {
            localStorage.setItem('schedulux-scenarios', JSON.stringify(store));
            setSaved(Object.keys(store));
            setMsg(`Saved “${n}” (CPU, Banker and resource graph).`);
          } catch { setMsg('Could not save: browser storage is unavailable.'); }
        }}>Save</button>
        <button type="button" onClick={() => {
          downloadText(JSON.stringify(captureScenario(state), null, 2),
            'schedulux-' + (name.trim() || 'scenario') + '.json', 'application/json');
          setMsg('Exported scenario JSON.');
        }}>Export JSON</button>
        <button type="button" onClick={() => fileRef.current?.click()}>Import JSON</button>
      </div>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden aria-label="Import scenario JSON file"
        onChange={async e => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const data = JSON.parse(await file.text());
            setMsg(applyData(data) ? 'Scenario imported.' : 'That file is not a Schedulux scenario.');
          } catch { setMsg('Could not read that JSON file.'); }
          e.target.value = '';
        }} />
      <select aria-label="Saved scenarios" style={{ marginTop: 6 }} value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">Saved scenarios…</option>
        {saved.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" onClick={() => {
          const entry = readStore()[selected];
          if (!entry) { setMsg('Choose a saved scenario first.'); return; }
          setMsg(applyData(entry.data) ? `Loaded “${selected}”.` : 'That saved scenario is damaged.');
        }}>Load</button>
        <button type="button" onClick={() => {
          const store = readStore();
          if (!store[selected]) { setMsg('Choose a saved scenario first.'); return; }
          delete store[selected];
          localStorage.setItem('schedulux-scenarios', JSON.stringify(store));
          setSaved(Object.keys(store));
          setSelected('');
          setMsg('Deleted saved scenario.');
        }}>Delete</button>
      </div>
      <p className="msg" role="status">{msg}</p>
    </details>
  );
}
