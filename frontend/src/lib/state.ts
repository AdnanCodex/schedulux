/* Schedulux - Shared application state types and loaded examples. */
import type { CpuProcess, RgEdge } from './algorithms';

export interface BankerState {
  allocation: number[][]; max: number[][]; available: number[];
  names: { p: (string | undefined)[]; r: (string | undefined)[] };
  pos: { p: { x: number; y: number }[]; r: { x: number; y: number }[] };
  general: RgEdge[];
}
export interface RgState {
  nodes: string[]; inst: Record<string, number>; edges: RgEdge[];
  pos: Record<string, { x: number; y: number }>; names: Record<string, string>;
  nextP: number; nextR: number; nextEdge: number;
}
export interface AppState {
  cpuProcs: CpuProcess[];
  banker: BankerState;
  rg: RgState;
}

export const TEXTBOOK: CpuProcess[] = [
  { name: 'P1', arrival: 0, burst: 5, priority: 2, queue: 1 },
  { name: 'P2', arrival: 1, burst: 3, priority: 1, queue: 0 },
  { name: 'P3', arrival: 2, burst: 8, priority: 4, queue: 2 },
  { name: 'P4', arrival: 3, burst: 6, priority: 3, queue: 1 },
];

export function defaultBanker(): BankerState {
  const allocation = [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]];
  const max = [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]];
  return {
    allocation, max, available: [3, 3, 2],
    names: { p: [], r: [] },
    pos: {
      p: allocation.map((_, i) => ({ x: (i + 1) / (allocation.length + 1), y: 0.2 })),
      r: [0, 1, 2].map(j => ({ x: (j + 1) / 4, y: 0.76 })),
    },
    general: [],
  };
}

export function defaultRg(): RgState {
  const nodes = ['P1', 'P2', 'R1', 'R2'];
  const pos: Record<string, { x: number; y: number }> = {
    P1: { x: 0.22, y: 0.25 }, P2: { x: 0.22, y: 0.75 },
    R1: { x: 0.78, y: 0.25 }, R2: { x: 0.78, y: 0.75 },
  };
  const edges: RgEdge[] = [
    { id: 1, a: 'P1', b: 'R1', dir: 'ab', kind: 'request', label: '', style: 'dashed', units: 1 },
    { id: 2, a: 'R1', b: 'P2', dir: 'ab', kind: 'alloc', label: '', style: 'solid', units: 1 },
    { id: 3, a: 'P2', b: 'R2', dir: 'ab', kind: 'request', label: '', style: 'dashed', units: 1 },
    { id: 4, a: 'R2', b: 'P1', dir: 'ab', kind: 'alloc', label: '', style: 'solid', units: 1 },
  ];
  return { nodes, inst: { R1: 1, R2: 1 }, edges, pos, names: {}, nextP: 3, nextR: 3, nextEdge: 5 };
}

export function defaultState(): AppState {
  return { cpuProcs: TEXTBOOK.map(p => ({ ...p })), banker: defaultBanker(), rg: defaultRg() };
}

export function captureScenario(s: AppState) {
  return {
    app: 'schedulux', version: 2,
    cpu: { procs: s.cpuProcs },
    banker: { state: s.banker },
    rg: { state: s.rg },
  };
}

export function downloadText(text: string, filename: string, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadSvgAsPng(svg: SVGSVGElement, filename: string) {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(800, img.width * 2);
    canvas.height = Math.max(500, img.height * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#0E2340';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!blob) return;
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    }, 'image/png');
  };
  img.src = url;
}
