/* Schedulux - Backend API client.
   Compute actions try the FastAPI backend first and fall back to the local
   TypeScript algorithms when it is unreachable, so the static GitHub Pages
   demo keeps working fully offline. */
import {
  simulateCpu, pageSim, allocSim, diskSim, bankers, bankRequest, rgDetect,
  type CpuProcess, type CpuOptions, type CpuResult, type RgEdge,
} from './algorithms';

declare global {
  interface Window { SCHEDULUX_API?: string }
}

export function apiBase(): string {
  if (typeof window !== 'undefined') {
    if (window.SCHEDULUX_API) return window.SCHEDULUX_API.replace(/\/$/, '');
    try {
      const saved = localStorage.getItem('schedulux-api');
      if (saved) return saved.replace(/\/$/, '');
    } catch { /* storage unavailable */ }
  }
  return 'http://localhost:8000';
}

export type BackendState = 'checking' | 'connected' | 'offline';
let state: BackendState = 'checking';
const listeners = new Set<(s: BackendState) => void>();
export function backendState(): BackendState { return state; }
export function onBackendState(fn: (s: BackendState) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function setState(s: BackendState) {
  if (s === state) return;
  state = s;
  listeners.forEach(fn => fn(s));
}

async function postJSON<T>(path: string, body: unknown, timeoutMs = 2500): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiBase() + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = (await res.json()) as T;
    setState('connected');
    return data;
  } catch (e) {
    setState('offline');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBackend(): Promise<BackendState> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  try {
    const res = await fetch(apiBase() + '/health', { signal: ctrl.signal });
    setState(res.ok ? 'connected' : 'offline');
  } catch {
    setState('offline');
  } finally {
    clearTimeout(timer);
  }
  return state;
}

export interface Sourced<T> { data: T; source: 'backend' | 'local' }

export async function cpuSimulate(algo: string, procs: CpuProcess[], opts: CpuOptions): Promise<Sourced<CpuResult>> {
  try {
    const data = await postJSON<CpuResult>('/api/cpu/simulate', {
      algorithm: algo,
      processes: procs,
      quantum: opts.quantum ?? null,
      mlq_quanta: opts.mlqQuanta ?? null,
      mlfq_quanta: opts.mlfqQuanta ?? null,
      mlfq_boost: opts.mlfqBoost ?? null,
    });
    return { data, source: 'backend' };
  } catch {
    return { data: simulateCpu(algo, procs, opts), source: 'local' };
  }
}

export async function cpuCompare(procs: CpuProcess[], opts: CpuOptions) {
  const algos = ['fcfs', 'sjf', 'ljf', 'hrrn', 'srtf', 'lrtf', 'prio', 'priop', 'rr', 'mlq', 'mlfq'];
  try {
    const data = await postJSON<{ results: { algorithm: string; averages: CpuResult['averages']; context_switches: number }[] }>(
      '/api/cpu/compare', {
        processes: procs, quantum: opts.quantum ?? null,
        mlq_quanta: opts.mlqQuanta ?? null, mlfq_quanta: opts.mlfqQuanta ?? null,
        mlfq_boost: opts.mlfqBoost ?? null,
      });
    return { data: data.results, source: 'backend' as const };
  } catch {
    return {
      data: algos.map(a => {
        const r = simulateCpu(a, procs, opts);
        return { algorithm: a, averages: r.averages, context_switches: r.context_switches };
      }),
      source: 'local' as const,
    };
  }
}

export async function pageReplacement(algo: string, refs: string[], frames: number) {
  try {
    const data = await postJSON<{ steps: { page: string; frames: string[]; hit: boolean; slot: number }[]; faults: number; comparison: Record<string, number> }>(
      '/api/memory/page-replacement', { algorithm: algo, references: refs, frames });
    return { data, source: 'backend' as const };
  } catch {
    const r = pageSim(algo, refs, frames);
    const comparison: Record<string, number> = {};
    ['fifo', 'lru', 'opt', 'lfu', 'clock'].forEach(a => { comparison[a] = pageSim(a, refs, frames).faults; });
    return { data: { steps: r.steps, faults: r.faults, comparison }, source: 'local' as const };
  }
}

export async function allocation(algo: string, blocks: number[], processes: number[]) {
  try {
    const data = await postJSON<{ free: number[]; allocation: (number | null)[]; block_processes: number[][]; comparison: Record<string, number> }>(
      '/api/memory/allocation', { algorithm: algo, blocks, processes });
    return {
      data: { free: data.free, allocation: data.allocation.map(x => x == null ? -1 : x), blockProcesses: data.block_processes, comparison: data.comparison },
      source: 'backend' as const,
    };
  } catch {
    const r = allocSim(algo, blocks, processes);
    const comparison: Record<string, number> = {};
    ['first', 'best', 'worst', 'next'].forEach(a => {
      comparison[a] = allocSim(a, blocks, processes).allocation.filter(j => j >= 0).length;
    });
    return { data: { ...r, comparison }, source: 'local' as const };
  }
}

export async function diskSimulate(algo: string, requests: number[], head: number, size: number, direction: string) {
  try {
    const data = await postJSON<{ path: number[]; total: number; comparison: Record<string, number> }>(
      '/api/disk/simulate', { algorithm: algo, requests, head, size, direction });
    return { data, source: 'backend' as const };
  } catch {
    const r = diskSim(algo, requests, head, size, direction);
    const comparison: Record<string, number> = {};
    ['fcfs', 'sstf', 'scan', 'cscan', 'look', 'clook'].forEach(a => {
      comparison[a] = diskSim(a, requests, head, size, direction).total;
    });
    return { data: { ...r, comparison }, source: 'local' as const };
  }
}

export async function bankersSafety(alloc: number[][], max: number[][], avail: number[]) {
  try {
    const data = await postJSON<{
      need: number[][]; safe: boolean; sequence: number[];
      steps: { process: number; work: number[]; need: number[]; after: number[] }[];
      stuck: number[]; work: number[];
    }>('/api/bankers/safety', { allocation: alloc, max, available: avail });
    return { data, source: 'backend' as const };
  } catch {
    return { data: bankers(alloc, max, avail), source: 'local' as const };
  }
}

export async function bankersRequest(alloc: number[][], max: number[][], avail: number[], process: number, request: number[]) {
  try {
    const data = await postJSON<{
      granted: boolean; reason: string;
      allocation: number[][] | null; available: number[] | null; sequence: number[] | null;
    }>('/api/bankers/request', { allocation: alloc, max, available: avail, process, request });
    return { data, source: 'backend' as const };
  } catch {
    return { data: bankRequest(alloc, max, avail, process, request), source: 'local' as const };
  }
}

export async function deadlockDetect(nodes: string[], instances: Record<string, number>, edges: RgEdge[]) {
  try {
    const data = await postJSON<{
      deadlocked: string[]; order: string[]; waiting: string[]; cycle: string[] | null;
      available: Record<string, number>;
      over_allocated: { resource: string; allocated: number; total: number }[];
      standard_edges: number; visual_edges: number;
    }>('/api/deadlock/detect', {
      nodes, instances,
      edges: edges.map(e => ({ a: e.a, b: e.b, dir: e.dir, kind: e.kind, label: e.label, units: e.units })),
    });
    return {
      data: {
        dead: data.deadlocked, order: data.order, waiting: data.waiting, cycle: data.cycle,
        avail: data.available, over: data.over_allocated,
        standardEdges: data.standard_edges, visualEdges: data.visual_edges,
      },
      source: 'backend' as const,
    };
  } catch {
    const d = rgDetect(nodes, instances, edges);
    return {
      data: {
        dead: d.dead, order: d.order, waiting: d.waiting, cycle: d.cycle, avail: d.avail,
        over: d.over, standardEdges: d.standardEdges, visualEdges: d.visualEdges,
      },
      source: 'local' as const,
    };
  }
}
