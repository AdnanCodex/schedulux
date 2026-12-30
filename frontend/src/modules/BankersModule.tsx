import { useEffect, useMemo, useRef, useState } from 'react';
import { col, nums, type RgEdge } from '../lib/algorithms';
import { bankersSafety, bankersRequest } from '../lib/api';
import { downloadSvgAsPng, downloadText, type BankerState } from '../lib/state';
import { Kpis, Msg } from '../components/ui';

const rn = (j: number) => String.fromCharCode(65 + j);
type Tool = 'move' | 'process' | 'resource' | 'connect' | 'delete';
type NodeRef = { type: 'P' | 'R'; i: number };
const HINTS: Record<Tool, string> = {
  move: 'Move: drag any node to arrange your graph. Tap a node or an edge to edit or delete it.',
  process: 'Add process: tap an empty spot in the drawing area to place a process circle there.',
  resource: 'Add resource: tap an empty spot in the drawing area to place a resource square there.',
  connect: 'Connect: tap any two nodes (or drag between them). Process–resource gives Allocation/Need; any other pair, or the same node twice, gives a general visual-only link with your own label.',
  delete: 'Delete: tap a node or an edge in the drawing to remove it.',
};

export default function BankersModule({ state, setState }: { state: BankerState; setState: (s: BankerState) => void }) {
  const [tool, setTool] = useState<Tool>('move');
  const [msg, setMsg] = useState(HINTS.move);
  const [safety, setSafety] = useState<Awaited<ReturnType<typeof bankersSafety>>['data'] | null>(null);
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState<NodeRef | null>(null);
  const [connectFrom, setConnectFrom] = useState<NodeRef | null>(null);
  const [edgeEdit, setEdgeEdit] = useState<{ i: number; j: number; type: 'alloc' | 'need' | 'custom' } | null>(null);
  const [units, setUnits] = useState('1');
  const [label, setLabel] = useState('');
  const [rename, setRename] = useState('');
  const [availEdit, setAvailEdit] = useState('');
  const [zoom, setZoom] = useState(1);
  const [clearArm, setClearArm] = useState(false);
  const [reqProc, setReqProc] = useState('1');
  const [reqVec, setReqVec] = useState('1 0 2');
  const [reqMsg, setReqMsg] = useState('');
  const [pending, setPending] = useState<{ allocation: number[][]; available: number[] } | null>(null);
  const undoStack = useRef<BankerState[]>([]);
  const redoStack = useRef<BankerState[]>([]);
  const [, force] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<NodeRef | null>(null);

  const n = state.allocation.length, k = state.available.length;
  const valid = n > 0 && k > 0 && state.max.length === n
    && state.allocation.every(r => r.length === k) && state.max.every(r => r.length === k)
    && [...state.allocation, ...state.max, state.available].every(r => r.every(x => Number.isInteger(x) && x >= 0))
    && !state.allocation.some((r, i) => r.some((x, j) => x > state.max[i][j]));

  useEffect(() => {
    if (!valid) { setSafety(null); return; }
    let live = true;
    bankersSafety(state.allocation, state.max, state.available).then(r => {
      if (!live) return;
      setSafety(r.data); setStep(r.data.steps.length);
    });
    return () => { live = false; };
  }, [state.allocation, state.max, state.available]); // eslint-disable-line react-hooks/exhaustive-deps

  const push = () => {
    undoStack.current.push(JSON.parse(JSON.stringify(state)));
    if (undoStack.current.length > 60) undoStack.current.shift();
    redoStack.current = [];
    force(x => x + 1);
  };
  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) { setMsg('Nothing to undo yet. Draw, move, edit or delete something first.'); return; }
    redoStack.current.push(JSON.parse(JSON.stringify(state)));
    setState(prev); setMsg('Undone. Redo brings it back.'); force(x => x + 1);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) { setMsg('Nothing to redo.'); return; }
    undoStack.current.push(JSON.parse(JSON.stringify(state)));
    setState(next); setMsg('Redone.'); force(x => x + 1);
  };

  const nameOf = (type: 'P' | 'R', i: number) => {
    const nm = (type === 'P' ? state.names.p : state.names.r)[i];
    const id = type === 'P' ? 'P' + i : rn(i);
    return nm ? `${nm} (${id})` : id;
  };
  const shortOf = (type: 'P' | 'R', i: number) =>
    (type === 'P' ? state.names.p : state.names.r)[i] || (type === 'P' ? 'P' + i : rn(i));

  const setMatrices = (allocation: number[][], max: number[][], available: number[], extra: Partial<BankerState> = {}) => {
    const nn = allocation.length, kk = available.length;
    const pos = {
      p: Array.from({ length: nn }, (_, i) => state.pos.p[i] || { x: (i + 1) / (nn + 1), y: 0.2 }),
      r: Array.from({ length: kk }, (_, j) => state.pos.r[j] || { x: (j + 1) / (kk + 1), y: 0.76 }),
    };
    setState({ ...state, ...extra, allocation, max, available, pos });
  };

  const parseText = (allocText: string, maxText: string, availText: string) => {
    const parseMat = (s: string) => s.trim().split('\n').map(l => nums(l).map(Number)).filter(r => r.length);
    const a = parseMat(allocText), m = parseMat(maxText), v = nums(availText).map(Number);
    if (!a.length || !m.length || !v.length) return;
    if (a.length !== m.length || [...a, ...m].some(r => r.length !== v.length)) return;
    if ([...a, ...m, v].some(r => r.some(x => !Number.isInteger(x) || x < 0))) return;
    setMatrices(a, m, v);
  };

  const addProcess = (pos?: { x: number; y: number }) => {
    if (n >= 12) { setMsg('At most 12 processes are supported.'); return; }
    push();
    const kk = Math.max(k, 1);
    const allocation = [...state.allocation.map(r => [...r, ...Array(kk - r.length).fill(0)]), Array(kk).fill(0)];
    const max = [...state.max.map(r => [...r, ...Array(kk - r.length).fill(0)]), Array(kk).fill(0)];
    const available = state.available.length ? state.available : [0];
    setMatrices(allocation, max, available, {
      pos: { p: [...state.pos.p, pos || { x: (n + 1) / (n + 2), y: 0.2 }], r: state.pos.r.length ? state.pos.r : [{ x: 0.5, y: 0.76 }] },
    });
  };
  const addResource = (pos?: { x: number; y: number }) => {
    if (k >= 8) { setMsg('At most 8 resource types are supported.'); return; }
    push();
    const allocation = (n ? state.allocation : [[]]).map(r => [...r, 0]);
    const max = (n ? state.max : [[]]).map(r => [...r, 0]);
    setMatrices(allocation, max, [...state.available, 0], {
      pos: { p: state.pos.p.length ? state.pos.p : [{ x: 0.5, y: 0.2 }], r: [...state.pos.r, pos || { x: (k + 1) / (k + 2), y: 0.76 }] },
    });
  };
  const deleteNode = (node: NodeRef) => {
    push();
    if (node.type === 'P') {
      setMatrices(
        state.allocation.filter((_, i) => i !== node.i),
        state.max.filter((_, i) => i !== node.i),
        state.available,
        {
          names: { p: state.names.p.filter((_, i) => i !== node.i), r: state.names.r },
          pos: { p: state.pos.p.filter((_, i) => i !== node.i), r: state.pos.r },
          general: state.general.filter(e => !(e.a === 'P' + node.i || e.b === 'P' + node.i)),
        });
    } else {
      setMatrices(
        state.allocation.map(r => r.filter((_, j) => j !== node.i)),
        state.max.map(r => r.filter((_, j) => j !== node.i)),
        state.available.filter((_, j) => j !== node.i),
        {
          names: { p: state.names.p, r: state.names.r.filter((_, j) => j !== node.i) },
          pos: { p: state.pos.p, r: state.pos.r.filter((_, j) => j !== node.i) },
          general: state.general.filter(e => !(e.a === 'R' + (node.i + 1) || e.b === 'R' + (node.i + 1))),
        });
    }
    setSel(null); setEdgeEdit(null);
  };

  const W = 900, H = 420;
  const px = (node: NodeRef) => {
    const p = node.type === 'P' ? state.pos.p[node.i] : state.pos.r[node.i];
    return { x: (p?.x ?? 0.5) * W, y: (p?.y ?? 0.5) * H };
  };
  const svgPoint = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };

  const onNodeTap = (node: NodeRef) => {
    if (tool === 'delete') { deleteNode(node); return; }
    if (tool === 'connect') {
      if (!connectFrom) {
        setConnectFrom(node);
        setMsg(`Connect: ${nameOf(node.type, node.i)} selected. Now tap the second node (any node, including itself for a self-loop).`);
        return;
      }
      const a = connectFrom; setConnectFrom(null);
      if (a.type !== node.type) {
        const i = a.type === 'P' ? a.i : node.i, j = a.type === 'R' ? a.i : node.i;
        setEdgeEdit({ i, j, type: 'alloc' });
        setUnits(String(state.allocation[i]?.[j] || 1));
      } else {
        push();
        const id = Math.max(0, ...state.general.map(e => e.id)) + 1;
        const edge: RgEdge = {
          id, a: a.type + (a.type === 'R' ? a.i + 1 : a.i), b: node.type + (node.type === 'R' ? node.i + 1 : node.i),
          dir: 'ab', kind: 'custom', label: label || 'link', style: 'solid', units: null,
        };
        setState({ ...state, general: [...state.general, edge] });
        setMsg('General visual-only link built. Allocation, Max, Need and the safety result are unchanged.');
      }
      return;
    }
    setSel(node);
    setRename((node.type === 'P' ? state.names.p : state.names.r)[node.i] || '');
    if (node.type === 'R') setAvailEdit(String(state.available[node.i] ?? 0));
  };

  const applyEdge = () => {
    if (!edgeEdit) return;
    const v = Number(units);
    if (!Number.isInteger(v) || v < 0 || v > 9999) { setMsg('Units must be a whole number from 0 to 9999. Use 0 to remove the edge.'); return; }
    push();
    const { i, j, type } = edgeEdit;
    if (type === 'custom') {
      const id = Math.max(0, ...state.general.map(e => e.id)) + 1;
      setState({
        ...state,
        general: [...state.general, { id, a: 'P' + i, b: 'R' + (j + 1), dir: 'ab', kind: 'custom', label: label || 'link', style: 'solid', units: v || null }],
      });
      setMsg('General visual-only link built. Matrices unchanged.');
      setEdgeEdit(null);
      return;
    }
    const allocation = state.allocation.map(r => r.slice());
    const max = state.max.map(r => r.slice());
    const need = max[i][j] - allocation[i][j];
    if (type === 'alloc') { allocation[i][j] = v; max[i][j] = v + need; }
    else { max[i][j] = allocation[i][j] + v; }
    setMatrices(allocation, max, state.available);
    setMsg(v === 0 ? 'Edge removed (0 units). Matrices above updated.'
      : type === 'alloc'
        ? `Allocation ${rn(j)} → P${i} set to ${v} unit(s). Allocation and Max above updated; check the safety result.`
        : `Need P${i} → ${rn(j)} set to ${v} unit(s). Need and Max above updated; check the safety result.`);
    if (v === 0) setEdgeEdit(null);
  };

  const edges = useMemo(() => {
    const out: { key: string; i: number; j: number; type: 'alloc' | 'need'; units: number }[] = [];
    state.allocation.forEach((row, i) => row.forEach((a, j) => {
      const need = (state.max[i]?.[j] ?? a) - a;
      if (a > 0) out.push({ key: `a${i}-${j}`, i, j, type: 'alloc', units: a });
      if (need > 0) out.push({ key: `n${i}-${j}`, i, j, type: 'need', units: need });
    }));
    return out;
  }, [state.allocation, state.max]);

  const seqPos = (i: number) => safety ? safety.sequence.indexOf(i) : -1;

  const checkRequest = async () => {
    const i = Number(reqProc), r = nums(reqVec).map(Number);
    if (!Number.isInteger(i) || i < 0 || i >= n) {
      setReqMsg(`Process number must be a whole number between 0 and ${n - 1} (your processes are P0 to P${n - 1}).`);
      return;
    }
    const res = await bankersRequest(state.allocation, state.max, state.available, i, r);
    setReqMsg(res.data.reason);
    setPending(res.data.granted && res.data.allocation && res.data.available
      ? { allocation: res.data.allocation, available: res.data.available } : null);
  };

  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>A ready example is loaded below — edit any number, add or remove processes/resources, Clear all and enter your own, or draw the graph yourself in “Draw your resource graph” below and watch these numbers follow. One row per process, one column per resource type (A, B, C…).</p>
        <div className="enroll">
          <button className="p" onClick={() => {
            push();
            const zeros = () => Array.from({ length: Math.max(n, 1) }, () => Array(Math.max(k, 1)).fill(0));
            setMatrices(zeros(), zeros(), Array(Math.max(k, 1)).fill(0));
          }}>Create blank table</button>
          <button onClick={() => addProcess()}>+ Add process</button>
          <button onClick={() => { if (n > 1) deleteNode({ type: 'P', i: n - 1 }); }}>Remove process</button>
          <button onClick={() => addResource()}>+ Add resource</button>
          <button onClick={() => { if (k > 1) deleteNode({ type: 'R', i: k - 1 }); }}>Remove resource</button>
          <button onClick={() => {
            push();
            setState({ allocation: [], max: [], available: [], names: { p: [], r: [] }, pos: { p: [], r: [] }, general: [] });
            setSel(null); setEdgeEdit(null);
          }}>Clear all</button>
        </div>
        <div className="g2" style={{ marginTop: 12 }}>
          <div><span className="lbl">Allocation (what each process holds now)</span>
            <textarea rows={5} placeholder="One row per process; numbers separated by spaces" aria-label="Allocation matrix"
              value={state.allocation.map(r => r.join(' ')).join('\n')}
              onChange={e => parseText(e.target.value, state.max.map(r => r.join(' ')).join('\n'), state.available.join(' '))} /></div>
          <div><span className="lbl">Max (the most each process may need)</span>
            <textarea rows={5} placeholder="One row per process; numbers separated by spaces" aria-label="Max matrix"
              value={state.max.map(r => r.join(' ')).join('\n')}
              onChange={e => parseText(state.allocation.map(r => r.join(' ')).join('\n'), e.target.value, state.available.join(' '))} /></div>
          <div><span className="lbl">Available (free resources right now)</span>
            <input value={state.available.join(' ')} placeholder="One number per resource type" aria-label="Available vector"
              onChange={e => parseText(state.allocation.map(r => r.join(' ')).join('\n'), state.max.map(r => r.join(' ')).join('\n'), e.target.value)} /></div>
        </div>
      </div>

      {safety ? (
        <>
          <div className={`card ${safety.safe ? 'hit' : 'flt'}`}>
            {safety.safe
              ? <span><b>Safe state.</b> Your {n} process(es) can all finish in this order: {safety.sequence.map(i => nameOf('P', i)).join(' → ')}. Each one gets its remaining Need, finishes, and returns its resources for the next.</span>
              : <span><b>Unsafe state.</b> No order lets every process finish. Stuck: {safety.stuck.map(i => 'P' + i).join(', ')}. Unsafe does not always mean deadlock, but a deadlock is possible from here.</span>}
          </div>
          <Kpis items={[['Processes', n], ['Resource types', k], ['State', safety.safe ? 'Safe' : 'Unsafe'], ['Can finish', `${safety.sequence.length} / ${n}`]]} />
          <div className="g2">
            <div className="card">
              <h2>Allocation, Max and Need (Need = Max − Allocation)</h2>
              <div style={{ overflowX: 'auto' }} className="rail" tabIndex={0} role="region" aria-label="Resource matrix">
                <table>
                  <thead>
                    <tr><th rowSpan={2}>Process</th><th colSpan={k}>Allocation</th><th colSpan={k}>Max</th><th colSpan={k}>Need</th></tr>
                    <tr>{[0, 1, 2].flatMap(x => Array.from({ length: k }, (_, j) => <th key={x + '-' + j}>{rn(j)}</th>))}</tr>
                  </thead>
                  <tbody>
                    {state.allocation.map((r, i) => (
                      <tr key={i}><td>{nameOf('P', i)}</td>
                        {r.map((x, j) => <td key={'a' + j}>{x}</td>)}
                        {state.max[i].map((x, j) => <td key={'m' + j}>{x}</td>)}
                        {safety.need[i].map((x, j) => <td key={'n' + j}>{x}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <h2>Safety algorithm, step by step</h2>
              <div className="row" style={{ marginBottom: 8 }}>
                <button onClick={() => setStep(Math.max(0, step - 1))}>◂ Back</button>
                <button className="p" onClick={() => setStep(Math.min(safety.steps.length, step + 1))}>Next ▸</button>
                <button onClick={() => setStep(safety.steps.length)}>Show all</button>
                <span className="mu">{step}/{safety.steps.length}</span>
              </div>
              <div className="log">
                {safety.steps.slice(0, step).map((s, idx) => (
                  <div className="lr" key={idx}><b>Step {idx + 1}</b> P{s.process}: Need [{s.need.join(' ')}] ≤ Work [{s.work.join(' ')}], so it can finish and release its resources. Work becomes [{s.after.join(' ')}].</div>
                ))}
                {step === safety.steps.length && !safety.safe && (
                  <div className="lr flt">No remaining process has Need ≤ Work [{safety.work.join(' ')}]. Stuck: {safety.stuck.map(i => nameOf('P', i)).join(', ')}.</div>
                )}
                {step === 0 && <span className="mu">Press Next to run the safety algorithm.</span>}
              </div>
              <p className="mu" style={{ margin: '8px 0 4px' }}>Safe sequence so far</p>
              <div>{safety.sequence.slice(0, step).length
                ? safety.sequence.slice(0, step).map(i => <span key={i} className="chip" style={{ background: col(i) }}>P{i}</span>)
                  .reduce<React.ReactNode[]>((acc, el, idx) => idx ? [...acc, '→ ', el] : [el], [])
                : <span className="mu">none yet</span>}</div>
            </div>
          </div>
        </>
      ) : (
        <div className="card"><b>No resource data yet.</b> Draw it below: place a process and a resource, then connect them. Or type Allocation, Max and Available yourself.</div>
      )}

      <div className="card">
        <h2>Draw your resource graph</h2>
        <p className="mu" style={{ margin: '0 0 8px' }}>This graph is yours to draw — the loaded example is just the starting drawing. Circles = processes, squares = resources (available instances shown under each). Solid arrow resource → process = allocated units. Dashed arrow process → resource = still needed (Need = Max − Allocation), and Max updates as Allocation + Need. The number on an arrow is the units. Green ring + number = safe-sequence order; red = stuck. Whatever you draw updates the matrices and the safety result above, and editing the matrices redraws this graph. Connect also allows <b>general visual-only links</b> between any pair (process–process, resource–resource, self-loop, custom label) — only Allocation/Need edges change the matrices and safety result. Tap a node to rename it; undo/redo, zoom/pan, auto-layout and PNG/SVG export are below the tools.</p>
        <div className="btools" role="toolbar" aria-label="Graph drawing tools">
          {([['move', '✥ Move'], ['process', '+ Process'], ['resource', '+ Resource'], ['connect', 'Connect'], ['delete', 'Delete']] as [Tool, string][]).map(([t, label]) => (
            <button key={t} type="button" className={tool === t ? 'on' : ''} aria-pressed={tool === t}
              onClick={() => { setTool(t); setClearArm(false); setConnectFrom(null); setMsg(HINTS[t]); }}>{label}</button>
          ))}
          <button type="button" className={clearArm ? 'arm' : ''} onClick={() => {
            if (!clearArm) {
              setClearArm(true);
              setMsg('Clear drawing removes every node and edge and empties the matrices. Tap “Tap again to clear all” to confirm, or choose a tool to keep your drawing.');
              return;
            }
            setClearArm(false); push();
            setState({ allocation: [], max: [], available: [], names: { p: [], r: [] }, pos: { p: [], r: [] }, general: [] });
            setTool('process');
            setMsg('Drawing cleared. Blank canvas: tap the drawing area to place your first process, then add a resource and connect them.');
          }}>{clearArm ? 'Tap again to clear all' : 'Clear drawing'}</button>
          <button type="button" disabled={!undoStack.current.length} onClick={undo}>Undo</button>
          <button type="button" disabled={!redoStack.current.length} onClick={redo}>Redo</button>
          <button type="button" onClick={() => setZoom(z => Math.min(2.5, z * 1.2))}>Zoom +</button>
          <button type="button" onClick={() => setZoom(z => Math.max(0.4, z / 1.2))}>Zoom −</button>
          <button type="button" onClick={() => setZoom(1)}>Reset view</button>
          <button type="button" onClick={() => {
            push();
            setState({
              ...state,
              pos: {
                p: state.pos.p.map((_, i) => ({ x: (i + 1) / (n + 1), y: 0.2 })),
                r: state.pos.r.map((_, j) => ({ x: (j + 1) / (k + 1), y: 0.76 })),
              },
            });
          }}>Auto-layout</button>
          <button type="button" onClick={() => svgRef.current && downloadSvgAsPng(svgRef.current, 'schedulux-bankers-graph.png')}>Export PNG</button>
          <button type="button" onClick={() => svgRef.current && downloadText(new XMLSerializer().serializeToString(svgRef.current), 'schedulux-bankers-graph.svg', 'image/svg+xml')}>Export SVG</button>
        </div>
        <Msg text={msg} />
        <div style={{ overflow: 'auto' }}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Banker resource graph drawing"
            style={{ width: `${zoom * 100}%`, minWidth: 320, height: 'auto', touchAction: 'none' }}
            onPointerDown={e => {
              if (tool !== 'process' && tool !== 'resource') return;
              const p = svgPoint(e);
              if (tool === 'process') addProcess(p); else addResource(p);
            }}
            onPointerMove={e => {
              if (!dragRef.current || tool !== 'move') return;
              const p = svgPoint(e), node = dragRef.current;
              const pos = { p: state.pos.p.slice(), r: state.pos.r.slice() };
              const clamped = { x: Math.min(0.95, Math.max(0.05, p.x)), y: Math.min(0.9, Math.max(0.1, p.y)) };
              if (node.type === 'P') pos.p[node.i] = clamped; else pos.r[node.i] = clamped;
              setState({ ...state, pos });
            }}
            onPointerUp={() => { dragRef.current = null; }}>
            <defs>
              <marker id="bk-arrow" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="context-stroke" />
              </marker>
            </defs>
            {edges.map(e => {
              const from = e.type === 'alloc' ? px({ type: 'R', i: e.j }) : px({ type: 'P', i: e.i });
              const to = e.type === 'alloc' ? px({ type: 'P', i: e.i }) : px({ type: 'R', i: e.j });
              const bend = e.type === 'alloc' ? -26 : 26;
              const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2 + bend;
              return (
                <g key={e.key} onClick={() => { setEdgeEdit({ i: e.i, j: e.j, type: e.type }); setUnits(String(e.units)); }} style={{ cursor: 'pointer' }}>
                  <path d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`} fill="none" strokeWidth={2}
                    strokeDasharray={e.type === 'need' ? '6 5' : undefined}
                    style={{ stroke: e.type === 'alloc' ? 'var(--ac)' : 'var(--warn)' }} markerEnd="url(#bk-arrow)" />
                  <text x={mx} y={my - 4} textAnchor="middle" fontSize={13} fontWeight={700}
                    style={{ fill: 'var(--tx)', stroke: 'var(--card)', strokeWidth: 4, paintOrder: 'stroke' }}>{e.units}</text>
                </g>
              );
            })}
            {state.general.map(e => {
              const nodeOf = (id: string): NodeRef => id[0] === 'P' ? { type: 'P', i: +id.slice(1) } : { type: 'R', i: +id.slice(1) - 1 };
              const a = px(nodeOf(e.a)), b = px(nodeOf(e.b));
              return (
                <g key={e.id}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={2} style={{ stroke: 'var(--vi)' }} />
                  <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" fontSize={12}
                    style={{ fill: 'var(--tx)', stroke: 'var(--card)', strokeWidth: 4, paintOrder: 'stroke' }}>{e.label}</text>
                </g>
              );
            })}
            {state.allocation.map((_, i) => {
              const p = px({ type: 'P', i }), order = seqPos(i);
              const stuck = safety && !safety.safe && safety.stuck.includes(i);
              return (
                <g key={'p' + i} tabIndex={0} role="button" aria-label={`Process ${nameOf('P', i)}`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={e => { e.stopPropagation(); if (tool === 'move') { push(); dragRef.current = { type: 'P', i }; } }}
                  onClick={() => onNodeTap({ type: 'P', i })}>
                  <circle cx={p.x} cy={p.y} r={27} strokeWidth={order >= 0 ? 4 : 2}
                    style={{ fill: 'var(--card)', stroke: stuck ? 'var(--err)' : order >= 0 ? 'var(--ac)' : 'var(--bd)' }} />
                  <text x={p.x} y={p.y + 5} textAnchor="middle" fontWeight={700} style={{ fill: 'var(--tx)' }}>{shortOf('P', i)}</text>
                  {order >= 0 && <text x={p.x + 24} y={p.y - 20} fontWeight={700} style={{ fill: 'var(--ac)' }}>{order + 1}</text>}
                </g>
              );
            })}
            {state.available.map((av, j) => {
              const p = px({ type: 'R', i: j });
              return (
                <g key={'r' + j} tabIndex={0} role="button" aria-label={`Resource ${nameOf('R', j)}`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={e => { e.stopPropagation(); if (tool === 'move') { push(); dragRef.current = { type: 'R', i: j }; } }}
                  onClick={() => onNodeTap({ type: 'R', i: j })}>
                  <rect x={p.x - 27} y={p.y - 27} width={54} height={54} rx={8} strokeWidth={2}
                    style={{ fill: 'var(--card)', stroke: 'var(--bd)' }} />
                  <text x={p.x} y={p.y + 5} textAnchor="middle" fontWeight={700} style={{ fill: 'var(--tx)' }}>{shortOf('R', j)}</text>
                  <text x={p.x} y={p.y + 46} textAnchor="middle" fontSize={12} style={{ fill: 'var(--mu)' }}>{av} available</text>
                </g>
              );
            })}
          </svg>
        </div>

        {sel && !edgeEdit && (
          <div className="card" style={{ marginTop: 10 }}>
            <h3>{sel.type === 'P' ? 'Process' : 'Resource'} {nameOf(sel.type, sel.i)}</h3>
            {sel.type === 'R' && (
              <div className="enroll">
                <div className="fld"><label>Available units of {rn(sel.i)}</label>
                  <input type="number" min={0} step={1} value={availEdit} onChange={e => setAvailEdit(e.target.value)} /></div>
                <button type="button" className="p" onClick={() => {
                  const v = Number(availEdit);
                  if (!Number.isInteger(v) || v < 0) { setMsg('Available units must be a whole number, 0 or more.'); return; }
                  push();
                  const available = state.available.slice(); available[sel.i] = v;
                  setMatrices(state.allocation, state.max, available);
                  setMsg(`Available ${rn(sel.i)} set to ${v}. The Available row and safety result above updated.`);
                }}>Apply available</button>
              </div>
            )}
            <div className="enroll">
              <div className="fld wide"><label>Custom name for {sel.type === 'P' ? 'P' + sel.i : rn(sel.i)} (blank = default)</label>
                <input maxLength={24} placeholder={sel.type === 'P' ? 'e.g. Editor' : 'e.g. Printer'} value={rename}
                  onChange={e => setRename(e.target.value)} /></div>
              <button type="button" onClick={() => {
                push();
                const names = { p: state.names.p.slice(), r: state.names.r.slice() };
                (sel.type === 'P' ? names.p : names.r)[sel.i] = rename.trim().slice(0, 24) || undefined;
                setState({ ...state, names });
                setMsg(rename.trim() ? `Renamed to ${rename.trim()}. The ID stays ${sel.type === 'P' ? 'P' + sel.i : rn(sel.i)} in the matrices.` : 'Custom name removed; the default ID shows again.');
              }}>Apply name</button>
              <button type="button" onClick={() => deleteNode(sel)}>Delete {sel.type === 'P' ? 'process P' + sel.i : 'resource ' + rn(sel.i)}</button>
              <button type="button" onClick={() => setSel(null)}>Close</button>
            </div>
          </div>
        )}
        {edgeEdit && (
          <div className="card" style={{ marginTop: 10 }}>
            <h3>{edgeEdit.type === 'alloc' ? `${rn(edgeEdit.j)} → P${edgeEdit.i} (allocation)` : edgeEdit.type === 'need' ? `P${edgeEdit.i} → ${rn(edgeEdit.j)} (need)` : 'Custom visual-only link'}</h3>
            <p className="mu" style={{ margin: 0 }}>Allocation = units {rn(edgeEdit.j)} has already given P{edgeEdit.i} (solid). Need = units P{edgeEdit.i} may still ask for (dashed). Max becomes Allocation + Need.</p>
            <div className="enroll">
              <div className="fld wide"><label>Edge type</label>
                <select value={edgeEdit.type} onChange={e => setEdgeEdit({ ...edgeEdit, type: e.target.value as typeof edgeEdit.type })}>
                  <option value="alloc">Allocation {rn(edgeEdit.j)} → P{edgeEdit.i} (solid)</option>
                  <option value="need">Need P{edgeEdit.i} → {rn(edgeEdit.j)} (dashed)</option>
                  <option value="custom">Custom visual-only link (does not change matrices)</option>
                </select></div>
              {edgeEdit.type === 'custom' && (
                <div className="fld"><label>Label</label>
                  <input maxLength={40} value={label} onChange={e => setLabel(e.target.value)} placeholder="link" /></div>
              )}
              <div className="fld"><label>Units</label>
                <input type="number" min={0} step={1} value={units} onChange={e => setUnits(e.target.value)} /></div>
              <button type="button" className="p" onClick={applyEdge}>Apply edge</button>
              <button type="button" onClick={() => setEdgeEdit(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Resource request</h2>
        <div className="row mrow">
          <label className="param"><span className="mu">Process number</span>
            <input type="number" min={0} value={reqProc} placeholder="P?"
              style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Process index"
              onChange={e => setReqProc(e.target.value)} /></label>
          <label className="param wide"><span className="mu">Request (one number per resource)</span>
            <input value={reqVec} placeholder="Type the request here" aria-label="Request vector"
              onChange={e => setReqVec(e.target.value)} /></label>
          <button className="p" onClick={checkRequest}>Check request</button>
          {pending && (
            <button onClick={() => {
              push();
              setMatrices(pending.allocation, state.max, pending.available);
              setPending(null);
              setReqMsg('Request applied. The matrices above show the new state.');
            }}>Apply granted request</button>
          )}
        </div>
        {reqMsg && <p style={{ margin: '10px 0 0' }} className={reqMsg.startsWith('Granted') || reqMsg.startsWith('Request applied') ? 'hit' : 'flt'}>{reqMsg}</p>}
      </div>
    </div>
  );
}
