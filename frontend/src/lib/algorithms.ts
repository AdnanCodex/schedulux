/* Schedulux - Local fallback algorithms (TypeScript port of the original
   simulator logic). Used when the FastAPI backend is not reachable, so the
   GitHub Pages demo keeps working fully offline. The backend implements the
   same algorithms in Python; results are identical. */

export interface CpuProcess { name: string; arrival: number; burst: number; priority: number; queue: number }
export interface CpuTrace { queue: number[]; run: number; why: string; remaining: number[] }
export interface CpuResult {
  algorithm: string; timeline: number[]; trace: CpuTrace[];
  processes: { name: string; completion: number; turnaround: number; waiting: number; response: number }[];
  averages: { waiting: number; turnaround: number; response: number };
  context_switches: number; cpu_utilization: number; throughput: number;
}
export interface CpuOptions { quantum?: number; mlqQuanta?: [number, number]; mlfqQuanta?: [number, number, number]; mlfqBoost?: number }

export const CPU_NAMES: Record<string, string> = {
  fcfs: 'FCFS', sjf: 'SJF (non-preemptive)', ljf: 'LJF (non-preemptive)', hrrn: 'HRRN (non-preemptive)',
  srtf: 'SRTF (preemptive SJF)', lrtf: 'LRTF (preemptive LJF)', prio: 'Priority (non-preemptive)',
  priop: 'Priority (preemptive)', rr: 'Round Robin', mlq: 'MLQ (Multilevel Queue)', mlfq: 'MLFQ (Multilevel Feedback Queue)',
};
export const CPU_WHY: Record<string, string> = {
  ljf: 'Long jobs first makes short jobs wait, so averages are usually poor.',
  lrtf: 'Keeps all processes progressing evenly, but average times are usually poor.',
  hrrn: 'Balances short jobs and long waits, so it avoids starvation.',
  fcfs: 'Fair by arrival order and no starvation.',
  sjf: 'Short jobs go first, but long jobs can wait.',
  srtf: 'Optimal for waiting time, but can starve long jobs and switches often.',
  prio: 'Follows your priorities; low-priority jobs may starve.',
  priop: 'Follows your priorities and preempts at once; low-priority jobs may starve.',
  rr: 'Keeps response time low at the cost of more context switches.',
  mlq: 'Strict queue priority keeps system and interactive work responsive, but batch work can starve while higher queues stay busy.',
  mlfq: 'Short jobs finish in the top queue and long jobs sink, so response stays good without knowing burst times in advance; the periodic boost prevents starvation.',
};
const QNAMES = ['Q0 System', 'Q1 Interactive', 'Q2 Batch'];
const queueOf = (x: CpuProcess) => ([0, 1, 2].includes(x.queue) ? x.queue : 1);

export function simulateCpu(algo: string, procs: CpuProcess[], opts: CpuOptions = {}): CpuResult {
  const Q = opts.quantum || 1, n = procs.length;
  const mlqQ = opts.mlfqQuanta && opts.mlqQuanta ? opts.mlqQuanta : (opts.mlqQuanta || [2, 4]);
  const mlfqQ = opts.mlfqQuanta || [2, 4, 8];
  const mlfqBoost = opts.mlfqBoost ?? 20;
  const pname = (i: number) => procs[i]?.name || 'P' + (i + 1);
  const rem = procs.map(x => x.burst), ct = Array(n).fill(0), first = Array(n).fill(-1);
  const tl: number[] = [], tr: CpuTrace[] = [];
  if (!n) return { algorithm: algo, timeline: [], trace: [], processes: [], averages: { waiting: 0, turnaround: 0, response: 0 }, context_switches: 0, cpu_utilization: 0, throughput: 0 };
  const lim = procs.reduce((s, x) => s + x.burst, Math.max(...procs.map(x => x.arrival))) + 2;
  let t = 0, done = 0, c = -1;
  const queue: number[] = [], added = Array(n).fill(false);
  const idle = () => { tr.push({ queue: [], run: -1, why: 'CPU idle: no process has arrived yet.', remaining: rem.slice() }); tl.push(-1); t++; };
  const arrive = () => procs.map((x, i) => i).filter(i => !added[i] && procs[i].arrival <= t)
    .sort((x, y) => procs[x].arrival - procs[y].arrival).forEach(i => { added[i] = true; queue.push(i); });
  const tick = (i: number, q: number[], why: string) => {
    tr.push({ queue: q.slice(), run: i, why, remaining: rem.slice() });
    if (first[i] < 0) first[i] = t;
    tl.push(i); rem[i]--; t++;
    if (rem[i] === 0) { ct[i] = t; done++; }
  };
  while (done < n && t < lim) {
    if (algo === 'mlq' || algo === 'mlfq') {
      const queues: number[][] = [[], [], []], level = Array(n).fill(0);
      let cur = -1, slice = 0, lastBoost = -1;
      const arriveQ = () => procs.map((x, i) => i).filter(i => !added[i] && procs[i].arrival <= t)
        .sort((x, y) => procs[x].arrival - procs[y].arrival || x - y)
        .forEach(i => { added[i] = true; level[i] = algo === 'mlq' ? queueOf(procs[i]) : 0; queues[level[i]].push(i); });
      while (done < n && t < lim) {
        arriveQ();
        let note = '';
        if (algo === 'mlfq' && mlfqBoost > 0 && t > 0 && t % mlfqBoost === 0 && lastBoost !== t && (cur >= 0 || queues[1].length || queues[2].length)) {
          lastBoost = t; const moved: number[] = [];
          if (cur >= 0 && rem[cur] > 0) moved.push(cur);
          moved.push(...queues[1], ...queues[2]);
          queues[0].push(...moved); queues[1] = []; queues[2] = [];
          moved.forEach(i => level[i] = 0); cur = -1; slice = 0;
          note = 'Priority boost at t=' + t + ': everyone moves back to Q0 System. ';
        }
        if (cur >= 0 && rem[cur] === 0) cur = -1;
        if (cur >= 0) {
          const higher = queues.findIndex((q, qi) => qi < level[cur] && q.length > 0);
          if (higher >= 0) {
            queues[level[cur]].unshift(cur);
            note += pname(cur) + ' is preempted by ' + QNAMES[higher] + ' work and returns to the front of ' + QNAMES[level[cur]] + '. ';
            cur = -1;
          } else if (slice <= 0) {
            if (algo === 'mlq' && level[cur] === 2) { slice = Infinity; }
            else {
              const from = level[cur];
              if (algo === 'mlfq' && level[cur] < 2) level[cur]++;
              queues[level[cur]].push(cur);
              note += algo === 'mlfq'
                ? (from < 2 ? pname(cur) + ' used its full quantum and is demoted to ' + QNAMES[level[cur]] + '. ' : pname(cur) + ' used its quantum and rejoins Q2 Batch. ')
                : pname(cur) + ' used its quantum and rejoins ' + QNAMES[level[cur]] + '. ';
              cur = -1;
            }
          }
        }
        if (cur < 0) {
          const qi = queues.findIndex(q => q.length > 0);
          if (qi < 0) { idle(); continue; }
          cur = queues[qi].shift()!; level[cur] = qi;
          slice = algo === 'mlq' ? (qi < 2 ? mlqQ[qi] : Infinity) : mlfqQ[qi];
          note += pname(cur) + ' runs from ' + QNAMES[qi] + (slice === Infinity ? ' (FCFS: runs to completion unless a higher queue arrives).' : ' with quantum ' + slice + '.');
        } else {
          note += pname(cur) + ' continues in ' + QNAMES[level[cur]] + (slice === Infinity ? '.' : ' (' + slice + ' left in its quantum).');
        }
        tick(cur, queues.flat(), note);
        if (slice !== Infinity) slice--;
      }
    } else if (algo === 'rr') {
      arrive();
      if (!queue.length) { idle(); continue; }
      const i = queue.shift()!; let k = Math.min(Q, rem[i]), s = 0;
      while (k-- > 0) { s++; tick(i, queue, `${pname(i)} ${s === 1 ? 'is taken from the queue front. ' : ''}Slice ${s}/${Q}.`); arrive(); }
      if (rem[i] > 0) queue.push(i);
    } else {
      const ready = procs.map((x, i) => i).filter(i => procs[i].arrival <= t && rem[i] > 0);
      if (!ready.length) { idle(); c = -1; continue; }
      const pre = algo === 'srtf' || algo === 'priop' || algo === 'lrtf', repick = c < 0 || pre;
      const kf = (i: number) => ({ fcfs: procs[i].arrival, sjf: procs[i].burst, ljf: -procs[i].burst, srtf: rem[i], lrtf: -rem[i], hrrn: -(t - procs[i].arrival + procs[i].burst) / procs[i].burst } as Record<string, number>)[algo] ?? procs[i].priority;
      const sh = (i: number) => algo === 'ljf' ? procs[i].burst : algo === 'lrtf' ? rem[i] : algo === 'hrrn' ? ((t - procs[i].arrival + procs[i].burst) / procs[i].burst).toFixed(2) : kf(i);
      if (repick) c = ready.reduce((m, i) => kf(i) < kf(m) ? i : m);
      const lab = ({ fcfs: 'earliest arrival', sjf: 'shortest burst', srtf: 'least remaining time', prio: 'highest priority', priop: 'highest priority', ljf: 'longest burst', lrtf: 'longest remaining time', hrrn: 'highest response ratio' } as Record<string, string>)[algo];
      const pv = tl[tl.length - 1];
      const why = repick
        ? `${pname(c)} picked: ${lab} (${sh(c)}) among ${ready.map(i => pname(i) + '=' + sh(i)).join(', ')}.` + (pv >= 0 && pv !== c && rem[pv] > 0 ? ` Preempts ${pname(pv)}.` : '')
        : `${pname(c)} keeps the CPU (non-preemptive).`;
      tick(c, ready.filter(i => i !== c).sort((x, y) => kf(x) - kf(y)), why);
      if (rem[c] === 0) c = -1;
    }
  }
  const processes = procs.map((x, i) => ({
    name: pname(i), completion: ct[i], turnaround: ct[i] - x.arrival,
    waiting: ct[i] - x.arrival - x.burst, response: first[i] - x.arrival,
  }));
  const T = tl.length || 1, busy = tl.filter(x => x >= 0).length;
  let cs = 0; for (let i = 1; i < tl.length; i++) if (tl[i] >= 0 && tl[i - 1] >= 0 && tl[i] !== tl[i - 1]) cs++;
  const av = (k: 'turnaround' | 'waiting' | 'response') => n ? processes.reduce((s, r) => s + r[k], 0) / n : 0;
  return {
    algorithm: algo, timeline: tl, trace: tr, processes,
    averages: { waiting: av('waiting'), turnaround: av('turnaround'), response: av('response') },
    context_switches: cs, cpu_utilization: busy / T * 100, throughput: n / T,
  };
}

/* ---- Page replacement ---- */
export const PG_NAMES: Record<string, string> = { fifo: 'FIFO', lru: 'LRU', opt: 'Optimal', lfu: 'LFU', clock: 'Clock' };
export interface PageStep { page: string; frames: string[]; hit: boolean; slot: number }
export function pageSim(alg: string, refs: string[], F: number): { steps: PageStep[]; faults: number } {
  let fr: string[] = []; const steps: PageStep[] = []; let faults = 0, ptr = 0, hand = 0;
  const bit: number[] = [], last: Record<string, number> = {}, cnt: Record<string, number> = {};
  refs.forEach((p, x) => {
    const hit = fr.includes(p); let slot = -1;
    if (hit) { cnt[p]++; if (alg === 'clock') bit[fr.indexOf(p)] = 1; }
    else {
      faults++;
      if (fr.length < F) { fr.push(p); bit.push(1); slot = fr.length - 1; }
      else {
        let v = 0;
        if (alg === 'fifo') { v = ptr; ptr = (ptr + 1) % F; }
        else if (alg === 'lru') v = fr.reduce((m, q, i) => last[q] < last[fr[m]] ? i : m, 0);
        else if (alg === 'lfu') v = fr.reduce((m, q, i) => (cnt[q] < cnt[fr[m]] || (cnt[q] === cnt[fr[m]] && last[q] < last[fr[m]])) ? i : m, 0);
        else if (alg === 'opt') { const nu = (q: string) => { const k = refs.indexOf(q, x + 1); return k < 0 ? Infinity : k; }; v = fr.reduce((m, q, i) => nu(q) > nu(fr[m]) ? i : m, 0); }
        else { while (bit[hand]) { bit[hand] = 0; hand = (hand + 1) % F; } v = hand; hand = (hand + 1) % F; bit[v] = 1; }
        fr[v] = p; slot = v;
      }
      cnt[p] = 1;
    }
    last[p] = x; steps.push({ page: p, frames: fr.slice(), hit, slot });
  });
  return { steps, faults };
}

/* ---- Contiguous allocation ---- */
export const CT_NAMES: Record<string, string> = { first: 'First Fit', best: 'Best Fit', worst: 'Worst Fit', next: 'Next Fit' };
export function allocSim(alg: string, blocks: number[], ps: number[]) {
  const free = blocks.slice(), al: number[] = [], list: number[][] = blocks.map(() => []), n = blocks.length;
  let last = 0;
  ps.forEach((s, i) => {
    let j = -1;
    if (alg === 'first') j = free.findIndex(f => f >= s);
    else if (alg === 'best') free.forEach((f, k) => { if (f >= s && (j < 0 || f < free[j])) j = k; });
    else if (alg === 'worst') free.forEach((f, k) => { if (f >= s && (j < 0 || f > free[j])) j = k; });
    else for (let o = 0; o < n; o++) { const k = (last + o) % n; if (free[k] >= s) { j = k; break; } }
    if (j >= 0) { free[j] -= s; list[j].push(i); last = j; }
    al.push(j);
  });
  return { free, allocation: al, blockProcesses: list };
}

/* ---- Disk scheduling ---- */
export const DISK_NAMES: Record<string, string> = { fcfs: 'FCFS', sstf: 'SSTF', scan: 'SCAN', cscan: 'C-SCAN', look: 'LOOK', clook: 'C-LOOK' };
export function diskSim(alg: string, reqs: number[], head: number, size: number, dir: string) {
  const path = [head], go = (c: number) => path.push(c), dn = dir === 'down', rev = (a: number[]) => [...a].reverse();
  const up = reqs.filter(r => r >= head).sort((a, b) => a - b), lo = reqs.filter(r => r < head).sort((a, b) => b - a);
  if (alg === 'fcfs') reqs.forEach(go);
  else if (alg === 'sstf') { const p = reqs.slice(); let pos = head; while (p.length) { let k = 0; p.forEach((r, i) => { if (Math.abs(r - pos) < Math.abs(p[k] - pos)) k = i; }); pos = p.splice(k, 1)[0]; go(pos); } }
  else if (alg === 'scan') { if (dn) { lo.forEach(go); if (up.length) { go(0); up.forEach(go); } } else { up.forEach(go); if (lo.length) { go(size - 1); lo.forEach(go); } } }
  else if (alg === 'cscan') { if (dn) { lo.forEach(go); if (up.length) { go(0); go(size - 1); rev(up).forEach(go); } } else { up.forEach(go); if (lo.length) { go(size - 1); go(0); rev(lo).forEach(go); } } }
  else if (alg === 'look') { if (dn) { lo.forEach(go); up.forEach(go); } else { up.forEach(go); lo.forEach(go); } }
  else { if (dn) { lo.forEach(go); rev(up).forEach(go); } else { up.forEach(go); rev(lo).forEach(go); } }
  return { path, total: path.reduce((s, c, i) => i ? s + Math.abs(c - path[i - 1]) : 0, 0) };
}

/* ---- Banker's algorithm ---- */
export interface BankerStep { process: number; work: number[]; need: number[]; after: number[] }
export function bankers(alloc: number[][], max: number[][], avail: number[]) {
  const n = alloc.length, need = alloc.map((r, i) => r.map((a, j) => max[i][j] - a));
  const work = avail.slice(), fin = Array(n).fill(false), seq: number[] = [], steps: BankerStep[] = [];
  let prog = true;
  while (prog) {
    prog = false;
    for (let i = 0; i < n; i++) {
      if (fin[i] || !need[i].every((x, j) => x <= work[j])) continue;
      const s: BankerStep = { process: i, work: work.slice(), need: need[i].slice(), after: [] };
      work.forEach((_, j) => work[j] += alloc[i][j]); s.after = work.slice();
      steps.push(s); fin[i] = true; seq.push(i); prog = true;
    }
  }
  return { need, sequence: seq, steps, work, safe: seq.length === n, stuck: fin.map((f, i) => f ? -1 : i).filter(i => i >= 0) };
}
export function bankRequest(a: number[][], m: number[][], v: number[], i: number, r: number[]) {
  const need = m[i].map((x, j) => x - a[i][j]);
  if (r.length !== v.length || r.some(x => !Number.isInteger(x) || x < 0))
    return { granted: false, reason: 'Request must be non-negative whole numbers, one per resource type.', allocation: null as number[][] | null, available: null as number[] | null, sequence: null as number[] | null };
  if (r.some((x, j) => x > need[j]))
    return { granted: false, reason: `Denied: P${i} asks for more than its remaining need (${need.join(' ')}).`, allocation: null, available: null, sequence: null };
  if (r.some((x, j) => x > v[j]))
    return { granted: false, reason: `P${i} must wait: not enough resources are available (${v.join(' ')}).`, allocation: null, available: null, sequence: null };
  const a2 = a.map(row => row.slice()), v2 = v.map((x, j) => x - r[j]);
  a2[i] = a2[i].map((x, j) => x + r[j]);
  const s = bankers(a2, m, v2);
  return s.safe
    ? { granted: true, reason: `Granted: the new state is safe. Safe sequence: ${s.sequence.map(x => 'P' + x).join(' → ')}.`, allocation: a2, available: v2, sequence: s.sequence }
    : { granted: false, reason: 'Denied: granting this request would leave the system in an unsafe state.', allocation: null, available: null, sequence: null };
}

/* ---- Deadlock / resource graph ---- */
export interface RgEdge {
  id: number; a: string; b: string; dir: 'ab' | 'ba' | 'both' | 'none';
  kind: string; label: string; style: 'solid' | 'dashed'; units: number | null;
}
export function rgStd(e: RgEdge): { p: string; r: string; kind: 'alloc' | 'request'; from: string; to: string; units: number } | null {
  if (e.a === e.b || e.a[0] === e.b[0]) return null;
  if (e.dir !== 'ab' && e.dir !== 'ba') return null;
  const from = e.dir === 'ab' ? e.a : e.b, to = e.dir === 'ab' ? e.b : e.a;
  const p = e.a[0] === 'P' ? e.a : e.b, r = e.a[0] === 'R' ? e.a : e.b;
  const units = e.units == null ? 1 : e.units;
  if (e.kind === 'alloc' && from === r && to === p) return { p, r, kind: 'alloc', from, to, units };
  if (e.kind === 'request' && from === p && to === r) return { p, r, kind: 'request', from, to, units };
  return null;
}
export function findCycle(pairs: [string, string][]): string[] | null {
  const adj: Record<string, string[]> = {}, col: Record<string, number> = {}, st: string[] = [];
  let found: string[] | null = null;
  pairs.forEach(([a, b]) => { (adj[a] = adj[a] || []).push(b); });
  const dfs = (u: string) => {
    col[u] = 1; st.push(u);
    for (const w of adj[u] || []) {
      if (found) return;
      if (col[w] === 1) { found = st.slice(st.indexOf(w)); return; }
      if (!col[w]) dfs(w);
    }
    st.pop(); col[u] = 2;
  };
  Object.keys(adj).forEach(u => { if (!col[u] && !found) dfs(u); });
  return found;
}
export function rgDetect(nodes: string[], inst: Record<string, number>, edges: RgEdge[]) {
  const procs = nodes.filter(x => x[0] === 'P'), res = nodes.filter(x => x[0] === 'R');
  const alloc: Record<string, Record<string, number>> = {}, req: Record<string, Record<string, number>> = {};
  const allocated: Record<string, number> = {}, avail: Record<string, number> = {};
  procs.forEach(p => { alloc[p] = {}; req[p] = {}; });
  res.forEach(r => { allocated[r] = 0; });
  const std: NonNullable<ReturnType<typeof rgStd>>[] = [];
  edges.forEach(e => {
    const s = rgStd(e); if (!s) return; std.push(s);
    if (s.kind === 'alloc') { alloc[s.p][s.r] = (alloc[s.p][s.r] || 0) + s.units; allocated[s.r] += s.units; }
    else req[s.p][s.r] = (req[s.p][s.r] || 0) + s.units;
  });
  const over: { resource: string; allocated: number; total: number }[] = [];
  res.forEach(r => {
    const total = inst[r] == null ? 1 : inst[r];
    avail[r] = total - allocated[r];
    if (avail[r] < 0) over.push({ resource: r, allocated: allocated[r], total });
  });
  const work: Record<string, number> = {};
  res.forEach(r => work[r] = Math.max(0, avail[r]));
  const finish: Record<string, boolean> = {}, order: string[] = [];
  procs.forEach(p => { finish[p] = Object.values(alloc[p]).every(v => !v); });
  let progress = true;
  while (progress) {
    progress = false;
    for (const p of procs) {
      if (finish[p]) continue;
      if (res.every(r => (req[p][r] || 0) <= work[r])) {
        finish[p] = true; order.push(p); progress = true;
        res.forEach(r => work[r] += alloc[p][r] || 0);
      }
    }
  }
  const dead = procs.filter(p => !finish[p]);
  const waiting = procs.filter(p => !dead.includes(p) && res.some(r => (req[p][r] || 0) > Math.max(0, avail[r])));
  const cycle = dead.length
    ? findCycle(std.filter(s => dead.includes(s.p)).map(s => [s.from, s.to] as [string, string]))
    : findCycle(std.map(s => [s.from, s.to] as [string, string]));
  return { dead, order, avail, allocated, over, cycle, waiting, standardEdges: std.length, visualEdges: edges.length - std.length };
}

export const col = (i: number) => `color-mix(in srgb,hsl(${(i * 57 + 230) % 360} 64% 47%) 61%,var(--series-mix))`;
export const nums = (s: string) => s.split(/[\s,]+/).filter(x => x !== '');
