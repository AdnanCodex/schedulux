import { useEffect, useMemo, useRef, useState } from 'react';
import { CPU_NAMES, CPU_WHY, col, type CpuProcess, type CpuResult } from '../lib/algorithms';
import { cpuSimulate, cpuCompare } from '../lib/api';
import { downloadText } from '../lib/state';
import { Kpis, Empty, CompareBars, Msg } from '../components/ui';

const PRESETS: Record<string, { a: number; b: number; p: number; q: number }[]> = {
  convoy: [{ a: 0, b: 20, p: 3, q: 2 }, { a: 1, b: 2, p: 1, q: 1 }, { a: 2, b: 2, p: 2, q: 1 }, { a: 3, b: 3, p: 1, q: 0 }],
  textbook: [{ a: 0, b: 5, p: 2, q: 1 }, { a: 1, b: 3, p: 1, q: 0 }, { a: 2, b: 8, p: 4, q: 2 }, { a: 3, b: 6, p: 3, q: 1 }],
  gaps: [{ a: 0, b: 2, p: 1, q: 1 }, { a: 6, b: 3, p: 2, q: 0 }, { a: 7, b: 2, p: 1, q: 1 }, { a: 15, b: 4, p: 3, q: 2 }],
  starve: [{ a: 0, b: 4, p: 5, q: 2 }, { a: 1, b: 3, p: 1, q: 0 }, { a: 2, b: 3, p: 1, q: 0 }, { a: 4, b: 3, p: 1, q: 1 }, { a: 6, b: 3, p: 1, q: 1 }],
};
const LISTS: Record<string, string[]> = { np: ['fcfs', 'sjf', 'ljf', 'prio', 'hrrn'], p: ['srtf', 'lrtf', 'priop', 'rr', 'mlq', 'mlfq'] };
const PAIR: Record<string, string> = { sjf: 'srtf', srtf: 'sjf', ljf: 'lrtf', lrtf: 'ljf', prio: 'priop', priop: 'prio' };
const OPT: Record<string, string> = {
  ljf: 'LJF (Longest Job First)', lrtf: 'LRTF (Longest Remaining Time)', hrrn: 'HRRN (Highest Response Ratio Next)',
  fcfs: 'FCFS (First Come First Served)', sjf: 'SJF (Shortest Job First)', prio: 'Priority',
  srtf: 'SRTF (Shortest Remaining Time)', priop: 'Priority', rr: 'Round Robin',
  mlq: 'MLQ (Multilevel Queue)', mlfq: 'MLFQ (Multilevel Feedback Queue)',
};

export default function CpuModule({ procs, setProcs, go, note }: { procs: CpuProcess[]; setProcs: (p: CpuProcess[]) => void; go: (id: string) => void; note?: string }) {
  const [mode, setMode] = useState('np');
  const [algo, setAlgo] = useState('fcfs');
  const [quantum, setQuantum] = useState(2);
  const [mlqQ, setMlqQ] = useState<[number, number]>([2, 4]);
  const [mlfqQ, setMlfqQ] = useState<[number, number, number]>([2, 4, 8]);
  const [boost, setBoost] = useState(20);
  const [result, setResult] = useState<CpuResult | null>(null);
  const [compare, setCompare] = useState<{ algorithm: string; averages: CpuResult['averages']; context_switches: number }[]>([]);
  const [crit, setCrit] = useState<'waiting' | 'turnaround' | 'response'>('waiting');
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(350);
  const [msg, setMsg] = useState('');
  const ganttRef = useRef<HTMLDivElement>(null);

  const opts = useMemo(() => ({ quantum, mlqQuanta: mlqQ, mlfqQuanta: mlfqQ, mlfqBoost: boost }), [quantum, mlqQ, mlfqQ, boost]);

  useEffect(() => {
    let live = true;
    if (!procs.length) { setResult(null); setCompare([]); return; }
    Promise.all([cpuSimulate(algo, procs, opts), cpuCompare(procs, opts)]).then(([r, c]) => {
      if (!live) return;
      setResult(r.data); setCompare(c.data); setCur(r.data.timeline.length); setPlaying(false);
    });
    return () => { live = false; };
  }, [algo, procs, opts]);

  useEffect(() => {
    if (!playing || !result) return;
    const id = setInterval(() => {
      setCur(c => {
        if (c >= result.timeline.length) { setPlaying(false); return c; }
        return c + 1;
      });
    }, speed);
    return () => clearInterval(id);
  }, [playing, speed, result]);

  const tl = result?.timeline || [], tr = result?.trace || [], res = result?.processes || [];
  const entry = tr[cur];
  const segments = useMemo(() => {
    const segs: { p: number; start: number; end: number }[] = [];
    for (let t = 0; t < cur && t < tl.length; t++) {
      const last = segs[segs.length - 1];
      if (last && last.p === tl[t]) last.end++;
      else segs.push({ p: tl[t], start: t, end: t + 1 });
    }
    return segs;
  }, [tl, cur]);
  const T = Math.max(tl.length, 1);
  const ticks = useMemo(() => {
    const step = Math.max(1, Math.ceil(T / 24)), out = [0];
    for (let t = step; t < T; t += step) out.push(t);
    if (out[out.length - 1] !== T) out.push(T);
    return out;
  }, [T]);

  const critKey = crit === 'waiting' ? 'waiting' : crit === 'turnaround' ? 'turnaround' : 'response';
  const ranked = [...compare].sort((x, y) => x.averages[critKey] - y.averages[critKey] || x.averages.response - y.averages.response || x.context_switches - y.context_switches);
  const top = ranked[0];
  const tied = top ? ranked.filter(r => Math.abs(r.averages[critKey] - top.averages[critKey]) < 1e-9).map(r => CPU_NAMES[r.algorithm]).join(' / ') : '';
  const mx = Math.max(...compare.map(r => r.averages[critKey]), 1e-9);

  const updateProc = (i: number, k: 'arrival' | 'burst' | 'priority' | 'queue', v: number) => {
    const min = k === 'burst' ? 1 : 0;
    if (!Number.isInteger(v) || v < min || v > 999) {
      setMsg(`${k} for ${procs[i].name} must be a whole number from ${min} to 999. The previous value is still in use.`);
      return;
    }
    setMsg('');
    setProcs(procs.map((p, j) => j === i ? { ...p, [k]: v } : p));
  };

  const exportCsv = () => {
    if (!result) return;
    const rows = [['Process', 'Completion', 'Turnaround', 'Waiting', 'Response'],
      ...res.map(r => [r.name, r.completion, r.turnaround, r.waiting, r.response]),
      ['Average', '', result.averages.turnaround.toFixed(2), result.averages.waiting.toFixed(2), result.averages.response.toFixed(2)]];
    downloadText(rows.map(r => r.join(',')).join('\n'), 'schedulux-cpu-metrics.csv', 'text/csv');
  };
  const exportPng = () => {
    const W = 1100, H = 180, canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const cs = getComputedStyle(document.documentElement);
    ctx.fillStyle = cs.getPropertyValue('--card').trim() || '#0E2340';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = cs.getPropertyValue('--tx').trim() || '#fff';
    ctx.font = '600 20px system-ui';
    ctx.fillText('Schedulux — ' + CPU_NAMES[algo] + ' Gantt chart', 24, 36);
    const x0 = 24, w = W - 48, y = 64, h = 56;
    const full: { p: number; start: number; end: number }[] = [];
    tl.forEach((p, t) => {
      const last = full[full.length - 1];
      if (last && last.p === p) last.end++; else full.push({ p, start: t, end: t + 1 });
    });
    full.forEach(s => {
      ctx.fillStyle = s.p < 0 ? '#5a6b7d' : `hsl(${(s.p * 57 + 230) % 360} 64% 47%)`;
      ctx.fillRect(x0 + s.start / T * w, y, (s.end - s.start) / T * w - 1, h);
      ctx.fillStyle = '#fff'; ctx.font = '600 15px system-ui';
      const label = s.p < 0 ? 'Idle' : procs[s.p]?.name || '';
      if ((s.end - s.start) / T * w > label.length * 9 + 8) ctx.fillText(label, x0 + s.start / T * w + 6, y + 34);
      ctx.fillStyle = cs.getPropertyValue('--mu').trim() || '#aaa'; ctx.font = '13px system-ui';
      ctx.fillText(String(s.start), x0 + s.start / T * w, y + h + 22);
    });
    ctx.fillText(String(T), x0 + w - 10, y + h + 22);
    canvas.toBlob(b => {
      if (!b) return;
      const u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = 'schedulux-gantt.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    });
  };

  const tag = CPU_NAMES[algo] + (algo === 'rr' ? ' · q=' + quantum
    : algo === 'mlq' ? ` · Q0 q=${mlqQ[0]}, Q1 q=${mlqQ[1]}, Q2 FCFS`
    : algo === 'mlfq' ? ` · quanta ${mlfqQ.join('/')}` + (boost ? ' · boost ' + boost : ' · boost off') : '');

  return (
    <>
      <aside id="side">
        <div className="cpu-settings">
          <div className="brand">CPU scheduling<small>Controls</small></div>
          <label className="lbl" htmlFor="mode">Scheduling type</label>
          <select id="mode" value={mode} onChange={e => {
            const m = e.target.value; setMode(m);
            const l = LISTS[m];
            if (!l.includes(algo)) setAlgo(PAIR[algo] && l.includes(PAIR[algo]) ? PAIR[algo] : l[0]);
          }}>
            <option value="np">Non-preemptive</option>
            <option value="p">Preemptive</option>
          </select>
          <label className="lbl" htmlFor="algo">Algorithm</label>
          <select id="algo" value={algo} onChange={e => setAlgo(e.target.value)}>
            {LISTS[mode].map(k => <option key={k} value={k}>{OPT[k]}</option>)}
          </select>
          {algo === 'rr' && (
            <div><label className="lbl" htmlFor="q">Time quantum</label>
              <input type="number" id="q" min={1} max={100} value={quantum} onChange={e => setQuantum(Math.max(1, +e.target.value || 1))} /></div>
          )}
          {algo === 'mlq' && (
            <div><span className="lbl">MLQ queues (strict priority)</span>
              <p className="mu" style={{ margin: '0 0 6px', fontSize: '.8rem' }}>Q0 System (Round Robin) runs before Q1 Interactive (Round Robin), which runs before Q2 Batch (FCFS). A higher queue preempts a lower one. Set each process's queue in the table below.</p>
              <label className="lbl" htmlFor="mlq0">Q0 quantum</label>
              <input type="number" id="mlq0" min={1} max={100} value={mlqQ[0]} onChange={e => setMlqQ([Math.max(1, +e.target.value || 1), mlqQ[1]])} />
              <label className="lbl" htmlFor="mlq1">Q1 quantum</label>
              <input type="number" id="mlq1" min={1} max={100} value={mlqQ[1]} onChange={e => setMlqQ([mlqQ[0], Math.max(1, +e.target.value || 1)])} />
            </div>
          )}
          {algo === 'mlfq' && (
            <div><span className="lbl">MLFQ levels</span>
              <p className="mu" style={{ margin: '0 0 6px', fontSize: '.8rem' }}>Every process starts in Q0. Using a full quantum demotes it one level; a higher level preempts a lower one. The priority boost moves everyone back to Q0.</p>
              {(['Q0 quantum', 'Q1 quantum', 'Q2 quantum'] as const).map((label, i) => (
                <span key={label}>
                  <label className="lbl" htmlFor={'mlfq' + i}>{label}</label>
                  <input type="number" id={'mlfq' + i} min={1} max={100} value={mlfqQ[i]}
                    onChange={e => { const q = [...mlfqQ] as [number, number, number]; q[i] = Math.max(1, +e.target.value || 1); setMlfqQ(q); }} />
                </span>
              ))}
              <label className="lbl" htmlFor="mlfqBoost">Priority boost every (0 = off)</label>
              <input type="number" id="mlfqBoost" min={0} max={1000} value={boost} onChange={e => setBoost(Math.max(0, +e.target.value || 0))} />
            </div>
          )}
          <label className="lbl" htmlFor="pre">Preset</label>
          <select id="pre" value="" onChange={e => {
            const v = PRESETS[e.target.value];
            if (v) { setProcs(v.map((x, i) => ({ name: 'P' + (i + 1), arrival: x.a, burst: x.b, priority: x.p, queue: x.q }))); setMsg(''); }
          }}>
            <option value="">Load preset…</option>
            <option value="textbook">Textbook mix</option>
            <option value="convoy">Convoy effect</option>
            <option value="gaps">Idle gaps</option>
            <option value="starve">Starvation risk</option>
          </select>
        </div>
        <div className="cpu-processes">
          <span className="lbl">Processes</span>
          <div className="pr h"><span>ID</span><span>Arrival</span><span>Burst</span><span>Prio</span><span>Queue</span><span /></div>
          <div>
            {procs.length ? procs.map((x, i) => (
              <div className="pr" key={x.name + i}>
                <span title={x.name}><span className="dot" style={{ background: col(i) }} />{x.name}</span>
                {(['arrival', 'burst', 'priority'] as const).map(k => (
                  <input key={k} type="number" min={k === 'burst' ? 1 : 0} max={999} value={x[k]}
                    aria-label={`${x.name} ${k}`} onChange={e => updateProc(i, k, +e.target.value)} />
                ))}
                <select value={x.queue} aria-label={`${x.name} MLQ queue`} title="MLQ queue: Q0 System, Q1 Interactive, Q2 Batch"
                  onChange={e => updateProc(i, 'queue', +e.target.value)}>
                  {[0, 1, 2].map(q => <option key={q} value={q}>Q{q}</option>)}
                </select>
                <button aria-label={`Remove ${x.name}`} onClick={() => {
                  setProcs(procs.filter((_, j) => j !== i));
                  setMsg(`Removed ${x.name}. ${procs.length - 1} process(es) left.`);
                }}>✕</button>
              </div>
            )) : <p className="mu" style={{ margin: '4px 0' }}>No processes yet. Press <b>+ Add</b> or load a preset above.</p>}
          </div>
          <div className="btns">
            <button onClick={() => {
              if (procs.length >= 10) { setMsg('This simulator holds at most 10 processes. Remove one before adding another.'); return; }
              let k = procs.length + 1;
              while (procs.some(x => x.name.toLowerCase() === 'p' + k)) k++;
              setProcs([...procs, { name: 'P' + k, arrival: 0, burst: 4, priority: 1, queue: 1 }]);
              setMsg('');
            }}>+ Add</button>
            <button title="Randomize arrival, burst and priority for existing processes" onClick={() => {
              setProcs(procs.map(p => ({
                ...p, arrival: Math.floor(Math.random() * 8), burst: 1 + Math.floor(Math.random() * 9),
                priority: 1 + Math.floor(Math.random() * 5), queue: Math.floor(Math.random() * 3),
              })));
              setMsg('');
            }}>Randomize</button>
          </div>
          <Msg text={msg} bad={!!msg && !msg.startsWith('Removed')} />
        </div>
      </aside>
      <main id="main" tabIndex={-1}>
        <div className="bar"><div className="crumbs">
          <a href="#home" onClick={e => { e.preventDefault(); go('home'); }}>Schedulux</a>
          {' › Process management › '}<b>CPU scheduling</b>
        </div></div>
        {note && <div id="note" className="card note">{note}</div>}
        <div className="banner">
          <div className="bt">
            <h1>CPU scheduling</h1>
            <p><b>Start here:</b> Four processes are loaded ready. Pick an algorithm, then Play — or edit the table / load a preset.</p>
            <details className="how"><summary>How to use this module</summary>
              <ol>
                <li>Four processes are loaded. Edit arrival, burst and priority in the table, + Add, remove, Randomize, or load a preset.</li>
                <li>Pick a scheduling type and algorithm. Round Robin uses the time quantum.</li>
                <li>Press Play or drag the slider and watch the ready queue, CPU and finished lanes.</li>
              </ol>
            </details>
          </div>
          <svg className="art" viewBox="0 0 160 90" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <rect className="f2 a1" x="48" y="14" width="64" height="62" rx="9" strokeWidth="3" />
            <rect className="f1" x="66" y="32" width="28" height="26" rx="4" />
            <path className="a2" strokeWidth="2" d="M60 8v6M80 8v6M100 8v6M60 76v6M80 76v6M100 76v6M42 28h6M42 45h6M42 62h6M112 28h6M112 45h6M112 62h6" />
          </svg>
        </div>
        <div className="top"><h2>Scheduling overview</h2><span className="tag">{tag}</span></div>
        {result ? (
          <Kpis id="kpis" items={[
            ['Avg waiting', result.averages.waiting.toFixed(2)],
            ['Avg turnaround', result.averages.turnaround.toFixed(2)],
            ['Avg response', result.averages.response.toFixed(2)],
            ['CPU utilization', result.cpu_utilization.toFixed(0) + '%'],
            ['Throughput', result.throughput.toFixed(2)],
            ['Context switches', result.context_switches],
            ['Processes', procs.length],
          ]} />
        ) : <Empty title="No processes yet" text="Press + Add in the panel, or load a preset, and the schedule will appear." />}

        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Gantt chart</h2>
            <span className="row">
              <button type="button" onClick={exportPng}>Export PNG</button>
              <button type="button" onClick={exportCsv}>Export CSV</button>
            </span>
          </div>
          <div className="rail" role="region" aria-label="CPU timeline" tabIndex={0}>
            <div ref={ganttRef}>
              <div id="gantt">
                {segments.map(s => {
                  const label = s.p < 0 ? 'Idle' : procs[s.p]?.name || '';
                  return (
                    <div key={s.start} className={`seg${s.p < 0 ? ' idle' : ''} named`}
                      title={`${label} · ${s.start}–${s.end}`}
                      style={{ left: `${s.start / T * 100}%`, width: `${(s.end - s.start) / T * 100}%`, ...(s.p >= 0 ? { background: col(s.p) } : {}) }}>
                      {(s.end - s.start) / T > 0.04 ? label : ''}
                    </div>
                  );
                })}
              </div>
              <div id="ticks" aria-hidden="true">
                {ticks.map(t => <span key={t} style={{ left: `${t / T * 100}%` }}>{t}</span>)}
              </div>
            </div>
          </div>
          <div className="playback">
            <div className="row play-actions">
              <button className="p" disabled={!tl.length} onClick={() => {
                if (playing) { setPlaying(false); return; }
                if (cur >= tl.length) setCur(0);
                setPlaying(true);
              }}>{playing ? 'Ⅱ Pause' : '▸ Play'}</button>
              <button aria-label="Step back" disabled={!tl.length} onClick={() => { setPlaying(false); setCur(Math.max(0, cur - 1)); }}>◂ Step</button>
              <button aria-label="Step forward" disabled={!tl.length} onClick={() => { setPlaying(false); setCur(Math.min(tl.length, cur + 1)); }}>Step ▸</button>
              <button disabled={!tl.length} onClick={() => { setPlaying(false); setCur(0); }}>Reset</button>
            </div>
            <div className="row time-controls">
              <select aria-label="Speed" value={speed} onChange={e => setSpeed(+e.target.value)}>
                <option value={700}>Slow</option><option value={350}>Normal</option><option value={120}>Fast</option>
              </select>
              <input type="range" aria-label="Simulation time" min={0} max={tl.length} value={cur}
                onChange={e => { setPlaying(false); setCur(+e.target.value); }} />
              <span className="mu">t = {cur}</span>
            </div>
          </div>
        </div>

        <div className="card livecard">
          <div className="livehead">
            <h2>Live state</h2>
            <p className="why">{entry ? `t=${cur}: ${entry.why}` : cur > 0 ? 'All processes have finished.' : 'Press play or drag the slider to start.'}</p>
          </div>
          <div className="liveflow" aria-label="Ready queue, CPU and finished processes">
            <div className="lane"><div className="t">Ready queue</div>
              <div className="c">{entry && entry.queue.length
                ? entry.queue.map(i => <span key={i} className="chip" style={{ background: col(i) }}>{procs[i]?.name}</span>)
                : <span className="mu">empty</span>}</div></div>
            <span className="flowarrow" aria-hidden="true">→</span>
            <div className="lane cpu"><div className="t">CPU</div>
              <div className="c">{entry
                ? entry.run >= 0
                  ? <span className="chip" style={{ background: col(entry.run) }}>{procs[entry.run]?.name}</span>
                  : <span className="mu">idle</span>
                : <span className="mu">finished</span>}</div></div>
            <span className="flowarrow" aria-hidden="true">→</span>
            <div className="lane"><div className="t">Finished</div>
              <div className="c">{res.some(r => r.completion <= cur)
                ? res.map((r, i) => r.completion <= cur
                  ? <span key={i} className="chip" style={{ background: col(i) }}>{procs[i]?.name}</span> : null)
                : <span className="mu">none yet</span>}</div></div>
          </div>
          <div>
            {procs.map((x, i) => {
              const rem = entry ? entry.remaining[i] : 0;
              return (
                <div className="bar" key={x.name}>
                  <span>{x.name}</span>
                  <div className="tr"><div className="fl" style={{ width: `${(x.burst - rem) / x.burst * 100}%`, background: col(i) }} /></div>
                  <span>{x.burst - rem}/{x.burst}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="g2">
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Algorithm comparison</h2>
              <select aria-label="Optimize for" value={crit} onChange={e => setCrit(e.target.value as typeof crit)}>
                <option value="waiting">Waiting time</option>
                <option value="turnaround">Turnaround time</option>
                <option value="response">Response time</option>
              </select>
            </div>
            {top ? (
              <>
                <p className="rec">Best for {crit} time: <b>{tied}</b> ({top.averages[critKey].toFixed(2)}). <span className="mu">{CPU_WHY[top.algorithm]}</span></p>
                <CompareBars rows={compare.map(r => ({
                  label: CPU_NAMES[r.algorithm], value: r.averages[critKey], max: mx,
                  best: Math.abs(r.averages[critKey] - top.averages[critKey]) < 1e-9, current: r.algorithm === algo,
                }))} />
              </>
            ) : <Empty title="No comparison yet" text="Add at least one process and every algorithm will be compared on your own data." />}
          </div>
          <div className="card metrics">
            <h2>Per-process metrics</h2>
            <div className="rail" tabIndex={0} role="region" aria-label="Per-process metrics">
              <table>
                <thead><tr><th>Process</th><th>Completion</th><th>Turnaround</th><th>Waiting</th><th>Response</th></tr></thead>
                <tbody>
                  {res.length ? res.map((r, i) => (
                    <tr key={r.name}><td><span className="dot" style={{ background: col(i) }} />{r.name}</td>
                      <td>{r.completion}</td><td>{r.turnaround}</td><td>{r.waiting}</td><td>{r.response}</td></tr>
                  )) : <tr><td colSpan={5} className="mu">No processes yet.</td></tr>}
                </tbody>
                {result && (
                  <tfoot><tr><td>Average</td><td /><td>{result.averages.turnaround.toFixed(2)}</td>
                    <td>{result.averages.waiting.toFixed(2)}</td><td>{result.averages.response.toFixed(2)}</td></tr></tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
