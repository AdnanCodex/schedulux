import { useEffect, useMemo, useRef, useState } from 'react';
import { rgDetect, rgStd, type RgEdge } from '../lib/algorithms';
// @ts-ignore - ported smart-support helpers
import { rgBetween, rgSmartDefault, rgPreview, rgSuggestions, rgFixOptions } from '../lib/rg-smart';
import { deadlockDetect } from '../lib/api';
import { downloadSvgAsPng, downloadText, type RgState } from '../lib/state';
import { Msg } from '../components/ui';

type Tool = 'move' | 'process' | 'resource' | 'connect' | 'delete';
const HINTS: Record<Tool, string> = {
  move: 'Move: drag any node to arrange your graph. Click a node to list every possible connection, or click a connection to edit it.',
  process: 'Add process: tap an empty spot in the drawing area to place a process circle there.',
  resource: 'Add resource: tap an empty spot in the drawing area to place a resource square there.',
  connect: 'Connect: click any node, then any second node (processes, resources, duplicates and self-loops are all allowed).',
  delete: 'Delete: tap a node or a connection in the drawing to remove it.',
};

export function rgEdgeText(e: RgEdge, names: Record<string, string> = {}): string {
  const A = names[e.a] ? `${names[e.a]} (${e.a})` : e.a;
  const B = names[e.b] ? `${names[e.b]} (${e.b})` : e.b;
  const dir = e.a === e.b ? `${A} → ${A} (self-loop)`
    : e.dir === 'ba' ? `${B} → ${A}`
    : e.dir === 'both' ? `${A} ↔ ${B}`
    : e.dir === 'none' ? `${A} — ${B}` : `${A} → ${B}`;
  const kind = e.kind === 'alloc' ? 'Allocation' : e.kind === 'request' ? 'Request' : (e.label || 'Link');
  return `${dir} (${kind}${e.units != null ? ' ×' + e.units : ''})`;
}

export function rgToText(s: RgState): string {
  const toks: string[] = [];
  const connected = new Set<string>();
  s.edges.forEach(e => {
    connected.add(e.a); connected.add(e.b);
    const arrow = e.dir === 'both' ? '<>' : e.dir === 'none' ? '-' : e.dir === 'ba' ? '<' : '>';
    let tok = `${e.a}${arrow}${e.b}`;
    if (e.units != null && e.units !== 1) tok += 'x' + e.units;
    if (e.units === null) tok += 'x0';
    if (e.kind === 'custom' && e.label) tok += ':' + encodeURIComponent(e.label);
    else if (e.kind === 'alloc' || e.kind === 'request') {
      const std = rgStd(e);
      if (!std) tok += ':' + e.kind;
    }
    tok += e.style === 'dashed' ? '~' : '=';
    toks.push(tok);
  });
  s.nodes.forEach(id => {
    if (id[0] === 'R' && (s.inst[id] ?? 1) !== 1) toks.push(`${id}=${s.inst[id]}`);
    if (!connected.has(id)) toks.push(id);
  });
  return toks.join(' ');
}

export function parseRgText(str: string): { nodes: string[]; inst: Record<string, number>; edges: RgEdge[]; err: string } {
  const edges: RgEdge[] = [], nodes = new Set<string>(), inst: Record<string, number> = {};
  let err = '';
  str.split(/[\s,]+/).filter(Boolean).forEach(t => {
    let m = t.match(/^(R\d+)=(\d+)$/i);
    if (m) { const id = m[1].toUpperCase(); inst[id] = +m[2]; nodes.add(id); return; }
    m = t.match(/^([PR]\d+)$/i);
    if (m) { nodes.add(m[1].toUpperCase()); return; }
    m = t.match(/^([PR]\d+)(<>|>|<|-)([PR]\d+)(?:[xX](\d+))?(?::([^~=]+))?([~=])?$/i);
    if (!m) {
      err = `Cannot read "${t}". Use P1>R1 (request), R1>P1 (allocation), P1>P2, R1<>R2, P1-P2, P1>P1 (self-loop), x2 for units, :label for a custom label, ~ for dashed, or R1=3 for 3 instances.`;
      return;
    }
    const a = m[1].toUpperCase(), b = m[3].toUpperCase();
    const dir = m[2] === '>' ? 'ab' : m[2] === '<' ? 'ba' : m[2] === '<>' ? 'both' : 'none';
    let units: number | null | undefined = m[4] == null ? undefined : +m[4];
    if (units === 0) units = null;
    let kind: string | null = null, label = '';
    if (m[5] != null) {
      const raw = m[5].toLowerCase();
      if (raw === 'alloc' || raw === 'allocation') kind = 'alloc';
      else if (raw === 'request') kind = 'request';
      else { kind = 'custom'; try { label = raw === 'link' ? '' : decodeURIComponent(m[5]); } catch { label = m[5]; } }
    }
    if (!kind) {
      const from = dir === 'ba' ? b : a, to = dir === 'ba' ? a : b;
      if ((dir === 'ab' || dir === 'ba') && a !== b && from[0] === 'R' && to[0] === 'P') kind = 'alloc';
      else if ((dir === 'ab' || dir === 'ba') && a !== b && from[0] === 'P' && to[0] === 'R') kind = 'request';
      else kind = 'custom';
    }
    if (units === undefined) units = kind === 'custom' ? null : 1;
    const style = m[6] === '~' ? 'dashed' : m[6] === '=' ? 'solid' : kind === 'request' ? 'dashed' : 'solid';
    edges.push({ id: edges.length + 1, a, b, dir: dir as RgEdge['dir'], kind, label, style: style as RgEdge['style'], units });
    nodes.add(a); nodes.add(b);
  });
  const sortIds = (x: string, y: string) => x[0] === y[0] ? +x.slice(1) - +y.slice(1) : x[0] < y[0] ? -1 : 1;
  return { edges, nodes: [...nodes].sort(sortIds), inst, err };
}

interface Draft { dir: string; kind: string; label: string; style: string; units: number | null; reason?: string }

export default function ResourceGraphModule({ state, setState }: { state: RgState; setState: (s: RgState) => void }) {
  const [tool, setTool] = useState<Tool>('move');
  const [msg, setMsg] = useState(HINTS.move);
  const [focus, setFocus] = useState<string | null>(null);
  const [build, setBuild] = useState<{ a: string; b: string; draft: Draft } | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [showSuggest, setShowSuggest] = useState(false);
  const [selNode, setSelNode] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [instEdit, setInstEdit] = useState('1');
  const [zoom, setZoom] = useState(1);
  const [clearArm, setClearArm] = useState(false);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [det, setDet] = useState<ReturnType<typeof rgDetect> | null>(null);
  const undoStack = useRef<RgState[]>([]);
  const redoStack = useRef<RgState[]>([]);
  const [, force] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    deadlockDetect(state.nodes, state.inst, state.edges).then(r => {
      if (!live) return;
      const local = rgDetect(state.nodes, state.inst, state.edges);
      setDet({ ...local, dead: r.data.dead, order: r.data.order, waiting: r.data.waiting, cycle: r.data.cycle, avail: r.data.avail, over: r.data.over });
    });
    return () => { live = false; };
  }, [state.nodes, state.inst, state.edges]);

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

  const nameOf = (id: string) => state.names[id] ? `${state.names[id]} (${id})` : id;
  const W = 900, H = 460;
  const px = (id: string) => {
    const p = state.pos[id] || { x: 0.5, y: 0.5 };
    return { x: p.x * W, y: p.y * H };
  };
  const svgPoint = (e: React.PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };
  const layoutPos = (id: string, nodes: string[]) => {
    const procs = nodes.filter(x => x[0] === 'P'), res = nodes.filter(x => x[0] === 'R');
    if (id[0] === 'P') return { x: 0.22, y: (procs.indexOf(id) + 1) / (procs.length + 1) };
    return { x: 0.78, y: (res.indexOf(id) + 1) / (res.length + 1) };
  };

  const addNode = (type: 'P' | 'R', pos?: { x: number; y: number }) => {
    push();
    const id = type + (type === 'P' ? state.nextP : state.nextR);
    const nodes = [...state.nodes, id];
    setState({
      ...state, nodes,
      inst: type === 'R' ? { ...state.inst, [id]: 1 } : state.inst,
      pos: { ...state.pos, [id]: pos || layoutPos(id, nodes) },
      nextP: type === 'P' ? state.nextP + 1 : state.nextP,
      nextR: type === 'R' ? state.nextR + 1 : state.nextR,
    });
    setMsg(`${id} added. Click it to see every connection you can build.`);
  };
  const deleteNode = (id: string) => {
    push();
    const pos = { ...state.pos }; delete pos[id];
    const names = { ...state.names }; delete names[id];
    const inst = { ...state.inst }; delete inst[id];
    setState({
      ...state, nodes: state.nodes.filter(x => x !== id),
      edges: state.edges.filter(e => e.a !== id && e.b !== id), pos, names, inst,
    });
    setFocus(null); setSelNode(null);
  };

  const openBuild = (a: string, b: string) => {
    const draft = rgSmartDefault(a, b, state) as Draft;
    setBuild({ a, b, draft });
    setEditId(null);
    setFocus(null);
  };
  const applyDraft = () => {
    if (!build) return;
    push();
    const { a, b, draft } = build;
    const edge: RgEdge = {
      id: editId ?? state.nextEdge, a, b,
      dir: draft.dir as RgEdge['dir'], kind: draft.kind, label: draft.label || '',
      style: draft.style as RgEdge['style'], units: draft.units,
    };
    setState({
      ...state,
      edges: editId != null ? state.edges.map(e => e.id === editId ? edge : e) : [...state.edges, edge],
      nextEdge: editId != null ? state.nextEdge : state.nextEdge + 1,
    });
    setMsg(rgEdgeText(edge, state.names) + ' built. ' + rgPreview(draft, a, b, state, editId).text);
    setBuild(null); setEditId(null);
  };

  const onNodeTap = (id: string) => {
    if (tool === 'delete') { deleteNode(id); return; }
    if (build) return;
    if (focus && focus !== id) { openBuild(focus, id); return; }
    if (focus === id) { openBuild(id, id); return; }
    setFocus(id);
    setSelNode(id);
    setRename(state.names[id] || '');
    if (id[0] === 'R') setInstEdit(String(state.inst[id] ?? 1));
    setShowSuggest(false);
  };

  const suggestions = useMemo(() => showSuggest ? rgSuggestions(state) : [], [showSuggest, state]);
  const fixes = useMemo(() => showSuggest ? rgFixOptions(state) : [], [showSuggest, state]);
  const preview = build ? rgPreview(build.draft, build.a, build.b, state, editId) : null;
  const visualNote = det && det.visualEdges
    ? ` ${det.visualEdges} general connection(s) are visual only for deadlock checking.` : '';

  const edgeGeom = (e: RgEdge, idx: number) => {
    const a = px(e.a), b = px(e.b);
    if (e.a === e.b) {
      return { path: `M ${a.x + 15} ${a.y - 15} C ${a.x + 52} ${a.y - 62}, ${a.x - 52} ${a.y - 62}, ${a.x - 15} ${a.y - 15}`, lx: a.x, ly: a.y - 66 };
    }
    const dup = state.edges.filter(x => (x.a === e.a && x.b === e.b) || (x.a === e.b && x.b === e.a));
    const k = dup.findIndex(x => x.id === e.id) - (dup.length - 1) / 2;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const bend = k * 34;
    const cx = mx - dy / len * bend, cy = my + dx / len * bend;
    void idx;
    return { path: `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`, lx: cx, ly: cy - 4 };
  };

  return (
    <div>
      <div className="card">
        <h2>Draw your resource graph</h2>
        <p className="mu" style={{ margin: '0 0 8px' }}>Connection building is <b>fully general</b>: click any node and every process and resource is listed together, plus a self-loop — nothing is filtered or disabled. Any pair, duplicates and self-loops can connect, with your choice of direction, type/label, style and units. Smart suggestions prefill the sensible choice with a reason and a live consequence preview; override them freely. Only standard Allocation R → P and Request P → R count for deadlock detection.</p>
        <div className="btools" role="toolbar" aria-label="Graph drawing tools">
          {([['move', '✥ Move'], ['process', '+ Process'], ['resource', '+ Resource'], ['connect', 'Connect'], ['delete', 'Delete']] as [Tool, string][]).map(([t, label]) => (
            <button key={t} type="button" className={tool === t ? 'on' : ''} aria-pressed={tool === t}
              onClick={() => { setTool(t); setClearArm(false); setMsg(HINTS[t]); }}>{label}</button>
          ))}
          <button type="button" className={clearArm ? 'arm' : ''} onClick={() => {
            if (!clearArm) { setClearArm(true); setMsg('Clear drawing removes every node and connection. Tap “Tap again to clear all” to confirm.'); return; }
            setClearArm(false); push();
            setState({ nodes: [], inst: {}, edges: [], pos: {}, names: {}, nextP: 1, nextR: 1, nextEdge: 1 });
            setFocus(null); setBuild(null);
            setMsg('Drawing cleared. Add a process and a resource to start your graph.');
          }}>{clearArm ? 'Tap again to clear all' : 'Clear drawing'}</button>
          <button type="button" onClick={() => { setShowSuggest(true); setFocus(null); setBuild(null); }}>Suggest next</button>
          <button type="button" disabled={!undoStack.current.length} onClick={undo}>Undo</button>
          <button type="button" disabled={!redoStack.current.length} onClick={redo}>Redo</button>
          <button type="button" onClick={() => setZoom(z => Math.min(2.5, z * 1.2))}>Zoom +</button>
          <button type="button" onClick={() => setZoom(z => Math.max(0.4, z / 1.2))}>Zoom −</button>
          <button type="button" onClick={() => setZoom(1)}>Reset view</button>
          <button type="button" onClick={() => {
            push();
            const pos: Record<string, { x: number; y: number }> = {};
            state.nodes.forEach(id => { pos[id] = layoutPos(id, state.nodes); });
            setState({ ...state, pos });
          }}>Auto-layout</button>
          <button type="button" onClick={() => svgRef.current && downloadSvgAsPng(svgRef.current, 'schedulux-resource-graph.png')}>Export PNG</button>
          <button type="button" onClick={() => svgRef.current && downloadText(new XMLSerializer().serializeToString(svgRef.current), 'schedulux-resource-graph.svg', 'image/svg+xml')}>Export SVG</button>
        </div>
        <Msg text={msg} />
        <div style={{ overflow: 'auto' }}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Resource graph drawing"
            style={{ width: `${zoom * 100}%`, minWidth: 320, height: 'auto', touchAction: 'none' }}
            onPointerDown={e => {
              if (tool !== 'process' && tool !== 'resource') return;
              addNode(tool === 'process' ? 'P' : 'R', svgPoint(e));
            }}
            onPointerMove={e => {
              if (!dragRef.current || tool !== 'move') return;
              const p = svgPoint(e);
              setState({
                ...state,
                pos: { ...state.pos, [dragRef.current]: { x: Math.min(0.95, Math.max(0.05, p.x)), y: Math.min(0.9, Math.max(0.1, p.y)) } },
              });
            }}
            onPointerUp={() => { dragRef.current = null; }}>
            <defs>
              <marker id="rg-arrow" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill="context-stroke" />
              </marker>
            </defs>
            {state.edges.map((e, idx) => {
              const g = edgeGeom(e, idx);
              const hot = det?.dead.some(p => { const s = rgStd(e); return s && s.p === p; });
              const color = hot ? 'var(--err)' : e.kind === 'alloc' ? 'var(--ac)' : e.kind === 'request' ? 'var(--warn)' : 'var(--vi)';
              return (
                <g key={e.id} style={{ cursor: 'pointer' }} onClick={() => {
                  if (tool === 'delete') {
                    push();
                    setState({ ...state, edges: state.edges.filter(x => x.id !== e.id) });
                    return;
                  }
                  setBuild({ a: e.a, b: e.b, draft: { dir: e.dir, kind: e.kind, label: e.label, style: e.style, units: e.units } });
                  setEditId(e.id); setFocus(null);
                }}>
                  <path d={g.path} fill="none" strokeWidth={2.2}
                    strokeDasharray={e.style === 'dashed' ? '6 5' : undefined}
                    style={{ stroke: color }}
                    markerEnd={e.dir === 'ab' || e.dir === 'both' ? 'url(#rg-arrow)' : undefined}
                    markerStart={e.dir === 'ba' || e.dir === 'both' ? 'url(#rg-arrow)' : undefined} />
                  <text x={g.lx} y={g.ly} textAnchor="middle" fontSize={12} fontWeight={600}
                    style={{ fill: 'var(--tx)', stroke: 'var(--card)', strokeWidth: 4, paintOrder: 'stroke' }}>
                    {e.kind === 'custom' ? (e.label || 'Link') : ''}{e.units != null ? (e.kind === 'custom' && e.label ? ' ×' : '×') + e.units : ''}
                  </text>
                </g>
              );
            })}
            {state.nodes.map(id => {
              const p = px(id), dead = det?.dead.includes(id);
              const common = {
                tabIndex: 0, role: 'button' as const,
                'aria-label': `${id[0] === 'P' ? 'Process' : 'Resource'} ${nameOf(id)}${dead ? ', deadlocked' : ''}`,
                style: { cursor: 'pointer' },
                onPointerDown: (e: React.PointerEvent) => {
                  e.stopPropagation();
                  if (tool === 'move') { push(); dragRef.current = id; }
                },
                onClick: () => onNodeTap(id),
              };
              return id[0] === 'P' ? (
                <g key={id} {...common}>
                  <circle cx={p.x} cy={p.y} r={27} strokeWidth={focus === id ? 4 : 2}
                    style={{ fill: 'var(--card)', stroke: dead ? 'var(--err)' : focus === id ? 'var(--ac)' : 'var(--bd)' }} />
                  <text x={p.x} y={p.y + 5} textAnchor="middle" fontWeight={700} style={{ fill: 'var(--tx)' }}>{state.names[id] || id}</text>
                  {dead && <text x={p.x} y={p.y - 34} textAnchor="middle" fontSize={11} fontWeight={700}
                    style={{ fill: 'var(--err)', stroke: 'var(--card)', strokeWidth: 4, paintOrder: 'stroke' }}>deadlocked</text>}
                </g>
              ) : (
                <g key={id} {...common}>
                  <rect x={p.x - 27} y={p.y - 27} width={54} height={54} rx={8} strokeWidth={focus === id ? 4 : 2}
                    style={{ fill: 'var(--card)', stroke: focus === id ? 'var(--ac)' : 'var(--bd)' }} />
                  <text x={p.x} y={p.y + 5} textAnchor="middle" fontWeight={700} style={{ fill: 'var(--tx)' }}>{state.names[id] || id}</text>
                  <text x={p.x} y={p.y + 46} textAnchor="middle" fontSize={12} style={{ fill: 'var(--mu)' }}>
                    {state.inst[id] ?? 1} instance(s), {Math.max(0, det?.avail[id] ?? 0)} free
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {focus && !build && (
          <div className="card" style={{ marginTop: 10 }}>
            <h3>Connect {nameOf(focus)} — choose any node</h3>
            <p className="mu" style={{ margin: 0 }}>Every node is listed: processes and resources together, plus a self-loop. Nothing is filtered or disabled — existing connections, full resources and duplicates are all fine. Or click the second node on the canvas.</p>
            <div className="enroll">
              <button type="button" onClick={() => { setShowSuggest(true); setFocus(null); }}>Suggest next</button>
              <button type="button" onClick={() => setFocus(null)}>Close</button>
            </div>
            {[focus, ...state.nodes.filter(id => id !== focus)].map(id => {
              const rel = id === focus
                ? state.edges.filter(e => e.a === id && e.b === id)
                : rgBetween(state, focus, id);
              const info = id[0] === 'P' ? 'Process'
                : `Resource · ${state.inst[id] ?? 1} instance(s), ${Math.max(0, det?.avail[id] ?? 0)} free${(det?.avail[id] ?? 0) < 0 ? ' (over-allocated, still connectable)' : ''}`;
              return (
                <div className="rgrow" key={id}>
                  <span className="who">{nameOf(id)}</span>
                  <span className="state">{info} · {rel.length
                    ? `${rel.length} connection(s) already ${id === focus ? 'as self-loop' : 'between them'} — duplicates allowed`
                    : 'no connection yet'}</span>
                  <button type="button" onClick={() => openBuild(focus, id)}>
                    {id === focus ? `Self-loop on ${id}` : `Connect ${focus} — ${id}`}
                  </button>
                </div>
              );
            })}
            {selNode === focus && (
              <div className="enroll" style={{ marginTop: 10 }}>
                <div className="fld wide"><label>Custom name for {focus} (blank = default)</label>
                  <input maxLength={24} value={rename} onChange={e => setRename(e.target.value)} /></div>
                <button type="button" onClick={() => {
                  push();
                  const names = { ...state.names };
                  if (rename.trim()) names[focus] = rename.trim().slice(0, 24); else delete names[focus];
                  setState({ ...state, names });
                }}>Apply name</button>
                {focus[0] === 'R' && (
                  <>
                    <div className="fld"><label>Instances of {focus}</label>
                      <input type="number" min={0} max={99} value={instEdit} onChange={e => setInstEdit(e.target.value)} /></div>
                    <button type="button" className="p" onClick={() => {
                      const v = Number(instEdit);
                      if (!Number.isInteger(v) || v < 0 || v > 99) { setMsg('Instances must be a whole number from 0 to 99.'); return; }
                      push();
                      setState({ ...state, inst: { ...state.inst, [focus]: v } });
                      setMsg(`${focus} now has ${v} instance(s). The deadlock result updated.`);
                    }}>Apply instances</button>
                  </>
                )}
                <button type="button" onClick={() => deleteNode(focus)}>Delete {focus}</button>
              </div>
            )}
          </div>
        )}

        {build && (
          <div className="card" style={{ marginTop: 10 }}>
            <h3>{editId != null ? 'Edit connection' : 'Build connection'} {build.a} — {build.b}</h3>
            {build.draft.reason && <p className="mu" style={{ margin: 0 }}><b>Suggested:</b> {build.draft.reason}</p>}
            <div className="enroll">
              <div className="fld"><label>Direction</label>
                <select value={build.draft.dir} onChange={e => setBuild({ ...build, draft: { ...build.draft, dir: e.target.value } })}>
                  <option value="ab">{build.a} → {build.b}</option>
                  <option value="ba">{build.b} → {build.a}</option>
                  <option value="both">Both directions ↔</option>
                  <option value="none">Undirected —</option>
                </select></div>
              <div className="fld"><label>Type</label>
                <select value={build.draft.kind} onChange={e => {
                  const kind = e.target.value;
                  setBuild({
                    ...build,
                    draft: {
                      ...build.draft, kind,
                      style: kind === 'request' ? 'dashed' : kind === 'alloc' ? 'solid' : build.draft.style,
                      units: build.draft.units ?? (kind === 'custom' ? null : 1),
                    },
                  });
                }}>
                  <option value="alloc">Allocation (R → P)</option>
                  <option value="request">Request (P → R)</option>
                  <option value="custom">Custom label</option>
                </select></div>
              {build.draft.kind === 'custom' && (
                <div className="fld"><label>Label</label>
                  <input maxLength={40} value={build.draft.label}
                    onChange={e => setBuild({ ...build, draft: { ...build.draft, label: e.target.value } })} /></div>
              )}
              <div className="fld"><label>Style</label>
                <select value={build.draft.style} onChange={e => setBuild({ ...build, draft: { ...build.draft, style: e.target.value } })}>
                  <option value="solid">Solid</option>
                  <option value="dashed">Dashed</option>
                </select></div>
              <div className="fld"><label>Units (blank = none)</label>
                <input type="number" min={0} max={99} value={build.draft.units ?? ''}
                  onChange={e => setBuild({
                    ...build,
                    draft: { ...build.draft, units: e.target.value === '' ? null : Math.max(0, +e.target.value || 0) },
                  })} /></div>
              <button type="button" className="p" onClick={applyDraft}>{editId != null ? 'Save connection' : 'Build connection'}</button>
              {editId != null && (
                <button type="button" onClick={() => {
                  push();
                  setState({ ...state, edges: state.edges.filter(e => e.id !== editId) });
                  setBuild(null); setEditId(null);
                }}>Delete connection</button>
              )}
              <button type="button" onClick={() => { setBuild(null); setEditId(null); }}>Cancel</button>
            </div>
            {preview && <p className="mu" style={{ margin: '8px 0 0' }}><b>Preview:</b> {preview.text}</p>}
          </div>
        )}

        {showSuggest && (
          <div className="card" style={{ marginTop: 10 }}>
            <h3>Smart suggestions</h3>
            <p className="mu" style={{ margin: 0 }}>Ranked by what helps most right now. One tap applies; Customize opens the full form. Ignoring them costs nothing — click any node freely, nothing is blocked.</p>
            {fixes.length > 0 && (
              <div className="rgsug rgfix">
                <b>Deadlock fix: {fixes[0].label}</b>
                <p className="mu" style={{ margin: '2px 0' }}>{fixes[0].reason}</p>
                <div className="enroll">
                  <button type="button" className="p" onClick={() => {
                    push();
                    const f = fixes[0];
                    if (f.action === 'instance') setState({ ...state, inst: { ...state.inst, [f.r]: (state.inst[f.r] ?? 1) + 1 } });
                    else setState({ ...state, edges: state.edges.filter(e => e.id !== f.edgeId) });
                    setMsg('Fix applied: ' + f.label + '.');
                  }}>Apply fix</button>
                </div>
              </div>
            )}
            {!state.nodes.length
              ? <p className="mu">Add a process or resource first, then suggestions will appear here.</p>
              : !suggestions.length && <p className="mu">No suggestion stands out — the graph is well connected. Connect any pair you like.</p>}
            {suggestions.map((g: any, i: number) => (
              <div className="rgsug" key={i}>
                <b>{i + 1}. {rgEdgeText({ id: -1, a: g.a, b: g.b, ...g.draft }, state.names)}</b>
                <p className="mu" style={{ margin: '2px 0' }}>{g.reason}</p>
                <p className="mu" style={{ margin: '2px 0' }}><b>Preview:</b> {g.preview}</p>
                <div className="enroll">
                  <button type="button" className="p" onClick={() => {
                    push();
                    const edge: RgEdge = { id: state.nextEdge, a: g.a, b: g.b, dir: g.draft.dir, kind: g.draft.kind, label: g.draft.label || '', style: g.draft.style, units: g.draft.units };
                    setState({ ...state, edges: [...state.edges, edge], nextEdge: state.nextEdge + 1 });
                    setMsg(rgEdgeText(edge, state.names) + ' built.');
                  }}>Apply suggestion {i + 1}</button>
                  <button type="button" onClick={() => { setBuild({ a: g.a, b: g.b, draft: g.draft }); setEditId(null); setShowSuggest(false); }}>Customize</button>
                </div>
              </div>
            ))}
            <div className="enroll"><button type="button" onClick={() => setShowSuggest(false)}>Close suggestions</button></div>
          </div>
        )}
      </div>

      {det && (
        det.dead.length ? (
          <div className="card flt"><b>Deadlock.</b> Deadlocked process(es): <b>{det.dead.join(', ')}</b>.{det.cycle ? ` Cycle: ${[...det.cycle, det.cycle[0]].join(' → ')}.` : ' Each one waits for a resource held by another deadlocked process.'} Even after every process that can finish releases its resources, these still cannot get what they request — so they wait forever. Tap <b>Suggest next</b> for a one-tap fix, or change any connection yourself.{visualNote}</div>
        ) : (
          <div className="card hit"><b>No deadlock.</b>{det.cycle ? ` A cycle exists (${[...det.cycle, det.cycle[0]].join(' → ')}), but a free instance remains, so every process can still finish.` : ' Every process can finish in some order.'}
            {det.waiting.length ? ` ${det.waiting.join(', ')} ${det.waiting.length === 1 ? 'is' : 'are'} waiting right now, but not deadlocked — the resources ${det.waiting.length === 1 ? 'it needs' : 'they need'} will be released.` : ''}
            {det.over.length ? ` Over-allocation: ${det.over.map(o => `${o.resource} has ${o.total} instance(s) but ${o.allocated} allocated`).join('; ')} — flagged, not blocked.` : ''}
            {visualNote}</div>
        )
      )}

      <div className="card">
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Typed edges (text form)</summary>
          <div className="enroll" style={{ marginTop: 10 }}>
            <div className="fld"><label>From (P or R + number)</label>
              <input value={fromText} placeholder="From" maxLength={6} onChange={e => setFromText(e.target.value)} /></div>
            <div className="fld"><label>To (P or R + number)</label>
              <input value={toText} placeholder="To" maxLength={6} onChange={e => setToText(e.target.value)} /></div>
            <button className="p" onClick={() => {
              const from = fromText.trim().toUpperCase(), to = toText.trim().toUpperCase();
              if (!/^[PR]\d+$/.test(from) || !/^[PR]\d+$/.test(to)) {
                setMsg('Each end must be a process or resource with a number, like P1 or R2. Any pair is allowed, including the same node twice.');
                return;
              }
              push();
              const nodes = [...state.nodes];
              const pos = { ...state.pos }, inst = { ...state.inst };
              let { nextP, nextR } = state;
              [from, to].forEach(id => {
                if (!nodes.includes(id)) {
                  nodes.push(id);
                  pos[id] = layoutPos(id, nodes);
                  if (id[0] === 'R') inst[id] = 1;
                  if (id[0] === 'P') nextP = Math.max(nextP, +id.slice(1) + 1);
                  else nextR = Math.max(nextR, +id.slice(1) + 1);
                }
              });
              const smart = rgSmartDefault(from, to, { ...state, nodes, inst }) as Draft;
              const draft: Draft = { ...smart, dir: 'ab' };
              if (from !== to && from[0] !== to[0]) {
                draft.kind = from[0] === 'R' ? 'alloc' : 'request';
                draft.label = '';
                draft.style = draft.kind === 'alloc' ? 'solid' : 'dashed';
              }
              const edge: RgEdge = {
                id: state.nextEdge, a: from, b: to, dir: 'ab', kind: draft.kind,
                label: draft.label || '', style: draft.style as RgEdge['style'], units: draft.units,
              };
              setState({ ...state, nodes, pos, inst, nextP, nextR, edges: [...state.edges, edge], nextEdge: state.nextEdge + 1 });
              setMsg('Connection added: ' + rgEdgeText(edge, state.names) + '.');
              setFromText(''); setToText('');
            }}>+ Add edge</button>
          </div>
          <div className="enroll">
            <div className="fld wide">
              <label>All edges: P1&gt;R1 request, R1&gt;P1 allocation, P1&gt;P2 / R1&gt;R2 general, P1&lt;&gt;P2 both directions, P1-P2 undirected, P1&gt;P1 self-loop, x2 units (x0 = no units), :label custom label, ~ dashed, R1=3 instances, a lone P3/R3 is an unconnected node. Duplicates allowed.</label>
              <input value={rgToText(state)} placeholder="Type your edges here" aria-label="Graph edges"
                onChange={e => {
                  const parsed = parseRgText(e.target.value);
                  if (parsed.err) { setMsg(parsed.err); return; }
                  const pos = { ...state.pos };
                  parsed.nodes.forEach(id => { if (!pos[id]) pos[id] = layoutPos(id, parsed.nodes); });
                  setState({
                    ...state, nodes: parsed.nodes, inst: parsed.inst,
                    edges: parsed.edges, pos,
                    nextEdge: parsed.edges.length + 1,
                    nextP: Math.max(1, ...parsed.nodes.filter(x => x[0] === 'P').map(x => +x.slice(1) + 1)),
                    nextR: Math.max(1, ...parsed.nodes.filter(x => x[0] === 'R').map(x => +x.slice(1) + 1)),
                  });
                }} />
            </div>
          </div>
          <div className="chips" aria-label="Your edges">
            {state.edges.map(e => (
              <span className="echip" key={e.id}>
                <button type="button" style={{ color: 'var(--tx)' }} aria-label={`Edit connection ${rgEdgeText(e, state.names)}`}
                  onClick={() => { setBuild({ a: e.a, b: e.b, draft: { dir: e.dir, kind: e.kind, label: e.label, style: e.style, units: e.units } }); setEditId(e.id); }}>
                  {rgEdgeText(e, state.names)}
                </button>
                <button type="button" aria-label={`Remove connection ${rgEdgeText(e, state.names)}`}
                  onClick={() => { push(); setState({ ...state, edges: state.edges.filter(x => x.id !== e.id) }); }}>✕</button>
              </span>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
