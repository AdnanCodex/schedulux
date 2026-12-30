import { useEffect, useMemo, useRef, useState } from 'react';
import { PG_NAMES, CT_NAMES, DISK_NAMES, col, nums, pageSim, type PageStep } from '../lib/algorithms';
import { pageReplacement, allocation, diskSimulate } from '../lib/api';
import { Kpis, Empty, CompareBars, Msg } from '../components/ui';

/* Cross-module transfer (original pagesToDisk in app.js): the page module
   writes the mapped disk queue + note here, navigates to #disk, and the disk
   module reads it on mount. The disk setup is kept so the page module can
   map faults onto the current disk size, as the original read #dsz. */
const DISK_REQUESTS_KEY = 'schedulux-disk-requests';
const DISK_NOTE_KEY = 'schedulux-disk-note';
const DISK_SETUP_KEY = 'schedulux-disk-setup';

type MsgState = { text: string; bad: boolean };
const NO_MSG: MsgState = { text: '', bad: true };

/* Original intField() wording (helpers.js), without silent clamping. */
function intFieldErr(raw: string, label: string, min: number, max: number): string {
  const v = raw.trim();
  if (v === '') return `Enter ${label} first (a whole number from ${min} to ${max}).`;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return `${label} must be a whole number from ${min} to ${max}. You typed "${v}".`;
  return '';
}

function goDisk() {
  if (location.hash === '#disk') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = 'disk';
}

function ListEditor({ label, ariaLabel, value, setValue, oneLabel, onePlaceholder, placeholder, addLabel,
  removeLabel, removeNoun, clearLabel, oneType, oneMin, oneMaxLength, onClear, validate, setMsg }: {
  label: string; ariaLabel: string; value: string; setValue: (v: string) => void; oneLabel: string;
  onePlaceholder: string; placeholder: string; addLabel: string; removeLabel: string; removeNoun: string;
  clearLabel?: string; oneType?: string; oneMin?: number; oneMaxLength?: number;
  onClear?: () => void; validate: (v: string) => string; setMsg: (m: string, bad?: boolean) => void;
}) {
  const [one, setOne] = useState('');
  const [invalid, setInvalid] = useState(false);
  const oneRef = useRef<HTMLInputElement>(null);
  const add = () => {
    const raw = one.trim();
    if (!raw) { setMsg('Type the value to add first.'); oneRef.current?.focus(); return; }
    const err = validate(raw);
    if (err) { setMsg(err); setInvalid(true); return; }
    setInvalid(false);
    setValue(value.trim() ? value.trim() + ' ' + raw : raw);
    setOne(''); setMsg('');
  };
  return (
    <div className="enroll">
      <div className="fld wide"><label>{label}</label>
        <input value={value} placeholder={placeholder} aria-label={ariaLabel} onChange={e => setValue(e.target.value)} /></div>
      <div className="fld"><label>{oneLabel}</label>
        <input ref={oneRef} value={one} placeholder={onePlaceholder} type={oneType} min={oneMin}
          maxLength={oneMaxLength} aria-invalid={invalid || undefined}
          onChange={e => { setOne(e.target.value); setInvalid(false); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></div>
      <button className="p" onClick={add}>{addLabel}</button>
      <button onClick={() => {
        const parts = nums(value);
        if (!parts.length) { setMsg(`Nothing to remove: the ${removeNoun} is already empty.`); return; }
        parts.pop(); setValue(parts.join(' ')); setMsg('');
      }}>{removeLabel}</button>
      {onClear && <button onClick={() => { setOne(''); setInvalid(false); onClear(); }}>{clearLabel || 'Clear'}</button>}
    </div>
  );
}

export function PageModule() {
  const [alg, setAlg] = useState('fifo');
  const [frames, setFrames] = useState('3');
  const [refs, setRefs] = useState(() => { try { const v = sessionStorage.getItem('schedulux-page-init'); if (v) { sessionStorage.removeItem('schedulux-page-init'); const d = JSON.parse(v); if (d.refs) return d.refs; } } catch { /* ignore */ } return '7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1'; });
  const [msg, setMsgState] = useState<MsgState>(NO_MSG);
  const setMsg = (text: string, bad = true) => setMsgState({ text, bad });
  const [data, setData] = useState<{ steps: PageStep[]; faults: number; comparison: Record<string, number> } | null>(null);

  const list = useMemo(() => nums(refs), [refs]);
  const F = Number(frames);
  const framesErr = intFieldErr(frames, 'the number of frames', 1, 8);
  const badRefs = list.filter(x => !/^[\w-]{1,12}$/.test(x));
  /* Original renderPages() empty states, in its check order. */
  const empty: { title: string; text: string; msg: string } | null =
    !list.length ? { title: 'No page references yet', text: 'Type your reference string (page numbers separated by spaces) or add pages one by one, and set the number of frames.', msg: '' }
    : list.length > 200 ? { title: 'Too many references', text: 'Shorten your reference string to at most 200 pages.', msg: `That is ${list.length} references; this simulator accepts at most 200. Shorten the string.` }
    : badRefs.length ? { title: 'Check your reference string', text: 'Fix the highlighted entries and the frame table will appear.', msg: `Page labels may use letters, digits, dashes and underscores. Check: ${badRefs.slice(0, 4).join(', ')}` }
    : framesErr ? { title: 'Frames needed', text: 'Enter how many page frames memory has (1 to 8).', msg: framesErr }
    : null;
  const valid = !empty;
  const show = valid && data;

  useEffect(() => {
    if (!valid) { setData(null); return; }
    let live = true;
    pageReplacement(alg, list, F).then(r => { if (live) setData(r.data); });
    return () => { live = false; };
  }, [alg, refs, frames]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = list.length, faults = data?.faults ?? 0;
  const all = data ? Object.keys(PG_NAMES).map(a => ({ a, f: data.comparison[a] ?? 0 })) : [];
  const mn = all.length ? Math.min(...all.map(r => r.f)) : 0;
  const mx = Math.max(...all.map(r => r.f), 1);
  const best = all.filter(r => r.f === mn).map(r => PG_NAMES[r.a]).join(' and ');

  /* Original pagesToDisk(): fault pages become disk requests, mapped onto
     the current disk size; the note text is the original banner text. */
  const sendFaultsToDisk = () => {
    if (!list.length) { setMsg('Add your page reference string first, then send its faults to disk.', false); return; }
    if (framesErr) { setMsg(framesErr, false); return; }
    const faultPages = pageSim(alg, list, F).steps.filter(s => !s.hit).map(s => s.page);
    let sizeRaw = '200';
    try {
      const setup = JSON.parse(localStorage.getItem(DISK_SETUP_KEY) || 'null');
      if (setup && setup.size !== undefined) sizeRaw = String(setup.size);
    } catch { /* storage unavailable: fall back to the default disk size */ }
    if (intFieldErr(sizeRaw, 'disk size', 2, 1000)) {
      try {
        localStorage.setItem(DISK_NOTE_KEY, JSON.stringify({
          note: 'Your page faults are ready to become disk requests. Enter your disk size and head position first, then run the experiment again from Page replacement.',
        }));
      } catch { /* storage unavailable */ }
      goDisk();
      return;
    }
    const size = Number(sizeRaw);
    const uniq = [...new Set(list)], vals = uniq.map(Number), numeric = vals.every(Number.isFinite);
    const maxPage = Math.max(...vals, 1);
    const cyl = (p: string) => numeric
      ? Math.round(Number(p) * (size - 1) / maxPage)
      : Math.round(uniq.indexOf(p) * (size - 1) / Math.max(uniq.length - 1, 1));
    try {
      localStorage.setItem(DISK_REQUESTS_KEY, JSON.stringify({
        queue: faultPages.map(cyl).join(' '),
        note: `Loaded ${faultPages.length} disk requests from the ${PG_NAMES[alg]} page faults (cylinder = page × ${size - 1} ÷ ${numeric ? maxPage : uniq.length - 1}). Choose a disk algorithm to compare the seek cost.`,
      }));
    } catch { /* storage unavailable */ }
    goDisk();
  };

  return (
    <div>
      <div className="card">
        <div className="row mrow">
          <select aria-label="Algorithm" value={alg} onChange={e => { setAlg(e.target.value); setMsg(''); }}>
            <option value="fifo">FIFO</option>
            <option value="lru">LRU (Least Recently Used)</option>
            <option value="opt">Optimal</option>
            <option value="lfu">LFU (Least Frequently Used)</option>
            <option value="clock">Clock (second chance)</option>
          </select>
          <label className="param"><span className="mu">Frames</span>
            <input type="number" min={1} max={8} value={frames} placeholder="1–8"
              style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Frames"
              aria-invalid={(list.length > 0 && !!framesErr) || undefined}
              onChange={e => { setFrames(e.target.value); setMsg(''); }} /></label>
          <button onClick={sendFaultsToDisk}>Send faults to disk</button>
        </div>
        <ListEditor label="Reference string (your page numbers, separated by spaces)" ariaLabel="Reference string"
          value={refs} setValue={v => { setRefs(v); setMsg(''); }}
          oneLabel="Add one page" onePlaceholder="Page" oneMaxLength={12}
          placeholder="Type your page references here" addLabel="+ Add page"
          removeLabel="Remove last" removeNoun="reference string"
          validate={v => /^[\w-]{1,12}$/.test(v) ? '' : 'A page label may use letters, digits, dashes and underscores (max 12 characters).'}
          setMsg={setMsg}
          onClear={() => { setRefs(''); setFrames(''); setMsg('Cleared. Enter your own reference string and frame count.', false); }} />
        <Msg text={msg.text || empty?.msg || ''} bad={msg.text ? msg.bad : true} />
      </div>
      {show ? (
        <Kpis items={[
          ['Page faults', faults], ['Page hits', n - faults],
          ['Hit ratio', ((n - faults) / n * 100).toFixed(0) + '%'],
          ['Fault rate', (faults / n * 100).toFixed(0) + '%'],
          ['References', n], ['Frames', F],
        ]} />
      ) : empty ? (
        <div className="kpis"><Empty title={empty.title} text={empty.text} /></div>
      ) : <div className="kpis" />}
      <div className="card">
        <h2>Frame table (highlighted cell = page just loaded)</h2>
        <div style={{ overflowX: 'auto' }} className="rail" tabIndex={0} role="region" aria-label="Frame table">
          {show && (
            <table className="pgt">
              <tbody>
                <tr><th>Ref</th>{data.steps.map((s, i) => <th key={i}>{s.page}</th>)}</tr>
                {Array.from({ length: F }, (_, i) => (
                  <tr key={i}><td className="mu">F{i + 1}</td>
                    {data.steps.map((s, j) => <td key={j} className={s.slot === i ? 'new' : ''}>{s.frames[i] ?? ''}</td>)}</tr>
                ))}
                <tr><td className="mu">Result</td>
                  {data.steps.map((s, j) => <td key={j} className={s.hit ? 'hit' : 'flt'}>{s.hit ? '✓ hit' : '✗ fault'}</td>)}</tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div className="card">
        <h2>Page faults by algorithm (lower is better)</h2>
        {show && <CompareBars rows={all.map(r => ({ label: PG_NAMES[r.a], value: r.f, max: mx, best: r.f === mn, current: r.a === alg }))} />}
        <p className="explain">{show && <><b>What this means:</b> with {F} frame(s), {PG_NAMES[alg]} faults on {faults} of your {n} references. {best} does best on this exact string with {mn} fault(s). Fewer faults means fewer slow trips to disk.</>}</p>
      </div>
    </div>
  );
}

export function AllocModule({ cpuBursts }: { cpuBursts: number[] }) {
  const [alg, setAlg] = useState('first');
  const [blocksText, setBlocksText] = useState('100 500 200 300 600');
  const [procsText, setProcsText] = useState(() => { try { const v = sessionStorage.getItem('schedulux-alloc-procs'); if (v) { sessionStorage.removeItem('schedulux-alloc-procs'); return v; } } catch { /* ignore */ } return '212 417 112 426'; });
  const [msg, setMsgState] = useState<MsgState>(NO_MSG);
  const setMsg = (text: string, bad = true) => setMsgState({ text, bad });
  const [clearTick, setClearTick] = useState(0);
  const [data, setData] = useState<{ free: number[]; allocation: number[]; blockProcesses: number[][]; comparison: Record<string, number> } | null>(null);

  /* Original renderAlloc() parseSizes(), with its exact error wording. */
  const parseSizes = (text: string, label: string): { list: number[]; err?: string } => {
    const raw = nums(text);
    if (!raw.length) return { list: [] };
    if (raw.length > 50) return { list: [], err: `${label}: at most 50 entries are supported. You entered ${raw.length}.` };
    const bad = raw.filter(x => !(Number(x) > 0) || Number(x) > 1000000);
    if (bad.length) return { list: [], err: `${label} must be positive numbers. Check: ${bad.slice(0, 4).join(', ')}` };
    return { list: raw.map(Number) };
  };
  const B = parseSizes(blocksText, 'Block sizes'), P = parseSizes(procsText, 'Process sizes');
  const blocks = B.list, ps = P.list;
  const empty: { title: string; text: string; msg: string } | null =
    (B.err || P.err) ? { title: 'Check your sizes', text: 'Fix the sizes above; nothing is changed or rounded for you.', msg: B.err || P.err || '' }
    : (!blocks.length || !ps.length) ? {
        title: 'Nothing to allocate yet',
        text: !blocks.length ? 'Add your memory block sizes first, then your process sizes.' : 'Blocks are ready. Now add your process sizes.',
        msg: '',
      }
    : null;
  const valid = !empty;
  const show = valid && data;

  useEffect(() => {
    if (!valid) { setData(null); return; }
    let live = true;
    allocation(alg, blocks, ps).then(r => { if (live) setData(r.data); });
    return () => { live = false; };
  }, [alg, blocksText, procsText]); // eslint-disable-line react-hooks/exhaustive-deps

  const sizeCheck = (label: string) => (v: string) =>
    (Number(v) > 0 && Number(v) <= 1000000) ? '' : `${label} must be a positive number. You typed "${v}".`;

  const done = data ? data.allocation.filter(j => j >= 0).length : 0;
  const tot = blocks.reduce((a, b) => a + b, 0), fs = data ? data.free.reduce((a, b) => a + b, 0) : 0;
  const all = data ? Object.keys(CT_NAMES).map(a => ({ a, d: data.comparison[a] ?? 0 })) : [];
  const best = all.length ? Math.max(...all.map(r => r.d)) : 0;
  const bestNames = all.filter(r => r.d === best).map(r => CT_NAMES[r.a]).join(' and ');
  const mx = Math.max(...blocks, 1);

  return (
    <div>
      <div className="card">
        <div className="row mrow">
          <select aria-label="Strategy" value={alg} onChange={e => { setAlg(e.target.value); setMsg(''); }}>
            <option value="first">First Fit</option><option value="best">Best Fit</option>
            <option value="worst">Worst Fit</option><option value="next">Next Fit</option>
          </select>
          <button onClick={() => {
            if (!cpuBursts.length) { setMsg('Add at least one CPU process first, then send it to memory allocation.', false); return; }
            setProcsText(cpuBursts.map(b => b * 50).join(' '));
            setMsg(`Loaded ${cpuBursts.length} memory requests from the CPU process list (size = burst × 50 KB, an assumed mapping). P1 becomes request 1, and so on.`, false);
          }}>Import CPU processes</button>
        </div>
        <ListEditor key={'blk' + clearTick} label="Memory block sizes (separated by spaces)" ariaLabel="Block sizes"
          value={blocksText} setValue={v => { setBlocksText(v); setMsg(''); }}
          oneLabel="Add one block" onePlaceholder="Block size" oneType="number" oneMin={1}
          placeholder="Type your block sizes here" addLabel="+ Add block"
          removeLabel="Remove last block" removeNoun="block list"
          validate={sizeCheck('Block size')} setMsg={setMsg} />
        <ListEditor key={'prc' + clearTick} label="Process sizes (separated by spaces)" ariaLabel="Process sizes"
          value={procsText} setValue={v => { setProcsText(v); setMsg(''); }}
          oneLabel="Add one process" onePlaceholder="Process size" oneType="number" oneMin={1}
          placeholder="Type your process sizes here" addLabel="+ Add process"
          removeLabel="Remove last process" removeNoun="process list" clearLabel="Clear all"
          validate={sizeCheck('Process size')} setMsg={setMsg}
          onClear={() => { setBlocksText(''); setProcsText(''); setClearTick(t => t + 1); setMsg('Cleared. Add your own block and process sizes.', false); }} />
        <Msg text={msg.text || empty?.msg || ''} bad={msg.text ? msg.bad : true} />
      </div>
      {show ? (
        <Kpis items={[
          ['Allocated', `${done} / ${ps.length}`], ['Not allocated', ps.length - done],
          ['Memory used', ((tot - fs) / tot * 100).toFixed(0) + '%'],
          ['Free memory', fs], ['Largest free block', Math.max(...data.free)],
        ]} />
      ) : empty ? (
        <div className="kpis"><Empty title={empty.title} text={empty.text} /></div>
      ) : <div className="kpis" />}
      <div className="g2">
        <div className="card">
          <h2>Memory map (hatched = free space left)</h2>
          {show && blocks.map((b, j) => (
            <div className="mb" key={j}>
              <span className="mu">Block {j + 1} · size {b} · {data.free[j]} free</span>
              <div className="mbar" style={{ width: `${b / mx * 100}%` }}>
                {data.blockProcesses[j].map(i => (
                  <div key={i} className="seg" title={`P${i + 1} · ${ps[i]}`}
                    style={{ width: `${ps[i] / b * 100}%`, background: col(i) }}><span>P{i + 1}</span></div>
                ))}
                <div className="seg idle" style={{ flex: 1 }} title={`${data.free[j]} free`}><span>{data.free[j] || ''}</span></div>
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <h2>Strategies compared (processes allocated)</h2>
          {show && <CompareBars rows={all.map(r => ({ label: CT_NAMES[r.a], value: r.d, max: ps.length, best: r.d === best, current: r.a === alg }))} />}
        </div>
      </div>
      <div className="card">
        <p className="explain" style={{ margin: '0 0 10px' }}>{show && <><b>What this means:</b> {CT_NAMES[alg]} places {done} of your {ps.length} processes and leaves {fs} units free. {bestNames} places the most ({best}) on your sizes. Free space split into small pieces is external fragmentation.</>}</p>
        <h2>Allocation table</h2>
        <div className="rail" role="region" aria-label="Allocation table" tabIndex={0}>
          <table>
            <thead><tr><th>Process</th><th>Size</th><th>Block</th><th>Result</th></tr></thead>
            <tbody>
              {show ? ps.map((sz, i) => (
                <tr key={i}><td><span className="dot" style={{ background: col(i) }} />P{i + 1}</td><td>{sz}</td>
                  <td>{data.allocation[i] >= 0 ? 'Block ' + (data.allocation[i] + 1) : '–'}</td>
                  <td className={data.allocation[i] >= 0 ? 'hit' : 'flt'}>
                    {data.allocation[i] >= 0 ? 'Allocated' : 'Not allocated (no remaining block is big enough)'}</td></tr>
              )) : <tr><td colSpan={4} className="mu">Nothing allocated yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* Original cuboid() (sync.js): six faces of a CSS 3D box. */
function Cuboid({ w, h, d, c }: { w: number; h: number; d: number; c: string }) {
  const faces: [string, number, number, string][] = [
    ['f', w, h, `translateZ(${d / 2}px)`], ['k', w, h, `rotateY(180deg) translateZ(${d / 2}px)`],
    ['l', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`], ['r', d, h, `rotateY(90deg) translateZ(${w / 2}px)`],
    ['t', w, d, `rotateX(90deg) translateZ(${h / 2}px)`], ['u', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`],
  ];
  return (
    <div className="cb3" style={{ width: w, height: h, left: -w / 2, top: -h / 2, ['--c' as string]: c }}>
      {faces.map(([k, fw, fh, t]) => (
        <i key={k} className={`fc ${k}`} style={{ width: fw, height: fh, margin: `${-fh / 2}px 0 0 ${-fw / 2}px`, transform: t }} />
      ))}
    </div>
  );
}

/* Original 3D platter stage (index.html #dskstage + disk3d() in main.js):
   stacked platter discs, one ring per cylinder in the path (green once
   visited), read head and arm moving with the current step. Scaling follows
   fitStage(): left 36%, scale min(1.3, width/406), rotateX(62deg). */
function DiskStage({ path, cur, size }: { path: number[]; cur: number; size: number }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1.3);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => { if (stage.clientWidth) setScale(Math.min(1.3, stage.clientWidth / 406)); };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);
  const rad = (c: number) => 28 + (c / (size - 1)) * 72;
  const visited = new Set(path.slice(0, cur + 1));
  const c0 = path[cur];
  const r = c0 !== undefined ? rad(c0) : 0;
  return (
    <div className="stage" id="dskstage" ref={stageRef} style={{ height: 250 }}
      aria-label="3D view of the disk platter and read head">
      <div className="floor" />
      <div className="w3" id="dskw"
        style={{ left: '36%', transform: `scale3d(${scale},${scale},${scale}) rotateX(62deg) rotateZ(0deg)` }}>
        {path.length > 0 && (
          <>
            <div className="o3"><div className="cyl2">
              {Array.from({ length: 6 }, (_, k) => (
                <div key={k} className={`dk2${k === 5 ? ' top' : ''}`} style={{ transform: `translateZ(${k * 2}px)` }}>
                  {k === 5 && <i />}
                </div>
              ))}
            </div></div>
            <div className="o3" id="dskrings">
              {[...new Set(path)].map(c => (
                <div key={c} className={`trk${visited.has(c) ? ' v' : ''}`}
                  style={{ width: rad(c) * 2, height: rad(c) * 2, margin: `${-rad(c)}px 0 0 ${-rad(c)}px`, transform: 'translateZ(12px)' }} />
              ))}
            </div>
            <div className="o3 mv" id="dskhd" style={{ transform: `translate3d(${r}px,0,20px)` }}>
              <Cuboid w={18} h={18} d={16} c="#F4F7F2" />
            </div>
            <div className="o3 mv" id="dskarm" style={{ transform: `translate3d(${r + 66}px,0,20px)` }}>
              <Cuboid w={130} h={6} d={6} c="var(--pin)" />
            </div>
          </>
        )}
      </div>
      <div id="dskt" className="mu" style={{ position: 'absolute', left: 14, top: 10, font: '600 .8rem var(--mono)' }}>
        {path.length > 0 ? `Head at cylinder ${c0}  ·  green rings = visited` : 'Add your disk size, head position and requests.'}
      </div>
    </div>
  );
}

function readDiskInit() {
  const init = { alg: 'fcfs', dir: 'up', head: '53', size: '200', queue: '98 183 37 122 14 124 65 67', note: '' };
  try {
    const setup = JSON.parse(localStorage.getItem(DISK_SETUP_KEY) || 'null');
    if (setup) {
      if (setup.alg) init.alg = String(setup.alg);
      if (setup.dir) init.dir = String(setup.dir);
      if (setup.head !== undefined) init.head = String(setup.head);
      if (setup.size !== undefined) init.size = String(setup.size);
      if (setup.queue !== undefined) init.queue = String(setup.queue);
    }
    const sent = JSON.parse(localStorage.getItem(DISK_REQUESTS_KEY) || 'null');
    if (sent && sent.queue !== undefined) { init.queue = String(sent.queue); init.note = String(sent.note || ''); }
    const note = JSON.parse(localStorage.getItem(DISK_NOTE_KEY) || 'null');
    if (note && note.note) init.note = String(note.note);
  } catch { /* storage unavailable: defaults */ }
  return init;
}

export function DiskModule() {
  const [init] = useState(readDiskInit);
  const [alg, setAlg] = useState(init.alg);
  const [dir, setDir] = useState(init.dir);
  const [head, setHead] = useState(init.head);
  const [size, setSize] = useState(init.size);
  const [queue, setQueue] = useState(init.queue);
  const [msg, setMsgState] = useState<MsgState>(init.note ? { text: init.note, bad: false } : NO_MSG);
  const setMsg = (text: string, bad = true) => setMsgState({ text, bad });
  const [data, setData] = useState<{ path: number[]; total: number; comparison: Record<string, number> } | null>(null);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);

  /* The transfer is consumed once, on mount. */
  useEffect(() => {
    try {
      localStorage.removeItem(DISK_REQUESTS_KEY);
      localStorage.removeItem(DISK_NOTE_KEY);
    } catch { /* storage unavailable */ }
  }, []);

  /* Keep the setup so Page replacement can map faults onto this disk size
     (the original read the hidden #dsz field) and revisits keep your input. */
  useEffect(() => {
    try { localStorage.setItem(DISK_SETUP_KEY, JSON.stringify({ alg, dir, head, size, queue })); }
    catch { /* storage unavailable */ }
  }, [alg, dir, head, size, queue]);

  const rawQueue = nums(queue);
  const reqs = rawQueue.map(Number), hd = Number(head), sz = Number(size);
  /* Original renderDisk()/diskInput() empty states, in its check order. */
  const allEmpty = !size.trim() && !head.trim() && !queue.trim();
  const sizeErr = intFieldErr(size, 'the disk size in cylinders', 2, 1000);
  const headErr = sizeErr ? '' : intFieldErr(head, 'the head position', 0, sz - 1)
    + (intFieldErr(head, 'the head position', 0, sz - 1) ? ` The disk has cylinders 0 to ${sz - 1}.` : '');
  const badReqs = rawQueue.filter(x => !Number.isInteger(Number(x)) || Number(x) < 0 || Number(x) >= sz);
  const inputErr = sizeErr || headErr
    || (rawQueue.length > 100 ? `At most 100 requests are supported. You entered ${rawQueue.length}.` : '')
    || (badReqs.length ? `Every request must be a whole cylinder from 0 to ${sz - 1}. Check: ${badReqs.slice(0, 5).join(', ')}` : '');
  const empty: { title: string; text: string; msg: string } | null =
    allEmpty ? { title: 'No disk requests yet', text: 'Enter your disk size (cylinders), the starting head position, and your request queue.', msg: '' }
    : inputErr ? { title: 'Check your disk input', text: 'Fix the values above; out-of-range requests are reported, never silently dropped.', msg: inputErr }
    : !reqs.length ? { title: 'Request queue is empty', text: 'Add at least one cylinder request to see head movement.', msg: '' }
    : null;
  const valid = !empty;
  const show = valid && data;

  useEffect(() => {
    setPlaying(false);
    if (!valid) { setData(null); return; }
    let live = true;
    diskSimulate(alg, reqs, hd, sz, dir).then(r => {
      if (!live) return;
      setData(r.data); setCur(r.data.path.length - 1);
    });
    return () => { live = false; };
  }, [alg, dir, head, size, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing || !data) return;
    const id = setInterval(() => setCur(c => {
      if (c >= data.path.length - 1) { setPlaying(false); return c; }
      return c + 1;
    }), 400);
    return () => clearInterval(id);
  }, [playing, data]);

  const path = show ? data.path : [];
  const W = 900, P = 20, R = 28, H = 62 + R * Math.max(0, path.length - 1);
  const X = (c: number) => P + c / (sz - 1) * (W - 2 * P), Y = (i: number) => 42 + i * R;
  const pts = path.slice(0, cur + 1);
  const all = data ? Object.keys(DISK_NAMES).map(a => ({ a, t: data.comparison[a] ?? 0 })) : [];
  const mn = all.length ? Math.min(...all.map(x => x.t)) : 0;
  const mx = Math.max(...all.map(x => x.t), 1);
  const best = all.filter(x => x.t === mn).map(x => DISK_NAMES[x.a]).join(' and ');

  return (
    <div>
      <div className="card">
        <div className="row mrow">
          <select aria-label="Algorithm" value={alg} onChange={e => { setAlg(e.target.value); setMsg(''); }}>
            <option value="fcfs">FCFS</option><option value="sstf">SSTF</option><option value="scan">SCAN</option>
            <option value="cscan">C-SCAN</option><option value="look">LOOK</option><option value="clook">C-LOOK</option>
          </select>
          <select aria-label="Direction" value={dir} onChange={e => { setDir(e.target.value); setMsg(''); }}>
            <option value="up">Head moves up first</option>
            <option value="down">Head moves down first</option>
          </select>
          <label className="param"><span className="mu">Head position</span>
            <input type="number" min={0} value={head} placeholder="Head"
              style={{ width: 84, minWidth: 0, flex: 'none' }} aria-label="Head position"
              aria-invalid={(!allEmpty && !!headErr) || undefined}
              onChange={e => { setHead(e.target.value); setMsg(''); }} /></label>
          <label className="param"><span className="mu">Cylinders (disk size)</span>
            <input type="number" min={2} max={1000} value={size} placeholder="Size"
              style={{ width: 84, minWidth: 0, flex: 'none' }} aria-label="Cylinders"
              aria-invalid={(!allEmpty && !!sizeErr) || undefined}
              onChange={e => { setSize(e.target.value); setMsg(''); }} /></label>
        </div>
        <ListEditor label="Request queue (cylinder numbers, separated by spaces)" ariaLabel="Request queue"
          value={queue} setValue={v => { setQueue(v); setMsg(''); }}
          oneLabel="Add one request" onePlaceholder="Cylinder" oneType="number" oneMin={0}
          placeholder="Type your disk requests here" addLabel="+ Add request"
          removeLabel="Remove last" removeNoun="request queue"
          validate={v => {
            if (!Number.isInteger(Number(v)) || Number(v) < 0) return `A request must be a whole cylinder number, 0 or more. You typed "${v}".`;
            if (Number.isInteger(sz) && sz >= 2 && Number(v) >= sz) return `Cylinder ${v} is outside your disk (0 to ${sz - 1}). Increase the disk size or choose a smaller cylinder.`;
            return '';
          }}
          setMsg={setMsg}
          onClear={() => { setQueue(''); setHead(''); setSize(''); setMsg('Cleared. Enter your own disk size, head position and requests.', false); }} />
        <Msg text={msg.text || empty?.msg || ''} bad={msg.text ? msg.bad : true} />
      </div>
      {show ? (
        <Kpis items={[
          ['Total head movement', data.total],
          ['Avg per request', (data.total / reqs.length).toFixed(1)],
          ['Requests', reqs.length],
          ['Head moves', path.length - 1],
        ]} />
      ) : empty ? (
        <div className="kpis"><Empty title={empty.title} text={empty.text} /></div>
      ) : <div className="kpis" />}
      <div className="card">
        <h2>Head movement</h2>
        <div className="row" style={{ marginBottom: 8 }}>
          <button className="p" disabled={!show} onClick={() => {
            if (!show) return;
            if (playing) { setPlaying(false); return; }
            if (cur >= path.length - 1) setCur(0);
            setPlaying(true);
          }}>{playing ? 'Ⅱ Pause' : '▸ Play'}</button>
          <input type="range" aria-label="Disk head step" min={0} max={show ? path.length - 1 : 0} value={show ? cur : 0}
            onChange={e => { setPlaying(false); setCur(+e.target.value); }} />
          <span className="mu">{show ? `step ${cur}/${path.length - 1}` : ''}</span>
        </div>
        <DiskStage path={path} cur={cur} size={sz} />
        {show && (
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
            <line x1={X(0)} x2={X(sz - 1)} y1={18} y2={18} style={{ stroke: 'var(--bd)' }} />
            <text x={X(0)} y={13} fontSize={11} style={{ fill: 'var(--mu)' }}>0</text>
            <text x={X(sz - 1)} y={13} fontSize={11} textAnchor="end" style={{ fill: 'var(--mu)' }}>{sz - 1}</text>
            <polyline fill="none" strokeWidth={2} style={{ stroke: 'var(--ac)' }}
              points={pts.map((c, i) => X(c) + ',' + Y(i)).join(' ')} />
            {pts.map((c, i) => {
              const x = X(c), y = Y(i), right = x < W / 2;
              return (
                <g key={i}>
                  <circle cx={x} cy={y} r={i === cur ? 5 : 3.5}
                    style={{ fill: i === cur ? 'var(--ac)' : 'var(--card)', stroke: 'var(--ac)' }} />
                  <text x={x + (right ? 10 : -10)} y={y + 4} textAnchor={right ? 'start' : 'end'} fontSize={12}
                    style={{ fill: 'var(--tx)', stroke: 'var(--card)', strokeWidth: 4, paintOrder: 'stroke' }}>{c}</text>
                </g>
              );
            })}
          </svg>
        )}
        <p className="mu">{show ? 'Seek sequence: ' + path.join(' → ') : ''}</p>
        <p className="mu" style={{ marginTop: 0 }}>{show ? 'Run the device benchmark to see what these requests would cost on your own storage.' : ''}</p>
      </div>
      <div className="card">
        <h2>Total head movement by algorithm (lower is better)</h2>
        {show && <CompareBars rows={all.map(x => ({ label: DISK_NAMES[x.a], value: x.t, max: mx, best: x.t === mn, current: x.a === alg }))} />}
        <p className="explain">{show && <><b>What this means:</b> starting at cylinder {hd}, {DISK_NAMES[alg]} moves the head {data.total} cylinders to serve your {reqs.length} request(s). {best} moves least ({mn}) on this queue. Less movement usually means less waiting.</>}</p>
      </div>
    </div>
  );
}
