/* Schedulux - Synchronization, Processes & threads, Virtual memory,
   File system and Device performance modules (React port, same design).
   Created by Muhammad Adnan. */
// @ts-nocheck
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  mkRnd, pcNew, pcStep, pcBlocked, PCP, PCC, rwNew, rwAdd, rwStep, RWP,
  dpNew, dpStep, dpDead, dpForks, dpEdges, DPS, raceNew, raceStep, raceDone, raceBlocked, raceWrong, RACE_OPS, RACE_TXT,
  semNew, semStep, semDone, kNew, kCreate, kStep, kBlock, kKill, kRemove, thrSim,
  vmRun, vmEat, fsNew, fsMk, fsDel, fsRead, fsGrow, fsPerm, fsPath, fsCompare, fsCd, fsRen, fsSeq, fsRun, seekCount,
} from '../lib/cores';
import { col, nums } from '../lib/algorithms';
import { Kpis, Empty, Msg } from '../components/ui';

/* Cross-module hand-off: the original kept every module alive in one page and
   carried data directly. Here the source module stores the exact payload and
   banner text, then navigates by hash. Targets in this file (VM, FS,
   Processes) consume it on mount; CPU / memory / disk / resource-graph are
   owned by App.tsx and MemoryDisk.tsx, so those payloads wait in
   sessionStorage for the parent to wire. */
export const CONNECT_KEY = 'schedulux-connect';
export function sendConnect(kind: string, target: string, msg: string, data: any) {
  try { sessionStorage.setItem(CONNECT_KEY, JSON.stringify({ kind, target, msg, data })); } catch { /* ignore */ }
  if (location.hash.slice(1) === target) location.hash = 'home';
  requestAnimationFrame(() => { location.hash = target; });
}
function takeConnect(target: string) {
  try {
    const raw = sessionStorage.getItem(CONNECT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (v.target !== target) return null;
    sessionStorage.removeItem(CONNECT_KEY);
    return v;
  } catch { return null; }
}
const persist = (key: string, value: any) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };

const Log = ({ lines, empty = 'No events yet. Use the controls above.' }: { lines: string[]; empty?: string }) => (
  <div className="log">
    {lines.length
      ? lines.slice(-40).reverse().map((x, i) => <div className="lr" key={i}>{x}</div>)
      : <span className="mu">{empty}</span>}
  </div>
);
const Code = ({ ops, pc, blocked }: { ops: string[]; pc: number; blocked?: boolean }) => (
  <pre className="code">{ops.map((o, i) => (
    <span key={i} className={i === pc ? 'on' : ''}>{i === pc ? (blocked ? 'Ⅱ ' : '▸ ') : '  '}{o}</span>
  ))}</pre>
);
/* Original intField: whole-number validation, never silent clamping. */
function intErr(raw: string, label: string, min: number, max: number): string {
  const t = String(raw).trim();
  if (t === '') return `Enter ${label} first (a whole number from ${min} to ${max}).`;
  const v = Number(t);
  if (!Number.isInteger(v) || v < min || v > max) return `${label} must be a whole number from ${min} to ${max}. You typed "${t}".`;
  return '';
}
function useAuto(fn: () => void, ms = 650) {
  const [on, setOn] = useState(false);
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [on, ms]);
  return { on, toggle: () => setOn(!on), stop: () => setOn(false) };
}
const Cuboid = ({ w, h, d, c, inner }: any) => (
  <div className="cb3" style={{ width: w, height: h, left: -w / 2, top: -h / 2, ['--c' as any]: c }}>
    {([['f', w, h, `translateZ(${d / 2}px)`], ['k', w, h, `rotateY(180deg) translateZ(${d / 2}px)`],
      ['l', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`], ['r', d, h, `rotateY(90deg) translateZ(${w / 2}px)`],
      ['t', w, d, `rotateX(90deg) translateZ(${h / 2}px)`], ['u', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`]] as any[])
      .map(([k, fw, fh, t]) => (
        <i key={k} className={`fc ${k}`} style={{ width: fw, height: fh, margin: `${-fh / 2}px 0 0 ${-fw / 2}px`, transform: t }}>
          {k === 'f' ? inner : null}
        </i>
      ))}
  </div>
);

/* ---------------- Synchronization ---------------- */
const LEARN: Record<string, string[]> = {
  race: ['Problem: counter++ is three machine steps (load, add, store). Two threads can interleave them, so one update is lost.', 'Critical section: the code that touches shared data. Only one thread may be inside at a time (mutual exclusion).', 'Fix: protect the critical section with a mutex lock.', 'Trade-off: threads wait for the lock, and wrong use of locks can cause deadlock.'],
  sem: ['A semaphore is an integer with two atomic operations: wait (take a permit, block if none is left) and signal (give a permit back, wake a waiter).', 'Counting semaphore: the value is the number of free permits, so up to K threads can use K identical resources.', 'Binary semaphore: the value is 0 or 1, so it works like a lock. A mutex is similar but has an owner: only the thread that locked it may unlock it.', 'Blocked threads sleep in a queue instead of spinning, so they use no CPU while they wait.'],
  pc: ['Problem: a producer must not add to a full buffer, and a consumer must not take from an empty one.', 'Tool: two counting semaphores, empty (free slots) and full (items), plus a mutex that protects the buffer indexes.', 'Without them the buffer overflows or underflows, as the unsafe mode shows.', 'Trade-off: a wrong order of wait calls can deadlock the pair.'],
  rw: ['Many readers may read at the same time, but a writer needs the data to itself.', 'Readers preference is fast for readers but can starve writers. Writers preference does the opposite.', 'First come, first served is fair, but it allows less concurrency.', 'Starvation means a thread waits forever even though the system keeps running.'],
  dp: ['Deadlock needs four conditions at once: mutual exclusion, hold and wait, no preemption and circular wait.', 'Naive philosophers all pick up the left fork and then wait for the right one: a circular wait.', 'Numbering the forks, or letting only four philosophers sit down, removes the circular wait.', 'Breaking any one of the four conditions prevents deadlock.'],
};
const SYNC_CARDS: [string, string, string][] = [
  ['race', 'Race condition', 'Two threads update one counter. What goes wrong?'],
  ['sem', 'Semaphores', 'Permits and threads are set up ready. Who gets in, who waits?'],
  ['pc', 'Producer–Consumer', 'A producer and a consumer share a small buffer.'],
  ['rw', 'Readers–Writers', 'Readers and writers queue for the critical section.'],
  ['dp', 'Dining Philosophers', 'Five philosophers share five forks.'],
];

export function SyncModule() {
  const [tab, setTab] = useState<'race' | 'sem' | 'pc' | 'rw' | 'dp'>('race');
  const [speed, setSpeed] = useState('650');
  const [nonce, setNonce] = useState(0); // bumped to stop every Auto on tab switch, as stopAutos() did
  const states = useRef<any>(null);
  if (!states.current) {
    const rws = rwNew('readers'); rwAdd(rws, 'R'); rwAdd(rws, 'W'); rwAdd(rws, 'R');
    states.current = { race: raceNew('raw', 3), sem: semNew(2, 5, 3), pc: pcNew(4, 'sync'), rw: rws, dp: dpNew(5, 'naive'), rnd: mkRnd(42) };
  }
  const [, force] = useState(0);
  const bump = () => force(x => x + 1);
  const S = states.current;
  const now = (() => {
    const setup: Record<string, string> = { race: 'Set increments per thread and press Start.', sem: 'Set permits, threads and time inside, then press Start.', pc: 'Set your buffer size and press Start.', rw: 'Add a reader or writer to begin.', dp: 'Choose your philosopher count and press Start.' };
    const ready = { race: !!S.race, sem: !!S.sem, pc: !!S.pc, rw: S.rw.q.length + S.rw.act.length + S.rw.done > 0, dp: !!S.dp }[tab];
    if (!ready) return { bad: false, badge: 'SET UP', text: <>Nothing yet. {setup[tab]}</> };
    const m = {
      sem: () => ({ log: S.sem.log, bad: S.sem.S < 0 || S.sem.th.filter((x: any) => x.st === 'in').length > S.sem.K, msg: 'The semaphore invariant broke.' }),
      race: () => ({ log: S.race.log, bad: (raceDone(S.race, 0) && raceDone(S.race, 1) && S.race.counter !== 2 * S.race.n) || S.race.log.some((l: string) => l.includes('overwritten')), msg: 'A lost update happened.' }),
      pc: () => ({ log: S.pc.log, bad: S.pc.viol > 0, msg: 'The buffer was misused.' }),
      rw: () => ({ log: S.rw.log, bad: S.rw.viol > 0, msg: 'A writer overlapped another thread.' }),
      dp: () => ({ log: S.dp.log, bad: dpDead(S.dp), msg: 'Deadlock: nobody can ever eat.' }),
    }[tab]();
    return {
      bad: !!m.bad, badge: m.bad ? 'PROBLEM' : 'OK',
      text: <>{m.bad ? m.msg + ' ' : ''}{m.log.length ? m.log[m.log.length - 1] : 'Press Step or Auto to begin.'}</>,
    };
  })();
  const common = { S, bump, speed: Number(speed), nonce };
  return (
    <div>
      <div className="scs">
        {SYNC_CARDS.map(([id, t, d], i) => (
          <button key={id} className={`scn${tab === id ? ' p' : ''}`}
            onClick={() => { setTab(id as any); setNonce(n => n + 1); }}>
            {i === 0 && <em>Choose a problem</em>}<b>{t}</b><span className="mu">{d}</span>
          </button>
        ))}
      </div>
      <div className={`now${now.bad ? ' bad' : ''}`}>
        <span className="bd">{now.badge}</span>
        <span id="snowt" className="mu"><b>What just happened:</b> {now.text}</span>
        <select aria-label="Auto speed" value={speed} onChange={e => setSpeed(e.target.value)}>
          <option value="1100">Slow</option>
          <option value="650">Normal speed</option>
          <option value="250">Fast</option>
        </select>
      </div>
      <details className="card learn">
        <summary className="sm">What is this? Four quick facts</summary>
        <ul>{LEARN[tab].map((t, i) => <li key={i}>{t}</li>)}</ul>
      </details>
      <div hidden={tab !== 'pc'}><ProducerConsumer {...common} /></div>
      <div hidden={tab !== 'rw'}><ReadersWriters {...common} /></div>
      <div hidden={tab !== 'dp'}><DiningPhilosophers {...common} /></div>
      <div hidden={tab !== 'race'}><RaceCondition {...common} /></div>
      <div hidden={tab !== 'sem'}><Semaphore {...common} /></div>
    </div>
  );
}
function useStopOnNonce(auto: any, nonce: number) {
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } auto.stop(); }, [nonce]); // eslint-disable-line
}

function ProducerConsumer({ S, bump, speed, nonce }: any) {
  const [mode, setMode] = useState('sync');
  const [size, setSize] = useState('4');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const prev = useRef<any[]>([]);
  const s = S.pc;
  const auto = useAuto(() => { if (S.pc) { pcStep(S.pc, S.rnd() < 0.5 ? 'p' : 'c'); bump(); } }, speed);
  useStopOnNonce(auto, nonce);
  const start = () => {
    const err = intErr(size, 'the buffer size', 2, 8);
    if (err) { setMsg({ t: err, bad: true }); return false; }
    setMsg({ t: '', bad: false }); S.pc = pcNew(Number(size), mode); prev.current = []; bump(); return true;
  };
  const need = () => { if (!S.pc) { setMsg({ t: 'Set your buffer size and press Start first.', bad: true }); return false; } return true; };
  const items = s ? s.buf.filter((x: any) => x !== null).length : 0;
  const bp = s ? pcBlocked(s, 'p') : false, bc = s ? pcBlocked(s, 'c') : false;
  const chip = (t: string, bad?: boolean) => (
    <span className="chip" style={{ background: bad ? 'var(--err)' : 'var(--bd)', color: bad ? 'var(--acx)' : 'var(--tx)' }}>{t}</span>
  );
  const ring = s ? (
    <div className="ring3d" role="img" aria-label="3D circular buffer">
      <div className="plane">
        {s.buf.map((v: any, i: number) => {
          const a = i / s.N * 360, p = prev.current[i];
          const tag = [i === s.inp ? 'in' : '', i === s.out ? 'out' : ''].filter(Boolean).join('/');
          return (
            <div key={i} className="sl" style={{ transform: `rotateZ(${a}deg) translateY(-96px) rotateZ(${-a}deg)` }}>
              <div className="base" />
              {v !== null && <div className={`it${p !== v ? ' drop' : ''}`}>{v}</div>}
              {v === null && p != null && <div className="it lift">{p}</div>}
              {tag && <div className="tg">{tag}</div>}
            </div>
          );
        })}
      </div>
      <div className="mid">{items}/{s.N}</div>
    </div>
  ) : null;
  useEffect(() => { if (s) prev.current = s.buf.slice(); });
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>Ready to run: step the producer and consumer yourself to see when each one blocks. Change the buffer size or mode and press <b>Start</b> to apply, or Clear to empty it.</p>
        <div className="row mrow">
          <select aria-label="Mode" value={mode} onChange={e => { setMode(e.target.value); if (S.pc) { const err = intErr(size, 'the buffer size', 2, 8); if (!err) { S.pc = pcNew(Number(size), e.target.value); prev.current = []; } bump(); } }}>
            <option value="sync">With semaphores and mutex</option>
            <option value="raw">No synchronization</option>
          </select>
          <label className="param"><span className="mu">Buffer size (slots)</span>
            <input type="number" min={2} max={8} value={size} placeholder="2–8" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Buffer size"
              aria-invalid={msg.bad || undefined}
              onChange={e => { setSize(e.target.value); if (S.pc) setMsg({ t: 'Press Start to apply the new buffer size.', bad: false }); }} /></label>
          <button className="p" onClick={start}>Start</button>
          <button onClick={() => { auto.stop(); S.pc = null; setSize(''); setMsg({ t: 'Cleared. Set your buffer size and press Start.', bad: false }); bump(); }}>Clear</button>
        </div>
        <Msg text={msg.t} bad={msg.bad} />
      </div>
      <div className="g2">
        <div className="card">
          <h2>Bounded circular buffer</h2>
          {s ? ring : <Empty title="Buffer not set up yet" text="Enter your buffer size (2 to 8 slots), choose a mode, and press Start." />}
          <div className="row" style={{ marginTop: 8 }}>
            {s && (s.mode === 'sync'
              ? <>{['empty', 'full', 'mutex'].map(k => <span key={k}>{chip(`${k} = ${s.sem[k]}`)} </span>)}</>
              : <span className="mu">No semaphores or mutex in this mode.</span>)}
            {s && chip('violations: ' + s.viol, s.viol > 0)}
          </div>
          <p className="mu" style={{ margin: '8px 0 0' }}>Filled = item, empty = free slot. <b>in</b> is the next write, <b>out</b> the next read.</p>
        </div>
        <div className="card">
          <h2>Controls</h2>
          <div className="row">
            <button className="p" onClick={() => { if (need()) { pcStep(s, 'p'); bump(); } }}>Step producer</button>
            <button className="p" onClick={() => { if (need()) { pcStep(s, 'c'); bump(); } }}>Step consumer</button>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={() => { if (need()) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
            <button onClick={() => { if (s) start(); else need(); }}>Restart</button>
          </div>
          <p style={{ margin: '10px 0 0' }}>
            {s ? `Producer: ${bp ? 'blocked' : 'ready'}. Consumer: ${bc ? 'blocked' : 'ready'}. ` +
              (s.mode === 'sync' ? 'Semaphores put a thread to sleep instead of letting it overflow or underflow the buffer.' : 'Without synchronization the threads ignore capacity, so items are overwritten or garbage is read.') : ''}
          </p>
        </div>
      </div>
      <div className="g2">
        <div className="card"><h2>Producer (▸ = next line)</h2>{s && <Code ops={PCP[s.mode]} pc={s.pc.p} blocked={bp} />}</div>
        <div className="card"><h2>Consumer (▸ = next line)</h2>{s && <Code ops={PCC[s.mode]} pc={s.pc.c} blocked={bc} />}</div>
      </div>
      <div className="card"><h2>Event log</h2><Log lines={s ? s.log : []} empty="No events yet." /></div>
    </div>
  );
}

function ReadersWriters({ S, bump, speed, nonce }: any) {
  const [pol, setPol] = useState('readers');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const s = S.rw;
  const seen = useRef(new Set<string>());
  const auto = useAuto(() => { rwStep(S.rw); bump(); if (!S.rw.q.length && !S.rw.act.length) auto.stop(); }, speed);
  useStopOnNonce(auto, nonce);
  const fresh = new Set<string>();
  const chip = (x: any) => {
    const k = x.id + (s.act.includes(x) ? 'A' : 'Q'); fresh.add(k);
    return <span key={k} className={`chip ${x.type === 'R' ? 'rd' : 'wr'}${seen.current.has(k) ? '' : ' enter'}`}>{x.id}{s.act.includes(x) ? ` (${x.rem})` : ''}</span>;
  };
  const rd = s.act.filter((a: any) => a.type === 'R'), wr = s.act.filter((a: any) => a.type === 'W');
  const lw = Math.max(0, ...s.q.filter((x: any) => x.type === 'W').map((x: any) => x.wait));
  const body = (
    <div>
      <div className="card">
        <div className="row mrow">
          <select aria-label="Policy" value={pol} onChange={e => { setPol(e.target.value); s.pol = e.target.value; s.log.push(`Policy changed to ${RWP[e.target.value]}.`); bump(); }}>
            <option value="readers">Readers preference</option>
            <option value="writers">Writers preference</option>
            <option value="fair">Fair (first come, first served)</option>
          </select>
          <button onClick={() => { rwAdd(s, 'R'); setMsg({ t: '', bad: false }); bump(); }}>+ Add reader</button>
          <button onClick={() => { rwAdd(s, 'W'); setMsg({ t: '', bad: false }); bump(); }}>+ Add writer</button>
          <button onClick={() => {
            const last = s.q[s.q.length - 1];
            if (!last) { setMsg({ t: 'Nobody is waiting, so there is nobody to remove.', bad: true }); return; }
            s.q.pop(); s.log.push(`t=${s.t}: ${last.id} was removed from the waiting queue by you.`);
            setMsg({ t: `Removed ${last.id} from the queue.`, bad: false }); bump();
          }}>Remove last waiting</button>
          <button className="p" onClick={() => {
            if (!s.q.length && !s.act.length) { setMsg({ t: 'The queue is empty. Add a reader or writer first.', bad: true }); return; }
            setMsg({ t: '', bad: false }); rwStep(s); bump();
          }}>Step</button>
          <button onClick={() => {
            if (!s.q.length && !s.act.length) { setMsg({ t: 'Add a reader or writer first, then press Auto.', bad: true }); return; }
            auto.toggle();
          }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => { auto.stop(); S.rw = rwNew(pol); seen.current = new Set(); setMsg({ t: 'Cleared. Add your own readers and writers.', bad: false }); bump(); }}>Clear all</button>
        </div>
        <p className="guide" style={{ margin: '10px 0 0' }}>A ready queue is loaded (R1, W1, R2). Step to let them in under the policy you chose, add or remove readers/writers, or Clear all for your own queue.</p>
        <p className="mu" style={{ margin: '6px 0 0' }}>
          {(!s.q.length && !s.act.length && !s.done ? 'Queue is empty. Add readers and writers in your own order, then Step. ' : '') +
            { readers: 'Readers preference: new readers join while others read, even when a writer waits. Writers can starve.', writers: 'Writers preference: once a writer waits, new readers must wait. Readers can starve instead.', fair: 'Fair: requests enter in arrival order, so nobody is overtaken. Concurrency is lower.' }[s.pol as string]}
        </p>
        <Msg text={msg.t} bad={msg.bad} />
      </div>
      <div className="g2">
        <div className="card"><h2>Waiting queue</h2>
          <div className="row">{s.q.length ? s.q.map(chip) : <span className="mu">empty</span>}</div></div>
        <div className="card"><h2>Inside the critical section (ticks left)</h2>
          <div className={`room ${wr.length ? 'locked' : rd.length ? 'shared' : 'idle'}`}>
            <div className="door"><span>{wr.length ? 'LOCKED' : rd.length ? 'OPEN' : 'FREE'}</span></div>
            <div className="mu">{wr.length ? 'A writer is inside: nobody else may enter.' : rd.length ? `${rd.length} reader(s) inside: more readers may join, writers must wait.` : 'Nobody is inside the critical section.'}</div>
          </div>
          <div className="box"><div className="t">Readers (shared)</div><div className="c">{rd.length ? rd.map(chip) : <span className="mu">none</span>}</div></div>
          <div className="box" style={{ marginTop: 8 }}><div className="t">Writer (exclusive)</div><div className="c">{wr.length ? wr.map(chip) : <span className="mu">none</span>}</div></div>
        </div>
      </div>
      <Kpis items={[['Time', s.t], ['Active readers', rd.length], ['Writer active', wr.length ? 'Yes' : 'No'], ['Longest writer wait', lw + ' ticks'], ['Completed', s.done], ['Rule violations', s.viol]]} />
      <div className="card"><h2>Event log</h2><Log lines={s.log} /></div>
    </div>
  );
  useEffect(() => { seen.current = fresh; });
  return body;
}

function DiningPhilosophers({ S, bump, speed, nonce }: any) {
  const [strat, setStrat] = useState('naive');
  const [count, setCount] = useState('5');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const s = S.dp;
  const auto = useAuto(() => { if (S.dp) { dpStep(S.dp); bump(); } }, speed);
  useStopOnNonce(auto, nonce);
  const start = () => {
    const err = intErr(count, 'the number of philosophers', 2, 8);
    if (err) { setMsg({ t: err, bad: true }); return false; }
    setMsg({ t: '', bad: false }); S.dp = dpNew(Number(count), strat); bump(); return true;
  };
  const need = () => { if (!S.dp) { setMsg({ t: 'Choose your philosopher count and press Start first.', bad: true }); return false; } return true; };
  const dead = s ? dpDead(s) : false;
  const pt = (a: number, r: number) => [160 + r * Math.cos(a), 150 + r * Math.sin(a)];
  const ang = (i: number) => (i * 360 / s.n - 90) * Math.PI / 180;
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>Five philosophers are seated ready. Step to watch them pick up forks. Change the count or strategy and press <b>Start</b> to apply, or Clear to empty the table.</p>
        <div className="row mrow">
          <label className="param"><span className="mu">Philosophers</span>
            <input type="number" min={2} max={8} value={count} placeholder="2–8" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Number of philosophers"
              onChange={e => { setCount(e.target.value); if (S.dp) setMsg({ t: 'Press Start to apply the new philosopher count.', bad: false }); }} /></label>
          <select aria-label="Strategy" value={strat} onChange={e => { setStrat(e.target.value); if (S.dp && !intErr(count, 'the number of philosophers', 2, 8)) { S.dp = dpNew(Number(count), e.target.value); bump(); } }}>
            <option value="naive">Naive (left fork first)</option>
            <option value="order">Resource order (lower first)</option>
            <option value="waiter">Waiter (one seat fewer)</option>
          </select>
          <button className="p" onClick={start}>Start</button>
          <button className="p" onClick={() => { if (need()) { dpStep(s); bump(); } }}>Step</button>
          <button onClick={() => { if (need()) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => { if (s) start(); else need(); }}>Restart</button>
          <button onClick={() => { auto.stop(); S.dp = null; setCount(''); setMsg({ t: 'Cleared. Choose your philosopher count and press Start.', bad: false }); bump(); }}>Clear</button>
          <button onClick={() => {
            if (!s) { setMsg({ t: 'Set up Dining Philosophers first: choose a philosopher count and press Start.', bad: true }); return; }
            const e = dpEdges(s);
            if (!e) { setMsg({ t: 'Step the simulation first: no fork is held yet.', bad: true }); return; }
            sendConnect('dp-rag', 'rag', 'Resource graph built from the current Dining Philosophers state (P = philosophers, R = forks). Solid R → P = fork held, dashed P → R = waiting for a fork. Red processes are deadlocked.', { edges: e });
          }}>Show in resource graph</button>
        </div>
        <Msg text={msg.t} bad={msg.bad} />
      </div>
      <div className="g2">
        <div className="card">
          <h2>Table</h2>
          {s ? (
            <div id="dpsvg">
              <svg viewBox="0 0 320 300" style={{ width: '100%', maxWidth: 380, display: 'block', margin: '0 auto' }}>
                <circle cx="160" cy="150" r="58" style={{ fill: 'var(--bg)', stroke: 'var(--bd)' }} />
                {s.own.map((o: number, j: number) => {
                  const a = ang(j) - (180 / s.n) * Math.PI / 180, [x1, y1] = pt(a, 52), [x2, y2] = pt(a, 72);
                  const [mx, my] = pt(a, 62), [px, py] = o >= 0 ? pt(ang(o), 105) : [0, 0];
                  return (
                    <g key={j}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={4} strokeLinecap="round" style={{ stroke: o < 0 ? 'var(--mu)' : 'var(--vi)' }} />
                      {o >= 0 && <line x1={mx} y1={my} x2={px} y2={py} strokeWidth={1.5} strokeDasharray="3 3" className="flow3" style={{ stroke: 'var(--vi)' }} />}
                    </g>
                  );
                })}
                {s.ph.map((p: any, i: number) => {
                  const [x, y] = pt(ang(i), 105);
                  const fill = p.st === 'E' ? 'var(--ok)' : p.st === 'H' ? 'var(--warn)' : 'var(--bd)';
                  return (
                    <g key={i} className={`phg ${dead ? 'dead' : p.st}`}>
                      <circle cx={x} cy={y} r={22} strokeWidth={2} style={{ fill: dead ? 'var(--err)' : fill, stroke: 'var(--tx)' }} />
                      <text x={x} y={y + 4} textAnchor="middle" fontSize={12} fontWeight={700} style={{ fill: dead || p.st !== 'T' ? 'var(--acx)' : 'var(--tx)' }}>P{i}</text>
                      <text x={x} y={y + 37} textAnchor="middle" fontSize={10} style={{ fill: 'var(--mu)' }}>meals {p.meals}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : <Empty title="Table not set up yet" text="Choose how many philosophers (2 to 8) and a strategy, then press Start." />}
          <p className="mu" style={{ margin: '8px 0 0' }}>Grey = thinking, amber = hungry, green = eating, red = deadlock. Purple forks are held; the dashed line shows the owner.</p>
        </div>
        <div className="card">
          <h2>Status</h2>
          {s && <Kpis items={[['Time', s.t], ['Eating', s.ph.filter((p: any) => p.st === 'E').length], ['Hungry', s.ph.filter((p: any) => p.st === 'H').length], ['Meals', s.ph.reduce((a: number, p: any) => a + p.meals, 0)]]} />}
          <p style={{ margin: 0 }}>
            {s && <>{dead && <><b className="flt">Deadlock.</b> Every philosopher holds one fork and waits for the next, so nobody can ever eat. This is hold-and-wait with a circular wait. </>}
              {{ naive: 'Naive: everyone picks the left fork, then the right. If all pick left at once, the system deadlocks.', order: 'Resource ordering: forks are numbered and each philosopher takes the lower-numbered fork first, so a circular wait cannot form.', waiter: `Waiter: at most ${s.n - 1} of your ${s.n} philosophers may try to eat, so at least one can always get both forks.` }[s.str as string]}</>}
          </p>
        </div>
      </div>
      <div className="card"><h2>Event log</h2><Log lines={s ? s.log : []} empty="No events yet." /></div>
    </div>
  );
}

function RaceCondition({ S, bump, speed, nonce }: any) {
  const [mode, setMode] = useState('raw');
  const [n, setN] = useState('3');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const [act, setAct] = useState<{ i: number; k: number } | null>(null);
  const s = S.race;
  const auto = useAuto(() => {
    if (!S.race) return;
    const c = [0, 1].filter(i => !raceDone(S.race, i) && !raceBlocked(S.race, i));
    if (!c.length) { auto.stop(); return; }
    const k = c[Math.floor(S.rnd() * c.length)]; raceStep(S.race, k); setAct(a => ({ i: k, k: (a?.k || 0) + 1 })); bump();
  }, speed);
  useStopOnNonce(auto, nonce);
  const start = (m = mode) => {
    const err = intErr(n, 'increments per thread', 1, 10);
    if (err) { setMsg({ t: err, bad: true }); return false; }
    setMsg({ t: '', bad: false }); S.race = raceNew(m, Number(n)); setAct(null); bump(); return true;
  };
  const need = () => { if (!S.race) { setMsg({ t: 'Set increments per thread and press Start first.', bad: true }); return false; } return true; };
  const step = (i: number) => { if (need()) { raceStep(s, i); setAct(a => ({ i, k: (a?.k || 0) + 1 })); bump(); } };
  const fin = s && raceDone(s, 0) && raceDone(s, 1);
  const lost = s ? s.log.filter((l: string) => l.includes('overwritten')).length : 0;
  const stat = useMemo(() => s ? { K: 500, raw: raceWrong('raw', s.n, 500), mtx: raceWrong('mtx', s.n, 500) } : null, [s?.n]); // eslint-disable-line
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>Ready to run: step thread A and B in any order you like. Change increments or mode and press <b>Start</b> to apply, or Clear to empty it.</p>
        <div className="row mrow">
          <select aria-label="Mode" value={mode} onChange={e => { setMode(e.target.value); if (S.race) start(e.target.value); }}>
            <option value="raw">No lock (race condition)</option>
            <option value="mtx">With a mutex</option>
          </select>
          <label className="param"><span className="mu">Increments per thread</span>
            <input type="number" min={1} max={10} value={n} placeholder="1–10" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Increments per thread"
              onChange={e => { setN(e.target.value); if (S.race) setMsg({ t: 'Press Start to apply the new increment count.', bad: false }); }} /></label>
          <button className="p" onClick={() => start()}>Start</button>
          <button className="p" onClick={() => step(0)}>Step thread A</button>
          <button className="p" onClick={() => step(1)}>Step thread B</button>
          <button onClick={() => { if (need()) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => { if (s) start(); else need(); }}>Restart</button>
          <button onClick={() => { auto.stop(); S.race = null; setN(''); setMsg({ t: 'Cleared. Set your increments and press Start.', bad: false }); bump(); }}>Clear</button>
        </div>
        <Msg text={msg.t} bad={msg.bad} />
        <p style={{ margin: '6px 0 0' }}>{s ? (s.mode === 'raw'
          ? 'counter++ is really three steps: LOAD, ADD, STORE. If both threads LOAD before either one STOREs, one update overwrites the other (a lost update). The final value depends on how the threads are interleaved.'
          : 'The mutex lets only one thread run LOAD, ADD, STORE at a time (the critical section), so no update is lost. The other thread waits at LOCK.') : ''}</p>
      </div>
      <div className="stage" id="rstage" aria-label="3D view: two threads and a shared counter">
        <div className="floor" />
        <div className="rig">
          {[0, 1].map(i => (
            <div key={i} className={`wk wk${'AB'[i]}${s && raceBlocked(s, i) ? ' wait' : ''}${act?.i === i ? ' lunge' + 'AB'[i] : ''}`}
              onAnimationEnd={() => setAct(null)}>
              <b>Thread {'AB'[i]}</b>
              <small>{s ? `reg = ${s.t[i].reg} · ${raceDone(s, i) ? 'done' : 'next ' + RACE_OPS[s.mode][s.t[i].pc]}` : 'not started'}</small>
            </div>
          ))}
          <div className={`cube${s && (lost > 0 || (fin && s.counter !== 2 * s.n)) ? ' badc' : ''}`} key={s ? s.counter + '-' + lost : 'none'}>
            <i>{s ? s.counter : '–'}</i><i>{s ? s.counter : '–'}</i><i>shared</i><i>shared</i><i>counter</i><i />
          </div>
          {s && s.mode === 'mtx' && (
            <div className={`gate${s.lock < 0 ? ' open' : ''}`}>
              <div className="lk">{s.lock < 0 ? '' : 'locked by ' + 'AB'[s.lock]}</div>
              <div className="bar" />
            </div>
          )}
        </div>
      </div>
      {s ? <Kpis items={[
        ['Shared counter', s.counter], ['Expected at the end', 2 * s.n],
        ['Increments finished', `${s.t[0].done + s.t[1].done} of ${2 * s.n}`],
        ['Result', fin ? (s.counter === 2 * s.n ? <span className="hit">Correct</span> : <span className="flt">Wrong: {2 * s.n - s.counter} lost</span>) : 'running'],
        ['Mutex', s.mode === 'mtx' ? (s.lock < 0 ? 'free' : 'held by ' + 'AB'[s.lock]) : 'not used'],
      ]} /> : <div className="kpis"><Empty title="Counter not set up yet" text="Choose increments per thread (1 to 10), pick a mode, and press Start." /></div>}
      <div className="g2">
        <div className="card"><h2>Threads</h2>
          {s && s.t.map((t: any, i: number) => (
            <div key={i} className="box" style={{ marginBottom: 8 }}>
              <div className="t">Thread {'AB'[i]}</div>
              <b>reg = {t.reg}</b> <span className="mu">finished {t.done} of {s.n}{raceBlocked(s, i) ? ' · waiting for the mutex' : ''}</span>
            </div>
          ))}
        </div>
        <div className="card"><h2>Instructions (▸ = next)</h2>
          {s && (
            <div className="g2" style={{ margin: 0 }}>
              {[0, 1].map(i => (
                <div key={i}><div className="mu">Thread {'AB'[i]}</div>
                  <Code ops={RACE_OPS[s.mode].map((o: string) => `${o.padEnd(6)} ${RACE_TXT[o]}`)}
                    pc={raceDone(s, i) ? -1 : s.t[i].pc} blocked={raceBlocked(s, i)} /></div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="card"><h2>How often does it go wrong?</h2>
        {s && stat && (
          <div id="racestat">
            {[['No lock', stat.raw], ['With mutex', stat.mtx]].map(([t, w]: any) => (
              <div className="cb" key={t}><span>{t}</span>
                <div className="tr"><div className="fl" style={{ width: `${w / stat.K * 100}%`, background: w ? 'var(--err)' : 'var(--ok)' }} /></div>
                <span>{w} wrong ({(w / stat.K * 100).toFixed(1)}%)</span></div>
            ))}
            <p className="mu" style={{ margin: '8px 0 0' }}>Each row replays {stat.K.toLocaleString()} random thread schedules of {s.n} increments per thread and counts how many end with the wrong total.</p>
          </div>
        )}
      </div>
      <div className="card"><h2>Event log</h2><Log lines={s ? s.log : []} empty="No events yet." /></div>
    </div>
  );
}

function Semaphore({ S, bump, speed, nonce }: any) {
  const [K, setK] = useState('2');
  const [n, setN] = useState('5');
  const [D, setD] = useState('3');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(0);
  const s = S.sem;
  const auto = useAuto(() => { if (S.sem) { if (semDone(S.sem)) { auto.stop(); return; } semStep(S.sem); bump(); } }, speed);
  useStopOnNonce(auto, nonce);
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setStageW(el.clientWidth));
    ro.observe(el); setStageW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const start = () => {
    let err = intErr(K, 'the number of permits (K)', 1, 6); if (err) { setMsg({ t: err, bad: true }); return false; }
    err = intErr(n, 'the number of threads', 1, 10); if (err) { setMsg({ t: err, bad: true }); return false; }
    err = intErr(D, 'the time inside', 1, 10); if (err) { setMsg({ t: err, bad: true }); return false; }
    setMsg({ t: '', bad: false }); S.sem = semNew(Number(K), Number(n), Number(D)); bump(); return true;
  };
  const need = () => { if (!S.sem) { setMsg({ t: 'Set permits, threads and time inside, then press Start first.', bad: true }); return false; } return true; };
  const applyMsg = () => { if (S.sem) setMsg({ t: 'Press Start to apply your new settings.', bad: false }); };
  const inn = s ? s.th.filter((x: any) => x.st === 'in').length : 0;
  const fin = s ? s.th.filter((x: any) => x.st === 'done').length : 0;
  /* Original slot assignment: a thread keeps its pad while inside. */
  const slotsRef = useRef<{ key: string; slots: number[] }>({ key: '', slots: [] });
  let slots: number[] = [];
  if (s) {
    const key = s.K + ',' + s.n;
    if (slotsRef.current.key !== key) slotsRef.current = { key, slots: Array(s.K).fill(-1) };
    slots = slotsRef.current.slots.map(t => t >= 0 && s.th[t]?.st === 'in' ? t : -1);
    s.th.forEach((x: any, i: number) => { if (x.st === 'in' && !slots.includes(i)) { const j = slots.indexOf(-1); if (j >= 0) slots[j] = i; } });
    slotsRef.current.slots = slots;
  }
  const doneIdx = s ? s.th.map((x: any, i: number) => i).filter((i: number) => s.th[i].st === 'done') : [];
  const outside = s ? [...s.q, ...s.th.map((x: any, i: number) => i).filter((i: number) => !['in', 'done', 'wait'].includes(s.th[i].st))] : [];
  const scale = stageW ? Math.min(1.1, stageW / 713) : 1;
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>Ready to run: press Step and watch threads take permits. Change permits, threads or time inside and press <b>Start</b> to apply, or Clear to empty it.</p>
        <div className="row mrow">
          <label className="param"><span className="mu">Permits (K)</span>
            <input type="number" min={1} max={6} value={K} placeholder="1–6" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Permits" onChange={e => { setK(e.target.value); applyMsg(); }} /></label>
          <label className="param"><span className="mu">Threads</span>
            <input type="number" min={1} max={10} value={n} placeholder="1–10" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Threads" onChange={e => { setN(e.target.value); applyMsg(); }} /></label>
          <label className="param"><span className="mu">Time inside (ticks)</span>
            <input type="number" min={1} max={10} value={D} placeholder="Ticks" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Time inside" onChange={e => { setD(e.target.value); applyMsg(); }} /></label>
          <button className="p" onClick={start}>Start</button>
          <button className="p" onClick={() => { if (need() && !semDone(s)) { semStep(s); bump(); } }}>Step</button>
          <button onClick={() => { if (need()) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => { if (s) start(); else need(); }}>Restart</button>
          <button onClick={() => { auto.stop(); S.sem = null; setK(''); setN(''); setD(''); setMsg({ t: 'Cleared. Set your permits, threads and time inside, then press Start.', bad: false }); bump(); }}>Clear</button>
        </div>
        <Msg text={msg.t} bad={msg.bad} />
        <p style={{ margin: '6px 0 0' }}>{s ? (s.K === 1
          ? 'K = 1 is a binary semaphore: it behaves like a lock, so only one thread is inside at a time.'
          : `Counting semaphore with ${s.K} permits: up to ${s.K} threads may be inside at once. The others wait in a first come, first served queue.`) : ''}</p>
      </div>
      <div className="stage" id="semstage" ref={stageRef} aria-label="3D view: threads waiting for semaphore permits">
        <div className="floor" />
        {s && (
          <div className="w3" id="semw" style={{ transform: `scale3d(${scale},${scale},${scale}) rotateX(51deg) rotateZ(-8deg)` }}>
            {Array.from({ length: s.K }, (_, j) => (
              <div key={'pad' + j} className="o3" style={{ transform: `translate3d(${(j - (s.K - 1) / 2) * 74}px,0,3px)` }}>
                <Cuboid w={62} h={62} d={6} c="var(--ac)" />
              </div>
            ))}
            <div className="o3" style={{ transform: 'translate3d(-160px,0,22px)' }}><Cuboid w={8} h={110} d={44} c="var(--warn)" /></div>
            <div className="o3 plate" style={{ transform: 'translate3d(0,-125px,30px)' }}>
              <Cuboid w={140} h={34} d={8} c="var(--chip-base)" inner={<span>S = {s.S}</span>} />
            </div>
            {s.th.map((x: any, i: number) => {
              let X = 0, Y = 0, Z = 20, o = 1;
              if (x.st === 'in') { X = (slots.indexOf(i) - (s.K - 1) / 2) * 74; Z = 26; }
              else {
                const finished = x.st === 'done', k = finished ? doneIdx.indexOf(i) : outside.indexOf(i);
                X = (finished ? 1 : -1) * (204 + (k % 2) * 63); Y = (Math.floor(k / 2) - 1) * 85;
                if (!finished && x.st !== 'wait') o = 0.35;
              }
              return (
                <div key={i} className="o3 mv" style={{ transform: `translate3d(${X}px,${Y}px,${Z}px)`, opacity: o }}>
                  <Cuboid w={34} h={34} d={34} c={col(i)} inner={'T' + (i + 1)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {s ? <Kpis items={[['Semaphore value S', s.S], [`Inside (max ${s.K})`, inn], ['Waiting', s.q.length], ['Finished', `${fin} of ${s.n}`], ['Most inside at once', s.maxIn]]} />
        : <div className="kpis"><Empty title="Semaphore not set up yet" text="Enter permits (K), thread count and time inside, then press Start." /></div>}
      <div className="g2">
        <div className="card">
          <h2>The two operations</h2>
          <pre className="code">{`wait(S):    if S > 0 then S = S - 1
            else block in the queue
signal(S):  if the queue is not empty wake one thread
            else S = S + 1`}</pre>
          <p className="mu" style={{ margin: '8px 0 0' }}>Gate = the waiting line. Green pads = permits. Cubes on a pad are inside the critical section.</p>
        </div>
        <div className="card"><h2>Event log</h2><Log lines={s ? s.log : []} empty="No events yet." /></div>
      </div>
    </div>
  );
}

/* ---------------- Processes & threads ---------------- */
export function ProcessesModule({ onSendToCpu }: { onSendToCpu: (ps: { name: string; born: number; b0: number; pri: number }[]) => void }) {
  const [tab, setTab] = useState<'life' | 'thr'>('life');
  const [nonce, setNonce] = useState(0);
  return (
    <div>
      <div className="top">
        <div className="row">
          <button className={tab === 'life' ? 'p' : ''} onClick={() => { setTab('life'); setNonce(x => x + 1); }}>Process lifecycle</button>
          <button className={tab === 'thr' ? 'p' : ''} onClick={() => { setTab('thr'); setNonce(x => x + 1); }}>Threads</button>
        </div>
      </div>
      <div hidden={tab !== 'life'}><Lifecycle onSendToCpu={onSendToCpu} nonce={nonce} /></div>
      <div hidden={tab !== 'thr'}><ThreadsCard /></div>
    </div>
  );
}

function Lifecycle({ onSendToCpu, nonce }: any) {
  const [k, setK] = useState(() => {
    const s = kNew(); s.Q = 3;
    [6, 4, 8].forEach((b, i) => kCreate(s, 0, { burst: b, pri: 1 + (i + 1) % 3, ioAfter: 3, ioDur: 3 }));
    return s;
  });
  const [, force] = useState(0);
  const bump = () => force(x => x + 1);
  const [sel, setSel] = useState<number | null>(1);
  const [name, setName] = useState('');
  const [burst, setBurst] = useState('');
  const [pri, setPri] = useState('');
  const [ioAfter, setIoAfter] = useState('');
  const [ioDur, setIoDur] = useState('');
  const [slice, setSlice] = useState('3');
  const [msg, setMsg] = useState({ t: '', bad: false });
  const auto = useAuto(() => { kStep(k); bump(); if (k.procs.every((p: any) => p.st === 'Terminated')) auto.stop(); }, 650);
  useStopOnNonce(auto, nonce);
  useEffect(() => { persist('schedulux-procs', k.procs.map((p: any) => ({ name: p.name, born: p.born, b0: p.b0, pri: p.pri }))); });
  const get = (id: number) => k.procs.find((p: any) => p.pid === id);
  const run = get(k.run);
  const SC: Record<string, string> = { New: 'var(--mu)', Ready: 'var(--warn)', Running: 'var(--ok)', Waiting: 'var(--vi)', Terminated: 'var(--err)' };
  const cnt = (st: string) => k.procs.filter((p: any) => p.st === st).length;
  const ready = (action: string) => {
    if (!k.procs.length) { setMsg({ t: `Create at least one process first, then ${action}.`, bad: true }); return false; }
    const err = intErr(slice, 'the time slice', 1, 20);
    if (err) { setMsg({ t: err, bad: true }); return false; }
    k.Q = Number(slice); setMsg({ t: '', bad: false }); return true;
  };
  const create = () => {
    if (k.procs.length >= 20) { setMsg({ t: 'This simulator holds at most 20 processes. Remove one before creating another.', bad: true }); return; }
    let err = intErr(burst, 'burst time', 1, 999); if (err) { setMsg({ t: err, bad: true }); return; }
    err = intErr(pri, 'priority', 0, 99); if (err) { setMsg({ t: err, bad: true }); return; }
    const ia = ioAfter.trim() === '' ? 0 : Number(ioAfter), id = ioDur.trim() === '' ? 0 : Number(ioDur);
    if (ioAfter.trim() !== '' && (err = intErr(ioAfter, 'I/O after', 0, 999))) { setMsg({ t: err, bad: true }); return; }
    if (ioDur.trim() !== '' && (err = intErr(ioDur, 'I/O duration', 0, 999))) { setMsg({ t: err, bad: true }); return; }
    if (ia > 0 && id < 1) { setMsg({ t: 'You set an I/O point but no I/O duration. Enter I/O duration ticks, or set I/O after to 0.', bad: true }); return; }
    if (ia >= Number(burst) && ia > 0) { setMsg({ t: `I/O after (${ia}) must be less than the burst (${burst}), or the process finishes before it can block.`, bad: true }); return; }
    const nm = name.trim();
    if (nm && !/^[\w .-]{1,16}$/.test(nm)) { setMsg({ t: 'Process name may use letters, digits, spaces, dots, dashes and underscores (max 16 characters).', bad: true }); return; }
    if (nm && k.procs.some((x: any) => x.name.toLowerCase() === nm.toLowerCase())) { setMsg({ t: `A process named "${nm}" already exists. Choose a different name.`, bad: true }); return; }
    const p = kCreate(k, 0, { name: nm || undefined, burst: Number(burst), pri: Number(pri), ioAfter: ia, ioDur: id });
    setSel(p.pid); setName(''); setBurst(''); setPri(''); setIoAfter(''); setIoDur('');
    setMsg({ t: `Created ${p.name}. Create more processes, set the time slice, then Step.`, bad: false }); bump();
  };
  const N: Record<string, [number, number]> = { New: [60, 90], Ready: [220, 90], Running: [400, 90], Terminated: [560, 90], Waiting: [310, 215] };
  const A: any[] = [['New>Ready', 108, 90, 172, 90, 'admit', 0, -8], ['Ready>Running', 268, 80, 352, 80, 'dispatch', 0, -8], ['Running>Ready', 352, 102, 268, 102, 'time out', 0, 15], ['Running>Terminated', 448, 90, 512, 90, 'exit', 0, -8], ['Running>Waiting', 392, 108, 342, 195, 'I/O request', 38, 0], ['Waiting>Ready', 288, 195, 236, 108, 'I/O done', -34, 0]];
  const chip = (p: any) => <span key={p.pid} className="chip" style={{ background: col(p.pid) }}>{p.name}</span>;
  const depth = (p: any): number => p.ppid && get(p.ppid) ? 1 + depth(get(p.ppid)) : 0;
  const s = sel != null ? get(sel) : null;
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>Three processes are ready — Step time forward, or create your own with a burst (CPU ticks it needs), a priority, and optionally an I/O wait. Remove or Clear all any time.</p>
        <div className="enroll" style={{ marginTop: 0 }}>
          <div className="fld wide"><label>Name (optional)</label>
            <input value={name} placeholder="Process name" maxLength={16} onChange={e => setName(e.target.value)} /></div>
          <div className="fld"><label>Burst (ticks)</label>
            <input type="number" min={1} max={999} value={burst} placeholder="Burst" onChange={e => setBurst(e.target.value)} /></div>
          <div className="fld"><label>Priority</label>
            <input type="number" min={0} max={99} value={pri} placeholder="Priority" onChange={e => setPri(e.target.value)} /></div>
          <div className="fld"><label>I/O after (ticks, 0 = never)</label>
            <input type="number" min={0} max={999} value={ioAfter} placeholder="I/O after" onChange={e => setIoAfter(e.target.value)} /></div>
          <div className="fld"><label>I/O duration (ticks)</label>
            <input type="number" min={0} max={999} value={ioDur} placeholder="I/O ticks" onChange={e => setIoDur(e.target.value)} /></div>
          <button className="p" onClick={create}>+ Create process</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={() => {
            const p = sel != null ? get(sel) : null;
            if (!p) { setMsg({ t: 'Select a process in the table first, then Fork.', bad: true }); return; }
            if (p.st === 'Terminated' || p.st === 'New') { setMsg({ t: `${p.name} is ${p.st}, so it cannot fork. Select a live process (Ready, Running or Waiting).`, bad: true }); return; }
            if (k.procs.length >= 20) { setMsg({ t: 'This simulator holds at most 20 processes.', bad: true }); return; }
            let nm = p.name + '-child', j = 2;
            while (k.procs.some((x: any) => x.name.toLowerCase() === nm.toLowerCase())) nm = p.name + '-child' + (j++);
            const c = kCreate(k, p.pid, { name: nm, burst: p.b0, pri: p.pri, ioAfter: p.ioAfter, ioDur: p.ioDur });
            setSel(c.pid); setMsg({ t: `Forked ${p.name}: child ${c.name} inherits its burst, priority and I/O plan.`, bad: false }); bump();
          }}>Fork selected</button>
          <button onClick={() => {
            if (!k.procs.length) { setMsg({ t: 'Create a process and Step until it is running first.', bad: true }); return; }
            kBlock(k); bump();
          }}>I/O request (running)</button>
          <button onClick={() => {
            const p = sel != null ? get(sel) : null;
            if (!p) { setMsg({ t: 'Select a process in the table first, then Kill.', bad: true }); return; }
            kKill(k, sel); setMsg({ t: `Killed ${p.name}. It stays in the table as Terminated.`, bad: false }); bump();
          }}>Kill selected</button>
          <button onClick={() => {
            const p = sel != null ? kRemove(k, sel) : null;
            if (!p) { setMsg({ t: 'Select a process in the table first, then Remove.', bad: true }); return; }
            setSel(null); setMsg({ t: `Removed ${p.name}. ${k.procs.length} process(es) left.`, bad: false }); bump();
          }}>Remove selected</button>
          <button className="p" onClick={() => { if (ready('Step')) { kStep(k); bump(); } }}>Step</button>
          <button onClick={() => { if (ready('press Auto')) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => {
            auto.stop(); setK(kNew()); setSel(null); setSlice('');
            setName(''); setBurst(''); setPri(''); setIoAfter(''); setIoDur('');
            setMsg({ t: 'Cleared. Create your own processes to begin again.', bad: false });
          }}>Clear all</button>
          <label className="param"><span className="mu">Time slice (ticks)</span>
            <input type="number" min={1} max={20} value={slice} placeholder="Slice" style={{ width: 84, minWidth: 0, flex: 'none' }} aria-label="Time slice"
              onChange={e => {
                setSlice(e.target.value);
                if (!e.target.value.trim()) { k.Q = null; return; }
                const err = intErr(e.target.value, 'the time slice', 1, 20);
                if (err) { k.Q = null; setMsg({ t: err, bad: true }); } else { k.Q = Number(e.target.value); setMsg({ t: '', bad: false }); }
              }} /></label>
          <button onClick={() => onSendToCpu(k.procs)}>Processes → scheduler</button>
        </div>
        <Msg text={msg.t} bad={msg.bad} />
      </div>
      {k.procs.length
        ? <Kpis items={[['Time', k.t], ['Context switches', k.cs], ['Running', run ? run.name : 'idle'], ['Finished', `${cnt('Terminated')} of ${k.procs.length}`]]} />
        : <div className="kpis"><Empty title="No processes yet" text="Create your first process above with its burst and priority, set the time slice, then Step." /></div>}
      <div className="g2">
        <div className="card">
          <h2>Process states (bright arrow = happened on the last step)</h2>
          <div id="ksvg" className="rail" tabIndex={0} role="region" aria-label="Process states">
            <svg viewBox="0 0 640 260" style={{ width: '100%', height: 'auto' }}>
              <defs>
                <marker id="pa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" style={{ fill: 'var(--mu)' }} /></marker>
                <marker id="pb" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" style={{ fill: 'var(--ac)' }} /></marker>
              </defs>
              {A.map(([key, x1, y1, x2, y2, lb, dx, dy]) => {
                const hot = k.lastTr.includes(key);
                return (
                  <g key={key}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={hot ? 3 : 1.5} markerEnd={`url(#${hot ? 'pb' : 'pa'})`} style={{ stroke: hot ? 'var(--ac)' : 'var(--mu)' }} />
                    <text x={(x1 + x2) / 2 + dx} y={(y1 + y2) / 2 + dy} textAnchor="middle" fontSize={10} style={{ fill: hot ? 'var(--ac)' : 'var(--mu)' }}>{lb}</text>
                  </g>
                );
              })}
              {Object.entries(N).map(([st, [cx, cy]]) => {
                const c = cnt(st);
                return (
                  <g key={st}>
                    <rect x={cx - 46} y={cy - 18} width={92} height={36} rx={8} strokeWidth={c ? 2.5 : 1.5}
                      style={{ fill: c ? `color-mix(in srgb,${SC[st]} 22%,var(--card))` : 'var(--card)', stroke: SC[st] }} />
                    <text x={cx} y={cy - 3} textAnchor="middle" fontSize={12} fontWeight={600} style={{ fill: 'var(--tx)' }}>{st}</text>
                    <text x={cx} y={cy + 13} textAnchor="middle" fontSize={10} style={{ fill: 'var(--mu)' }}>{c} proc</text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
        <div className="card">
          <h2>Kernel queues</h2>
          <div className="live">
            <div className="box"><div className="t">Ready queue</div>
              <div className="c">{k.rq.length ? k.rq.map((id: number) => chip(get(id))) : <span className="mu">empty</span>}</div></div>
            <div className="box"><div className="t">CPU</div>
              <div className="c">{run ? chip(run) : <span className="mu">idle</span>}</div></div>
            <div className="box"><div className="t">Waiting for I/O</div>
              <div className="c">{k.wq.length ? k.wq.map((id: number) => <span key={id}>{chip(get(id))}<small className="mu">{get(id).io}</small> </span>) : <span className="mu">empty</span>}</div></div>
          </div>
          <p className="mu" style={{ margin: '10px 0 0' }}>Educational model: one CPU and a ready queue. Each process uses the burst, priority and I/O settings you gave it when you created it.</p>
        </div>
      </div>
      <div className="g2">
        <div className="card">
          <h2>Process table (click a row to inspect its PCB)</h2>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Process</th><th>PPID</th><th>State</th><th>Priority</th><th>PC</th><th>CPU time</th><th>Left</th></tr></thead>
              <tbody>
                {k.procs.length ? k.procs.map((p: any) => {
                  const d = depth(p);
                  return (
                    <tr key={p.pid} className={p.pid === sel ? 'sel' : ''} onClick={() => setSel(p.pid)} style={{ cursor: 'pointer' }}>
                      <td>{'\u00a0\u00a0'.repeat(d)}{d ? '└ ' : ''}{p.name}</td>
                      <td>{p.ppid ? (get(p.ppid)?.name || 'P' + p.ppid) : '–'}</td>
                      <td style={{ color: SC[p.st], fontWeight: 600 }}>{p.st}</td>
                      <td>{p.pri}</td><td>{p.pc}</td><td>{p.cpu}</td><td>{p.burst}</td>
                    </tr>
                  );
                }) : <tr><td colSpan={7} className="mu">No processes yet. Create one above.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h2>Process Control Block</h2>
          {s ? (
            <dl className="pcb">
              <dt>PID</dt><dd>{s.pid}</dd>
              <dt>Parent</dt><dd>{s.ppid ? (get(s.ppid)?.name || 'P' + s.ppid) : 'none (init)'}</dd>
              <dt>State</dt><dd style={{ color: SC[s.st] }}>{s.st}</dd>
              <dt>Priority</dt><dd>{s.pri}</dd>
              <dt>Program counter</dt><dd>{s.pc}</dd>
              <dt>CPU time used</dt><dd>{s.cpu}</dd>
              <dt>CPU time left</dt><dd>{s.burst}</dd>
              <dt>I/O wait left</dt><dd>{s.st === 'Waiting' ? s.io : 0}</dd>
              <dt>I/O plan</dt><dd>{s.ioAfter ? `after ${s.ioAfter} CPU ticks, wait ${s.ioDur} ticks` : 'none'}</dd>
              <dt>Children</dt><dd>{k.procs.filter((c: any) => c.ppid === s.pid).map((c: any) => c.name).join(', ') || 'none'}</dd>
              <dt>Threads</dt><dd>1 (main thread)</dd>
            </dl>
          ) : <span className="mu">{k.procs.length ? 'Click a row in the process table to see its PCB.' : 'Create a process, then click its row to see its PCB.'}</span>}
        </div>
      </div>
      <div className="card"><h2>Kernel log</h2><Log lines={k.log} /></div>
    </div>
  );
}

function ThreadsCard() {
  const [n, setN] = useState('3');
  const [work, setWork] = useState('4');
  const [bt, setBt] = useState('1');
  const [after, setAfter] = useState('2');
  const [io, setIo] = useState('3');
  const [cleared, setCleared] = useState('');
  const view = (() => {
    if (!n.trim() && !work.trim() && !after.trim() && !io.trim())
      return { msg: cleared, bad: !!cleared, out: null as any };
    let err = intErr(n, 'the number of threads', 2, 10);
    if (err) return { msg: err, bad: true, out: null };
    err = intErr(work, 'work per thread', 2, 20);
    if (err) return { msg: err, bad: true, out: null };
    if (bt === '' || Number(bt) >= Number(n)) return { msg: 'Choose which thread blocks on I/O.', bad: true, out: null };
    err = intErr(after, 'blocks after', 1, Number(work) - 1);
    if (err) return { msg: err + ` It must block before finishing its ${work} ticks of work.`, bad: true, out: null };
    err = intErr(io, 'I/O ticks', 1, 20);
    if (err) return { msg: err, bad: true, out: null };
    const U = thrSim('user', Number(n), Number(work), Number(bt), Number(after), Number(io));
    const K = thrSim('kernel', Number(n), Number(work), Number(bt), Number(after), Number(io));
    return { msg: '', bad: false, out: { U, K } };
  })();
  const line = (r: any, t: string, note: string) => (
    <div style={{ marginBottom: 14 }}>
      <b>{t}</b> <span className="mu">finishes at tick {r.t}, idle ticks: {r.idle}</span>
      <div className="tcells">{r.tl.map((x: number, i: number) => x < 0
        ? <i key={i} className="idle" />
        : <i key={i} style={{ background: col(x) }}>T{x + 1}</i>)}</div>
      <p className="mu" style={{ margin: '6px 0 0' }}>{note}</p>
    </div>
  );
  return (
    <div>
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>A ready example is loaded below. Edit any value — how many threads, how much work each does, which one blocks on I/O, after how many ticks, and for how long — or Clear for your own.</p>
        <div className="row mrow">
          <label className="param"><span className="mu">Threads</span>
            <input type="number" min={2} max={10} value={n} placeholder="2–10" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Threads" onChange={e => { setN(e.target.value); setCleared(''); }} /></label>
          <label className="param"><span className="mu">Work each (ticks)</span>
            <input type="number" min={2} max={20} value={work} placeholder="Work" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Work per thread" onChange={e => setWork(e.target.value)} /></label>
          <label className="param"><span className="mu">Blocking thread</span>
            <select aria-label="Blocking thread" value={bt} onChange={e => setBt(e.target.value)}>
              <option value="">Choose…</option>
              {Array.from({ length: Math.max(0, Math.min(10, Number(n) || 0)) }, (_, i) => <option key={i} value={i}>T{i + 1}</option>)}
            </select></label>
          <label className="param"><span className="mu">blocks after (ticks)</span>
            <input type="number" min={1} value={after} placeholder="After" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Blocks after" onChange={e => setAfter(e.target.value)} /></label>
          <label className="param"><span className="mu">I/O ticks</span>
            <input type="number" min={1} max={20} value={io} placeholder="I/O" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="I/O ticks" onChange={e => setIo(e.target.value)} /></label>
          <button onClick={() => { setN(''); setWork(''); setAfter(''); setIo(''); setBt(''); setCleared('Cleared. Describe your own threads.'); }}>Clear</button>
        </div>
        <Msg text={view.msg} bad={view.bad} />
      </div>
      <div className="card">
        <h2>One program, two thread models (each cell = 1 CPU tick)</h2>
        {view.out ? (
          <div>
            {line(view.out.U, 'User-level threads (many-to-one)', `The kernel sees one process. When T${Number(bt) + 1} makes a blocking call, every thread waits ${io} ticks.`)}
            {line(view.out.K, 'Kernel-level threads (one-to-one)', `The kernel blocks only T${Number(bt) + 1}. The other threads keep the CPU, so the wait is hidden.`)}
            <p style={{ margin: 0 }}><b>What this means:</b> {view.out.U.t - view.out.K.t > 0
              ? `kernel-level threads finish ${view.out.U.t - view.out.K.t} tick(s) sooner on your numbers.`
              : 'both models finish at the same time on your numbers.'} Hatched cells are idle CPU time.</p>
          </div>
        ) : <Empty title="Threads not set up yet" text="Enter thread count, work each, the blocking thread, when it blocks, and its I/O ticks. Both thread models will run on your numbers." />}
      </div>
      <div className="card">
        <h2>Process vs thread</h2>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Aspect</th><th>Process</th><th>Thread</th></tr></thead>
            <tbody>
              <tr><td>Address space</td><td>Its own</td><td>Shared with its process</td></tr>
              <tr><td>Own state</td><td>PCB: PID, state, registers, memory info</td><td>TCB: registers, stack, program counter</td></tr>
              <tr><td>Creation cost</td><td>Higher (new address space)</td><td>Lower</td></tr>
              <tr><td>Communication</td><td>IPC: pipes, messages, shared memory</td><td>Directly through shared memory</td></tr>
              <tr><td>Failure</td><td>Isolated from other processes</td><td>A crash can take down the whole process</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Virtual memory ---------------- */
const fmtNs = (x: number) => x >= 1e6 ? (x / 1e6).toFixed(2) + ' ms' : x >= 1e3 ? (x / 1e3).toFixed(1) + ' µs' : Math.round(x) + ' ns';
const bin = (n: number, w: number) => n.toString(2).padStart(w, '0');

export function VirtualMemoryModule() {
  const [pageSize, setPageSize] = useState('1024');
  const [vpages, setVpages] = useState('16');
  const [frames, setFrames] = useState('3');
  const [tlbSize, setTlbSize] = useState('2');
  const [pol, setPol] = useState('fifo');
  const [addrs, setAddrs] = useState('0 1024 2048 3072 100 1030 4096 5000 0 1024 2060 6144');
  const [one, setOne] = useState('');
  const [vst, setVst] = useState(99);
  const [tlbTime, setTlbTime] = useState('10');
  const [memTime, setMemTime] = useState('100');
  const [svcTime, setSvcTime] = useState('8000000');
  const [note, setNote] = useState('');
  const auto = useAuto(() => {
    setVst(v => {
      const len = parseAddrs(addrs).list.length;
      if (v >= len) { auto.stop(); return v; }
      return v + 1;
    });
  }, 650);
  function parseAddrs(raw: string) {
    const list: number[] = [], bad: string[] = [], parts = nums(raw);
    parts.forEach((x: string) => {
      if (/^0x[0-9a-fA-F]+$/.test(x)) list.push(parseInt(x, 16));
      else if (/^\d+$/.test(x)) list.push(Number(x));
      else bad.push(x);
    });
    return { list, bad, raw: parts };
  }
  const A = parseAddrs(addrs);
  const cfgErr = !pageSize ? 'Choose your page size first.'
    : intErr(vpages, 'virtual pages', 1, 64) || intErr(frames, 'frames', 1, 16) || intErr(tlbSize, 'TLB entries', 1, 16);
  const cfg = { P: Number(pageSize) || 1024, V: Number(vpages) || 16, F: Number(frames) || 3, T: Number(tlbSize) || 2, pol };
  const untouched = !pageSize && !vpages.trim() && !frames.trim() && !tlbSize.trim() && !A.raw.length;
  const readT = (v: string) => v.trim() === '' ? null : (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : NaN);
  const tm = { tlb: readT(tlbTime), mem: readT(memTime), svc: readT(svcTime) };
  const tmComplete = [tm.tlb, tm.mem, tm.svc].every(v => v !== null && !Number.isNaN(v));
  const tmInvalid = [tm.tlb, tm.mem, tm.svc].some(v => Number.isNaN(v));
  let msg = '', msgBad = false, empty: [string, string] | null = null;
  if (untouched) empty = ['No addresses yet', 'Choose your page size, virtual pages, frames and TLB entries, then add your logical addresses.'];
  else if (cfgErr) { msg = cfgErr; msgBad = true; empty = ['Set up your memory first', 'Translation starts once page size, virtual pages, frames, TLB entries and at least one address are yours.']; }
  else if (A.bad.length) { msg = `Addresses must be decimal or hex (0x…). Check: ${A.bad.slice(0, 4).join(', ')}`; msgBad = true; empty = ['Check your addresses', 'Fix the entries named above; they are reported, never silently skipped.']; }
  else if (A.list.length > 200) { msg = `That is ${A.list.length} addresses; at most 200 are supported.`; msgBad = true; empty = ['Too many addresses', 'Shorten your address list to at most 200.']; }
  else if (!A.list.length) empty = ['Memory is set up', 'Now add your logical addresses (decimal or hex) and press Step.'];
  else if (tmInvalid) { msg = 'Timings must be numbers of nanoseconds, 0 or more.'; msgBad = true; }
  else if (!tmComplete) msg = 'Translation is running. Enter your TLB, memory and page-fault timings (ns) to also calculate effective access time.';
  const shown = Math.min(vst, A.list.length);
  const R = !empty ? vmRun(cfg, A.list, shown) : null;
  const S = R ? R.steps : [], ok = S.filter((s: any) => !s.err);
  const th = ok.filter((s: any) => s.tlb === 'hit').length, fl = ok.filter((s: any) => s.pt === 'fault').length;
  const L = S[S.length - 1];
  const ob = Math.log2(cfg.P), pb = Math.max(1, Math.ceil(Math.log2(cfg.V)));
  useEffect(() => {
    persist('schedulux-vm', { cfg, addrs, faults: !cfgErr && A.list.length ? vmRun(cfg, A.list, A.list.length).steps.filter((s: any) => s.pt === 'fault').map((s: any) => s.p) : [] });
  });
  useEffect(() => {
    const c = takeConnect('vm');
    if (c?.data?.timings) {
      setTlbTime(String(c.data.timings.tlb)); setMemTime(String(c.data.timings.mem));
      if (c.data.timings.svc != null) setSvcTime(String(c.data.timings.svc));
      setNote(c.msg || '');
    }
  }, []); // eslint-disable-line
  const stepReady = () => {
    if (cfgErr) { setNote(cfgErr); return false; }
    if (A.bad.length) { setNote(`Fix these addresses first: ${A.bad.slice(0, 4).join(', ')}`); return false; }
    if (!A.list.length) { setNote('Add at least one logical address first.'); return false; }
    setNote(''); return true;
  };
  const bx = (t: string, v: any, c?: string) => (
    <div className="vbx" style={c ? { borderColor: c } : undefined}><small>{t}</small><b>{v}</b></div>
  );
  const ar = <span>➜</span>;
  const cp = (t: string, hot?: boolean) => (
    <span className="chip" style={{ background: 'var(--bd)', color: 'var(--tx)', outline: hot ? '2px solid var(--ac)' : undefined }}>{t}</span>
  );
  const em = <span className="chip" style={{ background: 'var(--bg)', border: '1px dashed var(--bd)', color: 'var(--mu)' }}>empty</span>;
  const applyHw = () => {
    let hw: any = null;
    try { hw = JSON.parse(sessionStorage.getItem('schedulux-hw') || 'null'); } catch { /* ignore */ }
    if (!hw?.b?.l1 || !hw?.b?.l2) { sendConnect('hv', 'perf', 'Run the device benchmark first, then apply its timings to the virtual memory simulator.', {}); return; }
    const t = Math.max(1, Math.round(hw.b.l1)), m = Math.max(1, Math.round(hw.b.l2));
    setTlbTime(String(t)); setMemTime(String(m));
    const svc = hw.b.lat != null ? Math.round(hw.b.lat * 1e6) : Number(svcTime);
    if (hw.b.lat != null) setSvcTime(String(svc));
    setNote(`Applied this device's measured timings: TLB/cache ${t} ns, memory ${m} ns, page-fault service ${fmtNs(svc)}. Add your addresses and page setup to see the effective access time.`);
  };
  return (
    <div>
      <div className="card">
        <div className="row mrow">
          <label className="param"><span className="mu">Page size (bytes)</span>
            <select aria-label="Page size" value={pageSize} onChange={e => { setPageSize(e.target.value); setVst(v => Math.min(v, A.list.length)); }}>
              <option value="">Choose…</option><option>256</option><option>512</option><option>1024</option><option>2048</option><option>4096</option>
            </select></label>
          <label className="param"><span className="mu">Virtual pages</span>
            <input type="number" min={1} max={64} value={vpages} placeholder="Pages" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Virtual pages" onChange={e => setVpages(e.target.value)} /></label>
          <label className="param"><span className="mu">Frames</span>
            <input type="number" min={1} max={16} value={frames} placeholder="Count" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Frames" onChange={e => setFrames(e.target.value)} /></label>
          <label className="param"><span className="mu">TLB entries</span>
            <input type="number" min={1} max={16} value={tlbSize} placeholder="Count" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="TLB entries" onChange={e => setTlbSize(e.target.value)} /></label>
          <select aria-label="Replacement policy" value={pol} onChange={e => setPol(e.target.value)}>
            <option value="fifo">FIFO replacement</option>
            <option value="lru">LRU replacement</option>
          </select>
        </div>
        <div className="enroll">
          <div className="fld wide"><label>Logical addresses (separated by spaces; decimal or hex 0x…)</label>
            <input value={addrs} placeholder="Type your logical addresses here" aria-label="Logical addresses"
              onChange={e => { setAddrs(e.target.value); setVst(v => Math.min(v, parseAddrs(e.target.value).list.length)); }} /></div>
          <div className="fld"><label>Add one address</label>
            <input value={one} placeholder="Address" onChange={e => setOne(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (document.getElementById('vadd') as HTMLButtonElement)?.click(); } }} /></div>
          <button className="p" id="vadd" onClick={() => {
            const raw = one.trim();
            if (!raw) { setNote('Type the value to add first.'); return; }
            if (!(/^\d+$/.test(raw) || /^0x[0-9a-fA-F]+$/.test(raw))) { setNote(`An address must be decimal or hex (0x…). You typed "${raw}".`); return; }
            setAddrs(addrs.trim() ? addrs.trim() + ' ' + raw : raw); setOne(''); setNote('');
          }}>+ Add address</button>
          <button onClick={() => {
            const parts = nums(addrs);
            if (!parts.length) { setNote('Nothing to remove: the address list is already empty.'); return; }
            parts.pop(); setAddrs(parts.join(' ')); setNote('');
            setVst(v => Math.min(v, parseAddrs(parts.join(' ')).list.length));
          }}>Remove last</button>
          <button onClick={() => {
            setAddrs(''); setOne(''); setVpages(''); setFrames(''); setTlbSize('');
            setTlbTime(''); setMemTime(''); setSvcTime(''); setPageSize(''); setVst(0);
            setNote('Cleared. Set up your memory and addresses again.');
          }}>Clear all</button>
        </div>
        <div className="row mrow" style={{ marginTop: 10 }}>
          <span className="mu">Timings (ns):</span>
          <label className="param"><span className="mu">TLB</span>
            <input type="number" min={0} value={tlbTime} placeholder="ns" style={{ width: 90, minWidth: 0, flex: 'none' }} aria-label="TLB time in nanoseconds" onChange={e => setTlbTime(e.target.value)} /></label>
          <label className="param"><span className="mu">memory</span>
            <input type="number" min={0} value={memTime} placeholder="ns" style={{ width: 100, minWidth: 0, flex: 'none' }} aria-label="Memory time in nanoseconds" onChange={e => setMemTime(e.target.value)} /></label>
          <label className="param"><span className="mu">page-fault service</span>
            <input type="number" min={0} value={svcTime} placeholder="ns" style={{ width: 110, minWidth: 0, flex: 'none' }} aria-label="Page fault time in nanoseconds" onChange={e => setSvcTime(e.target.value)} /></label>
          <button onClick={applyHw}>Use my device timings</button>
        </div>
        <Msg text={note || msg} bad={!!note || msgBad} />
      </div>
      {empty ? <div className="kpis"><Empty title={empty[0]} text={empty[1]} /></div> : (
        <Kpis items={[
          ['Accesses shown', ok.length],
          ['TLB hit ratio', ok.length ? Math.round(th / ok.length * 100) + '%' : '–'],
          ['Page faults', fl],
          ['Fault rate', ok.length ? Math.round(fl / ok.length * 100) + '%' : '–'],
          ['Effective access time', ok.length && tmComplete ? fmtNs(vmEat(S, tm)) : 'enter timings'],
        ]} />
      )}
      <div className="card">
        <div className="row">
          <button onClick={() => setVst(v => Math.max(0, Math.min(v, A.list.length) - 1))}>◂ Back</button>
          <button className="p" onClick={() => { if (stepReady()) setVst(v => Math.min(A.list.length, Math.min(v, A.list.length) + 1)); }}>Step ▸</button>
          <button onClick={() => { if (stepReady()) auto.toggle(); }}>{auto.on ? 'Ⅱ Pause' : '▸ Auto'}</button>
          <button onClick={() => { if (stepReady()) setVst(A.list.length); }}>Show all</button>
          <button onClick={() => setVst(0)}>Restart steps</button>
          <span className="mu">{empty ? '' : `${shown} of ${A.list.length} accesses`}</span>
        </div>
      </div>
      <div className="card">
        <h2>Address translation (last step)</h2>
        {empty || !L ? <span className="mu">{empty ? '' : 'Press Step to translate the first address.'}</span>
          : L.err ? <span className="flt">Address {L.a} is outside the {cfg.V * cfg.P}-byte virtual address space (invalid reference).</span>
          : (
            <div className="vflow">
              {bx('Logical address', L.a)}{ar}
              {bx('Page | offset', <>{bin(L.p, pb)} | {bin(L.o, ob)}<br />page {L.p}, offset {L.o}</>)}{ar}
              {bx('TLB', L.tlb === 'hit' ? 'HIT' : 'MISS', L.tlb === 'hit' ? 'var(--ok)' : 'var(--warn)')}
              {L.tlb !== 'hit' && <>{ar}{bx('Page table', L.pt === 'hit' ? 'valid entry' : 'PAGE FAULT', L.pt === 'hit' ? 'var(--ok)' : 'var(--err)')}</>}
              {L.pt === 'fault' && <>{ar}{bx('Fault handler', L.evict !== null ? `evict page ${L.evict}, load page ${L.p}` : `load page ${L.p} into a free frame`, 'var(--err)')}</>}
              {ar}{bx('Frame', L.f)}{ar}
              {bx('Physical address', `${L.f} × ${cfg.P} + ${L.o} = ${L.pa}`, 'var(--ac)')}
            </div>
          )}
      </div>
      <div className="g2">
        <div className="card">
          <h2>TLB (oldest entry first)</h2>
          {R && <div className="row">{Array.from({ length: cfg.T }, (_, i) => R.tlb[i]
            ? <span key={i}>{cp(`page ${R.tlb[i].p} → frame ${R.tlb[i].f}`)}</span> : <span key={i}>{em}</span>)}</div>}
          <h2 style={{ marginTop: 14 }}>Physical frames</h2>
          {R && <div className="row">{Array.from({ length: cfg.F }, (_, i) => R.fr[i] < 0
            ? <span key={i}>{em}</span> : <span key={i}>{cp(`frame ${i}: page ${R.fr[i]}`, !!(L && !L.err && L.f === i))}</span>)}</div>}
        </div>
        <div className="card">
          <h2>Page table</h2>
          {R && (
            <div style={{ overflow: 'auto', maxHeight: 300 }}>
              <table>
                <thead><tr><th>Page</th><th>Valid</th><th>Frame</th></tr></thead>
                <tbody>{R.pt.map((e: any, p: number) => (
                  <tr key={p} className={L && !L.err && L.p === p ? 'sel' : ''}><td>{p}</td><td>{e.v ? '1' : '0'}</td><td>{e.v ? e.f : '–'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <div className="card">
        <h2>Access history</h2>
        <div className="rail" tabIndex={0} role="region" aria-label="Access history">
          <table>
            <thead><tr><th>#</th><th>Address</th><th>Page</th><th>Offset</th><th>TLB</th><th>Page table</th><th>Frame</th><th>Physical</th><th>Note</th></tr></thead>
            <tbody>
              {S.map((s: any, i: number) => s.err
                ? <tr key={i}><td>{i + 1}</td><td>{s.a}</td><td colSpan={6} className="flt">invalid address</td><td>outside address space</td></tr>
                : <tr key={i}><td>{i + 1}</td><td>{s.a}</td><td>{s.p}</td><td>{s.o}</td>
                    <td className={s.tlb === 'hit' ? 'hit' : 'flt'}>{s.tlb}</td>
                    <td className={s.pt === 'fault' ? 'flt' : 'hit'}>{s.tlb === 'hit' ? '–' : s.pt === 'hit' ? 'hit' : 'fault'}</td>
                    <td>{s.f}</td><td>{s.pa}</td><td>{s.evict !== null ? 'evicted page ' + s.evict : ''}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button onClick={() => {
            if (cfgErr) { setNote(cfgErr); return; }
            const okSteps = vmRun(cfg, A.list, A.list.length).steps.filter((s: any) => !s.err);
            if (!okSteps.length) { setNote('Add valid logical addresses first, then send their page references to Page replacement.'); return; }
            sendConnect('vm-pg', 'pg',
              `Loaded the ${okSteps.length} page reference(s) from your virtual-memory addresses (${Math.min(8, cfg.F)} frames). Compare all five replacement algorithms on your own string.`,
              { refs: okSteps.map((s: any) => s.p).join(' '), frames: Math.min(8, cfg.F), alg: cfg.pol });
          }}>Send references to page replacement</button>
          <button onClick={() => {
            if (cfgErr) { setNote(cfgErr); return; }
            const f = vmRun(cfg, A.list, A.list.length).steps.filter((s: any) => s.pt === 'fault');
            if (!f.length) { setNote('Your addresses caused no page faults, so there is nothing to send to disk scheduling.'); return; }
            const size = 200;
            sendConnect('vm-disk', 'disk',
              `Loaded ${f.length} page-fault swap-in(s) as disk requests (cylinder = page × ${size - 1} ÷ ${Math.max(cfg.V - 1, 1)}). Every fault costs a disk access, so seek order matters.`,
              { queue: f.map((s: any) => Math.round(s.p * (size - 1) / Math.max(cfg.V - 1, 1))).join(' ') });
          }}>Send page faults to disk scheduling</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- File system ---------------- */
const BS = 4;
export function FileSystemModule() {
  const [s, setS] = useState(() => {
    const fs = fsNew(32);
    fsMk(fs, 'dir', 'docs'); fsMk(fs, 'file', 'readme.txt', 8, 'contiguous');
    fsMk(fs, 'file', 'photo.jpg', 20, 'indexed'); fsMk(fs, 'file', 'log.txt', 12, 'linked');
    fs.cwd = fs.nodes[0].kids[0]; fsMk(fs, 'file', 'report.txt', 16, 'contiguous'); fs.cwd = 0;
    fs.log = ['Ready example loaded: docs/report.txt, readme.txt, photo.jpg and log.txt. Select a file to inspect it, or format a blank disk to start your own.'];
    return fs;
  });
  const [, force] = useState(0);
  const bump = () => force(x => x + 1);
  const [sel, setSel] = useState<number | null>(2);
  const [name, setName] = useState('');
  const [kb, setKb] = useState('10');
  const [method, setMethod] = useState('contiguous');
  const [blocks, setBlocks] = useState('32');
  const nameRef = useRef<HTMLInputElement>(null);
  const act = (r: any) => { s.log.push(r.msg); if (r.id) setSel(r.id); bump(); };
  const N = s.nodes, used = s.disk.filter((x: any) => x !== null).length, free = s.B - used;
  const run = fsRun(s), all = Object.values(N) as any[];
  const selNode = sel != null ? N[sel] : null;
  const selB = selNode && selNode.type === 'file' ? new Set(fsSeq(selNode)) : new Set();
  useEffect(() => {
    persist('schedulux-fs', {
      B: s.B,
      selected: selNode && selNode.type === 'file'
        ? { name: selNode.name, m: selNode.m, perm: selNode.perm, seq: fsSeq(selNode) } : null,
    });
  });
  const toDisk = () => {
    const n = sel != null ? N[sel] : null;
    if (!n || n.type !== 'file') { s.log.push('Select a file first.'); bump(); return; }
    if (n.perm[0] !== 'r') { s.log.push(`Permission denied: ${n.name} is not readable.`); bump(); return; }
    const q = fsSeq(n), size = 200;
    sendConnect('fs-disk', 'disk',
      `Loaded the ${q.length} block reads of ${n.name} (${n.m}) as disk requests (cylinder = block × ${size - 1} ÷ ${s.B - 1}). Compare head movement for different file layouts.`,
      { queue: q.map((b: number) => Math.round(b * (size - 1) / (s.B - 1))).join(' ') });
  };
  const tree = (id: number, d: number): React.ReactNode => {
    const n = N[id]; if (!n) return null;
    const kids = n.kids.map((k: number) => N[k]).filter(Boolean)
      .sort((a: any, b: any) => a.type < b.type ? -1 : a.type > b.type ? 1 : a.name.localeCompare(b.name));
    return (
      <span key={id}>
        <button className={`fn${id === sel ? ' sel' : ''}${id === s.cwd ? ' cwd' : ''}`}
          style={{ paddingLeft: `min(28%,${6 + d * 16}px)` }}
          onClick={() => {
            setSel(id);
            if (n.type === 'dir') { const r = fsCd(s, id); if (!r.ok) s.log.push(r.msg); }
            bump();
          }}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {n.type === 'dir'
              ? <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              : <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></>}
          </svg>
          <b>{n.name}</b>
          <small>{n.perm}{n.type === 'file' ? ` · ${n.m} · ${fsSeq(n).length} blk` : ''}</small>
        </button>
        {kids.map((k: any) => tree(k.id, d + 1))}
      </span>
    );
  };
  const kbNum = Number(kb);
  return (
    <div>
      <Kpis items={[
        ['Blocks used', `${used} / ${s.B}`], ['Free blocks', free], ['Largest free run', run],
        ['External fragmentation', free ? Math.round((1 - run / free) * 100) + '%' : '0%'],
        ['Files', all.filter(n => n.type === 'file').length],
        ['Folders', all.filter(n => n.type === 'dir').length - 1],
      ]} />
      <div className="card">
        <p className="guide" style={{ marginBottom: 4 }}>A ready disk is loaded with files and a folder — select, read, grow, rename or remove them, create your own, or format a blank disk of your chosen size.</p>
        <div className="row mrow">
          <label className="param"><span className="mu">Disk blocks (1 block = 4 KB)</span>
            <input type="number" min={8} max={128} value={blocks} placeholder="8–128" style={{ width: 84, minWidth: 0, flex: 'none' }} aria-label="Disk blocks" onChange={e => setBlocks(e.target.value)} /></label>
          <button onClick={() => {
            let B = s.B;
            if (blocks.trim()) {
              const err = intErr(blocks, 'disk blocks', 8, 128);
              if (err) { s.log.push(err); bump(); return; }
              B = Number(blocks);
            }
            const fs = fsNew(B);
            fs.log.push(`Formatted a blank disk with ${B} blocks (${B * BS} KB). Create your own files and folders.`);
            setS(fs); setSel(null); setName(''); setKb('');
          }}>Format / clear disk</button>
        </div>
        <div className="row mrow" style={{ marginTop: 10 }}>
          <span className="mu">Current folder:</span>
          <b>{fsPath(s, s.cwd)}</b>
          <button onClick={() => {
            const p = N[s.cwd].parent;
            act(p === null ? { ok: false, msg: 'Already at the root folder.' } : fsCd(s, p));
          }}>↑ Up</button>
          <input ref={nameRef} value={name} placeholder="File or folder name" aria-label="Name" style={{ maxWidth: 200 }} onChange={e => setName(e.target.value)} />
          <label className="param">
            <input type="number" min={1} max={64} value={kb} placeholder="Size" style={{ width: 76, minWidth: 0, flex: 'none' }} aria-label="Size in KB" onChange={e => setKb(e.target.value)} />
            <span className="mu">KB</span></label>
          <select aria-label="Allocation method" value={method} onChange={e => setMethod(e.target.value)}>
            <option value="contiguous">Contiguous</option>
            <option value="linked">Linked</option>
            <option value="indexed">Indexed</option>
          </select>
          <button className="p" onClick={() => {
            if (!name.trim()) { s.log.push('Type a file name first.'); bump(); nameRef.current?.focus(); return; }
            const raw = kb.trim(), v = Number(raw);
            if (raw === '' || !Number.isFinite(v) || v < 1 || v > 64) {
              s.log.push(raw === '' ? 'Enter file size in KB first (a number from 1 to 64).' : `file size in KB must be a number from 1 to 64. You typed "${raw}".`);
              bump(); return;
            }
            act(fsMk(s, 'file', name, v, method));
          }}>+ New file</button>
          <button onClick={() => {
            if (!name.trim()) { s.log.push('Type a folder name first.'); bump(); nameRef.current?.focus(); return; }
            act(fsMk(s, 'dir', name));
          }}>+ New folder</button>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <span className="mu">Selected:</span>
          <b>{selNode ? fsPath(s, sel) : 'none'}</b>
          <button onClick={() => act(fsRen(s, sel, name))}>Rename to name box</button>
          <button onClick={() => { const r = fsDel(s, sel); if (r.ok) setSel(null); act(r); }}>Remove selected</button>
          <button onClick={() => act(fsRead(s, sel))}>Read</button>
          <button onClick={() => act(fsGrow(s, sel))}>+1 block</button>
          <div className="row" role="group" aria-label="Permissions">
            <span className="mu">Permissions</span>
            {[0, 1, 2].map(i => (
              <button key={i} disabled={!selNode} className={selNode && selNode.perm[i] !== '-' ? 'p' : ''}
                onClick={() => {
                  if (sel != null && N[sel]) { fsPerm(s, sel, i); s.log.push(`Permissions of ${N[sel].name} are now ${N[sel].perm}.`); }
                  bump();
                }}>{'rwx'[i]}</button>
            ))}
          </div>
          <button onClick={toDisk}>Read via disk scheduling</button>
        </div>
      </div>
      <div className="g2">
        <div className="card"><h2>Directory tree (click to select; folders also open)</h2>{tree(0, 0)}</div>
        <div className="card">
          <h2>Disk blocks (1 block = 4 KB)</h2>
          <div className="bkm">
            {s.disk.map((x: any, i: number) => x === null
              ? <div key={i} className="fr" title={`block ${i}: free`}>{i}</div>
              : <div key={i} className={selB.has(i) ? 'on' : ''} style={{ background: col(x) }} title={`block ${i}: ${N[x].name}`}>{N[x].idx === i ? 'I' : i}</div>)}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            {all.filter(n => n.type === 'file').length
              ? <>{all.filter(n => n.type === 'file').map(n => (
                  <span key={n.id}><span className="dot" style={{ background: col(n.id) }} />{n.name}</span>
                ))}<span className="mu">I = index block</span></>
              : <span className="mu">Disk is empty. Create your first file above.</span>}
          </div>
        </div>
      </div>
      <div className="g2">
        <div className="card">
          <h2>Selected item</h2>
          {!selNode
            ? <span className="mu">{all.length > 1 ? 'Click an item in the tree to inspect it.' : 'Nothing here yet. Create a file or folder above, then click it to inspect its blocks.'}</span>
            : selNode.type === 'dir' ? (
              <dl className="pcb">
                <dt>Path</dt><dd>{fsPath(s, sel)}</dd>
                <dt>Permissions</dt><dd>{selNode.perm}</dd>
                <dt>Contains</dt><dd>{selNode.kids.length} item(s)</dd>
              </dl>
            ) : (() => {
              const b = selNode.blocks, q = fsSeq(selNode);
              const lay = selNode.m === 'contiguous' ? `start block ${b[0]}, length ${b.length}`
                : selNode.m === 'linked' ? b.join(' → ') + ' → end'
                : `index block ${selNode.idx} → [${b.join(', ')}]`;
              return (
                <dl className="pcb">
                  <dt>Path</dt><dd>{fsPath(s, sel)}</dd>
                  <dt>Method</dt><dd>{selNode.m}</dd>
                  <dt>Size</dt><dd>{selNode.kb} KB in {q.length} block(s)</dd>
                  <dt>Layout</dt><dd>{lay}</dd>
                  <dt>Wasted space</dt><dd>{b.length * BS - selNode.kb} KB (internal fragmentation)</dd>
                  <dt>Read cost</dt><dd>{q.length} reads, {seekCount(q)} seek(s)</dd>
                  <dt>Permissions</dt><dd>{selNode.perm}</dd>
                </dl>
              );
            })()}
        </div>
        <div className="card">
          <h2>Same size, three allocation methods</h2>
          <div className="rail" tabIndex={0} role="region" aria-label="File allocation comparison">
            {!kb.trim()
              ? <span className="mu">Enter a file size above and this compares contiguous, linked and indexed allocation for that size on your current disk.</span>
              : !(kbNum >= 1 && Math.ceil(kbNum / BS) <= 16)
                ? <span className="flt">File size must be from 1 to 64 KB.</span>
                : (
                  <table>
                    <thead><tr><th>Method</th><th>Blocks</th><th>Seeks to read</th><th>Result</th></tr></thead>
                    <tbody>
                      {fsCompare(s, kbNum).map((r: any) => (
                        <tr key={r.m}>
                          <td style={{ textTransform: 'capitalize' }}>{r.m}</td>
                          <td>{r.ok ? r.used : '–'}</td>
                          <td>{r.ok ? r.seeks : '–'}</td>
                          <td className={r.ok ? 'hit' : 'flt'}>{r.ok ? 'Fits' : r.msg}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
          </div>
        </div>
      </div>
      <div className="card"><h2>Event log</h2><Log lines={s.log} /></div>
    </div>
  );
}

/* ---------------- Device performance ---------------- */
const fmtB = (b: number) => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(0) + ' MB' : (b / 1e3).toFixed(0) + ' KB';
let HW: any = (() => {
  try { return JSON.parse(sessionStorage.getItem('schedulux-hw') || 'null') || { info: {}, b: null, busy: false, status: '', when: '' }; }
  catch { return { info: {}, b: null, busy: false, status: '', when: '' }; }
})();
const saveHw = () => persist('schedulux-hw', { info: HW.info, b: HW.b, when: HW.when });

export function DeviceModule() {
  const [, force] = useState(0);
  const bump = () => force(x => x + 1);
  const hwInfo = () => {
    const n: any = navigator, c = n.connection || {};
    HW.info = {
      cores: n.hardwareConcurrency || null, mem: n.deviceMemory || null,
      plat: (n.userAgentData && n.userAgentData.platform) || n.platform || 'unknown',
      screen: `${screen.width}×${screen.height}`, dpr: window.devicePixelRatio || 1,
      net: c.effectiveType || null, down: c.downlink || null,
    };
    try { if (n.getBattery) n.getBattery().then((b: any) => { HW.info.bat = b.level; HW.info.chg = b.charging; saveHw(); bump(); }).catch(() => {}); } catch { /* ignore */ }
    try { if (n.storage?.estimate) n.storage.estimate().then((e: any) => { HW.info.quota = e.quota; saveHw(); bump(); }).catch(() => {}); } catch { /* ignore */ }
  };
  const run = async () => {
    if (HW.busy) return;
    HW.busy = true; hwInfo();
    const now = () => performance.now();
    const rate = (fn: () => void, ms: number) => { let n = 0, t; const t0 = now(); do { fn(); n++; t = now(); } while (t - t0 < ms); return n / ((t - t0) / 1000); };
    let hx = 123456789, hf = 0;
    const b: any = {};
    const steps: [string, () => void | Promise<void>][] = [
      ['CPU integer speed', () => { b.int = rate(() => { for (let i = 0; i < 1e5; i++) { hx ^= hx << 13; hx ^= hx >>> 17; hx ^= hx << 5; } }, 300) * 1e5 / 1e6; }],
      ['CPU floating-point speed', () => { b.flt = rate(() => { for (let i = 1; i <= 1e5; i++) hf += Math.sqrt(i) * Math.sin(i); }, 300) * 1e5 / 1e6; }],
      ['Memory bandwidth', () => { const a = new Float64Array(4e6); let sum = 0; b.bw = rate(() => { for (let i = 0; i < a.length; i++) a[i] = i; for (let i = 0; i < a.length; i++) sum += a[i]; }, 500) * 64; HW.sink = sum; }],
      ['Cache latency', () => { b.l1 = chase(4096); }],
      ['Main-memory latency', () => { b.l2 = chase(4e6); }],
      ['Browser storage', async () => { /* Browser-storage benchmark is unavailable here, shown as n/a. */ }],
      ['Display frame rate', async () => {
        b.fps = await new Promise(res => {
          let n = 0; const t0 = now();
          const f = () => { n++; if (now() - t0 < 600) requestAnimationFrame(f); else res(n / ((now() - t0) / 1000)); };
          setTimeout(() => res(null), 3000); requestAnimationFrame(f);
        });
      }],
      ['Timer resolution', () => {
        let m = 1e9, a = now(), t;
        for (let i = 0; i < 3e5; i++) { t = now(); if (t > a) { m = Math.min(m, t - a); a = t; } }
        b.tm = m === 1e9 ? null : m;
      }],
    ];
    function chase(n: number) {
      const p = new Int32Array(n), r = mkRnd(7);
      for (let i = 0; i < n; i++) p[i] = i;
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * i), t = p[i]; p[i] = p[j]; p[j] = t; }
      let k = 0;
      const q = rate(() => { for (let i = 0; i < 1e5; i++) k = p[k]; }, 300);
      HW.sink = k;
      return 1e9 / (q * 1e5);
    }
    for (let i = 0; i < steps.length; i++) {
      HW.status = `Running ${steps[i][0]} (${i + 1} of ${steps.length})…`; bump();
      await new Promise(r => setTimeout(r, 40));
      await steps[i][1]();
      await new Promise(r => setTimeout(r, 0));
    }
    HW.b = b; HW.busy = false; HW.when = new Date().toLocaleString(); HW.status = '';
    saveHw(); bump();
  };
  const I = HW.info, b = HW.b || {}, has = HW.b != null;
  const f = (v: any, d = 0) => v == null ? '–' : v.toFixed(d);
  const rc = (t: string, v: string, sub: string) => (
    <div className="rc" key={t}><small>{t}</small><b>{v}</b><span className="mu">{sub}</span></div>
  );
  const ok = has && b.l1 && b.l2, svc = ok && b.lat != null ? b.lat * 1e6 : null;
  const rows: [string, number][] = ok ? [['Cache', b.l1], ['Main memory', b.l2], ...(svc ? [['Storage', svc] as [string, number]] : [])] : [];
  const mx = rows.length ? Math.log10(Math.max(...rows.map(r => r[1])) * 1.2) : 1;
  return (
    <div>
      <div className="card">
        <div className="row">
          <button className="p" disabled={HW.busy} onClick={run}>{HW.busy ? 'Measuring…' : has ? 'Run again' : 'Run benchmark'}</button>
          <button disabled={HW.busy || !has} onClick={() => { if (HW.busy) return; HW.b = null; HW.info = {}; HW.when = ''; HW.status = ''; saveHw(); bump(); }}>Clear results</button>
          <span className="mu">{HW.busy ? HW.status : has ? `Last run: ${HW.when}` : 'Not measured yet. Press Run benchmark when you are ready; it takes a few seconds.'}</span>
        </div>
        <p className="mu" style={{ margin: '8px 0 0' }}>Nothing is measured until you press Run. The results are real measurements taken in your browser on this device; browsers limit what they expose, so values are approximate and change with load and power mode.</p>
      </div>
      <div className="card">
        <h2>This device (reported by the browser)</h2>
        {!has && !HW.busy
          ? <div className="kpis" id="pdev" style={{ margin: 0 }}><Empty title="Not measured yet" text="Device details appear here only after you run the benchmark." /></div>
          : <Kpis id="pdev" items={[
              ['Logical CPU cores', I.cores ?? 'n/a'],
              ['Device memory', I.mem ? `≈ ${I.mem} GB` : 'n/a'],
              ['Platform', I.plat],
              ['Screen', `${I.screen} @ ${I.dpr}x`],
              ['Network', I.net ? `${I.net}, ${I.down} Mbps` : 'n/a'],
              ['Battery', I.bat == null ? 'n/a' : Math.round(I.bat * 100) + '%' + (I.chg ? ' charging' : '')],
              ['Storage quota', I.quota ? fmtB(I.quota) : 'n/a'],
            ]} />}
      </div>
      <div className="card">
        <h2>Measured performance</h2>
        <div className="rg">
          {!has && !HW.busy
            ? <span className="mu">No measurements yet. Press Run benchmark above.</span>
            : has ? <>
                {rc('CPU integer speed', f(b.int) + ' M loops/s', 'single thread, xorshift loop')}
                {rc('CPU floating point', f(b.flt) + ' M ops/s', 'square root and sine, single thread')}
                {rc('Memory bandwidth', f(b.bw) + ' MB/s', 'write then read a 32 MB array')}
                {rc('Cache latency', f(b.l1, 1) + ' ns', 'dependent reads, 16 KB working set')}
                {rc('Main-memory latency', f(b.l2, 1) + ' ns', b.l1 ? `${(b.l2 / b.l1).toFixed(1)}× slower than cache (16 MB working set)` : '16 MB working set')}
                {rc('Storage write / read', b.w == null ? 'n/a' : `${f(b.w)} / ${f(b.r)} MB/s`, 'browser storage benchmark')}
                {rc('Storage read latency', b.lat == null ? 'n/a' : f(b.lat, 2) + ' ms', 'browser storage benchmark')}
                {rc('Display', b.fps == null ? 'n/a' : f(b.fps) + ' fps', 'animation frames per second')}
                {rc('Timer resolution', b.tm == null ? 'n/a' : b.tm >= 1 ? f(b.tm, 1) + ' ms' : (b.tm * 1000).toFixed(0) + ' µs', 'smallest step of performance.now()')}
              </>
            : <span className="mu">Run the benchmark to see measurements from this device.</span>}
        </div>
      </div>
      <div className="g2">
        <div className="card">
          <h2>Memory hierarchy: access latency</h2>
          {!has && !HW.busy
            ? <span className="mu">Available after the benchmark.</span>
            : ok ? <>
                {rows.map(([n, v]) => (
                  <div className="cb" key={n}><span>{n}</span>
                    <div className="tr"><div className="fl" style={{ width: `${Math.max(4, Math.log10(Math.max(v, 1)) / mx * 100)}%`, background: 'var(--ac)' }} /></div>
                    <span>{fmtNs(v)}</span></div>
                ))}
                <p className="mu" style={{ margin: '8px 0 0' }}>Log scale. Each step down the hierarchy is far slower, which is why caching, page replacement and disk scheduling matter.</p>
              </>
            : <span className="mu">Available after the benchmark.</span>}
        </div>
        <div className="card">
          <h2>Use these numbers in the simulators</h2>
          {!has && !HW.busy
            ? <span className="mu">After measuring, you can send these timings into Virtual memory.</span>
            : ok ? <>
                <p style={{ margin: '0 0 6px' }}><b>Virtual memory.</b> TLB/cache ≈ {Math.max(1, Math.round(b.l1))} ns, RAM ≈ {Math.round(b.l2)} ns{svc ? `, page fault ≈ ${fmtNs(svc)} (${Math.round(svc / b.l2).toLocaleString()}× one RAM access)` : ''}.</p>
                <button className="p" onClick={() => sendConnect('hv', 'vm',
                  `Applied this device's measured timings: TLB/cache ${Math.max(1, Math.round(b.l1))} ns, memory ${Math.max(1, Math.round(b.l2))} ns, page-fault service ${fmtNs(svc ?? 8000000)}. Add your addresses and page setup to see the effective access time.`,
                  { timings: { tlb: Math.max(1, Math.round(b.l1)), mem: Math.max(1, Math.round(b.l2)), svc: svc ? Math.round(svc) : null } })}>
                  Apply to Virtual memory</button>
                <p style={{ margin: '14px 0 6px' }}><b>CPU scheduling.</b> One tick = 1,000,000 loop iterations ≈ {(1000 / b.int).toFixed(2)} ms on this CPU; add your processes to price a schedule.</p>
                <p style={{ margin: '14px 0 6px' }}><b>Disk scheduling.</b> {svc ? `A random storage read takes ${(b.lat).toFixed(2)} ms here.` : 'Storage latency could not be measured here.'}</p>
              </>
            : <span className="mu">Run the benchmark to turn these measurements into simulator settings.</span>}
        </div>
      </div>
    </div>
  );
}
