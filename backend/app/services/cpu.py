"""CPU scheduling simulation.

Mirrors the frontend simulate()/stats() semantics exactly, including
tie-breaking, MLQ/MLFQ behaviour and the per-tick explanation strings.
Created by Muhammad Adnan
"""
from decimal import Decimal, ROUND_HALF_UP
from math import inf

ALGORITHMS = [
    "fcfs", "sjf", "ljf", "hrrn", "srtf", "lrtf",
    "prio", "priop", "rr", "mlq", "mlfq",
]
QNAMES = ["Q0 System", "Q1 Interactive", "Q2 Batch"]
_PREEMPTIVE = {"srtf", "priop", "lrtf"}
_LABELS = {
    "fcfs": "earliest arrival",
    "sjf": "shortest burst",
    "srtf": "least remaining time",
    "prio": "highest priority",
    "priop": "highest priority",
    "ljf": "longest burst",
    "lrtf": "longest remaining time",
    "hrrn": "highest response ratio",
}


def _queue_of(proc):
    q = proc.get("queue", 1)
    return q if q in (0, 1, 2) else 1


def _to_fixed_2(value):
    """Format like JavaScript Number.prototype.toFixed(2)."""
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def simulate(algorithm, processes, quantum=2, mlq_quanta=(2, 4),
             mlfq_quanta=(2, 4, 8), mlfq_boost=20):
    """Run one CPU scheduling algorithm.

    processes: list of dicts with name/arrival/burst/priority/queue.
    Returns timeline, per-tick trace, per-process metrics and averages.
    """
    procs = processes
    n = len(procs)
    names = [p.get("name") or f"P{i + 1}" for i, p in enumerate(procs)]
    rem = [p["burst"] for p in procs]
    ct = [0] * n
    first = [-1] * n
    tl = []
    tr = []
    if n == 0:
        return {
            "algorithm": algorithm, "timeline": [], "trace": [],
            "processes": [],
            "averages": {"waiting": 0.0, "turnaround": 0.0, "response": 0.0},
            "context_switches": 0, "cpu_utilization": 0.0, "throughput": 0.0,
        }
    lim = sum(p["burst"] for p in procs) + max(p["arrival"] for p in procs) + 2
    t = 0
    done = 0
    c = -1
    queue = []
    added = [False] * n

    def idle():
        nonlocal t
        tr.append({"queue": [], "run": -1,
                   "why": "CPU idle: no process has arrived yet.",
                   "remaining": rem[:]})
        tl.append(-1)
        t += 1

    def arrive():
        # JS: filter unadded with arrival <= t, stable sort by arrival only.
        cand = [i for i in range(n) if not added[i] and procs[i]["arrival"] <= t]
        cand.sort(key=lambda i: procs[i]["arrival"])
        for i in cand:
            added[i] = True
            queue.append(i)

    def tick(i, q, why):
        nonlocal t, done
        tr.append({"queue": list(q), "run": i, "why": why, "remaining": rem[:]})
        if first[i] < 0:
            first[i] = t
        tl.append(i)
        rem[i] -= 1
        t += 1
        if rem[i] == 0:
            ct[i] = t
            done += 1

    while done < n and t < lim:
        if algorithm in ("mlq", "mlfq"):
            # MLQ: fixed queue per process, strict priority, RR in Q0/Q1,
            # FCFS in Q2. MLFQ: everyone enters Q0, a full quantum demotes
            # one level, a higher level preempts, periodic boost to Q0.
            queues = [[], [], []]
            level = [0] * n
            c = -1
            slice_left = 0
            last_boost = -1

            def arrive_q():
                cand = [i for i in range(n)
                        if not added[i] and procs[i]["arrival"] <= t]
                cand.sort(key=lambda i: (procs[i]["arrival"], i))
                for i in cand:
                    added[i] = True
                    level[i] = _queue_of(procs[i]) if algorithm == "mlq" else 0
                    queues[level[i]].append(i)

            while done < n and t < lim:
                arrive_q()
                note = ""
                if (algorithm == "mlfq" and mlfq_boost > 0 and t > 0
                        and t % mlfq_boost == 0 and last_boost != t
                        and (c >= 0 or queues[1] or queues[2])):
                    last_boost = t
                    moved = []
                    if c >= 0 and rem[c] > 0:
                        moved.append(c)
                    moved += queues[1] + queues[2]
                    queues[0] += moved
                    queues[1] = []
                    queues[2] = []
                    for i in moved:
                        level[i] = 0
                    c = -1
                    slice_left = 0
                    note = f"Priority boost at t={t}: everyone moves back to Q0 System. "
                if c >= 0 and rem[c] == 0:
                    c = -1
                if c >= 0:
                    higher = next((qi for qi in range(level[c]) if queues[qi]), -1)
                    if higher >= 0:
                        queues[level[c]].insert(0, c)
                        note += (f"{names[c]} is preempted by {QNAMES[higher]} work "
                                 f"and returns to the front of {QNAMES[level[c]]}. ")
                        c = -1
                    elif slice_left <= 0:
                        if algorithm == "mlq" and level[c] == 2:
                            slice_left = inf
                        else:
                            frm = level[c]
                            if algorithm == "mlfq" and level[c] < 2:
                                level[c] += 1
                            queues[level[c]].append(c)
                            if algorithm == "mlfq":
                                note += (f"{names[c]} used its full quantum and is demoted "
                                         f"to {QNAMES[level[c]]}. " if frm < 2 else
                                         f"{names[c]} used its quantum and rejoins Q2 Batch. ")
                            else:
                                note += (f"{names[c]} used its quantum and rejoins "
                                         f"{QNAMES[level[c]]}. ")
                            c = -1
                if c < 0:
                    qi = next((k for k in range(3) if queues[k]), -1)
                    if qi < 0:
                        idle()
                        continue
                    c = queues[qi].pop(0)
                    level[c] = qi
                    slice_left = (mlq_quanta[qi] if qi < 2 else inf) \
                        if algorithm == "mlq" else mlfq_quanta[qi]
                    note += f"{names[c]} runs from {QNAMES[qi]}" + (
                        " (FCFS: runs to completion unless a higher queue arrives)."
                        if slice_left == inf else f" with quantum {slice_left}.")
                else:
                    note += f"{names[c]} continues in {QNAMES[level[c]]}" + (
                        "." if slice_left == inf
                        else f" ({slice_left} left in its quantum).")
                tick(c, queues[0] + queues[1] + queues[2], note)
                if slice_left != inf:
                    slice_left -= 1
        elif algorithm == "rr":
            arrive()
            if not queue:
                idle()
                continue
            i = queue.pop(0)
            k = min(quantum, rem[i])
            s = 0
            while k > 0:
                k -= 1
                s += 1
                tick(i, queue,
                     f"{names[i]} {'is taken from the queue front. ' if s == 1 else ''}"
                     f"Slice {s}/{quantum}.")
                arrive()  # arrivals during the slice join before requeue
            if rem[i] > 0:
                queue.append(i)
        else:
            ready = [i for i in range(n) if procs[i]["arrival"] <= t and rem[i] > 0]
            if not ready:
                idle()
                c = -1
                continue
            repick = c < 0 or algorithm in _PREEMPTIVE

            def kf(i):
                # Lower key wins; priority algorithms fall through to priority
                # (lower number = higher priority), exactly like the JS kf.
                if algorithm == "fcfs":
                    return procs[i]["arrival"]
                if algorithm == "sjf":
                    return procs[i]["burst"]
                if algorithm == "ljf":
                    return -procs[i]["burst"]
                if algorithm == "srtf":
                    return rem[i]
                if algorithm == "lrtf":
                    return -rem[i]
                if algorithm == "hrrn":
                    return -(t - procs[i]["arrival"] + procs[i]["burst"]) / procs[i]["burst"]
                return procs[i]["priority"]

            def sh(i):
                if algorithm == "ljf":
                    return str(procs[i]["burst"])
                if algorithm == "lrtf":
                    return str(rem[i])
                if algorithm == "hrrn":
                    ratio = (t - procs[i]["arrival"] + procs[i]["burst"]) / procs[i]["burst"]
                    return _to_fixed_2(ratio)
                return str(kf(i))

            if repick:
                c = ready[0]
                for i in ready[1:]:
                    if kf(i) < kf(c):
                        c = i
            pv = tl[-1] if tl else -1
            if repick:
                why = (f"{names[c]} picked: {_LABELS[algorithm]} ({sh(c)}) among "
                       + ", ".join(f"{names[i]}={sh(i)}" for i in ready) + ".")
                if pv >= 0 and pv != c and rem[pv] > 0:
                    why += f" Preempts {names[pv]}."
            else:
                why = f"{names[c]} keeps the CPU (non-preemptive)."
            tick(c, sorted((i for i in ready if i != c), key=kf), why)
            if rem[c] == 0:
                c = -1

    results = [{
        "name": names[i],
        "completion": ct[i],
        "turnaround": ct[i] - procs[i]["arrival"],
        "waiting": ct[i] - procs[i]["arrival"] - procs[i]["burst"],
        "response": first[i] - procs[i]["arrival"],
    } for i in range(n)]

    total_len = len(tl) or 1
    busy = sum(1 for x in tl if x >= 0)
    switches = sum(1 for i in range(1, len(tl))
                   if tl[i] >= 0 and tl[i - 1] >= 0 and tl[i] != tl[i - 1])

    def avg(key):
        return sum(r[key] for r in results) / n if n else 0.0

    return {
        "algorithm": algorithm,
        "timeline": tl,
        "trace": tr,
        "processes": results,
        "averages": {
            "waiting": avg("waiting"),
            "turnaround": avg("turnaround"),
            "response": avg("response"),
        },
        "context_switches": switches,
        "cpu_utilization": busy / total_len * 100,
        "throughput": n / total_len,
    }


def compare(processes, quantum=2, mlq_quanta=(2, 4),
            mlfq_quanta=(2, 4, 8), mlfq_boost=20):
    """Run every algorithm on the same processes (frontend NAMES order)."""
    results = []
    for algorithm in ALGORITHMS:
        r = simulate(algorithm, processes, quantum, mlq_quanta,
                     mlfq_quanta, mlfq_boost)
        results.append({
            "algorithm": algorithm,
            "averages": r["averages"],
            "context_switches": r["context_switches"],
            "cpu_utilization": r["cpu_utilization"],
            "throughput": r["throughput"],
        })
    return {"results": results}
