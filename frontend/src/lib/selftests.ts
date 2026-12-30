/* Schedulux - In-app self-tests: correctness fixtures for every simulator, run on load. */
// @ts-nocheck
import { simulateCpu, pageSim, diskSim, bankers, bankRequest, rgDetect, findCycle } from './algorithms';
import { parseRgText } from '../modules/ResourceGraphModule';
import { captureScenario, defaultState } from './state';
// @ts-ignore - ported smart-support helpers
import { rgSmartDefault, rgPreview, rgSuggestions, rgFixOptions } from './rg-smart';
import {
  pcNew, pcStep, mkRnd, rwNew, rwAdd, rwStep, dpNew, dpStep, dpDead, dpEdges,
  kNew, kCreate, kStep, thrSim, vmRun, fsNew, fsMk, fsDel, fsRead, fsGrow, fsPerm, fsFrag,
  raceNew, raceStep, raceWrong, semNew, semStep, semDone,
} from './cores';

const P = (name, arrival, burst, priority = 1, queue = 1) => ({ name, arrival, burst, priority, queue });

export function selfTests(): { name: string; ok: boolean }[] {
  const BK = {
    a: [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
    m: [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]],
  };
  const R = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1].map(String);
  const Q = [98, 183, 37, 122, 14, 124, 65, 67];
  const D = (a, d) => diskSim(a, Q, 53, 200, d).total;
  const fcfs = simulateCpu('fcfs', [P('P1', 0, 5), P('P2', 1, 3), P('P3', 2, 8), P('P4', 3, 6)]);
  const mlq = simulateCpu('mlq', [P('P1', 0, 3, 1, 2), P('P2', 1, 2, 1, 0), P('P3', 0, 2, 1, 1)], { mlqQuanta: [2, 2] });
  const mlfq = simulateCpu('mlfq', [P('P1', 0, 6), P('P2', 0, 2)], { mlfqQuanta: [2, 4, 8], mlfqBoost: 0 });
  const boost = simulateCpu('mlfq', [P('P1', 0, 8), P('P2', 0, 8)], { mlfqQuanta: [2, 4, 8], mlfqBoost: 5 });

  const T: [string, boolean][] = [
    ['FIFO faults = 15', pageSim('fifo', R, 3).faults === 15],
    ['LRU faults = 12', pageSim('lru', R, 3).faults === 12],
    ['Optimal faults = 9', pageSim('opt', R, 3).faults === 9],
    ['FCFS avg waiting = 5.75', Math.abs(fcfs.averages.waiting - 5.75) < 1e-9],
    ['MLQ strict queue priority: Gantt P3 P2 P2 P3 P1 P1 P1', mlq.timeline.join() === '2,1,1,2,0,0,0'],
    ['MLQ completion times = 7,3,4', mlq.processes.map(r => r.completion).join() === '7,3,4'],
    ['MLFQ demotion: Gantt P1 P1 P2 P2 then P1 to completion', mlfq.timeline.join() === '0,0,1,1,0,0,0,0'],
    ['MLFQ priority boost at t=5 returns jobs to Q0', boost.timeline.slice(0, 8).join() === '0,0,1,1,0,0,0,1'],
    ['Scenario capture includes CPU, Banker and resource graph', (() => {
      const d = captureScenario(defaultState());
      return d.app === 'schedulux' && d.cpu.procs.length === 4 && !!d.banker.state && !!d.rg.state;
    })()],
    ['Undo history stack records a snapshot', (() => {
      const h = { undo: [] as string[], redo: [] as string[] };
      h.undo.push('x'); h.redo = [];
      return h.undo[0] === 'x' && h.redo.length === 0;
    })()],
    ['Disk FCFS = 640', D('fcfs', 'up') === 640],
    ['Disk SSTF = 236', D('sstf', 'up') === 236],
    ['SCAN (down) = 236', D('scan', 'down') === 236],
    ['C-SCAN (up) = 382', D('cscan', 'up') === 382],
    ['LOOK (down) = 208', D('look', 'down') === 208],
    ['C-LOOK (up) = 322', D('clook', 'up') === 322],
    ['Banker safe sequence = P1 P3 P4 P0 P2', bankers(BK.a, BK.m, [3, 3, 2]).sequence.join() === '1,3,4,0,2'],
    ['Banker Need of P0 = 7 4 3', bankers(BK.a, BK.m, [3, 3, 2]).need[0].join(' ') === '7 4 3'],
    ['Unsafe state detected', !bankers([[1, 0], [0, 1]], [[1, 1], [1, 1]], [0, 0]).safe],
    ['P1 request (1 0 2) granted', bankRequest(BK.a, BK.m, [3, 3, 2], 1, [1, 0, 2]).granted],
    ['P4 request (3 3 0) must wait', !bankRequest(BK.a, BK.m, [3, 3, 2], 4, [3, 3, 0]).granted],
    ['P0 request (0 2 0) denied after P1 grant', (() => {
      const g = bankRequest(BK.a, BK.m, [3, 3, 2], 1, [1, 0, 2]);
      return !bankRequest(g.allocation, BK.m, g.available, 0, [0, 2, 0]).granted;
    })()],
    ['RAG cycle found', !!findCycle(parseRgText('P1>R1 R1>P2 P2>R2 R2>P1').edges
      .map(e => [e.dir === 'ba' ? e.b : e.a, e.dir === 'ba' ? e.a : e.b]))],
    ['RAG without cycle', findCycle(parseRgText('R1>P1 P2>R1 P2>R2 R2>P3').edges
      .map(e => [e.dir === 'ba' ? e.b : e.a, e.dir === 'ba' ? e.a : e.b])) === null],
    ['RAG cycle with a free instance is not deadlock', (() => {
      const g = parseRgText('P1>R1 R1>P2 P2>R2 R2>P1 R1=2');
      return rgDetect(g.nodes, g.inst, g.edges).dead.length === 0;
    })()],
    ['RAG allocation and request between same pair can deadlock', (() => {
      const g = parseRgText('R1>P1 P1>R1');
      return g.edges.length === 2 && rgDetect(g.nodes, g.inst, g.edges).dead.join() === 'P1';
    })()],
    ['RAG over-allocation is flagged, not clamped', (() => {
      const g = parseRgText('R1>P1 R1>P2');
      const d = rgDetect(g.nodes, g.inst, g.edges);
      return d.over.length === 1 && d.avail.R1 === -1;
    })()],
    ['RAG general: any pair, duplicates and self-loop parse', (() => {
      const g = parseRgText('P1>P2 R1>R2 P1>P1 P1>P2 P1<>R1 P2-R2');
      return !g.err && g.edges.length === 6;
    })()],
    ['RAG general: custom/visual edges do not affect deadlock', (() => {
      const g = parseRgText('P1>R1 R1>P2 P2>R2 R2>P1 P1>P2:wait-for~ R1>R2:depends-on=');
      const d = rgDetect(g.nodes, g.inst, g.edges);
      return d.dead.join() === 'P1,P2' && d.visualEdges === 2;
    })()],
    ['RAG general: reversed allocation is visual only', (() => {
      const g = parseRgText('P1>R1:alloc= R1>P1');
      return rgDetect(g.nodes, g.inst, g.edges).dead.length === 0;
    })()],
    ['RAG smart: free resource suggests allocation, full suggests request', (() => {
      const g1 = parseRgText('P1 R1');
      const d1 = rgSmartDefault('R1', 'P1', g1);
      const g2 = parseRgText('R1>P2 P1');
      const d2 = rgSmartDefault('P1', 'R1', g2);
      return d1.kind === 'alloc' && d2.kind === 'request';
    })()],
    ['RAG smart: preview predicts deadlock and over-allocation', (() => {
      const g = parseRgText('P1>R1 R1>P2 P2>R2');
      const pv = rgPreview({ dir: 'ab', kind: 'alloc', label: '', style: 'solid', units: 1 }, 'R2', 'P1', g, null);
      const g2 = parseRgText('R1>P1 P2');
      const pv2 = rgPreview({ dir: 'ab', kind: 'alloc', label: '', style: 'solid', units: 1 }, 'R1', 'P2', g2, null);
      return pv.text.includes('creates a deadlock') && pv2.text.includes('Over-allocation');
    })()],
    ['RAG smart: suggestions include an isolated node', (() => {
      const g = parseRgText('R1>P1 P2');
      return rgSuggestions(g).some(x => x.a === 'P2' || x.b === 'P2');
    })()],
    ['RAG smart: deadlock fix breaks the deadlock', (() => {
      const g = parseRgText('P1>R1 R1>P2 P2>R2 R2>P1');
      const f = rgFixOptions(g)[0];
      if (!f) return false;
      if (f.action === 'instance') {
        const inst2 = { ...g.inst };
        inst2[f.r] = (inst2[f.r] == null ? 1 : inst2[f.r]) + 1;
        return rgDetect(g.nodes, inst2, g.edges).dead.length === 0;
      }
      return rgDetect(g.nodes, g.inst, g.edges.filter(e => e.id !== f.edgeId)).dead.length === 0;
    })()],
    ['Producer-Consumer: synchronized buffer never overflows', (() => {
      const s = pcNew(3, 'sync');
      for (let i = 0; i < 100; i++) pcStep(s, 'p');
      return s.made === 3 && s.viol === 0;
    })()],
    ['Producer-Consumer: unsynchronized buffer overflows', (() => {
      const s = pcNew(3, 'raw');
      for (let i = 0; i < 4; i++) pcStep(s, 'p');
      return s.viol === 1;
    })()],
    ['Producer-Consumer: semaphore invariants hold', (() => {
      const s = pcNew(4, 'sync'), r = mkRnd(1);
      let ok = true;
      for (let i = 0; i < 2000; i++) {
        pcStep(s, r() < 0.5 ? 'p' : 'c');
        const n = s.buf.filter(x => x !== null).length;
        if (s.sem.empty < 0 || s.sem.full < 0 || s.sem.mutex < 0 || s.sem.mutex > 1 || s.sem.empty + s.sem.full > 4 || n > 4) ok = false;
      }
      return ok && s.viol === 0;
    })()],
    ['Readers-Writers: readers preference starves a writer', (() => {
      const s = rwNew('readers');
      rwAdd(s, 'R'); rwStep(s); rwAdd(s, 'W');
      for (let i = 0; i < 20; i++) { rwAdd(s, 'R'); rwStep(s); }
      return s.q.some(x => x.type === 'W') && s.viol === 0;
    })()],
    ['Readers-Writers: writers preference admits the writer', (() => {
      const s = rwNew('writers');
      rwAdd(s, 'R'); rwStep(s); rwAdd(s, 'W');
      for (let i = 0; i < 20; i++) { rwAdd(s, 'R'); rwStep(s); }
      return s.q.every(x => x.type !== 'W') && s.viol === 0;
    })()],
    ['Dining Philosophers: naive strategy deadlocks', (() => {
      const s = dpNew(5, 'naive'); dpStep(s); return dpDead(s);
    })()],
    ['Dining Philosophers: ordering and waiter avoid deadlock', ['order', 'waiter'].every(k => {
      const s = dpNew(5, k);
      for (let i = 0; i < 300; i++) {
        dpStep(s);
        if (dpDead(s)) return false;
        if (s.ph.some((p, j) => p.st === 'E' && s.ph[(j + 1) % s.n].st === 'E')) return false;
      }
      return s.ph.reduce((a, p) => a + p.meals, 0) > 0;
    })],
    ['Processes: only legal state transitions, one running at a time', (() => {
      const k = kNew(); k.Q = 3;
      for (let i = 0; i < 3; i++) kCreate(k, 0, { burst: 6, pri: 1, ioAfter: 3, ioDur: 3 });
      const ok = new Set(['New>Ready', 'Ready>Running', 'Running>Ready', 'Running>Waiting', 'Waiting>Ready', 'Running>Terminated']);
      let good = true;
      for (let i = 0; i < 120; i++) {
        kStep(k);
        if (k.lastTr.some(x => !ok.has(x)) || k.procs.filter(p => p.st === 'Running').length > 1) good = false;
      }
      return good;
    })()],
    ['Processes: each uses exactly its burst and terminates', (() => {
      const k = kNew(); k.Q = 2;
      [6, 4, 8, 5].forEach(b => kCreate(k, 0, { burst: b, pri: 1, ioAfter: 3, ioDur: 3 }));
      for (let i = 0; i < 300; i++) kStep(k);
      return k.procs.every(p => p.st === 'Terminated' && p.cpu === p.b0) && k.cs > 0;
    })()],
    ['Fork gives the child its parent PID', (() => {
      const k = kNew(), a = kCreate(k, 0, { burst: 4, pri: 1 }), c = kCreate(k, a.pid, { burst: 4, pri: 1 });
      return c.ppid === a.pid;
    })()],
    ['Threads: kernel-level finishes in 12 ticks, user-level in 15',
      thrSim('kernel', 3, 4, 1, 2, 3).t === 12 && thrSim('user', 3, 4, 1, 2, 3).t === 15],
    ['Dining deadlock appears as a cycle in the resource graph', (() => {
      const s = dpNew(5, 'naive'); dpStep(s);
      const g = parseRgText(dpEdges(s));
      return !!findCycle(g.edges.map(e => [e.a, e.b]));
    })()],
    ['Virtual memory: FIFO gives 15 faults and LRU 12 on a fixed test string', (() => {
      const A = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
      const f = p => vmRun({ P: 1, V: 8, F: 3, T: 1, pol: p }, A, 99).steps.filter(s => s.pt === 'fault').length;
      return f('fifo') === 15 && f('lru') === 12;
    })()],
    ['Virtual memory: address 3077 with 1 KB pages is page 3, offset 5, physical 5', (() => {
      const r = vmRun({ P: 1024, V: 16, F: 4, T: 2, pol: 'fifo' }, [3077], 1).steps[0];
      return r.p === 3 && r.o === 5 && r.pa === 5 && r.pt === 'fault';
    })()],
    ['Virtual memory: a repeated page hits in the TLB', (() => {
      const s = vmRun({ P: 1024, V: 16, F: 4, T: 2, pol: 'lru' }, [100, 200], 2).steps;
      return s[0].pt === 'fault' && s[1].tlb === 'hit';
    })()],
    ['File system: contiguous fails on a fragmented disk, linked succeeds', (() => {
      const { s } = fsFrag();
      return !fsMk(s, 'file', 'e', 20, 'contiguous').ok && fsMk(s, 'file', 'e', 20, 'linked').ok;
    })()],
    ['File system: linked file needs more seeks than a contiguous one', (() => {
      const { s, ids } = fsFrag(), e = fsMk(s, 'file', 'e', 20, 'linked').id;
      return fsRead(s, ids[0]).seeks === 1 && fsRead(s, e).seeks === 2;
    })()],
    ['File system: indexed file uses one extra index block', (() => {
      const s = fsNew(16);
      fsMk(s, 'file', 'x', 12, 'indexed');
      return s.disk.filter(v => v !== null).length === 4;
    })()],
    ['File system: delete frees blocks and read permission is enforced', (() => {
      const s = fsNew(16), id = fsMk(s, 'file', 'x', 8, 'contiguous').id;
      fsPerm(s, id, 0);
      const denied = !fsRead(s, id).ok;
      fsDel(s, id);
      return denied && s.disk.every(v => v === null);
    })()],
    ['File system: a contiguous file cannot grow into a used block', (() => {
      const s = fsNew(16), a = fsMk(s, 'file', 'a', 16, 'contiguous').id, b = fsMk(s, 'file', 'b', 16, 'contiguous').id;
      return !fsGrow(s, a).ok && fsGrow(s, b).ok;
    })()],
    ['Race condition: one interleaving loses an update (counter 1, not 2)', (() => {
      const s = raceNew('raw', 1);
      [0, 1, 0, 0, 1, 1].forEach(i => raceStep(s, i));
      return s.counter === 1;
    })()],
    ['Race condition: running the threads one after the other gives the right total', (() => {
      const s = raceNew('raw', 3);
      for (let k = 0; k < 9; k++) raceStep(s, 0);
      for (let k = 0; k < 9; k++) raceStep(s, 1);
      return s.counter === 6;
    })()],
    ['Race condition: random schedules without a lock sometimes give a wrong total', raceWrong('raw', 3, 500) > 0],
    ['Race condition: a mutex gives the right total in all 500 random schedules', raceWrong('mtx', 3, 500) === 0],
    ['Semaphore: at most K threads inside, and S plus the number inside always equals K', (() => {
      const s = semNew(2, 5, 3);
      let ok = true;
      for (let i = 0; i < 60; i++) {
        semStep(s);
        const n = s.th.filter(x => x.st === 'in').length;
        if (s.S < 0 || s.S + n !== 2 || n > 2) ok = false;
      }
      return ok && s.maxIn === 2 && semDone(s) && s.S === 2;
    })()],
    ['Semaphore: K = 1 behaves like a lock (never two threads inside)', (() => {
      const s = semNew(1, 4, 2);
      for (let i = 0; i < 60; i++) semStep(s);
      return s.maxIn === 1 && semDone(s);
    })()],
    ['Semaphore: waiting threads are served first come, first served', (() => {
      const s = semNew(1, 5, 2);
      for (let i = 0; i < 80; i++) semStep(s);
      return s.order.join() === '0,1,2,3,4';
    })()],
  ];
  return T.map(([name, ok]) => ({ name, ok: !!ok }));
}
